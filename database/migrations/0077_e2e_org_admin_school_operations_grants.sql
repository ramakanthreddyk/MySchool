-- Grants the owner-permitted school-operations keys to the E2E Onboarding Org owner roles.
-- Migration 0076 extended the permission ceilings, but effective access is read from
-- app.role_permissions (see access/context.mjs), so these allow rows are required as well.
-- Scope matches 0076: this tenant and its two owner roles only. Forward-only and idempotent.

insert into app.role_permissions (tenant_id, role_id, permission_id, effect)
select r.tenant_id, r.id, p.id, 'allow'
from app.roles r
join app.permissions p on p.key = any(array[
  'guardians.list', 'guardians.view', 'guardians.create', 'guardians.edit',
  'guardian_links.list', 'guardian_links.view', 'guardian_links.create', 'guardian_links.edit',
  'enrolments.list', 'enrolments.view', 'enrolments.create', 'enrolments.edit',
  'tenant_memberships.list', 'tenant_memberships.edit', 'tenant_memberships.suspend', 'tenant_memberships.end',
  'role_bindings.list', 'role_bindings.edit',
  'users.view'
]::text[])
where r.tenant_id = '46d85b45-0983-4846-a059-7f15b65556cb'
  and r.name in ('Initial bounded owner', 'School owner (school-scoped)')
  and not exists (
    select 1 from app.role_permissions rp
    where rp.tenant_id = r.tenant_id and rp.role_id = r.id and rp.permission_id = p.id
  );
