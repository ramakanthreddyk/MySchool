// Canonical academic setup refinements. Regenerate through the complete builder.
module.exports=function({schema,api,catalogue,fieldPolicy,ui}){
 const names=['programmes','grades','sections'];
 const owner={tables:['schools','programmes','grades','sections','academic_years','campuses','policy_versions','policy_bindings','workflow_instances','command_requests','audit_records','outbox_events'],requirements:[
  'Current same-binding action/view and exact school/campus capability; actual source parents determine scope; parent selector list/view permissions remain independently required and parent hard denials win',
  'Current independently approved scoped academics.placement_setup/D09 placement_setup_v1 bounds school states, programmes, grades, sections and capacity; no startup policy or subscription grants',
  'Programme and grade names are configuration metadata, not person names; sections expose only a read-only school_id derived through their immutable actual programme',
  'Immutable school/code/parallel/placement parents; new programmes/grades active configuration only, new sections draft; parallel programmes require a separate reviewed D10 owner and are gated here',
  'Generic section edits require draft status; positive bounded capacity/progression; parent school/programme/grade/year/campus compatibility; retained usage owners required before capacity/progression changes after downstream installation',
  'Exact retry reauthorizes current source action/view/policy, minimal registered id/version receipt, scoped authority-bound cursor, atomic owner/audit/events/receipt and responsive typed-parent forms; full acceptance deferred'
 ]};
 for(const name of names){
  const table=schema.tables.find(t=>t.name===name);
  table.columns.find(c=>c.name==='name').classification='internal';
  table.columns.find(c=>c.name==='status').default=name==='sections'?'draft':'active';
  const field=fieldPolicy.tables.find(t=>t.table===name).fields.find(f=>f.name==='name');field.classification='internal';field.read_permission=name+'.view';
  table.implementation_constraints.push({id:name+'.setup.identity',kind:'owner_deferred_constraint',expression:owner.requirements.slice(3,5).join('; '),contract:'42_Academic_Setup_Owners.md'});
  for(const suffix of ['Create','Update','Read'])api.components.schemas[name+suffix].properties.name['x-classification']='internal';
  for(const o of catalogue.operations.filter(o=>o.table===name)){
   o.implementation_prerequisites=owner;o.rbac_relations=owner.requirements[0];
   const http=api.paths[o.path][o.method];http.security=[{browserSession:[]}];http['x-implementation-stage']='Scoped programme/grade configuration and draft sections; enrolment/activation/retained usage acceptance remains separate';
   o.additional_capabilities=[o.capability.replace(/\.[^.]+$/,'.view')];http['x-additional-capabilities']=o.additional_capabilities;
   for(const status of ['200','201'])if(http.responses[status]&&o.id!==name+'_list')http.responses[status].headers={ETag:{description:'Owner version; send unchanged as If-Match',schema:{type:'string',pattern:'^"[1-9][0-9]*"$'}}};
   if(o.method!=='get')for(const p of [{name:'Origin',in:'header',required:true,schema:{type:'string'}},{name:'X-Requested-With',in:'header',required:true,schema:{type:'string',const:'MySchool'}}])if(!http.parameters.some(x=>x.name===p.name&&x.in===p.in))http.parameters.push(p);
   if(o.id===name+'_list')for(const key of ['school_id',...(name!=='programmes'?['programme_id']:[]),...(name==='sections'?['grade_id','academic_year_id']:[])])if(!http.parameters.some(p=>p.name===key&&p.in==='query'))http.parameters.push({name:key,in:'query',schema:{type:'string',format:'uuid'},description:'Current authorized source filter; no scope grant'});
  }
 }
 api.components.schemas.sectionsRead.properties.school_id={type:'string',format:'uuid','x-owner-derived-from':'programmes.school_id through immutable sections.programme_id'};
 const screen=ui.screens.find(s=>s.id==='F04.sections');if(!screen.read_fields.includes('school_id'))screen.read_fields.push('school_id');
 for(const [table,id,expression] of [['programmes','programme_parallel_owner_required','NOT parallel_allowed'],['grades','grade_positive_progression','progression_sequence IS NULL OR progression_sequence BETWEEN 1 AND 1000'],['sections','section_positive_capacity','capacity BETWEEN 1 AND 1000']])schema.tables.find(t=>t.name===table).implementation_constraints.push({id:table+'.'+id,kind:'sql_check',expression,validation:'NOT VALID on upgrade; every new/updated row enforced; legacy rows retained',contract:'42_Academic_Setup_Owners.md'});
 for(const suffix of ['Create','Update','Read']){
  const progression=api.components.schemas['grades'+suffix].properties.progression_sequence;
  const integer=progression.anyOf?.find(s=>s.type==='integer')||progression;integer.minimum=1;integer.maximum=1000;
  Object.assign(api.components.schemas['sections'+suffix].properties.capacity,{minimum:1,maximum:1000});
 }
};
