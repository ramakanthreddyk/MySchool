-- Writes one completed portal notice for the guardians the existing gate currently authorises for the student.
-- Security: locks setup authority, requires the student to belong to the school, and recomputes eligibility per guardian.
CREATE OR REPLACE FUNCTION app.school_notice_send(session_token text,tenant uuid,school uuid,student uuid,next_purpose text,next_title text,next_body text)
RETURNS TABLE(notice_id uuid,recipient_count integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
#variable_conflict use_column
DECLARE new_notice uuid; snapshot uuid; job uuid; candidates integer:=0; eligible integer:=0; rec record;
BEGIN
 IF tenant IS NULL OR school IS NULL OR student IS NULL OR next_purpose IS NULL OR next_purpose NOT IN ('transaction','academic')
  OR next_title IS NULL OR btrim(next_title)='' OR char_length(btrim(next_title))>200
  OR next_body IS NULL OR btrim(next_body)='' OR char_length(btrim(next_body))>2000
 THEN RAISE EXCEPTION 'Invalid notice request' USING ERRCODE='22023'; END IF;
 PERFORM app.lock_setup_authority(session_token,tenant);
 PERFORM set_config('app.tenant_id',tenant::text,true);
 IF NOT EXISTS(SELECT 1 FROM app.students s WHERE s.tenant_id=tenant AND s.id=student AND s.school_id=school)
 THEN RAISE EXCEPTION 'Student unavailable' USING ERRCODE='P0404'; END IF;
 INSERT INTO app.notices(tenant_id,school_id,purpose,title,body,locale,audience_definition,status,acknowledgement_required)
  VALUES(tenant,school,next_purpose,btrim(next_title),btrim(next_body),'en',jsonb_build_object('student_id',student,'channel','portal'),'completed',false)
  RETURNING id INTO new_notice;
 INSERT INTO app.audience_snapshots(tenant_id,notice_id,sequence,selection_version,selected_at,eligible_count,excluded_count)
  VALUES(tenant,new_notice,1,1,clock_timestamp(),0,0) RETURNING id INTO snapshot;
 -- Include confirmed local accounts as well as independent grants. UNION
 -- keeps a parent eligible through both paths from getting two deliveries.
 FOR rec IN
  SELECT g.membership_id FROM app.guardian_access_grants g
  JOIN app.guardian_links l ON l.tenant_id=g.tenant_id AND l.id=g.guardian_link_id
  WHERE g.tenant_id=tenant AND l.student_id=student AND g.revoked_at IS NULL
  UNION
  SELECT a.parent_membership_id FROM app.guardian_admin_approvals a
  WHERE a.tenant_id=tenant AND a.student_id=student AND a.status='active'
 LOOP
  candidates:=candidates+1;
  IF app.guardian_portal_children_source(tenant,rec.membership_id,student)<>'[]'::jsonb THEN
   INSERT INTO app.message_jobs(tenant_id,notice_id,audience_snapshot_id,recipient_membership_id,contact_value,channel,source_key,status,attempt_count)
    VALUES(tenant,new_notice,snapshot,rec.membership_id,'portal','portal',md5(new_notice::text||':'||rec.membership_id::text),'delivered',1)
    RETURNING id INTO job;
   INSERT INTO app.message_deliveries(tenant_id,job_id,provider,status,occurred_at)
    VALUES(tenant,job,'portal','delivered',clock_timestamp());
   eligible:=eligible+1;
  END IF;
 END LOOP;
 UPDATE app.audience_snapshots SET eligible_count=eligible,excluded_count=candidates-eligible
  WHERE tenant_id=tenant AND id=snapshot;
 RETURN QUERY SELECT new_notice,eligible;
END $$;
REVOKE ALL ON FUNCTION app.school_notice_send(text,uuid,uuid,uuid,text,text,text) FROM PUBLIC;
