-- Extends the owner permission ceilings for the E2E Onboarding Org only (approved narrow M02 scope).
-- Adds the ordinary school-operations keys already owner-mapped in operations.json: parents
-- (guardians), parent-child links (guardian_links), student placement (enrolments), staff
-- membership and role assignment, and user visibility. Forward-only and idempotent: keys already
-- present are skipped, and no approval, reviewer or audit semantics change.

update app.roles r
set permission_ceiling = jsonb_set(
      r.permission_ceiling,
      '{entries}',
      r.permission_ceiling -> 'entries' || (
        select coalesce(jsonb_agg(jsonb_build_object('key', 'permission', 'text', k, 'value_type', 'text')), '[]'::jsonb)
        from unnest(array[
          'guardians.list', 'guardians.view', 'guardians.create', 'guardians.edit',
          'guardian_links.list', 'guardian_links.view', 'guardian_links.create', 'guardian_links.edit',
          'enrolments.list', 'enrolments.view', 'enrolments.create', 'enrolments.edit',
          'tenant_memberships.list', 'tenant_memberships.edit', 'tenant_memberships.suspend', 'tenant_memberships.end',
          'role_bindings.list', 'role_bindings.edit',
          'users.view'
        ]::text[]) as k
        where not exists (
          select 1
          from jsonb_array_elements(r.permission_ceiling -> 'entries') e
          where e ->> 'key' = 'permission' and e ->> 'text' = k
        )
      )
    )
where r.tenant_id = '46d85b45-0983-4846-a059-7f15b65556cb'
  and r.name in ('Initial bounded owner', 'School owner (school-scoped)');
