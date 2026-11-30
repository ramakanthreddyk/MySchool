/** Label actual role templates without deriving authority from a username or permissions. */
export function roleLabel(key){
 const labels={owner:'Organisation Admin',guardian:'Parent',teacher:'Teacher',school_admin:'School Admin',academic_head:'Academic Head',attendance_admin:'Attendance Admin',finance_admin:'Finance Admin',registrar:'Registrar'};
 return labels[key]||String(key||'Assigned role').replaceAll('_',' ').replace(/\b\w/g,letter=>letter.toUpperCase());
}

// Small DOM primitives for the responsive web shell. They deliberately do
// not own routes, data or authorization; callers keep those decisions local.
/** Apply the shared native control classes without owning page behavior or permission checks. */
export function uiElement(tag,{text,className='',attributes={}}={}){
 const element=document.createElement(tag);
 if(tag==='button')element.type='button';
 if(text!==undefined&&text!==null)element.textContent=text;
 if(className)element.className=className;
 for(const [name,value] of Object.entries(attributes))if(value!==undefined&&value!==null)element.setAttribute(name,String(value));
 const component={button:'ui-action',form:'ui-form',label:'ui-field',input:'ui-control',select:'ui-control',textarea:'ui-control',fieldset:'ui-fieldset',table:'ui-table'}[tag];
 if(component)element.classList.add(component);
 if(tag==='button'&&![...element.classList].some(name=>name.startsWith('ui-action--')))element.classList.add(attributes.type==='submit'?'ui-action--primary':'ui-action--secondary');
 if(['status','alert'].includes(attributes.role))element.classList.add('ui-feedback');
 return element;
}

/** Compatibility-friendly constructor for domain views; preserves native attributes. */
export function dom(tag,text,attributes={}){
 const booleanAttributes=new Set(['required','disabled','hidden','multiple','checked','selected','readonly','autofocus']);
 const attrs={};
 for(const [name,value] of Object.entries(attributes)){
  if(value===null||value===undefined||value===false&&booleanAttributes.has(name.toLowerCase()))continue;
  attrs[name]=value===true&&booleanAttributes.has(name.toLowerCase())?'':value;
 }
 return uiElement(tag,{text,attributes:attrs});
}

/** Create a small decorative line icon for navigation and workflow actions. */
export function icon(name){
 const paths={
  Dashboard:'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
  Students:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
  Staff:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M19 8v6 M16 11h6',
  Classes:'M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21z M4 4v17 M8 7h8 M8 11h8',
  Attendance:'M8 2v4 M16 2v4 M3 9h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M8 15l3 3 5-6',
  Exams:'M7 3h10l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M17 3v5h4 M9 12h8 M9 16h5',
  Timetable:'M8 2v4 M16 2v4 M3 9h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M8 13h3 M8 17h5',
  Settings:'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.8 1.8-.06-.06A1.7 1.7 0 0 0 16 18.4a1.7 1.7 0 0 0-1 1.56V20H9v-.04A1.7 1.7 0 0 0 8 18.4a1.7 1.7 0 0 0-1.94.34l-.06.06-1.8-1.8.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1H3v-4h.04A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.94L4.2 7l1.8-1.8.06.06A1.7 1.7 0 0 0 8 5.6a1.7 1.7 0 0 0 1-1.56V4h6v.04A1.7 1.7 0 0 0 16 5.6a1.7 1.7 0 0 0 1.94-.34L18 5.2 19.8 7l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.56 1H21v4h-.04A1.7 1.7 0 0 0 19.4 15z',
  Schools:'M3 21V7l9-4 9 4v14 M3 21h18 M7 10h2 M15 10h2 M7 14h2 M15 14h2 M10 21v-5h4v5',
  Enrolments:'M4 5h16 M4 10h16 M4 15h10 M16 18l2 2 4-5',
  Guardians:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 8 0 0 1 16 0v2 M4 21h16',
  Fees:'M3 6h18v13H3z M3 10h18 M7 15h3',
  Payments:'M3 6h18v13H3z M3 10h18 M15 15l2 2 3-4',
  Family:'M3 21v-7l9-7 9 7v7 M9 21v-6h6v6 M3 21h18',
  ArrowRight:'M4 12h16 M14 6l6 6-6 6',
  ArrowLeft:'M20 12H4 M10 6l-6 6 6 6',
  View:'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  Edit:'M4 20h4l10.5-10.5a2.12 2.12 0 0 0-3-3L5 17v3 M14.5 7.5l2 2',
  Activate:'M5 12l4 4L19 6',
  Check:'M5 12l4 4L19 6',
  Clock:'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  Alert:'M12 3l9 17H3L12 3z M12 9v4 M12 17h.01',
  Draft:'M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5',
  Search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M21 21l-4.35-4.35',
  Download:'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  Print:'M6 9V3h12v6 M6 18H4v-7h16v7h-2 M6 14h12v7H6z',
  Undo:'M9 14L4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3',
  Receipt:'M6 2h12v20l-3-2-3 2-3-2-3 2z M9 7h6 M9 11h6 M9 15h4',
  Close:'M6 6l12 12 M18 6L6 18',
  Plus:'M12 5v14 M5 12h14',
  default:'M4 7h16 M4 12h16 M4 17h16'
 };
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.classList.add('ui-icon');
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',paths[name]||paths.default);svg.append(path);return svg;
}

export function pageHeader({title,description,kicker,level=2,className=''}={}){
 const header=uiElement('header',{className:['ui-page-header',className].filter(Boolean).join(' ')});
 if(kicker)header.append(dom('p',kicker,{class:'ui-eyebrow'}));
 header.append(dom('h'+([2,3,4,5].includes(level)?level:2),title,{class:'ui-page-title'}));
 if(description)header.append(dom('p',description,{class:'ui-page-description'}));
 return header;
}

export function formField(text,control,{hint}={}){
 const label=dom('label',text,{class:'field'});label.append(control);
 if(hint){const note=dom('span',hint,{class:'ui-field-hint',id:'field-hint-'+crypto.randomUUID()});label.append(note);const described=control.matches?.('input,select,textarea')?control:control.querySelector?.('input,select,textarea')||control;described.setAttribute('aria-describedby',[described.getAttribute('aria-describedby'),note.id].filter(Boolean).join(' '));}
 return label;
}

/** Password control with an accessible, non-persistent visibility toggle. */
export function passwordField(text,{name,autocomplete='current-password',required=true,minLength,maxLength=128,hint}={}){
 const input=dom('input',null,{name,type:'password',required,autocomplete,maxLength,'aria-label':text,...(minLength?{minLength}: {})});
 const toggle=actionButton({label:'Show',variant:'quiet',ariaLabel:'Show '+text.toLowerCase()});
 toggle.type='button';
 toggle.addEventListener('click',()=>{
  const visible=input.type==='text';
  input.type=visible?'password':'text';
  toggle.textContent=visible?'Show':'Hide';
  toggle.setAttribute('aria-label',(visible?'Show ':'Hide ')+text.toLowerCase());
  input.focus();
 });
 const control=dom('span',null,{class:'ui-password-control'});control.append(input,toggle);
 const field=formField(text,control,{hint});
 return{field,input,toggle};
}

/** Build a captioned table with one shared header, body and keyboard focus target. */
export function tableShell(caption,headers,{className=''}={}){
 const table=dom('table',null,{class:['data','ui-table',className].filter(Boolean).join(' '),'aria-label':caption});
 const head=dom('thead'),heading=dom('tr');
 table.append(dom('caption',caption));
 for(const label of headers)heading.append(dom('th',label,{scope:'col'}));
 head.append(heading);table.append(head,dom('tbody'));table.tabIndex=0;
 return table;
}

/** Return a native table so existing forms, selectors and print flows still work. */
export function dataTable(caption,headers,rows,{mobileCards=true,rowHeader=false}={}){
 const table=tableShell(caption,headers,{className:mobileCards?'ui-table--responsive':''}),body=table.tBodies[0];
 for(const values of rows){const row=dom('tr');values.forEach((value,index)=>{const cell=dom(index===0&&rowHeader?'th':'td',null,{'data-label':headers[index]||'',...(index===0&&rowHeader?{scope:'row'}:{})});if(value instanceof Node)cell.append(value);else cell.textContent=value===null||value===undefined||value===''?'—':String(value);row.append(cell);});body.append(row);}
 return table;
}

/** Rows at or below this count are short enough to scan without a search box. */
const SEARCH_MIN_ROWS=6;

/** Rows shown per page in shared tables; keeps long lists short without a second fetch. */
const TABLE_PAGE_SIZE=10;

/**
 * Table with a client-side search over rows already loaded by the owner; it never fetches or authorizes data.
 * Search appears only when the list is long enough to need it, and the count reports matches.
 */
export function searchableTable(caption,headers,rows,options={}){
 const wrap=dom('div',null,{class:'table-tools'});
 const table=dataTable(caption,headers,rows,options);
 const body=table.tBodies[0],rowElements=[...body.rows],texts=rowElements.map(row=>row.textContent.toLowerCase());
 const total=rowElements.length,noMatch=dom('tr',null,{hidden:true,class:'table-no-match-row'});
 noMatch.append(dom('td','No rows match this search.',{colspan:headers.length,class:'table-no-match'}));
 body.append(noMatch);
 const label=`Search ${caption.toLowerCase()}`;
 const input=dom('input',null,{type:'search',maxlength:100,placeholder:label,'aria-label':label,autocomplete:'off'});
 const count=dom('p',null,{class:'table-count',role:'status','aria-live':'polite'});
 const bar=dom('div',null,{class:'table-bar'});
 bar.append(dom('label',null,{class:'table-search'}),count);
 bar.querySelector('label').append(input);
 let page=1;
 const pager=pagination({label:caption,onPrevious:()=>{page--;apply();},onNext:()=>{page++;apply();}});
 pager.hidden=true;
 /** Filter by search text, then show only the current page of matches. */
 function apply(){
  const query=input.value.trim().toLowerCase();
  const matches=rowElements.filter((row,index)=>!query||texts[index].includes(query));
  const pages=Math.max(1,Math.ceil(matches.length/TABLE_PAGE_SIZE));
  page=Math.min(Math.max(page,1),pages);
  const start=(page-1)*TABLE_PAGE_SIZE,visible=new Set(matches.slice(start,start+TABLE_PAGE_SIZE));
  rowElements.forEach(row=>{row.hidden=!visible.has(row);});
  noMatch.hidden=matches.length>0||total===0;
  const from=matches.length?start+1:0,to=start+visible.size;
  count.textContent=query?`Showing ${from}–${to} of ${matches.length} matching (${total} total)`:matches.length?`Showing ${from}–${to} of ${total}`:`0 rows`;
  pager.hidden=matches.length<=TABLE_PAGE_SIZE;
  pager.querySelector('.ui-pagination-status').textContent=`Page ${page} of ${pages}`;
  pager.querySelectorAll('button')[0].disabled=page<=1;
  pager.querySelectorAll('button')[1].disabled=page>=pages;
 }
 input.addEventListener('input',()=>{page=1;apply();});
 if(total>SEARCH_MIN_ROWS)wrap.append(bar);
 else count.textContent=`${total} ${total===1?'row':'rows'}`;
 // The scroll box keeps long tables inside the panel while the header stays visible.
 const scroll=dom('div',null,{class:'table-scroll'});scroll.append(table);wrap.append(scroll,pager);
 apply();
 return wrap;
}

export function emptyState({title='No records yet',description,action,level=4,iconName}={}){
 const state=dom('div',null,{class:'ui-empty-state'});
 state.append(dom('h'+([3,4,5].includes(level)?level:4),title));
 if(iconName){const glyph=icon(iconName);glyph.classList.add('ui-empty-state-icon');state.prepend(glyph);}
 if(description)state.append(dom('p',description));
 if(action)state.append(actionButton(action));
 return state;
}

export function actionButton({label,onClick,className='',variant='secondary',current=false,ariaLabel,iconName,iconOnly=false}={}){
 const button=uiElement('button',{className:['ui-action','ui-action--'+variant,className,iconOnly?'ui-action--icon':''].filter(Boolean).join(' '),attributes:{type:'button','aria-label':iconOnly?(ariaLabel||label):ariaLabel,...(iconOnly?{title:ariaLabel||label}:{})}});
 if(iconName){const glyph=icon(iconName);glyph.classList.add('ui-icon--'+String(iconName).toLowerCase());button.append(glyph);}
 const labelNode=dom('span',label,{class:iconOnly?'ui-visually-hidden':''});button.append(labelNode);
 if(current){button.classList.add('is-active');button.setAttribute('aria-current','page');}
 if(typeof onClick==='function')button.addEventListener('click',onClick);
 return button;
}

/** Render a compact, keyboard-accessible page navigator for server-backed lists. */
export function pagination({page=1,hasPrevious=false,hasNext=false,onPrevious,onNext,label='Records'}={}){
 const nav=dom('nav',null,{class:'ui-pagination','aria-label':label+' pages'});
 const previous=actionButton({label:'Previous',iconName:'ArrowLeft',variant:'secondary',onClick:onPrevious});
 const next=actionButton({label:'Next',iconName:'ArrowRight',variant:'secondary',onClick:onNext});
 previous.disabled=!hasPrevious;next.disabled=!hasNext;
 const status=dom('span',`Page ${page}`,{class:'ui-pagination-status','aria-live':'polite'});
 nav.append(previous,status,next);return nav;
}

/** Build one consistent selector for views whose content is owned by the caller. */
export function tabBar({label='Sections',items=[],selected=null,onChange}={}){
 const element=dom('div',null,{class:'ui-tabs',role:'tablist','aria-label':label});
 const buttons=items.map(item=>{
  const button=actionButton({label:item.label,iconName:item.iconName,variant:'quiet',className:'ui-tab',ariaLabel:item.ariaLabel,onClick:()=>{select(item.value);onChange?.(item.value);}});
  button.dataset.value=item.value;button.setAttribute('role','tab');element.append(button);return button;
 });
 /** Synchronize selection after a route change without triggering another navigation. */
 function select(value){buttons.forEach((button,index)=>{const active=items[index].value===value;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;button.classList.toggle('is-active',active);});}
 element.addEventListener('keydown',event=>{
  const index=buttons.indexOf(document.activeElement);if(index<0)return;
  const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:event.key==='ArrowRight'?(index+1)%buttons.length:event.key==='ArrowLeft'?(index+buttons.length-1)%buttons.length:null;
  if(next!==null){event.preventDefault();buttons[next].focus();buttons[next].click();}
 });
 select(selected);return{element,buttons,select};
}

/** Switch between clearly labeled views while callers own lazy loading and cleanup. */
export function viewPanels(groups,{label='Choose a view'}={}){
 const loaded=new Set();
 const panelId='view-panel-'+crypto.randomUUID();
 const panels=groups.map((group,index)=>{const panel=dom('section',null,{class:'ui-view-panel',id:panelId+'-'+index,role:'tabpanel','aria-label':group.label});panel.append(...group.nodes);panel.hidden=index!==0;return panel;});
 const bar=tabBar({label,items:groups.map((group,index)=>({value:String(index),label:group.label,iconName:group.iconName})),selected:'0',onChange:value=>open(Number(value))});
 bar.element.classList.add('ui-view-switcher');
 bar.element.prepend(dom('span','View',{class:'ui-view-switcher-label'}));
 bar.buttons.forEach((button,index)=>{button.classList.add('ui-view-choice');button.setAttribute('aria-controls',panels[index].id);});
 /** Show the selected view and load it once; failed loads remain retryable. */
 async function open(index){
  if(!panels[index])return;
  panels.forEach((panel,i)=>{panel.hidden=i!==index;});
  bar.select(String(index));
  if(groups[index].load&&!loaded.has(index)){loaded.add(index);try{await groups[index].load();}catch(error){loaded.delete(index);throw error;}}
 }
 return{nodes:[bar.element,...panels],open};
}

/** Place secondary row actions in a keyboard-operable disclosure beside the main action. */
/** Map common row verbs to a stable icon without changing their accessible label. */
function actionIcon(label){return{View:'View',Edit:'Edit',Activate:'Activate',Check:'Check',Campuses:'Schools',Students:'Students',Enrolments:'Enrolments',Guardians:'Guardians'}[label]||null;}

/** Render row actions; compact records can request direct icon actions instead of a More menu. */
export function rowActions(actions=[],{inlineAll=false}={}){
 const group=dom('div',null,{class:'ui-row-actions'});
 if(!actions.length){group.append(dom('span','—'));return group;}
 const [first,...rest]=actions;
 const renderAction=(action,iconOnly=false)=>{const iconName=action.iconName||actionIcon(action.label);return actionButton({...action,iconName,iconOnly:iconOnly&&!!iconName,variant:action.variant||'secondary'});};
 if(inlineAll){actions.forEach(action=>group.append(renderAction(action,true)));return group;}
 group.append(renderAction(first));
 if(rest.length){
  const menu=dom('details',null,{class:'ui-action-menu'}),summary=dom('summary','More',{'aria-label':'More record actions'}),items=dom('div',null,{class:'ui-action-menu-items'});
  for(const action of rest)items.append(renderAction({...action,variant:'quiet',onClick:event=>{menu.open=false;action.onClick?.(event);}}));
  menu.addEventListener('keydown',event=>{if(event.key==='Escape'&&menu.open){event.preventDefault();menu.open=false;summary.focus();}});
  menu.append(summary,items);group.append(menu);
 }
 return group;
}

export function infoCard({title,value,description='',className='',label}={}){
 const card=uiElement('article',{className:['ui-card',className].filter(Boolean).join(' '),attributes:{'aria-label':label}});
 const heading=uiElement('h3',{text:title,className:'ui-card-title'});
 const content=uiElement('p',{text:value,className:'ui-card-value'});
 card.append(heading,content);
 if(description)card.append(uiElement('p',{text:description,className:'ui-card-description'}));
 return card;
}

/** A textual state label; colour supplements the state, never replaces it. */
export function statusBadge(status){
 const tones={active:'success',verified:'success',approved:'success',submitted:'success',published:'success',paid:'success',present:'success',absent:'danger',overdue:'danger',late:'warning',authorised_leave:'info',reviewed:'info',not_taken:'neutral',open:'warning',draft:'warning',pending:'info',closed:'neutral',ended:'neutral',cancelled:'neutral',suspended:'danger',revoked:'danger',merged:'info'};
 const icons={active:'Check',verified:'Check',approved:'Check',submitted:'Check',published:'Check',paid:'Check',present:'Check',absent:'Alert',overdue:'Alert',late:'Clock',authorised_leave:'Clock',reviewed:'Check',not_taken:'Clock',open:'Clock',draft:'Draft',pending:'Clock',closed:'Clock',ended:'Clock',cancelled:'Clock',suspended:'Alert',revoked:'Alert',merged:'Clock'};
 const value=String(status??'unknown'),label=value.replaceAll('_',' ').replace(/^./,letter=>letter.toUpperCase());
 const badge=uiElement('span',{className:'ui-status ui-status--'+(tones[value]||'neutral')});if(icons[value])badge.append(icon(icons[value]));badge.append(dom('span',label));return badge;
}

/** Reusable list card with separate identity, details and permitted actions. */
export function recordCard({title,metadata='',status}={}){
 const headingId='record-heading-'+crypto.randomUUID();
 const card=uiElement('article',{className:'record ui-record',attributes:{'aria-labelledby':headingId}});
 const header=uiElement('div',{className:'ui-record-header'});
 header.append(uiElement('h4',{text:title,attributes:{id:headingId}}));
 if(status)header.append(statusBadge(status));
 card.append(header);
 if(metadata)card.append(uiElement('p',{text:metadata,className:'ui-record-meta'}));
 const body=uiElement('div',{className:'ui-record-body'});
 const actions=uiElement('div',{className:'ui-record-actions',attributes:{role:'group','aria-label':'Actions for '+title}});
 const footer=uiElement('div',{className:'ui-record-footer'});
 card.append(body,actions,footer);
 return{element:card,body,footer,addAction:options=>{const button=actionButton(options);actions.append(button);return button;}};
}

/** Search/filter controls shared by record lists; fetching stays with the owner. */
export function recordFilterToolbar({label='Filter records',placeholder='Search records',query='',status='',statuses=[],extraFilters=[],searchDisabled=false,onApply,onClear}={}){
 const form=uiElement('form',{className:'list-filters ui-filter-toolbar',attributes:{'aria-label':label}});
 const searchField=uiElement('label',{text:'Search',className:'ui-filter-search'});
 const search=uiElement('input',{attributes:{type:'search',maxlength:100,placeholder,'aria-label':'Search records',autocomplete:'off'}});
 search.value=searchDisabled?'':query;search.disabled=searchDisabled;
 // Hide the search box when it cannot be used, so the status filter stays the only control offered.
 if(!searchDisabled){searchField.append(search);form.append(searchField);}
 const select=uiElement('select',{attributes:{'aria-label':'Filter by status'}});
 select.append(uiElement('option',{text:'All statuses',attributes:{value:''}}));
 for(const value of statuses)select.append(uiElement('option',{text:value.replaceAll('_',' ').replace(/^./,letter=>letter.toUpperCase()),attributes:{value}}));
 select.value=status;
 if(statuses.length){const field=uiElement('label',{text:'Status',className:'ui-filter-status'});field.append(select);form.append(field);}
 const additional=extraFilters.map(filter=>{
  const control=uiElement('select',{attributes:{'aria-label':filter.label}});
  for(const option of filter.options||[])control.append(uiElement('option',{text:option.label,attributes:{value:option.value}}));
  control.value=filter.value||'';
  const field=uiElement('label',{text:filter.label,className:'ui-filter-status'});field.append(control);form.append(field);
  control.addEventListener('change',()=>{refreshClear();if(!busy)form.requestSubmit();});
  return{key:filter.key,control};
 });
 const actions=uiElement('div',{className:'ui-filter-actions'});
 const apply=actionButton({label:'Search',variant:'primary'});apply.type='submit';
 const clear=actionButton({label:'Clear filters',variant:'secondary'});
 const result=uiElement('p',{className:'ui-filter-results',attributes:{role:'status','aria-live':'polite','aria-atomic':'true'}});
 actions.append(apply,clear);form.append(actions);
 if(searchDisabled){
  const hint=uiElement('p',{text:'Search is unavailable with your current access. You can still browse the records shared with you.',className:'ui-filter-hint',attributes:{id:'filter-hint-'+crypto.randomUUID()}});
  search.setAttribute('aria-describedby',hint.id);form.append(hint);
 }
 form.append(result);
 let busy=false;
 const refreshClear=()=>{clear.hidden=!(search.value||select.value||query||status||additional.some(item=>item.control.value));};
 search.addEventListener('input',refreshClear);
 // A status change applies at once; typed search still waits for Enter or Search.
 select.addEventListener('change',()=>{refreshClear();if(!busy)form.requestSubmit();});
 refreshClear();
 async function run(callback){
  if(busy)return;
  busy=true;form.setAttribute('aria-busy','true');apply.disabled=clear.disabled=true;
  try{await callback?.();}finally{busy=false;form.removeAttribute('aria-busy');apply.disabled=clear.disabled=false;}
 }
 form.addEventListener('submit',event=>{event.preventDefault();run(()=>onApply?.({q:searchDisabled?'':search.value.trim(),status:statuses.length?select.value:'',...Object.fromEntries(additional.map(item=>[item.key,item.control.value]))}));});
 clear.addEventListener('click',()=>run(()=>onClear?.()));
 return{element:form,focus:()=>{if(searchDisabled&&statuses.length)select.focus();else if(searchDisabled)apply.focus();else search.focus();},updateResults:({page=1,hasPagination=false})=>{result.textContent=hasPagination?`Page ${page}`:'';}};
}
