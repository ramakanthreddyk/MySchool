// Generated identity routes from OpenAPI.
export const identityRoutes = {
  "enrolment_batches_submit": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/enrolment-batches/submit",
    "method": "POST"
  },
  "tenant_user_access_list": {
    "path": "/api/v1/tenants/{tenantId}/user-access",
    "method": "GET"
  },
  "tenant_user_access_set": {
    "path": "/api/v1/tenants/{tenantId}/user-access/{id}",
    "method": "PUT"
  },
  "platform_user_access_list": {
    "path": "/api/v1/platform/organisations/{tenantId}/user-access",
    "method": "GET"
  },
  "platform_user_access_set": {
    "path": "/api/v1/platform/organisations/{tenantId}/user-access/{id}",
    "method": "PUT"
  },
  "guardian_admin_relationship_context": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/admin-relationship",
    "method": "GET"
  },
  "guardian_admin_relationship_confirm": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/admin-relationship/commands/confirm",
    "method": "POST"
  },
  "guardian_admin_relationship_revoke": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/admin-relationship/commands/revoke",
    "method": "POST"
  },
  "academic_rollovers_list": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/rollovers",
    "method": "GET"
  },
  "academic_rollovers_view": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/rollovers/{id}",
    "method": "GET"
  },
  "academic_rollovers_preview": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/rollovers/preview",
    "method": "POST"
  },
  "academic_rollovers_apply": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/rollovers/commands/apply",
    "method": "POST"
  },
  "school_student_notices": {
    "path": "/api/v1/tenants/{tenantId}/schools/{id}/student-notices",
    "method": "POST"
  },
  "portal_school_notices": {
    "path": "/api/v1/tenants/{tenantId}/portal/notices",
    "method": "GET"
  },
  "schools_list": {
    "path": "/api/v1/tenants/{tenantId}/schools",
    "method": "GET"
  },
  "schools_create": {
    "path": "/api/v1/tenants/{tenantId}/schools",
    "method": "POST"
  },
  "schools_view": {
    "path": "/api/v1/tenants/{tenantId}/schools/{id}",
    "method": "GET"
  },
  "schools_edit": {
    "path": "/api/v1/tenants/{tenantId}/schools/{id}",
    "method": "PATCH"
  },
  "campuses_list": {
    "path": "/api/v1/tenants/{tenantId}/campuses",
    "method": "GET"
  },
  "campuses_create": {
    "path": "/api/v1/tenants/{tenantId}/campuses",
    "method": "POST"
  },
  "campuses_view": {
    "path": "/api/v1/tenants/{tenantId}/campuses/{id}",
    "method": "GET"
  },
  "campuses_edit": {
    "path": "/api/v1/tenants/{tenantId}/campuses/{id}",
    "method": "PATCH"
  },
  "accounting_entities_list": {
    "path": "/api/v1/tenants/{tenantId}/accounting-entities",
    "method": "GET"
  },
  "accounting_entities_create": {
    "path": "/api/v1/tenants/{tenantId}/accounting-entities",
    "method": "POST"
  },
  "accounting_entities_view": {
    "path": "/api/v1/tenants/{tenantId}/accounting-entities/{id}",
    "method": "GET"
  },
  "accounting_entities_edit": {
    "path": "/api/v1/tenants/{tenantId}/accounting-entities/{id}",
    "method": "PATCH"
  },
  "campus_accounting_assignments_list": {
    "path": "/api/v1/tenants/{tenantId}/campus-accounting-assignments",
    "method": "GET"
  },
  "campus_accounting_assignments_create": {
    "path": "/api/v1/tenants/{tenantId}/campus-accounting-assignments",
    "method": "POST"
  },
  "campus_accounting_assignments_view": {
    "path": "/api/v1/tenants/{tenantId}/campus-accounting-assignments/{id}",
    "method": "GET"
  },
  "campus_accounting_assignments_edit": {
    "path": "/api/v1/tenants/{tenantId}/campus-accounting-assignments/{id}",
    "method": "PATCH"
  },
  "students_list": {
    "path": "/api/v1/tenants/{tenantId}/students",
    "method": "GET"
  },
  "students_create": {
    "path": "/api/v1/tenants/{tenantId}/students",
    "method": "POST"
  },
  "students_view": {
    "path": "/api/v1/tenants/{tenantId}/students/{id}",
    "method": "GET"
  },
  "students_edit": {
    "path": "/api/v1/tenants/{tenantId}/students/{id}",
    "method": "PATCH"
  },
  "guardians_list": {
    "path": "/api/v1/tenants/{tenantId}/guardians",
    "method": "GET"
  },
  "guardians_create": {
    "path": "/api/v1/tenants/{tenantId}/guardians",
    "method": "POST"
  },
  "guardians_view": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}",
    "method": "GET"
  },
  "guardians_edit": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}",
    "method": "PATCH"
  },
  "guardian_links_list": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links",
    "method": "GET"
  },
  "guardian_links_create": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links",
    "method": "POST"
  },
  "guardian_links_view": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}",
    "method": "GET"
  },
  "guardian_links_edit": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}",
    "method": "PATCH"
  },
  "enrolments_list": {
    "path": "/api/v1/tenants/{tenantId}/enrolments",
    "method": "GET"
  },
  "enrolments_create": {
    "path": "/api/v1/tenants/{tenantId}/enrolments",
    "method": "POST"
  },
  "enrolments_placement_options": {
    "path": "/api/v1/tenants/{tenantId}/enrolments/placement-options",
    "method": "GET"
  },
  "enrolments_view": {
    "path": "/api/v1/tenants/{tenantId}/enrolments/{id}",
    "method": "GET"
  },
  "enrolments_edit": {
    "path": "/api/v1/tenants/{tenantId}/enrolments/{id}",
    "method": "PATCH"
  },
  "academic_years_list": {
    "path": "/api/v1/tenants/{tenantId}/academic-years",
    "method": "GET"
  },
  "academic_years_create": {
    "path": "/api/v1/tenants/{tenantId}/academic-years",
    "method": "POST"
  },
  "academic_years_view": {
    "path": "/api/v1/tenants/{tenantId}/academic-years/{id}",
    "method": "GET"
  },
  "academic_years_edit": {
    "path": "/api/v1/tenants/{tenantId}/academic-years/{id}",
    "method": "PATCH"
  },
  "terms_list": {
    "path": "/api/v1/tenants/{tenantId}/terms",
    "method": "GET"
  },
  "terms_create": {
    "path": "/api/v1/tenants/{tenantId}/terms",
    "method": "POST"
  },
  "terms_view": {
    "path": "/api/v1/tenants/{tenantId}/terms/{id}",
    "method": "GET"
  },
  "terms_edit": {
    "path": "/api/v1/tenants/{tenantId}/terms/{id}",
    "method": "PATCH"
  },
  "programmes_list": {
    "path": "/api/v1/tenants/{tenantId}/programmes",
    "method": "GET"
  },
  "programmes_create": {
    "path": "/api/v1/tenants/{tenantId}/programmes",
    "method": "POST"
  },
  "programmes_view": {
    "path": "/api/v1/tenants/{tenantId}/programmes/{id}",
    "method": "GET"
  },
  "programmes_edit": {
    "path": "/api/v1/tenants/{tenantId}/programmes/{id}",
    "method": "PATCH"
  },
  "grades_list": {
    "path": "/api/v1/tenants/{tenantId}/grades",
    "method": "GET"
  },
  "grades_create": {
    "path": "/api/v1/tenants/{tenantId}/grades",
    "method": "POST"
  },
  "grades_view": {
    "path": "/api/v1/tenants/{tenantId}/grades/{id}",
    "method": "GET"
  },
  "grades_edit": {
    "path": "/api/v1/tenants/{tenantId}/grades/{id}",
    "method": "PATCH"
  },
  "sections_list": {
    "path": "/api/v1/tenants/{tenantId}/sections",
    "method": "GET"
  },
  "sections_create": {
    "path": "/api/v1/tenants/{tenantId}/sections",
    "method": "POST"
  },
  "sections_view": {
    "path": "/api/v1/tenants/{tenantId}/sections/{id}",
    "method": "GET"
  },
  "sections_edit": {
    "path": "/api/v1/tenants/{tenantId}/sections/{id}",
    "method": "PATCH"
  },
  "subjects_list": {
    "path": "/api/v1/tenants/{tenantId}/subjects",
    "method": "GET"
  },
  "subjects_create": {
    "path": "/api/v1/tenants/{tenantId}/subjects",
    "method": "POST"
  },
  "subjects_view": {
    "path": "/api/v1/tenants/{tenantId}/subjects/{id}",
    "method": "GET"
  },
  "subjects_edit": {
    "path": "/api/v1/tenants/{tenantId}/subjects/{id}",
    "method": "PATCH"
  },
  "teaching_assignments_list": {
    "path": "/api/v1/tenants/{tenantId}/teaching-assignments",
    "method": "GET"
  },
  "teaching_assignments_create": {
    "path": "/api/v1/tenants/{tenantId}/teaching-assignments",
    "method": "POST"
  },
  "teaching_assignments_view": {
    "path": "/api/v1/tenants/{tenantId}/teaching-assignments/{id}",
    "method": "GET"
  },
  "attendance_sessions_list": {
    "path": "/api/v1/tenants/{tenantId}/attendance-sessions",
    "method": "GET"
  },
  "attendance_sessions_view": {
    "path": "/api/v1/tenants/{tenantId}/attendance-sessions/{id}",
    "method": "GET"
  },
  "guardians_verify-contact": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/commands/verify-contact",
    "method": "POST"
  },
  "schools_activate": {
    "path": "/api/v1/tenants/{tenantId}/schools/{id}/commands/activate",
    "method": "POST"
  },
  "guardian_links_verify": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/commands/verify",
    "method": "POST"
  },
  "guardian_links_activate": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/commands/activate",
    "method": "POST"
  },
  "guardian_links_restrict": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/commands/restrict",
    "method": "POST"
  },
  "guardian_links_revoke": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/commands/revoke",
    "method": "POST"
  },
  "guardian_access_grants_grant": {
    "path": "/api/v1/tenants/{tenantId}/guardian-access-grants/commands/grant",
    "method": "POST"
  },
  "guardian_access_grants_revoke": {
    "path": "/api/v1/tenants/{tenantId}/guardian-access-grants/{id}/commands/revoke",
    "method": "POST"
  },
  "enrolments_approve": {
    "path": "/api/v1/tenants/{tenantId}/enrolments/{id}/commands/approve",
    "method": "POST"
  },
  "enrolments_apply": {
    "path": "/api/v1/tenants/{tenantId}/enrolments/{id}/commands/apply",
    "method": "POST"
  },
  "enrolments_end": {
    "path": "/api/v1/tenants/{tenantId}/enrolments/{id}/commands/end",
    "method": "POST"
  },
  "academic_years_activate": {
    "path": "/api/v1/tenants/{tenantId}/academic-years/{id}/commands/activate",
    "method": "POST"
  },
  "teaching_assignments_end": {
    "path": "/api/v1/tenants/{tenantId}/teaching-assignments/{id}/commands/end",
    "method": "POST"
  },
  "portal_children": {
    "path": "/api/v1/tenants/{tenantId}/portal/children",
    "method": "GET"
  },
  "portal_attendance": {
    "path": "/api/v1/tenants/{tenantId}/portal/attendance",
    "method": "GET"
  },
  "portal_results": {
    "path": "/api/v1/tenants/{tenantId}/portal/results",
    "method": "GET"
  },
  "guardians_guardian_contacts_list": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/children/guardian-contacts",
    "method": "GET"
  },
  "me": {
    "path": "/api/v1/me",
    "method": "GET"
  },
  "memberships": {
    "path": "/api/v1/me/memberships",
    "method": "GET"
  },
  "job_status": {
    "path": "/api/v1/tenants/{tenantId}/jobs/{id}",
    "method": "GET"
  },
  "job_retry": {
    "path": "/api/v1/tenants/{tenantId}/jobs/{id}/retry",
    "method": "POST"
  },
  "object_upload": {
    "path": "/api/v1/tenants/{tenantId}/objects/upload",
    "method": "POST"
  },
  "object_complete": {
    "path": "/api/v1/tenants/{tenantId}/objects/{id}/complete",
    "method": "POST"
  },
  "object_download": {
    "path": "/api/v1/tenants/{tenantId}/objects/{id}/download",
    "method": "GET"
  },
  "object_content_put": {
    "path": "/api/v1/tenants/{tenantId}/objects/{id}/content",
    "method": "PUT"
  },
  "object_content_get": {
    "path": "/api/v1/tenants/{tenantId}/objects/{id}/content",
    "method": "GET"
  },
  "guardian_links_evidence_list": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/evidence",
    "method": "GET"
  },
  "guardian_contacts_evidence_list": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/contacts/{contactId}/evidence",
    "method": "GET"
  },
  "guardian_account_invitation_create": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-invitations",
    "method": "POST"
  },
  "guardian_account_invitation_list": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-invitations",
    "method": "GET"
  },
  "guardian_account_invitation_revoke": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-invitations/{invitationId}/revoke",
    "method": "POST"
  },
  "guardian_account_invitation_claim": {
    "path": "/api/v1/tenants/{tenantId}/me/guardian-account-claims",
    "method": "POST"
  },
  "guardian_account_cases": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-claims",
    "method": "GET"
  },
  "guardian_account_evidence": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-claims/{invitationId}/evidence",
    "method": "GET"
  },
  "guardian_account_bind": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-claims/{invitationId}/bind-account",
    "method": "POST"
  },
  "guardian_account_bindings": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-bindings",
    "method": "GET"
  },
  "guardian_account_revoke": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-bindings/{bindingId}/revoke",
    "method": "POST"
  },
  "platform_onboard": {
    "path": "/api/v1/platform/organisations/onboard",
    "method": "POST"
  },
  "session_logout": {
    "path": "/api/v1/me/logout",
    "method": "POST"
  },
  "access_context": {
    "path": "/api/v1/tenants/{tenantId}/access-context",
    "method": "GET"
  },
  "guardian_account_renew": {
    "path": "/api/v1/tenants/{tenantId}/guardians/{id}/account-claims/{invitationId}/renew",
    "method": "POST"
  },
  "guardian_purpose_context": {
    "path": "/api/v1/tenants/{tenantId}/guardian-links/{id}/purpose-access",
    "method": "GET"
  },
  "employee_access_context": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access",
    "method": "GET"
  },
  "employee_role_grant": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/grants",
    "method": "POST"
  },
  "employee_role_revoke": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/grants/{id}/revoke",
    "method": "POST"
  },
  "employee_management_context": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/management",
    "method": "GET"
  },
  "employee_role_selection_save": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/role-options",
    "method": "POST"
  },
  "employee_direct_role_grant": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/direct-grants",
    "method": "POST"
  },
  "employee_direct_role_revoke": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/direct-grants/{id}/revoke",
    "method": "POST"
  },
  "employee_invitation_list": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/invitations",
    "method": "GET"
  },
  "employee_invitation_issue": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/invitations",
    "method": "POST"
  },
  "employee_invitation_revoke": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/invitations/{id}/revoke",
    "method": "POST"
  },
  "employee_invitation_accept": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/employee-access/invitations/{id}/accept",
    "method": "POST"
  },
  "employee_invitation_own": {
    "path": "/api/v1/tenants/{tenantId}/employee-invitations",
    "method": "GET"
  },
  "attendance_sessions_generate": {
    "path": "/api/v1/tenants/{tenantId}/attendance-sessions/commands/generate",
    "method": "POST"
  },
  "attendance_sessions_mark": {
    "path": "/api/v1/tenants/{tenantId}/attendance-sessions/{id}/commands/mark",
    "method": "POST"
  },
  "attendance_sessions_submit": {
    "path": "/api/v1/tenants/{tenantId}/attendance-sessions/{id}/commands/submit",
    "method": "POST"
  },
  "attendance_sessions_correct": {
    "path": "/api/v1/tenants/{tenantId}/attendance-sessions/{id}/commands/correct",
    "method": "POST"
  },
  "assessments_list": {
    "path": "/api/v1/tenants/{tenantId}/assessments",
    "method": "GET"
  },
  "assessments_create": {
    "path": "/api/v1/tenants/{tenantId}/assessments",
    "method": "POST"
  },
  "assessments_view": {
    "path": "/api/v1/tenants/{tenantId}/assessments/{id}",
    "method": "GET"
  },
  "assessments_edit": {
    "path": "/api/v1/tenants/{tenantId}/assessments/{id}/commands/edit",
    "method": "POST"
  },
  "assessments_enter_results": {
    "path": "/api/v1/tenants/{tenantId}/assessments/{id}/commands/enter-results",
    "method": "POST"
  },
  "assessments_review": {
    "path": "/api/v1/tenants/{tenantId}/assessments/{id}/commands/review",
    "method": "POST"
  },
  "assessments_publish": {
    "path": "/api/v1/tenants/{tenantId}/assessments/{id}/commands/publish",
    "method": "POST"
  },
  "assessments_correct": {
    "path": "/api/v1/tenants/{tenantId}/assessments/{id}/commands/correct",
    "method": "POST"
  },
  "fee_items_list": {
    "path": "/api/v1/tenants/{tenantId}/fee-items",
    "method": "GET"
  },
  "fee_items_create": {
    "path": "/api/v1/tenants/{tenantId}/fee-items",
    "method": "POST"
  },
  "fee_items_view": {
    "path": "/api/v1/tenants/{tenantId}/fee-items/{id}",
    "method": "GET"
  },
  "fee_items_edit": {
    "path": "/api/v1/tenants/{tenantId}/fee-items/{id}/commands/edit",
    "method": "POST"
  },
  "fee_items_retire": {
    "path": "/api/v1/tenants/{tenantId}/fee-items/{id}/commands/retire",
    "method": "POST"
  },
  "fee_assignments_list": {
    "path": "/api/v1/tenants/{tenantId}/fee-assignments",
    "method": "GET"
  },
  "fee_assignments_create": {
    "path": "/api/v1/tenants/{tenantId}/fee-assignments",
    "method": "POST"
  },
  "fee_assignments_view": {
    "path": "/api/v1/tenants/{tenantId}/fee-assignments/{id}",
    "method": "GET"
  },
  "fee_assignments_preview": {
    "path": "/api/v1/tenants/{tenantId}/fee-assignments/commands/preview",
    "method": "POST"
  },
  "fee_assignments_generate": {
    "path": "/api/v1/tenants/{tenantId}/fee-assignments/{id}/commands/generate",
    "method": "POST"
  },
  "fee_assignments_cancel": {
    "path": "/api/v1/tenants/{tenantId}/fee-assignments/{id}/commands/cancel",
    "method": "POST"
  },
  "student_charges_list": {
    "path": "/api/v1/tenants/{tenantId}/student-charges",
    "method": "GET"
  },
  "student_charges_view": {
    "path": "/api/v1/tenants/{tenantId}/student-charges/{id}",
    "method": "GET"
  },
  "student_charges_cancel": {
    "path": "/api/v1/tenants/{tenantId}/student-charges/{id}/commands/cancel",
    "method": "POST"
  },
  "student_journeys_view": {
    "path": "/api/v1/tenants/{tenantId}/student-journeys/{id}",
    "method": "GET"
  },
  "fee_statements_view": {
    "path": "/api/v1/tenants/{tenantId}/fee-statements/{id}",
    "method": "GET"
  },
  "fee_payments_list": {
    "path": "/api/v1/tenants/{tenantId}/fee-payments",
    "method": "GET"
  },
  "fee_payments_record": {
    "path": "/api/v1/tenants/{tenantId}/fee-payments",
    "method": "POST"
  },
  "fee_payments_view": {
    "path": "/api/v1/tenants/{tenantId}/fee-payments/{id}",
    "method": "GET"
  },
  "fee_payments_save_draft": {
    "path": "/api/v1/tenants/{tenantId}/fee-payments/commands/save-draft",
    "method": "POST"
  },
  "fee_payments_discard_draft": {
    "path": "/api/v1/tenants/{tenantId}/fee-payments/commands/discard-draft",
    "method": "POST"
  },
  "student_charges_refund": {
    "path": "/api/v1/tenants/{tenantId}/student-charges/{id}/commands/refund",
    "method": "POST"
  },
  "student_charges_apply_credit": {
    "path": "/api/v1/tenants/{tenantId}/student-charges/{id}/commands/apply-credit",
    "method": "POST"
  },
  "student_charges_reverse_credit": {
    "path": "/api/v1/tenants/{tenantId}/student-charges/{id}/commands/reverse-credit",
    "method": "POST"
  },
  "fee_payments_recover": {
    "path": "/api/v1/tenants/{tenantId}/fee-payments/commands/recover",
    "method": "POST"
  },
  "fee_payments_reverse": {
    "path": "/api/v1/tenants/{tenantId}/fee-payments/{id}/commands/reverse",
    "method": "POST"
  },
  "portal_child_overview": {
    "path": "/api/v1/tenants/{tenantId}/portal/child-overview",
    "method": "GET"
  },
  "auth_status": {
    "path": "/auth/status",
    "method": "GET"
  },
  "local_password_login": {
    "path": "/auth/password/login",
    "method": "POST"
  },
  "local_password_change": {
    "path": "/auth/password/change",
    "method": "POST"
  },
  "own_password_change": {
    "path": "/api/v1/me/password",
    "method": "POST"
  },
  "platform_local_account_issue": {
    "path": "/api/v1/platform/local-accounts",
    "method": "POST"
  },
  "local_mfa_status": {
    "path": "/auth/mfa/status",
    "method": "POST"
  },
  "local_mfa_enroll": {
    "path": "/auth/mfa/enroll",
    "method": "POST"
  },
  "local_mfa_confirm": {
    "path": "/auth/mfa/confirm",
    "method": "POST"
  },
  "local_mfa_verify": {
    "path": "/auth/mfa/verify",
    "method": "POST"
  },
  "school_local_account_issue": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/staff-logins",
    "method": "POST"
  },
  "school_local_password_reset": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/staff-logins/reset",
    "method": "POST"
  },
  "platform_school_plans_list": {
    "path": "/api/v1/platform/school-plans",
    "method": "GET"
  },
  "platform_school_plan_assign": {
    "path": "/api/v1/platform/organisations/{tenantId}/school-plan",
    "method": "POST"
  },
  "platform_organisations_list": {
    "path": "/api/v1/platform/organisations",
    "method": "GET"
  },
  "platform_organisation_detail": {
    "path": "/api/v1/platform/organisations/{tenantId}",
    "method": "GET"
  },
  "platform_organisation_details_update": {
    "path": "/api/v1/platform/organisations/{tenantId}/details",
    "method": "POST"
  },
  "platform_org_admin_password_reset": {
    "path": "/api/v1/platform/organisations/{tenantId}/org-admins/{userId}/password-reset",
    "method": "POST"
  },
  "platform_org_admin_enabled": {
    "path": "/api/v1/platform/organisations/{tenantId}/org-admins/{userId}/enabled",
    "method": "POST"
  },
  "platform_access_profiles_list": {
    "path": "/api/v1/platform/access-profiles",
    "method": "GET"
  },
  "platform_access_profile_assign": {
    "path": "/api/v1/platform/organisations/{tenantId}/access-profile",
    "method": "POST"
  },
  "teacher_candidates_list": {
    "path": "/api/v1/tenants/{tenantId}/teacher-candidates",
    "method": "GET"
  },
  "teacher_subjects_list": {
    "path": "/api/v1/tenants/{tenantId}/teacher-subjects",
    "method": "GET"
  },
  "timetable_slots_list": {
    "path": "/api/v1/tenants/{tenantId}/timetable-slots",
    "method": "GET"
  },
  "timetable_slots_create": {
    "path": "/api/v1/tenants/{tenantId}/timetable-slots",
    "method": "POST"
  },
  "timetable_configuration_list": {
    "path": "/api/v1/tenants/{tenantId}/timetable-configuration",
    "method": "GET"
  },
  "timetable_configuration_save": {
    "path": "/api/v1/tenants/{tenantId}/timetable-configuration/commands/save",
    "method": "POST"
  },
  "timetable_generation_preview": {
    "path": "/api/v1/tenants/{tenantId}/timetable-generation/commands/preview",
    "method": "POST"
  },
  "timetable_generation_commit": {
    "path": "/api/v1/tenants/{tenantId}/timetable-generation/commands/commit",
    "method": "POST"
  },
  "timetable_slots_move": {
    "path": "/api/v1/tenants/{tenantId}/timetable-slots/{id}/commands/move",
    "method": "POST"
  },
  "timetable_slots_cancel": {
    "path": "/api/v1/tenants/{tenantId}/timetable-slots/{id}/commands/cancel",
    "method": "POST"
  },
  "parent_local_account_issue": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/parent-logins",
    "method": "POST"
  },
  "enrolment_batches_list": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/enrolment-batches",
    "method": "GET"
  },
  "enrolment_batches_save": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/enrolment-batches",
    "method": "POST"
  },
  "enrolment_batches_view": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/enrolment-batches/{batchId}",
    "method": "GET"
  },
  "enrolment_batches_check": {
    "path": "/api/v1/tenants/{tenantId}/schools/{schoolId}/enrolment-batches/check",
    "method": "POST"
  }
};
