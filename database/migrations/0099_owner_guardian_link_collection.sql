-- Allow existing E2E owner roles to read guardian identities and create pending links.
-- Existing denies, tenant/school bindings, review, evidence and portal grants remain unchanged.
update app.roles r
set permission_ceiling = jsonb_set(
      r.permission_ceiling,
      '{entries}',
      r.permission_ceiling -> 'entries' || (
        select coalesce(jsonb_agg(jsonb_build_object('key', 'permission', 'text', k, 'value_type', 'text')), '[]'::jsonb)
        from unnest(array['guardian_links.list','guardian_links.view','guardian_links.view.personal','guardian_links.create','guardians.list','guardians.view','guardians.view.personal']::text[]) as k
        where not exists (
          select 1
          from jsonb_array_elements(r.permission_ceiling -> 'entries') e
          where e ->> 'key' = 'permission' and e ->> 'text' = k
        )
      )
    )
where r.tenant_id = 'dea14a03-542d-4669-82a6-25360aea9c47'
  and r.template_key = 'owner'
  and r.status = 'active';

insert into app.role_permissions (tenant_id, role_id, permission_id, effect)
select r.tenant_id, r.id, p.id, 'allow'
from app.roles r
join app.permissions p on p.key = ANY(array['guardian_links.list','guardian_links.view','guardian_links.view.personal','guardian_links.create','guardians.list','guardians.view','guardians.view.personal']::text[])
where r.tenant_id = 'dea14a03-542d-4669-82a6-25360aea9c47'
  and r.template_key = 'owner'
  and r.status = 'active'
  and not exists (
    select 1 from app.role_permissions rp
    where rp.tenant_id = r.tenant_id and rp.role_id = r.id and rp.permission_id = p.id
  );
