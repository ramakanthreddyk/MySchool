-- One immutable proposal per review. Existing school policy stays active until approval.
CREATE TABLE app.staff_reviews(
 tenant_id uuid NOT NULL, school_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 requested_by uuid NOT NULL, decided_by uuid, status text NOT NULL DEFAULT 'pending',
 proposal jsonb NOT NULL, reason text NOT NULL, decision_note text, prior_policy uuid, policy_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz,
 PRIMARY KEY(tenant_id,id), FOREIGN KEY(tenant_id,school_id) REFERENCES app.schools(tenant_id,id),
 FOREIGN KEY(tenant_id,requested_by) REFERENCES app.tenant_memberships(tenant_id,id),
 FOREIGN KEY(tenant_id,decided_by) REFERENCES app.tenant_memberships(tenant_id,id),
 FOREIGN KEY(tenant_id,policy_id) REFERENCES app.policy_versions(tenant_id,id),
 CHECK(status IN ('pending','approved','rejected','withdrawn')),
 CHECK((status='pending')=(decided_by IS NULL)), CHECK((status='approved')=(policy_id IS NOT NULL)),
 CHECK(status NOT IN ('approved','rejected') OR requested_by<>decided_by),
 CHECK(char_length(reason) BETWEEN 1 AND 500 AND char_length(decision_note) BETWEEN 1 AND 500)
);
CREATE UNIQUE INDEX staff_review_pending ON app.staff_reviews(tenant_id,school_id) WHERE status='pending';
ALTER TABLE app.staff_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.staff_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.staff_reviews USING(tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);

-- Include linked staff on renewal, but never offer parent identities or approval accounts.
CREATE FUNCTION app.review_staff_accounts(t uuid,s uuid) RETURNS TABLE(id uuid,label text,version integer)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT m.id,u.display_name::text,m.version FROM app.school_local_account_issues i
 JOIN app.tenant_memberships m ON m.tenant_id=t AND m.id=i.membership_id AND m.user_id=i.user_id
 JOIN app.users u ON u.id=m.user_id JOIN app.local_credentials c ON c.user_id=u.id
 WHERE i.tenant_id=t AND i.school_id=s AND u.status='active' AND m.status='active'
 AND m.effective_from<=now() AND (m.effective_to IS NULL OR m.effective_to>now()+interval '30 seconds')
 AND NOT c.must_change AND c.disabled_at IS NULL AND c.expires_at IS NULL
 AND NOT EXISTS(SELECT FROM app.parent_local_account_issues p WHERE p.tenant_id=t AND p.membership_id=m.id)
 AND NOT EXISTS(SELECT FROM app.role_bindings b JOIN app.role_permissions rp ON rp.tenant_id=t AND rp.role_id=b.role_id
   JOIN app.permissions p ON p.id=rp.permission_id WHERE b.tenant_id=t AND b.membership_id=m.id AND b.revoked_at IS NULL
   AND rp.effect='allow' AND p.key IN ('policy_versions.approve','role_bindings.create'))
$$;
REVOKE ALL ON FUNCTION app.review_staff_accounts(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.staff_review_options(tok text,t uuid,s uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb;
BEGIN
 actor:=app.employee_access_actor(tok,t,s,'create');
 RETURN coalesce((SELECT jsonb_agg(x ORDER BY label,id) FROM app.review_staff_accounts(t,s) x
 WHERE x.id<>(actor->>'membership_id')::uuid),'[]');
END; $$;
REVOKE ALL ON FUNCTION app.staff_review_options(text,uuid,uuid) FROM PUBLIC;

-- The decision accepts only the stored snapshot. No caller supplies an approver or policy body.
CREATE FUNCTION app.decide_staff_review(tok text,t uuid,s uuid,req uuid,decision text,note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; reviewer uuid; principal uuid; requester uuid; item app.staff_reviews; prev uuid;
 scope uuid; pol uuid; wf uuid; on_day date; profile jsonb; entry jsonb; n int;
BEGIN
 actor:=app.lock_setup_authority(tok,t);
 reviewer:=(actor->>'membership_id')::uuid; principal:=(actor->>'user_id')::uuid;
 IF actor->>'organisation_status'<>'active' OR NOT EXISTS(SELECT FROM app.schools WHERE tenant_id=t AND id=s AND status='active')
 THEN RAISE EXCEPTION 'School unavailable' USING ERRCODE='P0404'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('staff-review:'||t::text,187442));
 SELECT * INTO item FROM app.staff_reviews WHERE tenant_id=t AND school_id=s AND id=req FOR UPDATE;
 IF NOT FOUND OR item.status<>'pending' THEN RAISE EXCEPTION 'Review changed' USING ERRCODE='P0412'; END IF;
 SELECT user_id INTO requester FROM app.tenant_memberships WHERE tenant_id=t AND id=item.requested_by;
 IF decision='withdrawn' THEN
  IF requester<>principal THEN RAISE EXCEPTION 'Not requester' USING ERRCODE='P0404'; END IF;
  PERFORM app.employee_access_actor(tok,t,s,'create');
 ELSIF decision IN ('approved','rejected') THEN
  IF requester=principal OR EXISTS(SELECT FROM jsonb_array_elements(item.proposal->'members') e WHERE (e->>'id')::uuid=reviewer)
   OR NOT EXISTS(SELECT FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=t AND r.id=b.role_id
    JOIN app.scope_bindings sc ON sc.tenant_id=t AND sc.id=b.scope_id
    JOIN app.role_permissions rp ON rp.tenant_id=t AND rp.role_id=r.id JOIN app.permissions p ON p.id=rp.permission_id
    WHERE b.tenant_id=t AND b.membership_id=reviewer AND b.revoked_at IS NULL AND b.effective_from<=now()
    AND (b.effective_to IS NULL OR b.effective_to>now()) AND r.template_key='owner' AND r.status='active'
    AND (sc.kind='organisation' OR sc.kind='school' AND sc.school_id=s)
    AND rp.effect='allow' AND p.key='policy_versions.approve')
  THEN RAISE EXCEPTION 'Independent approval required' USING ERRCODE='P0404'; END IF;
 ELSE RAISE EXCEPTION 'Bad decision' USING ERRCODE='22023'; END IF;
 IF decision='approved' THEN
  IF app.activation_reviewer(t,requester) IS DISTINCT FROM item.requested_by THEN RAISE EXCEPTION 'Requester changed' USING ERRCODE='P0412'; END IF;
  IF EXISTS(SELECT FROM app.employee_access_invitations WHERE tenant_id=t AND school_id=s AND status='pending' AND expires_at>now())
  THEN RAISE EXCEPTION 'Resolve invitations first' USING ERRCODE='23505'; END IF;
  IF jsonb_array_length(item.proposal->'members') NOT BETWEEN 1 AND 100 OR jsonb_array_length(item.proposal->'roles') NOT BETWEEN 1 AND 100
  THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
  FOR entry IN SELECT * FROM jsonb_array_elements(item.proposal->'members') LOOP
   IF NOT EXISTS(SELECT FROM app.review_staff_accounts(t,s) a WHERE a.id=(entry->>'id')::uuid AND a.version=(entry->>'version')::int AND a.label=entry->>'label' AND a.id<>item.requested_by)
   THEN RAISE EXCEPTION 'Account changed' USING ERRCODE='P0412'; END IF;
  END LOOP;
  FOR entry IN SELECT * FROM jsonb_array_elements(item.proposal->'roles') LOOP
   IF NOT EXISTS(SELECT FROM app.roles r WHERE r.tenant_id=t AND r.id=(entry->>'id')::uuid AND r.status='active' AND r.version=(entry->>'version')::int
    AND r.template_key IN ('registrar','teacher','academic_head','attendance_admin','finance_admin','cashier','reconciler')
    AND app.employee_can_delegate_role(t,s,item.requested_by,r.id))
   THEN RAISE EXCEPTION 'Role changed' USING ERRCODE='P0412'; END IF;
  END LOOP;
  SELECT count(*),(array_agg(p.id))[1] INTO n,prev FROM app.policy_versions p JOIN app.policy_bindings b ON b.tenant_id=t AND b.policy_version_id=p.id
   JOIN app.scope_bindings sc ON sc.tenant_id=t AND sc.id=b.scope_id
   WHERE p.tenant_id=t AND p.key='access.employee_roles' AND p.status='effective' AND (sc.kind='organisation' OR sc.school_id=s)
   AND (b.effective_to IS NULL OR b.effective_to>now());
  IF n>1 OR prev IS DISTINCT FROM item.prior_policy THEN RAISE EXCEPTION 'Policy changed' USING ERRCODE='P0412'; END IF;
  IF prev IS NOT NULL THEN
   UPDATE app.policy_bindings b SET effective_to=clock_timestamp(),updated_at=clock_timestamp(),version=version+1
   WHERE tenant_id=t AND policy_version_id=prev AND membership_id IS NULL AND effective_to IS NULL
   AND EXISTS(SELECT FROM app.scope_bindings sc WHERE sc.tenant_id=t AND sc.id=b.scope_id AND sc.kind='school' AND sc.school_id=s);
   IF NOT FOUND THEN RAISE EXCEPTION 'Shared policy' USING ERRCODE='P0412'; END IF;
  END IF;
  SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO on_day FROM app.organisations WHERE id=t;
  profile:=jsonb_build_object('schema_version',1,'profile','school_role_assignment_v1',
   'membership_ids',(SELECT jsonb_agg(e->>'id') FROM jsonb_array_elements(item.proposal->'members') e),
   'roles',(SELECT jsonb_agg(jsonb_build_object('id',e->>'id','digest',e->>'digest')) FROM jsonb_array_elements(item.proposal->'roles') e));
  INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,status,effective_at,rules)
  SELECT t,'access.employee_roles',coalesce(max(sequence),0)+1,'restrictive','effective',clock_timestamp(),
   jsonb_build_object('schema_version',1,'kind','policy','entries',jsonb_build_array(
    jsonb_build_object('key','decision_id','value_type','text','text','D04'),
    jsonb_build_object('key','selected_option','value_type','text','text',profile::text),
    jsonb_build_object('key','approver_user_id','value_type','uuid','uuid',principal),
    jsonb_build_object('key','effective_on','value_type','date','date',on_day),
    jsonb_build_object('key','review_on','value_type','date','date',on_day+365)))
  FROM app.policy_versions WHERE tenant_id=t AND key='access.employee_roles' RETURNING id INTO pol;
  INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at)
   VALUES(t,'policy_versions','approved',1,pol,requester,item.created_at,clock_timestamp()) RETURNING id INTO wf;
  UPDATE app.policy_versions SET workflow_id=wf WHERE tenant_id=t AND id=pol;
  INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES(t,'school',s) RETURNING id INTO scope;
  INSERT INTO app.policy_bindings(tenant_id,scope_id,policy_version_id,effective_from) VALUES(t,scope,pol,clock_timestamp());
 END IF;
 UPDATE app.staff_reviews SET status=decision,decided_by=reviewer,decision_note=note,decided_at=clock_timestamp(),policy_id=pol WHERE tenant_id=t AND id=req;
 RETURN pol;
END; $$;
REVOKE ALL ON FUNCTION app.decide_staff_review(text,uuid,uuid,uuid,text,text) FROM PUBLIC;
