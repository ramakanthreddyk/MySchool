-- Give the school Organisation Admin (owner template) every attendance register operation.
-- Existing roles, scopes, denies and attendance records are preserved; only missing grants are added.
update app.roles r
set permission_ceiling = jsonb_set(
      r.permission_ceiling,
      '{entries}',
      r.permission_ceiling -> 'entries' || (
        select coalesce(jsonb_agg(jsonb_build_object('key', 'permission', 'text', k, 'value_type', 'text')), '[]'::jsonb)
        from unnest(array['attendance_sessions.list','attendance_sessions.view','attendance_sessions.create','attendance_sessions.edit','attendance_sessions.generate','attendance_sessions.mark','attendance_sessions.submit','attendance_sessions.lock','attendance_sessions.correct','attendance_sessions.cancel']::text[]) as k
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
join app.permissions p on p.key = ANY(array['attendance_sessions.list','attendance_sessions.view','attendance_sessions.create','attendance_sessions.edit','attendance_sessions.generate','attendance_sessions.mark','attendance_sessions.submit','attendance_sessions.lock','attendance_sessions.correct','attendance_sessions.cancel']::text[])
where r.tenant_id = 'dea14a03-542d-4669-82a6-25360aea9c47'
  and r.template_key = 'owner'
  and r.status = 'active'
  and not exists (
    select 1 from app.role_permissions rp
    where rp.tenant_id = r.tenant_id and rp.role_id = r.id and rp.permission_id = p.id
  );
