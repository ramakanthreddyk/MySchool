// Generates planning artifacts only. Never creates a database or application.
const fs = require('fs');
const path = require('path');
const {payloadKeys,edges}=require('./contract-definitions.cjs');
const installReceiptContracts=require('./receipt-contracts.cjs');
const installGuardianContracts=require('./guardian-contracts.cjs');
const root = __dirname;
const source = JSON.parse(fs.readFileSync(path.join(root, 'schema.json'), 'utf8').replace(/^\uFEFF/, ''));
const clone = x => JSON.parse(JSON.stringify(x));
const modules = [
 ['F01','Governance','R1A','owner,school_admin','organisations,schools,campuses,accounting_entities,campus_accounting_assignments,policy_versions,closure_requests,data_requests,retention_policy_versions,legal_holds,custom_field_definitions','configure,review,activate,close','D01,D02,D11,D14,D31'],
 ['F02','Access','R1A; SSO/offline R4','owner,security_admin','tenant_memberships,invitations,roles,role_bindings,delegation_grants,ownership_recovery_cases,support_access_sessions,service_principals,offline_devices,sso_connections','invite,grant,revoke,recover','D04,D05,D17,D29,D32'],
 ['F03','Registry','R1A; group transfers R4','registrar,safeguarding_reviewer','students,guardians,guardian_links,guardian_access_grants,families,enrolments,duplicate_cases,lifecycle_requests,rollover_batches','verify,place,withdraw,correct,transfer','D05,D10,D19,D23'],
 ['F04','Academics','R1A; timetable R3','academic_head,teacher','academic_years,terms,programmes,grades,sections,subjects,teaching_assignments,curriculum_versions,teaching_groups,subject_enrolments,rooms,timetable_versions','approve,assign,schedule,publish','D09,D10,D24'],
 ['F05','Workforce','R1A; leave R3','hr,academic_head','staff_profiles,employment_periods,leave_policies,leave_requests,handover_tasks,staff_asset_assignments','approve,substitute,end,handover','D04,D17,D24,D27'],
 ['F06','Attendance','R1A','teacher,attendance_admin','attendance_sessions,absence_followups','generate,mark,submit,lock,correct','D12,D13'],
 ['F07','Fees','R1B','finance_admin,cashier,finance_approver','payer_accounts,fee_schedule_versions,charge_batches,charges,concessions,instalment_agreements,fee_disputes,service_contracts,service_restrictions','preview,post,adjust,dispute,restrict','D06,D08,D21,D23'],
 ['F08','Payments','R1B','cashier,finance_approver,reconciler','merchant_accounts,payment_intents,payment_transactions,receipts,refund_cases,chargeback_cases,settlements,financial_exceptions,receipt_series,cashier_sessions,cash_deposits','record,confirm,allocate,refund,reconcile','D07,D08'],
 ['F09','Assessment and support','R1C; support R3','teacher,moderator,academic_head,specialist','grading_schemes,assessment_definitions,assessment_attempts,result_publications,progression_decisions,learning_objectives,observations,support_plans,parent_summaries','enter,moderate,publish,correct,progress','D09,D11'],
 ['F10','Documents','R1B–C','template_editor,document_issuer','document_templates,document_template_versions,document_issuance_requests,issued_documents,document_verification_tokens','preview,approve,issue,download,void','D09,D11'],
 ['F11','Communication','R1C','sender,notice_approver','notices','preview,approve,schedule,cancel,acknowledge','D11,D13,D22'],
 ['F12','Admissions','R2','admissions_officer,registrar','enquiries,applications,application_evaluations,offers','review,offer,accept,handoff','D05,D10,D11'],
 ['F13','Parent service','R2','guardian,case_officer,specialist','parent_cases,meetings,reenrolment_intentions','triage,assign,respond,resolve,reopen','D11,D32'],
 ['F14','Learning','R3','teacher,student','learning_resources,learning_assignments,submissions','publish,submit,review,release','D09,D11'],
 ['F15','Media and website','R2','media_editor,consent_reviewer,publisher','media_assets,media_albums,publication_consents,public_media_versions,website_domains,website_pages,website_page_versions,website_deployments,public_staff_profiles','scan,consent,publish,revoke,deploy','D11,D13,D31'],
 ['F16','Procurement and inventory','R3','purchaser,receiver,storekeeper,finance_approver','suppliers,supplier_bank_versions,purchase_requisitions,purchase_orders,goods_receipts,supplier_invoices,inventory_items,stock_locations,stock_lots,material_lists,store_orders,stock_reservations,fulfilments,stock_returns,inventory_counts','approve,receive,reserve,fulfil,return,count','D25,D28'],
 ['F17','Library','R3','librarian','library_titles,library_copies,library_holds,library_loans,library_fine_requests','hold,checkout,renew,return,fine','D25'],
 ['F18','Transport','R3','dispatcher,driver,attendant','vehicles,routes,route_versions,transport_assignments,trips,transport_incidents','assign,dispatch,board,handover,close','D12,D26'],
 ['F19','Boarding and meals','R3','warden,kitchen_supervisor','boarding_units,boarding_rooms,beds,bed_allocations,boarding_rollcalls,boarding_leave_requests,meal_menus,meal_plans,meal_orders','allocate,rollcall,leave,return,fulfil','D12,D26'],
 ['F20','Health','pilot decision or R3','health_specialist,care_staff','health_instructions,health_incidents,restricted_health_notes,emergency_access_grants','verify,acknowledge,care,escalate,review','D11,D12,D26,D32'],
 ['F21','Payroll and accounting','R4','payroll_preparer,payroll_approver,accountant,controller','pay_term_versions,payroll_runs,payroll_bank_versions,payroll_disbursements,accounts,accounting_periods,posting_mapping_versions,journals,account_reconciliations,financial_exports','validate,approve,disburse,post,reconcile,close','D06,D27,D28'],
 ['F22','Reporting','basic R1; group R4','report_viewer,auditor','metric_definitions,report_jobs','run,export,download','D11,D14'],
 ['F23','Migration and integrations','imports R1; connectors R4','migration_operator,integration_admin','integration_connections,sync_runs,sync_quarantines,transfer_manifests,offline_sync_batches','dry_run,reconcile,apply,quarantine,rotate','D03,D16,D19,D29,D30'],
 ['F24','Commercial','R1 if sold; enterprise expansion later','commercial_admin,platform_commercial','platform_billing_accounts,plan_versions,subscription_contracts,subscription_items,platform_invoices,platform_payments,commercial_cases,runoff_grants','quote,accept,invoice,restrict,reactivate,close','D15,D21,D22,D31'],
].map(([id,name,stage,roles,resources,actions,decisions])=>({id,name,stage,roles:roles.split(','),resources:resources.split(','),actions:actions.split(','),decisions:decisions.split(',')}));
const schema = clone(source);
require('./local-credentials-tables.cjs')(schema);
require('./platform-local-account-tables.cjs')(schema);
require('./local-mfa-tables.cjs')(schema);
require('./school-local-account-tables.cjs')(schema);
require('./school-local-reset-tables.cjs')(schema);
require('./platform-access-profile-tables.cjs')(schema);
schema.contract_version = '1.1-draft'; schema.date = '2026-10-13';
schema.status = 'implementation_specification_proposed_policy_gates';
schema.conventions.unique_nulls = 'Explicit nulls_not_distinct rules below override default PostgreSQL NULL-distinct uniqueness.';
schema.conventions.checks = 'checks are historical requirements; implementation_constraints classifies executable row checks and owner transaction invariants. Never execute prose as SQL.';
function addTable(name,owner,feature,definitions,unique,refs){
 const common=[{name:'id',type:'uuid',nullable:false,default:'gen_random_uuid()'},{name:'tenant_id',type:'uuid',nullable:false},{name:'created_at',type:'timestamptz',nullable:false,default:'now()'},{name:'updated_at',type:'timestamptz',nullable:false,default:'now()'},{name:'version',type:'integer',nullable:false,default:1}];
 const columns=definitions.map(([name,type,nullable=false,values])=>({name,type,nullable,...(values?{allowed_values:values}: {})}));
 const foreign_keys=[{columns:['tenant_id'],referenced_table:'organisations',referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null},...refs.map(([column,table,global=false])=>({columns:global?[column]:['tenant_id',column],referenced_table:table,referenced_columns:global?['id']:['tenant_id','id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null}))];
 schema.tables.push({name,scope:'tenant',owner,feature,primary_key:['tenant_id','id'],columns:[...common,...columns],unique:[['id'],...unique],checks:['version >= 1'],history_mode:'versioned',foreign_keys});
}
addTable('command_requests','jobs','F23',[
 ['actor_key','varchar(200)'],['operation','varchar(100)'],['key','varchar(100)'],['request_hash','bytea'],['status','text',false,['claimed','completed','failed','unknown']],['result_resource_type','varchar(100)',true],['result_resource_id','uuid',true],['safe_result','jsonb',true],['claimed_at','timestamptz'],['completed_at','timestamptz',true],['expires_at','timestamptz',true]
],[['tenant_id','actor_key','operation','key']],[]);
schema.tables.find(t=>t.name==='command_requests').columns.push({name:'request_payload',type:'jsonb',nullable:true});
addTable('object_uploads','storage','F10',[
 ['object_id','uuid'],['guardian_link_id','uuid',true],['guardian_contact_id','uuid',true],['guardian_account_invitation_id','uuid',true],['owner_version','integer'],['membership_id','uuid'],['command_id','uuid'],['authority_digest','bytea'],['expires_at','timestamptz'],['finalized_object_version','integer',true]
],[['tenant_id','object_id'],['tenant_id','command_id']],[['object_id','objects'],['guardian_link_id','guardian_links'],['guardian_contact_id','guardian_contacts'],['guardian_account_invitation_id','guardian_account_invitations'],['membership_id','tenant_memberships'],['command_id','command_requests']]);
const objectUploads=schema.tables.find(t=>t.name==='object_uploads');
objectUploads.columns.push({name:'admissions_consent_evidence_id',type:'uuid',nullable:true});
objectUploads.foreign_keys.push({columns:['tenant_id','admissions_consent_evidence_id'],referenced_table:'admissions_consent_evidence',referenced_columns:['tenant_id','id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null});
addTable('guardian_contact_proofs','students','F03',[
 ['guardian_contact_id','uuid'],['contact_version','integer'],['evidence_object_id','uuid'],['verified_by_user_id','uuid'],['command_id','uuid']
],[['tenant_id','guardian_contact_id'],['tenant_id','evidence_object_id'],['tenant_id','command_id']],[['guardian_contact_id','guardian_contacts'],['evidence_object_id','objects'],['verified_by_user_id','users',true],['command_id','command_requests']]);
addTable('guardian_account_invitations','students','F03',[
 ['guardian_id','uuid'],['guardian_version','integer'],['guardian_contact_id','uuid'],['contact_version','integer'],['contact_proof_id','uuid'],['invited_by_membership_id','uuid'],['issuer_session_hash','bytea'],['token_hash','bytea'],['command_id','uuid'],['status','text',false,['pending','claimed','revoked']],['expires_at','timestamptz'],['claimed_membership_id','uuid',true],['claimed_user_id','uuid',true],['claimed_at','timestamptz',true],['claim_command_id','uuid',true]
],[['tenant_id','token_hash'],['tenant_id','command_id'],['tenant_id','claim_command_id']],[['guardian_id','guardians'],['guardian_contact_id','guardian_contacts'],['contact_proof_id','guardian_contact_proofs'],['invited_by_membership_id','tenant_memberships'],['command_id','command_requests'],['claimed_membership_id','tenant_memberships'],['claimed_user_id','users',true],['claim_command_id','command_requests']]);
addTable('guardian_binding_proofs','students','F03',[
 ['guardian_user_binding_id','uuid'],['invitation_id','uuid'],['invitation_version','integer'],['guardian_version','integer'],['membership_version','integer'],['user_version','integer'],['user_security_version','integer'],['evidence_object_id','uuid'],['verified_by_user_id','uuid'],['command_id','uuid']
],[['tenant_id','guardian_user_binding_id'],['tenant_id','invitation_id'],['tenant_id','evidence_object_id'],['tenant_id','command_id']],[['guardian_user_binding_id','guardian_user_bindings'],['invitation_id','guardian_account_invitations'],['evidence_object_id','objects'],['verified_by_user_id','users',true],['command_id','command_requests']]);
addTable('guardian_binding_proof_generations','students','F03',[
 ['guardian_user_binding_id','uuid'],['generation','integer'],['invitation_id','uuid'],['invitation_version','integer'],['guardian_version','integer'],['membership_version','integer'],['user_version','integer'],['user_security_version','integer'],['evidence_object_id','uuid'],['renewal_policy_id','uuid'],['renewal_policy_version','integer'],['renewal_policy_hash','bytea'],['renewal_binding_id','uuid'],['verified_by_user_id','uuid'],['command_id','uuid']
],[['tenant_id','guardian_user_binding_id','generation'],['tenant_id','invitation_id'],['tenant_id','evidence_object_id'],['tenant_id','command_id']],[['guardian_user_binding_id','guardian_user_bindings'],['invitation_id','guardian_account_invitations'],['evidence_object_id','objects'],['renewal_policy_id','policy_versions'],['renewal_binding_id','policy_bindings'],['verified_by_user_id','users',true],['command_id','command_requests']]);
addTable('import_batches','integrations','F23',[
 ['school_id','uuid'],['object_id','uuid'],['kind','text',false,['students','enrolments','opening_balances','staff']],['schema_version','integer'],['status','text',false,['staged','validated','approved','applying','completed','completed_with_exceptions','failed','cancelled']],['source_key','varchar(100)'],['requested_by_user_id','uuid'],['approved_by_user_id','uuid',true],['workflow_id','uuid'],['validated_count','integer'],['rejected_count','integer']
],[['tenant_id','source_key']],[['school_id','schools'],['object_id','objects'],['requested_by_user_id','users',true],['approved_by_user_id','users',true],['workflow_id','workflow_instances']]);
addTable('employee_access_invitations','authorisation','F02',[
 ['school_id','uuid'],['membership_id','uuid'],['membership_version','integer'],['role_id','uuid'],['role_version','integer'],
 ['role_digest','bytea'],['policy_id','uuid'],['policy_version','integer'],['policy_digest','bytea'],['policy_binding_id','uuid'],
 ['issued_by_membership_id','uuid'],['issuer_session_hash','bytea'],['staff_reference','varchar(64)'],['legal_name','varchar(200)'],
 ['status','text',false,['pending','accepted','revoked']],['expires_at','timestamptz'],['accepted_at','timestamptz',true],
 ['staff_id','uuid',true],['staff_binding_id','uuid',true]
],[],[['school_id','schools'],['membership_id','tenant_memberships'],['role_id','roles'],['policy_id','policy_versions'],['policy_binding_id','policy_bindings'],['issued_by_membership_id','tenant_memberships'],['staff_id','staff_profiles'],['staff_binding_id','staff_user_bindings']]);
addTable('school_employee_role_sets','authorisation','F02',[
 ['school_id','uuid'],['configured_by_membership_id','uuid']
],[['tenant_id','school_id']],[['school_id','schools'],['configured_by_membership_id','tenant_memberships']]);
addTable('school_employee_role_options','authorisation','F02',[
 ['role_set_id','uuid'],['role_id','uuid'],['role_version','integer'],['role_digest','bytea'],['configured_by_membership_id','uuid']
],[['tenant_id','role_set_id','role_id']],[['role_set_id','school_employee_role_sets'],['role_id','roles'],['configured_by_membership_id','tenant_memberships']]);
addTable('school_employee_direct_role_assignments','authorisation','F02',[
 ['school_id','uuid'],['role_binding_id','uuid'],['membership_id','uuid'],['role_id','uuid'],['role_version','integer'],['role_digest','bytea'],['assigned_by_membership_id','uuid']
],[['tenant_id','role_binding_id']],[['school_id','schools'],['role_binding_id','role_bindings'],['membership_id','tenant_memberships'],['role_id','roles'],['assigned_by_membership_id','tenant_memberships']]);
const schoolEmployeeDirectRoleAssignments=schema.tables.find(t=>t.name==='school_employee_direct_role_assignments');
schoolEmployeeDirectRoleAssignments.implementation_constraints??=[];
schoolEmployeeDirectRoleAssignments.implementation_constraints.push(
 {id:'school_employee_direct_role_assignments.pin',kind:'sql_check',expression:'role_version > 0 AND octet_length(role_digest) = 32'}
);
const schoolEmployeeRoleOptions=schema.tables.find(t=>t.name==='school_employee_role_options');
schoolEmployeeRoleOptions.implementation_constraints??=[];
schoolEmployeeRoleOptions.implementation_constraints.push(
 {id:'school_employee_role_options.pin',kind:'sql_check',expression:'role_version > 0 AND octet_length(role_digest) = 32'}
);
// Generated by GitHub Copilot - Oct-23-2026
// Phase 1 school ERP owners installed by migration 0043: simple section assessments, fee items mapped to students, manual payments.
addTable('assessments','assessment','F09',[['school_id','uuid'],['academic_year_id','uuid'],['section_id','uuid'],['subject_name','text'],['title','text'],['assessed_on','date'],['max_mark','numeric(7,2)'],['status','text',false,['draft','reviewed','published']],['last_entered_by_user_id','uuid',true],['reviewed_by_user_id','uuid',true],['reviewed_at','timestamptz',true],['published_by_user_id','uuid',true],['published_at','timestamptz',true]],[],[['school_id','schools'],['academic_year_id','academic_years'],['section_id','sections'],['last_entered_by_user_id','users',true],['reviewed_by_user_id','users',true],['published_by_user_id','users',true]]);
addTable('assessment_results','assessment','F09',[['assessment_id','uuid'],['student_id','uuid'],['enrolment_id','uuid'],['mark','numeric(7,2)',true],['absent','boolean'],['grade_label','text',true],['remark','text',true],['entered_by_user_id','uuid'],['entered_at','timestamptz']],[['tenant_id','assessment_id','student_id']],[['assessment_id','assessments'],['student_id','students'],['enrolment_id','enrolments'],['entered_by_user_id','users',true]]);
addTable('assessment_result_corrections','assessment','F09',[['result_id','uuid'],['previous_mark','numeric(7,2)',true],['previous_absent','boolean'],['previous_grade_label','text',true],['new_mark','numeric(7,2)',true],['new_absent','boolean'],['new_grade_label','text',true],['reason','text'],['corrected_by_user_id','uuid']],[],[['result_id','assessment_results'],['corrected_by_user_id','users',true]]);
addTable('fee_items','fees','F07',[['school_id','uuid'],['code','text'],['name','text'],['category','text',false,['tuition','bus','books','sports','uniform','activity','exam','other']],['currency','text'],['amount','numeric(12,2)'],['description','text',true],['status','text',false,['active','retired']],['retired_reason','text',true]],[['tenant_id','school_id','code']],[['school_id','schools']]);
addTable('fee_assignments','fees','F07',[['school_id','uuid'],['fee_item_id','uuid'],['academic_year_id','uuid'],['target_kind','text',false,['academic_year','grade','section','student']],['grade_id','uuid',true],['section_id','uuid',true],['student_id','uuid',true],['period_label','text'],['due_on','date'],['currency','text'],['amount','numeric(12,2)'],['status','text',false,['active','cancelled']],['cancelled_reason','text',true]],[],[['school_id','schools'],['fee_item_id','fee_items'],['academic_year_id','academic_years'],['grade_id','grades'],['section_id','sections'],['student_id','students']]);
addTable('student_charges','fees','F07',[['school_id','uuid'],['student_id','uuid'],['fee_item_id','uuid'],['assignment_id','uuid'],['enrolment_id','uuid',true],['category','text',false,['tuition','bus','books','sports','uniform','activity','exam','other']],['description','text'],['period_label','text'],['currency','text'],['amount','numeric(12,2)'],['due_on','date'],['status','text',false,['open','cancelled']],['cancelled_reason','text',true],['cancelled_by_user_id','uuid',true],['cancelled_at','timestamptz',true]],[['tenant_id','assignment_id','student_id']],[['school_id','schools'],['student_id','students'],['fee_item_id','fee_items'],['assignment_id','fee_assignments'],['enrolment_id','enrolments'],['cancelled_by_user_id','users',true]]);
schema.tables.push({name:'fee_receipt_sequences',scope:'tenant',owner:'payments',feature:'F08',primary_key:['tenant_id','school_id'],columns:[{name:'tenant_id',type:'uuid',nullable:false},{name:'school_id',type:'uuid',nullable:false},{name:'next_number',type:'bigint',nullable:false,default:1},{name:'updated_at',type:'timestamptz',nullable:false,default:'now()'}],unique:[],checks:['next_number >= 1'],history_mode:'current_state',foreign_keys:[{columns:['tenant_id'],referenced_table:'organisations',referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null},{columns:['tenant_id','school_id'],referenced_table:'schools',referenced_columns:['tenant_id','id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null}]});
addTable('fee_payments','payments','F08',[['school_id','uuid'],['student_id','uuid'],['receipt_number','text'],['method','text',false,['cash','bank_transfer','cheque','card_terminal','other']],['currency','text'],['amount','numeric(12,2)'],['received_on','date'],['reference','text',true],['note','text',true],['status','text',false,['recorded','reversed']],['recorded_by_user_id','uuid'],['reversed_by_user_id','uuid',true],['reversed_at','timestamptz',true],['reversal_reason','text',true]],[['tenant_id','school_id','receipt_number']],[['school_id','schools'],['student_id','students'],['recorded_by_user_id','users',true],['reversed_by_user_id','users',true]]);
addTable('fee_payment_allocations','payments','F08',[['payment_id','uuid'],['charge_id','uuid'],['amount','numeric(12,2)']],[['tenant_id','payment_id','charge_id']],[['payment_id','fee_payments'],['charge_id','student_charges']]);addTable('import_rows','integrations','F23',[
 ['batch_id','uuid'],['row_number','integer'],['source_reference','varchar(100)'],['source_version','varchar(100)',true],['safe_errors','jsonb'],['status','text',false,['pending','validated','applied','rejected','failed']],['result_resource_type','varchar(100)',true],['result_resource_id','uuid',true]
],[['tenant_id','batch_id','row_number']],[['batch_id','import_batches']]);
schema.tables.push({name:'platform_audit_records',scope:'global',owner:'audit',feature:'F02',primary_key:['id'],columns:[
 {name:'id',type:'uuid',nullable:false,default:'gen_random_uuid()'},{name:'created_at',type:'timestamptz',nullable:false,default:'now()'},{name:'updated_at',type:'timestamptz',nullable:false,default:'now()'},{name:'version',type:'integer',nullable:false,default:1},
 ...[['actor_user_id','uuid',true],['actor_principal_id','uuid',true],['operator_binding_id','uuid',true],['affected_tenant_id','uuid',true],['action','varchar(100)',false],['resource_type','varchar(100)',false],['resource_id','uuid',false],['before_version','integer',true],['after_version','integer',true],['safe_changes','jsonb',false],['occurred_at','timestamptz',false],['correlation_id','uuid',false],['audit_key_id','varchar(100)',false],['previous_integrity_hash','bytea',true],['integrity_hash','bytea',false],['audit_sequence','bigint',false],['audit_region','varchar(64)',false]].map(([name,type,nullable])=>({name,type,nullable}))
 ],unique:[['audit_region','audit_sequence']],checks:['version >= 1','Exactly one actor user/principal; global action verified by current identity or operator authority; safe_changes contains no private school payload'],history_mode:'append_only',foreign_keys:[...[['actor_user_id','users'],['actor_principal_id','service_principals'],['operator_binding_id','platform_operator_bindings'],['affected_tenant_id','organisations']].map(([column,table])=>({columns:[column],referenced_table:table,referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null}))]});
schema.tables.find(t=>t.name==='job_runs').columns.push(...[['claim_token','uuid'],['claimed_by','uuid'],['lease_expires_at','timestamptz'],['heartbeat_at','timestamptz'],['available_at','timestamptz'],['completed_at','timestamptz']].map(([name,type])=>({name,type,nullable:name!=='available_at',...(name==='available_at'?{default:'now()'}:{})})));
// Short-lived, single-use browser login state must survive replicas/restarts.
schema.tables.push({name:'auth_login_transactions',scope:'global',owner:'identity',feature:'F02',primary_key:['id'],columns:[
 {name:'id',type:'uuid',nullable:false,default:'gen_random_uuid()'},{name:'created_at',type:'timestamptz',nullable:false,default:'now()'},{name:'updated_at',type:'timestamptz',nullable:false,default:'now()'},{name:'version',type:'integer',nullable:false,default:1},
 ...[['state_hash','bytea',false],['browser_hash','bytea',false],['requester_hash','bytea',false],['sealed_request','bytea',false],['encryption_key_id','varchar(100)',false],['return_path','varchar(100)',false],['expires_at','timestamptz',false],['consumed_at','timestamptz',true]].map(([name,type,nullable])=>({name,type,nullable}))
 ],unique:[['state_hash']],checks:['version >= 1','expires_at > created_at','Single use consumes state/browser binding atomically; approved return path only; encrypted PKCE/nonce state expires after five minutes'],history_mode:'versioned',foreign_keys:[]});
schema.tables.push({name:'onboarding_reviews',scope:'global',owner:'identity',feature:'F01',primary_key:['id'],columns:[
 {name:'id',type:'uuid',nullable:false,default:'gen_random_uuid()'},{name:'created_at',type:'timestamptz',nullable:false,default:'now()'},{name:'updated_at',type:'timestamptz',nullable:false,default:'now()'},{name:'version',type:'integer',nullable:false,default:1},
 ...[['review_reference','varchar(100)',false],['owner_user_id','uuid',false],['reviewed_by_user_id','uuid',false],['approved_request_hash','bytea',false],['verified_evidence_reference','varchar(1000)',false],['reviewed_at','timestamptz',false],['expires_at','timestamptz',false],['status','text',false],['consumed_by_user_id','uuid',true],['consumed_at','timestamptz',true],['tenant_id','uuid',true]].map(([name,type,nullable])=>({name,type,nullable,...(name==='status'?{allowed_values:['approved','consumed','revoked']}: {})}))
 ],unique:[['review_reference']],checks:['version >= 1','expires_at > reviewed_at','Independent verified review pins the complete onboarding request; consumed once by a different strong-auth operator; owner is not impersonated'],history_mode:'versioned',foreign_keys:[...['owner_user_id','reviewed_by_user_id','consumed_by_user_id'].map(column=>({columns:[column],referenced_table:'users',referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null})),{columns:['tenant_id'],referenced_table:'organisations',referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null}]});
schema.tables.find(t=>t.name==='sessions').columns.find(c=>c.name==='auth_level').default='basic';
schema.tables.find(t=>t.name==='sessions').columns.push({name:'logout_key_hash',type:'bytea',nullable:true});
schema.tables.find(t=>t.name==='job_runs').foreign_keys.push({columns:['claimed_by'],referenced_table:'service_principals',referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:'INV-SCOPE verifies tenant-owned or explicitly authorized operator worker'});
for(const [table,prefix]of [['applications','portal'],['payment_intents','payer']])schema.tables.find(t=>t.name===table).columns.push({name:prefix+'_token_hash',type:'bytea',nullable:true},{name:prefix+'_token_expires_at',type:'timestamptz',nullable:true});
schema.tables.find(t=>t.name==='audit_records').columns.push({name:'previous_integrity_hash',type:'bytea',nullable:true},{name:'audit_key_id',type:'varchar(100)',nullable:false},{name:'audit_sequence',type:'bigint',nullable:false});
schema.tables.find(t=>t.name==='audit_records').unique.push(['tenant_id','audit_sequence']);
const by = Object.fromEntries(schema.tables.map(t=>[t.name,t]));
const calendarSqlChecks=new Map([
 ['academic_years',new Set(['isfinite(starts_on) AND isfinite(ends_on)'])],
 ['terms',new Set(['isfinite(starts_on) AND isfinite(ends_on)','sequence >= 1'])],
 ['campus_accounting_assignments',new Set(['isfinite(effective_from) AND (effective_to IS NULL OR isfinite(effective_to))'])]
]);
for(const [table,checks] of calendarSqlChecks)by[table].checks.push(...checks);
by.audit_records.checks.push('num_nonnulls(actor_user_id,actor_principal_id)=1',"audit_sequence>=1 AND octet_length(integrity_hash)=32 AND ((audit_sequence=1 AND previous_integrity_hash IS NULL) OR (audit_sequence>1 AND octet_length(previous_integrity_hash)=32 AND previous_integrity_hash IS NOT NULL))");
by.command_requests.checks.push('octet_length(request_hash)=32',"(status IN ('claimed','failed','unknown') AND completed_at IS NULL AND safe_result IS NULL) OR (status='completed' AND completed_at IS NOT NULL AND safe_result IS NOT NULL)");
by.outbox_events.checks.push('schema_version>=1 AND aggregate_sequence>=1 AND attempt_count>=0');
const commandSqlChecks=new Map([
 ['audit_records',new Set(by.audit_records.checks.slice(-2))],
 ['command_requests',new Set(by.command_requests.checks.slice(-2))],
 ['outbox_events',new Set(by.outbox_events.checks.slice(-1))]
]);
by.organisations.columns.push({name:'onboarding_review_reference',type:'varchar(100)',nullable:true},{name:'onboarding_key_hash',type:'bytea',nullable:true},{name:'onboarding_request_hash',type:'bytea',nullable:true});
by.organisations.unique.push(['onboarding_review_reference'],['onboarding_key_hash']);
function candidateKey(name, columns) {const t=by[name]; if(!t.unique.some(x=>x.join(',')===columns.join(',')))t.unique.push(columns);}
// Global commercial rows still have tenant ownership: preserve it through every link.
for(const name of ['platform_billing_accounts','subscription_contracts','subscription_items']) candidateKey(name,['tenant_id','id']);
for(const t of schema.tables) for(const fk of t.foreign_keys) {
 const target = by[fk.referenced_table];
 if(target && target.scope==='global' && target.columns.some(c=>c.name==='tenant_id'&&!c.nullable) && t.columns.some(c=>c.name==='tenant_id'&&!c.nullable) && fk.columns.length===1 && fk.referenced_columns[0]==='id') {
   candidateKey(target.name,['tenant_id','id']); fk.columns=['tenant_id',...fk.columns];fk.referenced_columns=['tenant_id','id']; fk.additional_rule='Owning tenant enforced by composite key; validate additional school/entity scope under INV-SCOPE.';
 }
 if(t.scope==='global'&&t.columns.some(c=>c.name==='tenant_id'&&!c.nullable)&&target?.scope==='tenant'&&fk.columns.length===1) {
   fk.columns=['tenant_id',...fk.columns];fk.referenced_columns=['tenant_id',...fk.referenced_columns];
 }
}
const nullRules = ['website_pages','stock_lots','material_list_items','projection_checkpoints','usage_daily_snapshots'];
const intervals=[['effective_from','effective_to'],['starts_on','ends_on'],['starts_at','ends_at'],['starts_at','expires_at'],['opens_at','closes_at'],['period_start','period_end']];
for(const t of schema.tables) {
 t.implementation_constraints=[];
 for(const [i,c] of t.checks.entries()) {
  // Historical checks mix executable row predicates with cross-record prose.
  // Classify complete clauses, never infer SQL from a matching prefix.
  const clauses=c.split(';').map(x=>x.trim()).filter(Boolean);
  for(const [j,raw] of clauses.entries()) {
   const expression=raw==='0 <= start_minute < end_minute <= 1440'?'start_minute >= 0 AND end_minute > start_minute AND end_minute <= 1440':raw;
   const executable=/^(\w+\s*(>=|>|=)\s*(\d+|\w+)|\w+ between \d+ and \d+|\w+ IS NULL OR \w+\s*(>=|>)\s*\w+|\w+ \+ \w+ = \w+)$/.test(expression)||expression==='start_minute >= 0 AND end_minute > start_minute AND end_minute <= 1440';
   t.implementation_constraints.push({id:`${t.name}.legacy.${i+1}.${j+1}`,kind:executable||commandSqlChecks.get(t.name)?.has(expression)||calendarSqlChecks.get(t.name)?.has(expression)?'sql_check':'owner_transaction',expression,contract:'19_Implementation_Contract.md#invariants',applies_before:'every owner write and commit',failure:'VALIDATION_FAILED or CONFLICT; no partial effect'});
  }
 }
 for(const c of t.columns.filter(c=>c.allowed_values)) t.implementation_constraints.push({id:`${t.name}.${c.name}.enum`,kind:'sql_check',expression:`${c.name} IN (${c.allowed_values.map(x=>"'"+x+"'").join(',')})`});
 for(const [a,b] of intervals) if(t.columns.some(c=>c.name===a)&&t.columns.some(c=>c.name===b)) {
  const timestamp=t.columns.find(c=>c.name===a).type==='timestamptz';
  t.implementation_constraints.push({id:`${t.name}.${a}.interval`,kind:'sql_check',expression:`${b} IS NULL OR ${b} ${timestamp?'>':'>='} ${a}`});
 }
 t.unique_rules = t.unique.map(columns=>({columns,nulls_not_distinct:nullRules.includes(t.name)&&columns.some(n=>t.columns.find(c=>c.name===n).nullable)}));
 t.indexes = t.foreign_keys.filter(f=>!(f.columns.length===1&&f.columns[0]==='tenant_id')).map(f=>({columns:f.columns,reason:'FK lookup and owner relationship validation; remove if covered by a leading PK/unique/index prefix'}));
 t.scope_contract='INV-SCOPE';t.history_contract='INV-HISTORY';
 for(const c of t.columns) {
  const secret=/approved_request_hash|verified_evidence_reference|review_reference|state_hash|browser_hash|requester_hash|sealed_request|encryption_key_id|logout_key_hash|onboarding_key_hash|onboarding_review_reference|token_hash|request_hash|claim_token|audit_key_id|secret|private_key|encrypted|account_number|device_public_key|auth_provider_ref|provider_session_ref|storage_key|key_ref|integrity_hash|checksum/.test(c.name);
  const restricted=/evidence|restrictions|emergency_contact|bank|account_number|clinical|safe_payload|safe_changes|reason|note|body|contact_value|before_snapshot|after_snapshot/.test(c.name);
  c.classification=t.name.startsWith('local_')||['platform_local_account_issues','school_local_account_issues','school_local_password_resets','tenant_access_profiles'].includes(t.name)||secret?'system_only':['id','tenant_id','created_at','updated_at','version'].includes(c.name)?'internal':t.name==='health_instructions'||t.owner==='progress-support'?'restricted':t.owner==='health'?'clinical':t.owner==='payroll'?'salary':restricted?'restricted':['payments','fees','accounting','platform-billing'].includes(t.owner)?'financial':c.name==='legal_name'||/birth|contact|address|name|user_id|student_id|guardian_id/.test(c.name)?'personal':'internal';
  c.retention_category=['payments','fees','accounting','platform-billing'].includes(t.owner)?'financial':t.owner==='health'?'health':t.owner==='payroll'?'employment':t.owner==='audit'?'audit':t.owner==='identity'?'identity':'school_records';
  c.migration_rule='Preserve source reference via external_mappings; validate owner constraints; never infer permission, verification, approval or published status from imported fields.';
 }
}
// Session-bound local assurance is private proof, never imported or exposed.
by.sessions.columns.push(...[['local_password_version','integer'],['local_factor_version','integer'],['local_mfa_verified_at','timestamptz']].map(([name,type])=>({name,type,nullable:true,classification:'system_only',retention_category:'identity',migration_rule:'Never import session proof; establish it only during current local authentication.'})));
// Limits are now explicit instead of depending on signed 32-bit byte counts.
by.objects.columns.find(c=>c.name==='byte_size').type='bigint';
by.attendance_entries.implementation_constraints.push({id:'attendance.minutes_late',kind:'sql_check',expression:'minutes_late IS NULL OR minutes_late >= 0'});
by.tenant_access_profiles.implementation_constraints.push(
 {id:'tenant_access_profiles.keys',kind:'sql_check',expression:"profile_key IN ('core','learning','complete') AND (previous_profile_key IS NULL OR previous_profile_key IN ('core','learning','complete'))"},
 {id:'tenant_access_profiles.hashes',kind:'sql_check',expression:'octet_length(command_hash) = 32 AND octet_length(request_hash) = 32'}
);
by.payment_transactions.implementation_constraints.push({id:'payment.online_identity',kind:'owner_transaction',expression:'For online/provider methods: merchant_id, provider, provider_transaction_id required on confirmed money; merchant provider/entity/currency match transaction; pending intent may have no transaction record.',contract:'INV-MONEY'});
schema.extensions=[
 {name:'command_requests',scope:'tenant',reason:'Durable synchronous command deduplication and uncertain-commit recovery',columns:{tenant_id:'uuid',id:'uuid',actor_key:'varchar(200)',operation:'varchar(100)',key:'varchar(100)',request_hash:'bytea',status:'claimed|completed|failed|unknown',result_resource_id:'uuid?',safe_result:'bounded jsonb?',claimed_at:'timestamptz',completed_at:'timestamptz?',expires_at:'timestamptz?'},primary_key:['tenant_id','id'],unique:[['tenant_id','actor_key','operation','key']],contract:'INV-RETRY'},
 {name:'job_runs additions',scope:'tenant',columns:{claim_token:'uuid?',claimed_by:'uuid? -> service_principals',lease_expires_at:'timestamptz?',heartbeat_at:'timestamptz?',available_at:'timestamptz',completed_at:'timestamptz?'},contract:'INV-JOBS'},
 {name:'import_batches/import_rows',scope:'tenant',reason:'Bounded all-or-nothing import with reviewable row validation and dry-run evidence',columns:{batch:'tenant_id,id,school_id,object_id,kind,schema_version,status,source_key,requested_by,approved_by,version',row:'tenant_id,id,batch_id,row_number,source_reference,validated_payload_schema,errors,status,result_id'},unique:[['tenant_id','source_key'],['tenant_id','batch_id','row_number']],contract:'INV-IMPORT'},
];
fs.writeFileSync(path.join(root,'implementation-schema.json'),JSON.stringify(schema,null,2)+'\n');
// Concrete schema conversion: decimal values are strings; booleans never become truthy strings.
const components={};
function prop(c) {
 let p;
 if(c.allowed_values)p={type:'string',enum:c.allowed_values};
 else if(c.type==='uuid')p={type:'string',format:'uuid'};
 else if(c.type==='date')p={type:'string',format:'date'};
 else if(c.type==='timestamptz')p={type:'string',format:'date-time'};
 else if(c.type==='boolean')p={type:'boolean'};
 else if(/integer|bigint/.test(c.type))p=c.type==='bigint'?{type:'string',pattern:'^[0-9]+$'}:{type:'integer'};
 else if(c.type.startsWith('numeric'))p={type:'string',pattern:'^-?[0-9]+(?:\\.[0-9]{1,'+(c.type.match(/,(\d+)\)/)?.[1]||8)+'})?$'};
 else if(c.type==='jsonb')p={$ref:'#/components/schemas/StructuredPayload'};
 else if(c.type==='bytea')p={type:'string',contentEncoding:'base64'};
 else p={type:'string',maxLength:Number(c.type.match(/\((\d+)\)/)?.[1]||4000)};
 if(c.nullable) p={anyOf:[p,{type:'null'}]};
 return {...p,'x-classification':c.classification,'x-retention':c.retention_category};
}
components.StructuredPayload={type:'object',additionalProperties:false,required:['schema_version','kind','entries'],properties:{schema_version:{type:'integer',const:1},kind:{type:'string',enum:['grading','eligibility','audience','policy','metric','mapping','snapshot','configuration','manifest']},entries:{type:'array',maxItems:500,items:{type:'object',additionalProperties:false,required:['key','value_type'],properties:{key:{type:'string',maxLength:100},value_type:{enum:['text','decimal','boolean','date','uuid']},text:{type:'string',maxLength:4000},decimal:{type:'string',pattern:'^-?[0-9]+(?:\\.[0-9]{1,8})?$'},boolean:{type:'boolean'},date:{type:'string',format:'date'},uuid:{type:'string',format:'uuid'}}}}},description:'Owner-specific allowed entry keys and exactly one value matching value_type are required by document 19 payload registry; no arbitrary keys, recursion, executable expressions or sensitive event snapshots.'};
components.Error={type:'object',additionalProperties:false,required:['code','message','correlation_id'],properties:{code:{enum:['UNAUTHENTICATED','FORBIDDEN','NOT_FOUND','VALIDATION_FAILED','STALE_VERSION','IDEMPOTENCY_CONFLICT','CAPACITY_CONFLICT','INVALID_TRANSITION','POLICY_NOT_APPROVED','PROVIDER_UNKNOWN','RATE_LIMITED','DEPENDENCY_UNAVAILABLE']},message:{type:'string',maxLength:500},correlation_id:{type:'string',format:'uuid'},fields:{type:'array',maxItems:100,items:{type:'object',additionalProperties:false,required:['field','code'],properties:{field:{type:'string'},code:{type:'string'}}}}}};
components.Command={type:'object',additionalProperties:false,required:['reason'],properties:{reason:{type:'string',minLength:1,maxLength:1000},effective_on:{type:'string',format:'date'},evidence_object_id:{type:'string',format:'uuid'}}};
components.AsyncResult={type:'object',additionalProperties:false,required:['job_id','status','status_url'],properties:{job_id:{type:'string',format:'uuid'},status:{enum:['queued','running','completed','failed','unknown']},status_url:{type:'string'},result_id:{type:['string','null'],format:'uuid'}}};
const commonServer = new Set('id tenant_id created_at updated_at version status workflow_id posted_at issued_at entered_at entered_by_user_id recorded_at recorded_by_user_id verified_by_user_id granted_by_user_id published_at approved_by_operator_binding_id requested_by_user_id requested_by_principal_id provider_transaction_id provider_intent_id security_version access_version entitlement_version aggregate_sequence source_key source_module reverses_id merged_into_id integrity_hash'.split(' '));
const neverCreate = new Set('organisations result_publications payment_transactions receipts issued_documents public_media_versions website_deployments payroll_disbursements platform_invoices platform_payments financial_exports scope_bindings guardian_access_grants rollover_batches document_issuance_requests report_jobs sync_runs offline_sync_batches stock_reservations fulfilments'.split(' '));
const permissions=[];const operations=[];const screens=[];const paths={};
const approvalRoles=new Set('owner security_admin safeguarding_reviewer registrar admissions_officer academic_head teacher hr finance_approver moderator template_editor notice_approver case_officer consent_reviewer publisher librarian dispatcher warden kitchen_supervisor health_specialist payroll_approver controller integration_admin platform_commercial'.split(' '));
const sensitiveRoles=new Set('owner school_admin security_admin safeguarding_reviewer registrar admissions_officer academic_head teacher specialist hr sender notice_approver consent_reviewer librarian dispatcher warden kitchen_supervisor migration_operator integration_admin health_specialist payroll_preparer payroll_approver accountant controller finance_admin finance_approver reconciler platform_commercial'.split(' '));
function operation(module,table,method,url,action,request,extra={}) {
 const id=`${table}_${action}`;
 const permission=`${table}.${action}`;
 let permittedRoles=extra.approval?module.roles.filter(r=>approvalRoles.has(r)):module.roles.filter(r=>!['guardian','student','driver','attendant','care_staff'].includes(r)||['view','list','board','alight','handover','submit','acknowledge','care'].includes(action));
 if(['plan_versions','platform_operator_bindings','capability_definitions','price_components'].includes(table)&&method!=='get')permittedRoles=['platform_commercial'];
 if(!permissions.some(p=>p.key===permission))permissions.push({key:permission,module:module.id,action,roles:permittedRoles,scope:'same qualifying binding; INV-ACCESS; no cross-binding privilege composition',independent_approval:extra.approval||false});
 const o={id,module:module.id,table,method,path:url,permission,capability:`${by[table].owner}.${table}.${action}`,request:request||null,response:method==='get'?`${table}Read`:extra.async?'AsyncResult':`${table}Read`,transaction:extra.transaction||'INV-SCOPE, INV-ACCESS, INV-HISTORY, INV-RETRY',...extra};operations.push(o);
 const parameters=[{name:'tenantId',in:'path',required:true,schema:{type:'string',format:'uuid'}}];
 if(url.includes('{id}'))parameters.push({name:'id',in:'path',required:true,schema:{type:'string',format:'uuid'}});
 if(method==='get'&&!url.includes('{id}'))parameters.push({name:'limit',in:'query',schema:{type:'integer',minimum:1,maximum:100,default:50}},{name:'cursor',in:'query',schema:{type:'string',maxLength:1000}},{name:'q',in:'query',schema:{type:'string',maxLength:100}});
 if(method==='get'&&!url.includes('{id}'))for(const c of by[table].columns.filter(c=>['school_id','entity_id','section_id','academic_year_id','local_date','status'].includes(c.name)))parameters.push({name:c.name,in:'query',schema:prop({...c,nullable:false})});
 if(method!=='get')parameters.push({name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',minLength:16,maxLength:100}});
 if(url.includes('{id}')&&method!=='get')parameters.push({name:'If-Match',in:'header',required:true,schema:{type:'string',pattern:'^"[0-9]+"$'}});
 const codes=method==='get'?['200']:extra.async?['202']:method==='post'&&!url.includes('{id}')?['201']:['200'];
 const responses={};for(const code of [...codes,'400','401','403','404','409','412','422','429','503'])responses[code]={description:code==='412'?'Version mismatch':Number(code)>=400?'Safe error with no forbidden existence disclosure':'Authoritative accepted result',content:{'application/json':{schema:{$ref:`#/components/schemas/${Number(code)>=400?'Error':o.response}`}}}};
 if(method==='get'&&!url.includes('{id}'))responses['200'].content['application/json'].schema={type:'object',additionalProperties:false,required:['items','next_cursor'],properties:{items:{type:'array',maxItems:100,items:{$ref:`#/components/schemas/${table}Read`}},next_cursor:{type:['string','null']}}};
 paths[url]??={}; paths[url][method]={operationId:id,tags:[module.id],summary:`${action} ${table}`,security:[{bearerAuth:[]}],parameters,responses,'x-permission':permission,'x-capability':o.capability,'x-transaction':o.transaction,...(request?{requestBody:{required:true,content:{'application/json':{schema:{$ref:`#/components/schemas/${request}`}}}}}:{})};
 return id;
}
for(const m of modules) for(const table of m.resources) {
 const t=by[table];if(!t)throw Error(table);
 const base=`/api/v1/tenants/{tenantId}/${table.replaceAll('_','-')}`;
 const visible=t.columns.filter(c=>c.classification!=='system_only');
 components[`${table}Read`]={type:'object',additionalProperties:false,properties:Object.fromEntries(visible.map(c=>[c.name,prop(c)])),required:['id','version'],description:'Maximum staff projection; field-policy.json removes fields lacking independent clearance. Portal endpoints use narrower schemas. Schema fields do not themselves grant access.'};
 const write=t.columns.filter(c=>!commonServer.has(c.name)&&c.classification!=='system_only'&&!/approved_|confirmed_|completed_|locked_|received_at|attempt_count|next_number|source_snapshot|approved_snapshot|credential|provider_|token|selected_at/.test(c.name));
 components[`${table}Create`]={type:'object',additionalProperties:false,properties:Object.fromEntries(write.map(c=>[c.name,prop(c)])),required:write.filter(c=>!c.nullable&&c.default===undefined).map(c=>c.name)};
 components[`${table}Update`]={type:'object',additionalProperties:false,minProperties:1,properties:Object.fromEntries(write.map(c=>[c.name,prop(c)]))};
 const ids=[operation(m,table,'get',base,'list'),operation(m,table,'get',base+'/{id}','view')];
 if(!neverCreate.has(table))ids.push(operation(m,table,'post',base,'create',`${table}Create`));
 if((!neverCreate.has(table)||table==='organisations')&&t.history_mode==='versioned')ids.push(operation(m,table,'patch',base+'/{id}','edit',`${table}Update`,{precondition:'Only draft/unapproved configuration or nonfinancial current identity fields; every material edit invalidates approval.'}));
 screens.push({id:`${m.id}.${table}`,module:m.id,route:`/schools/:schoolId/${table.replaceAll('_','-')}`,title:table.replaceAll('_',' '),roles:m.roles,operations:ids,form_fields:write.map(c=>c.name),read_fields:visible.map(c=>c.name),layout:'Authorized list with search and bounded cursor pagination; detail with summary, child records, history and permitted actions; edit drawer with field errors.',states:['loading','empty','ready','validation_error','permission_denied','stale_conflict','pending','failed','unknown','archived','runoff'],access:'INV-ACCESS and field-policy.json',bulk:'No bulk mutation unless separately contracted; exports require current dataset permission.'});
}
const commands = {
 retention_policy_versions:'submit,approve,activate,retire',legal_holds:'release',service_principals:'revoke',offline_devices:'enrol,revoke,expire',
 guardians:'verify-contact',students:'merge-preview,merge-apply,bind-user',payer_accounts:'bind-user',staff_profiles:'bind-user',
 schools:'activate,close',campuses:'close',policy_versions:'submit,approve,activate,retire',closure_requests:'submit,approve,export,acknowledge,close',data_requests:'submit,approve,execute',
 tenant_memberships:'suspend,end',invitations:'accept,revoke',role_bindings:'revoke',delegation_grants:'revoke',ownership_recovery_cases:'submit,approve,apply',support_access_sessions:'approve,revoke',sso_connections:'test,approve,activate,rotate,disable',
 guardian_links:'verify,activate,restrict,revoke',guardian_access_grants:'grant,revoke',enrolments:'approve,apply,end,correct,transfer',duplicate_cases:'review,approve,reject',lifecycle_requests:'approve,apply',rollover_batches:'preview,validate,approve,apply,cancel',
 academic_years:'activate,close',teaching_assignments:'end',curriculum_versions:'review,approve,activate,retire',subject_enrolments:'approve,withdraw',timetable_versions:'validate,approve,publish',employment_periods:'approve,suspend,end',leave_requests:'submit,approve,reject,cancel',handover_tasks:'acknowledge',staff_asset_assignments:'return,lost,waive',route_versions:'approve,activate,retire',public_staff_profiles:'approve,publish,withdraw',meal_menus:'approve,retire',
 attendance_sessions:'generate,mark,submit,lock,correct,cancel',fee_schedule_versions:'submit,approve,activate,retire',charge_batches:'preview,approve,post',charges:'adjust',concessions:'submit,approve,reject,apply',instalment_agreements:'submit,approve,activate,cancel',fee_disputes:'open,hold,resolve',service_restrictions:'review,notify,schedule,apply,restore',
 merchant_accounts:'verify,approve,activate,rotate,retire',payment_intents:'submit,lookup,cancel',payment_transactions:'record-manual,confirm-manual,allocate,reallocate',refund_cases:'submit,approve,send,lookup,confirm-manual',chargeback_cases:'review,contest,resolve',settlements:'import,match,reconcile',cashier_sessions:'close,review',cash_deposits:'verify',financial_exceptions:'reconcile,resolve',receipts:'void',
 grading_schemes:'submit,approve,retire',assessment_definitions:'approve,open,close',assessment_attempts:'enter-marks,submit,moderate,approve,reopen',result_publications:'publish,correct',progression_decisions:'review,approve,apply',support_plans:'review,activate,revise,close',parent_summaries:'approve,publish',
 document_template_versions:'preview,approve,retire',document_issuance_requests:'issue,retry',issued_documents:'download,void',document_verification_tokens:'issue,revoke',notices:'preview,approve,schedule,cancel',
 applications:'submit,review,waitlist,reject',offers:'approve,issue,accept,expire,withdraw,handoff',parent_cases:'triage,assign,respond,resolve,reopen,close',meetings:'confirm,cancel,attended',learning_assignments:'publish,withdraw',submissions:'submit,review,release',
 media_assets:'upload,scan,approve',publication_consents:'verify,revoke',public_media_versions:'publish,revoke',website_domains:'verify,activate,retire',website_page_versions:'preview,approve,publish,archive',website_deployments:'deploy,rollback',
 suppliers:'verify,approve,hold,retire',supplier_bank_versions:'verify,approve',purchase_requisitions:'submit,approve,reject',purchase_orders:'approve,issue,cancel-remaining',goods_receipts:'accept,reject',supplier_invoices:'match,approve',store_orders:'reserve,confirm,fulfil,cancel',stock_reservations:'reserve,expire,release',fulfilments:'apply',stock_returns:'approve,receive,inspect,restock,dispose',inventory_counts:'submit,approve,apply',
 library_holds:'reserve,expire,cancel',library_loans:'checkout,renew,return,lost,found',library_fine_requests:'approve,handoff',transport_assignments:'approve,end',trips:'dispatch,board,alight,handover,close,cancel',transport_incidents:'escalate,resolve',
 bed_allocations:'approve,check-in,check-out',boarding_rollcalls:'record,submit',boarding_leave_requests:'approve,depart,return,overdue',meal_orders:'approve,cancel,fulfil',health_instructions:'verify,approve,acknowledge,retire',health_incidents:'triage,care,escalate,close',emergency_access_grants:'grant,revoke,review',
 pay_term_versions:'approve,activate,retire',payroll_runs:'validate,approve,disburse,reconcile,close',payroll_bank_versions:'verify,approve',payroll_disbursements:'submit,lookup,reconcile',accounting_periods:'closing-review,close,reopen',posting_mapping_versions:'approve,activate',journals:'validate,approve,post,reverse',account_reconciliations:'match,approve',financial_exports:'generate,download,acknowledge',
 report_jobs:'run,cancel,download',integration_connections:'test,approve,activate,rotate,disable',sync_runs:'dry-run,reconcile,apply,cancel',sync_quarantines:'review,resolve',transfer_manifests:'export,approve,accept,import',offline_sync_batches:'submit,review,apply',
 plan_versions:'approve,offer,retire',subscription_contracts:'quote,accept,renew,restrict,reactivate,cancel,close',subscription_items:'quote,accept,schedule-end',platform_invoices:'preview,issue,dispute,credit',platform_payments:'lookup,reconcile',commercial_cases:'review,approve,resolve',runoff_grants:'approve,extend,complete,revoke'
};
const asyncActions=new Set('export execute merge-apply apply generate post send issue retry deploy rollback disburse import dry-run reconcile run handoff lookup'.split(' '));
for(const [table,acts]of Object.entries(commands)) {
 const m=modules.find(m=>m.resources.includes(table));if(!m)throw Error(`Unmapped command ${table}`);
 const screen=screens.find(s=>s.id===`${m.id}.${table}`);
 for(const action of acts.split(',')) {
  const commandSchema=`${table}_${action.replaceAll('-','_')}Input`;
  components[commandSchema]=clone(components.Command);
  // Each command has a stable typed target envelope; nested field writes use exact authoring schema.
  if(['generate','mark','correct','enter-marks','record-manual','allocate','reallocate','publish','reserve','checkout','board','alight','handover','record','care','grant','assign','respond','transfer','quote','accept','import','dry-run','run','apply','issue'].includes(action)) {
   components[commandSchema].properties.input={$ref:`#/components/schemas/${table}Create`};
   components[commandSchema].description='input is the bounded owner authoring schema; workflow-contracts.json and document 19 define action-specific requirements, child records and forbidden changes.';
  }
  const tx=m.id==='F08'||m.id==='F07'?'INV-MONEY':m.id==='F16'||m.id==='F17'?'INV-STOCK':m.id==='F21'?'INV-LEDGER':m.id==='F18'||m.id==='F19'||m.id==='F20'?'INV-SAFETY':m.id==='F15'?'INV-PUBLICATION':m.id==='F24'?'INV-COMMERCIAL':'INV-WORKFLOW';
  const bootstrap={guardian_access_grants:'grant',rollover_batches:'preview',attendance_sessions:'generate',result_publications:'publish',payment_transactions:'record-manual',stock_reservations:'reserve',fulfilments:'apply',document_issuance_requests:'issue',public_media_versions:'publish',website_deployments:'deploy',payroll_disbursements:'submit',financial_exports:'generate',report_jobs:'run',sync_runs:'dry-run',offline_sync_batches:'submit',platform_invoices:'preview',platform_payments:'lookup'};
  const target=bootstrap[table]===action?'':'/{id}';
  if(!target&&components[commandSchema].properties.input)components[commandSchema].required.push('input');
  screen.operations.push(operation(m,table,'post',`/api/v1/tenants/{tenantId}/${table.replaceAll('_','-')}${target}/commands/${action}`,action,commandSchema,{async:asyncActions.has(action)&&!(table==='enrolments'&&action==='apply'),approval:['approve','verify','review','post','publish','disburse','restrict','merge-apply','reopen','void'].includes(action),transaction:tx+', INV-SCOPE, INV-ACCESS, INV-RETRY',workflow:`${table}.${action}`,creates_resource:!target}));
 }
}
// Global identities and tenant portals intentionally do not expose staff projections.
const portalSchemas={Student:{id:{type:'string',format:'uuid'},display_name:{type:'string'},school_id:{type:'string',format:'uuid'},section_name:{type:'string'}},Attendance:{local_date:{type:'string',format:'date'},code:{type:'string'},published_at:{type:'string',format:'date-time'}},Balance:{currency:{type:'string',pattern:'^[A-Z]{3}$'},amount_due:{type:'string'},charges:{type:'array',items:{type:'object',additionalProperties:false,properties:{id:{type:'string',format:'uuid'},amount:{type:'string'},due_on:{type:'string',format:'date'},status:{type:'string'}}}}},Result:{publication_id:{type:'string',format:'uuid'},sequence:{type:'integer'},published_at:{type:'string',format:'date-time'},document_status:{enum:['pending','issued','failed']},approved_summary:{type:'string'}}};
for(const[name,properties]of Object.entries(portalSchemas))components['Portal'+name]={type:'object',additionalProperties:false,properties};
for(const[route,model]of [['children','Student'],['attendance','Attendance'],['balances','Balance'],['results','Result']]) {
 paths[`/api/v1/tenants/{tenantId}/portal/${route}`]={get:{
  operationId:`portal_${route}`,tags:['portal'],security:[{bearerAuth:[]}],
  parameters:[{name:'tenantId',in:'path',required:true,schema:{type:'string',format:'uuid'}},{name:'studentId',in:'query',required:route!=='children',schema:{type:'string',format:'uuid'}}],
  responses:{
   '200':{description:'Only currently authorized published records; payer authority required for balances',content:{'application/json':{schema:{type:'array',maxItems:100,items:{$ref:`#/components/schemas/Portal${model}`}}}}},
   '404':{description:'Not found or not authorized',content:{'application/json':{schema:{$ref:'#/components/schemas/Error'}}}}
  },'x-permission':`portal.${route}`
 }};
 const portalOperation=paths[`/api/v1/tenants/{tenantId}/portal/${route}`].get;
 portalOperation.parameters.push({name:'limit',in:'query',schema:{type:'integer',minimum:1,maximum:100,default:50}},{name:'cursor',in:'query',schema:{type:'string',maxLength:1000}});
 portalOperation.responses['200'].content['application/json'].schema={type:'object',additionalProperties:false,required:['items','next_cursor'],properties:{items:{type:'array',maxItems:100,items:{$ref:`#/components/schemas/Portal${model}`}},next_cursor:{type:['string','null']}}};
 operations.push({id:`portal_${route}`,module:'portal',table:null,method:'get',path:`/api/v1/tenants/{tenantId}/portal/${route}`,permission:`portal.${route}`,response:`Portal${model}`,transaction:'Current child-specific purpose grant; independent payer binding for balances; published data only'});
}
// Typed child records are written only as part of an owner command, never generic child CRUD.
const childMap={
 students:['student_aliases','student_user_bindings'],guardians:['guardian_contacts','guardian_links'],payer_accounts:['payer_user_bindings'],leave_policies:['leave_balances'],service_restrictions:['restriction_notices'],policy_versions:['policy_bindings'],custom_field_definitions:['custom_field_values'],roles:['role_permissions'],guardian_links:['guardian_user_bindings','student_contact_authorities'],families:['family_students'],enrolments:['enrolment_amendments','capacity_reservations'],rollover_batches:['rollover_items'],employment_periods:['staff_user_bindings'],leave_requests:['leave_movements'],curriculum_versions:['curriculum_subjects'],teaching_groups:['subject_enrolments'],timetable_versions:['timetable_slots','calendar_exceptions'],attendance_sessions:['attendance_roster_items','attendance_entries','attendance_amendments'],
 assessment_definitions:['assessment_components'],assessment_attempts:['marks','moderation_records'],support_plans:['support_reviews'],parent_summaries:['summary_observations'],observations:['observation_evidence'],fee_schedule_versions:['fee_schedule_lines'],charges:['payer_obligations','fee_adjustments'],instalment_agreements:['instalment_lines'],payment_intents:['intent_charges'],payment_transactions:['payment_allocations','receipts'],settlements:['settlement_lines'],
 applications:['application_documents','application_evaluations'],offers:['offer_acceptances'],notices:['audience_snapshots','message_jobs','message_deliveries','acknowledgements'],parent_cases:['case_assignments','case_responses','case_commitments','case_resolutions'],meetings:['meeting_participants'],learning_resources:['learning_resource_versions'],learning_assignments:['assignment_recipients'],submissions:['feedback'],media_assets:['media_derivatives','media_subjects','media_consent_coverage','media_visibility_grants'],media_albums:['media_album_assets'],website_pages:['website_page_versions','website_media_references'],
 purchase_requisitions:['requisition_lines'],purchase_orders:['purchase_order_lines'],goods_receipts:['goods_receipt_lines'],supplier_invoices:['supplier_invoice_matches'],material_lists:['material_list_items'],store_orders:['store_order_lines'],inventory_counts:['inventory_count_lines'],stock_lots:['stock_movements'],library_loans:['library_renewals'],route_versions:['route_stops'],trips:['trip_manifest_items','trip_events','vehicle_locations'],boarding_rollcalls:['boarding_rollcall_entries'],boarding_leave_requests:['boarding_handover_events'],meal_menus:['meal_menu_items'],meal_orders:['meal_fulfilments'],health_instructions:['health_acknowledgements'],health_incidents:['care_actions'],payroll_runs:['payroll_inputs','salary_lines','payroll_adjustments'],journals:['journal_lines'],integration_connections:['external_mappings','sync_cursors'],sync_runs:['sync_quarantines'],transfer_manifests:['transfer_import_items'],closure_requests:['closure_tasks'],plan_versions:['plan_capabilities','price_components'],subscription_contracts:['subscription_items','commercial_lifecycle_transitions'],platform_invoices:['platform_invoice_lines','platform_billing_adjustments'],platform_payments:['platform_collection_attempts']
};
for(const t of schema.tables) {
 if(!components[`${t.name}Read`])components[`${t.name}Read`]={type:'object',additionalProperties:false,properties:Object.fromEntries(t.columns.filter(c=>c.classification!=='system_only').map(c=>[c.name,prop(c)])),required:['id','version'].filter(n=>t.columns.some(c=>c.name===n&&c.classification!=='system_only'))};
 const columns=t.columns.filter(c=>!commonServer.has(c.name)&&c.classification!=='system_only'&&!/provider_|source_snapshot|approved_snapshot/.test(c.name));
 components[`${t.name}ChildInput`]={type:'object',additionalProperties:false,properties:Object.fromEntries(columns.map(c=>[c.name,prop(c)])),required:columns.filter(c=>!c.nullable&&c.default===undefined).map(c=>c.name)};
}
for(const [parent,children]of Object.entries(childMap)){
 const m=modules.find(m=>m.resources.includes(parent));const screen=screens.find(s=>s.id===`${m.id}.${parent}`);
 screen.child_tables=children;
 for(const child of children){
  const id=`${parent}_${child}_list`;
  const url=`/api/v1/tenants/{tenantId}/${parent.replaceAll('_','-')}/{id}/children/${child.replaceAll('_','-')}`;
  const childPage={type:'object',additionalProperties:false,required:['items','next_cursor'],properties:{items:{type:'array',maxItems:100,items:{$ref:`#/components/schemas/${child}Read`}},next_cursor:{type:['string','null']}}};
  const childResponses={'200':{description:'Authorized child records; INV-SCOPE and field clearance',content:{'application/json':{schema:childPage}}},'404':{description:'Safe denial',content:{'application/json':{schema:{$ref:'#/components/schemas/Error'}}}}};
  paths[url]={get:{operationId:id,tags:[m.id],security:[{bearerAuth:[]}],parameters:[{name:'tenantId',in:'path',required:true,schema:{type:'string',format:'uuid'}},{name:'id',in:'path',required:true,schema:{type:'string',format:'uuid'}},{name:'limit',in:'query',schema:{type:'integer',minimum:1,maximum:100,default:50}},{name:'cursor',in:'query',schema:{type:'string',maxLength:1000}}],responses:childResponses,'x-permission':`${parent}.view`}};
  operations.push({id,module:m.id,table:child,parent,method:'get',path:url,permission:`${parent}.view`,response:`${child}Read`,transaction:'INV-SCOPE, INV-ACCESS'});screen.operations.push(id);
 }
 // Child data can enter only commands named below, not arbitrary state transitions.
 const childWrites={mark:['attendance_entries'],correct:['attendance_amendments','enrolment_amendments'], 'enter-marks':['marks'],moderate:['moderation_records'],respond:['case_responses'],assign:['case_assignments'],resolve:['case_resolutions'],care:['care_actions'],board:['trip_events'],alight:['trip_events'],handover:['trip_events'],record:['boarding_rollcall_entries'],review:['support_reviews'],publish:['learning_resource_versions'],reserve:['stock_reservations'],fulfil:['store_order_lines'],post:['journal_lines'],submit:['requisition_lines','inventory_count_lines'],accept:['goods_receipt_lines']};
 for(const o of operations.filter(o=>o.table===parent&&o.workflow)){
  const selected=(childWrites[o.workflow.split('.').pop()]||[]).filter(c=>children.includes(c));
  if(selected.length)components[o.request].properties.children={type:'object',additionalProperties:false,properties:Object.fromEntries(selected.map(c=>[c,{type:'array',maxItems:500,items:{$ref:`#/components/schemas/${c}ChildInput`}}]))};
 }
}
const editableChildren={guardians:['guardian_contacts'],roles:['role_permissions'],families:['family_students'],curriculum_versions:['curriculum_subjects'],timetable_versions:['timetable_slots'],assessment_definitions:['assessment_components'],fee_schedule_versions:['fee_schedule_lines'],charges:['payer_obligations'],instalment_agreements:['instalment_lines'],applications:['application_documents'],parent_cases:['case_commitments'],meetings:['meeting_participants'],learning_resources:['learning_resource_versions'],media_assets:['media_subjects'],media_albums:['media_album_assets'],website_pages:['website_page_versions','website_media_references'],purchase_requisitions:['requisition_lines'],purchase_orders:['purchase_order_lines'],goods_receipts:['goods_receipt_lines'],material_lists:['material_list_items'],store_orders:['store_order_lines'],inventory_counts:['inventory_count_lines'],route_versions:['route_stops'],meal_menus:['meal_menu_items'],payroll_runs:['payroll_inputs'],journals:['journal_lines'],plan_versions:['plan_capabilities','price_components']};
for(const[parent,children]of Object.entries(editableChildren)){
 const properties={};
 for(const child of children){
  const input=clone(components[`${child}ChildInput`]);
  const parentRefs=by[child].foreign_keys.filter(f=>f.referenced_table===parent).flatMap(f=>f.columns).filter(n=>n!=='tenant_id');
  for(const n of parentRefs){delete input.properties[n];input.required=input.required.filter(x=>x!==n)}
  const name=`${parent}_${child}AuthorInput`;components[name]=input;
  properties[child]={type:'array',minItems:1,maxItems:500,items:{$ref:`#/components/schemas/${name}`}};
 }
 for(const suffix of ['Create','Update'])if(components[`${parent}${suffix}`])components[`${parent}${suffix}`].properties.children={type:'object',additionalProperties:false,minProperties:1,properties};
 const screen=screens.find(s=>s.id.endsWith('.'+parent));if(screen)screen.child_editors=children;
}
const uuid={type:'string',format:'uuid'}, money={type:'string',pattern:'^[0-9]+(?:\\.[0-9]{1,4})?$'};
const inputs={
 'guardians.verify-contact':{guardian_contact_id:uuid,verification_evidence_id:uuid},
 'students.bind-user':{user_id:uuid,verified_identity_evidence_id:uuid},
 'staff_profiles.bind-user':{user_id:uuid,verified_identity_evidence_id:uuid},
 'payer_accounts.bind-user':{user_id:uuid,liability_authority_evidence_id:uuid},
 'offline_devices.enrol':{membership_id:uuid,device_public_key:{type:'string',contentEncoding:'base64',maxLength:256},expires_at:{type:'string',format:'date-time'},school_id:uuid},
 'attendance_sessions.mark':{entries:{type:'array',minItems:1,maxItems:500,items:{type:'object',additionalProperties:false,required:['roster_item_id','code','version'],properties:{roster_item_id:uuid,code:{enum:['present','absent','late','authorised_leave','unknown']},version:{type:'integer',minimum:1},minutes_late:{type:'integer',minimum:0},note:{type:'string',maxLength:1000}}}}},
 'assessment_attempts.enter-marks':{marks:{type:'array',minItems:1,maxItems:100,items:{type:'object',additionalProperties:false,required:['component_id','category'],properties:{component_id:uuid,category:{enum:['scored','absent','exempt','missing']},mark:{type:['string','null'],pattern:'^[0-9]+(?:\\.[0-9]{1,8})?$'}}}}},
 'payment_transactions.allocate':{allocations:{type:'array',minItems:1,maxItems:100,items:{type:'object',additionalProperties:false,required:['charge_id','amount'],properties:{charge_id:uuid,amount:money}}}},
 'payment_transactions.reallocate':{allocation_ids:{type:'array',minItems:1,maxItems:100,items:uuid},allocations:{type:'array',minItems:1,maxItems:100,items:{type:'object',additionalProperties:false,required:['charge_id','amount'],properties:{charge_id:uuid,amount:money}}}},
 'enrolments.transfer':{destination_section_id:uuid,effective_on:{type:'string',format:'date'},destination_section_version:{type:'integer',minimum:1}},
 'result_publications.publish':{attempt_ids:{type:'array',minItems:1,maxItems:100,items:uuid},template_version_id:uuid},
 'result_publications.correct':{replacement_attempt_ids:{type:'array',minItems:1,maxItems:100,items:uuid},template_version_id:uuid},
 'document_issuance_requests.issue':{source_id:uuid,source_version:{type:'integer',minimum:1},template_version_id:uuid},
 'guardian_access_grants.grant':{guardian_link_id:uuid,membership_id:uuid,purposes:{type:'array',minItems:1,maxItems:5,items:{enum:['academic','attendance','communication','documents','care_summary']}}},
 'trips.handover':{student_id:uuid,pickup_authority_id:uuid,stop_id:uuid,occurred_at:{type:'string',format:'date-time'}},
 'trips.board':{student_id:uuid,stop_id:uuid,occurred_at:{type:'string',format:'date-time'}},
 'trips.alight':{student_id:uuid,stop_id:uuid,occurred_at:{type:'string',format:'date-time'}},
 'report_jobs.run':{metric_id:uuid,school_ids:{type:'array',minItems:1,maxItems:50,items:uuid},from:{type:'string',format:'date'},to:{type:'string',format:'date'},format:{enum:['csv','pdf']}},
 'sync_runs.dry-run':{connection_id:uuid,object_id:uuid,kind:{enum:['students','enrolments','opening_balances','staff']},source_reference:{type:'string',maxLength:100}},
 'offline_sync_batches.submit':{device_id:uuid,source_key:{type:'string',maxLength:100},attendance_session_id:uuid,base_version:{type:'integer',minimum:1},object_id:uuid},
 'emergency_access_grants.grant':{student_id:uuid,incident_id:uuid,purpose:{enum:['immediate_care']},minutes:{type:'integer',minimum:1,maximum:30}},
 'charges.adjust':{signed_amount:{type:'string',pattern:'^-?[0-9]+(?:\\.[0-9]{1,4})?$'},workflow_id:uuid},
 'notices.schedule':{scheduled_at:{type:'string',format:'date-time'},audience_version:{type:'integer',minimum:1}},
 'students.merge-apply':{duplicate_case_id:uuid,survivor_student_id:uuid,source_student_version:{type:'integer',minimum:1},survivor_student_version:{type:'integer',minimum:1}},
};
for(const o of operations.filter(o=>o.workflow))if(inputs[o.workflow]){
 components[o.request]={type:'object',additionalProperties:false,required:['reason',...Object.keys(inputs[o.workflow])],properties:{reason:{type:'string',minLength:1,maxLength:1000},...inputs[o.workflow]}};
}
const payloadRegistry=[];
for(const t of schema.tables)for(const c of t.columns.filter(c=>c.type==='jsonb')) {
 const slot=`${t.name}.${c.name}`;if(!payloadKeys[slot])throw Error(`Missing payload grammar: ${slot}`);
 const keys=payloadKeys[slot].split(',').map(x=>{const[key,type]=x.split(':');return{key,type}});
 const name=`Payload_${t.name}_${c.name}`;
 const envelope=clone(components.StructuredPayload);
 envelope.properties.entries.items.oneOf=keys.map(({key,type})=>({type:'object',additionalProperties:false,required:['key','value_type',type],properties:{key:{const:key},value_type:{const:type},[type]:type==='uuid'?uuid:type==='boolean'?{type:'boolean'}:type==='date'?{type:'string',format:'date'}:type==='decimal'?{type:'string',pattern:'^-?[0-9]+(?:\\.[0-9]{1,8})?$'}:{type:'string',maxLength:4000}}}));
 // Only each oneOf branch owns additionalProperties:false. Keeping it on the
 // wrapper after removing its properties would reject every registered entry.
 delete envelope.properties.entries.items.properties;delete envelope.properties.entries.items.required;delete envelope.properties.entries.items.additionalProperties;
 envelope.description=`Bounded schema for ${slot}. Owner validates registered enum/reference values; repeated keys are ordered rows for multi-value fields, never last-write-wins authority. Unknown keys fail.`;
 components[name]=envelope;
 for(const suffix of ['Read','Create','Update','ChildInput'])if(components[`${t.name}${suffix}`]?.properties?.[c.name])components[`${t.name}${suffix}`].properties[c.name]=c.nullable?{anyOf:[{$ref:`#/components/schemas/${name}`},{type:'null'}]}:{$ref:`#/components/schemas/${name}`};
 for(const [componentName,model]of Object.entries(components))if(componentName.endsWith(`_${t.name}AuthorInput`)&&model.properties?.[c.name])model.properties[c.name]=c.nullable?{anyOf:[{$ref:`#/components/schemas/${name}`},{type:'null'}]}:{$ref:`#/components/schemas/${name}`};
 c.payload_schema=name;payloadRegistry.push({slot,schema:name,keys,limits:{bytes:65536,entries:500,text:4000},validation:'References use INV-SCOPE; numeric rules and grammar cannot widen grants; only approved registered rule catalogue entries execute.'});
}
installReceiptContracts(components,payloadRegistry);
installGuardianContracts(components,payloadRegistry);
const workflowContracts=[];
const readOnlyAction=new Set('preview download lookup quote merge-preview test upload scan review verify notify'.split(' '));
for(const o of operations.filter(o=>o.workflow)) {
 const action=o.workflow.split('.').pop();const t=by[o.table];const states=t.columns.find(c=>['status','state'].includes(c.name))?.allowed_values||[];
 const rule=edges[o.table]?.[action];
 if(!rule&&!readOnlyAction.has(action)&&states.length)throw Error(`Missing lifecycle ${o.workflow}`);
 const conditional={
  'enrolments.apply':[{when:'effective_from is later than school-local today',to:'scheduled'},{when:'effective_from is on/before school-local today and permitted interval includes today',to:'active'}],
  'enrolments.end':[{when:'first excluded date is later than school-local today; set effective_to to preceding day',to:'active'},{when:'first excluded date is on/before school-local today',to:'ended'}],
  'enrolments.transfer':[{when:'destination first active date is later than school-local today; old effective_to = preceding day; destination scheduled',to:'active'},{when:'destination first active date is on/before today; destination active',to:'ended'}],
  'employment_periods.end':[{when:'revocation effective instant is future; record end date and membership effective_to but keep current authority until that instant',to:'active'},{when:'revocation instant is now/past; authoritative membership/assignment versions revoke synchronously',to:'ended'}]
 };
 workflowContracts.push({id:o.workflow,operation:o.id,from:rule?rule[0].split(','):states.length?states:['*'],to:rule?.[1]||'=',conditional_targets:conditional[o.workflow]||[],bootstrap:o.creates_resource||false,preconditions:['Current permission, relation, scope, approved applicable policy and entitlement','If-Match on existing target; immutable approval content_version unchanged','Independent actor for prohibited self-approval and financial limits','Owner invariant '+o.transaction],effect:rule?.[1]==='='||!rule?'Owner child/evidence operation; parent status stays unchanged':'Persist target state plus owner child effects, audit and outbox in one transaction; conditional targets override default edge for future effective dates',failure:'No partial owner effect; bounded batch child failures are recorded per item; provider unknown outcomes are reconciled',required_schema:o.request,recovery:o.async?'INV-JOBS and provider/outbox contracts':'INV-RETRY'});
}
fs.writeFileSync(path.join(root,'workflow-contracts.json'),JSON.stringify({contracts:workflowContracts},null,2)+'\n');
fs.writeFileSync(path.join(root,'payload-registry.json'),JSON.stringify({slots:payloadRegistry},null,2)+'\n');
fs.writeFileSync(path.join(root,'implementation-schema.json'),JSON.stringify(schema,null,2)+'\n');
// Identity, public, applicant/payer token and infrastructure surfaces are distinct contracts.
function supplemental(id,method,url,request,response,permission,security=[{bearerAuth:[]}],description='INV-ACCESS and document 19 owner scope checks'){
 const parameters=[...url.matchAll(/\{([^}]+)\}/g)].map(x=>({name:x[1],in:'path',required:true,schema:x[1].toLowerCase().includes('token')?{type:'string',minLength:32,maxLength:200}:{type:'string',format:'uuid'}}));
 if(method!=='get'&&security.length)parameters.push({name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',minLength:16,maxLength:100}});
 const responseSchema={$ref:`#/components/schemas/${response}`};
 paths[url]??={};paths[url][method]={operationId:id,tags:['infrastructure'],security,parameters,responses:{'200':{description,content:{'application/json':{schema:responseSchema}}},'404':{description:'Safe denial',content:{'application/json':{schema:{$ref:'#/components/schemas/Error'}}}}},'x-permission':permission,...(request?{requestBody:{required:true,content:{'application/json':{schema:{$ref:`#/components/schemas/${request}`}}}}}:{})};
 operations.push({id,module:'shared',table:null,method,path:url,permission,request,response,transaction:description});
 if(!permissions.some(p=>p.key===permission))permissions.push({key:permission,module:'shared',action:id,roles:['explicit_current_owner_or_token_context'],scope:description});
}
components.Me={type:'object',additionalProperties:false,required:['user_id','locale','membership_ids'],properties:{user_id:uuid,locale:{type:'string'},membership_ids:{type:'array',maxItems:100,items:uuid}}};
components.Memberships={type:'array',maxItems:100,items:{type:'object',additionalProperties:false,required:['tenant_id','membership_id','status'],properties:{tenant_id:uuid,membership_id:uuid,status:{type:'string'}}}};
components.JobStatus={type:'object',additionalProperties:false,required:['id','status'],properties:{id:uuid,status:{enum:['queued','running','completed','failed','cancelled','waiting_external']},result_id:uuid,error_code:{type:'string',maxLength:100}}};
// Private admissions consent evidence shares the restricted object transport
// only through its dedicated source-authority adapter; it is not a root F12
// CRUD resource or an applicant-facing upload flow.
components.UploadRequest={type:'object',additionalProperties:false,required:['owner_type','owner_id','content_type','byte_size','checksum'],properties:{owner_type:{enum:[...modules.flatMap(m=>m.resources),'admissions_consent_evidence']},owner_id:uuid,content_type:{enum:['image/jpeg','image/png','application/pdf','text/csv']},byte_size:{type:'integer',minimum:1,maximum:52428800},checksum:{type:'string',pattern:'^[a-f0-9]{64}$'}}};
components.UploadResult={type:'object',additionalProperties:false,required:['object_id','upload_url','expires_at'],properties:{object_id:uuid,upload_url:{type:'string',format:'uri'},expires_at:{type:'string',format:'date-time'}}};
components.DownloadResult={type:'object',additionalProperties:false,required:['authorized_url','expires_at'],properties:{authorized_url:{type:'string',format:'uri'},expires_at:{type:'string',format:'date-time'}}};
components.PublicEnquiry={type:'object',additionalProperties:false,required:['school_id','name','contact','consent'],properties:{school_id:uuid,name:{type:'string',minLength:1,maxLength:200},contact:{type:'string',minLength:1,maxLength:320},message:{type:'string',maxLength:2000},consent:{type:'boolean',const:true}}};
components.PublicReceipt={type:'object',additionalProperties:false,required:['reference','status'],properties:{reference:{type:'string'},status:{enum:['received','pending','confirmed','unknown']}}};
components.Verification={type:'object',additionalProperties:false,required:['valid','type','revision'],properties:{valid:{type:'boolean'},type:{enum:['receipt','report','certificate','unknown']},revision:{type:['integer','null']}}};
components.PublicPage={type:'object',additionalProperties:false,required:['title','content','published_version'],properties:{title:{type:'string'},content:{$ref:'#/components/schemas/Payload_website_page_versions_approved_public_content'},published_version:{type:'integer'}}};
components.ApplicantView={type:'object',additionalProperties:false,required:['application_id','status'],properties:{application_id:uuid,status:{type:'string'},missing_evidence:{type:'array',maxItems:50,items:{type:'string'}},offer_id:uuid,deadline:{type:'string',format:'date'}}};
components.PayerView={type:'object',additionalProperties:false,required:['obligation_ids','currency','amount'],properties:{obligation_ids:{type:'array',maxItems:100,items:uuid},currency:{type:'string',pattern:'^[A-Z]{3}$'},amount:money}};
components.Acknowledge={type:'object',additionalProperties:false,required:['notice_id'],properties:{notice_id:uuid}};
supplemental('me','get','/api/v1/me',null,'Me','identity.self');
supplemental('memberships','get','/api/v1/me/memberships',null,'Memberships','identity.memberships');
supplemental('job_status','get','/api/v1/tenants/{tenantId}/jobs/{id}',null,'JobStatus','job.view');
supplemental('job_retry','post','/api/v1/tenants/{tenantId}/jobs/{id}/retry','Command','JobStatus','job.retry');
supplemental('object_upload','post','/api/v1/tenants/{tenantId}/objects/upload','UploadRequest','UploadResult','object.upload');
supplemental('object_complete','post','/api/v1/tenants/{tenantId}/objects/{id}/complete','Command','JobStatus','object.complete');
supplemental('object_download','get','/api/v1/tenants/{tenantId}/objects/{id}/download',null,'DownloadResult','object.download');
components.ObjectBytes={type:'string',format:'binary'};
components.ObjectCompletion={type:'object',additionalProperties:false,required:['id','version','status'],properties:{id:uuid,version:{type:'integer',minimum:1,maximum:2147483647},status:{enum:['clean','quarantined','rejected']}}};
supplemental('object_content_put','put','/api/v1/tenants/{tenantId}/objects/{id}/content','ObjectBytes','ObjectCompletion','object.upload');
supplemental('object_content_get','get','/api/v1/tenants/{tenantId}/objects/{id}/content',null,'ObjectBytes','object.download');
components.GuardianEvidenceCandidates={type:'object',additionalProperties:false,required:['items'],properties:{items:{type:'array',maxItems:20,items:{type:'object',additionalProperties:false,required:['id','version','content_type','byte_size','checked_at'],properties:{id:{type:'string',format:'uuid'},version:{type:'integer',minimum:1,maximum:2147483647},content_type:{enum:['application/pdf','image/png','image/jpeg']},byte_size:{type:'integer',minimum:1,maximum:52428800},checked_at:{type:'string',format:'date-time'}}}}}};
supplemental('guardian_links_evidence_list','get','/api/v1/tenants/{tenantId}/guardian-links/{id}/evidence',null,'GuardianEvidenceCandidates','guardian_links.verify');
supplemental('guardian_contacts_evidence_list','get','/api/v1/tenants/{tenantId}/guardians/{id}/contacts/{contactId}/evidence',null,'GuardianEvidenceCandidates','guardians.verify-contact');
components.AccountInvitationInput={type:'object',additionalProperties:false,required:['reason','guardian_contact_id'],properties:{reason:{type:'string',minLength:1,maxLength:1000},guardian_contact_id:uuid}};
components.AccountInvitationReceipt={type:'object',additionalProperties:false,required:['id','version'],properties:{id:uuid,version:{type:'integer',minimum:1,maximum:2147483647}}};
components.AccountInvitationCreated={type:'object',additionalProperties:false,required:['id','version','code','expires_at'],properties:{...components.AccountInvitationReceipt.properties,code:{type:'string',pattern:'^[A-Za-z0-9_-]{43}$'},expires_at:{type:'string',format:'date-time'}}};
components.AccountInvitationList={type:'object',additionalProperties:false,required:['items'],properties:{items:{type:'array',maxItems:100,items:{type:'object',additionalProperties:false,required:['id','version','status','expires_at'],properties:{...components.AccountInvitationReceipt.properties,status:{enum:['pending','claimed','revoked']},expires_at:{type:'string',format:'date-time'}}}}}};
components.AccountInvitationRevoke={type:'object',additionalProperties:false,required:['reason'],properties:{reason:{type:'string',minLength:1,maxLength:1000}}};
components.AccountClaimInput={type:'object',additionalProperties:false,required:['code','confirm'],properties:{code:{type:'string',pattern:'^[A-Za-z0-9_-]{43}$'},confirm:{type:'boolean',const:true}}};
supplemental('guardian_account_invitation_create','post','/api/v1/tenants/{tenantId}/guardians/{id}/account-invitations','AccountInvitationInput','AccountInvitationCreated','guardians.account-invite');
supplemental('guardian_account_invitation_list','get','/api/v1/tenants/{tenantId}/guardians/{id}/account-invitations',null,'AccountInvitationList','guardians.account-invite');
supplemental('guardian_account_invitation_revoke','post','/api/v1/tenants/{tenantId}/guardians/{id}/account-invitations/{invitationId}/revoke','AccountInvitationRevoke','AccountInvitationReceipt','guardians.account-invite');
supplemental('guardian_account_invitation_claim','post','/api/v1/tenants/{tenantId}/me/guardian-account-claims','AccountClaimInput','AccountInvitationReceipt','guardian_account_invitations.claim');
components.AccountBindingCases={type:'object',additionalProperties:false,required:['items'],properties:{items:{type:'array',maxItems:100,items:{type:'object',additionalProperties:false,required:['id','version','status','account_label'],properties:{...components.AccountInvitationReceipt.properties,status:{enum:['pending_review','renewal_review','bound','revoked']},binding_version:{type:'integer',minimum:1},account_label:{type:'string',maxLength:200,'x-classification':'personal','x-permission':'guardians.view.account'}}}}}};
components.AccountBindingInput={type:'object',additionalProperties:false,required:['reason','evidence_object_id','confirm_identity'],properties:{reason:{type:'string',minLength:1,maxLength:1000},evidence_object_id:uuid,confirm_identity:{type:'boolean',const:true}}};
supplemental('guardian_account_cases','get','/api/v1/tenants/{tenantId}/guardians/{id}/account-claims',null,'AccountBindingCases','guardians.bind-account');
supplemental('guardian_account_evidence','get','/api/v1/tenants/{tenantId}/guardians/{id}/account-claims/{invitationId}/evidence',null,'GuardianEvidenceCandidates','guardians.bind-account');
supplemental('guardian_account_bind','post','/api/v1/tenants/{tenantId}/guardians/{id}/account-claims/{invitationId}/bind-account','AccountBindingInput','AccountInvitationReceipt','guardians.bind-account');
components.AccountBindings={type:'object',additionalProperties:false,required:['items'],properties:{items:{type:'array',maxItems:100,items:{type:'object',additionalProperties:false,required:['id','version','status','account_label'],properties:{...components.AccountInvitationReceipt.properties,status:{enum:['active','revoked']},account_label:{type:'string',maxLength:200,'x-classification':'personal','x-permission':'guardians.view.account'}}}}}};
supplemental('guardian_account_bindings','get','/api/v1/tenants/{tenantId}/guardians/{id}/account-bindings',null,'AccountBindings','guardians.revoke-account');
supplemental('guardian_account_revoke','post','/api/v1/tenants/{tenantId}/guardians/{id}/account-bindings/{bindingId}/revoke','AccountInvitationRevoke','AccountInvitationReceipt','guardians.revoke-account');
supplemental('portal_acknowledge','post','/api/v1/tenants/{tenantId}/portal/acknowledgements','Acknowledge','PublicReceipt','portal.acknowledge');
supplemental('public_enquiry','post','/api/v1/public/enquiries','PublicEnquiry','PublicReceipt','public.enquiry',[],'School public capability and abuse/rate/contact verification checks; enquiry only');
supplemental('public_page','get','/api/v1/public/schools/{schoolId}/pages/{id}',null,'PublicPage','public.page',[],'Approved public projection only; no staff-table response');
supplemental('document_verify','get','/api/v1/public/documents/{token}',null,'Verification','public.verify',[],'Unpredictable revocable expiring token; minimal validity, no child identity');
supplemental('applicant_view','get','/api/v1/applicants/{token}',null,'ApplicantView','applicant.token',[],'Verified token scoped to one application; no evaluation/private staff notes');
supplemental('applicant_accept','post','/api/v1/applicants/{token}/accept','Command','ApplicantView','applicant.accept',[],'Single-use expiring token with stable offer acceptance key; conditions and capacity checks');
supplemental('payer_view','get','/api/v1/payers/{token}',null,'PayerView','payer.token',[],'Obligation-specific token; no unrelated student/family data');
supplemental('payer_intent','post','/api/v1/payers/{token}/payment-intents','Command','PublicReceipt','payer.intent',[],'Amounts derived from approved obligation token; stable intent key and current eligible balance');
const portalCollections={
 notices:{id:uuid,title:{type:'string'},published_body:{type:'string'},published_at:{type:'string',format:'date-time'},acknowledgement_required:{type:'boolean'}},
 documents:{id:uuid,type:{enum:['report','receipt','certificate']},revision:{type:'integer'},issued_at:{type:'string',format:'date-time'},status:{enum:['issued','superseded','voided']}},
 receipts:{id:uuid,reference:{type:'string'},amount:money,currency:{type:'string'},issued_at:{type:'string',format:'date-time'}},
 cases:{id:uuid,subject:{type:'string'},status:{type:'string'},published_response:{type:'string'},updated_at:{type:'string',format:'date-time'}},
 learning:{id:uuid,title:{type:'string'},published_instructions:{type:'string'},due_at:{type:'string',format:'date-time'},submission_status:{enum:['none','draft','submitted','returned','accepted']}},
 services:{id:uuid,type:{enum:['transport','boarding','meal']},status:{type:'string'},effective_from:{type:'string',format:'date'},effective_to:{type:['string','null'],format:'date'}},
 care:{id:uuid,approved_operational_summary:{type:'string'},effective_at:{type:'string',format:'date-time'},review_due:{type:'string',format:'date'}},
};
for(const[name,properties]of Object.entries(portalCollections)){
 const schemaName='Portal_'+name;
 components[schemaName]={type:'object',additionalProperties:false,required:['items','next_cursor'],properties:{items:{type:'array',maxItems:100,items:{type:'object',additionalProperties:false,properties,required:['id']}},next_cursor:{type:['string','null']}}};
 supplemental(`portal_${name}`,'get',`/api/v1/tenants/{tenantId}/portal/students/{studentId}/${name}`,null,schemaName,`portal.${name}`,[{bearerAuth:[]}],`Current child-specific purpose grant, published scope and independent payer authority for receipts; ${name==='care'?'approved care summary only, no clinical notes':'no staff-only response fields'}`);
}
components.PortalCaseInput={type:'object',additionalProperties:false,required:['subject','category','description'],properties:{subject:{type:'string',minLength:1,maxLength:200},category:{enum:['academic','fees','service','safeguarding','other']},description:{type:'string',minLength:1,maxLength:4000},object_id:uuid}};
components.PortalSubmissionInput={type:'object',additionalProperties:false,required:['assignment_id','clean_object_id'],properties:{assignment_id:uuid,clean_object_id:uuid,comment:{type:'string',maxLength:1000}}};
supplemental('portal_case_create','post','/api/v1/tenants/{tenantId}/portal/students/{studentId}/cases','PortalCaseInput','PublicReceipt','portal.case.create');
supplemental('portal_submission','post','/api/v1/tenants/{tenantId}/portal/students/{studentId}/submissions','PortalSubmissionInput','PublicReceipt','portal.submission');
supplemental('portal_document_download','get','/api/v1/tenants/{tenantId}/portal/documents/{id}/download',null,'DownloadResult','portal.document.download');
for(const[route,model]of [['children','Student'],['attendance','Attendance'],['balances','Balance'],['results','Result']])permissions.push({key:`portal.${route}`,module:'portal',action:route,roles:route==='balances'?['verified_payer']:['verified_guardian','eligible_student'],scope:'Current child-specific purpose grant; balances require independent payer authority'});
components.ProviderAcknowledgement={type:'object',additionalProperties:false,required:['durably_received'],properties:{durably_received:{type:'boolean',const:true}}};
for(const adapter of ['payments','platform-billing','payroll','messaging','gps']){
 const url=`/api/v1/integrations/${adapter}/{provider}/webhooks`;
 const id=`${adapter.replaceAll('-','_')}_webhook`;
 paths[url]={post:{operationId:id,tags:['integrations'],security:[],parameters:[{name:'provider',in:'path',required:true,schema:{type:'string',minLength:1,maxLength:64}}],requestBody:{required:true,content:{'application/json':{schema:{type:'object',maxProperties:100,description:'External JSON shape is pinned by the selected provider contract; middleware bounds original body to 64 KiB and verifies its signature before parsing. No platform field schema is substituted for the provider wire format.'}},'application/octet-stream':{schema:{type:'string',contentEncoding:'base64',maxLength:87384}}}},responses:{'200':{description:'Only after signature verification and durable owner ingress/source deduplication',content:{'application/json':{schema:{$ref:'#/components/schemas/ProviderAcknowledgement'}}}},'401':{description:'Signature/merchant/connection verification failed'},'413':{description:'Body exceeds configured bounded provider contract'},'503':{description:'Durable ingress unavailable; provider retries'}},'x-permission':'provider.verified_ingress','x-raw-body-signature':'Required provider-specific algorithm/headers/time/replay/merchant checks; not anonymous despite security=[]'}};
 operations.push({id,module:'shared',table:null,method:'post',path:url,permission:'provider.verified_ingress',request:'pinned_external_wire_contract',response:'ProviderAcknowledgement',transaction:'Verify signature and owner mapping, durably deduplicate ingress; asynchronous owner normalization handles unknown/out-of-order outcome'});
}
permissions.push({key:'provider.verified_ingress',module:'shared',action:'ingress',roles:['configured_verified_provider'],scope:'Chosen adapter signature, replay and merchant/connection mapping'});
const eventCatalogue=workflowContracts.map(w=>{const o=operations.find(o=>o.id===w.operation);const m=modules.find(m=>m.id===o.module);return{type:`${m.id}.${o.table}.${o.id.slice(o.table.length+1)}.v1`,producer:by[o.table].owner,source_workflow:w.id,payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Per tenant/aggregate; allocate under owner row lock',atomic:'Owner changed state/children + audit + outbox + command result',consumers:m.id==='F03'?['attendance roster','fees eligibility suggestions','current access projections']:m.id==='F05'?['access handover','teaching/case/learning ownership']:m.id==='F08'?['receipt issuance','fees balance review','accounting source handoff']:m.id==='F09'?['documents','family projections','communication']:m.id==='F15'?['website removal','object/cache lifecycle']:m.id==='F24'?['capability gates','metering','runoff scheduler']:['authorized owner projections','declared optional integrations'],privacy:'Minimal owner IDs/state/version only; no child names, clinical notes, salary, bank values or audience contact lists',emission:'Only when persistent owner state/evidence changes; download/lookup/preview without changes produce access audit only'};});
for(const action of ['create','attach','verify','withdraw'])eventCatalogue.push({type:`F12.admissions_consent_evidence.${action}.v1`,producer:'admissions-consent',source_workflow:null,source_operation:null,source_kind:'private_india_admissions_consent_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact consent-evidence version under owner, source and audit locks',atomic:'Consent state, exact evidence link when applicable, audit, event and closed command receipt commit together',consumers:['authorized retention and admissions owners only'],privacy:'Consent ID/version/state and school only; no subject digest, notice revision, policy, representative, evidence, contact or reason',emission:'Committed transition only; exact replay emits none'});
eventCatalogue.push({"type":"F02.tenant_memberships.restore.v1","producer":"identity","source_workflow":null,"source_operation":"tenant_user_access_set","payload_schema":"Payload_outbox_events_minimal_payload","sequence":"Membership version","atomic":"Membership status, audit and event commit together","consumers":["authorized owner projections"],"privacy":"Membership ID, version, state and optional school only","emission":"Committed restoration only"});
fs.writeFileSync(path.join(root,'events.json'),JSON.stringify({version:1,envelope:{event_id:'uuid',tenant_id:'uuid',producer:'registered owner',event_type:'registered catalogue key',schema_version:1,aggregate_type:'registered owner resource',aggregate_id:'uuid',aggregate_sequence:'positive integer',occurred_at:'UTC timestamp',effective_at:'optional UTC timestamp',correlation_id:'uuid',causation_id:'optional uuid',source_reference:'bounded stable source',privacy_class:'internal minimal'},events:eventCatalogue},null,2)+'\n');
schema.extensions=[{table:'command_requests',reason:'Durable command identity/result; canonical columns and keys in tables[]'},{table:'import_batches',reason:'Reviewed bounded import batch identity/status; canonical columns and keys in tables[]'},{table:'import_rows',reason:'Row validation and source/result evidence; canonical columns and keys in tables[]'},{table:'job_runs',reason:'Lease/fencing columns in tables[]'},{table:'audit_records',reason:'Verifiable chain/key/sequence columns in tables[]'},{table:'applications',reason:'Scoped applicant token hash/expiry columns in tables[]'},{table:'payment_intents',reason:'Obligation-bound payer intent token hash/expiry columns in tables[]'}];
fs.writeFileSync(path.join(root,'implementation-schema.json'),JSON.stringify(schema,null,2)+'\n');
const api={openapi:'3.1.0',info:{title:'School platform implementation contract',version:'1.0-draft',description:'All target modules. Proposed technical defaults; market/provider policy gates remain explicit. See document 19 for serialization, field policy, action guards and child input schemas.'},servers:[{url:'https://school.example.invalid'}],tags:modules.map(m=>({name:m.id,description:m.name})),paths,components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer'}},schemas:components}};
fs.writeFileSync(path.join(root,'openapi.json'),JSON.stringify(api,null,2)+'\n');
fs.writeFileSync(path.join(root,'modules-ui.json'),JSON.stringify({version:'1.0-draft',scope:'all target modules',modules,screens,portal_screens:Object.keys(portalCollections).map(name=>({id:'portal.'+name,route:'/family/children/:studentId/'+name,operations:[`portal_${name}`,...(name==='cases'?['portal_case_create']:name==='learning'?['portal_submission']:name==='documents'?['portal_document_download']:[])],fields:Object.keys(portalCollections[name]),access:'Current child-purpose/payer/eligible student context only; no staff projection'})),global_states:{loading:'Skeleton with aria-busy; do not render previous school data',empty:'Explain absence and show only permitted create/import actions',permission_denied:'Safe denial with authorized request-access route',stale_conflict:'Show local draft; reload authoritative version and explicitly reapply edits',pending:'Show server job ID/status; only accepted server commit says saved',unknown:'Show reconciliation required; no replacement provider call',archived:'Authorized history with run-off actions only',runoff:'Display scope, expiry and owner; no new commitments'}},null,2)+'\n');
fs.writeFileSync(path.join(root,'operations.json'),JSON.stringify({version:'1.0-draft',operations,permissions},null,2)+'\n');
const fieldPolicy=schema.tables.map(t=>({table:t.name,module:t.feature,owner:t.owner,fields:t.columns.map(c=>({name:c.name,classification:c.classification,retention:c.retention_category,read_permission:c.classification==='system_only'?null:`${t.name}.view${['restricted','clinical','salary','financial'].includes(c.classification)?'.'+c.classification:''}`,write:'Explicit authoring schema and owner command only; no status/actor/money/history mass assignment',export:'Separate '+t.feature+'.export and same field clearance; reauthorize execution/download'}))}));
 for(const t of fieldPolicy)for(const c of t.fields)if(c.read_permission&&!permissions.some(p=>p.key===c.read_permission))permissions.push({key:c.read_permission,module:t.module,action:'field_read',roles:modules.find(m=>m.id===t.module).roles.filter(r=>t.owner==='progress-support'?r==='specialist'||(t.table==='parent_summaries'&&r==='academic_head'):['restricted','clinical','salary','financial'].includes(c.classification)?(sensitiveRoles.has(r)||(c.classification==='financial'&&r==='cashier')):true),scope:'Record permission and relation still required; field grants never authorize a record'});
fs.writeFileSync(path.join(root,'operations.json'),JSON.stringify({version:'1.0-draft',operations,permissions},null,2)+'\n');
fs.writeFileSync(path.join(root,'field-policy.json'),JSON.stringify({version:1,default:'deny',tables:fieldPolicy},null,2)+'\n');
const internalWriters={onboarding_reviews:'Independent administrator-verified ownership review; exact request hash, named reviewer/evidence/expiry; consumed by controlled platform_onboard, no general CRUD',auth_login_transactions:'OIDC owner: encrypted five-minute PKCE/nonce state, browser binding and atomic single-use; no generic API',organisations:'Verified platform_onboard creates first tenant/owner atomically; existing scoped owner may edit nonsecurity configuration',platform_audit_records:'Global identity/operator owner transaction; no private school payload or fake tenant attribution',currencies:'Reviewed seed/reference migration',users:'Verified identity adapter',external_identities:'Verified issuer+subject linking adapter',user_contacts:'Verified identity/contact adapter',sessions:'Managed identity/session adapter',permissions:'Versioned generated permission catalogue migration',scope_bindings:'Typed scope factory under authorized role/approval command',workflow_instances:'Owner submission/approval orchestrator',approval_steps:'Owner version-bound workflow orchestrator',approval_decisions:'Independent owner approval commands',audit_records:'INV-HISTORY owner audit writer',provider_events:'Verified provider ingress and reconciliation worker',projection_checkpoints:'Authorized projection consumer under INV-JOBS',objects:'object_upload/object_complete owner service',object_scan_results:'Verified scan worker',object_access_links:'object_download with current owner policy',outbox_events:'Owner transaction outbox writer',inbox_events:'Internal owner event consumer transaction',job_runs:'Authorized root asynchronous commands and INV-JOBS scheduler',dead_letters:'Owned retry exhaustion and job_retry command',platform_operator_bindings:'Separately controlled platform-security operator bootstrap/review; commercial roles cannot grant operators',capability_definitions:'Versioned owner/resource/action capability catalogue migration',entitlement_grants:'Approved contract item/runoff/restriction/restoration command',usage_events:'Deduplicated accepted provider/storage/service usage source',usage_daily_snapshots:'Pinned-timezone authorized daily meter worker',command_requests:'INV-RETRY atomic owner command result',import_batches:'sync_runs.dry-run/apply orchestration under INV-IMPORT',import_rows:'Validated import batch owner commands under INV-IMPORT'};
// Generated by GitHub Copilot - Oct-23-2026
Object.assign(internalWriters,{assessments:'Phase 1 assessment owner: create/edit draft, enter results, independent review and publish; no generic CRUD',assessment_results:'Assessment enter-results command while draft; published changes only through correction with retained history',assessment_result_corrections:'Append-only correction history written by the assessment correct command',fee_items:'Phase 1 fee owner create/edit/retire; identity fields fixed after creation',fee_assignments:'Phase 1 fee owner maps an item to a year/grade/section/student and generates charges',student_charges:'Generated only by fee assignment commands; cancel only while unpaid',fee_receipt_sequences:'Per-school receipt number allocator used inside the payment record transaction',fee_payments:'Phase 1 manual payment record and independent reversal',fee_payment_allocations:'Append-only allocations written with the payment record transaction'});internalWriters.object_uploads='Restricted object_upload owner creates exact guardian-link/member/command association; finalization sets one durable storage version; no generic CRUD/export';
internalWriters.guardian_contact_proofs='Independent contact verification owner retains exact contact version, clean contact-bound evidence, attributed verifier and command; immutable private source, no generic CRUD/export';
internalWriters.guardian_account_invitations='Current authorised guardian invitation owner and authenticated self-claim owner; hash-only bounded invitation, current issuer session/source/policy, one immutable claimed membership; no account binding or generic CRUD/export';
internalWriters.guardian_binding_proofs='Independent account identity binding owner retains exact claimed invitation/account/source versions, separate clean identity evidence, verifier and completed binding command; immutable private child, no generic CRUD/export';
internalWriters.guardian_binding_proof_generations='Independent active account renewal owner appends exact current source/policy/evidence generation; immutable private child, no generic CRUD/export';
internalWriters.employee_access_invitations='Reviewed current school administrator issues an immutable exact-linked-member invitation; only the named signed member can accept a staff association; separate role grant; no generic CRUD/export';
internalWriters.school_employee_role_sets='Current scoped MFA owner explicitly selects existing school-only non-administrative roles; selection is content/version pinned and does not grant staff access';
internalWriters.school_employee_role_options='Private child rows of the school employee role set; immutable role ID/version/digest and configuring membership; only the selection owner can replace the set';
internalWriters.school_local_account_issues='Current MFA school administrator with reviewed onboarding profile issues a temporary staff login and unprivileged membership; exact retry/audit/event, no role grant or generic CRUD/export';
internalWriters.school_local_password_resets='Current MFA first school administrator resets only a same-school issued local account; exact retry, versioned credential, session revocation and audit/event, no generic CRUD/export';
internalWriters.tenant_access_profiles='Platform profile-assignment owner with current scoped authority, version, exact retry and audit; profile eligibility does not grant a role or approve policy';
internalWriters.school_employee_direct_role_assignments='Current scoped MFA school role-management owner grants only explicitly configured non-admin school roles to complete school-issued accounts; provenance-gated revocation, exact retry and atomic audit/event; no generic CRUD/export';
internalWriters.admissions_consent_evidence='India admissions-consent owner seals exact notice/purpose/policy, opaque subject digest and independently reviewed representation proof before enquiry collection; private immutable source, no generic CRUD/export';
const tableMap=schema.tables.map(t=>{
 const rootOps=operations.filter(o=>o.table===t.name&&o.method!=='get').map(o=>o.id);
 const parents=Object.entries(childMap).filter(([,children])=>children.includes(t.name)).map(([p])=>p);
 const parentOps=operations.filter(o=>parents.includes(o.table)&&o.method!=='get').map(o=>o.id);
 const writer=internalWriters[t.name]||(t.name==='platform_local_account_issues'?'Strong platform operator local-account issue; exact retry/audit, no membership, role or policy grant':t.name.startsWith('local_')?'Trusted local identity owner; private verifier, throttle, one-use password replacement or explicit initial-account setup; no generic CRUD, role assignment or export':null);
 if(!rootOps.length&&!parentOps.length&&!writer)throw Error(`Unowned persistence contract ${t.name}`);
 return{table:t.name,module:t.feature,owner:t.owner,ui_resources:modules.find(m=>m.id===t.feature).resources.filter(n=>n===t.name),classification:modules.find(m=>m.id===t.feature).resources.includes(t.name)?'root_resource':'owner_written_child_or_internal',parent_references:t.foreign_keys.filter(f=>f.referenced_table!=='organisations').map(f=>f.referenced_table),write_operations:rootOps,owner_parent_operations:parentOps,internal_writer:writer,contract:'INV-SCOPE, INV-HISTORY and module invariants',exposure:'No independent generic CRUD for child/internal records; explicitly permitted parent inputs or owner-generated child effects only.'};
});
fs.writeFileSync(path.join(root,'table-traceability.json'),JSON.stringify({tables:tableMap,extensions:schema.extensions},null,2)+'\n');
console.log(`Generated ${modules.length} modules, ${screens.length} screens, ${operations.length} operations, ${schema.tables.length} table contracts.`);
require('./Finalize-Delivery-Plan.cjs');
