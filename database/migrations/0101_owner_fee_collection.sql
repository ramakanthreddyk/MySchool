-- Enable the existing E2E Organisation Admin fee-assignment and manual-payment journey.
-- Existing roles, scopes, denies, financial commands, audits and reversals are preserved.
update app.roles r
set permission_ceiling = jsonb_set(
      r.permission_ceiling,
      '{entries}',
      r.permission_ceiling -> 'entries' || (
        select coalesce(jsonb_agg(jsonb_build_object('key', 'permission', 'text', k, 'value_type', 'text')), '[]'::jsonb)
        from unnest(array['fee_items.list','fee_items.view','fee_assignments.list','fee_assignments.view','fee_assignments.create','student_charges.list','student_charges.view','fee_payments.list','fee_payments.view','fee_payments.record']::text[]) as k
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
join app.permissions p on p.key = ANY(array['fee_items.list','fee_items.view','fee_assignments.list','fee_assignments.view','fee_assignments.create','student_charges.list','student_charges.view','fee_payments.list','fee_payments.view','fee_payments.record']::text[])
where r.tenant_id = 'dea14a03-542d-4669-82a6-25360aea9c47'
  and r.template_key = 'owner'
  and r.status = 'active'
  and not exists (
    select 1 from app.role_permissions rp
    where rp.tenant_id = r.tenant_id and rp.role_id = r.id and rp.permission_id = p.id
  );
