# 16 — Canonical database contract

Version 1.0 · 12 October 2026 · Specification only; no database is created.

**Scope re-evaluation, 13 October 2026:** this is the full future record inventory, not an approved pilot schema. [Document 18](../archive/reviews/18_Scope_and_Table_Count_Reevaluation.md) proposes 89 pilot candidate records and defers 193, with explicit FK redesign before any subset can be implemented. Do not create all 282 tables as a prerequisite for R1.

**All-target completion:** the requested scope includes later modules. [Document 19](19_Implementation_Contract.md) and [implementation-schema.json](../contracts/implementation-schema.json) are the technical overlay for strengthened commercial tenant keys, concrete constraint classifications, field/JSON/index contracts and reliability/import additions. This readable catalogue remains the original source; use the overlay's explicit precedence for implementation.

The machine-readable source is [schema.json](../contracts/schema.json). It explicitly expands the columns for every table, including common columns, types, nullability, defaults, primary keys, unique constraints, foreign keys, ownership, feature ID and history mode. The following is its readable catalogue. This replaces illustrative table-name lists when choosing implementation names.

Every tenant table has `tenant_id`, `id`, `created_at`, `updated_at`, `version`; tenant primary key is `(tenant_id,id)` with globally unique `id`. Global tables have the same common columns except `tenant_id`, unless explicitly listed. Columns below include those common columns so there are no hidden inherited fields. `?` means nullable; otherwise required. All FK deletion/update policies are RESTRICT. Tenant-to-tenant references include tenant_id. Global identity and commercial tables require explicit restricted operator/identity policies.

Provider-owned identity/payment tables are external systems, not unlisted platform tables. Read projections are defined views/materialised views over the named tables; any new persisted projection table must be added here before use. Immutable payload/configuration JSON is allowed only with a bounded versioned input schema; ordinary records remain relational.

Column names do not themselves grant access. Sensitive fields use document 10; complete API field allowlists remain required under document 05's API contract completion gate. Document 17 records the current stability review and unresolved contract gaps. Approval/state/check rules accompany the column definitions; business invariants requiring locks/transactions cannot be replaced with a superficial SQL check.

## currencies

Owner: tenancy; feature: F01; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| code | char(3) | no | — |
| name | varchar(200) | no | — |
| minor_units | integer | no | — |
| active | boolean | no | — |

PK: id. Unique: (code). Checks: version >= 1; minor_units between 0 and 4.

## organisations

Owner: tenancy; feature: F01; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| name | varchar(200) | no | — |
| legal_name | varchar(200) | yes | — |
| region | varchar(64) | no | — |
| timezone | varchar(64) | no | — |
| status | text: onboarding, active, restricted, archived, closure_pending, closed | no | — |
| data_residency_region | varchar(64) | no | — |
| default_currency | char(3) | no | currencies.code |

PK: id. Unique: none beyond PK. Checks: version >= 1.

## schools

Owner: tenancy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| name | varchar(200) | no | — |
| code | varchar(64) | no | — |
| status | text: draft, active, closing, closed | no | — |
| board_code | varchar(64) | yes | — |
| primary_language | varchar(64) | no | — |
| calendar_timezone | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, code). Checks: version >= 1.

## campuses

Owner: tenancy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| name | varchar(200) | no | — |
| code | varchar(64) | no | — |
| address | text | no | — |
| timezone | varchar(64) | no | — |
| status | text: active, closing, closed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, code). Checks: version >= 1.

## accounting_entities

Owner: tenancy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| name | varchar(200) | no | — |
| legal_identifier | varchar(64) | yes | — |
| currency | char(3) | no | currencies.code |
| country_code | varchar(64) | no | — |
| status | text: active, closing, closed | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## campus_accounting_assignments

Owner: tenancy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| campus_id | uuid | no | campuses.id |
| accounting_entity_id | uuid | no | accounting_entities.id |
| charge_category | varchar(64) | no | — |
| effective_from | date | no | — |
| effective_to | date | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; effective_to IS NULL OR effective_to >= effective_from; No overlapping default assignment for campus/category.

## users

Owner: identity; feature: F02; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| display_name | varchar(200) | no | — |
| status | text: pending, active, suspended, closed | no | — |
| locale | varchar(64) | no | — |
| auth_provider_ref | varchar(64) | yes | — |
| security_version | integer | no | — |

PK: id. Unique: (auth_provider_ref). Checks: version >= 1.

## external_identities

Owner: identity; feature: F02; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| user_id | uuid | no | users.id |
| issuer | text | no | — |
| subject | text | no | — |
| verified_at | timestamptz | no | — |
| last_seen_at | timestamptz | yes | — |

PK: id. Unique: (issuer, subject). Checks: version >= 1.

## user_contacts

Owner: identity; feature: F02; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| user_id | uuid | no | users.id |
| kind | text: email, phone | no | — |
| value | text | no | — |
| verified_at | timestamptz | yes | — |
| recovery_enabled | boolean | no | — |
| changed_at | timestamptz | no | — |

PK: id. Unique: none beyond PK. Checks: version >= 1.

## sessions

Owner: identity; feature: F02; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| user_id | uuid | no | users.id |
| token_hash | bytea | no | — |
| auth_level | text: basic, mfa, strong | no | — |
| provider_session_ref | text | yes | — |
| issued_at | timestamptz | no | — |
| expires_at | timestamptz | no | — |
| revoked_at | timestamptz | yes | — |
| device_label | varchar(200) | yes | — |
| security_version | integer | no | — |

PK: id. Unique: (token_hash). Checks: version >= 1; expires_at > issued_at.

## tenant_memberships

Owner: identity; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| user_id | uuid | no | users.id |
| status | text: invited, active, suspended, ended | no | — |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |
| access_version | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, user_id). Checks: version >= 1.

## service_principals

Owner: identity; feature: F02; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| tenant_id | uuid | yes | organisations.id |
| name | varchar(200) | no | — |
| kind | text: worker, connector, provider, operator | no | — |
| credential_secret_ref | text | yes | — |
| status | text: active, revoked | no | — |
| scope_manifest | jsonb | no | — |
| expires_at | timestamptz | yes | — |

PK: id. Unique: none beyond PK. Checks: version >= 1.

## invitations

Owner: identity; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| contact_kind | text: email, phone | no | — |
| contact_value | text | no | — |
| intended_role_id | uuid | yes | roles.id |
| token_hash | bytea | no | — |
| expires_at | timestamptz | no | — |
| accepted_by_user_id | uuid | yes | users.id |
| accepted_at | timestamptz | yes | — |
| revoked_at | timestamptz | yes | — |
| school_id | uuid | yes | schools.id |
| intended_scope | jsonb | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, token_hash). Checks: version >= 1.

## ownership_recovery_cases

Owner: identity; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| requested_by_user_id | uuid | no | users.id |
| evidence_object_id | uuid | yes | objects.id |
| status | text: submitted, reviewing, approved, rejected, applied | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## permissions

Owner: authorisation; feature: F02; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| key | varchar(64) | no | — |
| module | varchar(64) | no | — |
| action | varchar(64) | no | — |
| sensitivity | text: public, internal, personal, restricted, financial, salary, clinical | no | — |
| delegable | boolean | no | — |

PK: id. Unique: (key). Checks: version >= 1.

## roles

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| name | varchar(200) | no | — |
| template_key | varchar(64) | yes | — |
| status | text: active, retired | no | — |
| permission_ceiling | jsonb | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, name). Checks: version >= 1.

## role_permissions

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| role_id | uuid | no | roles.id |
| permission_id | uuid | no | permissions.id |
| effect | text: allow, deny | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, role_id, permission_id). Checks: version >= 1.

## scope_bindings

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| kind | text: organisation, school, campus, entity, section, student, teaching_group, route, boarding_unit, case, stock_location, task | no | — |
| school_id | uuid | yes | schools.id |
| campus_id | uuid | yes | campuses.id |
| entity_id | uuid | yes | accounting_entities.id |
| section_id | uuid | yes | sections.id |
| student_id | uuid | yes | students.id |
| teaching_group_id | uuid | yes | teaching_groups.id |
| route_id | uuid | yes | routes.id |
| boarding_unit_id | uuid | yes | boarding_units.id |
| case_id | uuid | yes | parent_cases.id |
| stock_location_id | uuid | yes | stock_locations.id |
| task_id | uuid | yes | handover_tasks.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Exactly the target column matching kind is populated; organisation kind has no target.

## role_bindings

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| membership_id | uuid | no | tenant_memberships.id |
| role_id | uuid | no | roles.id |
| scope_id | uuid | no | scope_bindings.id |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |
| granted_by_user_id | uuid | no | users.id |
| revoked_at | timestamptz | yes | — |
| workflow_id | uuid | yes | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## delegation_grants

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| issuer_binding_id | uuid | no | role_bindings.id |
| delegate_membership_id | uuid | no | tenant_memberships.id |
| scope_id | uuid | no | scope_bindings.id |
| permission_id | uuid | no | permissions.id |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | no | — |
| reason | text | no | — |
| revoked_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; effective_to > effective_from; grant cannot exceed issuer ceiling.

## policy_versions

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| key | varchar(64) | no | — |
| sequence | integer | no | — |
| kind | text: inheritable, restrictive, exception_enabled | no | — |
| rules | jsonb | no | — |
| status | text: draft, approved, effective, retired | no | — |
| effective_at | timestamptz | yes | — |
| workflow_id | uuid | yes | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, key, sequence). Checks: version >= 1.

## policy_bindings

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| policy_version_id | uuid | no | policy_versions.id |
| scope_id | uuid | no | scope_bindings.id |
| membership_id | uuid | yes | tenant_memberships.id |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## workflow_instances

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| kind | varchar(64) | no | — |
| status | text: draft, submitted, reviewing, approved, rejected, cancelled, applied, failed | no | — |
| content_version | integer | no | — |
| policy_version_id | uuid | yes | policy_versions.id |
| requested_by_user_id | uuid | yes | users.id |
| requested_by_principal_id | uuid | yes | service_principals.id |
| submitted_at | timestamptz | yes | — |
| completed_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## approval_steps

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| workflow_id | uuid | no | workflow_instances.id |
| sequence | integer | no | — |
| permission_id | uuid | no | permissions.id |
| scope_id | uuid | no | scope_bindings.id |
| amount_limit | numeric(20,4) | yes | — |
| currency | char(3) | yes | currencies.code |
| independent_actor_required | boolean | no | — |
| status | text: pending, approved, rejected, skipped | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, workflow_id, sequence). Checks: version >= 1.

## approval_decisions

Owner: authorisation; feature: F02; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| step_id | uuid | no | approval_steps.id |
| actor_binding_id | uuid | no | role_bindings.id |
| decision | text: approve, reject | no | — |
| content_version | integer | no | — |
| reason | text | no | — |
| decided_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## support_access_sessions

Owner: authorisation; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| operator_user_id | uuid | no | users.id |
| scope_id | uuid | no | scope_bindings.id |
| workflow_id | uuid | no | workflow_instances.id |
| purpose | text | no | — |
| starts_at | timestamptz | no | — |
| expires_at | timestamptz | no | — |
| revoked_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## audit_records

Owner: audit; feature: F02; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| actor_user_id | uuid | yes | users.id |
| actor_principal_id | uuid | yes | service_principals.id |
| delegated_by_user_id | uuid | yes | users.id |
| action | varchar(64) | no | — |
| owner_module | varchar(64) | no | — |
| resource_type | varchar(64) | no | — |
| resource_id | uuid | no | — |
| correlation_id | uuid | no | — |
| reason | text | yes | — |
| safe_changes | jsonb | no | — |
| occurred_at | timestamptz | no | — |
| integrity_hash | bytea | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Exactly one actor user/principal; resource reference is retained evidence, not cascade FK.

## academic_years

Owner: academic-structure; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| label | varchar(200) | no | — |
| starts_on | date | no | — |
| ends_on | date | no | — |
| status | text: draft, active, closed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, label). Checks: version >= 1; ends_on >= starts_on.

## terms

Owner: academic-structure; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| academic_year_id | uuid | no | academic_years.id |
| name | varchar(200) | no | — |
| sequence | integer | no | — |
| starts_on | date | no | — |
| ends_on | date | no | — |
| status | text: draft, active, closed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, academic_year_id, sequence). Checks: version >= 1; Dates contained in academic year.

## programmes

Owner: academic-structure; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| code | varchar(64) | no | — |
| name | varchar(200) | no | — |
| parallel_allowed | boolean | no | — |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, code). Checks: version >= 1.

## grades

Owner: academic-structure; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| programme_id | uuid | no | programmes.id |
| code | varchar(64) | no | — |
| name | varchar(200) | no | — |
| progression_sequence | integer | yes | — |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, programme_id, code). Checks: version >= 1.

## sections

Owner: academic-structure; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| academic_year_id | uuid | no | academic_years.id |
| grade_id | uuid | no | grades.id |
| programme_id | uuid | no | programmes.id |
| campus_id | uuid | no | campuses.id |
| name | varchar(200) | no | — |
| capacity | integer | no | — |
| status | text: draft, active, closed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, academic_year_id, grade_id, campus_id, name). Checks: version >= 1; capacity >= 0; school and programme compatible.

## subjects

Owner: academic-structure; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| code | varchar(64) | no | — |
| name | varchar(200) | no | — |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, code). Checks: version >= 1.

## students

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| local_reference | varchar(64) | no | — |
| legal_name | varchar(200) | no | — |
| preferred_name | varchar(200) | yes | — |
| birth_date | date | yes | — |
| gender_code | varchar(64) | yes | — |
| photo_asset_id | uuid | yes | media_assets.id |
| status | text: prospect, active, inactive, alumni, merged | no | — |
| merged_into_id | uuid | yes | students.id |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, local_reference). Checks: version >= 1.

## student_aliases

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| kind | text: previous_reference, previous_name, source_identifier | no | — |
| value | text | no | — |
| source_connection_id | uuid | yes | integration_connections.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## families

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| label | varchar(200) | no | — |
| status | text: active, ended | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## family_students

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| family_id | uuid | no | families.id |
| student_id | uuid | no | students.id |
| effective_from | date | no | — |
| effective_to | date | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, family_id, student_id, effective_from). Checks: version >= 1.

## guardians

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| legal_name | varchar(200) | no | — |
| preferred_language | varchar(64) | no | — |
| contact_visibility | text: normal, restricted | no | — |
| status | text: active, ended | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## guardian_contacts

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| guardian_id | uuid | no | guardians.id |
| kind | text: email, phone, address | no | — |
| value | text | no | — |
| verified_at | timestamptz | yes | — |
| channel_allowed | boolean | no | — |
| purpose | varchar(64) | no | — |
| is_primary | boolean | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## guardian_links

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| guardian_id | uuid | no | guardians.id |
| relationship | varchar(64) | no | — |
| status | text: pending, verified, active, restricted, rejected, revoked, ended | no | — |
| authority_evidence_id | uuid | yes | objects.id |
| effective_from | date | no | — |
| effective_to | date | yes | — |
| verified_by_user_id | uuid | yes | users.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## guardian_access_grants

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| guardian_link_id | uuid | no | guardian_links.id |
| membership_id | uuid | no | tenant_memberships.id |
| allowed_purposes | jsonb | no | — |
| restrictions | jsonb | no | — |
| access_version | integer | no | — |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |
| revoked_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## student_user_bindings

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| membership_id | uuid | no | tenant_memberships.id |
| verified_at | timestamptz | no | — |
| policy_version_id | uuid | no | policy_versions.id |
| status | text: active, revoked | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, student_id, membership_id). Checks: version >= 1.

## guardian_user_bindings

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| guardian_id | uuid | no | guardians.id |
| membership_id | uuid | no | tenant_memberships.id |
| verified_at | timestamptz | no | — |
| status | text: active, revoked | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, guardian_id, membership_id). Checks: version >= 1.

## student_contact_authorities

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| guardian_id | uuid | yes | guardians.id |
| name | varchar(200) | no | — |
| contact_value | text | no | — |
| purpose | text: pickup, emergency, medical_consent | no | — |
| evidence_object_id | uuid | yes | objects.id |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |
| status | text: pending, active, revoked | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## duplicate_cases

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| source_student_id | uuid | no | students.id |
| candidate_student_id | uuid | no | students.id |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: reviewing, distinct, approved_merge, merged, reversed | no | — |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## enrolments

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| school_id | uuid | no | schools.id |
| programme_id | uuid | no | programmes.id |
| academic_year_id | uuid | no | academic_years.id |
| section_id | uuid | no | sections.id |
| effective_from | date | no | — |
| effective_to | date | yes | — |
| status | text: draft, approved, scheduled, active, ended, cancelled | no | — |
| billable | boolean | no | — |
| source_application_id | uuid | yes | applications.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; School/year/programme/section compatible; overlap only explicitly approved.

## enrolment_amendments

Owner: students; feature: F03; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| enrolment_id | uuid | no | enrolments.id |
| workflow_id | uuid | no | workflow_instances.id |
| before_snapshot | jsonb | no | — |
| after_snapshot | jsonb | no | — |
| effective_on | date | no | — |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## capacity_reservations

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| section_id | uuid | no | sections.id |
| application_id | uuid | yes | applications.id |
| student_id | uuid | yes | students.id |
| quantity | integer | no | — |
| expires_at | timestamptz | no | — |
| status | text: active, consumed, expired, cancelled | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; quantity > 0; exactly one applicant/student.

## lifecycle_requests

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| kind | text: withdraw, internal_transfer, graduate, correct_placement | no | — |
| source_enrolment_id | uuid | no | enrolments.id |
| destination_section_id | uuid | yes | sections.id |
| effective_on | date | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: requested, accepted, approved, scheduled, applied, cancelled, failed | no | — |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## rollover_batches

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| source_year_id | uuid | no | academic_years.id |
| destination_year_id | uuid | no | academic_years.id |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: draft, validated, approved, scheduled, applying, completed, completed_with_exceptions | no | — |
| effective_on | date | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## rollover_items

Owner: students; feature: F03; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| batch_id | uuid | no | rollover_batches.id |
| student_id | uuid | no | students.id |
| source_enrolment_id | uuid | no | enrolments.id |
| progression_decision_id | uuid | yes | progression_decisions.id |
| destination_section_id | uuid | yes | sections.id |
| applied_enrolment_id | uuid | yes | enrolments.id |
| status | text: pending, applied, failed, excluded | no | — |
| error_code | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, batch_id, student_id, source_enrolment_id). Checks: version >= 1.

## staff_profiles

Owner: workforce; feature: F05; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| legal_name | varchar(200) | no | — |
| staff_reference | varchar(64) | no | — |
| status | text: active, inactive | no | — |
| emergency_contact | text | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, staff_reference). Checks: version >= 1.

## staff_user_bindings

Owner: workforce; feature: F05; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| staff_id | uuid | no | staff_profiles.id |
| membership_id | uuid | no | tenant_memberships.id |
| verified_at | timestamptz | no | — |
| status | text: active, revoked | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, staff_id, membership_id). Checks: version >= 1.

## employment_periods

Owner: workforce; feature: F05; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| staff_id | uuid | no | staff_profiles.id |
| school_id | uuid | no | schools.id |
| accounting_entity_id | uuid | no | accounting_entities.id |
| kind | text: employee, contractor, visiting | no | — |
| starts_on | date | no | — |
| ends_on | date | yes | — |
| status | text: proposed, approved, scheduled, active, suspended, ended | no | — |
| contract_object_id | uuid | yes | objects.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## teaching_assignments

Owner: academic-structure; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| employment_id | uuid | no | employment_periods.id |
| section_id | uuid | yes | sections.id |
| teaching_group_id | uuid | yes | teaching_groups.id |
| subject_id | uuid | yes | subjects.id |
| kind | text: class_teacher, subject_teacher, substitute | no | — |
| starts_on | date | no | — |
| ends_on | date | yes | — |
| source_assignment_id | uuid | yes | teaching_assignments.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Exactly one section/group target; dates within permitted employment.

## handover_tasks

Owner: workforce; feature: F05; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| employment_id | uuid | yes | employment_periods.id |
| owner_module | varchar(64) | no | — |
| source_type | varchar(64) | no | — |
| source_id | uuid | no | — |
| assigned_membership_id | uuid | no | tenant_memberships.id |
| status | text: open, acknowledged, completed, waived | no | — |
| due_at | timestamptz | no | — |
| reason | text | no | — |
| resolution | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## leave_policies

Owner: workforce; feature: F05; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| code | varchar(64) | no | — |
| sequence | integer | no | — |
| rule_payload | jsonb | no | — |
| effective_from | date | no | — |
| effective_to | date | yes | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, code, sequence). Checks: version >= 1.

## leave_balances

Owner: workforce; feature: F05; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| employment_id | uuid | no | employment_periods.id |
| policy_id | uuid | no | leave_policies.id |
| year_label | varchar(64) | no | — |
| accrued | numeric(20,6) | no | — |
| taken | numeric(20,6) | no | — |
| reserved | numeric(20,6) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, employment_id, policy_id, year_label). Checks: version >= 1.

## leave_requests

Owner: workforce; feature: F05; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| employment_id | uuid | no | employment_periods.id |
| policy_id | uuid | no | leave_policies.id |
| starts_on | date | no | — |
| ends_on | date | no | — |
| quantity | numeric(20,6) | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: draft, submitted, approved, rejected, taken, cancelled, corrected | no | — |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## leave_movements

Owner: workforce; feature: F05; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| balance_id | uuid | no | leave_balances.id |
| request_id | uuid | yes | leave_requests.id |
| kind | text: accrual, reserve, take, release, adjust | no | — |
| quantity | numeric(20,6) | no | — |
| source_key | varchar(64) | no | — |
| effective_on | date | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1.

## staff_asset_assignments

Owner: workforce; feature: F05; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| staff_id | uuid | no | staff_profiles.id |
| asset_reference | varchar(64) | no | — |
| assigned_on | date | no | — |
| returned_on | date | yes | — |
| condition | text | yes | — |
| status | text: assigned, returned, lost, waived | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## curriculum_versions

Owner: academics; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| name | varchar(200) | no | — |
| sequence | integer | no | — |
| status | text: draft, reviewed, approved, effective, superseded | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| effective_from | date | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, name, sequence). Checks: version >= 1.

## curriculum_subjects

Owner: academics; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| curriculum_version_id | uuid | no | curriculum_versions.id |
| grade_id | uuid | no | grades.id |
| subject_id | uuid | no | subjects.id |
| compulsory | boolean | no | — |
| credit_units | numeric(20,6) | no | — |
| weekly_minutes | integer | no | — |
| prerequisites | jsonb | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, curriculum_version_id, grade_id, subject_id). Checks: version >= 1.

## teaching_groups

Owner: academics; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| academic_year_id | uuid | no | academic_years.id |
| subject_id | uuid | no | subjects.id |
| name | varchar(200) | no | — |
| capacity | integer | no | — |
| status | text: draft, active, closed | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## subject_enrolments

Owner: academics; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| enrolment_id | uuid | no | enrolments.id |
| curriculum_subject_id | uuid | no | curriculum_subjects.id |
| teaching_group_id | uuid | yes | teaching_groups.id |
| status | text: requested, reserved, approved, active, withdrawn, rejected | no | — |
| effective_from | date | no | — |
| effective_to | date | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## rooms

Owner: academics; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| campus_id | uuid | no | campuses.id |
| code | varchar(64) | no | — |
| capacity | integer | no | — |
| resource_tags | jsonb | no | — |
| status | text: active, unavailable, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, campus_id, code). Checks: version >= 1.

## timetable_versions

Owner: academics; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| academic_year_id | uuid | no | academic_years.id |
| sequence | integer | no | — |
| effective_from | date | no | — |
| effective_to | date | yes | — |
| status | text: draft, checked, reviewed, published, superseded | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, academic_year_id, sequence). Checks: version >= 1.

## timetable_slots

Owner: academics; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| timetable_version_id | uuid | no | timetable_versions.id |
| assignment_id | uuid | no | teaching_assignments.id |
| room_id | uuid | yes | rooms.id |
| weekday | integer | no | — |
| start_minute | integer | no | — |
| end_minute | integer | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; weekday between 1 and 7; 0 <= start_minute < end_minute <= 1440; overlap/travel constraint.

## calendar_exceptions

Owner: academic-structure; feature: F04; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| campus_id | uuid | yes | campuses.id |
| local_date | date | no | — |
| kind | text: holiday, half_day, closure, special_session | no | — |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## attendance_sessions

Owner: attendance; feature: F06; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| section_id | uuid | yes | sections.id |
| teaching_group_id | uuid | yes | teaching_groups.id |
| local_date | date | no | — |
| kind | text: daily, session, rollcall | no | — |
| status | text: open, draft, submitted, locked, cancelled | no | — |
| roster_version | integer | no | — |
| locked_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Exactly one section/group target.

## attendance_roster_items

Owner: attendance; feature: F06; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| session_id | uuid | no | attendance_sessions.id |
| student_id | uuid | no | students.id |
| enrolment_id | uuid | no | enrolments.id |
| source_version | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, session_id, student_id). Checks: version >= 1.

## attendance_entries

Owner: attendance; feature: F06; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| roster_item_id | uuid | no | attendance_roster_items.id |
| code | text: unknown, present, absent, late, authorised_leave | no | — |
| recorded_by_user_id | uuid | no | users.id |
| recorded_at | timestamptz | no | — |
| minutes_late | integer | yes | — |
| note | text | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, roster_item_id). Checks: version >= 1.

## attendance_amendments

Owner: attendance; feature: F06; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entry_id | uuid | no | attendance_entries.id |
| workflow_id | uuid | no | workflow_instances.id |
| previous_code | varchar(64) | no | — |
| new_code | varchar(64) | no | — |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## absence_followups

Owner: attendance; feature: F06; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entry_id | uuid | no | attendance_entries.id |
| assigned_membership_id | uuid | no | tenant_memberships.id |
| status | text: open, contacted, resolved, escalated | no | — |
| due_at | timestamptz | no | — |
| resolution | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## grading_schemes

Owner: assessment; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| name | varchar(200) | no | — |
| sequence | integer | no | — |
| rules | jsonb | no | — |
| status | text: draft, approved, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, name, sequence). Checks: version >= 1.

## assessment_definitions

Owner: assessment; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| academic_year_id | uuid | no | academic_years.id |
| term_id | uuid | yes | terms.id |
| subject_id | uuid | no | subjects.id |
| scheme_id | uuid | no | grading_schemes.id |
| name | varchar(200) | no | — |
| status | text: draft, approved, open, closed | no | — |
| opens_at | timestamptz | no | — |
| closes_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## assessment_components

Owner: assessment; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| assessment_id | uuid | no | assessment_definitions.id |
| code | varchar(64) | no | — |
| max_mark | numeric(20,8) | no | — |
| weight | numeric(20,8) | no | — |
| sequence | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, assessment_id, code). Checks: version >= 1; max_mark > 0; weight >= 0; scheme validates total weights.

## assessment_attempts

Owner: assessment; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| assessment_id | uuid | no | assessment_definitions.id |
| student_id | uuid | no | students.id |
| enrolment_id | uuid | no | enrolments.id |
| attempt_number | integer | no | — |
| status | text: draft, submitted, moderated, approved, reopened | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, assessment_id, student_id, attempt_number). Checks: version >= 1.

## marks

Owner: assessment; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| attempt_id | uuid | no | assessment_attempts.id |
| component_id | uuid | no | assessment_components.id |
| mark | numeric(20,8) | yes | — |
| category | text: scored, absent, exempt, missing | no | — |
| entered_by_user_id | uuid | no | users.id |
| entered_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, attempt_id, component_id). Checks: version >= 1; scored requires mark within component range; other categories mark NULL.

## moderation_records

Owner: assessment; feature: F09; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| attempt_id | uuid | no | assessment_attempts.id |
| reviewer_user_id | uuid | no | users.id |
| reviewed_version | integer | no | — |
| decision | text: accept, revise | no | — |
| reason | text | no | — |
| decided_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## result_publications

Owner: assessment; feature: F09; scope: tenant; history: snapshot.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| assessment_id | uuid | no | assessment_definitions.id |
| sequence | integer | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| approved_snapshot | jsonb | no | — |
| published_at | timestamptz | no | — |
| supersedes_id | uuid | yes | result_publications.id |
| status | text: published, superseded, withdrawn | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, student_id, assessment_id, sequence). Checks: version >= 1.

## progression_decisions

Owner: assessment; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| source_enrolment_id | uuid | no | enrolments.id |
| destination_grade_id | uuid | yes | grades.id |
| type | text: promote, repeat, conditional, move_down, skip, graduate | no | — |
| status | text: draft, reviewed, approved, applied, superseded | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| evidence_snapshot | jsonb | no | — |
| sequence | integer | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## learning_objectives

Owner: progress-support; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| subject_id | uuid | yes | subjects.id |
| code | varchar(64) | no | — |
| description | text | no | — |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, code). Checks: version >= 1.

## observations

Owner: progress-support; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| objective_id | uuid | yes | learning_objectives.id |
| author_user_id | uuid | no | users.id |
| observed_on | date | no | — |
| body | text | no | — |
| visibility | text: internal, restricted, approved_family | no | — |
| status | text: draft, reviewed, approved, withdrawn | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## observation_evidence

Owner: progress-support; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| observation_id | uuid | no | observations.id |
| object_id | uuid | no | objects.id |
| description | text | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, observation_id, object_id). Checks: version >= 1.

## support_plans

Owner: progress-support; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| assigned_membership_id | uuid | no | tenant_memberships.id |
| objectives | jsonb | no | — |
| status | text: draft, reviewed, active, review_due, completed, closed | no | — |
| review_on | date | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## support_reviews

Owner: progress-support; feature: F09; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| plan_id | uuid | no | support_plans.id |
| reviewer_user_id | uuid | no | users.id |
| reviewed_on | date | no | — |
| outcome | text | no | — |
| next_review_on | date | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## parent_summaries

Owner: progress-support; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| plan_id | uuid | yes | support_plans.id |
| body | text | no | — |
| status | text: draft, approved, published, superseded | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| published_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## summary_observations

Owner: progress-support; feature: F09; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| summary_id | uuid | no | parent_summaries.id |
| observation_id | uuid | no | observations.id |

PK: tenant_id, id. Unique: (id); (tenant_id, summary_id, observation_id). Checks: version >= 1.

## enquiries

Owner: admissions; feature: F12; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| applicant_name | varchar(200) | no | — |
| contact_value | text | no | — |
| source | varchar(64) | no | — |
| status | text: new, assigned, contacted, converted, closed | no | — |
| consent_recorded_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## applications

Owner: admissions; feature: F12; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| enquiry_id | uuid | yes | enquiries.id |
| desired_year_id | uuid | no | academic_years.id |
| desired_grade_id | uuid | no | grades.id |
| applicant_name | varchar(200) | no | — |
| birth_date | date | yes | — |
| contact_value | text | no | — |
| status | text: draft, submitted, reviewing, waitlisted, offered, rejected, accepted, enrolment_pending, enrolled, withdrawn | no | — |
| student_id | uuid | yes | students.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## application_documents

Owner: admissions; feature: F12; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| application_id | uuid | no | applications.id |
| object_id | uuid | no | objects.id |
| requirement_code | varchar(64) | no | — |
| status | text: uploaded, accepted, rejected | no | — |
| reviewer_user_id | uuid | yes | users.id |
| reason | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## application_evaluations

Owner: admissions; feature: F12; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| application_id | uuid | no | applications.id |
| reviewer_user_id | uuid | no | users.id |
| outcome | text: eligible, ineligible, needs_review | no | — |
| internal_notes | text | no | — |
| evaluated_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## offers

Owner: admissions; feature: F12; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| application_id | uuid | no | applications.id |
| section_id | uuid | no | sections.id |
| reservation_id | uuid | yes | capacity_reservations.id |
| workflow_id | uuid | no | workflow_instances.id |
| conditions | jsonb | no | — |
| expires_at | timestamptz | no | — |
| status | text: draft, approved, issued, accepted, expired, withdrawn | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## offer_acceptances

Owner: admissions; feature: F12; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| offer_id | uuid | no | offers.id |
| accepted_at | timestamptz | no | — |
| acceptance_token_hash | bytea | no | — |
| handoff_key | varchar(64) | no | — |
| created_enrolment_id | uuid | yes | enrolments.id |
| status | text: pending, applied, failed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, offer_id); (tenant_id, handoff_key). Checks: version >= 1.

## notices

Owner: communication; feature: F11; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | yes | schools.id |
| purpose | text: transaction, academic, service, marketing, safety, security, closure | no | — |
| title | varchar(200) | no | — |
| body | text | no | — |
| locale | varchar(64) | no | — |
| audience_definition | jsonb | no | — |
| workflow_id | uuid | yes | workflow_instances.id |
| status | text: draft, approved, scheduled, dispatching, completed, completed_with_failures, cancelled | no | — |
| scheduled_at | timestamptz | yes | — |
| acknowledgement_required | boolean | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## audience_snapshots

Owner: communication; feature: F11; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| notice_id | uuid | no | notices.id |
| sequence | integer | no | — |
| selection_version | integer | no | — |
| selected_at | timestamptz | no | — |
| eligible_count | integer | no | — |
| excluded_count | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, notice_id, sequence). Checks: version >= 1.

## message_jobs

Owner: communication; feature: F11; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| notice_id | uuid | no | notices.id |
| audience_snapshot_id | uuid | no | audience_snapshots.id |
| guardian_contact_id | uuid | yes | guardian_contacts.id |
| recipient_membership_id | uuid | yes | tenant_memberships.id |
| contact_value | text | no | — |
| channel | text: portal, email, sms, push, voice | no | — |
| source_key | varchar(64) | no | — |
| status | text: queued, sending, accepted, delivered, failed, suppressed, unknown | no | — |
| next_attempt_at | timestamptz | yes | — |
| attempt_count | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1.

## message_deliveries

Owner: communication; feature: F11; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| job_id | uuid | no | message_jobs.id |
| provider | varchar(64) | no | — |
| provider_message_id | text | yes | — |
| status | text: accepted, delivered, failed, unknown | no | — |
| occurred_at | timestamptz | no | — |
| safe_provider_code | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## acknowledgements

Owner: communication; feature: F11; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| notice_id | uuid | no | notices.id |
| membership_id | uuid | no | tenant_memberships.id |
| acknowledged_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, notice_id, membership_id). Checks: version >= 1.

## parent_cases

Owner: parent-service; feature: F13; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| submitted_by_membership_id | uuid | no | tenant_memberships.id |
| kind | varchar(64) | no | — |
| severity | text: normal, urgent, restricted | no | — |
| title | varchar(200) | no | — |
| body | text | no | — |
| status | text: submitted, triaged, assigned, in_progress, awaiting_response, resolved, confirmed, closed, reopened | no | — |
| due_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## case_assignments

Owner: parent-service; feature: F13; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| case_id | uuid | no | parent_cases.id |
| membership_id | uuid | no | tenant_memberships.id |
| purpose | varchar(64) | no | — |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## case_responses

Owner: parent-service; feature: F13; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| case_id | uuid | no | parent_cases.id |
| author_membership_id | uuid | no | tenant_memberships.id |
| body | text | no | — |
| visibility | text: family, internal, restricted | no | — |
| sent_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## case_commitments

Owner: parent-service; feature: F13; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| case_id | uuid | no | parent_cases.id |
| assigned_membership_id | uuid | no | tenant_memberships.id |
| description | text | no | — |
| due_at | timestamptz | no | — |
| status | text: open, completed, cancelled | no | — |
| completed_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## case_resolutions

Owner: parent-service; feature: F13; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| case_id | uuid | no | parent_cases.id |
| resolution | text | no | — |
| resolved_by_membership_id | uuid | no | tenant_memberships.id |
| resolved_at | timestamptz | no | — |
| confirmed_by_membership_id | uuid | yes | tenant_memberships.id |
| confirmed_at | timestamptz | yes | — |
| closure_rule | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## meetings

Owner: parent-service; feature: F13; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| organiser_membership_id | uuid | no | tenant_memberships.id |
| starts_at | timestamptz | no | — |
| ends_at | timestamptz | no | — |
| timezone | varchar(64) | no | — |
| status | text: requested, confirmed, attended, no_show, cancelled | no | — |
| agenda | text | no | — |
| location_or_link | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## meeting_participants

Owner: parent-service; feature: F13; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| meeting_id | uuid | no | meetings.id |
| membership_id | uuid | no | tenant_memberships.id |
| status | text: invited, accepted, declined, attended | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, meeting_id, membership_id). Checks: version >= 1.

## reenrolment_intentions

Owner: parent-service; feature: F13; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| year_id | uuid | no | academic_years.id |
| stated_by_membership_id | uuid | no | tenant_memberships.id |
| intention | text: confirmed, undecided, declined | no | — |
| stated_at | timestamptz | no | — |
| reason | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## payer_accounts

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| name | varchar(200) | no | — |
| guardian_id | uuid | yes | guardians.id |
| student_id | uuid | yes | students.id |
| staff_id | uuid | yes | staff_profiles.id |
| external_sponsor_reference | varchar(64) | yes | — |
| contact_value | text | yes | — |
| status | text: active, ended | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; At most one typed party reference; external sponsor explicitly verified.

## payer_user_bindings

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| payer_id | uuid | no | payer_accounts.id |
| membership_id | uuid | no | tenant_memberships.id |
| verified_at | timestamptz | no | — |
| status | text: active, revoked | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, payer_id, membership_id). Checks: version >= 1.

## fee_schedule_versions

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| entity_id | uuid | no | accounting_entities.id |
| year_id | uuid | no | academic_years.id |
| name | varchar(200) | no | — |
| sequence | integer | no | — |
| currency | char(3) | no | currencies.code |
| eligibility_rules | jsonb | no | — |
| status | text: draft, approved, active, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, year_id, name, sequence). Checks: version >= 1.

## fee_schedule_lines

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| schedule_id | uuid | no | fee_schedule_versions.id |
| code | varchar(64) | no | — |
| amount | numeric(20,4) | no | — |
| due_on | date | no | — |
| charge_category | varchar(64) | no | — |
| proration_rule | varchar(64) | no | — |
| refund_rule | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, schedule_id, code). Checks: version >= 1; amount >= 0.

## charge_batches

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| schedule_id | uuid | no | fee_schedule_versions.id |
| occurrence_key | varchar(64) | no | — |
| status | text: draft, validated, approved, applying, completed, completed_with_exceptions | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, schedule_id, occurrence_key). Checks: version >= 1.

## charges

Owner: fees; feature: F07; scope: tenant; history: posting.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | yes | students.id |
| entity_id | uuid | no | accounting_entities.id |
| payer_id | uuid | no | payer_accounts.id |
| schedule_line_id | uuid | yes | fee_schedule_lines.id |
| batch_id | uuid | yes | charge_batches.id |
| currency | char(3) | no | currencies.code |
| amount | numeric(20,4) | no | — |
| due_on | date | no | — |
| category | varchar(64) | no | — |
| source_module | varchar(64) | no | — |
| source_key | varchar(64) | no | — |
| status | text: draft, posted, voided | no | — |
| posted_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, source_module, source_key). Checks: version >= 1; amount >= 0; posted financial fields immutable.

## payer_obligations

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| charge_id | uuid | no | charges.id |
| payer_id | uuid | no | payer_accounts.id |
| responsible_amount | numeric(20,4) | no | — |
| authority_evidence_id | uuid | yes | objects.id |
| effective_from | date | no | — |
| effective_to | date | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, charge_id, payer_id, effective_from). Checks: version >= 1; Sum responsibility bounded by obligation under approved policy.

## concessions

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| charge_id | uuid | no | charges.id |
| amount | numeric(20,4) | no | — |
| reason | text | no | — |
| evidence_object_id | uuid | yes | objects.id |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: requested, reviewed, approved, rejected, applied, cancelled | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; amount > 0.

## fee_adjustments

Owner: fees; feature: F07; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| charge_id | uuid | no | charges.id |
| concession_id | uuid | yes | concessions.id |
| reverses_id | uuid | yes | fee_adjustments.id |
| signed_amount | numeric(20,4) | no | — |
| reason | text | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| posted_at | timestamptz | no | — |
| source_key | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1.

## instalment_agreements

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| payer_id | uuid | no | payer_accounts.id |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: draft, approved, active, completed, cancelled, defaulted | no | — |
| terms | jsonb | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## instalment_lines

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| agreement_id | uuid | no | instalment_agreements.id |
| charge_id | uuid | no | charges.id |
| amount | numeric(20,4) | no | — |
| due_on | date | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; amount > 0.

## fee_disputes

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| charge_id | uuid | no | charges.id |
| payer_id | uuid | no | payer_accounts.id |
| held_amount | numeric(20,4) | no | — |
| reason | text | no | — |
| status | text: open, reviewing, upheld, rejected, resolved | no | — |
| suppress_reminder | boolean | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## merchant_accounts

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| provider | varchar(64) | no | — |
| provider_merchant_id | text | no | — |
| currency | char(3) | no | currencies.code |
| credential_secret_ref | text | no | — |
| status | text: test, active, rotating, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, provider, provider_merchant_id). Checks: version >= 1.

## payment_intents

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| merchant_id | uuid | no | merchant_accounts.id |
| payer_id | uuid | no | payer_accounts.id |
| amount | numeric(20,4) | no | — |
| currency | char(3) | no | currencies.code |
| provider_intent_id | text | yes | — |
| idempotency_key | varchar(64) | no | — |
| payload_hash | bytea | no | — |
| status | text: created, pending, succeeded, failed, expired, cancelled, unknown | no | — |
| expires_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, merchant_id, idempotency_key); (tenant_id, merchant_id, provider_intent_id). Checks: version >= 1; amount > 0.

## intent_charges

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| intent_id | uuid | no | payment_intents.id |
| charge_id | uuid | no | charges.id |
| requested_amount | numeric(20,4) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, intent_id, charge_id). Checks: version >= 1; requested_amount > 0.

## payment_transactions

Owner: payments; feature: F08; scope: tenant; history: posting.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| intent_id | uuid | yes | payment_intents.id |
| merchant_id | uuid | yes | merchant_accounts.id |
| entity_id | uuid | no | accounting_entities.id |
| payer_id | uuid | yes | payer_accounts.id |
| provider | varchar(64) | yes | — |
| provider_transaction_id | text | yes | — |
| method | text: online, cash, bank, cheque | no | — |
| amount | numeric(20,4) | no | — |
| currency | char(3) | no | currencies.code |
| status | text: pending_clearance, confirmed, failed, reversed, unknown | no | — |
| received_at | timestamptz | no | — |
| confirmed_at | timestamptz | yes | — |
| reference | text | no | — |
| source_key | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, source_key); (tenant_id, merchant_id, provider_transaction_id). Checks: version >= 1; amount > 0.

## payment_allocations

Owner: payments; feature: F08; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| transaction_id | uuid | no | payment_transactions.id |
| charge_id | uuid | no | charges.id |
| amount | numeric(20,4) | no | — |
| kind | text: allocate, release | no | — |
| reverses_id | uuid | yes | payment_allocations.id |
| source_key | varchar(64) | no | — |
| posted_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1; amount > 0; cumulative amount bounded by confirmed money and liability; same entity/currency.

## receipt_series

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| code | varchar(64) | no | — |
| fiscal_label | varchar(64) | no | — |
| next_number | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, code, fiscal_label). Checks: version >= 1; next_number > 0; allocation locked.

## receipts

Owner: payments; feature: F08; scope: tenant; history: snapshot.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| transaction_id | uuid | no | payment_transactions.id |
| series_id | uuid | no | receipt_series.id |
| number | integer | no | — |
| issued_document_id | uuid | yes | issued_documents.id |
| status | text: issued, voided, superseded | no | — |
| issued_at | timestamptz | no | — |
| void_reason | text | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, series_id, number); (tenant_id, transaction_id). Checks: version >= 1.

## refund_cases

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| transaction_id | uuid | no | payment_transactions.id |
| amount | numeric(20,4) | no | — |
| currency | char(3) | no | currencies.code |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: requested, approved, submitted, succeeded, failed, unknown, cancelled | no | — |
| provider_refund_id | text | yes | — |
| source_key | varchar(64) | no | — |
| reason | text | no | — |
| submitted_at | timestamptz | yes | — |
| completed_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1; amount > 0; concurrent approved refunds reserve eligible funds.

## chargeback_cases

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| transaction_id | uuid | no | payment_transactions.id |
| provider_case_id | text | no | — |
| amount | numeric(20,4) | no | — |
| status | text: open, disputed, won, lost, resolved | no | — |
| evidence_object_id | uuid | yes | objects.id |
| deadline_at | timestamptz | yes | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, provider_case_id). Checks: version >= 1.

## provider_events

Owner: payments; feature: F08; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| merchant_id | uuid | no | merchant_accounts.id |
| provider_event_id | text | no | — |
| event_type | varchar(64) | no | — |
| transaction_ref | text | no | — |
| signature_verified | boolean | no | — |
| safe_payload | jsonb | no | — |
| received_at | timestamptz | no | — |
| status | text: received, applied, quarantined, duplicate, failed | no | — |
| error_code | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, merchant_id, provider_event_id). Checks: version >= 1.

## settlements

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| merchant_id | uuid | no | merchant_accounts.id |
| provider_settlement_id | text | no | — |
| currency | char(3) | no | currencies.code |
| gross_amount | numeric(20,4) | no | — |
| fee_amount | numeric(20,4) | no | — |
| refund_amount | numeric(20,4) | no | — |
| net_amount | numeric(20,4) | no | — |
| settled_on | date | no | — |
| status | text: imported, matched, exception, reconciled | no | — |
| bank_evidence_id | uuid | yes | objects.id |

PK: tenant_id, id. Unique: (id); (tenant_id, merchant_id, provider_settlement_id). Checks: version >= 1.

## settlement_lines

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| settlement_id | uuid | no | settlements.id |
| transaction_id | uuid | yes | payment_transactions.id |
| refund_id | uuid | yes | refund_cases.id |
| kind | text: payment, refund, fee, adjustment | no | — |
| amount | numeric(20,4) | no | — |
| source_line_id | text | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, settlement_id, source_line_id). Checks: version >= 1.

## financial_exceptions

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| transaction_id | uuid | yes | payment_transactions.id |
| settlement_id | uuid | yes | settlements.id |
| owner_membership_id | uuid | no | tenant_memberships.id |
| kind | varchar(64) | no | — |
| status | text: open, reviewing, resolved, accepted | no | — |
| amount | numeric(20,4) | yes | — |
| currency | char(3) | yes | currencies.code |
| reason | text | no | — |
| resolution | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## cashier_sessions

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| cashier_membership_id | uuid | no | tenant_memberships.id |
| local_date | date | no | — |
| opening_amount | numeric(20,4) | no | — |
| counted_amount | numeric(20,4) | yes | — |
| expected_amount | numeric(20,4) | yes | — |
| status | text: open, closing, closed, exception | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## cash_deposits

Owner: payments; feature: F08; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| cashier_session_id | uuid | no | cashier_sessions.id |
| amount | numeric(20,4) | no | — |
| deposited_on | date | no | — |
| bank_reference | text | no | — |
| evidence_object_id | uuid | yes | objects.id |
| status | text: recorded, verified, exception | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## service_contracts

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| payer_id | uuid | no | payer_accounts.id |
| kind | text: transport, boarding, meals, activity, materials | no | — |
| source_owner | varchar(64) | no | — |
| source_id | uuid | no | — |
| policy_version_id | uuid | no | policy_versions.id |
| effective_from | date | no | — |
| effective_to | date | yes | — |
| status | text: proposed, active, ending, ended | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## service_restrictions

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| contract_id | uuid | no | service_contracts.id |
| workflow_id | uuid | no | workflow_instances.id |
| policy_version_id | uuid | no | policy_versions.id |
| trigger_charge_id | uuid | yes | charges.id |
| status | text: review_pending, notice_pending, scheduled, restricted, on_hold, restoration_pending, ended | no | — |
| effective_at | timestamptz | no | — |
| expires_at | timestamptz | yes | — |
| reason | text | no | — |
| balance_version | integer | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## restriction_notices

Owner: fees; feature: F07; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| restriction_id | uuid | no | service_restrictions.id |
| notice_id | uuid | no | notices.id |
| acknowledged_at | timestamptz | yes | — |
| alternate_handover_evidence_id | uuid | yes | objects.id |

PK: tenant_id, id. Unique: (id); (tenant_id, restriction_id, notice_id). Checks: version >= 1.

## learning_resources

Owner: learning; feature: F14; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| subject_id | uuid | yes | subjects.id |
| title | varchar(200) | no | — |
| status | text: active, archived | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## learning_resource_versions

Owner: learning; feature: F14; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| resource_id | uuid | no | learning_resources.id |
| sequence | integer | no | — |
| author_user_id | uuid | no | users.id |
| body | text | yes | — |
| object_id | uuid | yes | objects.id |
| status | text: draft, published, withdrawn | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, resource_id, sequence). Checks: version >= 1.

## learning_assignments

Owner: learning; feature: F14; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| assignment_id | uuid | no | teaching_assignments.id |
| resource_version_id | uuid | yes | learning_resource_versions.id |
| title | varchar(200) | no | — |
| instructions | text | no | — |
| due_at | timestamptz | no | — |
| status | text: draft, published, withdrawn, closed | no | — |
| late_policy | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## assignment_recipients

Owner: learning; feature: F14; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| learning_assignment_id | uuid | no | learning_assignments.id |
| student_id | uuid | no | students.id |
| enrolment_id | uuid | no | enrolments.id |
| extension_until | timestamptz | yes | — |
| status | text: eligible, withdrawn | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, learning_assignment_id, student_id). Checks: version >= 1.

## submissions

Owner: learning; feature: F14; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| recipient_id | uuid | no | assignment_recipients.id |
| attempt_number | integer | no | — |
| body | text | yes | — |
| object_id | uuid | yes | objects.id |
| submitted_at | timestamptz | yes | — |
| status | text: draft, uploaded, submitted, returned, accepted | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, recipient_id, attempt_number). Checks: version >= 1.

## feedback

Owner: learning; feature: F14; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| submission_id | uuid | no | submissions.id |
| author_user_id | uuid | no | users.id |
| body | text | no | — |
| status | text: draft, released, superseded | no | — |
| released_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## media_assets

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| object_id | uuid | no | objects.id |
| uploaded_by_user_id | uuid | no | users.id |
| title | varchar(200) | no | — |
| status | text: quarantined, private_approved, rejected, archived | no | — |
| captured_on | date | yes | — |
| metadata | jsonb | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## media_derivatives

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| asset_id | uuid | no | media_assets.id |
| object_id | uuid | no | objects.id |
| kind | text: thumbnail, public_image, video_preview | no | — |
| location_metadata_removed | boolean | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, asset_id, kind, object_id). Checks: version >= 1.

## media_albums

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| title | varchar(200) | no | — |
| status | text: draft, approved, archived | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## media_album_assets

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| album_id | uuid | no | media_albums.id |
| asset_id | uuid | no | media_assets.id |
| sequence | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, album_id, asset_id). Checks: version >= 1.

## media_subjects

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| asset_id | uuid | no | media_assets.id |
| student_id | uuid | yes | students.id |
| staff_id | uuid | yes | staff_profiles.id |
| identified | boolean | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Exactly one student/staff subject.

## publication_consents

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | yes | students.id |
| staff_id | uuid | yes | staff_profiles.id |
| guardian_authority_id | uuid | yes | student_contact_authorities.id |
| purpose | varchar(64) | no | — |
| audience | text: private_family, school, public | no | — |
| evidence_object_id | uuid | no | objects.id |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |
| revoked_at | timestamptz | yes | — |
| status | text: pending, verified, active, disputed, revoked, expired | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## media_consent_coverage

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| consent_id | uuid | no | publication_consents.id |
| asset_id | uuid | no | media_assets.id |

PK: tenant_id, id. Unique: (id); (tenant_id, consent_id, asset_id). Checks: version >= 1.

## media_visibility_grants

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| asset_id | uuid | no | media_assets.id |
| scope_id | uuid | no | scope_bindings.id |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, asset_id, scope_id, effective_from). Checks: version >= 1.

## public_media_versions

Owner: media; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| asset_id | uuid | no | media_assets.id |
| derivative_id | uuid | no | media_derivatives.id |
| workflow_id | uuid | no | workflow_instances.id |
| published_at | timestamptz | yes | — |
| revoked_at | timestamptz | yes | — |
| status | text: approved, published, revocation_pending, revoked, superseded | no | — |
| sequence | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, asset_id, sequence). Checks: version >= 1.

## document_templates

Owner: documents; feature: F10; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | yes | schools.id |
| kind | text: receipt, report, certificate, transfer, payslip, other | no | — |
| name | varchar(200) | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## document_template_versions

Owner: documents; feature: F10; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| template_id | uuid | no | document_templates.id |
| sequence | integer | no | — |
| layout_definition | jsonb | no | — |
| source_schema_key | varchar(64) | no | — |
| status | text: draft, reviewed, approved, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, template_id, sequence). Checks: version >= 1.

## document_issuance_requests

Owner: documents; feature: F10; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| template_version_id | uuid | no | document_template_versions.id |
| source_module | varchar(64) | no | — |
| source_id | uuid | no | — |
| source_version | integer | no | — |
| source_snapshot | jsonb | no | — |
| issuance_key | varchar(64) | no | — |
| status | text: pending, rendering, issued, failed | no | — |
| error_code | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, issuance_key). Checks: version >= 1.

## issued_documents

Owner: documents; feature: F10; scope: tenant; history: snapshot.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| request_id | uuid | no | document_issuance_requests.id |
| object_id | uuid | no | objects.id |
| reference | varchar(64) | no | — |
| issued_at | timestamptz | no | — |
| sensitivity | text: personal, financial, salary, restricted | no | — |
| status | text: issued, superseded, voided | no | — |
| supersedes_id | uuid | yes | issued_documents.id |

PK: tenant_id, id. Unique: (id); (tenant_id, request_id); (tenant_id, reference). Checks: version >= 1.

## document_verification_tokens

Owner: documents; feature: F10; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| document_id | uuid | no | issued_documents.id |
| token_hash | bytea | no | — |
| mode | text: public_minimal, authenticated, disabled | no | — |
| expires_at | timestamptz | yes | — |
| revoked_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, token_hash). Checks: version >= 1.

## website_domains

Owner: website; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | yes | schools.id |
| hostname | text | no | — |
| status | text: requested, verified, routing_ready, active, retired, failed | no | — |
| verification_token_hash | bytea | no | — |
| verified_at | timestamptz | yes | — |
| certificate_expires_at | timestamptz | yes | — |
| renewal_owner_membership_id | uuid | no | tenant_memberships.id |

PK: tenant_id, id. Unique: (id); (tenant_id, hostname). Checks: version >= 1.

## website_pages

Owner: website; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | yes | schools.id |
| slug | varchar(64) | no | — |
| title | varchar(200) | no | — |
| status | text: draft, active, archived | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, slug). Checks: version >= 1.

## website_page_versions

Owner: website; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| page_id | uuid | no | website_pages.id |
| sequence | integer | no | — |
| approved_public_content | jsonb | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: draft, approved, scheduled, live, superseded, archived | no | — |
| publish_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, page_id, sequence). Checks: version >= 1.

## website_media_references

Owner: website; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| page_version_id | uuid | no | website_page_versions.id |
| public_media_version_id | uuid | no | public_media_versions.id |

PK: tenant_id, id. Unique: (id); (tenant_id, page_version_id, public_media_version_id). Checks: version >= 1.

## public_staff_profiles

Owner: website; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| staff_id | uuid | no | staff_profiles.id |
| school_id | uuid | no | schools.id |
| display_name | varchar(200) | no | — |
| public_biography | text | no | — |
| public_photo_version_id | uuid | yes | public_media_versions.id |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: draft, approved, published, withdrawn | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## website_deployments

Owner: website; feature: F15; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| domain_id | uuid | no | website_domains.id |
| source_version_manifest | jsonb | no | — |
| status | text: queued, deploying, live, failed, retired | no | — |
| deployed_at | timestamptz | yes | — |
| source_key | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1.

## suppliers

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| name | varchar(200) | no | — |
| legal_reference | varchar(64) | yes | — |
| contact_value | text | no | — |
| status | text: pending, approved, held, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## supplier_bank_versions

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| supplier_id | uuid | no | suppliers.id |
| sequence | integer | no | — |
| encrypted_details | bytea | no | — |
| key_ref | varchar(64) | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: pending, verified, active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, supplier_id, sequence). Checks: version >= 1.

## purchase_requisitions

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| requested_by_membership_id | uuid | no | tenant_memberships.id |
| purpose | text | no | — |
| budget_reference | varchar(64) | yes | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: draft, submitted, approved, rejected, ordered, cancelled | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## requisition_lines

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| requisition_id | uuid | no | purchase_requisitions.id |
| item_id | uuid | no | inventory_items.id |
| quantity | numeric(20,6) | no | — |
| estimated_unit_price | numeric(20,4) | no | — |
| currency | char(3) | no | currencies.code |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## purchase_orders

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| supplier_id | uuid | no | suppliers.id |
| requisition_id | uuid | yes | purchase_requisitions.id |
| reference | varchar(64) | no | — |
| currency | char(3) | no | currencies.code |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: draft, approved, issued, part_received, received, cancelled, closed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, reference). Checks: version >= 1.

## purchase_order_lines

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| order_id | uuid | no | purchase_orders.id |
| item_id | uuid | no | inventory_items.id |
| quantity | numeric(20,6) | no | — |
| unit_price | numeric(20,4) | no | — |
| unit_code | varchar(64) | no | — |
| due_on | date | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## goods_receipts

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| order_id | uuid | no | purchase_orders.id |
| received_by_membership_id | uuid | no | tenant_memberships.id |
| received_at | timestamptz | no | — |
| source_key | varchar(64) | no | — |
| status | text: draft, accepted, disputed, voided | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1.

## goods_receipt_lines

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| receipt_id | uuid | no | goods_receipts.id |
| order_line_id | uuid | no | purchase_order_lines.id |
| stock_location_id | uuid | no | stock_locations.id |
| accepted_quantity | numeric(20,6) | no | — |
| rejected_quantity | numeric(20,6) | no | — |
| reason | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## supplier_invoices

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| supplier_id | uuid | no | suppliers.id |
| entity_id | uuid | no | accounting_entities.id |
| order_id | uuid | yes | purchase_orders.id |
| reference | varchar(64) | no | — |
| amount | numeric(20,4) | no | — |
| currency | char(3) | no | currencies.code |
| object_id | uuid | no | objects.id |
| status | text: received, matching, approved, disputed, exported, closed | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, supplier_id, entity_id, reference). Checks: version >= 1.

## supplier_invoice_matches

Owner: procurement; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| invoice_id | uuid | no | supplier_invoices.id |
| receipt_line_id | uuid | no | goods_receipt_lines.id |
| amount | numeric(20,4) | no | — |
| quantity | numeric(20,6) | no | — |
| status | text: matched, exception | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## inventory_items

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| sku | varchar(64) | no | — |
| name | varchar(200) | no | — |
| kind | text: consumable, durable, book, uniform, meal_item | no | — |
| base_unit | varchar(64) | no | — |
| serial_tracking | boolean | no | — |
| lot_tracking | boolean | no | — |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, sku). Checks: version >= 1.

## stock_locations

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| campus_id | uuid | no | campuses.id |
| name | varchar(200) | no | — |
| code | varchar(64) | no | — |
| status | text: active, closed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, campus_id, code). Checks: version >= 1.

## stock_lots

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| item_id | uuid | no | inventory_items.id |
| lot_code | varchar(64) | no | — |
| serial_number | varchar(64) | yes | — |
| expires_on | date | yes | — |
| status | text: available, quarantined, damaged, expired, disposed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, item_id, lot_code, serial_number). Checks: version >= 1.

## stock_movements

Owner: inventory; feature: F16; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| item_id | uuid | no | inventory_items.id |
| lot_id | uuid | yes | stock_lots.id |
| location_id | uuid | no | stock_locations.id |
| quantity_delta | numeric(20,6) | no | — |
| kind | text: receive, issue, sell, return, transfer, adjust, dispose | no | — |
| receipt_line_id | uuid | yes | goods_receipt_lines.id |
| source_key | varchar(64) | no | — |
| occurred_at | timestamptz | no | — |
| workflow_id | uuid | yes | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1; Nonzero delta; source quantity and no oversell checks.

## material_lists

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| year_id | uuid | no | academic_years.id |
| grade_id | uuid | no | grades.id |
| sequence | integer | no | — |
| curriculum_version_id | uuid | yes | curriculum_versions.id |
| status | text: draft, approved, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, year_id, grade_id, sequence). Checks: version >= 1.

## material_list_items

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| list_id | uuid | no | material_lists.id |
| item_id | uuid | no | inventory_items.id |
| edition | varchar(64) | yes | — |
| required_quantity | numeric(20,6) | no | — |
| optional | boolean | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, list_id, item_id, edition). Checks: version >= 1.

## store_orders

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | yes | students.id |
| payer_id | uuid | no | payer_accounts.id |
| entity_id | uuid | no | accounting_entities.id |
| currency | char(3) | no | currencies.code |
| status | text: draft, reserved, awaiting_payment, paid, part_fulfilled, fulfilled, cancelled, closed | no | — |
| order_key | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, order_key). Checks: version >= 1.

## store_order_lines

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| order_id | uuid | no | store_orders.id |
| item_id | uuid | no | inventory_items.id |
| quantity | numeric(20,6) | no | — |
| unit_price | numeric(20,4) | no | — |
| discount_amount | numeric(20,4) | no | — |
| tax_amount | numeric(20,4) | no | — |
| price_version | varchar(64) | no | — |
| charge_id | uuid | yes | charges.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## stock_reservations

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| order_line_id | uuid | no | store_order_lines.id |
| location_id | uuid | no | stock_locations.id |
| lot_id | uuid | yes | stock_lots.id |
| quantity | numeric(20,6) | no | — |
| expires_at | timestamptz | no | — |
| status | text: active, consumed, expired, cancelled | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## fulfilments

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| order_line_id | uuid | no | store_order_lines.id |
| reservation_id | uuid | yes | stock_reservations.id |
| movement_id | uuid | no | stock_movements.id |
| quantity | numeric(20,6) | no | — |
| fulfilled_at | timestamptz | no | — |
| source_key | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1.

## stock_returns

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| fulfilment_id | uuid | no | fulfilments.id |
| quantity | numeric(20,6) | no | — |
| condition | text: resellable, damaged, wrong_item | no | — |
| status | text: requested, approved, received, restocked, disposed, rejected | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| refund_case_id | uuid | yes | refund_cases.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## inventory_counts

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| location_id | uuid | no | stock_locations.id |
| counted_on | date | no | — |
| status | text: draft, reviewed, approved, posted | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## inventory_count_lines

Owner: inventory; feature: F16; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| count_id | uuid | no | inventory_counts.id |
| item_id | uuid | no | inventory_items.id |
| lot_id | uuid | yes | stock_lots.id |
| expected_quantity | numeric(20,6) | no | — |
| counted_quantity | numeric(20,6) | no | — |
| adjustment_movement_id | uuid | yes | stock_movements.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## library_titles

Owner: library; feature: F17; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| title | varchar(200) | no | — |
| author | text | no | — |
| edition | varchar(64) | yes | — |
| isbn | varchar(64) | yes | — |
| publisher | varchar(200) | yes | — |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## library_copies

Owner: library; feature: F17; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| title_id | uuid | no | library_titles.id |
| campus_id | uuid | no | campuses.id |
| barcode | varchar(64) | no | — |
| status | text: available, held, loaned, lost, damaged, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, barcode). Checks: version >= 1.

## library_holds

Owner: library; feature: F17; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| copy_id | uuid | no | library_copies.id |
| student_id | uuid | yes | students.id |
| staff_id | uuid | yes | staff_profiles.id |
| expires_at | timestamptz | no | — |
| status | text: active, picked_up, expired, cancelled | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Exactly one student/staff borrower.

## library_loans

Owner: library; feature: F17; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| copy_id | uuid | no | library_copies.id |
| student_id | uuid | yes | students.id |
| staff_id | uuid | yes | staff_profiles.id |
| issued_at | timestamptz | no | — |
| due_on | date | no | — |
| returned_at | timestamptz | yes | — |
| status | text: active, overdue, returned, lost, closed | no | — |
| return_condition | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Exactly one borrower; one active possession per copy.

## library_renewals

Owner: library; feature: F17; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| loan_id | uuid | no | library_loans.id |
| old_due_on | date | no | — |
| new_due_on | date | no | — |
| approved_by_user_id | uuid | no | users.id |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## library_fine_requests

Owner: library; feature: F17; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| loan_id | uuid | no | library_loans.id |
| amount | numeric(20,4) | no | — |
| currency | char(3) | no | currencies.code |
| workflow_id | uuid | no | workflow_instances.id |
| charge_id | uuid | yes | charges.id |
| status | text: proposed, approved, waived, posted, external_handoff | no | — |
| source_key | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1.

## vehicles

Owner: transport; feature: F18; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| campus_id | uuid | no | campuses.id |
| registration | varchar(64) | no | — |
| capacity | integer | no | — |
| status | text: active, unavailable, retired | no | — |
| inspection_due_on | date | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, registration). Checks: version >= 1.

## routes

Owner: transport; feature: F18; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | no | schools.id |
| code | varchar(64) | no | — |
| name | varchar(200) | no | — |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, school_id, code). Checks: version >= 1.

## route_versions

Owner: transport; feature: F18; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| route_id | uuid | no | routes.id |
| sequence | integer | no | — |
| effective_from | date | no | — |
| effective_to | date | yes | — |
| status | text: draft, approved, active, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, route_id, sequence). Checks: version >= 1.

## route_stops

Owner: transport; feature: F18; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| route_version_id | uuid | no | route_versions.id |
| sequence | integer | no | — |
| name | varchar(200) | no | — |
| latitude | numeric(20,8) | yes | — |
| longitude | numeric(20,8) | yes | — |
| planned_minute | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, route_version_id, sequence). Checks: version >= 1.

## transport_assignments

Owner: transport; feature: F18; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| route_version_id | uuid | no | route_versions.id |
| pickup_stop_id | uuid | no | route_stops.id |
| drop_stop_id | uuid | no | route_stops.id |
| contract_id | uuid | yes | service_contracts.id |
| effective_from | date | no | — |
| effective_to | date | yes | — |
| status | text: requested, approved, active, suspended, ended | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## trips

Owner: transport; feature: F18; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| route_version_id | uuid | no | route_versions.id |
| vehicle_id | uuid | no | vehicles.id |
| driver_employment_id | uuid | no | employment_periods.id |
| attendant_employment_id | uuid | yes | employment_periods.id |
| local_date | date | no | — |
| direction | text: outbound, return, special | no | — |
| status | text: scheduled, started, completed, cancelled, incident | no | — |
| started_at | timestamptz | yes | — |
| completed_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## trip_manifest_items

Owner: transport; feature: F18; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| trip_id | uuid | no | trips.id |
| assignment_id | uuid | no | transport_assignments.id |
| student_id | uuid | no | students.id |
| expected_stop_id | uuid | no | route_stops.id |
| status | text: expected, absent, boarded, handed_over, exception | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, trip_id, student_id). Checks: version >= 1.

## trip_events

Owner: transport; feature: F18; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| trip_id | uuid | no | trips.id |
| manifest_item_id | uuid | yes | trip_manifest_items.id |
| type | text: board, alight, handover, absence, incident, vehicle_change | no | — |
| stop_id | uuid | yes | route_stops.id |
| contact_authority_id | uuid | yes | student_contact_authorities.id |
| actor_user_id | uuid | no | users.id |
| occurred_at | timestamptz | no | — |
| source_key | varchar(64) | no | — |
| notes | text | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, source_key). Checks: version >= 1.

## vehicle_locations

Owner: transport; feature: F18; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| trip_id | uuid | no | trips.id |
| observed_at | timestamptz | no | — |
| received_at | timestamptz | no | — |
| latitude | numeric(20,8) | no | — |
| longitude | numeric(20,8) | no | — |
| accuracy_metres | numeric(20,8) | yes | — |
| provider_source_id | text | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, trip_id, provider_source_id). Checks: version >= 1.

## transport_incidents

Owner: transport; feature: F18; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| trip_id | uuid | no | trips.id |
| student_id | uuid | yes | students.id |
| assigned_membership_id | uuid | no | tenant_memberships.id |
| description | text | no | — |
| severity | text: normal, urgent, critical | no | — |
| status | text: open, escalated, resolved | no | — |
| resolution | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## boarding_units

Owner: boarding; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| campus_id | uuid | no | campuses.id |
| name | varchar(200) | no | — |
| warden_employment_id | uuid | no | employment_periods.id |
| status | text: active, closed | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## boarding_rooms

Owner: boarding; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| unit_id | uuid | no | boarding_units.id |
| code | varchar(64) | no | — |
| capacity | integer | no | — |
| status | text: active, unavailable, closed | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, unit_id, code). Checks: version >= 1.

## beds

Owner: boarding; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| room_id | uuid | no | boarding_rooms.id |
| code | varchar(64) | no | — |
| status | text: available, unavailable, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, room_id, code). Checks: version >= 1.

## bed_allocations

Owner: boarding; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| bed_id | uuid | no | beds.id |
| student_id | uuid | no | students.id |
| contract_id | uuid | yes | service_contracts.id |
| starts_on | date | no | — |
| ends_on | date | yes | — |
| status | text: requested, approved, checked_in, checked_out, cancelled | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; No overlapping effective allocation for bed.

## boarding_rollcalls

Owner: boarding; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| unit_id | uuid | no | boarding_units.id |
| occurs_at | timestamptz | no | — |
| status | text: open, submitted, locked | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## boarding_rollcall_entries

Owner: boarding; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| rollcall_id | uuid | no | boarding_rollcalls.id |
| allocation_id | uuid | no | bed_allocations.id |
| status | text: unknown, present, approved_leave, absent, incident | no | — |
| recorded_by_user_id | uuid | no | users.id |

PK: tenant_id, id. Unique: (id); (tenant_id, rollcall_id, allocation_id). Checks: version >= 1.

## boarding_leave_requests

Owner: boarding; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| allocation_id | uuid | no | bed_allocations.id |
| authority_id | uuid | no | student_contact_authorities.id |
| workflow_id | uuid | no | workflow_instances.id |
| departure_at | timestamptz | no | — |
| expected_return_at | timestamptz | no | — |
| status | text: requested, approved, departed, returned, overdue, cancelled | no | — |
| actual_return_at | timestamptz | yes | — |
| reason | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## boarding_handover_events

Owner: boarding; feature: F19; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| leave_request_id | uuid | no | boarding_leave_requests.id |
| kind | text: departure, return | no | — |
| authority_id | uuid | yes | student_contact_authorities.id |
| actor_user_id | uuid | no | users.id |
| occurred_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## meal_menus

Owner: meals; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| campus_id | uuid | no | campuses.id |
| name | varchar(200) | no | — |
| sequence | integer | no | — |
| effective_from | date | no | — |
| status | text: draft, approved, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## meal_menu_items

Owner: meals; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| menu_id | uuid | no | meal_menus.id |
| code | varchar(64) | no | — |
| description | text | no | — |
| allergens | jsonb | no | — |
| portion_unit | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, menu_id, code). Checks: version >= 1.

## meal_plans

Owner: meals; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| contract_id | uuid | yes | service_contracts.id |
| menu_id | uuid | no | meal_menus.id |
| starts_on | date | no | — |
| ends_on | date | yes | — |
| status | text: active, suspended, ended | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## meal_orders

Owner: meals; feature: F19; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| plan_id | uuid | yes | meal_plans.id |
| student_id | uuid | no | students.id |
| menu_item_id | uuid | no | meal_menu_items.id |
| service_on | date | no | — |
| quantity | integer | no | — |
| cutoff_at | timestamptz | no | — |
| status | text: requested, accepted, fulfilled, cancelled, exception | no | — |
| charge_id | uuid | yes | charges.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; quantity > 0.

## meal_fulfilments

Owner: meals; feature: F19; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| order_id | uuid | no | meal_orders.id |
| quantity | integer | no | — |
| fulfilled_at | timestamptz | no | — |
| actor_user_id | uuid | no | users.id |
| safety_instruction_version | integer | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## health_instructions

Owner: health; feature: F20; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| kind | text: allergy, care, dietary, emergency | no | — |
| operational_summary | text | no | — |
| source_evidence_id | uuid | no | objects.id |
| consent_authority_id | uuid | yes | student_contact_authorities.id |
| reviewer_user_id | uuid | no | users.id |
| sequence | integer | no | — |
| effective_from | date | no | — |
| review_on | date | no | — |
| status | text: pending, verified, active, expired, superseded, withdrawn | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, student_id, kind, sequence). Checks: version >= 1.

## health_acknowledgements

Owner: health; feature: F20; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| instruction_id | uuid | no | health_instructions.id |
| membership_id | uuid | no | tenant_memberships.id |
| acknowledged_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, instruction_id, membership_id). Checks: version >= 1.

## health_incidents

Owner: health; feature: F20; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| recorded_by_user_id | uuid | no | users.id |
| occurred_at | timestamptz | no | — |
| operational_summary | text | no | — |
| severity | text: normal, urgent, critical | no | — |
| status | text: open, contacted, escalated, followup, closed | no | — |
| assigned_membership_id | uuid | no | tenant_memberships.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## care_actions

Owner: health; feature: F20; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| incident_id | uuid | no | health_incidents.id |
| instruction_id | uuid | yes | health_instructions.id |
| actor_user_id | uuid | no | users.id |
| occurred_at | timestamptz | no | — |
| action_record | text | no | — |
| authority_id | uuid | yes | student_contact_authorities.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## restricted_health_notes

Owner: health; feature: F20; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| incident_id | uuid | yes | health_incidents.id |
| author_user_id | uuid | no | users.id |
| ciphertext | bytea | no | — |
| key_ref | varchar(64) | no | — |
| purpose | varchar(64) | no | — |
| recorded_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## emergency_access_grants

Owner: health; feature: F20; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| membership_id | uuid | no | tenant_memberships.id |
| reason | text | no | — |
| incident_id | uuid | yes | health_incidents.id |
| starts_at | timestamptz | no | — |
| expires_at | timestamptz | no | — |
| reviewed_by_user_id | uuid | yes | users.id |
| reviewed_at | timestamptz | yes | — |
| status | text: active, expired, revoked, reviewed | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## pay_term_versions

Owner: payroll; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| employment_id | uuid | no | employment_periods.id |
| entity_id | uuid | no | accounting_entities.id |
| currency | char(3) | no | currencies.code |
| sequence | integer | no | — |
| base_pay | numeric(20,4) | no | — |
| pay_frequency | text: monthly, weekly, other | no | — |
| rules | jsonb | no | — |
| effective_from | date | no | — |
| effective_to | date | yes | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, employment_id, sequence). Checks: version >= 1.

## payroll_runs

Owner: payroll; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| period_start | date | no | — |
| period_end | date | no | — |
| run_kind | text: regular, off_cycle, correction | no | — |
| sequence | integer | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: draft, validated, approved, disbursing, reconciled, closed | no | — |
| currency | char(3) | no | currencies.code |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, period_start, period_end, run_kind, sequence). Checks: version >= 1.

## payroll_inputs

Owner: payroll; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| run_id | uuid | no | payroll_runs.id |
| employment_id | uuid | no | employment_periods.id |
| kind | varchar(64) | no | — |
| quantity | numeric(20,6) | no | — |
| amount | numeric(20,4) | no | — |
| source_owner | varchar(64) | no | — |
| source_key | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, run_id, source_owner, source_key). Checks: version >= 1.

## salary_lines

Owner: payroll; feature: F21; scope: tenant; history: snapshot.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| run_id | uuid | no | payroll_runs.id |
| employment_id | uuid | no | employment_periods.id |
| terms_version_id | uuid | no | pay_term_versions.id |
| gross | numeric(20,4) | no | — |
| deductions | numeric(20,4) | no | — |
| net | numeric(20,4) | no | — |
| employer_liability | numeric(20,4) | no | — |
| calculation_snapshot | jsonb | no | — |
| payslip_document_id | uuid | yes | issued_documents.id |

PK: tenant_id, id. Unique: (id); (tenant_id, run_id, employment_id). Checks: version >= 1; gross - deductions = net.

## payroll_bank_versions

Owner: payroll; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| staff_id | uuid | no | staff_profiles.id |
| sequence | integer | no | — |
| encrypted_details | bytea | no | — |
| key_ref | varchar(64) | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: pending, verified, active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, staff_id, sequence). Checks: version >= 1.

## payroll_disbursements

Owner: payroll; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| salary_line_id | uuid | no | salary_lines.id |
| bank_version_id | uuid | no | payroll_bank_versions.id |
| provider | varchar(64) | no | — |
| provider_reference | text | yes | — |
| idempotency_key | varchar(64) | no | — |
| amount | numeric(20,4) | no | — |
| status | text: pending, submitted, succeeded, failed, unknown, reconciled | no | — |
| evidence_object_id | uuid | yes | objects.id |

PK: tenant_id, id. Unique: (id); (tenant_id, idempotency_key). Checks: version >= 1.

## payroll_adjustments

Owner: payroll; feature: F21; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| source_salary_line_id | uuid | no | salary_lines.id |
| target_run_id | uuid | no | payroll_runs.id |
| amount | numeric(20,4) | no | — |
| reason | text | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## accounts

Owner: accounting; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| code | varchar(64) | no | — |
| name | varchar(200) | no | — |
| type | text: asset, liability, equity, income, expense | no | — |
| currency | char(3) | yes | currencies.code |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, code). Checks: version >= 1.

## accounting_periods

Owner: accounting; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| label | varchar(64) | no | — |
| starts_on | date | no | — |
| ends_on | date | no | — |
| status | text: open, closing_review, closed | no | — |
| closed_at | timestamptz | yes | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, label). Checks: version >= 1.

## posting_mapping_versions

Owner: accounting; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| source_module | varchar(64) | no | — |
| transaction_kind | varchar(64) | no | — |
| sequence | integer | no | — |
| mapping_rules | jsonb | no | — |
| status | text: draft, approved, active, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, source_module, transaction_kind, sequence). Checks: version >= 1.

## journals

Owner: accounting; feature: F21; scope: tenant; history: posting.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| period_id | uuid | no | accounting_periods.id |
| currency | char(3) | no | currencies.code |
| source_module | varchar(64) | no | — |
| source_key | varchar(64) | no | — |
| mapping_version_id | uuid | yes | posting_mapping_versions.id |
| posted_on | date | no | — |
| status | text: draft, approved, posted, reversed | no | — |
| reverses_id | uuid | yes | journals.id |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, source_module, source_key). Checks: version >= 1; Posted journal balances and period is permitted.

## journal_lines

Owner: accounting; feature: F21; scope: tenant; history: posting.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| journal_id | uuid | no | journals.id |
| account_id | uuid | no | accounts.id |
| debit | numeric(20,4) | no | — |
| credit | numeric(20,4) | no | — |
| description | text | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Exactly one positive debit/credit; account entity/currency compatible.

## account_reconciliations

Owner: accounting; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| period_id | uuid | no | accounting_periods.id |
| account_id | uuid | no | accounts.id |
| source_total | numeric(20,4) | no | — |
| ledger_total | numeric(20,4) | no | — |
| difference | numeric(20,4) | no | — |
| status | text: open, matched, exception, approved | no | — |
| evidence_object_id | uuid | yes | objects.id |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## financial_exports

Owner: accounting-adapter; feature: F21; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| entity_id | uuid | no | accounting_entities.id |
| starts_on | date | no | — |
| ends_on | date | no | — |
| sequence | integer | no | — |
| object_id | uuid | no | objects.id |
| manifest | jsonb | no | — |
| status | text: draft, reviewed, exported, acknowledged, superseded | no | — |
| acknowledged_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, entity_id, starts_on, ends_on, sequence). Checks: version >= 1.

## metric_definitions

Owner: reporting; feature: F22; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| key | varchar(64) | no | — |
| sequence | integer | no | — |
| owner_module | varchar(64) | no | — |
| formula_definition | jsonb | no | — |
| approved_fields | jsonb | no | — |
| status | text: draft, approved, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, key, sequence). Checks: version >= 1.

## projection_checkpoints

Owner: reporting; feature: F22; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| projection_key | varchar(64) | no | — |
| aggregate_id | uuid | yes | — |
| last_sequence | integer | no | — |
| as_of | timestamptz | no | — |
| source_schema_version | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, projection_key, aggregate_id). Checks: version >= 1.

## report_jobs

Owner: reporting; feature: F22; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| metric_id | uuid | no | metric_definitions.id |
| requested_by_membership_id | uuid | no | tenant_memberships.id |
| scope_id | uuid | no | scope_bindings.id |
| filters | jsonb | no | — |
| status | text: queued, running, completed, failed, cancelled, expired | no | — |
| result_object_id | uuid | yes | objects.id |
| as_of | timestamptz | yes | — |
| expires_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## integration_connections

Owner: integrations; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | yes | schools.id |
| kind | text: erp, sso, gps, messaging, other | no | — |
| provider | varchar(64) | no | — |
| credential_secret_ref | text | no | — |
| source_authority_manifest | jsonb | no | — |
| status | text: draft, testing, active, paused, rotating, revoked | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## external_mappings

Owner: integrations; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| connection_id | uuid | no | integration_connections.id |
| owner_module | varchar(64) | no | — |
| resource_type | varchar(64) | no | — |
| local_id | uuid | no | — |
| external_id | text | no | — |
| mapping_version | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, connection_id, resource_type, external_id); (tenant_id, connection_id, resource_type, local_id). Checks: version >= 1; Typed local reference validated by declared owner contract; no arbitrary table write.

## sync_runs

Owner: integrations; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| connection_id | uuid | no | integration_connections.id |
| kind | text: initial, incremental, reconcile, replay | no | — |
| status | text: queued, running, completed, completed_with_exceptions, failed | no | — |
| started_at | timestamptz | yes | — |
| completed_at | timestamptz | yes | — |
| source_count | integer | no | — |
| applied_count | integer | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## sync_cursors

Owner: integrations; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| connection_id | uuid | no | integration_connections.id |
| resource_type | varchar(64) | no | — |
| confirmed_cursor | text | no | — |
| source_as_of | timestamptz | no | — |
| confirmed_at | timestamptz | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, connection_id, resource_type). Checks: version >= 1.

## sync_quarantines

Owner: integrations; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| run_id | uuid | no | sync_runs.id |
| external_id | text | no | — |
| resource_type | varchar(64) | no | — |
| error_code | varchar(64) | no | — |
| safe_details | jsonb | no | — |
| status | text: open, resolved, ignored | no | — |
| assigned_membership_id | uuid | no | tenant_memberships.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## transfer_manifests

Owner: integrations; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| student_id | uuid | no | students.id |
| direction | text: export, import | no | — |
| counterpart_tenant_id | uuid | no | organisations.id |
| recipient_verification_ref | text | no | — |
| schema_version | integer | no | — |
| selected_records | jsonb | no | — |
| authority_evidence_id | uuid | no | objects.id |
| package_object_id | uuid | yes | objects.id |
| integrity_hash | bytea | yes | — |
| expires_at | timestamptz | no | — |
| status | text: draft, approved, exported, received, reviewed, imported, rejected, expired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; Counterpart ID grants no cross-tenant row access.

## transfer_import_items

Owner: integrations; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| manifest_id | uuid | no | transfer_manifests.id |
| source_reference | text | no | — |
| target_owner | varchar(64) | no | — |
| target_local_id | uuid | yes | — |
| status | text: pending, applied, rejected, failed | no | — |
| error_code | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, manifest_id, source_reference). Checks: version >= 1.

## sso_connections

Owner: identity; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| connection_id | uuid | no | integration_connections.id |
| issuer | text | no | — |
| metadata_secret_ref | text | no | — |
| role_mapping_policy_id | uuid | no | policy_versions.id |
| jit_enabled | boolean | no | — |
| status | text: testing, active, rotating, disabled | no | — |
| recovery_owner_membership_id | uuid | no | tenant_memberships.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## objects

Owner: storage; feature: F10; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| storage_key | text | no | — |
| content_type | varchar(64) | no | — |
| byte_size | integer | no | — |
| checksum | bytea | no | — |
| classification | text: public, internal, personal, financial, salary, restricted, clinical | no | — |
| status | text: upload_pending, quarantined, clean, rejected, retained, deleted | no | — |
| storage_version | text | yes | — |
| retention_category | varchar(64) | no | — |
| key_ref | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, storage_key). Checks: version >= 1; byte_size >= 0.

## object_scan_results

Owner: storage; feature: F10; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| object_id | uuid | no | objects.id |
| scanner | varchar(64) | no | — |
| scanned_at | timestamptz | no | — |
| result | text: clean, malicious, unsupported, failed | no | — |
| safe_code | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## object_access_links

Owner: storage; feature: F10; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| object_id | uuid | no | objects.id |
| token_hash | bytea | no | — |
| membership_id | uuid | yes | tenant_memberships.id |
| purpose | varchar(64) | no | — |
| expires_at | timestamptz | no | — |
| revoked_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, token_hash). Checks: version >= 1.

## outbox_events

Owner: events; feature: F23; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| event_id | uuid | no | — |
| type | varchar(64) | no | — |
| schema_version | integer | no | — |
| aggregate_type | varchar(64) | no | — |
| aggregate_id | uuid | no | — |
| aggregate_sequence | integer | no | — |
| occurred_at | timestamptz | no | — |
| effective_at | timestamptz | yes | — |
| correlation_id | uuid | no | — |
| causation_id | uuid | yes | — |
| privacy_class | varchar(64) | no | — |
| minimal_payload | jsonb | no | — |
| published_at | timestamptz | yes | — |
| attempt_count | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, event_id); (tenant_id, aggregate_type, aggregate_id, aggregate_sequence). Checks: version >= 1.

## inbox_events

Owner: events; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| consumer | varchar(64) | no | — |
| event_id | uuid | no | outbox_events.event_id |
| source_event_id | uuid | yes | — |
| received_at | timestamptz | no | — |
| applied_at | timestamptz | yes | — |
| status | text: received, applied, failed, ignored | no | — |
| error_code | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, consumer, event_id). Checks: version >= 1.

## job_runs

Owner: jobs; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| kind | varchar(64) | no | — |
| source_key | varchar(64) | no | — |
| principal_id | uuid | no | service_principals.id |
| actor_membership_id | uuid | yes | tenant_memberships.id |
| workflow_id | uuid | yes | workflow_instances.id |
| status | text: queued, running, completed, failed, cancelled, waiting_external | no | — |
| scheduled_at | timestamptz | no | — |
| attempt_count | integer | no | — |
| checkpoint | jsonb | no | — |
| expires_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, kind, source_key). Checks: version >= 1.

## dead_letters

Owner: jobs; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| job_id | uuid | yes | job_runs.id |
| outbox_event_id | uuid | yes | outbox_events.id |
| classification | varchar(64) | no | — |
| error_code | varchar(64) | no | — |
| assigned_membership_id | uuid | no | tenant_memberships.id |
| status | text: open, retrying, resolved, accepted | no | — |
| resolution | text | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1; At least one failed job/event.

## retention_policy_versions

Owner: privacy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| category | varchar(64) | no | — |
| sequence | integer | no | — |
| rules | jsonb | no | — |
| status | text: draft, approved, effective, retired | no | — |
| workflow_id | uuid | no | workflow_instances.id |

PK: tenant_id, id. Unique: (id); (tenant_id, category, sequence). Checks: version >= 1.

## legal_holds

Owner: privacy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| category | varchar(64) | no | — |
| resource_type | varchar(64) | yes | — |
| resource_id | uuid | yes | — |
| reason | text | no | — |
| starts_at | timestamptz | no | — |
| ends_at | timestamptz | yes | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: active, released | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## data_requests

Owner: privacy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| requester_user_id | uuid | no | users.id |
| type | text: access, export, correct, erase, restrict | no | — |
| verified_authority_evidence_id | uuid | yes | objects.id |
| selected_scope | jsonb | no | — |
| status | text: submitted, verified, reviewing, approved, rejected, executing, completed | no | — |
| workflow_id | uuid | no | workflow_instances.id |
| result_object_id | uuid | yes | objects.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## closure_requests

Owner: tenancy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| school_id | uuid | yes | schools.id |
| campus_id | uuid | yes | campuses.id |
| kind | text: campus, school, tenant, module | no | — |
| module_key | varchar(64) | yes | — |
| workflow_id | uuid | no | workflow_instances.id |
| status | text: requested, reviewing, runoff, export_pending, archived, closed | no | — |
| effective_on | date | no | — |
| export_acknowledged_at | timestamptz | yes | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## closure_tasks

Owner: tenancy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| closure_id | uuid | no | closure_requests.id |
| owner_module | varchar(64) | no | — |
| description | text | no | — |
| assigned_membership_id | uuid | no | tenant_memberships.id |
| status | text: open, handover, completed, waived | no | — |
| evidence_object_id | uuid | yes | objects.id |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## custom_field_definitions

Owner: tenancy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| owner_module | varchar(64) | no | — |
| resource_type | varchar(64) | no | — |
| key | varchar(64) | no | — |
| value_type | text: text, number, date, boolean, choice | no | — |
| constraints | jsonb | no | — |
| sensitivity | varchar(64) | no | — |
| retention_category | varchar(64) | no | — |
| status | text: active, retired | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, owner_module, resource_type, key). Checks: version >= 1.

## custom_field_values

Owner: tenancy; feature: F01; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| definition_id | uuid | no | custom_field_definitions.id |
| resource_id | uuid | no | — |
| text_value | text | yes | — |
| number_value | numeric(20,8) | yes | — |
| date_value | date | yes | — |
| boolean_value | boolean | yes | — |
| choice_value | varchar(64) | yes | — |

PK: tenant_id, id. Unique: (id); (tenant_id, definition_id, resource_id). Checks: version >= 1; Exactly one value matching definition type; owner validates typed resource.

## offline_devices

Owner: identity; feature: F02; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| membership_id | uuid | no | tenant_memberships.id |
| device_public_key | bytea | no | — |
| status | text: enrolled, revoked, expired | no | — |
| enrolled_at | timestamptz | no | — |
| expires_at | timestamptz | no | — |
| allowed_data_scope | jsonb | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## offline_sync_batches

Owner: integrations; feature: F23; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| device_id | uuid | no | offline_devices.id |
| source_key | varchar(64) | no | — |
| status | text: received, applied, conflict, rejected | no | — |
| client_recorded_at | timestamptz | no | — |
| received_at | timestamptz | no | — |
| accepted_count | integer | no | — |
| rejected_count | integer | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, device_id, source_key). Checks: version >= 1.

## platform_operator_bindings

Owner: platform-billing; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| user_id | uuid | no | users.id |
| role | text: commercial, support, security, operations, catalogue_approver | no | — |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |
| granted_by_user_id | uuid | no | users.id |

PK: id. Unique: none beyond PK. Checks: version >= 1.

## platform_billing_accounts

Owner: platform-billing; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| tenant_id | uuid | no | organisations.id |
| legal_name | varchar(200) | no | — |
| contact_email | varchar(320) | no | — |
| currency | char(3) | no | currencies.code |
| tax_identity | varchar(64) | yes | — |
| status | text: active, held, closed | no | — |

PK: id. Unique: (tenant_id). Checks: version >= 1.

## plan_versions

Owner: platform-billing; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| key | varchar(64) | no | — |
| sequence | integer | no | — |
| name | varchar(200) | no | — |
| status | text: draft, approved, offered, retired | no | — |
| effective_from | date | no | — |
| terms_version | varchar(64) | no | — |

PK: id. Unique: (key, sequence). Checks: version >= 1.

## capability_definitions

Owner: entitlements; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| key | varchar(64) | no | — |
| module | varchar(64) | no | — |
| action | varchar(64) | no | — |
| protected_continuity | boolean | no | — |
| dependency_manifest | jsonb | no | — |

PK: id. Unique: (key). Checks: version >= 1.

## plan_capabilities

Owner: entitlements; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| plan_version_id | uuid | no | plan_versions.id |
| capability_id | uuid | no | capability_definitions.id |
| limits | jsonb | no | — |

PK: id. Unique: (plan_version_id, capability_id). Checks: version >= 1.

## price_components

Owner: platform-billing; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| plan_version_id | uuid | no | plan_versions.id |
| currency | char(3) | no | currencies.code |
| meter | text: base, students, schools, campuses, storage, messages, vehicles, boarders, api | no | — |
| billing_period | text: month, year, usage | no | — |
| band_from | numeric(20,6) | no | — |
| band_to | numeric(20,6) | yes | — |
| unit_price | numeric(20,4) | no | — |
| proration_rule | varchar(64) | no | — |

PK: id. Unique: none beyond PK. Checks: version >= 1; band_to IS NULL OR band_to > band_from; unit_price >= 0.

## subscription_contracts

Owner: platform-billing; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| billing_account_id | uuid | no | platform_billing_accounts.id |
| tenant_id | uuid | no | organisations.id |
| starts_on | date | no | — |
| ends_on | date | yes | — |
| timezone | varchar(64) | no | — |
| terms_version | varchar(64) | no | — |
| status | text: trial, active, grace, restricted_continuity, archived, closure_pending, closed | no | — |
| renewal_rule | varchar(64) | no | — |
| accepted_by_user_id | uuid | no | users.id |
| accepted_at | timestamptz | no | — |

PK: id. Unique: none beyond PK. Checks: version >= 1.

## subscription_items

Owner: platform-billing; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| contract_id | uuid | no | subscription_contracts.id |
| plan_version_id | uuid | no | plan_versions.id |
| tenant_id | uuid | no | organisations.id |
| school_id | uuid | yes | schools.id |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |
| quantity | numeric(20,6) | no | — |
| discount_rule | varchar(64) | yes | — |

PK: id. Unique: none beyond PK. Checks: version >= 1; School belongs to contract tenant; cross-scope FK separately validated.

## entitlement_grants

Owner: entitlements; feature: F24; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| subscription_item_id | uuid | no | subscription_items.id |
| capability_id | uuid | no | capability_definitions.id |
| school_id | uuid | yes | schools.id |
| effective_from | timestamptz | no | — |
| effective_to | timestamptz | yes | — |
| state | text: trial, active, grace, restricted, runoff, archived, revoked | no | — |
| limits | jsonb | no | — |
| entitlement_version | integer | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## runoff_grants

Owner: entitlements; feature: F24; scope: tenant; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| capability_id | uuid | no | capability_definitions.id |
| scope_id | uuid | no | scope_bindings.id |
| workflow_id | uuid | no | workflow_instances.id |
| starts_at | timestamptz | no | — |
| expires_at | timestamptz | no | — |
| outstanding_manifest | jsonb | no | — |
| owner_membership_id | uuid | no | tenant_memberships.id |
| status | text: active, extended, completed, revoked | no | — |

PK: tenant_id, id. Unique: (id). Checks: version >= 1.

## usage_events

Owner: entitlements; feature: F24; scope: tenant; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| meter | varchar(64) | no | — |
| source_key | varchar(64) | no | — |
| quantity | numeric(20,6) | no | — |
| occurred_at | timestamptz | no | — |
| school_id | uuid | yes | schools.id |
| source_reference | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, meter, source_key). Checks: version >= 1.

## usage_daily_snapshots

Owner: entitlements; feature: F24; scope: tenant; history: snapshot.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tenant_id | uuid | no | organisations.id |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| contract_id | uuid | no | subscription_contracts.id |
| meter | varchar(64) | no | — |
| local_date | date | no | — |
| school_id | uuid | yes | schools.id |
| quantity | numeric(20,6) | no | — |
| evidence_manifest | jsonb | no | — |
| timezone | varchar(64) | no | — |

PK: tenant_id, id. Unique: (id); (tenant_id, contract_id, meter, local_date, school_id). Checks: version >= 1.

## platform_invoices

Owner: platform-billing; feature: F24; scope: global; history: posting.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| billing_account_id | uuid | no | platform_billing_accounts.id |
| contract_id | uuid | no | subscription_contracts.id |
| reference | varchar(64) | no | — |
| currency | char(3) | no | currencies.code |
| period_start | date | no | — |
| period_end | date | no | — |
| subtotal | numeric(20,4) | no | — |
| tax | numeric(20,4) | no | — |
| total | numeric(20,4) | no | — |
| due_on | date | no | — |
| status | text: draft, issued, part_paid, paid, disputed, voided, credited | no | — |

PK: id. Unique: (reference). Checks: version >= 1; subtotal + tax = total.

## platform_invoice_lines

Owner: platform-billing; feature: F24; scope: global; history: snapshot.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| invoice_id | uuid | no | platform_invoices.id |
| item_id | uuid | yes | subscription_items.id |
| price_component_id | uuid | yes | price_components.id |
| description | text | no | — |
| quantity | numeric(20,6) | no | — |
| accepted_unit_price | numeric(20,4) | no | — |
| amount | numeric(20,4) | no | — |
| usage_snapshot_manifest | jsonb | no | — |

PK: id. Unique: none beyond PK. Checks: version >= 1.

## platform_payments

Owner: platform-billing; feature: F24; scope: global; history: posting.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| billing_account_id | uuid | no | platform_billing_accounts.id |
| invoice_id | uuid | yes | platform_invoices.id |
| provider | varchar(64) | no | — |
| provider_transaction_id | text | no | — |
| amount | numeric(20,4) | no | — |
| currency | char(3) | no | currencies.code |
| status | text: pending, confirmed, failed, reversed, unknown | no | — |
| received_at | timestamptz | no | — |

PK: id. Unique: (provider, provider_transaction_id). Checks: version >= 1.

## platform_billing_adjustments

Owner: platform-billing; feature: F24; scope: global; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| invoice_id | uuid | no | platform_invoices.id |
| signed_amount | numeric(20,4) | no | — |
| reason | text | no | — |
| approved_by_operator_binding_id | uuid | no | platform_operator_bindings.id |
| posted_at | timestamptz | no | — |
| source_key | varchar(64) | no | — |

PK: id. Unique: (source_key). Checks: version >= 1.

## platform_collection_attempts

Owner: platform-billing; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| invoice_id | uuid | no | platform_invoices.id |
| attempted_at | timestamptz | no | — |
| provider_reference | text | yes | — |
| status | text: submitted, succeeded, failed, unknown | no | — |
| next_attempt_at | timestamptz | yes | — |
| safe_error_code | varchar(64) | yes | — |

PK: id. Unique: none beyond PK. Checks: version >= 1.

## commercial_cases

Owner: platform-billing; feature: F24; scope: global; history: versioned.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| contract_id | uuid | no | subscription_contracts.id |
| invoice_id | uuid | yes | platform_invoices.id |
| kind | text: dispute, chargeback, extension, refund, closure | no | — |
| status | text: open, reviewing, approved, rejected, resolved | no | — |
| reason | text | no | — |
| owner_operator_binding_id | uuid | no | platform_operator_bindings.id |

PK: id. Unique: none beyond PK. Checks: version >= 1.

## commercial_lifecycle_transitions

Owner: platform-billing; feature: F24; scope: global; history: append_only.

| Column | Type | Null | Default / relation |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| created_at | timestamptz | no | now() |
| updated_at | timestamptz | no | now() |
| version | integer | no | 1 |
| contract_id | uuid | no | subscription_contracts.id |
| from_state | varchar(64) | no | — |
| to_state | varchar(64) | no | — |
| effective_at | timestamptz | no | — |
| reason | text | no | — |
| approved_by_operator_binding_id | uuid | no | platform_operator_bindings.id |
| notice_reference | text | no | — |
| policy_version | varchar(64) | no | — |

PK: id. Unique: none beyond PK. Checks: version >= 1.


