import {adjustmentReceipts} from './ui.js';
import {mountSchoolHistory,canLeaveHistory} from './school-history.js';
import {readSession} from './api/session-client.js';
import {mountBatchHistory} from './enrolment-history.js';
import {mountEnrolmentReview} from './enrolment-review.js';
import {mountStudentImport} from './student-import.js';
import {notify} from './ui-feedback.js';
import {setupFields} from './setup-fields.js';
import {setupMeta} from './setup-meta.js';
import {setupRoute} from './setup-routing.js';
import {contactEditor} from './guardian-contacts.js';
import {mountAccountInvitations,mountAccountBinding,mountAccountRevocation} from './account-invitations.js';
import {mountEvidence,mountGuardianReview,mountLinkLifecycle} from './evidence.js';
import {mountGuardianPurposes} from './guardian-purposes.js';
import {mountEnrolmentLifecycle} from './enrolment-lifecycle.js';
import {mountAcademicRollover} from './academic-rollover.js';
import {mountParentLogin} from './parent-login.js';
import {mountAdminParentRelationship} from './admin-parent-relationship.js';
import {archivedReport,renderStudentReport,selectStudentReport,summarizeStudentReport} from './student-report.js';
import {listMemory,calendarToday,shiftCalendarDate,TABLE_PAGE_SIZES,recordFilterToolbar,listActions,actionButton,statusBadge,dom as element,pageHeader,emptyState,icon,tableShell,dataTable,searchableTable,rowActions,pagination,tabBar,schoolClassLabel,tidyClassLabel,offerRetry} from './ui.js';

/** Choose fields that help staff scan each setup list without exposing related records by ID. */
const tableColumns={
 schools:[{label:'School',value:r=>r.name},{label:'Code',value:r=>r.code},{label:'Status',value:r=>r.status}],
 campuses:[{label:'Campus',value:r=>r.name},{label:'Address',value:r=>r.address},{label:'Status',value:r=>r.status}],
 accounting_entities:[{label:'Entity',value:r=>r.name},{label:'Country',value:r=>r.country_code},{label:'Currency',value:r=>r.currency},{label:'Status',value:r=>r.status}],
 academic_years:[{label:'Academic year',value:r=>r.label},{label:'Starts',value:r=>r.starts_on},{label:'Ends',value:r=>r.ends_on},{label:'Status',value:(r,today)=>academicYearState(r,today)}],
 terms:[{label:'Term',value:r=>r.name},{label:'Starts',value:r=>r.starts_on},{label:'Ends',value:r=>r.ends_on},{label:'Status',value:r=>r.status}],
 students:[{label:'Student',value:r=>r.preferred_name||r.legal_name||'Student record'},{label:'Roll / student number',value:r=>r.local_reference},{label:'Class / section',value:r=>tidyClassLabel(r._class_label)||'Not enrolled'},{label:'Status',value:r=>r.status}],
 guardians:[{label:'Guardian',value:r=>r.preferred_name||r.legal_name||'Guardian record'},{label:'Language',value:r=>r.preferred_language},{label:'Status',value:r=>r.status}],
 guardian_links:[{label:'Student',value:r=>r._studentLabel},{label:'Guardian',value:r=>r._guardianLabel},{label:'Relationship',value:r=>r.relationship},{label:'Status',value:r=>r.status}],
 programmes:[{label:'Programme',value:r=>r.name},{label:'Status',value:r=>r.status}],
 grades:[{label:'Class / grade',value:r=>r.name},{label:'Sections',value:r=>r._sectionSummary||'No sections yet'},{label:'Class order',value:r=>r.progression_sequence},{label:'Status',value:r=>r.status}],
 sections:[{label:'Class / section',value:r=>r._classLabel||r.name},{label:'Academic year',value:r=>r._yearLabel},{label:'Capacity',value:r=>r.capacity},{label:'Status',value:r=>r.status}],
 subjects:[{label:'Subject',value:r=>r.name},{label:'Status',value:r=>r.status}],
 enrolments:[{label:'Student',value:r=>r._studentLabel},{label:'Class / section',value:r=>r._sectionLabel},{label:'Academic year',value:r=>r._yearLabel},{label:'Billing',value:r=>r.billable===undefined?null:r.billable?'Billable':'Not billable'},{label:'Status',value:r=>r.status}],
 campus_accounting_assignments:[{label:'Assignment',value:r=>r.charge_category||r.name},{label:'Effective from',value:r=>r.effective_from},{label:'Effective to',value:r=>r.effective_to}]
};
/** Group related form fields so long setup forms can be scanned before entry. */
const formFieldGroups={
 schools:{'name':'School details','code':'School details','board_code':'School details','primary_language':'Regional settings','calendar_timezone':'Regional settings'},
 campuses:{'school_id':'Campus details','name':'Campus details','code':'Campus details','address':'Location and timezone','timezone':'Location and timezone'},
 academic_years:{'school_id':'Academic year','label':'Academic year','starts_on':'Dates','ends_on':'Dates'},
 terms:{'academic_year_id':'Term details','name':'Term details','starts_on':'Dates','ends_on':'Dates'},
 students:{'school_id':'Student record','local_reference':'Student record','legal_name':'Student record','preferred_name':'Student record','birth_date':'Personal details','gender_code':'Personal details','preferred_language':'Personal details','contact_visibility':'Personal details'},
 guardians:{'legal_name':'Guardian details','preferred_language':'Guardian details','contact_visibility':'Privacy'},
 programmes:{'name':'Programme details','board_code':'Programme details','progression_sequence':'Class order'},
 grades:{'programme_id':'Grade details','name':'Grade details','progression_sequence':'Class order'},
 sections:{'school_id':'Class setup','academic_year_id':'Academic year and campus','programme_id':'Class setup','grade_id':'Class setup','name':'Section','campus_id':'Academic year and campus','capacity':'Maximum students','parallel_allowed':'Maximum students'},
 enrolments:{'student_id':'Student placement','programme_id':'Student placement','grade_id':'Student placement','section_id':'Student placement','academic_year_id':'Student placement','effective_from':'Placement dates','effective_to':'Placement dates'},
 guardian_links:{'school_id':'Relationship','student_id':'Relationship','guardian_id':'Relationship','relationship':'Relationship'}
};

/**
 * Build the native setup table so records scan by column and rows stay keyboard reachable.
 * Accessibility: the caption becomes the table's aria-label so screen readers announce which list they are in.
 * @param {string} table Setup table key (for example students or guardian_links).
 * @param {string} caption Accessible name for the table.
 * @returns {HTMLTableElement} The table element with its header row.
 */
function setupTable(table,caption){
 const columns=tableColumns[table]||[{label:'Name',value:r=>r.name},{label:'Status',value:r=>r.status}];
 return tableShell(caption,[...columns.map(column=>column.label),'Actions'],{className:'setup-table ui-table--records'});
}
/** Activation can precede the first day or persist past the last day. */
function academicYearState(row,today){
 if(row.status!=='active')return row.status;
 return row.ends_on<today?'ended':row.starts_on>today?'upcoming':'active';
}
function dateLabel(value){
 if(!value)return'—';
 const day=value instanceof Date?value.toISOString().slice(0,10):String(value).slice(0,10),date=new Date(day+'T12:00:00Z');
 return Number.isNaN(date.getTime())?'Date unavailable':new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'}).format(date);
}
const names={schools:'Schools',campuses:'Campuses',accounting_entities:'Accounting entities',academic_years:'Academic years',terms:'Terms',campus_accounting_assignments:'Campus accounting assignments',students:'Students',guardians:'Guardians',guardian_links:'Guardian links'};
const singular={schools:'school',campuses:'campus',accounting_entities:'accounting entity',academic_years:'academic year',terms:'term',campus_accounting_assignments:'campus accounting assignment',students:'student',guardians:'guardian',guardian_links:'guardian link',programmes:'programme',grades:'class / grade',sections:'section',enrolments:'enrolment'};
const setupDescriptions={
 schools:'Create a school, then select it above to set up its calendar, classes, people and accounting.',
 accounting_entities:'Organisation-level accounting owners. Assign an active campus and charge category to an entity before billing.',
 campuses:'A school location used by class sections and campus accounting assignments.',
 academic_years:'Set the school’s year dates, add terms while it is a draft, then activate it when the reviewed calendar is ready. For historical enrolments, leave the past year in draft.',
 terms:'Add terms while the year is in draft. Activate the year first, then activate each term.',
 programmes:'A programme groups the classes in one course of study, for example Primary or CBSE.',
 grades:'Create a class once, then add its sections here. A section is the group students join, such as Class 6 A.',
 sections:'A section is one class group for one academic year, such as Class 6 A. Add it from Classes & sections so the grade and programme are already selected.',
 subjects:'Create the subjects taught by this school. Teaching assignments connect a subject to a Teacher and class after the subject is active.',
 students:'Student records belong to this school. Use Enrolments to add a current or past class.',
 guardians:'Guardians are organisation records. Use Guardian links to connect one to a student.',
 guardian_links:'A link records a student’s guardian relationship. Pending refers to independent verification. Open the link to check or confirm Parent access separately.',
 enrolments:'Choose the student, academic year and class section. The programme is taken from the class. For a past year, save the year and section as drafts first. Open the ended enrolment after approval to enter school history.',
 campus_accounting_assignments:'Connect an active campus to an organisation accounting entity for a charge category and future start date.'
};
const sectionNameHint='Only the section letter, for example A. The grade you pick sets the class number, so Grade 6 with A is shown as Grade 6 / Section A.';
const fieldHints={local_reference:'Your school\'s own student number, for example S-2026-001. It cannot be changed later.',code:'For example, MAIN or SCHOOL01.',primary_language:'For example, en or en-IN.',calendar_timezone:'Use a time zone such as Asia/Kolkata or UTC.',timezone:'Use a time zone such as Asia/Kolkata or UTC.',currency:'Use a three-letter currency code, for example INR.',country_code:'Use a two-letter country code, for example IN.'};
const academicSetup=['programmes','grades','sections','subjects'];
Object.assign(names,{programmes:'Programmes',grades:'Classes & sections',sections:'Sections',subjects:'Subjects',enrolments:'Enrolments'});
singular.subjects='subject';
const labels={name:'Name',code:'Code',status:'Status',board_code:'Board code',primary_language:'Primary language',calendar_timezone:'Calendar timezone',school_id:'School',address:'Address',timezone:'Timezone',legal_identifier:'Legal identifier',currency:'Currency',country_code:'Country code',label:'Academic year',academic_year_id:'Academic year',sequence:'Term order',starts_on:'Starts on',ends_on:'Ends on',campus_id:'Campus',accounting_entity_id:'Accounting entity',charge_category:'Charge category',effective_from:'Starts on',effective_to:'Ends on'};
/** Fixed gender choices so the form stores consistent codes instead of free text. */
const genderOptions=[['female','Female'],['male','Male'],['other','Other'],['not_stated','Prefer not to say']];
Object.assign(labels,{local_reference:'Roll / student number',legal_name:'Full name',preferred_name:'Name to use (optional)',birth_date:'Birth date',gender_code:'Gender',preferred_language:'Preferred language',contact_visibility:'Contact visibility',student_id:'Student',guardian_id:'Guardian',relationship:'Relationship'});
Object.assign(labels,{programme_id:'Programme',grade_id:'Class / grade',parallel_allowed:'Allow another programme group',progression_sequence:'Class order (optional)',capacity:'Maximum students'});
Object.assign(labels,{section_id:'Section',billable:'Billable'});
const scopeMatches=(binding,r)=>binding.scope_kind==='organisation'||binding.scope_kind==='school'&&!!r.school_id&&binding.school_id===r.school_id||binding.scope_kind==='campus'&&!!r.school_id&&!!r.campus_id&&binding.school_id===r.school_id&&binding.campus_id===r.campus_id||binding.scope_kind==='entity'&&!!r.entity_id&&binding.entity_id===r.entity_id;
const resourceFor=(table,row={},school=null)=>{row=row||{};return {school_id:table==='schools'?row.id:row.school_id||school,campus_id:table==='campuses'?row.id:row.campus_id,entity_id:table==='accounting_entities'?row.id:row.accounting_entity_id,...(table==='guardians'?{scope_school_ids:row.scope_school_ids||[]}: {})};};
export function setupAllowed(context,table,action,resource={},personal=false){
 const key=table+'.'+action,field=table+'.view';
 if(table==='guardians'&&['list','view'].includes(action)&&resource.scope_school_ids?.length)return [null,...resource.scope_school_ids].some(s=>setupAllowed(context,table,action,{school_id:s},personal));
 if(['students','guardians','guardian_links'].includes(table)&&['create','edit'].includes(action))personal=true;
 if(table==='enrolments')personal=false;
 const parentKeys=table==='guardian_links'&&personal?['students.view','students.view.personal','guardians.view','guardians.view.personal',...(['create','edit'].includes(action)?['students.list','guardians.list']:[])]:[];
 const privateKey=table+'.view.personal';
 if(personal&&context.scope_denials.some(b=>scopeMatches(b,resource)&&b.permission_keys.includes(privateKey)))return false;
 if(context.scope_denials.some(b=>scopeMatches(b,resource)&&parentKeys.some(k=>b.permission_keys.includes(k))))return false;
 for(const key of parentKeys.filter(k=>!k.endsWith('.personal')))if(!context.capability_grants.some(g=>g.key==='students.'+key&&(g.school_id===null||g.school_id===resource.school_id)&&['active','trial','grace'].includes(g.state)))return false;
 if(context.scope_denials.some(b=>scopeMatches(b,resource)&&(b.permission_keys.includes(key)||b.permission_keys.includes(field))))return false;
 if(!context.capability_grants.some(g=>g.key===setupMeta[table].owner+'.'+key&&(g.school_id===null||g.school_id===resource.school_id)&&['active','trial','grace'].includes(g.state)))return false;
 if(!context.capability_grants.some(g=>g.key===setupMeta[table].owner+'.'+table+'.view'&&(g.school_id===null||g.school_id===resource.school_id)&&['active','trial','grace'].includes(g.state)))return false;
 const basicSchoolScope=context.auth_level==='basic'&&!!resource.school_id&&!['campus_accounting_assignments','schools'].includes(table);
 // Organisation bindings cover school-less lists; school bindings cover school-scoped records.
 return context.bindings.some(b=>(!basicSchoolScope||b.scope_kind==='organisation'||b.scope_kind==='school'&&b.school_id===resource.school_id)&&scopeMatches(b,resource)&&(!(table==='campus_accounting_assignments'||table==='guardians'&&['create','edit'].includes(action))||b.scope_kind==='organisation')&&b.max_amount===null&&b.currency===null&&b.permission_keys.includes(key)&&b.permission_keys.includes(field)&&(!personal||b.permission_keys.includes(privateKey))&&parentKeys.every(k=>b.permission_keys.includes(k)));
}
/**
 * Header copy for the setup workspace. Guardian pages are organisation records, so they get their own heading.
 * @param {string|null} table Active setup table, or null for the default view.
 * @returns {{title:string,kicker:string,description:string}}
 */
function sectionHeaderCopy(table){
 if(table==='students')return{title:'Students',kicker:'SCHOOL ADMINISTRATION',description:'Manage student records, class placements and school history.'};
 if(table==='guardians'||table==='guardian_links')return{title:'Parents & guardians',kicker:'SCHOOL ADMINISTRATION',description:'Organisation records for parents and guardians, linked to students.'};
 return{title:'School setup',kicker:'SCHOOL ADMINISTRATION',description:'Manage school details, academic structure and student records.'};
}

export function mountSetup({root,client,tenantId,context,initialSchoolId=null,isCurrent,onContext=()=>{},onSessionEnded=()=>{}}){
 /** Setup buttons can navigate directly without going through workspace links. */
 function guardHistory(event){
  const control=event.target.closest('button');
  if(control&&!control.closest('.history-editor')&&!canLeaveHistory(root)){
   event.preventDefault();event.stopImmediatePropagation();
  }
 }
 /** Let the browser protect unsaved edits on reload or tab close. */
 function warnHistory(event){
  if(root.querySelector('[data-unsaved-history]')){event.preventDefault();event.returnValue=true;}
 }
 root.addEventListener('click',guardHistory,true);
 window.addEventListener('beforeunload',warnHistory);
 let returnController=null;
 let disposed=false,revision=0,activeTable=null,schoolId=null,navSchoolId=initialSchoolId,lifecycleDisposer=null,profileAbort=null,filterToolbar=null,lastContextSyncAt=Date.now();
 /** Release placement listeners and private drafts before rendering another setup context. */
 function clearLifecycle(){returnController?.abort();returnController=null;profileAbort?.abort();profileAbort=null;for(const panel of content.querySelectorAll('.student-profile-summary [aria-busy="true"]'))panel.removeAttribute('aria-busy');lifecycleDisposer?.();lifecycleDisposer=null;}
 const filters=new Map();
 /** Separate list state by member, current grants, school and parent record. */
 const directoryMemory=()=>listMemory([tenantId,context.membership_id,context.access_version,context.entitlement_version,'directory']);
 let journeyRevision=0;
 /** Keep the selected school for links while the guardian directory stays organisation-wide. */
 const guardianSchool=()=>new URLSearchParams(location.search).get('school')||navSchoolId;
 const filterKey=(table,parent)=>JSON.stringify([table,parent||(table==='guardians'?guardianSchool():null),table==='sections'?selectedGrade():table==='terms'?selectedAcademicYear():null]);
 /** Read saved list filters; a Students link from a class may preselect that class once via ?section_id=. */
 const listFilters=(table,parent)=>{
  const saved=filters.get(filterKey(table,parent));if(saved)return saved;
  const linked=table==='students'?new URLSearchParams(location.search).get('section_id'):null;
  return directoryMemory().read(filterKey(table,parent),{q:'',status:'',academic_year_id:'',section_id:linked&&uuidPattern.test(linked)?linked:'',sort:'',order:'',page_size:'25'});
 };
 /** A school day follows the school clock even when the admin is abroad. */
 const schoolDay=id=>calendarToday(context.schools?.find(school=>school.id===id)?.timezone||'UTC');
 /** Use the school's calendar boundary for completed years. */
 const isPastYear=year=>Boolean(year?.ends_on&&year.ends_on<schoolDay(schoolId));
 /** Past placements do not need a live calendar. */
 const placementYear=year=>year.status==='active'||year.status==='draft'&&isPastYear(year);
 const current=n=>!disposed&&isCurrent()&&n===revision;
 const nav=element('nav',null,{class:'setup-module-nav','aria-label':'School setup sections'}),content=element('div',null,{class:'setup-record-content'}),message=element('p',null,{class:'setup-message',role:'status','aria-live':'polite'}),main=element('div',null,{class:'setup-main'});
 root.hidden=false;root.classList.add('setup-workspace');main.append(message,content);let heading=pageHeader({...sectionHeaderCopy(null),className:'setup-page-header'});root.replaceChildren(heading,nav,main);
 /** Swap the top header so Guardians pages do not claim to be School setup. */
 function setSectionHeader(table){const next=pageHeader({...sectionHeaderCopy(table),className:'setup-page-header'});heading.replaceWith(next);heading=next;}
 const allowed=(table,action,r={})=>setupAllowed(context,table,action,r);
 /** Match rollover preview permissions before offering the workflow. */
 function canPromote(school_id){
  return ['view','list','create','edit','apply'].every(action=>allowed('enrolments',action,{school_id}))&&
   ['students','academic_years','sections'].every(table=>allowed(table,'view',{school_id}));
 }
 /** Match the server's edit and calendar authority before offering activation. */
 const canActivate=(table,r)=>['terms','sections'].includes(table)
  ?allowed(table,'edit',r)&&allowed('academic_years','activate',{school_id:r.school_id})
  :['schools','academic_years'].includes(table)&&allowed(table,'activate',r);
 const contactAllowed=action=>!context.scope_denials.some(b=>b.scope_kind==='organisation'&&b.permission_keys.includes('guardian_contacts.view.personal'))&&context.bindings.some(b=>b.scope_kind==='organisation'&&b.max_amount===null&&b.currency===null&&['guardians.'+action,'guardians.view','guardians.view.personal','guardian_contacts.view.personal'].every(k=>b.permission_keys.includes(k)));
 const editable=(table,row)=>table==='subjects'?['active','retired'].includes(row.status):['sections','enrolments'].includes(table)?row.status==='draft':academicSetup.includes(table)?row.status==='active':table==='guardian_links'?row.status==='pending'&&!!row.student_id&&!!row.guardian_id:table==='guardians'?row.status==='active'&&row.legal_name!==undefined&&row.contact_visibility!==undefined:table==='students'?row.status!=='merged':['academic_years','terms'].includes(table)?row.status==='draft':!row.status||['draft','active'].includes(row.status);
 const canList=(table,parent)=>[{},...(context.bindings||[]).map(b=>({school_id:b.school_id,...(!['academic_years','terms','students'].includes(table)?{campus_id:b.campus_id,entity_id:b.entity_id}:{})}))].some(r=>(!parent||r.school_id===parent||r.school_id===null||r.school_id===undefined)&&allowed(table,'list',parent?{...r,school_id:parent}:r));
 /** Read all permitted class/year filter choices so roster filters use actual school records. */
 async function collectFilterChoices(table,parent,n,signal){
  const items=[];let cursor=null;
  do{
   const query={limit:'100',...(parent?{school_id:parent}:{}),...(cursor?{cursor}:{})};
   const page=await readSession(attempt=>client.setupList(tenantId,table,query,{signal:attempt}),{
    current:()=>current(n),signal
   });
   if(!current(n))return null;
   items.push(...page.items);
   cursor=page.next_cursor;
   if(items.length>1000)throw Error('Filter choice limit');
  }while(cursor);
  return items;
 }
 /** Load the permitted lookup lists for the given tables as id-keyed maps; a table the user cannot read yields null so rows fall back to a neutral label. */
 async function lookupMaps(tables,parent,n,signal){
  const lists=await Promise.all(tables.map(t=>canList(t,parent)?collectFilterChoices(t,parent,n,signal).catch(()=>null):null));
  if(!current(n))return null;
  return Object.fromEntries(tables.map((t,i)=>[t,lists[i]&&new Map(lists[i].map(item=>[item.id,item]))]));
 }
 /** Resolve only the distinct people referenced by the requested rows, under normal list permissions. */
 async function peopleForRows(resource,parent,items,n,signal){
  const field=resource==='students'?'student_id':'guardian_id';
  const ids=[...new Set(items.map(item=>item[field]).filter(Boolean))],people=[];
  for(let start=0;start<ids.length;start+=50){
   const result=await client.setupList(tenantId,resource,{limit:'50',ids:ids.slice(start,start+50).join(','),...(parent?{school_id:parent}:{})},{signal});
   if(!current(n))return [];
   people.push(...result.items);
  }
  return people;
 }
 /** Keep school references independent of the size of the student roster. */
 async function enrolmentLabels(parent,n,items,signal){
  const [maps,students]=await Promise.all([lookupMaps(['grades','sections','academic_years'],parent,n,signal),
   canList('students',parent)?peopleForRows('students',parent,items,n,signal).catch(()=>[]):[]]);
  return maps&&{students:new Map(students.map(s=>[s.id,s])),grades:maps.grades,sections:maps.sections,years:maps.academic_years};
 }
 const routeFor=(table,parent)=>setupMeta[table].route.replace(':tenantId',tenantId).replace(':schoolId',parent||'');
 const uuidPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
 /** Retain safe relationship defaults when a connected setup shortcut is reloaded. */
 function formDefaults(table){
  const params=new URLSearchParams(location.search),keys=table==='sections'?['programme_id','grade_id']:table==='grades'?['programme_id']:table==='terms'?['academic_year_id']:table==='enrolments'||table==='guardian_links'?['student_id']:[];
  return Object.fromEntries(keys.map(key=>[key,params.get(key)]).filter(([,value])=>uuidPattern.test(value||'')));
 }
 /** Keep a year-specific term list and form tied to the current route. */
 function selectedAcademicYear(){const id=new URLSearchParams(location.search).get('academic_year_id');return id&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)?id:null;}
 /** Keep a class-specific section list tied to its URL without accepting unchecked identifiers. */
 function selectedGrade(){const id=new URLSearchParams(location.search).get('grade_id');return uuidPattern.test(id||'')?id:null;}
 /** Carry the list's scope through a detail view and back to the list. */
 function listContextQuery(table){
  const year=table==='terms'&&selectedAcademicYear(),grade=table==='sections'&&selectedGrade();
  if(table==='guardians'&&uuidPattern.test(guardianSchool()||''))return '?school='+guardianSchool();
  if(year)return '?academic_year_id='+year;
  return grade?'?grade_id='+grade:'';
 }
 const showError=(error,{saving=false}={})=>{if(error.status===401){onSessionEnded();return;}message.textContent=error.status===403||error.status===404?'Current access or approved setup is unavailable. Check your school role or ask your administrator.':error.status===422?'Some values are invalid or outside the related record’s dates. Review your entries.':error.status===412?'This record changed. Your draft is kept; reload the current record before saving.':error.code==='DEPENDENT_CHANGE_REQUIRED'?'This change is currently unavailable. Contact your administrator.':error.code==='POLICY_NOT_APPROVED'?'This change is unavailable under the school’s current approved settings. Contact your administrator.':error.code==='CAPACITY_EXCEEDED'&&activeTable==='schools'?'The school limit for this organisation has been reached. Ask a platform administrator to review the assigned plan.':error.code==='CAPACITY_EXCEEDED'?'The configured capacity has been reached. Ask your administrator to review it.':error.code==='CONFLICT'&&activeTable==='subjects'?'This subject conflicts with an existing record. Check that its code is unique in this school.':error.code==='CONFLICT'?'This request conflicts with existing data. Check unique values or retry details.':saving?'Save could not be confirmed. Retry the same details to confirm the result.':'Records could not be loaded. Retry when the connection returns.';};
  const closePrivateForm=table=>{content.replaceChildren();if(table==='students')content.append(actionButton({label:'Back to students',onClick:()=>load(table,schoolId)}));const name=table==='guardian_links'?'guardian link':table==='guardians'?'guardian':table==='students'?'student':'academic record';message.textContent='Current access changed. This '+name+' form has closed.';};
 async function refreshContext(n,{force=true,read=fn=>fn()}={}){
  if(!force&&Date.now()-lastContextSyncAt<4000)return true;
  const fresh=await read(signal=>client.accessContext(tenantId,{signal}));if(!current(n))return false;
  context=fresh;lastContextSyncAt=Date.now();onContext(fresh);renderNav();return true;
 }
 function button(text,action){const b=element('button',text,{type:'button'});b.addEventListener('click',action);return b;}
 /** Return from an edit form to the record it was opened from. */
 function showRecord(table,id){history.replaceState({...history.state,editFromList:false},'',routeFor(table,schoolId)+'/'+id+listContextQuery(table));return detail(table,id);}
 // Generated by GitHub Copilot - Nov-05-2026
 /** Read a fresh page with the filters and position of the originating directory. */
 function backToList(table){return load(table,schoolId,{restore:true});}
 // Generated by GitHub Copilot - Nov-05-2026
 /** Bring the student task into view and announce its heading after navigation. */
 function focusStudentTask(table){
  if(table!=='students')return;
  const title=content.querySelector('h3');
  if(title){title.tabIndex=-1;title.focus({preventScroll:true});content.firstElementChild.scrollIntoView({block:'start'});}
 }
 async function form(table,row,etag,defaults={}){
  clearLifecycle();
  filterToolbar=null;
  const n=++revision;content.replaceChildren();content.removeAttribute('aria-busy');message.textContent='';
  let busy=false;
  const shortcutDefaults={...defaults};
  setSectionHeader(table);nav.hidden=table==='students';
  const source=setupRoute(location.pathname);
  const directEdit=row&&source?.table===table&&!source.id;
  const toList=!row||directEdit||source?.action==='edit'&&history.state?.editFromList===true;
  /** Cancel to the screen where this edit started, including after a reload. */
  function cancelEdit(){
   if(busy||!current(n))return;
   if(toList)return backToList(table);
   return row?showRecord(table,row.id):load(table,schoolId);
  }
  const back=table==='students'?actionButton({label:toList?'Back to students':'Back to student profile',iconName:'ArrowLeft',variant:'quiet',className:'setup-back-link',onClick:cancelEdit}):null;
  if(back)content.append(back);
  const loadingForm=element('p','Loading form…',{role:'status'});content.append(loadingForm);
 if(['students','guardians','guardian_links','enrolments',...academicSetup].includes(table)){
   try{if(!await refreshContext(n))return;}catch(error){if(current(n)){loadingForm.remove();showError(error);content.append(button('Retry form',()=>form(table,row,etag,defaults)));}return;}
   if(!allowed(table,row?'edit':'create',resourceFor(table,row,schoolId))){loadingForm.remove();message.textContent='No current access to this record action.';return;}
   if(row?.status==='merged'){loadingForm.remove();message.textContent='This student record is retained after a merge and cannot be edited here.';return;}
   if(table==='guardians'&&row&&(row.legal_name===undefined||row.contact_visibility===undefined||row.status!=='active')){loadingForm.remove();message.textContent='This guardian record cannot be edited with current access.';return;}
   if(table==='guardian_links'&&row&&!editable(table,row)){loadingForm.remove();message.textContent='This guardian link cannot be edited with current access.';return;}
   if(academicSetup.includes(table)&&row&&(!editable(table,row)||row.school_id!==schoolId)){loadingForm.remove();message.textContent='This academic record cannot be edited with current access.';return;}
   const year=table==='terms'?selectedAcademicYear()||defaults.academic_year_id:null;
   const query=new URLSearchParams();for(const [key,value]of Object.entries(defaults))if(uuidPattern.test(String(value||'')))query.set(key,value);if(year)query.set('academic_year_id',year);
   if(table==='sections'&&selectedGrade())query.set('grade_id',selectedGrade());
   if(table==='guardians'&&uuidPattern.test(guardianSchool()||''))query.set('school',guardianSchool());
   const state={...history.state,editFromList:Boolean(toList)};
   history[directEdit?'pushState':'replaceState'](state,'',routeFor(table,schoolId)+(row?'/'+row.id+'/edit':'/new')+(query.size?'?'+query.toString():''));
  }
  const choices={},directories=new Map();
  /** For an edit or a shortcut fetch just its fixed person. Otherwise start with a short list. */
  async function people(field,resource,scope){
   const id=row?.[field]||defaults[field];
   const first=await client.setupList(tenantId,resource,{...scope,limit:'50',...(id?{ids:id}:{})});
   if(!id&&first.next_cursor)directories.set(field,{resource,scope,next:first.next_cursor});
   return first.items;
  }
  async function collect(resource,query){const items=[];let cursor=null;do{const page=await client.setupList(tenantId,resource,{limit:'100',...query,...(cursor?{cursor}: {})});if(!current(n))return[];items.push(...page.items);cursor=page.next_cursor;if(items.length>1000)throw Error('Reference list limit');}while(cursor);return items;}
  try{
   if(table==='terms'){choices.academic_year_id=await collect('academic_years',{school_id:schoolId});const preferredYear=formDefaults('terms').academic_year_id||selectedAcademicYear();if(preferredYear){const existing=await collect('terms',{school_id:schoolId,academic_year_id:preferredYear});shortcutDefaults.sequence=existing.length+1;}}
   if(table==='campus_accounting_assignments'){choices.campus_id=await collect('campuses',{school_id:schoolId});choices.accounting_entity_id=await collect('accounting_entities',{});}
   if(table==='grades'||table==='sections')choices.programme_id=await collect('programmes',{school_id:schoolId});
   if(table==='sections'){choices.grade_id=await collect('grades',{school_id:schoolId});choices.academic_year_id=await collect('academic_years',{school_id:schoolId});choices.campus_id=await collect('campuses',{school_id:schoolId});}
   if(table==='enrolments'){
    const [students,placement]=await Promise.all([people('student_id','students',{school_id:schoolId}),client.enrolmentPlacementOptions(tenantId,schoolId)]);
    if(defaults.pastOnly)placement.years=placement.years.filter(isPastYear);
    const pastYears=new Set(placement.years.filter(isPastYear).map(year=>year.id));
    choices.student_id=students;choices.academic_year_id=placement.years;choices.programme_id=placement.programmes;choices.grade_id=placement.grades;choices.section_id=placement.sections.filter(section=>section.status==='active'||section.status==='draft'&&pastYears.has(section.academic_year_id));
   }
   if(table==='guardian_links'){
    choices.student_id=await people('student_id','students',{school_id:schoolId});
    try{choices.guardian_id=await people('guardian_id','guardians',{});}
    catch(error){if(![403,404].includes(error.status))throw error;choices.guardian_id=await people('guardian_id','guardians',{school_id:schoolId});}
   }
  }catch(error){if(current(n)){loadingForm.remove();showError(error);content.append(button('Retry form',()=>form(table,row,etag,defaults)));}return;}
  if(!current(n))return;
  loadingForm.remove();
  if(!row){
   /** Match create-form prerequisites to the relationship states accepted by the backend. */
   const usable=(field,choice)=>table==='enrolments'&&field==='section_id'?true:field==='academic_year_id'?table==='terms'?choice.status==='draft':table==='enrolments'?placementYear(choice):['draft','active'].includes(choice.status):table==='guardian_links'?choice.legal_name!==undefined&&(field==='student_id'?choice.status!=='merged':choice.status==='active'):table==='enrolments'&&field==='student_id'?['prospect','active','inactive'].includes(choice.status)&&!choice.merged_into_id:choice.status==='active';
   const required={terms:['academic_year_id'],grades:['programme_id'],sections:['academic_year_id','programme_id','grade_id','campus_id'],enrolments:['student_id','programme_id','academic_year_id','section_id'],campus_accounting_assignments:['campus_id','accounting_entity_id'],guardian_links:['student_id','guardian_id']}[table]||[];
   const missing=required.filter(field=>{if(directories.has(field))return false;const selectedYear=table==='terms'&&field==='academic_year_id'?selectedAcademicYear():null;return !choices[field]?.some(choice=>usable(field,choice)&&(!selectedYear||choice.id===selectedYear));});
   if(missing.length){
    const target={academic_year_id:'academic_years',programme_id:'programmes',grade_id:'grades',campus_id:'campuses',student_id:'students',section_id:'sections',accounting_entity_id:'accounting_entities',guardian_id:'guardians'};
    const guardianReview=table==='guardian_links'&&context.auth_level==='basic'&&missing.includes('guardian_id');
    content.append(pageHeader({title:guardianReview?'Confirm account access first':'Set up related records first',description:guardianReview?'A guardian without a verified link to this school needs an authenticator-confirmed session before the first relationship can be created. Open Account settings and confirm your authenticator, then return here.':table==='terms'&&selectedAcademicYear()?'The selected academic year is not available as a draft. Terms can only be added to a draft year.':'Required before you can create this '+singular[table]+': '+missing.map(field=>labels[field]).join(', ')+'. Add the missing records, then return here.',level:3}));
    if(table==='enrolments'&&missing.includes('section_id'))content.append(element('p','Add a section in Classes & sections. Activate it for current enrolments or leave it in draft for a past year.'));
    if(guardianReview)content.append(button('Open Account settings',()=>document.querySelector('#account-link')?.click()));
    for(const field of missing){if(guardianReview&&field==='guardian_id')continue;const related=target[field],parent=related==='accounting_entities'?null:schoolId;if(canList(related,parent))content.append(button('Open '+names[related],()=>open(related,parent)));}
    content.append(button('Back to '+names[table],()=>load(table,schoolId)));
    return;
   }
  }
  const shortcutSection=table==='sections'&&!row&&defaults.grade_id;
  if(shortcutSection){
   const today=schoolDay(schoolId);
   const activeYears=choices.academic_year_id?.filter(year=>year.status==='active')||[],activeCampuses=choices.campus_id?.filter(campus=>campus.status==='active')||[];
   const currentYears=activeYears.filter(year=>academicYearState(year,today)==='active');
   const currentYear=currentYears.length===1?currentYears[0]:null;
   const mainCampus=activeCampuses.find(campus=>/main/i.test(campus.name||''))||activeCampuses[0];
   shortcutDefaults.academic_year_id=currentYear?.id||null;
   shortcutDefaults.campus_id=mainCampus?.id||null;
   shortcutDefaults.capacity=30;
  }
  const action=row?'edit':'create',formTitle=shortcutSection?'Add a section':(row?'Edit ':'Create ')+singular[table],editor=element('form',null,{class:'setup-editor','aria-label':formTitle}),inputs=new Map(),timezoneErrors=new Map(),fieldsets=new Map();
  const errorSummary=element('p',null,{class:'setup-message setup-form-errors',role:'alert'});
  /** Build unambiguous labels for class-related setup choices. */
  const choiceLabel=(field,choice)=>{
   if(field==='academic_year_id'&&isPastYear(choice))return choice.label+' · Past year';
   if(['students','enrolments','guardian_links'].includes(table)&&field==='student_id'){
    const name=choice.preferred_name||choice.legal_name||'Student';return choice.local_reference?name+' ('+choice.local_reference+')':name;
   }
   if(table!=='enrolments'||field!=='section_id')return choice.preferred_name||choice.legal_name||choice.name||choice.label;
   const grade=choices.grade_id.find(item=>item.id===choice.grade_id),year=choices.academic_year_id.find(item=>item.id===choice.academic_year_id);
   const classLabel=schoolClassLabel(grade?.name||grade?.label||'Class unavailable',choice.name||choice.label),yearLabel=year?.name||year?.label;
   return yearLabel?classLabel+' · '+yearLabel:classLabel;
  };
  /** Keep a large picker bounded. A search never silently chooses a person. */
  function addFinder(field,input,allowedChoice){
   const directory=directories.get(field);
   const student=field==='student_id',title=student?'student':'guardian';
   const holder=element('div',null,{class:'setup-form-actions'});
   const search=element('input',null,{type:'search',maxlength:100,autocomplete:'off','aria-label':'Find '+title,placeholder:student?'Name or student number':'Guardian name'});
   const status=element('span','Showing the first matches.',{role:'status'});
   const find=button('Find '+title,()=>load('')),next=button('Next matches',()=>load(directory.next)),reset=button('Reset search',()=>{search.value='';load('');});
   let term='',request=0;
   /** Discard obsolete results and force an explicit choice after changing the search. */
   async function load(cursor){
    if(!current(n)||busy)return;
    const stamp=++request;
    if(!cursor)term=search.value.trim();
    input.replaceChildren(element('option','Choose '+title,{value:''}));
    status.textContent='Looking up matches…';next.hidden=true;
    try{
     const page=await client.setupList(tenantId,directory.resource,{...directory.scope,limit:'50',...(cursor?{cursor}:{}),...(term?{q:term}:{})});
     if(!current(n)||request!==stamp)return;
     const matches=page.items.filter(allowedChoice);
     for(const choice of matches)input.append(element('option',choiceLabel(field,choice),{value:choice.id}));
     directory.next=page.next_cursor;next.hidden=!directory.next;
     status.textContent=matches.length?matches.length+' available. Choose a '+title+'.':'No eligible matches on this page.';
     if(matches.length)input.focus();
    }catch(error){
     if(!current(n)||request!==stamp)return;
     if(error.status===401)return onSessionEnded();
     status.textContent='Unable to load matches. Try the search again.';
    }
   }
   search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();load('');}});
   search.addEventListener('input',()=>{request++;input.replaceChildren(element('option','Choose '+title,{value:''}));next.hidden=true;status.textContent='Press Enter or choose Find to search.';});
   holder.append(search,find,next,reset,status);
   return holder;
  }
  content.append(pageHeader({title:formTitle,description:shortcutSection?'The class, programme and available year and campus are filled from this grade. Enter the section name and adjust capacity only if needed.':row&&table==='students'?(row.preferred_name||row.legal_name||row.local_reference):row?undefined:setupDescriptions[table],level:3}),errorSummary,editor);
  if(shortcutSection){const grade=choices.grade_id?.find(item=>item.id===defaults.grade_id),year=choices.academic_year_id?.find(item=>item.id===shortcutDefaults.academic_year_id),campus=choices.campus_id?.find(item=>item.id===shortcutDefaults.campus_id);editor.append(element('p',[grade?.name||'Selected class',year?.name||year?.label,campus?.name].filter(Boolean).join(' · '),{class:'setup-shortcut-context'}));}
  if(table==='enrolments'&&!row&&defaults.student_id){const student=choices.student_id?.find(item=>item.id===defaults.student_id);if(student)editor.append(element('p','Student: '+choiceLabel('student_id',student),{class:'setup-shortcut-context'}));}
  focusStudentTask(table);
  for(const field of setupFields[table]){
   if(field.editOnly&&!row)continue;
   if(!row&&field.name==='code'&&['campuses','programmes','grades','subjects'].includes(table))continue;
   if(!row&&table==='programmes'&&field.name==='parallel_allowed')continue;
   if(!row&&table==='guardians'&&field.name==='contact_visibility')continue;
   if(!row&&table==='enrolments'&&field.name==='source_application_id')continue;
   if(table==='students'&&field.name==='photo_asset_id'||table==='guardian_links'&&field.name==='authority_evidence_id')continue;
   const fieldLabel=table==='sections'&&field.name==='name'?'Section name':field.name==='effective_from'&&['sections','enrolments'].includes(table)?'Starts on':field.name==='effective_to'&&['sections','enrolments'].includes(table)?'Ends on':labels[field.name];
   const label=element('label',fieldLabel),id='setup-'+field.name;let input,finder;
   if(field.name==='school_id'&&schoolId){
    input=element('input',null,{id,name:field.name,type:'hidden',value:schoolId});inputs.set(field.name,input);continue;
   }
   if(field.name==='school_id'){
    input=element('select',null,{id,name:field.name,required:'required'});input.append(element('option','Choose a school',{value:''}));
    for(const school of context.schools.filter(s=>allowed(table,action,{school_id:s.id,campus_id:row?.id})))input.append(element('option',school.name,{value:school.id}));
    if(row&&!Array.from(input.options).some(o=>o.value===row.school_id))input.append(element('option','Assigned school',{value:row.school_id}));
    input.value=row?.school_id||schoolId||'';if(row||(['students','academic_years'].includes(table)||academicSetup.includes(table))&&schoolId)input.disabled=true;
   }else if(field.name==='preferred_language'){
    const languages=[['en','English'],['hi','Hindi'],['te','Telugu'],['ta','Tamil'],['kn','Kannada'],['ml','Malayalam']];
    input=element('select',null,{id,name:field.name,required:'required'});for(const [value,text]of languages)input.append(element('option',text,{value}));
    if(row?.preferred_language&&!languages.some(([value])=>value===row.preferred_language))input.append(element('option',row.preferred_language,{value:row.preferred_language}));
    input.value=row?.preferred_language||'en';
   }else if(field.name==='gender_code'){
    input=element('select',null,{id,name:field.name});input.append(element('option','Not set',{value:''}));
    for(const [value,text] of genderOptions)input.append(element('option',text,{value}));
    if(row?.gender_code&&!genderOptions.some(([value])=>value===row.gender_code))input.append(element('option',row.gender_code,{value:row.gender_code}));
    input.value=row?.gender_code||'';
   }else if(choices[field.name]){
    input=element('select',null,{id,name:field.name,required:'required'});input.append(element('option','Choose '+labels[field.name].toLowerCase(),{value:''}));
    /** Keep linked academic years at states accepted by the backend relationship rules. */
    const choiceAllowed=choice=>{
     if(table==='enrolments'&&field.name==='section_id')return true;
     if(table==='guardian_links')return choice.legal_name!==undefined&&(field.name==='student_id'?choice.status!=='merged':choice.status==='active');
     if(row&&choice.id===row[field.name])return true;
     if(table==='enrolments'&&field.name==='student_id')return ['prospect','active','inactive'].includes(choice.status)&&!choice.merged_into_id;
     if(field.name==='academic_year_id')return table==='sections'?['draft','active'].includes(choice.status):table==='enrolments'?placementYear(choice):choice.status==='draft';
     return choice.status==='active';
    };
    for(const choice of choices[field.name].filter(choiceAllowed))input.append(element('option',choiceLabel(field.name,choice),{value:choice.id}));
    if(row&&academicSetup.includes(table)&&(!row[field.name]||!Array.from(input.options).some(o=>o.value===row[field.name]))){content.replaceChildren();message.textContent='Access to a related academic record changed. This form has closed.';return;}
    if(row&&table==='guardian_links'&&!Array.from(input.options).some(o=>o.value===row[field.name])){content.replaceChildren();message.textContent='Current parent access changed. This guardian link form has closed.';return;}
    const available=choices[field.name].filter(choiceAllowed);
    if(directories.has(field.name))finder=addFinder(field.name,input,choiceAllowed);
    const onlyValue=!finder&&available.length===1?available[0].id:null;
    const today=schoolDay(schoolId);
    const currentYears=table==='enrolments'&&field.name==='academic_year_id'?available.filter(choice=>academicYearState(choice,today)==='active'):[];
    const currentYear=currentYears.length===1?currentYears[0].id:null;
    input.value=row?.[field.name]||shortcutDefaults[field.name]||table==='terms'&&field.name==='academic_year_id'&&selectedAcademicYear()||currentYear||onlyValue||'';
    if(row&&setupMeta[table].immutable.includes(field.name)||!row&&table==='terms'&&field.name==='academic_year_id'&&input.value)input.disabled=true;
   }else if(field.enum){input=element('select',null,{id,name:field.name,required:'required'});for(const value of field.enum.filter(v=>(table!=='guardians'||row||v==='normal')&&(table!=='sections'||field.name!=='status'||v!=='active'||choices.academic_year_id?.some(year=>year.id===row?.academic_year_id&&year.status==='active'))))input.append(element('option',value.replace(/^./,c=>c.toUpperCase()),{value}));input.value=row?.[field.name]||field.enum[0];if(row&&setupMeta[table].immutable.includes(field.name))input.disabled=true;}
   else if(field.type==='boolean'){input=element('select',null,{id,name:field.name});input.append(element('option','No',{value:'false'}),element('option','Yes',{value:'true'}));input.value=String(row?.[field.name]??false);if(field.name==='parallel_allowed')input.disabled=true;}
   else{input=element(field.name==='address'?'textarea':'input',null,{id,name:field.name,type:field.type==='integer'?'number':field.format==='date'?'date':'text',...(field.type==='integer'?{min:field.minimum??1,max:field.maximum,step:1}:{}),...(field.required?{required:'required'}:{}),maxLength:field.maxLength||4000});input.value=row?.[field.name]??shortcutDefaults[field.name]??(table==='campuses'&&field.name==='timezone'?context.timezone||'Asia/Kolkata':table==='guardians'&&field.name==='preferred_language'?'en':table==='guardian_links'&&field.name==='effective_from'?calendarToday():table==='enrolments'&&field.name==='effective_from'?calendarToday():'');if(row&&setupMeta[table].immutable.includes(field.name))input.readOnly=true;}
   input.setAttribute('aria-label',fieldLabel);label.htmlFor=id;
   const locked=Boolean(row)&&setupMeta[table].immutable.includes(field.name);
   if(input.required&&!locked)label.append(' (required)');
   label.append(input);
   const descriptions=[];
   const hintText=table==='enrolments'&&field.name==='billable'?'Choose Yes to include this enrolment in fee assignments. This does not create a charge.':table==='sections'&&field.name==='name'?'Use A, B, C or a local section name. The full class label will include the grade.':table==='sections'&&field.name==='status'?'A section can become Active after its academic year is active.':table==='grades'&&field.name==='progression_sequence'?'Optional. Use the normal class order, such as 6 for Class 6, so student promotion knows which class comes next.':fieldHints[field.name];
   if(hintText&&(field.name!=='code'||['schools','campuses'].includes(table))){const hint=element('span',hintText,{class:'ui-field-hint',id:id+'-hint'});label.append(hint);descriptions.push(hint.id);}
   if(!row&&shortcutDefaults[field.name]!=null&&input.value&&['programme_id','grade_id','academic_year_id','campus_id','student_id','sequence'].includes(field.name)){inputs.set(field.name,input);continue;}
   if(['timezone','calendar_timezone'].includes(field.name)){
    const error=element('span','',{class:'setup-field-error',id:id+'-error','aria-live':'polite'});label.append(error);descriptions.push(error.id);timezoneErrors.set(input,error);
    input.addEventListener('input',()=>{input.setCustomValidity('');input.removeAttribute('aria-invalid');error.textContent='';});
   }
   if(descriptions.length)input.setAttribute('aria-describedby',descriptions.join(' '));
   const groupName=formFieldGroups[table]?.[field.name];
   if(groupName){let fieldset=fieldsets.get(groupName);if(!fieldset){fieldset=element('fieldset',null,{class:'setup-fieldset'});fieldset.append(element('legend',groupName));fieldsets.set(groupName,fieldset);editor.append(fieldset);}fieldset.append(label);}else editor.append(label);
   if(finder)label.before(finder);
   inputs.set(field.name,input);
  }
  if(table==='academic_years'||table==='terms'){
   const start=inputs.get('starts_on'),end=inputs.get('ends_on'),year=inputs.get('academic_year_id');
   const hint=element('p',null,{class:'ui-field-hint','aria-live':'polite'});
   editor.append(hint);
   /** Keep entered dates while explaining inclusive calendar boundaries before save. */
   function checkDates(){
    const parent=choices.academic_year_id?.find(item=>item.id===year?.value);
    start.min=parent?.starts_on||'';
    start.max=end.max=parent?.ends_on||'';
    end.min=start.value||start.min;
    const range=parent?'Term dates must be between '+parent.starts_on+' and '+parent.ends_on+'.':'';
    const invalid=parent&&[start,end].find(input=>input.value&&(input.value<parent.starts_on||input.value>parent.ends_on));
    const backwards=start.value&&end.value&&end.value<start.value;
    start.setCustomValidity(invalid===start?range:'');
    end.setCustomValidity(invalid===end?range:backwards?'End date cannot be before the start date.':'');
    hint.textContent=invalid?range:backwards?'End date cannot be before the start date.':range;
    for(const input of [start,end]){
     if(input.validationMessage&&input.value)input.setAttribute('aria-invalid','true');
     else input.removeAttribute('aria-invalid');
    }
   }
   start.addEventListener('input',checkDates);end.addEventListener('input',checkDates);
   year?.addEventListener('change',checkDates);checkDates();
  }
  if(table==='sections'){
   const programme=inputs.get('programme_id'),grade=inputs.get('grade_id');
   const filterGrades=()=>{const selected=grade.value;for(const option of Array.from(grade.options))if(option.value){const parent=choices.grade_id.find(g=>g.id===option.value);option.hidden=option.disabled=parent?.programme_id!==programme.value;}if(selected&&grade.selectedOptions[0]?.disabled)grade.value='';};
   programme.addEventListener('change',filterGrades);filterGrades();
  }
  if(table==='enrolments'){
   const programme=inputs.get('programme_id'),year=inputs.get('academic_year_id'),section=inputs.get('section_id');
   if(defaults.pastOnly&&year.options.length===2)year.selectedIndex=1;
   const start=inputs.get('effective_from'),end=inputs.get('effective_to');
   const guidance=element('span','',{class:'ui-field-hint',id:section.id+'-availability','aria-live':'polite'});
   section.closest('label').append(guidance);
   section.setAttribute('aria-describedby',[section.getAttribute('aria-describedby'),guidance.id].filter(Boolean).join(' '));
   /** A year change must never keep a programme from the previous section. */
   const syncProgramme=()=>{
    const selected=choices.section_id.find(choice=>choice.id===section.value);
    if(!row)programme.value=selected?.programme_id||'';
   };
   /** Preserve user-entered dates while keeping defaults within the selected year. */
   const billing=inputs.get('billable');
   let startEdited=Boolean(row),previousPast=false,liveBilling=billing.value;
   const syncEnd=()=>{end.min=start.value||start.min;};
   start.addEventListener('input',()=>{startEdited=true;syncEnd();});
   /** Only choose a section automatically when there is no ambiguity. */
   const filterSections=()=>{
    const selectedYear=choices.academic_year_id.find(item=>item.id===year.value);
    const available=choices.section_id.filter(item=>item.academic_year_id===year.value);
    const ids=new Set(available.map(item=>item.id));
    for(const option of section.options)if(option.value)option.hidden=option.disabled=!ids.has(option.value);
    if(!row&&!ids.has(section.value))section.value=available.length===1?available[0].id:'';
    if(!row)section.disabled=!available.length;
    guidance.textContent=!selectedYear?'Choose an academic year first.':!available.length
     ?'No active sections for this year. Choose another year or activate a section in Classes & sections.':'';
    start.min=selectedYear?.starts_on||'';
    start.max=end.max=selectedYear?.ends_on||'';
    const past=isPastYear(selectedYear);
    if(past){
     if(!previousPast)liveBilling=billing.value;
     billing.value='false';
     if(!row){start.value=start.min;end.value=end.max;}
     guidance.textContent=available.length?'Confirm both dates. Approval saves an ended enrolment without changing the current class or charging fees.':'Create a section for this past year in Classes & sections. Leave it in draft.';
    }else if(previousPast){
     billing.value=liveBilling;
     if(!row){startEdited=false;end.value='';}
    }
    previousPast=past;
    billing.disabled=end.required=past;
    if(selectedYear&&!past&&!startEdited){
     const today=schoolDay(schoolId);
     start.value=today<start.min?start.min:today>start.max?'':today;
    }
    syncEnd();
    syncProgramme();
   };
   if(!row)programme.closest('label')?.remove();
   year.addEventListener('change',filterSections);section.addEventListener('change',syncProgramme);filterSections();
  }
  if(table==='programmes')editor.append(element('p','Classes in this programme share one learning path.',{class:'note'}));
  if(table==='sections')editor.append(element('p','Activate the section for current enrolments. For a past year, leave it in draft.',{class:'note'}));
  if(row&&(table==='campuses'||table==='accounting_entities'))editor.append(element('p',table==='campuses'?'Moving a campus requires a separate reviewed migration.':'Changing currency requires a separate reviewed migration.',{class:'note'}));
  const contacts=table==='guardians'&&contactAllowed(action)?contactEditor(editor,element,button):null;
  /** Load only contacts this editor is authorised to check, and discard stale responses. */
  async function refreshExistingContacts(){
   if(!contacts||!row)return;
   const existing=[];let cursor=null;
   try{
    do{
     const page=await client.guardianContacts(tenantId,row.id,{limit:'100',...(cursor?{cursor}:{})});
     if(!current(n)||!contactAllowed(action))return;
     existing.push(...page.items);cursor=page.next_cursor;
    }while(cursor);
    contacts.setExisting(existing);
   }catch{if(current(n))contacts.setExisting([]);}
  }
  void refreshExistingContacts();
  if(table==='guardian_links')editor.append(element('p','Saving a link does not grant family access. An Organisation Admin can open the saved link and confirm the matching Parent account.',{class:'note'}));
  if(row&&table==='students')editor.append(element('p','School and student number are fixed once saved.',{class:'note'}));
  const save=actionButton({label:'Save',variant:'primary'}),cancel=actionButton({label:'Cancel',onClick:cancelEdit});
  save.type='submit';
  const returnSave=table==='students'&&row?actionButton({label:'Save and return to students'}):null;
  if(returnSave)returnSave.type='submit';
  const formActions=element('div',null,{class:'setup-form-actions'});formActions.append(save,...(returnSave?[returnSave]:[]),cancel);editor.append(formActions);
  let receipt=null;
  const calendarEdit=Boolean(row)&&['academic_years','terms'].includes(table);
  const conflicts=element('div'),unresolved=new Set();
  if(calendarEdit)formActions.before(conflicts);
  /** Keep edits only where the administrator changed the original field. */
  function reconcileCalendar(latest){
   conflicts.replaceChildren();unresolved.clear();
   const updated=[];
   for(const [key,input] of inputs){
    if(setupMeta[table].immutable.includes(key))continue;
    const original=String(row[key]??''),saved=String(latest[key]??''),mine=input.value;
    if(original===saved||mine===saved)continue;
    const label=input.getAttribute('aria-label')||key;
    if(mine===original){
     input.value=saved;input.dispatchEvent(new Event('input'));updated.push(label);continue;
    }
    unresolved.add(key);
    const box=element('fieldset');
    box.append(element('legend','Choose a value for '+label),element('p','Your edit — '+mine),element('p','Current saved value — '+saved));
    /** Keep save blocked until each overlapping edit is explicitly resolved. */
    function choose(value){
     input.value=value;input.dispatchEvent(new Event('input'));
     unresolved.delete(key);box.remove();save.disabled=unresolved.size>0;
     if(!unresolved.size)message.textContent='Changes reviewed. Check the dates and save when ready.';
     input.focus();
    }
    box.append(actionButton({label:'Keep my edit',ariaLabel:'Keep my edit for '+label,onClick:()=>choose(mine)}),
     actionButton({label:'Use saved value',ariaLabel:'Use saved value for '+label,onClick:()=>choose(saved)}));
    conflicts.append(box);
   }
   if(updated.length)conflicts.prepend(element('p','Updated from the current record — '+updated.join(', '),{role:'status'}));
   save.disabled=unresolved.size>0;
  }
  const reload=button('Reload current record',async()=>{
   if(busy||!row)return;
   busy=reload.disabled=save.disabled=true;
   try{
    const fresh=await client.setupView(tenantId,table,row.id);
    if(current(n))await formReload(fresh);
   }catch(e){if(current(n))showError(e);}
   finally{busy=reload.disabled=false;save.disabled=unresolved.size>0||calendarEdit&&!reload.hidden;}
  });
  reload.hidden=true;editor.append(reload);
  /** Re-read the version and reconcile calendar drafts before accepting another save. */
  async function formReload(fresh){
   if(calendarEdit){
    if(!editable(table,fresh.record)||setupMeta[table].immutable.some(key=>row[key]!==fresh.record[key])){
     content.replaceChildren();message.textContent='This calendar record can no longer be edited. Reopen the school calendar.';return;
    }
    reconcileCalendar(fresh.record);
   }
   if(academicSetup.includes(table)&&(!editable(table,fresh.record)||fresh.record.school_id!==schoolId||setupMeta[table].immutable.some(k=>row[k]!==fresh.record[k]))){content.replaceChildren();message.textContent='Current access or academic record status changed. This form has closed.';return;}
   if(table==='guardian_links'&&(!editable(table,fresh.record)||fresh.record.school_id!==schoolId)){content.replaceChildren();message.textContent='Current access or link status changed. This guardian link form has closed.';return;}
   // Reload the baseline/version while retaining the user's draft values.
   row=fresh.record;etag=fresh.etag;receipt=null;reload.hidden=true;message.textContent=!calendarEdit?'Current version loaded. Your draft is kept; review it before saving.':unresolved.size?'Current version loaded. Choose which edits to keep before saving.':'Current version loaded. Review your draft before saving.';
   await refreshExistingContacts();
  }
  editor.addEventListener('submit',async event=>{
   event.preventDefault();if(busy||!current(n)||unresolved.size||calendarEdit&&!reload.hidden)return;
   for(const [input,error] of timezoneErrors){
    let invalid=false;
    if(input.value){try{new Intl.DateTimeFormat('en',{timeZone:input.value});}catch(e){if(!(e instanceof RangeError))throw e;invalid=true;}}
    const text=invalid?'Enter a time zone recognised by your browser, such as Asia/Kolkata or UTC.':'';
    input.setCustomValidity(text);error.textContent=text;if(invalid)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');
   }
   if(table==='enrolments'&&!row&&inputs.get('academic_year_id').value&&!inputs.get('section_id').value&&inputs.get('section_id').disabled){
    message.textContent='Add a section for this year before saving. Current sections must be active.';
    inputs.get('academic_year_id').focus();return;
   }
   if(!editor.reportValidity()){
    // Name each invalid field in text so the error does not rely on the native bubble alone.
    const invalid=[...inputs].filter(([,input])=>!input.checkValidity()).map(([name])=>labels[name]||name);
    errorSummary.textContent=invalid.length?'Fix '+invalid.length+(invalid.length===1?' field':' fields')+': '+invalid.join(', ')+'.':'Complete the required fields before saving.';
    return;
   }
   errorSummary.textContent='';
   const body={};for(const [name,input] of inputs){if(action==='edit'&&setupMeta[table].immutable.includes(name))continue;const field=setupFields[table].find(f=>f.name===name);body[name]=input.value===''&&field.nullable?null:field.type==='integer'?Number(input.value):field.type==='boolean'?input.value==='true':input.value;}
   if(typeof body.address==='string')body.address=body.address.trim().replace(/[\r\n\t]+/g,' ')||null;
   if(action==='create'&&['campuses','programmes','grades','subjects'].includes(table)){
    const readable=String(body.name||'').normalize('NFKD').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'').toUpperCase();
    const prefix={campuses:'CAMPUS',programmes:'PROGRAMME',grades:'GRADE',subjects:'SUBJECT'}[table];
    body.code=(prefix+'-'+readable).slice(0,64);
   }
   if(table==='programmes'&&action==='create')body.parallel_allowed=false;
   if(table==='guardians'&&action==='create')body.contact_visibility='normal';
   const children=contacts?.values()||[];if(children.length)body.children={guardian_contacts:children};
   const resource=resourceFor(table,row||body,schoolId);
   if(!allowed(table,action,resource)){message.textContent='This action is outside your current scope.';return;}
   const fingerprint=JSON.stringify({body,id:row?.id||null,etag:etag||null});if(receipt?.fingerprint!==fingerprint)receipt={fingerprint,key:crypto.randomUUID()};
   busy=true;editor.setAttribute('aria-busy','true');save.disabled=true;if(returnSave)returnSave.disabled=true;cancel.disabled=true;reload.disabled=true;if(back)back.disabled=true;message.textContent='';
   try{
    // Refresh before sending; the backend checks authority again in its transaction.
    if(!await refreshContext(n))return;
     if(!allowed(table,action,resource)||children.length&&!contactAllowed(action)){if(['students','guardians','guardian_links',...academicSetup].includes(table))closePrivateForm(table);else message.textContent='Current access changed. Your draft has not been sent.';return;}
    const saved=await client.setupWrite(tenantId,table,action,body,{id:row?.id,etag,key:receipt.key});if(!current(n))return;
    const draft=table==='enrolments'&&!row&&saved.record?.id;
    let pending;
    if(returnSave&&event.submitter===returnSave)pending=backToList(table);
    else if(draft)pending=showRecord(table,draft);
    else if(table==='students'&&row)pending=showRecord(table,row.id);
    else pending=backToList(table);
    const savedRevision=revision;await pending;
    if(current(savedRevision))notify(table==='students'&&row?'Student updated.':table==='students'?'Student added as a Prospect. Choose Enrol to place them in a class.':table==='enrolments'&&!row?'Draft saved. Approval and application are still required.':'Saved.');
    }catch(error){if(current(n)){if((['students','guardians','guardian_links'].includes(table)||academicSetup.includes(table))&&[403,404].includes(error.status))closePrivateForm(table);else if(children.length&&error.code==='CONFLICT'){message.textContent='Check for duplicate contacts or a primary contact that already exists for the same kind and purpose.';await refreshExistingContacts();}else{showError(error,{saving:true});reload.hidden=error.status!==412;}}}
   finally{if(current(n)){busy=false;editor.removeAttribute('aria-busy');save.disabled=calendarEdit&&!reload.hidden;if(returnSave)returnSave.disabled=false;cancel.disabled=false;reload.disabled=false;if(back)back.disabled=false;}}
  });
 }
 /** Mirror the active placement permission check without enabling general edits. */
 function canEnableBilling(row){
  const scope=resourceFor('enrolments',row,row.school_id);
  return row.status==='active'&&row.billable===false&&allowed('enrolments','edit',scope)&&allowed('enrolments','apply',scope);
 }
 /** Confirm the exact enrolment before making it eligible for future charges. */
 function billingControl(row,etag,resolved,n,expanded){
  const box=element('section',null,{'aria-label':'Enrolment billing'});
  const confirmation=element('div'),key=crypto.randomUUID();
  const openButton=button('Make billable',()=>{confirmation.hidden=false;openButton.hidden=true;confirm.focus();});
  const cancel=button('Cancel',()=>{confirmation.hidden=true;openButton.hidden=false;openButton.focus();});
  const confirm=button('Confirm billing',async()=>{
   if(!current(n)||confirm.disabled)return;
   confirm.disabled=cancel.disabled=true;
   try{
    if(!await refreshContext(n))return;
    if(!canEnableBilling(row))throw {status:403};
    const saved=await client.setupWrite(tenantId,'enrolments','edit',{billable:true},{id:row.id,etag,key});
    if(!current(n))return;
    if(saved.record.billable!==true||saved.record.status!=='active')throw {status:412};
    notify('Enrolment is billable. No fees were charged.');
    await detail('enrolments',row.id);
   }catch(error){
    if(!current(n))return;
    if([401,403,404].includes(error.status)){clearLifecycle();content.replaceChildren();showError(error);return;}
    if([409,412,422].includes(error.status)){
     box.replaceChildren(element('p','The placement changed or is no longer eligible. Check the current enrolment before trying again.'),
      button('Reload current enrolment',()=>detail('enrolments',row.id)));
     return;
    }
    showError(error,{saving:true});confirm.disabled=cancel.disabled=false;
   }
  });
  confirmation.append(element('p','Make '+resolved.student_id+(resolved.studentNumber?' ('+resolved.studentNumber+')':'')+' billable at '+resolved.school_id+' for '+resolved.academic_year_id+'? This enables fee assignments without creating charges or changing the class.'),confirm,cancel);
  openButton.hidden=expanded;confirmation.hidden=!expanded;
  box.append(openButton,confirmation);content.append(box);
 }
 /** Load the latest record before showing any action selected from a list. */
 async function detail(table,id,confirmBilling=false){
  clearLifecycle();
  filterToolbar=null;
  const n=++revision;content.replaceChildren();content.setAttribute('aria-busy','true');message.textContent='';
  setSectionHeader(table);nav.hidden=table==='students';
  const back=actionButton({label:table==='students'?'Back to students':'Back to '+names[table].toLowerCase(),iconName:'ArrowLeft',variant:'quiet',className:'setup-back-link',onClick:()=>backToList(table)});
  content.append(back);
  try{
   if(!await refreshContext(n))return;
   const fresh=await client.setupView(tenantId,table,id);if(!current(n))return;
   const row=fresh.record,r=resourceFor(table,row,schoolId);
   // A school URL cannot act as an alternate path into a different parent.
   if(schoolId&&['campuses','academic_years','students','guardian_links','enrolments',...academicSetup].includes(table)&&row.school_id!==schoolId)throw{status:404};
   const references={school_id:'schools',academic_year_id:'academic_years',campus_id:'campuses',accounting_entity_id:'accounting_entities',...(academicSetup.includes(table)?{programme_id:'programmes',grade_id:'grades'}:{}),...(table==='guardian_links'?{student_id:'students',guardian_id:'guardians'}:{}),...(table==='enrolments'?{student_id:'students',programme_id:'programmes',section_id:'sections'}:{})},resolved={};
   for(const [field,target] of Object.entries(references))if(row[field]){
    // The school's name is already in the access context, so use it instead of a school read that is not needed for this view.
    if(['students','guardian_links','enrolments','academic_years',...academicSetup].includes(table)&&field==='school_id'){resolved[field]=context.schools.find(s=>s.id===row.school_id)?.name||'Restricted or unavailable';continue;}
    try{const reference=await client.setupView(tenantId,target,row[field]);if(!current(n))return;
     const parent=reference.record;if(schoolId&&['academic_year_id','campus_id'].includes(field)&&parent.school_id!==schoolId)throw{status:404};
     if(table==='guardian_links'&&['student_id','guardian_id'].includes(field)&&parent.legal_name===undefined)throw{status:403};
     resolved[field]=parent.preferred_name||parent.legal_name||parent.name||parent.label||'Restricted or unavailable';
     if(table==='enrolments'&&field==='student_id'&&parent.local_reference)resolved.studentNumber=parent.local_reference;
    }catch(error){if(error.status===401||table==='guardian_links'&&['student_id','guardian_id'].includes(field)&&[403,404].includes(error.status))throw error;if(schoolId&&['academic_year_id','campus_id'].includes(field)&&!(table==='enrolments'&&[403,404].includes(error.status)))throw error;resolved[field]='Restricted or unavailable';}
   }
   if(!current(n))return;
   content.removeAttribute('aria-busy');
   content.append(pageHeader({title:table==='guardian_links'?'Guardian link':row.preferred_name||row.legal_name||row.local_reference||row.name||row.label||row.charge_category||names[table],level:3,className:table==='students'?'student-identity-header':''}));
   if(table==='schools'&&row.id===id&&context.schools.some(item=>item.id===id))content.append(setupJourney(row));
   // Generated by GitHub Copilot - Nov-05-2026
   if(table==='students'){
    const identity=element('div',null,{class:'student-identity-meta'});
    if(row.local_reference!==undefined)identity.append(element('span','Roll / student number: '+(row.local_reference||'Not provided')));
    if(resolved.school_id)identity.append(element('span',resolved.school_id));
    if(row.status!==undefined)identity.append(statusBadge(row.status));
    content.querySelector('.student-identity-header').append(identity);
   }
   const values=element('dl',null,{class:'record-details'});
   const recordInfo=element('dl',null,{class:'record-details'});
   const timestampFields=['created_at','updated_at'];
   for(const field of [...setupMeta[table].readFields.filter(f=>!timestampFields.includes(f)),...setupMeta[table].readFields.filter(f=>timestampFields.includes(f))]){if(field==='id'||field==='tenant_id'||field==='scope_school_ids'||field==='version'||table==='guardian_links'&&['authority_evidence_id','verified_by_user_id'].includes(field)||table==='students'&&['photo_asset_id','merged_into_id'].includes(field))continue;const value=row[field];if(value===undefined)continue;
    let display=resolved[field]||(value===null||value===''?'Not provided':typeof value==='boolean'?value?'Yes':'No':String(value));
    if(timestampFields.includes(field)&&value){const date=new Date(value);display=Number.isNaN(date.getTime())?'Date unavailable':new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(date);}
    const target=table==='students'&&timestampFields.includes(field)?recordInfo:values;
    const description=element('dd');
    description.append(field==='status'&&value?statusBadge(value):String(display));
    target.append(element('dt',labels[field]||field.replaceAll('_',' ').replace(/^./,s=>s.toUpperCase())),description);
   }
   if(table==='students'&&editable(table,row)&&allowed(table,'edit',r))content.querySelector('.ui-page-header').append(actionButton({label:'Edit student',onClick:()=>edit(table,id)}));
   if(table!=='students')content.append(values);
   if(table==='enrolments'&&row.student_id&&allowed('students','view',{school_id:row.school_id}))
    content.append(actionButton({label:'Open student profile',onClick:()=>{
     activeTable='students';entries=renderNav();
     history.pushState({},'',routeFor('students',row.school_id)+'/'+row.student_id);
     detail('students',row.student_id);
    }}));
   focusStudentTask(table);
   if(table==='students')await appendStudentProfile(row,n,values,recordInfo);
   if(table==='academic_years'&&canList('terms',row.school_id))content.append(actionButton({label:'View terms for this year',onClick:()=>open('terms',row.school_id,{yearId:row.id})}));
   if(table==='enrolments'){
    if(row.status==='ended'&&setupAllowed(context,table,'edit',r)){
     const archive=element('section');content.append(archive);
     mountSchoolHistory(archive,(body,verifyRevision)=>client.schoolHistory(tenantId,id,body,verifyRevision),row,resolved,()=>current(n));
    }
    if(canEnableBilling(row)&&resolved.student_id&&resolved.student_id!=='Restricted or unavailable')billingControl(row,fresh.etag,resolved,n,confirmBilling);
    const actions=['approve','apply','end'].filter(a=>(a==='approve'?row.status==='draft':a==='apply'?row.status==='approved':['scheduled','active'].includes(row.status))&&setupAllowed(context,table,a,r));
    if(actions.length){
     const controls=element('section',null,{'aria-label':'Enrolment lifecycle'});content.append(controls);
     lifecycleDisposer=mountEnrolmentLifecycle({root:controls,client,tenantId,record:row,calendarTimezone:context.schools.find(item=>item.id===row.school_id)?.timezone,actions,isCurrent:()=>current(n),onSessionEnded,onChanged:()=>detail(table,id),onAccessLost:()=>{if(current(n)){clearLifecycle();content.replaceChildren();message.textContent='Current enrolment access or source changed. Private entries have been cleared.';}},authorize:async action=>{
      if(!await refreshContext(n))throw{status:404};
      const updated=await client.setupView(tenantId,table,id);
      if(!current(n)||updated.record.school_id!==row.school_id||!setupAllowed(context,table,action||'view',resourceFor(table,updated.record,schoolId)))throw{status:404};
      return updated.record;
     }});
    }
   }
   if(table==='guardian_links'&&row.student_id&&row.guardian_id&&['mfa','strong'].includes(context.auth_level)){
    const actions=['activate','restrict','revoke'].filter(a=>(a==='activate'?row.status==='verified':a==='restrict'?['verified','active'].includes(row.status):['pending','verified','active','restricted'].includes(row.status))&&setupAllowed(context,table,a,r,true)&&context.bindings.some(b=>b.scope_kind==='organisation'&&b.permission_keys.includes('guardian_links.'+a)));
    if(actions.length){const controls=element('section',null,{'aria-label':'Guardian link lifecycle'});content.append(controls);mountLinkLifecycle({root:controls,client,tenantId,record:row,actions,isCurrent:()=>current(n),onSessionEnded,onChanged:()=>detail(table,id),onAccessLost:()=>{if(current(n)){content.replaceChildren();message.textContent='Current access changed. Reopen this record to continue.';}}});}
   }
   if(table==='guardian_links'&&row.status==='pending'&&row.student_id&&row.guardian_id&&['mfa','strong'].includes(context.auth_level)&&setupAllowed(context,table,'verify',r,true)){
    const section=element('section',null,{'aria-label':'Restricted guardian-link evidence'});content.append(section);
    mountEvidence({root:section,client,tenantId,ownerId:row.id,ownerVersion:row.version,isCurrent:()=>current(n),onSessionEnded,onAccessLost:()=>{if(current(n)){content.replaceChildren();message.textContent='Current access or evidence source changed. Reopen this record to continue.';}}});
    const review=element('section',null,{'aria-label':'Independent guardian-link verification'});content.append(review);
    mountGuardianReview({root:review,client,tenantId,ownerId:row.id,ownerVersion:row.version,isCurrent:()=>current(n),onSessionEnded,onVerified:()=>detail(table,id),onAccessLost:()=>{if(current(n)){review.replaceChildren();review.textContent='Independent verification is unavailable for your current access.';}}});
   }
   if(table==='guardian_links'&&row.student_id&&row.guardian_id&&context.bindings.some(b=>b.role_key==='owner'&&b.scope_kind==='organisation')&&['pending','verified','active'].includes(row.status)){
    const adminApproval=element('section',null,{'aria-label':'Organisation Admin relationship confirmation'});content.append(adminApproval);
    mountAdminParentRelationship({root:adminApproval,client,tenantId,link:row,isCurrent:()=>current(n),onChanged:()=>detail(table,id),onSessionEnded,onAccessLost:()=>{if(current(n)){adminApproval.remove();message.textContent='Parent relationship confirmation is unavailable with your current access.';}}});
   }
   if(table==='guardian_links'&&row.status!=='pending'&&row.student_id&&row.guardian_id&&['mfa','strong'].includes(context.auth_level)&&context.bindings.some(b=>b.scope_kind==='organisation'&&['guardian_access_grants.view','guardian_access_grants.view.restricted','guardians.view.account','guardian_links.view.personal'].every(k=>b.permission_keys.includes(k)))){
    const access=element('section',null,{'aria-label':'Guardian family access'});content.append(access);mountGuardianPurposes({root:access,client,tenantId,linkId:row.id,isCurrent:()=>current(n),onSessionEnded,onAccessLost:()=>{if(current(n)){content.replaceChildren();message.textContent='Current family access authority changed. Reopen this record to continue.';}}});
   }
   if(table==='guardians'){
    if((context.schools||[]).length&&context.bindings.some(b=>b.scope_kind==='organisation'&&['tenant_memberships.create','tenant_memberships.view'].every(k=>b.permission_keys.includes(k)))&&!(context.scope_denials||[]).some(b=>b.scope_kind==='organisation'&&b.permission_keys.some(k=>['tenant_memberships.create','tenant_memberships.view'].includes(k)))){
     const parentLogin=element('section',null,{'aria-label':'Parent login'});content.append(parentLogin);
     lifecycleDisposer=mountParentLogin({root:parentLogin,client,tenantId,guardian:row,schools:context.schools,isCurrent:()=>current(n),onSessionEnded,onAccessLost:()=>{if(current(n)){parentLogin.replaceChildren();message.textContent='Parent login access changed. Reopen this guardian to continue.';}}});
    }
    const section=element('section',null,{'aria-label':'Guardian contact details'});
    section.append(pageHeader({title:'Contact details',level:4}));
    const overview=element('div',null,{class:'guardian-overview'});
    values.replaceWith(overview);
    overview.append(values,section);
    const invitationContacts=[];let cursor=null,count=0;do{const data=await client.guardianContacts(tenantId,id,{limit:'100',...(cursor?{cursor}:{})});if(!current(n))return;for(const contact of data.items){if(contact.value&&contact.verified_at)invitationContacts.push(contact);count++;section.append(element('p',(contact.value||'Restricted contact details')+' · '+contact.kind+' · '+contact.purpose+(contact.verified_at?' · Verified':' · Awaiting verification')));
     if(contact.value&&!contact.verified_at&&contact.channel_allowed===false&&['mfa','strong'].includes(context.auth_level)&&setupAllowed(context,'guardians','verify-contact',{},true)&&context.bindings.some(b=>b.scope_kind==='organisation'&&b.permission_keys.includes('guardian_contacts.view.personal'))){
      const controls=element('section',null,{'aria-label':'Contact evidence and verification'});section.append(controls);const open=button('Review contact evidence',()=>{
       open.disabled=true;const upload=element('section'),review=element('section');controls.append(upload,review);const accessLost=()=>{if(current(n)){controls.replaceChildren();controls.textContent='Contact evidence review is unavailable for your current access.';}};
       mountEvidence({root:upload,client,tenantId,ownerId:contact.id,ownerVersion:contact.version,ownerType:'guardian_contacts',isCurrent:()=>current(n),onSessionEnded,onAccessLost:accessLost});
       const contactClient={...client,guardianEvidence:(_tenant,_owner,options)=>client.contactEvidence(tenantId,id,contact.id,options),verifyGuardianLink:(_tenant,_owner,body,options)=>client.verifyContact(tenantId,id,{reason:body.reason,guardian_contact_id:contact.id,verification_evidence_id:body.evidence_object_id},options)};
       mountGuardianReview({root:review,client:contactClient,tenantId,ownerId:contact.id,ownerVersion:contact.version,subject:'contact',isCurrent:()=>current(n),onSessionEnded,onAccessLost:()=>{if(current(n)){review.replaceChildren();review.textContent='An independent authorized reviewer must decide this contact.';}},onVerified:()=>detail(table,id)});
      });controls.append(open);
     }
}cursor=data.next_cursor;if(count>1000)throw Error('Contact bound');}while(cursor);if(!count)section.append(emptyState({title:'No contact details collected',description:'Verified or pending guardian contact details will appear here.',level:5}));
    if(['mfa','strong'].includes(context.auth_level)&&setupAllowed(context,'guardians','revoke-account',{},true)&&context.bindings.some(b=>b.scope_kind==='organisation'&&['guardians.revoke-account','guardians.view.account','guardian_contacts.view.personal'].every(k=>b.permission_keys.includes(k)))){const revocations=element('section',null,{'aria-label':'Guardian account revocation'});content.append(revocations);mountAccountRevocation({root:revocations,client,tenantId,guardian:row,isCurrent:()=>current(n),onSessionEnded,onAccessLost:()=>{if(current(n)){content.replaceChildren();message.textContent='Current account authority changed. Reopen this record to continue.';}}});}
    if(['mfa','strong'].includes(context.auth_level)&&setupAllowed(context,'guardians','bind-account',{},true)&&context.bindings.some(b=>b.scope_kind==='organisation'&&['guardians.bind-account','guardians.view.account','guardian_contacts.view.personal'].every(k=>b.permission_keys.includes(k)))){const identities=element('section',null,{'aria-label':'Independent account identity review'});content.append(identities);mountAccountBinding({root:identities,client,tenantId,guardian:row,isCurrent:()=>current(n),onSessionEnded,onAccessLost:()=>{if(current(n)){content.replaceChildren();message.textContent='Current account review authority changed. Reopen this record to continue.';}}});}
    if(['mfa','strong'].includes(context.auth_level)&&setupAllowed(context,'guardians','account-invite',{},true)&&context.bindings.some(b=>b.scope_kind==='organisation'&&b.permission_keys.includes('guardian_contacts.view.personal'))){const invitations=element('section',null,{'aria-label':'Guardian account invitations'});content.append(invitations);mountAccountInvitations({root:invitations,client,tenantId,guardian:row,contacts:invitationContacts,isCurrent:()=>current(n),onSessionEnded,onAccessLost:()=>{if(current(n)){content.replaceChildren();message.textContent='Current invitation access changed. Reopen this record to continue.';}}});}
   }
   if(table!=='students'&&editable(table,row)&&allowed(table,'edit',r))content.append(button('Edit record',()=>edit(table,id)));
   if(row.status==='draft'&&canActivate(table,r))content.append(button('Activate record',()=>activationForm(table,row,fresh.etag)));
   if(table==='schools'&&['active','suspended'].includes(row.status)&&allowed(table,'activate',r))content.append(button(row.status==='active'?'Deactivate school':'Reactivate school',()=>toggleSchoolStatus(row,fresh.etag)));
   if(table==='students'&&row.school_id&&context.bindings.some(b=>b.scope_kind==='organisation'&&b.role_key==='owner'&&b.max_amount===null&&b.currency===null&&b.permission_keys.includes('notices.create')))content.append(studentNoticeSection(row));
   message.textContent='';
  }catch(error){if(current(n)){content.removeAttribute('aria-busy');content.replaceChildren(back);showError(error);content.append(button('Retry loading',()=>detail(table,id)));}}
 }
 /** Keep the selected school and student when starting an enrolment from either entry point. */
 function startEnrolment(student,pastOnly=false){
  activeTable='enrolments';entries=renderNav();
  history.pushState({},'',routeFor('enrolments',schoolId)+'/new?student_id='+encodeURIComponent(student.id));
  form('enrolments',undefined,undefined,{student_id:student.id,pastOnly});
 }
 /** Append the authorized student's profile and keep each data domain independently recoverable. */
 async function appendStudentProfile(student,n,details,recordInfo){
  const id=student.id;
  const section=element('section',null,{class:'student-profile-summary','aria-label':'Student profile summary'});
  const guardianPanel=element('section',null,{'aria-label':'Student guardians'}),academicPanel=element('section',null,{'aria-label':'Academic and attendance records'}),feePanel=element('section',null,{'aria-label':'Fee statement'});
  // Generated by GitHub Copilot - Nov-05-2026
  const overview=element('section',null,{'aria-label':'Student overview'});
  const placement=element('p','View class placement history under academics and attendance.',{class:'student-placement-summary',role:'status'});
  overview.append(pageHeader({title:'Overview',description:'Student details and the next steps for this school record.',level:4}),placement);
  const snapshot=element('div',null,{class:'student-snapshot','aria-label':'Student dashboard',role:'group'});
  let openMetric;
  const subjects=element('div',null,{class:'student-next-steps'});
  const metrics={};
  for(const [key,label,target] of [
   ['attendance','Attendance','academics'],['marks','Average mark','academics'],
   ['family','Guardian links','family'],['balance','Outstanding','fees']
  ]){
   const button=element('button',null,{type:'button'});
   metrics[key]=element('strong','Loading…');
   button.append(element('span',label),metrics[key]);
   button.addEventListener('click',()=>{
    selectProfileView(target,true);
    if(target==='academics')openMetric?.(key==='marks'?'results':'attendance');
   });
   snapshot.append(button);
  }
  const nextSteps=element('div',null,{class:'student-next-steps'});
  const placementActions=element('div',null,{class:'student-next-steps'});
  if(student.status==='prospect'&&allowed('enrolments','create',{school_id:student.school_id}))
   nextSteps.append(actionButton({label:'Enrol this student',onClick:()=>startEnrolment(student)}));
  if(['active','inactive'].includes(student.status)&&allowed('enrolments','create',{school_id:student.school_id}))
   nextSteps.append(actionButton({label:'Add a past enrolment',onClick:()=>startEnrolment(student,true)}));
  if(canList('enrolments',student.school_id))nextSteps.append(actionButton({label:'Manage placements',onClick:()=>open('enrolments',student.school_id)}));
  overview.append(placementActions,snapshot,element('p','All years · Select a summary to explore details. Marks include published scores only.',{class:'note'}),subjects,nextSteps,details);
  if(recordInfo.childElementCount){
   const disclosure=element('details',null,{class:'student-record-information'});
   disclosure.append(element('summary','Record information'),recordInfo);overview.append(disclosure);
  }
  const views=new Map([['overview',overview],['academics',academicPanel],['family',guardianPanel],['fees',feePanel]]);
  const labels={overview:'Overview',academics:'Academics and attendance',family:'Family',fees:'Fees and payments'};
  const selector=tabBar({label:'Student profile sections',items:[...views.keys()].map(value=>({value,label:labels[value]})),selected:'overview',onChange:selectProfileView});
  for(const [key,panel] of views){
   panel.id='student-profile-'+key+'-'+id;panel.tabIndex=0;panel.hidden=key!=='overview';
   if(key!=='overview')panel.setAttribute('aria-busy','true');
  }
  selector.buttons.forEach((button,index)=>button.setAttribute('aria-controls',[...views.values()][index].id));
  // Generated by GitHub Copilot - Nov-05-2026
  /** Switch local sections without refetching data or losing report filters; shared controls support keyboard navigation. */
  function selectProfileView(key,focus=false){
   for(const [value,panel] of views)panel.hidden=value!==key;
   selector.select(key);
   if(focus)views.get(key).focus();
  }
  const toolbar=element('div',null,{class:'student-profile-toolbar'});
  toolbar.append(selector.element,actionButton({label:'Refresh profile',variant:'quiet',onClick:()=>loadProfile()}));
  section.append(toolbar,...views.values());content.append(section);
  // Generated by GitHub Copilot - Nov-05-2026
  /** Resolve only guardian links and parent fields released by the existing registry owners. */
  async function loadGuardians(signal){
   const links=[];let cursor=null,pages=0;
   do{
    const page=await client.setupList(tenantId,'guardian_links',{school_id:student.school_id,limit:'100',...(cursor?{cursor}:{})},{signal});
    if(!current(n)||signal.aborted)return null;
    links.push(...page.items);cursor=page.next_cursor;
    if(++pages>10&&cursor)throw Error('Guardian relationship list exceeds the supported report limit');
   }while(cursor);
   const selected=links.filter(link=>link.student_id===id);
   const parents=new Map();
   for(const link of selected)if(link.guardian_id&&!parents.has(link.guardian_id)){
    try{
     const value=await client.setupView(tenantId,'guardians',link.guardian_id);
     if(!current(n)||signal.aborted)return null;
     parents.set(link.guardian_id,value.record);
    }catch(error){if(![403,404].includes(error.status))throw error;parents.set(link.guardian_id,null);}
   }
   return{links:selected,parents,restricted:links.some(link=>!link.student_id)};
  }
  // Generated by GitHub Copilot - Nov-05-2026
  /** Keep relationship status explicit: a pending relationship is not a family-access grant. */
  function renderGuardians(data){
   metrics.family.textContent=data.restricted&&!data.links.length?'Restricted':String(data.links.length);
   guardianPanel.replaceChildren(pageHeader({title:'Guardians and family',level:5}));
   if(!data.links.length)guardianPanel.append(element('p',data.restricted?'Some relationship details are restricted with your current access.':'No guardian relationships are recorded for this student.',{role:'status'}));
   else{
    guardianPanel.append(dataTable('Student guardian relationships',['Guardian','Relationship','Status','Effective dates'],data.links.map(link=>{
     const guardian=data.parents.get(link.guardian_id);
     return[guardian?.preferred_name||guardian?.legal_name||'Name restricted with current access',link.relationship,link.status,(link.effective_from?dateLabel(link.effective_from):'Not set')+' – '+(link.effective_to?dateLabel(link.effective_to):'No end date')];
    }),{rowHeader:true}));
   }
   guardianPanel.append(element('p','Relationship status does not by itself grant guardian portal access.'));
  }
  /** Explain an unavailable domain and offer retry only for transient failures. */
  function showProfileFailure(panel,label,error,retry){
   panel.replaceChildren(pageHeader({title:label,level:5}));
   const denied=[403,404].includes(error?.status),copy=denied?label+' are unavailable with your current access.':label+' could not be loaded because the service is temporarily unavailable.';
   panel.append(element('p',copy,{role:'status','aria-live':'polite'}));
   if(!denied)panel.append(actionButton({label:'Retry '+label.toLowerCase(),onClick:retry}));
  }
  /** Render only the academic fields authorized by the current backend response. */
  function renderJourney(value){
   const journey=value.record||value;
   const summary=summarizeStudentReport(selectStudentReport(journey));
   metrics.attendance.textContent=journey.attendance_available===false?'Unavailable':summary.attendance===null?'No records':summary.attendance+'%';
   metrics.marks.textContent=journey.academics_available===false?'Unavailable':summary.average===null?'No scores':summary.average+'%';
   openMetric=renderStudentReport(academicPanel,journey);
   subjects.replaceChildren();
   const scored=(journey.overall?.subjects||[]).filter(item=>item.subject_name&&Number.isFinite(item.average_percent));
   if(scored.length){
    subjects.append(element('strong','Subject averages'));
    const more=element('details');
    more.append(element('summary','More subjects ('+(scored.length-4)+')'));
    for(const [index,item] of scored.sort((a,b)=>a.average_percent-b.average_percent).entries()){
     const support=item.average_percent<journey.overall.thresholds?.support_percent;
     const label=item.subject_name+' '+item.average_percent+'%'+(support?' · Needs support':'');
     const target=index<4?subjects:more;
     target.append(actionButton({label,onClick:()=>{
      selectProfileView('academics',true);
      openMetric('results',item.subject_name);
     }}));
    }
    if(scored.length>4)subjects.append(more);
   }
   snapshot.after(archivedReport(journey.years||[]));
   const active=(journey.years||[]).filter(year=>year.status==='active');
   placementActions.replaceChildren();
   for(const year of journey.years||[]){
    if(!['active','ended'].includes(year.status))continue;
    if(year.school_id!==student.school_id||!year.enrolment_id||!allowed('enrolments','view',resourceFor('enrolments',year,student.school_id)))continue;
    placementActions.append(actionButton({label:(year.status==='ended'?'Past placement · ':'Open placement · ')+schoolClassLabel(year.grade_name,year.section_name)+' · '+year.academic_year_label,onClick:()=>{
     activeTable='enrolments';entries=renderNav();
     history.pushState({},'',routeFor('enrolments',student.school_id)+'/'+year.enrolment_id);
     detail('enrolments',year.enrolment_id);
    }}));
   }
   placement.textContent=active.length?'Active class placements: '+active.map(year=>schoolClassLabel(year.grade_name,year.section_name)+' · '+(year.academic_year_label||'Academic year unavailable')).join('; '):(journey.years||[]).length?'No active class placement in the available history. Open academics and attendance to view previous placements.':'No class placement is recorded in the available history.';
  }
  /** Fetch only the selected profile domain and discard stale responses after navigation or retry. */
  async function loadProfile({academics=true,fees=true,guardians=true}={}){
   profileAbort?.abort();const controller=new AbortController();profileAbort=controller;
   if(academics){
    overview.querySelector('[aria-label="Historical records"]')?.remove();
    academicPanel.setAttribute('aria-busy','true');
   }
   if(fees)feePanel.setAttribute('aria-busy','true');if(guardians)guardianPanel.setAttribute('aria-busy','true');
   const requests=[];
   if(academics)requests.push(['academics',()=>client.phase1View(tenantId,'student-journeys',id,{signal:controller.signal})]);
   if(fees)requests.push(['fees',()=>client.feeStatement(tenantId,id,{signal:controller.signal})]);
   if(guardians)requests.push(['guardians',()=>loadGuardians(controller.signal)]);
   const results=await Promise.all(requests.map(async([domain,load])=>[domain,await Promise.resolve().then(load).then(value=>({status:'fulfilled',value}),error=>({status:'rejected',error}))]));
   if(!current(n)||profileAbort!==controller)return;
   if(results.some(([,result])=>result.status==='rejected'&&result.error?.status===401)){
    profileAbort=null;controller.abort();content.replaceChildren();onSessionEnded();return;
   }
   for(const [domain,result] of results){
    if(result.status==='rejected'){
     for(const key of domain==='academics'?['attendance','marks']:[domain==='fees'?'balance':'family'])metrics[key].textContent='Unavailable';
     const panel=domain==='academics'?academicPanel:domain==='guardians'?guardianPanel:feePanel,label=domain==='academics'?'Academic data':domain==='guardians'?'Guardian details':'Fee data';
     panel.removeAttribute('aria-busy');showProfileFailure(panel,label,result.error,()=>loadProfile({academics:domain==='academics',fees:domain==='fees',guardians:domain==='guardians'}));if(domain==='academics'){placementActions.replaceChildren();subjects.replaceChildren();openMetric=null;}if(domain==='academics')placement.textContent='Class placement details are unavailable. Open academics and attendance for access or retry guidance.';continue;
    }
    if(domain==='guardians'){guardianPanel.removeAttribute('aria-busy');if(result.value)renderGuardians(result.value);continue;}
    if(domain==='academics'){academicPanel.removeAttribute('aria-busy');renderJourney(result.value);continue;}
    const feesData=result.value.record||result.value;feePanel.replaceChildren(pageHeader({title:'Fee statement',level:5}));
    feePanel.removeAttribute('aria-busy');
    metrics.balance.textContent=feesData.currency_totals.map(total=>total.currency+' '+total.outstanding+(total.credit?' · Credit '+total.credit:'')).join(' · ')||'No charges';
    for(const total of feesData.currency_totals){
     const summary=element('div',null,{class:'student-fee-summary'});
     summary.append(element('strong',total.currency),element('span','Total '+total.amount),element('span','Paid '+total.paid),element('span','Outstanding '+total.outstanding));
     if(total.credit)summary.append(element('strong','Credit '+total.currency+' '+total.credit));
     if(total.refunded)summary.append(element('span','Refunded '+total.currency+' '+total.refunded));
     feePanel.append(summary);
    }
    feePanel.append(adjustmentReceipts(feesData));
    if(feesData.charges_truncated)feePanel.append(element('p','Showing up to 500 charges, with outstanding charges prioritised. Balances include all charges.',{class:'note'}));
    feePanel.append(element('p','School-wide fee statement for this student. Academic report filters do not change financial records.'));
    if(feesData.charges?.length){
     feePanel.append(searchableTable('Student charges',['Description','Period','Due date','Currency','Amount','Paid','Outstanding','Status'],feesData.charges.map(charge=>[charge.description,charge.period_label||'—',dateLabel(charge.due_on),charge.currency,charge.amount,charge.paid,charge.outstanding,charge.state]),{rowHeader:true}));
    }else feePanel.append(element('p','No charges are recorded for this student.'));
    if(feesData.payments===null)feePanel.append(element('p','Payment receipt details are unavailable with your current access.'));
    else if(feesData.payments?.length){
     feePanel.append(searchableTable('Student payment history',['Receipt','Date','Method','Currency','Amount','Status'],feesData.payments.map(payment=>[payment.receipt_number,dateLabel(payment.received_on),payment.method,payment.currency,payment.amount,payment.status]),{rowHeader:true}));
    }else feePanel.append(element('p','No payments are recorded for this student.'));
   }
   if(profileAbort===controller)profileAbort=null;
  }
  await loadProfile();
 }
 /** Use the same preselected year from the list and activation checks. */
 function addYearTerm(parent,id){
  activeTable='terms';entries=renderNav();
  history.pushState({},'',routeFor('terms',parent)+'/new?academic_year_id='+encodeURIComponent(id));
  form('terms',undefined,undefined,{academic_year_id:id});
 }
 /** Keep activation separate from edits and review the current term dates before submission. */
 async function activationForm(table,row,etag){
  clearLifecycle();
  const n=++revision;content.replaceChildren();message.textContent='';
  const editor=element('form',null,{'aria-label':'Activate '+names[table]}),reason=element('textarea',null,{required:'required',maxLength:1000,'aria-label':'Reason for activation'}),on=element('input',null,{type:'date','aria-label':'Activation date'});
  const reasonLabel=element('label','Reason for activation'),dateLabel=element('label','Activation date');reasonLabel.append(reason);dateLabel.append(on);
  const submit=element('button','Confirm activation',{type:'submit'}),cancel=button('Cancel',()=>backToList(table)),reload=button('Reload current record',async()=>{try{const fresh=await client.setupView(tenantId,table,row.id);if(current(n)){row=fresh.record;etag=fresh.etag;receipt=null;await checkCalendar();if(!current(n))return;reload.hidden=true;message.textContent='Current version loaded. Your entries are kept; review before confirming.';}}catch(e){if(current(n))showError(e);}});reload.hidden=true;
  const immediate=['terms','sections'].includes(table);
  if(immediate){
   editor.append(element('p','Check the record before activating it. The school and academic year must be active. You cannot edit this record after activation.'),submit,cancel,reload);
  }else editor.append(reasonLabel,dateLabel,element('p','Leave the date blank to activate today. Future activation completes after its checks run.',{class:'note'}),submit,cancel,reload);content.append(pageHeader({title:'Activate '+(row.name||row.label),level:3}),editor);
  const checks=element('section',null,{'aria-label':'Calendar checks','aria-live':'polite'});
  let blocked=false;
  /** Preview the selected calendar without assuming the tenant's minimum term count. */
  async function checkCalendar(){
   if(!['academic_years','terms'].includes(table))return;
   editor.prepend(checks);
   checks.replaceChildren(element('p',row.starts_on+' – '+row.ends_on));
   blocked=true;submit.disabled=true;
   try{
    if(table==='terms'){
     if(!allowed('academic_years','view',{school_id:schoolId})){blocked=false;return;}
     const {record:year}=await client.setupView(tenantId,'academic_years',row.academic_year_id);
     if(!current(n))return;
     blocked=year.status!=='active';
     checks.append(element('p',year.label+(blocked?' must be active first.':' is active.')));
     if(blocked&&canList('academic_years',schoolId))checks.append(button('Manage academic years',()=>open('academic_years',schoolId)));
     return;
    }
    on.min=schoolDay(schoolId);
    on.max=[row.ends_on,shiftCalendarDate(on.min,365)].sort()[0];
    blocked=row.ends_on<on.min;
    if(blocked)checks.append(element('p','This year has ended. Leave it in draft and add sections to record past enrolments.'));
    if(!canList('terms',schoolId)){checks.append(element('p','An administrator with term access must verify the draft terms.'));return;}
    blocked=true;
    const page=await client.setupList(tenantId,'terms',{school_id:schoolId,academic_year_id:row.id,limit:'100'});
    if(!current(n))return;
    const terms=page.items.sort((a,b)=>a.starts_on.localeCompare(b.starts_on));
    const invalid=terms.filter(t=>t.status!=='draft'||t.starts_on<row.starts_on||t.ends_on>row.ends_on||t.ends_on<t.starts_on);
    blocked=row.ends_on<on.min||!terms.length||!!page.next_cursor||!!invalid.length;
    checks.append(element('p',!terms.length?'Add a draft term before activating this year.':page.next_cursor?'A year can have at most 100 terms.':terms.length+(terms.length===1?' term':' terms')+' to check against the school activation policy.'));
    const list=element('ul');
    for(const [i,t] of terms.entries())list.append(element('li',t.name+' · '+t.starts_on+' – '+t.ends_on+(invalid.includes(t)?' · Must be a draft within the year.':i&&t.starts_on<=terms[i-1].ends_on?' · Check overlap with the previous term.':'')));
    if(terms.length)checks.append(list);
    if(terms.length<100&&allowed('terms','create',{school_id:schoolId}))checks.append(button('Add term to this year',()=>addYearTerm(schoolId,row.id)));
    checks.append(button('Manage terms for this year',()=>open('terms',schoolId,{yearId:row.id})));
   }catch{
    blocked=row.ends_on<schoolDay(schoolId);
    checks.append(element('p','Calendar preview unavailable. Confirmation will still check the prerequisites.'),button('Retry calendar checks',checkCalendar));
   }finally{if(current(n))submit.disabled=blocked||busy;}
  }
  let receipt=null,busy=false;
  void checkCalendar();
  editor.addEventListener('submit',async event=>{
   event.preventDefault();if(blocked||busy||!current(n)||!editor.reportValidity())return;
   const body={reason:reason.value,...(on.value?{effective_on:on.value}:{})},fingerprint=JSON.stringify({body,id:row.id,etag});if(receipt?.fingerprint!==fingerprint)receipt={fingerprint,key:crypto.randomUUID()};
   busy=true;editor.setAttribute('aria-busy','true');submit.disabled=cancel.disabled=reload.disabled=true;message.textContent='';
   try{
    if(!await refreshContext(n))return;if(row.status!=='draft'||!canActivate(table,resourceFor(table,row,schoolId))){message.textContent='Current access or record status changed. Your entries have not been sent.';return;}
    const result=immediate
     ?await client.setupWrite(tenantId,table,'edit',{activate:true},{id:row.id,etag,key:receipt.key})
     :await client.activate(tenantId,table,row.id,body,{etag,key:receipt.key});if(!current(n))return;
    const pending=backToList(table),next=revision;await pending;if(!current(next))return;
    message.textContent=result.jobId?'Activation scheduled. The record stays in preparation until the operation completes.':'';notify(result.jobId?'Activation scheduled.':'Activation completed.');
    if(!result.jobId&&table==='academic_years'&&canList('terms',schoolId)){
     message.textContent='Year activated. Activate its terms next.';
     message.append(button('Review terms for '+row.label,()=>open('terms',schoolId,{yearId:row.id})));
    }
    if(result.jobId){const check=button('Check activation status',async()=>{try{const task=await client.jobStatus(tenantId,result.jobId);if(!current(next))return;message.textContent=task.record.status==='completed'?'Activation completed. Refresh the records to see the current status.':task.record.status==='failed'?'Activation did not complete. Review the prerequisites and try again.':'Activation is scheduled or in progress.';content.querySelector('[data-retry-activation]')?.remove();if(task.record.status==='failed'&&context.permission_keys.includes('job.retry')){const retryKey=crypto.randomUUID(),again=button('Retry activation',async()=>{again.disabled=true;try{await client.jobRetry(tenantId,result.jobId,{etag:task.etag,key:retryKey});if(current(next)){message.textContent='Activation retry accepted. Check its status for completion.';again.remove();}}catch(e){if(current(next)){showError(e);again.disabled=false;}}});again.dataset.retryActivation='true';content.append(again);}}catch(e){if(current(next))showError(e);}});content.append(check);}
   }catch(e){if(current(n)){showError(e,{saving:true});reload.hidden=e.status!==412;if(immediate&&e.code==='PREREQUISITES_NOT_MET')message.textContent='Activate the school and academic year first.';else if(table==='academic_years'&&e.code==='POLICY_NOT_APPROVED')message.textContent='An approved calendar activation policy is required before this academic year can be activated.';else if(table==='academic_years'&&e.code==='PREREQUISITES_NOT_MET')message.textContent='This year needs its required draft terms within the year dates before activation.';else if(['POLICY_NOT_APPROVED','POLICY_CHANGED','PREREQUISITES_NOT_MET'].includes(e.code))message.textContent='Activation prerequisites or approvals are incomplete. Contact your administrator.';if(e.code==='COMMAND_PENDING')message.textContent='An activation is already scheduled for this record.';if(e.code==='SCHEDULER_NOT_CONFIGURED')message.textContent='Scheduled activation is currently unavailable. Contact your administrator.';}}
   finally{if(current(n)){busy=false;editor.removeAttribute('aria-busy');submit.disabled=cancel.disabled=reload.disabled=false;}}
  });
 }
// Generated by GitHub Copilot - Oct-28-2026
 /** Toggle a school between active and suspended using the reversible status command; reloads the detail on success. */
 async function toggleSchoolStatus(row,etag){
  const n=revision,next=row.status==='active'?'suspended':'active';message.textContent='';
  try{await client.schoolStatus(tenantId,row.id,{status:next},{etag,key:crypto.randomUUID()});if(!current(n))return;notify(next==='active'?'School reactivated.':'School deactivated.');await detail('schools',row.id);}
  catch(e){if(current(n))showError(e);}
 }
 // Generated by GitHub Copilot - Oct-23-2026
 /** Admin notice form for one student; the server alone picks recipients from confirmed, active parent links. */
 function studentNoticeSection(row){
  let attempt=null;
  const section=element('section',null,{'aria-label':'Send notice to parents'});
  const purposeId=`notice-purpose-${row.id}`,titleId=`notice-title-${row.id}`,bodyId=`notice-body-${row.id}`;
  const purpose=element('select',null,{id:purposeId});
  purpose.append(element('option','Fee reminder',{value:'transaction'}),element('option','Report or academic update',{value:'academic'}));
  const title=element('input',null,{id:titleId,type:'text',maxlength:200,required:true});
  const body=element('textarea',null,{id:bodyId,maxlength:2000,rows:4,required:true});
  const status=element('p',null,{role:'status','aria-live':'polite'});
  const submit=element('button','Send notice',{type:'submit'});
  const form=element('form',null,{'aria-label':'Send notice to parents'});
  form.append(element('h4','Send notice to parents'),element('label','Notice type',{for:purposeId}),purpose,element('label','Title',{for:titleId}),title,element('label','Message',{for:bodyId}),body,submit,status);
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(submit.disabled)return;
   if(!title.value.trim()||!body.value.trim()){status.textContent='Enter a title and message.';return;}
   attempt??={body:{student_id:row.id,purpose:purpose.value,title:title.value.trim(),body:body.value.trim()},key:crypto.randomUUID()};
   submit.disabled=true;status.textContent='Sending…';
   for(const input of [purpose,title,body])input.disabled=true;
   try{
    const sent=await client.studentNotice(tenantId,row.school_id,attempt.body,{key:attempt.key});
    if(!section.isConnected)return;
    attempt=null;
    status.textContent=sent.recipient_count===0?'No eligible linked guardians received this notice.':`Notice sent to ${sent.recipient_count} linked guardian${sent.recipient_count===1?'':'s'}.`;
    form.reset();
   }catch(error){
    if(!section.isConnected)return;
    if([400,401,403,404,422].includes(error.status)){
     attempt=null;
     status.textContent=error.status===400||error.status===422?'Check the notice title and message.':'Your current access to send this notice is unavailable.';
    }else status.textContent='Sending could not be confirmed. Retry this notice using the same message.';
   }finally{
    for(const input of [purpose,title,body])input.disabled=Boolean(attempt);
    submit.textContent=attempt?'Retry notice':'Send notice';
    submit.disabled=false;
   }
  });
  section.append(form);return section;
 }
 async function edit(table,id){clearLifecycle();const n=++revision;if(table==='guardian_links')content.replaceChildren();message.textContent='';try{const fresh=await client.setupView(tenantId,table,id);if(!current(n))return;if(schoolId&&['students','guardian_links',...academicSetup].includes(table)&&fresh.record.school_id!==schoolId)throw{status:404};if(!allowed(table,'edit',resourceFor(table,fresh.record,schoolId))){message.textContent='This action is outside your current scope.';return;}await form(table,fresh.record,fresh.etag);}catch(error){if(current(n))showError(error);}}
 async function load(table,parent,{focusFilters=false,noticeText='',page=1,paging=false,restore=false,fallback=false}={}){
  const returnId=restore?setupRoute(location.pathname)?.id:null;
  clearLifecycle();
  nav.hidden=false;
  if(setupRoute(location.pathname)?.id||setupRoute(location.pathname)?.action)history.replaceState({...history.state,editFromList:false},'',routeFor(table,parent)+listContextQuery(table));
  const n=++revision;activeTable=table;schoolId=parent||null;filterToolbar=null;content.setAttribute('aria-busy','true');content.querySelector('[data-setup-retry]')?.remove();
  const viewKey=filterKey(table,parent);
  if(content.dataset.view!==viewKey){content.replaceChildren();content.dataset.view=viewKey;}
  setSectionHeader(table);
  const returning=restore&&table==='enrolments';
  const controller=returning?(returnController=new AbortController()):null;
  message.textContent=returning?'Returning to enrolments…':'';
  // Bound the two required GETs. Never replay a write, an access denial or a superseded view.
  async function read(fetchPage){
   if(!controller)return fetchPage();
   const attempt=ms=>fetchPage(AbortSignal.any([controller.signal,AbortSignal.timeout(ms)]));
   try{return await attempt(4000);}
   catch(error){
    if(controller.signal.aborted||!current(n)||!(error.name==='TimeoutError'||error instanceof TypeError||[408,502,503,504].includes(error.status)))throw error;
    message.textContent='Enrolments are taking longer than usual. Retrying…';
    return attempt(6000);
   }
  }
  try{
   if(!await refreshContext(n,{force:false,read})){if(current(n))content.removeAttribute('aria-busy');return;}
   if(!canList(table,parent)){filterToolbar=null;content.replaceChildren();content.removeAttribute('aria-busy');message.textContent='No current access to this setup module.';return;}
   const rolloverParams=new URLSearchParams(location.search),rolloverSchool=rolloverParams.get('rolloverSchool');
   if(table==='academic_years'&&rolloverSchool&&rolloverSchool===parent&&context.schools.some(s=>s.id===rolloverSchool)&&canPromote(rolloverSchool)){
    content.removeAttribute('aria-busy');lifecycleDisposer=mountAcademicRollover({root:content,client,tenantId,schoolId:rolloverSchool,calendarTimezone:context.schools.find(s=>s.id===rolloverSchool)?.timezone||'UTC',onSessionEnded,sourceYearId:rolloverParams.get('sourceYear'),batchId:rolloverParams.get('rollover'),onBack:()=>{history.replaceState({},'',routeFor('academic_years',parent));load('academic_years',parent);}});return;
   }
   const privateSearch=setupAllowed(context,table,'list',{school_id:parent},true)||table==='guardians'&&context.schools.some(s=>setupAllowed(context,table,'list',{school_id:s.id},true));
   if(['students','guardians'].includes(table)&&!privateSearch){const safe=listFilters(table,parent);filters.set(filterKey(table,parent),{...safe,q:''});}
   const selected={...listFilters(table,parent)};
   if(restore){
    const remembered=directoryMemory().read(viewKey,{page:1});
    page=remembered.page<=999999?remembered.page:1;
   }
   const yearFilter=table==='terms'?selectedAcademicYear():null,gradeFilter=table==='sections'?selectedGrade():null;
   let extraFilters=[],filterWarning='';
   if(table==='students'&&parent){
    try{
     const [years,grades,sections]=await Promise.all([
      canList('academic_years',parent)?collectFilterChoices('academic_years',parent,n):null,
      canList('grades',parent)?collectFilterChoices('grades',parent,n):null,
      canList('sections',parent)?collectFilterChoices('sections',parent,n):null
     ]);if(!current(n))return;
     const yearLabels=new Map((years||[]).map(year=>[year.id,year.label])),gradeLabels=new Map((grades||[]).map(grade=>[grade.id,grade.name||grade.label]));
     if(years)extraFilters.push({key:'academic_year_id',label:'Academic year',value:selected.academic_year_id,options:[{value:'',label:'All years'},...years.map(year=>({value:year.id,label:year.label}))]});
     const matchingSections=sections?.filter(item=>!selected.academic_year_id||item.academic_year_id===selected.academic_year_id);
     if(matchingSections)extraFilters.push({key:'section_id',label:'Class / section',value:selected.section_id,options:[{value:'',label:'All classes'},...matchingSections.map(section=>({value:section.id,label:schoolClassLabel(gradeLabels.get(section.grade_id),section.name)+(yearLabels.has(section.academic_year_id)?' · '+yearLabels.get(section.academic_year_id):'')}))]});
     extraFilters.push(
      {key:'sort',label:'Sort by',value:selected.sort,options:[{value:'',label:'Default order'},{value:'name',label:'Student name'},{value:'student_number',label:'Student number'},{value:'status',label:'Status'}]},
      {key:'order',label:'Order',value:selected.order||'asc',options:[{value:'asc',label:'Ascending'},{value:'desc',label:'Descending'}]}
     );
    }catch(error){if(error.status===401)throw error;if(!current(n))return;filterWarning='Class and academic-year filters are unavailable right now. Student records can still be searched by name, number and status.';}
   }
   for(const field of extraFilters){
    if(selected[field.key]&&!field.options.some(option=>option.value===selected[field.key]))selected[field.key]='';
   }

   const pageSize=TABLE_PAGE_SIZES.includes(Number(selected.page_size))?Number(selected.page_size):25;
   extraFilters.push({key:'page_size',label:'Rows per page',value:String(pageSize),options:TABLE_PAGE_SIZES.map(size=>({value:String(size),label:String(size)}))});

   let data;
   const day=table==='academic_years'?schoolDay(parent):null;
   if(table==='academic_years'&&['active','upcoming','ended'].includes(selected.status)){
    // The academic year state is derived from dates, so filter the complete authorised collection before paging.
    const years=await collectFilterChoices('academic_years',parent,n);if(!current(n))return;
    const matches=years.filter(year=>academicYearState(year,day)===selected.status&&(!selected.q||year.label.toLowerCase().includes(selected.q.toLowerCase()))),start=(page-1)*pageSize;
    data={items:matches.slice(start,start+pageSize),next_cursor:start+pageSize<matches.length?'next':null};
   }else data=await read(signal=>client.setupList(tenantId,table,{limit:String(pageSize),...(page>1?{page:String(page)}:{}),...(selected.q?{q:selected.q}:{}),...(selected.status?{status:selected.status}:{}),...(parent?{school_id:parent}:{}),...(table==='students'&&selected.academic_year_id?{academic_year_id:selected.academic_year_id}:{}),...(table==='students'&&selected.section_id?{section_id:selected.section_id}:{}),...(table==='students'&&selected.sort?{sort:selected.sort,order:selected.order||'asc'}:{}),...(yearFilter?{academic_year_id:yearFilter}:{}),...(gradeFilter?{grade_id:gradeFilter}:{})},{signal}));if(!current(n))return;
   if(page>1&&!data.items.length){
    return load(table,parent,{page:fallback?1:page-1,paging:true,fallback:true,noticeText:table==='students'?'The student list changed. Showing an earlier page.':'The list changed. Showing an earlier page.'});
   }
   const sectionLists=table==='sections'?await lookupMaps(['grades','academic_years'],parent,n):null;
   if(!current(n))return;
   const scopedClass=sectionLists?.grades?.get(gradeFilter);
   {
    content.replaceChildren();content.removeAttribute('aria-busy');const header=pageHeader({title:names[table],description:yearFilter?'Terms in the selected academic year.':setupDescriptions[table],level:3,className:'setup-list-header'});content.append(header);if(yearFilter)header.append(button('Show all terms',()=>open('terms',parent)));const r=setupMeta[table].route.includes(':schoolId')?{school_id:parent}:{};if(allowed(table,'create',r)&&(!gradeFilter||scopedClass)){const create=button(table==='campus_accounting_assignments'?'Add assignment':'Create '+singular[table],()=>form(table,undefined,undefined,scopedClass?{programme_id:scopedClass.programme_id,grade_id:scopedClass.id}:{}));create.classList.replace('ui-action--secondary','ui-action--primary');header.append(create);}
    const canReadPlacements=['students','enrolments'].includes(table)&&parent&&canList('students',parent)&&['list','view'].every(action=>allowed('enrolments',action,{school_id:parent}));
    const canReview=canReadPlacements&&allowed('enrolments','approve',{school_id:parent});
    const canActivatePlacements=canReadPlacements&&allowed('enrolments','apply',{school_id:parent});
    /** Reset old search and pagination when opening the result of a batch. */
    function showPlacements(status){
     const key=filterKey('enrolments',parent);
     filters.set(key,{q:'',status});open('enrolments',parent);
    }
    /** Review school placements or the last batch without putting student identifiers in URLs. */
    function reviewPlacements(ids,source,activate=false,recovery=null,pageOnly=false){
     if(!current(source)||!(activate?canActivatePlacements:canReview))return;
     clearLifecycle();
     const stamp=++revision;
     lifecycleDisposer=mountEnrolmentReview({root:content,client,tenantId,schoolId:parent,ids,activate,recovery,pageOnly,today:schoolDay(parent),
      onActivate:canActivatePlacements&&!activate?approved=>reviewPlacements(approved,stamp,true):null,current:()=>current(stamp),onSessionEnded,
      onActiveList:()=>showPlacements('active'),onBack:()=>table==='enrolments'?backToList(table):open('enrolments',parent),readLabels:async(items,signal)=>{
       if(!['create','edit'].some(action=>allowed('enrolments',action,{school_id:parent})))return enrolmentLabels(parent,stamp,items,signal);
       const [students,choices]=await Promise.all([peopleForRows('students',parent,items,stamp,signal),client.enrolmentPlacementOptions(tenantId,parent,undefined,signal)]);
       /** Join only placement labels returned for this school. */
       const index=items=>new Map(items.map(r=>[r.id,r]));
       return {students:index(students||[]),years:index(choices.years),grades:index(choices.grades),sections:index(choices.sections)};
      }});
    }
    if(table==='enrolments'&&canReview)header.append(button('Bulk review drafts',()=>reviewPlacements(null,n)));
    if(table==='enrolments'&&canActivatePlacements)header.append(button('Activate approved enrolments',()=>reviewPlacements(null,n,true)));
    if(table==='enrolments'&&(selected.q||selected.status)){
     const activate=selected.status==='approved';
     const pageIds=data.items.filter(row=>row.status===(activate?'approved':'draft')).map(row=>row.id);
     if(pageIds.length&&(activate?canActivatePlacements:canReview)){
      const label=activate?'Review approvals on this page':'Review drafts on this page';
      header.append(button(label,()=>reviewPlacements(pageIds,n,activate,null,true)));
     }
    }
    const importSchool=parent&&context.schools.find(item=>item.id===parent);
    const canImport=importSchool&&allowed('students','create',{school_id:parent});
    /** Reuse normal import validation and permissions for a recovered file. */
    function openImport(source,recovery=null){
     if(!canImport||!current(source))return;
     clearLifecycle();
     const stamp=++revision;
     lifecycleDisposer=mountStudentImport({root:content,client,tenantId,school:importSchool,recovery,onBulk:canReview?ids=>reviewPlacements(ids,stamp):null,
      canEnrol:['view','create'].every(action=>allowed('enrolments',action,{school_id:parent})),
      onEnrolments:canList('enrolments',parent)?()=>showPlacements('draft'):null,current:()=>current(stamp),onSessionEnded,onBack:()=>backToList(table)});
    }
    const taskUrl=new URL(location.href),task=taskUrl.searchParams.get('task');
    if(table==='students'&&task){
     taskUrl.searchParams.delete('task');
     history.replaceState(history.state,'',taskUrl);
     if(privateSearch&&canImport&&task==='import')return openImport(n);
    }
    if(table==='students'&&privateSearch&&canImport)header.append(button('Import students',()=>openImport(n)));
    if(importSchool&&['students','enrolments'].includes(table)&&(canImport||canReview||canActivatePlacements)){
     const batchKey='batches:'+viewKey;
     const memory=directoryMemory(),saved=memory.read(batchKey,{screen:'',task:'',page:1,pageSize:10});
     /** Leave history before changing screens so refresh never replays a command. */
     function leaveHistory(action){
      return (...args)=>{memory.save(batchKey,{screen:''});action(...args);};
     }
     /** Share recovery between the dashboard and the registry. */
     function openHistory(){
      if(!current(n))return;
      clearLifecycle();
      const stamp=++revision;
      lifecycleDisposer=mountBatchHistory({root:content,client,tenantId,school:importSchool,current:()=>current(stamp),onSessionEnded,
       saved,onFilter:values=>memory.save(batchKey,{...values,screen:'history'}),
       onBack:leaveHistory(()=>backToList(table)),onActive:leaveHistory(()=>showPlacements('active')),canReview,canActivate:canActivatePlacements,
       onImport:leaveHistory(batch=>openImport(stamp,batch)),
       onReview:leaveHistory((ids,activate,batch)=>reviewPlacements(ids,stamp,activate,batch))});
     }
     if((table==='students'&&task==='history')||saved.screen==='history')return openHistory();
     header.append(button('My batch history',openHistory));
    }
    const tools=header.querySelectorAll(':scope > button');
    if(tools.length>1){
     const group=element('div',null,{class:'directory-actions',role:'group','aria-label':names[table]+' actions'});
     group.append(...tools);header.append(group);
    }
    if(gradeFilter){
     const scope=element('div',null,{class:'setup-class-scope'});
     scope.append(element('strong',scopedClass?'Sections for '+scopedClass.name:'Sections for the selected class'));
     const all=actionButton({label:'Show all sections',variant:'quiet',onClick:()=>open('sections',parent)});
     if(canList('grades',parent))scope.append(actionButton({label:'Back to classes',iconName:'ArrowLeft',variant:'quiet',onClick:()=>open('grades',parent,{related:true})}));
     scope.append(all);content.append(scope);
    }
    if(['guardians','guardian_links'].includes(table)){
     const selectedSchoolId=parent||navSchoolId||new URLSearchParams(location.search).get('school'),selectedSchool=(context.schools||[]).find(school=>school.id===selectedSchoolId);
     const tabs=tabBar({label:'Guardian management views',selected:table,items:[{value:'guardians',label:'Guardian directory',iconName:'Guardians'},{value:'guardian_links',label:'Student links',iconName:'Students'}],onChange:value=>{
      if(value==='guardian_links'&&!selectedSchool){message.textContent='Choose a school in the Active school selector before opening student links.';tabs.select(table);return;}
      const targetSchool=value==='guardian_links'?selectedSchool.id:null;
      history.pushState(history.state,'',routeFor(value,targetSchool)+(selectedSchool?'?school='+encodeURIComponent(selectedSchool.id):''));activeTable=value;schoolId=targetSchool;navSchoolId=selectedSchool?.id||null;entries=renderNav();load(value,targetSchool,{restore:true});
     }});
     content.append(tabs.element);
     content.append(element('p',selectedSchool?`Manage guardian details here and control their student relationships for ${selectedSchool.name}.`:'Create or edit guardian records here. Select a school to manage student relationships.',{class:'note'}));
    }
    if(table==='students')content.append(element('p','Prospect means the Student is added but not enrolled. Approve and apply an enrolment to make the Student Active automatically.',{class:'student-status-help','role':'note'}));
    const placeholder=table==='students'?'Search name or roll / student number':table==='enrolments'
     ?setupAllowed(context,'students','list',{school_id:parent},true)?'Search student name, number or status':'Search status'
     :'Search '+names[table].toLowerCase();
    filterToolbar=recordFilterToolbar({placeholder,query:selected.q,status:selected.status,statuses:table==='academic_years'?['draft','active','upcoming','ended','closed']:setupMeta[table].statuses,extraFilters,searchDisabled:['students','guardians'].includes(table)&&!privateSearch,
     onApply:values=>{
      const focusFilters=document.activeElement?.getAttribute('aria-label')||true;
      filters.set(viewKey,values);return load(table,parent,{focusFilters});
     },
     onClear:()=>{
      if(table==='students'&&new URLSearchParams(location.search).has('section_id')){
       const url=new URL(location.href);url.searchParams.delete('section_id');history.replaceState(history.state,'',url);
      }
      filters.set(viewKey,{q:'',status:'',section_id:'',academic_year_id:'',sort:'',order:'asc',page_size:String(pageSize)});
      return load(table,parent,{focusFilters:true});
     }});
    content.append(filterToolbar.element);if(filterWarning)content.append(element('p',filterWarning,{class:'setup-message',role:'status'}));content.append(element('div',null,{class:'records'+(table==='schools'?' school-records':''),'aria-label':names[table]+' records'}));}
   const list=content.querySelector('.records');if(!data.items.length){const filtered=selected.q||selected.status||selected.academic_year_id||selected.section_id,canAdd=allowed(table,'create',setupMeta[table].route.includes(':schoolId')?{school_id:parent}:{}),emptyTitle=filtered?'No records match your filters.':table==='accounting_entities'?'No accounting entities yet.':gradeFilter?'No sections for this class.':'No records yet.',emptyDescription=filtered?'Try a different search or clear your filters.':table==='accounting_entities'?(canAdd?'Create an organisation accounting entity before assigning campuses to it.':'No accounting entities are visible, and your current access does not include creating one.'):table==='enrolments'?'Enrolments appear here once a student is placed in a section for an academic year.':table==='guardian_links'?'Create or find the guardian under Guardians, then confirm your authenticator in Account settings to link them to a student. Independent verification is required before family access begins.':!canAdd?'Your current access does not include adding these records. Ask your administrator for access.':'Records you add will appear here.';list.append(emptyState({title:emptyTitle,description:emptyDescription}));}
   if(data.items.length&&!list.querySelector('table'))list.append(setupTable(table,names[table]+' records'));
   const body=list.querySelector('tbody');
   const unavailable='Unavailable with current access';
   const personName=p=>p?(p.preferred_name||p.legal_name||'Name restricted with current access'):unavailable;
   if(sectionLists)for(const row of data.items){
    row._classLabel=schoolClassLabel(sectionLists.grades?.get(row.grade_id)?.name,row.name);
    row._yearLabel=sectionLists.academic_years?.get(row.academic_year_id)?.label;
   }
   if(table==='grades'&&data.items.length&&parent){
    const sections=canList('sections',parent)?await collectFilterChoices('sections',parent,n).catch(()=>null):null;
    if(!current(n))return;
    const namesByGrade=new Map();
    for(const section of sections||[]){
     if(!namesByGrade.has(section.grade_id))namesByGrade.set(section.grade_id,new Set());
     namesByGrade.get(section.grade_id).add(section.name);
    }
    for(const row of data.items){
     const names=[...(namesByGrade.get(row.id)||[])].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
     const remaining=names.length-3;
     row._sectionSummary=names.length?names.slice(0,3).join(', ')+(remaining>0?' + '+remaining+' more':''):sections?'No sections yet':'Section list unavailable';
    }
   }
   if(table==='enrolments'&&data.items.length){
    const labels=await enrolmentLabels(parent,n,data.items,controller?AbortSignal.any([controller.signal,AbortSignal.timeout(6000)]):undefined);if(!current(n))return;
    for(const row of data.items){
     row._studentLabel=personName(labels?.students?.get(row.student_id));
     const section=labels?.sections?.get(row.section_id),grade=section&&labels?.grades?.get(section.grade_id);
     row._sectionLabel=section?schoolClassLabel(grade?.name,section.name):unavailable;
     row._yearLabel=labels?.years?.get(row.academic_year_id)?.label||unavailable;
    }
   }
   if(table==='guardian_links'&&data.items.length){
    const students=canList('students',parent)?await peopleForRows('students',parent,data.items,n).catch(()=>null):null;
    let guardians=null;
    try{guardians=canList('guardians')?await peopleForRows('guardians',null,data.items,n):null;}catch(error){if(![403,404].includes(error.status))throw error;}
    if(!guardians&&canList('guardians',parent))guardians=await peopleForRows('guardians',parent,data.items,n).catch(()=>null);
    if(!current(n))return;
    const maps={students:new Map((students||[]).map(item=>[item.id,item])),guardians:new Map((guardians||[]).map(item=>[item.id,item]))};
    for(const row of data.items){
     row._studentLabel=personName(maps.students.get(row.student_id));
     row._guardianLabel=personName(maps.guardians.get(row.guardian_id));
    }
   }
   for(const row of data.items){
    const columns=tableColumns[table]||[{label:'Name',value:r=>r.name},{label:'Status',value:r=>r.status}],item=element('tr',null,{class:'setup-row'}),cells=[];
    for(const [index,column]of columns.entries()){
     const value=column.value(row,day),cell=element(index===0?'th':'td',null,index===0?{scope:'row'}:{'data-label':column.label});
     if(column.label==='Status'&&value)cell.append(statusBadge(value));else cell.textContent=value===null||value===undefined||value===''?'—':String(value);
     cells.push(cell);
    }
    const rowLabel=String(columns[0].value(row)||names[table]);
    const actionsCell=element('td',null,{class:'setup-row-actions'}),actions=[];
    const card={addAction:options=>{actions.push(options);}};
    if(allowed(table,'view',resourceFor(table,row,parent)))card.addAction({label:'View',ariaLabel:'View '+rowLabel,className:table==='schools'?'school-view-action':'',onClick:()=>{activeTable=table;schoolId=parent||null;history.pushState(history.state,'',routeFor(table,parent)+'/'+row.id+listContextQuery(table));detail(table,row.id);}});
    if(table==='enrolments'&&canEnableBilling(row))card.addAction({label:'Make billable',ariaLabel:'Make '+rowLabel+' billable',onClick:()=>{
     activeTable=table;schoolId=parent;history.pushState(history.state,'',routeFor(table,parent)+'/'+row.id+listContextQuery(table));detail(table,row.id,true);
    }});
    if(row.status==='draft'&&canActivate(table,resourceFor(table,row,parent)))card.addAction({label:'Activate',ariaLabel:'Activate '+rowLabel,onClick:async()=>{const clickedRevision=revision;try{const fresh=await client.setupView(tenantId,table,row.id);if(current(clickedRevision))activationForm(table,fresh.record,fresh.etag);}catch(e){if(current(clickedRevision))showError(e);}}});
    if(table==='academic_years'&&row.status==='active'&&row.starts_on&&row.starts_on<=day&&row.ends_on>=row.starts_on&&canPromote(row.school_id))card.addAction({label:'Promote to next year',ariaLabel:'Promote students from '+rowLabel,onClick:()=>{history.pushState({},'',routeFor('academic_years',parent)+`?rolloverSchool=${encodeURIComponent(row.school_id)}&sourceYear=${encodeURIComponent(row.id)}`);load('academic_years',parent);}});
    if(editable(table,row)&&allowed(table,'edit',resourceFor(table,row,parent)))card.addAction({label:'Edit',ariaLabel:'Edit '+rowLabel,onClick:()=>edit(table,row.id)});    if(table==='programmes'&&allowed('grades','create',{school_id:parent}))card.addAction({label:'Add class',ariaLabel:'Add class to '+rowLabel,onClick:()=>{activeTable='grades';entries=renderNav();history.pushState({},'',routeFor('grades',parent)+'/new?programme_id='+encodeURIComponent(row.id));form('grades',undefined,undefined,{programme_id:row.id});}});
    if(table==='academic_years'&&row.status==='draft'&&allowed('terms','create',{school_id:parent}))card.addAction({label:'Add term',ariaLabel:'Add term to '+rowLabel,onClick:()=>addYearTerm(parent,row.id)});
    if(table==='students'&&row.status==='prospect'&&allowed('enrolments','create',{school_id:parent}))card.addAction({label:'Enrol',ariaLabel:'Enrol '+rowLabel,onClick:()=>startEnrolment(row)});
    if(table==='students'&&allowed('guardian_links','create',{school_id:parent}))card.addAction({label:'Link guardian',ariaLabel:'Link guardian for '+rowLabel,onClick:()=>{activeTable='guardian_links';entries=renderNav();history.pushState({},'',routeFor('guardian_links',parent)+'/new?student_id='+encodeURIComponent(row.id));form('guardian_links',undefined,undefined,{student_id:row.id});}});
    if(table==='grades'&&allowed('sections','create',{school_id:parent}))card.addAction({label:'Add section',ariaLabel:'Add section to '+rowLabel,onClick:()=>{activeTable='sections';entries=renderNav();history.pushState({},'',routeFor('sections',parent)+'/new?programme_id='+encodeURIComponent(row.programme_id)+'&grade_id='+encodeURIComponent(row.id));form('sections',undefined,undefined,{programme_id:row.programme_id,grade_id:row.id});}});
    if(table==='grades'&&canList('sections',parent))card.addAction({label:'View sections',ariaLabel:'View sections for '+rowLabel,onClick:()=>open('sections',parent,{gradeId:row.id,related:true})});
    if(table==='schools'&&row.id){
     const paths=[
      {label:'Campuses',route:`/tenants/${tenantId}/schools/${row.id}/campuses`,permitted:canList('campuses',row.id)},
      {label:'Students',route:`/tenants/${tenantId}/schools/${row.id}/students`,permitted:canList('students',row.id)},
      {label:'Enrolments',route:`/tenants/${tenantId}/schools/${row.id}/enrolments`,permitted:canList('enrolments',row.id)},
      {label:'Guardians',route:`/tenants/${tenantId}/admin/guardians`,permitted:canList('guardians')}
     ];
     for(const path of paths)if(path.permitted)card.addAction({label:path.label,className:'school-area-action',onClick:()=>{history.pushState({},'',path.route);window.dispatchEvent(new PopStateEvent('popstate'));}});
    }
    actionsCell.append(rowActions(actions,{inlineAll:true}));
    if(returnId&&row.id===returnId)item.dataset.returnRecord='true';
    item.append(...cells,actionsCell);
    body.append(item);
   }
   content.querySelector('[data-pagination]')?.remove();
   content.querySelector('[data-list-shortcuts]')?.remove();
   if(filterToolbar&&content.contains(filterToolbar.element)&&(data.items.length>5||page>1)){
    const shortcuts=listActions(names[table]+' shortcuts',
     actionButton({label:'Back to filters',iconName:'ArrowUp',onClick:()=>filterToolbar.focus('Search records')}));
    shortcuts.dataset.listShortcuts='true';
    if(page>1)shortcuts.append(actionButton({label:'First page',iconName:'FirstPage',onClick:()=>load(table,parent,{page:1,paging:true})}));
    content.append(shortcuts);
   }

   if(data.next_cursor||page>1){const nav=pagination({label:names[table],page,hasPrevious:page>1,hasNext:Boolean(data.next_cursor),onPrevious:()=>load(table,parent,{page:page-1,paging:true}),onNext:()=>load(table,parent,{page:page+1,paging:true})});nav.dataset.pagination='true';content.append(nav);}
   filterToolbar?.updateResults({count:data.items.length,page,pageSize,hasMore:Boolean(data.next_cursor),hasPagination:Boolean(data.next_cursor||page>1)});
   directoryMemory().save(viewKey,{...selected,page});
   const returned=returnId&&list.querySelector('[data-return-record] button');
   if(returned){
    returned.focus({preventScroll:true});
    returned.closest('tr').scrollIntoView({block:'center'});
   }else if(focusFilters)filterToolbar?.focus(focusFilters);
   else if(paging||returnId){
    list.tabIndex=-1;list.focus({preventScroll:true});list.scrollIntoView({block:'start'});
   }
   message.textContent=returnId&&!returned?'This record is no longer on this page. Check the current filters and sort order.':noticeText;
  }catch(error){if(current(n)){content.removeAttribute('aria-busy');if(error.status===403||error.status===404||table==='guardian_links'||academicSetup.includes(table)){content.replaceChildren();}showError(error);const retry=actionButton({label:'Retry loading',iconName:'Refresh',onClick:()=>load(table,parent,{page,paging,restore})});
   retry.dataset.setupRetry='true';content.append(retry);offerRetry(retry,message);}}
 }
 /** Read the records behind each setup step; a null entry means the list is not allowed or unavailable. */
 async function setupProgress(school,token){
  const today=calendarToday(school.calendar_timezone||'UTC');
  /** Read only active records in this school. Never count an unavailable list as empty. */
  async function active(table,filters={}){
   if(!canList(table,school.id))return null;
   const rows=[];
   let cursor;
   try{
    do{
     if(disposed||token!==journeyRevision)return null;
     const page=await client.setupList(tenantId,table,{limit:'100',school_id:school.id,status:'active',...filters,...(cursor&&{cursor})});
     rows.push(...page.items);
     cursor=page.next_cursor;
    }while(cursor);
    return rows;
   }catch{return null;}
  }
  const [campuses,years,programmes,grades]=await Promise.all(['campuses','academic_years','programmes','grades'].map(table=>active(table)));
  const currentYears=years?.filter(y=>y.starts_on<=today&&today<=y.ends_on);
  const year=currentYears?.length===1?currentYears[0]:null;
  const programme=programmes===null?null:programmes.length>0;
  const campus=campuses===null?null:campuses.length>0;
  if(!year)return {done:[campus,years===null?null:false,null,null],programme,
   reason:years===null?'Calendar access unavailable.':currentYears.length?'More than one active year covers today. Review the dates.':'No active academic year covers today.'};
  const scope={academic_year_id:year.id};
  const [terms,sections]=await Promise.all([active('terms',scope),active('sections',scope)]);
  const termReady=terms===null?null:terms.some(term=>term.starts_on>=year.starts_on&&term.ends_on<=year.ends_on&&term.starts_on<=term.ends_on);
  const campusIds=new Set(campuses?.map(c=>c.id)),programmeIds=new Set(programmes?.map(p=>p.id));
  const gradeOwners=new Map(grades?.map(g=>[g.id,g.programme_id]));
  const usable=sections&&programmes&&grades&&campuses?sections.filter(section=>
   campusIds.has(section.campus_id)&&programmeIds.has(section.programme_id)&&gradeOwners.get(section.grade_id)===section.programme_id):null;
  const classes=usable===null?null:usable.length>0;
  let enrolled=classes===null?null:false;
  if(classes&&canList('enrolments',school.id)){
   const ids=new Set(usable.map(section=>section.id));
   let cursor;
   try{
    do{
     if(disposed||token!==journeyRevision)return {};
     const page=await client.setupList(tenantId,'enrolments',{school_id:school.id,...scope,status:'active',limit:'100',...(cursor&&{cursor})});
     enrolled=page.items.some(e=>e.academic_year_id===year.id&&ids.has(e.section_id)&&e.effective_from<=today&&(!e.effective_to||e.effective_to>=today));
     cursor=page.next_cursor;
    }while(cursor&&!enrolled);
   }catch{enrolled=null;}
  }else if(classes)enrolled=null;
  return {done:[campus,termReady,classes,enrolled],programme,year,
   reason:termReady===false?'Activate a term within '+year.label+'.':termReady===null?'Term access unavailable.':'Current year: '+year.label+'.'};
 }
 /** Build the setup journey for the active school; each step's status fills in once its records load. */
 function setupJourney(school){
  const steps=[['campuses','Campus','Add the school location. A default campus is enough to start.'],['academic_years','Academic year','Create the year, add its terms, then activate it.'],['grades','Classes & sections','Create a grade and activate a section for the current year.'],['enrolments','Enrol students','Approve and apply a current placement in an active section.']];
  const token=++journeyRevision;
  const section=element('section',null,{class:'setup-journey','aria-label':'Setup journey for '+school.name});
  const header=element('div',null,{class:'setup-journey-header'}),progressText=element('p',null,{class:'setup-journey-progress',role:'status'}),meter=element('progress',null,{class:'setup-journey-meter',max:String(steps.length),value:'0','aria-label':'Setup steps completed'});
  const guide=element('ol',null,{class:'setup-steps'});
  const items=steps.map(([table,title,text],index)=>{
   const item=element('li',null,{class:'setup-step'}),top=element('div',null,{class:'setup-step-top'}),badge=element('span','',{class:'setup-step-badge'}),body=element('div',null,{class:'setup-step-body'});
   top.append(element('span',String(index+1),{class:'setup-step-number','aria-hidden':'true'}),badge);
   body.append(element('strong',title),element('p',text));
   if(canList(table,school.id))body.append(element('button','Open '+title.toLowerCase(),{type:'button',class:'setup-step-link','aria-label':'Open '+title+' for '+school.name}));
   else body.append(element('p','Ask an administrator for access to this step.',{class:'setup-step-note'}));
   item.append(top,body);guide.append(item);
   body.querySelector('.setup-step-link')?.addEventListener('click',()=>open(table,school.id));
   return {item,badge,title};
  });
  const apply=({done,programme,year,reason}={})=>{
   if(token!==journeyRevision||disposed)return;
   const states=items.map((_,i)=>done?.[i]==null?'unknown':done[i]?'done':'todo');
   const nextIndex=states.indexOf('todo'),doneCount=states.filter(s=>s==='done').length;
   meter.value=doneCount;
   if(reason)items[1].item.querySelector('.setup-step-body p').textContent=reason;
   if(year&&done[1]===false&&canList('terms',school.id)){
    const link=items[1].item.querySelector('.setup-step-link');
    const terms=element('button','Open terms',{type:'button',class:'setup-step-link'});
    terms.addEventListener('click',()=>open('terms',school.id,{yearId:year.id}));
    link?.replaceWith(terms);
   }
   if(programme===false&&canList('programmes',school.id)){
    const link=items[2].item.querySelector('.setup-step-link');
    if(link){
     const start=element('button','Open programmes',{type:'button',class:'setup-step-link'});
     start.addEventListener('click',()=>open('programmes',school.id));
     link.replaceWith(start);
     items[2].item.querySelector('.setup-step-body p').textContent='Create a programme first, then add classes and sections.';
    }
   }
   if(nextIndex>=0){
    const link=items[nextIndex].item.querySelector('.setup-step-link');
    if(link)header.append(actionButton({label:'Continue setup — '+link.textContent.replace(/^Open /,''),onClick:()=>link.click()}));
   }
   progressText.textContent=states.every(s=>s==='unknown')?'Progress is unavailable with your current access.':nextIndex>=0?doneCount+' of '+steps.length+' steps done. Next: '+items[nextIndex].title+'.':states.includes('unknown')?doneCount+' of '+steps.length+' steps done.':'All steps done.';
   items.forEach((entry,i)=>{entry.item.className='setup-step is-'+states[i]+(i===nextIndex?' is-current':'');entry.badge.textContent=states[i]==='done'?'Done':i===nextIndex?'Start here':states[i]==='todo'?'To do':'Not verified';const link=entry.item.querySelector('.setup-step-link');if(link){link.classList.toggle('ui-action--primary',i===nextIndex);link.classList.toggle('ui-action--secondary',i!==nextIndex);}});
  };
  setupProgress(school,token).then(apply,()=>apply());
  header.append(element('h3','Setup for '+school.name),progressText,meter);
  section.append(header,guide);
  return section;
 }
 /** Keep setup navigation scoped to the active school to avoid repeating every school's modules. */
 let entries=[];
 function renderNav(){
   ++journeyRevision;
   const navHeader=element('div',null,{class:'setup-nav-header'}),navTitle=element('div',null,{class:'setup-nav-heading'});
   navTitle.append(element('h2','School setup areas',{class:'setup-nav-title'}),element('p','Choose an area to manage records, structure and enrolments.',{class:'setup-nav-description'}));
   navHeader.append(icon('Settings'),navTitle);
   nav.replaceChildren(navHeader);const found=[],requestedSchool=new URLSearchParams(location.search).get('school'),selectedSchoolId=schoolId||requestedSchool||navSchoolId||null,selectedSchool=(context.schools||[]).find(s=>s.id===selectedSchoolId),schoolSections=[{label:'Academic structure',items:[['academic_years','Academic years'],['terms','Terms'],['grades','Classes & sections'],['programmes','Programmes'],['campuses','Campuses'],['subjects','Subjects']]},{label:'Students and families',items:[['students','Students'],['enrolments','Enrolments'],['guardian_links','Guardian links']]},{label:'Accounting',items:[['campus_accounting_assignments','Campus accounting assignments']]}];
  const groups=[{label:'Organisation',school:null,sections:[{label:'Organisation',items:[['schools','Schools'],['guardians','Parents & guardians'],['accounting_entities','Accounting entities']]}]}];
  if(selectedSchool)groups.push({label:selectedSchool.name,school:selectedSchool.id,sections:schoolSections});

  for(const group of groups){
   const scope=element('div',null,{class:'setup-nav-scope',role:'group','aria-label':group.label}),heading=element('p',group.label,{class:'setup-nav-scope-label'}),sections=group.sections.map(section=>({label:section.label,items:section.items.filter(([table])=>canList(table,group.school))})).filter(section=>section.items.length);
   if(!sections.length)continue;
   scope.append(heading);
   for(const section of sections){
    const row=element('div',null,{class:'setup-module-row'});
    if(section.label!=='Organisation')row.append(element('h3',section.label,{class:'setup-module-group-label'}));
    const links=element('div',null,{class:'setup-section-links',role:'group','aria-label':section.label+' — '+group.label});
    const glyphs={schools:'Schools',accounting_entities:'Fees',campuses:'Schools',academic_years:'Timetable',terms:'Timetable',grades:'Classes',programmes:'Classes',sections:'Classes',subjects:'Subjects',students:'Students',enrolments:'Enrolments',guardian_links:'Guardians',campus_accounting_assignments:'Fees'};
    for(const [table,label]of section.items){
     const link=actionButton({label,iconName:glyphs[table],variant:'quiet',current:schoolId===group.school&&activeTable===table,ariaLabel:group.school?label+' — '+group.label:label,onClick:()=>open(table,group.school)});
     link.classList.add('setup-section-link');link.querySelector('.ui-icon')?.classList.add('setup-section-icon--'+table);links.append(link);
    }
    row.append(links);
    for(const [table,label]of section.items)found.push({table,schoolId:group.school,schoolName:group.label,label,route:routeFor(table,group.school)});
    scope.append(row);
   }
   nav.append(scope);
  }
  // Organisation-level pages do not depend on the selected school, so the school prompt would mislead.
  if(!selectedSchool&&(context.schools||[]).length){
   const chooser=element('section',null,{class:'setup-school-chooser','aria-labelledby':'setup-school-chooser-title'});
   const chooserHead=element('div',null,{class:'setup-school-chooser-head'});
   chooserHead.append(element('h3','Choose a school',{id:'setup-school-chooser-title'}),element('p','Continue with the setup areas available for your current role.'));
   const chooserList=element('div',null,{class:'setup-school-grid'});
   for(const school of context.schools){
    const choice=element('button',null,{type:'button',class:'setup-school-choice','aria-label':'Open setup for '+school.name});
    const schoolGlyph=icon('Schools'),copy=element('span',null,{class:'setup-school-choice-copy'});
    copy.append(element('strong',school.name),element('span','Open school setup'));
    choice.append(schoolGlyph,copy,icon('ArrowRight'));
    choice.addEventListener('click',()=>{
     navSchoolId=school.id;activeTable='schools';entries=renderNav();
     const first=entries.find(entry=>entry.schoolId===school.id&&entry.table==='students')||entries.find(entry=>entry.schoolId===school.id);
     if(first)open(first.table,school.id);
     else message.textContent='No setup sections are available for '+school.name+' with your current access.';
    });
    chooserList.append(choice);
   }
   chooser.append(chooserHead,chooserList);nav.append(chooser);
  }
  else if(selectedSchool&&!found.some(entry=>entry.schoolId===selectedSchool.id))nav.append(element('p','No setup sections are available for '+selectedSchool.name+' with your current access.',{class:'setup-nav-prompt'}));
  const preference=['schools','students','academic_years','terms','sections','grades','programmes','campuses','enrolments','campus_accounting_assignments','guardian_links','accounting_entities','guardians'];
  found.sort((a,b)=>preference.indexOf(a.table)-preference.indexOf(b.table));return found;
 }
 function open(table,parent,{yearId=null,gradeId=null,related=false}={}){
  activeTable=table;schoolId=parent||null;navSchoolId=parent||null;
  history.pushState(related?history.state:{},'',routeFor(table,parent)+(table==='terms'&&yearId?'?academic_year_id='+yearId:table==='sections'&&gradeId?'?grade_id='+gradeId:''));entries=renderNav();load(table,parent,{restore:related});
 }
 const route=setupRoute(location.pathname);if(route&&route.tenantId===tenantId){activeTable=route.table;schoolId=route.schoolId;}
 entries=renderNav();
 let startupRoute=route;
 const requestedSchool=new URLSearchParams(location.search).get('school');
 if(route?.table==='schools'&&!route.schoolId&&requestedSchool){const first=entries.find(entry=>entry.schoolId===requestedSchool&&entry.table==='students')||entries.find(entry=>entry.schoolId===requestedSchool);if(first){startupRoute={...route,table:first.table,schoolId:first.schoolId};activeTable=first.table;schoolId=first.schoolId;history.replaceState({},'',first.route);entries=renderNav();}}
 if(startupRoute&&startupRoute.tenantId===tenantId){activeTable=startupRoute.table;schoolId=startupRoute.schoolId;if(schoolId&&!(context.schools||[]).some(s=>s.id===schoolId))message.textContent='This school is outside your current access.';else if(!canList(activeTable,schoolId)){const selectedSchoolId=new URLSearchParams(location.search).get('school'),first=selectedSchoolId?entries.find(entry=>entry.schoolId===selectedSchoolId):entries[0];if(first){history.replaceState({},'',first.route);activeTable=first.table;schoolId=first.schoolId;entries=renderNav();load(first.table,first.schoolId,{noticeText:'Showing '+first.label+(first.schoolName?' for '+first.schoolName:'')+'.'});}else message.textContent=!schoolId&&(context.schools||[]).length?'':'No setup sections are available with your current access. Ask your administrator to review your role.';}else if(startupRoute.action==='create')form(activeTable,undefined,undefined,formDefaults(activeTable));else if(startupRoute.action==='edit')edit(activeTable,startupRoute.id);else if(startupRoute.id)detail(activeTable,startupRoute.id);else load(activeTable,schoolId,{restore:true});}
 if(!nav.childElementCount&&!activeTable)message.textContent='No setup sections are available with your current access. Ask your administrator to review your role.';
 return()=>{root.removeEventListener('click',guardHistory,true);window.removeEventListener('beforeunload',warnHistory);clearLifecycle();disposed=true;++revision;filterToolbar=null;filters.clear();root.replaceChildren();root.hidden=true;context=null;};
}
