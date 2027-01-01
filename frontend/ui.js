/** Limit a print action to the chosen record even when sibling reports remain open. */
export function printReport(root,onFinish){
 if(!root.isConnected)return;
 const body=document.body;
 for(const previous of body.querySelectorAll('[data-print-scope]'))previous.removeAttribute('data-print-scope');
 root.setAttribute('data-print-scope','');
 body.classList.add('printing-report');
 /** Release the temporary scope on printing, cancellation or a failed print dialog. */
 function finish(){
  window.removeEventListener('afterprint',finish);
  root.removeAttribute('data-print-scope');
  body.classList.remove('printing-report');
  onFinish?.();
 }
 window.addEventListener('afterprint',finish);
 try{window.print();}catch(error){finish();throw error;}
}

/** Build a date input value without relying on the browser's locale-specific field order. */
export function calendarToday(timeZone='UTC'){
 const formatter=new Intl.DateTimeFormat('en',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
 const parts=Object.fromEntries(formatter.formatToParts(new Date()).map(part=>[part.type,part.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}

/** Shift a calendar date independently of local midnight and daylight saving transitions. */
export function shiftCalendarDate(value,days){
 const date=new Date(value+'T00:00:00Z');
 date.setUTCDate(date.getUTCDate()+days);
 return date.toISOString().slice(0,10);
}

/** Label actual role templates without deriving authority from a username or permissions. */
export function roleLabel(key){
 const labels={owner:'Organisation Admin',guardian:'Parent',teacher:'Teacher',school_admin:'School Admin',academic_head:'Academic Head',attendance_admin:'Attendance Admin',finance_admin:'Finance Admin',registrar:'Registrar'};
 return labels[key]||String(key||'Assigned role').replaceAll('_',' ').replace(/\b\w/g,letter=>letter.toUpperCase());
}

/** Keep legacy section names such as “Section A” from repeating their label. */
export function sectionLabel(name){
 const value=String(name||'').trim();
 return /^section\b/i.test(value)?value:'Section '+(value||'unavailable');
}

/** Format a grade and section consistently for school-facing controls. */
export function schoolClassLabel(grade,name){return [grade,sectionLabel(name)].filter(Boolean).join(' / ');}

/** Clean repeated section prefixes in labels returned by older projections. */
export function tidyClassLabel(value){return String(value||'').replace(/\bSection\s+Section\s+/gi,'Section ');}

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

/** Circle as a path segment, so every icon can be expressed as a list of path strings. */
const circle=(cx,cy,r)=>`M${cx-r} ${cy}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0`;
/** Rounded rectangle as a path segment. */
const rect=(x,y,w,h,r=0)=>r?`M${x+r} ${y}h${w-2*r}a${r} ${r} 0 0 1 ${r} ${r}v${h-2*r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w-2*r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h-2*r)}a${r} ${r} 0 0 1 ${r} ${-r}z`:`M${x} ${y}h${w}v${h}h${-w}z`;
// One line-icon family for the whole product: outlines derived from Lucide (ISC licence, lucide.dev), 24px grid, 2px stroke.
// Each entry is a list of independent paths so relative commands inside one shape never depend on another shape.
const ICONS={
 Dashboard:[rect(3,3,7,9,1),rect(14,3,7,5,1),rect(14,12,7,9,1),rect(3,16,7,5,1)],
 Students:['M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z','M22 10v6','M6 12.5V16a6 3 0 0 0 12 0v-3.5'],
 Staff:['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',circle(9,7,4),'M22 21v-2a4 4 0 0 0-3-3.87','M16 3.13a4 4 0 0 1 0 7.75'],
 Classes:['M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z','M22 17.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65','M22 12.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65'],
 Subjects:['M12 7v14','M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'],
 Attendance:['M8 2v4','M16 2v4',rect(3,4,18,18,2),'M3 10h18','M9 16l2 2 4-4'],
 Exams:[rect(8,2,8,4,1),'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2','M9 14l2 2 4-4'],
 Timetable:['M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5','M16 2v4','M8 2v4','M3 10h5','M17.5 17.5L16 16.3V14',circle(16,16,6)],
 Calendar:['M8 2v4','M16 2v4',rect(3,4,18,18,2),'M3 10h18'],
 Settings:['M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z',circle(12,12,3)],
 Schools:['M14 22v-4a2 2 0 1 0-4 0v4','M18 10l3.447 1.724a1 1 0 0 1 .553.894V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7.382a1 1 0 0 1 .553-.894L6 10','M18 5v17','M4 6l7.106-3.553a2 2 0 0 1 1.788 0L20 6','M6 5v17',circle(12,9,2)],
 Enrolments:['M3 17l2 2 4-4','M3 7l2 2 4-4','M13 6h8','M13 12h8','M13 18h8'],
 Guardians:['M18 21a8 8 0 0 0-16 0',circle(10,8,5),'M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3'],
 Fees:['M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1','M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4'],
 Payments:[rect(2,5,20,14,2),'M2 10h20'],
 Analysis:['M3 3v16a2 2 0 0 0 2 2h16','M18 17V9','M13 17V5','M8 17v-3'],
 Tools:[rect(2,7,20,14,2),'M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16'],
 Family:['M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8','M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
 ArrowUp:['M12 20V4','M5 11l7-7 7 7'],
 FirstPage:['M5 5v14','M18 5l-7 7 7 7'],
 ArrowRight:['M5 12h14','M12 5l7 7-7 7'],
 ArrowLeft:['M12 19l-7-7 7-7','M19 12H5'],
 ChevronDown:['M6 9l6 6 6-6'],
 ChevronRight:['M9 18l6-6-6-6'],
 ChevronsUpDown:['M7 15l5 5 5-5','M7 9l5-5 5 5'],
 PanelLeft:[rect(3,3,18,18,2),'M9 3v18'],
 Menu:['M4 6h16','M4 12h16','M4 18h16'],
 View:['M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0',circle(12,12,3)],
 Edit:['M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z','M15 5l4 4'],
 Activate:['M20 6L9 17l-5-5'],
 Check:['M20 6L9 17l-5-5'],
 Clock:[circle(12,12,10),'M12 6v6l4 2'],
 Alert:['M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3','M12 9v4','M12 17h.01'],
 Draft:['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z','M14 2v4a2 2 0 0 0 2 2h4','M10 9H8','M16 13H8','M16 17H8'],
 Search:[circle(11,11,8),'M21 21l-4.3-4.3'],
 Refresh:['M20 7v5h-5','M4 17v-5h5','M5.1 8a8 8 0 0 1 13.2-3L20 7','M4 17l1.7 2a8 8 0 0 0 13.2-3'],
 Download:['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4','M7 10l5 5 5-5','M12 15V3'],
 Print:['M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2','M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6',rect(6,14,12,8,1)],
 Undo:['M9 14L4 9l5-5','M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11'],
 Receipt:['M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z','M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8','M12 17.5v-11'],
 Close:['M18 6L6 18','M6 6l12 12'],
 Plus:['M5 12h14','M12 5v14'],
 SortUp:['M8 15l4-4 4 4'],
 SortDown:['M8 9l4 4 4-4'],
 Sort:['M8 9l4-4 4 4','M8 15l4 4 4-4'],
 default:['M4 6h16','M4 12h16','M4 18h16']
};

/** Create a decorative line icon from the shared set; unknown names fall back to a neutral glyph. */
export function icon(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.classList.add('ui-icon');
 for(const d of ICONS[name]||ICONS.default){const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);svg.append(path);}
 return svg;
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
/** Match locally issued login names to the server's canonical username format. */
export function configureUsernameField(control){
 control.addEventListener('input',()=>{
  const value=control.value.trim();
  control.setCustomValidity(control.value&&!/^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/.test(value)?
   'Use 3 to 64 letters, digits, dots, underscores or hyphens, starting with a letter or digit.':'');
 });
}

export function passwordField(text,{name,autocomplete='current-password',required=true,minLength,maxLength=128,hint}={}){
 const input=dom('input',null,{name,type:'password',required,autocomplete,maxLength,'aria-label':text,...(minLength?{minLength}: {})});
 const toggle=actionButton({label:'Show',variant:'quiet',ariaLabel:'Show '+text.toLowerCase()});
 toggle.type='button';
 /** Keep the input and its accessible action consistent when a form starts another account. */
 function setVisible(visible){
  input.type=visible?'text':'password';
  toggle.textContent=visible?'Hide':'Show';
  toggle.setAttribute('aria-label',(visible?'Hide ':'Show ')+text.toLowerCase());
 }
 toggle.addEventListener('click',()=>{
  setVisible(input.type!=='text');
  input.focus();
 });
 const control=dom('span',null,{class:'ui-password-control'});control.append(input,toggle);
 toggle.addEventListener('mousedown',event=>event.preventDefault());
 // Keep Show/Hide usable by keyboard while masking a revealed value on leaving the field.
 control.addEventListener('focusout',event=>{
  if(input.type==='text'&&!control.contains(event.relatedTarget))setVisible(false);
 });
 const field=formField(text,control,{hint});
 return{field,input,toggle,setVisible};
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

/** Rows shown per page in shared tables; keeps long lists short without a second fetch. */
export const TABLE_PAGE_SIZES=Object.freeze([10,25,50]);
const TABLE_PAGE_SIZE=TABLE_PAGE_SIZES[0];

/** Use one range label whether the endpoint returns a total or only the next cursor. */
export function tableRange(page,size,count,total=null){
 if(!count)return 'No matching records';
 const first=(page-1)*size+1;
 return 'Showing '+first+'–'+(first+count-1)+(total===null?'':' of '+total);
}

let jumpId=0;
/** Only offer direct page jumps when the full matching count is known. */
function pageJump(nav,label,page,pages,go){
 nav.querySelector('.ui-jump')?.remove();
 let jump=nav.querySelector('select');
 if(pages>100){
  jump?.remove();
  const group=dom('div',null,{class:'ui-jump'});
  const input=dom('input',null,{type:'text',inputmode:'numeric',enterkeyhint:'go',autocomplete:'off','aria-label':'Go to page for '+label});
  input.value=String(page);
  const error=dom('span',null,{role:'alert',class:'ui-jump-error'});
  error.id='page-error-'+(++jumpId);
  input.setAttribute('aria-describedby',error.id);
  /** Validate before navigation, without submitting an enclosing edit form. */
  function navigate(){
   const value=input.value.trim(),target=Number(value);
   if(!/^\d+$/.test(value)||!Number.isSafeInteger(target)||target<1||target>pages){
    input.setAttribute('aria-invalid','true');
    error.textContent='Enter a page from 1 to '+pages+'.';
    input.focus();input.select();return;
   }
   if(target!==page)go(target);
  }
  input.addEventListener('input',()=>{input.removeAttribute('aria-invalid');error.textContent='';});
  input.addEventListener('keydown',event=>{
   if(event.key==='Enter'&&!event.isComposing){event.preventDefault();event.stopPropagation();navigate();}
  });
  input.addEventListener('focus',()=>input.select());
  group.append(input,actionButton({label:'Go',ariaLabel:'Go to entered page for '+label,onClick:navigate}),error);
  nav.append(group);return;
 }
 if(pages<=5){jump?.remove();return;}
 if(!jump){
  jump=dom('select',null,{'aria-label':'Go to page for '+label});
  jump.addEventListener('change',()=>go(Number(jump.value)));
  nav.append(jump);
 }
 if(jump.options.length!==pages){
  jump.replaceChildren();
  for(let i=1;i<=pages;i++)jump.append(dom('option','Page '+i,{value:String(i)}));
 }
 jump.value=String(page);
}

/**
 * Table with a client-side search over rows already loaded by the owner; it never fetches or authorizes data.
 * Callers can keep the default row order and hide table controls for short, single-page lists.
 */
export function searchableTable(caption,headers,rows,options={}){
 const wrap=dom('div',null,{class:'table-tools'});
 const table=dataTable(caption,headers,rows,options);
 const body=table.tBodies[0],rowElements=[...body.rows],texts=new Map(rowElements.map(row=>[row,row.textContent.toLowerCase()]));
 const sourceIndex=options.onListChange&&new Map(rowElements.map((row,i)=>[row,i]));
 const total=rowElements.length,noMatch=dom('tr',null,{hidden:true,class:'table-no-match-row'});
 const simple=options.simpleOnSinglePage&&total<=TABLE_PAGE_SIZE;
 noMatch.append(dom('td','No rows match this search.',{colspan:headers.length,class:'table-no-match'}));
 body.append(noMatch);
 const label=`Search loaded ${caption.split(' · ',1)[0].toLowerCase()}`;
 const input=dom('input',null,{type:'search',maxlength:100,placeholder:label,'aria-label':label,autocomplete:'off'});
 const saved=options.state||{};input.value=saved.query||'';
 let reviewOrigin=null,returnButton;
 const count=dom('p',null,{class:'table-count',role:'status','aria-live':'polite'});
 const bar=dom('div',null,{class:'table-bar',hidden:simple});
 bar.append(dom('label',null,{class:'table-search'}),count);
 bar.querySelector('label').append(input);
 const clearSearch=actionButton({label:'Clear search',variant:'quiet',onClick:()=>{
  input.value='';page=1;apply();input.focus();
 }});
 bar.append(clearSearch);
 let page=saved.page||1,pageSize=saved.pageSize||TABLE_PAGE_SIZE,sortIndex=saved.sortIndex??options.sortColumn??-1,sortDirection=saved.sortDirection??options.sortDirection??'none';
 const sizeLabel=dom('label','Rows per page',{class:'table-page-size'}),sizeSelect=dom('select',null,{'aria-label':'Rows per page for '+caption});
 for(const size of TABLE_PAGE_SIZES)sizeSelect.append(dom('option',String(size),{value:String(size)}));sizeSelect.value=String(pageSize);
 sizeSelect.addEventListener('change',()=>{pageSize=Number(sizeSelect.value);page=1;apply();});sizeLabel.append(sizeSelect);
 function openPage(value){
  page=value;apply();
  scroll.scrollTop=0;
  if(options.entrySelector||window.matchMedia('(max-width:760px)').matches){
   count.tabIndex=-1;count.focus({preventScroll:true});
   count.scrollIntoView({block:'center'});
  }
 }
 const pager=pagination({label:caption,onPrevious:()=>openPage(page-1),onNext:()=>openPage(page+1)});
 pager.hidden=true;
 const sortButtons=headers.map((label,index)=>{
  const th=table.tHead.rows[0].cells[index],button=dom('button',null,{type:'button',class:'ui-table-sort','aria-label':'Sort by '+label});
  button.append(dom('span',label),icon('Sort'));
  button.addEventListener('click',()=>{
   if(sortIndex!==index){sortIndex=index;sortDirection='ascending';}
   else sortDirection=sortDirection==='ascending'?'descending':sortDirection==='descending'?'none':'ascending';
   page=1;syncSort();apply();
  });
  if(simple||total<2||options.sortable===false||rowElements.some(row=>row.cells[index]?.querySelector('input,select,button,a,details'))) return null;
  th.replaceChildren(button);return button;
 });
 const mobileSort=dom('select',null,{'aria-label':'Sort '+caption});
 if(sortButtons.some(Boolean)){
  mobileSort.append(dom('option','Loaded order',{value:'none'}));
  sortButtons.forEach((button,index)=>{
   if(!button)return;
   mobileSort.append(dom('option',headers[index]+' ↑',{value:index+':ascending'}),dom('option',headers[index]+' ↓',{value:index+':descending'}));
  });
  mobileSort.addEventListener('change',()=>{
   const [index,direction]=mobileSort.value.split(':');
   sortIndex=direction?Number(index):-1;sortDirection=direction||'none';page=1;syncSort();apply();
  });
  const label=dom('label','Sort by',{class:'table-mobile-sort'});label.append(mobileSort);bar.append(label);
 }
 /** Keep one accessible sort state in the header and DOM order in the table body. */
 function syncSort(){
  sortButtons.forEach((button,index)=>{if(button)table.tHead.rows[0].cells[index].setAttribute('aria-sort',sortIndex===index?sortDirection:'none');});
  mobileSort.value=sortDirection==='none'?'none':sortIndex+':'+sortDirection;
 }
 /** Sort plain-text columns only; controls and rich row actions retain their original order. */
 function orderedRows(matches){
  if(sortDirection==='none'||sortIndex<0)return matches;
  return [...matches].sort((a,b)=>{
   const aCell=a.cells[sortIndex],bCell=b.cells[sortIndex];
   if(aCell?.querySelector('input,select,button,a,details')||bCell?.querySelector('input,select,button,a,details'))return 0;
   const av=aCell.textContent.trim(),bv=bCell.textContent.trim();
   const aNumber=Number(av.replaceAll(',','')),bNumber=Number(bv.replaceAll(',',''));
   const result=av!==''&&bv!==''&&Number.isFinite(aNumber)&&Number.isFinite(bNumber)?aNumber-bNumber:av.localeCompare(bv,undefined,{numeric:true,sensitivity:'base'});
   return sortDirection==='ascending'?result:-result;
  });
 }
 /** Filter by search text, then show only the current page of matches. */
 function apply(targetRow){
  const query=input.value.trim().toLowerCase();
  clearSearch.hidden=!input.value;
  const matches=orderedRows(rowElements.filter(row=>{
   const match=!query||(texts.get(row)||'').includes(query);
   // Printing can include later pages without disclosing rows excluded by the search.
   row.toggleAttribute('data-print-match',match);
   return match;
  }));
  if(targetRow)page=Math.floor(matches.indexOf(targetRow)/pageSize)+1;
  const pages=Math.max(1,Math.ceil(matches.length/pageSize));
  page=Math.min(Math.max(page,1),pages);
  // A temporary review jump must not replace the caller's saved list position.
  if(reviewOrigin&&!targetRow){reviewOrigin=null;returnButton.hidden=true;}
  if(!reviewOrigin)Object.assign(saved,{query:input.value,page,pageSize,sortIndex,sortDirection});
  options.onListChange?.(saved,matches.map(row=>sourceIndex.get(row)));
  const start=(page-1)*pageSize,visible=new Set(matches.slice(start,start+pageSize));
  // Restore the loaded order when a user clears the sort.
  for(const row of matches)body.append(row);
  body.append(noMatch);
  rowElements.forEach(row=>{row.hidden=!visible.has(row);});
  noMatch.hidden=matches.length>0||total===0;
  const from=matches.length?start+1:0,to=start+visible.size;
  count.textContent=query?`Showing ${from}–${to} of ${matches.length} matching (${total} loaded)`:matches.length?`Showing ${from}–${to} of ${total} loaded`:`0 rows`;
  pager.hidden=matches.length<=pageSize;
  pageJump(pager,caption,page,pages,openPage);
  pager.querySelector('.ui-pagination-status').textContent=`Page ${page} of ${pages}`;
  pager.querySelectorAll('button')[0].disabled=page<=1;
  pager.querySelectorAll('button')[1].disabled=page>=pages;
 }
 /** Bring a validation error into view while preserving compatible filters and sorting. */
 wrap.revealRow=function(control){
  const row=control.closest('tr');
  if(!row?.hidden||!texts.has(row))return;
  if(!texts.get(row).includes(input.value.trim().toLowerCase()))input.value='';
  apply(row);
 };
 /** Visit an off-page edit without losing the teacher's search and page on the next save. */
 wrap.reviewRow=function(control){
  if(!control.closest('tr')?.hidden)return;
  if(!returnButton){
   returnButton=actionButton({label:'Return to previous view',iconName:'ArrowLeft',onClick:()=>{
    input.value=reviewOrigin.query;page=reviewOrigin.page;
    apply();input.focus();
   }});
   bar.prepend(returnButton);
  }
  reviewOrigin??={query:input.value,page};
  returnButton.hidden=false;
  wrap.revealRow(control);
 };
 // In editable rosters Enter in search must never submit a partially filled form.
 if(options.entrySelector){
  input.enterKeyHint='next';
  input.addEventListener('keydown',event=>{
   if(event.key!=='Enter'||event.isComposing)return;
   event.preventDefault();
   if(!input.value.trim())return;
   const found=rowElements.filter(row=>row.hasAttribute('data-print-match'));
   if(found.length===1)found[0].querySelector(options.entrySelector)?.focus();
  });
 }
 input.addEventListener('input',()=>{page=1;apply();});
 bar.append(sizeLabel);
 wrap.append(bar);
 // The scroll box keeps long tables inside the panel while the header stays visible.
 const scroll=dom('div',null,{class:'table-scroll'});scroll.append(table);wrap.append(scroll,pager);
 syncSort();
 apply();
 return wrap;
}

let dateRangeId=0;
/** Share accessible range errors without submitting a corrected search on the user's behalf. */
export function dateRangeFeedback(from,to,label,onSwap){
 const id='range-note-'+(++dateRangeId);
 const message=dom('p',null,{role:'alert',id});
 const swap=actionButton({label:'Swap '+label+' dates',onClick:()=>{
  [from.value,to.value]=[to.value,from.value];
  check();onSwap?.();from.focus();
 }});
 const panel=dom('div',null,{class:'ui-date-feedback'});
 panel.append(message,swap);
 /** Keep the explanation attached to both fields until the range is usable. */
 function check(){
  const invalid=Boolean(from.value&&to.value&&from.value>to.value);
  panel.hidden=!invalid;
  if(invalid&&!message.textContent)message.textContent='Choose a start date on or before the end date.';
  if(!invalid)message.textContent='';
  for(const field of [from,to]){
   if(invalid){
    field.setAttribute('aria-invalid','true');
    field.setAttribute('aria-describedby',id);
   }else{
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
   }
  }
  return !invalid;
 }
 for(const field of [from,to])field.addEventListener('input',check);
 check();
 return {panel,check};
}

/** Render one page of an authorized server-backed table; the owner fetches and scopes every page. */
export function serverTable(caption,headers,rows,{state,total,onChange,sortOptions=[],rowHeader=false,filters=[],validate,dateFeedback,defaultOrder='asc',hasMore=false,pagerLabel=caption}={}){
 const wrap=dom('div',null,{class:'table-tools'}),form=dom('form',null,{class:'table-bar table-server-controls','aria-label':'Filter '+caption});
 const search=dom('input',null,{type:'search',maxlength:100,placeholder:'Search '+caption.toLowerCase(),'aria-label':'Search '+caption.toLowerCase()});search.value=state.query||'';
 const sort=dom('select',null,{'aria-label':'Sort '+caption});for(const item of sortOptions)sort.append(dom('option',item.label,{value:item.value}));sort.value=state.sort;
 const order=dom('select',null,{'aria-label':'Sort direction'});order.append(dom('option','Ascending',{value:'asc'}),dom('option','Descending',{value:'desc'}));order.value=state.order;
 if(sortOptions[0]?.value===''){
  order.disabled=!sort.value;
  sort.addEventListener('change',()=>{order.disabled=!sort.value;if(!sort.value)order.value=defaultOrder;});
 }
 const size=dom('select',null,{'aria-label':'Rows per page for '+caption});for(const n of TABLE_PAGE_SIZES)size.append(dom('option',String(n),{value:String(n)}));size.value=String(state.pageSize);
 const submit=actionButton({label:'Search',iconName:'Search',variant:'primary'});submit.type='submit';
 const clear=actionButton({label:'Clear filters',iconName:'Close',onClick:()=>{
  for(const {key} of filters)state[key]='';
  Object.assign(state,{query:'',sort:sortOptions[0]?.value||'',order:defaultOrder,page:1});onChange();
 }});
 const actions=dom('div',null,{class:'ui-filter-actions'});actions.append(submit,clear);
 form.append(formField('Search',search),...filters.map(item=>formField(item.label,item.control)),...(sortOptions.length?[formField('Sort by',sort),formField('Order',order)]:[]),formField('Rows per page',size),actions);
 /** Keep a way back to the full list after a failed search, even if the text is deleted. */
 function refreshClear(){
  clear.hidden=!(state.query||search.value||filters.some(item=>item.control.value||state[item.key])||sortOptions.length&&(sort.value!==sortOptions[0].value||order.value!==defaultOrder));
 }
 if(dateFeedback)form.append(dateFeedback.panel);
 refreshClear();form.addEventListener('input',refreshClear);
 form.addEventListener('submit',event=>{
  event.preventDefault();if(validate&&!validate())return;
  for(const {key,control} of filters)state[key]=control.value;
  Object.assign(state,{query:search.value.trim(),sort:sort.value,order:order.value,pageSize:Number(size.value),page:1});onChange();
 });
 for(const control of [sort,order,size,...filters.map(item=>item.control).filter(el=>el.tagName==='SELECT')])control.addEventListener('change',()=>form.requestSubmit());
 const scroll=dom('div',null,{class:'table-scroll table-scroll--remote'});scroll.append(dataTable(caption,headers,rows,{rowHeader}));
 const count=dom('p',tableRange(state.page,state.pageSize,rows.length,total),{class:'table-count',role:'status'});
 const pages=total==null?null:Math.max(1,Math.ceil(total/state.pageSize));
 const next=pages===null?hasMore:state.page<pages;
 const pager=pagination({page:state.page,pages,hasPrevious:state.page>1,hasNext:next,label:pagerLabel,
  onPrevious:()=>{state.page--;onChange();},onNext:()=>{state.page++;onChange();},onPage:value=>{state.page=value;onChange();}});
 pager.hidden=state.page===1&&!next;
 wrap.append(form,count,scroll,pager);return wrap;
}

export function emptyState({title='No records yet',description,action,level=4,iconName}={}){
 const state=dom('div',null,{class:'ui-empty-state'});
 state.append(dom('h'+([3,4,5].includes(level)?level:4),title));
 if(iconName){const glyph=icon(iconName);glyph.classList.add('ui-empty-state-icon');state.prepend(glyph);}
 if(description)state.append(dom('p',description));
 if(action)state.append(actionButton(action));
 return state;
}

let retryId=0;
/** Connect a retry to its explanation without pulling focus away from another task. */
export function offerRetry(button,message){
 if(!message.id)message.id='read-error-'+(++retryId);
 button.setAttribute('aria-describedby',message.id);
 button.classList.add('ui-read-retry');
 if(document.activeElement===document.body&&button.isConnected)button.focus();
}

export function actionButton({label,onClick,className='',variant='secondary',current=false,ariaLabel,iconName,iconOnly=false}={}){
 const button=uiElement('button',{className:['ui-action','ui-action--'+variant,className,iconOnly?'ui-action--icon':''].filter(Boolean).join(' '),attributes:{type:'button','aria-label':iconOnly?(ariaLabel||label):ariaLabel,...(iconOnly?{title:ariaLabel||label}:{})}});
 if(iconName){const glyph=icon(iconName);glyph.classList.add('ui-icon--'+String(iconName).toLowerCase());button.append(glyph);}
 const labelNode=dom('span',label,{class:iconOnly?'ui-visually-hidden':''});button.append(labelNode);
 if(current){button.classList.add('is-active');button.setAttribute('aria-current','page');}
 if(typeof onClick==='function')button.addEventListener('click',onClick);
 return button;
}

/** Pair each version with its own touch target for attendance and results review. */
export function editChoice(label,text,onClick){
 const choice=dom('div',null,{class:'marks-choice'});
 choice.append(dom('span',text),actionButton({label,onClick}));
 return choice;
}

/** Keep the return action and the named destination together on small screens. */
export function classNavigation(back,label,onNext){
 const bar=dom('div',null,{class:'ui-class-navigation'});
 bar.append(back);
 if(label)bar.append(actionButton({label,iconName:'ArrowRight',onClick:onNext}));
 return bar;
}

/** Keep the original submit control and progress announcement in one roster toolbar. */
export function rosterActions(label,progress,resume,save){
 const bar=listActions(label,resume,save);
 bar.classList.add('ui-roster-actions');
 bar.prepend(progress);
 return bar;
}

/** Group list shortcuts without changing their event handlers or tab order. */
export function listActions(label,...buttons){
 const group=dom('div',null,{class:'ui-list-actions',role:'group','aria-label':label});
 group.append(...buttons);
 return group;
}

export function printButton(label,onClick){
 return actionButton({label,iconName:'Print',onClick});
}

/** Keep the printed scope and return destination specific to the open receipt. */
export function receiptActions(box,label,onReturn,verify){
 const message=dom('span',null,{role:'status',hidden:true});
 const print=printButton(label,async()=>{
  if(print.disabled)return;
  const hadFocus=document.activeElement===print;
  const restore=()=>{
   if(hadFocus&&print.isConnected&&document.activeElement===document.body)print.focus();
  };
  print.disabled=true;
  message.hidden=false;message.textContent='Checking receipt…';
  try{
   if(verify&&!await verify())return;
   if(!print.isConnected||!box.contains(print))return;
   message.hidden=true;message.textContent='';
   printReport(box,()=>queueMicrotask(restore));
  }catch{
   message.textContent='Could not verify or print this receipt. Please try again.';
  }finally{
   print.disabled=false;restore();
   if(message.textContent==='Checking receipt…')message.hidden=true;
  }
 });
 const actions=listActions('Receipt actions',print,message);
 if(onReturn)actions.append(actionButton({label:'Back to payments',iconName:'ArrowLeft',onClick:onReturn}));
 return actions;
}

/** Render a compact, keyboard-accessible page navigator for server-backed lists. */
export function pagination({page=1,pages=null,onPage,hasPrevious=false,hasNext=false,onPrevious,onNext,label='Records'}={}){
 const nav=dom('nav',null,{class:'ui-pagination','aria-label':label+' pages'});
 const previous=actionButton({label:'Previous',iconName:'ArrowLeft',variant:'secondary',onClick:onPrevious});
 const next=actionButton({label:'Next',iconName:'ArrowRight',variant:'secondary',onClick:onNext});
 previous.disabled=!hasPrevious;next.disabled=!hasNext;
 const status=dom('span',`Page ${page}`,{class:'ui-pagination-status','aria-live':'polite'});
 nav.append(previous,status,next);
 if(pages&&onPage){
  status.textContent='Page '+page+' of '+pages;
  pageJump(nav,label,page,pages,onPage);
 }
 return nav;
}

/** Build one consistent selector for views whose content is owned by the caller. */
export function tabBar({label='Sections',items=[],selected=null,onChange}={}){
 const element=dom('div',null,{class:'ui-tabs',role:'tablist','aria-label':label});
 const buttons=items.map(item=>{
  const button=actionButton({label:item.label,iconName:item.iconName,variant:'quiet',className:'ui-tab',ariaLabel:item.ariaLabel,onClick:()=>{select(item.value);onChange?.(item.value);}});
  button.dataset.value=item.value;button.setAttribute('role','tab');element.append(button);return button;
 });
 /** Synchronize selection after a route change without triggering another navigation. */
 function select(value){
  buttons.forEach((button,index)=>{const active=items[index].value===value;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;button.classList.toggle('is-active',active);});
  revealTab();
 }
 /** Shift only the strip so a restored tab cannot displace the current form. */
 function revealTab(){
  if(!element.isConnected||element.scrollWidth<=element.clientWidth)return;
  const active=buttons.find(button=>button.tabIndex===0);
  if(!active)return;
  const strip=element.getBoundingClientRect(),tab=active.getBoundingClientRect();
  if(tab.left<strip.left||tab.width>strip.width)element.scrollLeft+=tab.left-strip.left;
  else if(tab.right>strip.right)element.scrollLeft+=tab.right-strip.right;
 }
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(revealTab).observe(element);
 element.addEventListener('keydown',event=>{
  const index=buttons.indexOf(document.activeElement);if(index<0)return;
  const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:event.key==='ArrowRight'?(index+1)%buttons.length:event.key==='ArrowLeft'?(index+buttons.length-1)%buttons.length:null;
  if(next!==null){event.preventDefault();buttons[next].focus();buttons[next].click();}
 });
 select(selected);return{element,buttons,select};
}

/**
 * Remember only list controls on this history entry. Never persist records,
 * cursors, selections or drafts. Navigation and access changes start fresh.
 */
export function listMemory(scope){
 const key=JSON.stringify(scope);
 /** Ignore unrelated page state and restore only known, scalar controls. */
 function read(name,defaults){
  const values={...defaults};
  if(!scope[1]||typeof history==='undefined')return values;
  const memory=history.state?.schoolLists;
  if(memory?.key!==key)return values;
  for(const [field,initial] of Object.entries(defaults)){
   const value=memory.views?.[name]?.[field];
   if(typeof initial==='string'&&typeof value==='string'&&value.length<=100)values[field]=value;
   if(field==='sortIndex'&&Number.isSafeInteger(value)&&value>=-1)values[field]=value;
   if(field==='pageSize'&&TABLE_PAGE_SIZES.includes(value))values[field]=value;
   if(field==='page'&&Number.isSafeInteger(value)&&value>0)values[field]=value;
  }
  return values;
 }
 /** Retain other controls on this entry when one table changes. */
 function save(name,controls){
  if(!scope[1]||typeof history==='undefined')return;
  try{
   const state=history.state,previous=state?.schoolLists;
   const views=previous?.key===key?previous.views:{};
   history.replaceState({...state,schoolLists:{key,views:{...views,[name]:controls}}},'');
  }catch{/* History may be disabled or rate limited. Filters still work in memory. */}
 }
 return {read,save};
}

/** Switch between clearly labeled views while callers own lazy loading and cleanup. */
export function viewPanels(groups,{label='Choose a view',onSelect}={}){
 const loaded=new Set();
 const panelId='view-panel-'+crypto.randomUUID();
 const panels=groups.map((group,index)=>{const panel=dom('section',null,{class:'ui-view-panel',id:panelId+'-'+index,role:'tabpanel','aria-label':group.label});panel.append(...group.nodes);panel.hidden=index!==0;return panel;});
 const bar=tabBar({label,items:groups.map((group,index)=>({value:String(index),label:group.label,iconName:group.iconName})),selected:'0',onChange:value=>open(Number(value))});
 bar.element.classList.add('ui-view-switcher');
 bar.element.prepend(dom('span','View',{class:'ui-view-switcher-label','aria-hidden':'true'}));
 bar.buttons.forEach((button,index)=>{button.classList.add('ui-view-choice');button.setAttribute('aria-controls',panels[index].id);});
 /** Show the selected view and load it once; failed loads remain retryable. */
 async function open(index){
  if(!panels[index])return;
  panels.forEach((panel,i)=>{panel.hidden=i!==index;});
  bar.select(String(index));onSelect?.(groups[index].label);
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
 const tones={recorded:'success',reversed:'warning',active:'success',verified:'success',approved:'success',submitted:'success',published:'success',paid:'success',present:'success',absent:'danger',overdue:'danger',late:'warning',authorised_leave:'info',reviewed:'info',not_taken:'neutral',open:'warning',draft:'warning',pending:'info',closed:'neutral',ended:'neutral',cancelled:'neutral',suspended:'danger',revoked:'danger',merged:'info'};
 const icons={recorded:'Check',reversed:'Undo',active:'Check',verified:'Check',approved:'Check',submitted:'Check',published:'Check',paid:'Check',present:'Check',absent:'Alert',overdue:'Alert',late:'Clock',authorised_leave:'Clock',reviewed:'Check',not_taken:'Clock',open:'Clock',draft:'Draft',pending:'Clock',closed:'Clock',ended:'Clock',cancelled:'Clock',suspended:'Alert',revoked:'Alert',merged:'Clock'};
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
 // Sort and paging controls are secondary: they stay inline on wide screens and sit behind a toggle on phones.
 const more=uiElement('div',{className:'ui-filter-more'});
 const toggle=uiElement('button',{text:extraFilters.some(item=>item.key==='sort')?'Sort and rows per page':'Rows per page',className:'ui-filter-more-toggle',attributes:{type:'button','aria-expanded':'false'}});
 toggle.addEventListener('click',()=>{const open=more.classList.toggle('is-open');toggle.setAttribute('aria-expanded',String(open));});
 more.append(toggle);
 const secondary=new Set(['sort','order','page_size']);
 const additional=extraFilters.map(filter=>{
  const control=uiElement('select',{attributes:{'aria-label':filter.label}});
  for(const option of filter.options||[])control.append(uiElement('option',{text:option.label,attributes:{value:option.value}}));
  control.value=filter.value||'';
  const field=uiElement('label',{text:filter.label,className:'ui-filter-status'});field.append(control);(secondary.has(filter.key)?more:form).append(field);
  control.addEventListener('change',()=>{
   if(filter.key==='academic_year_id'){
    const section=additional.find(item=>item.key==='section_id')?.control;
    if(section)section.value='';
   }
   refreshClear();if(!busy)form.requestSubmit();
  });
  return{key:filter.key,control};
 });
 const actions=uiElement('div',{className:'ui-filter-actions'});
 const apply=actionButton({label:'Search',iconName:'Search',variant:'primary'});apply.type='submit';
 const clear=actionButton({label:'Clear filters',iconName:'Close',variant:'secondary'});
 const result=uiElement('p',{className:'ui-filter-results',attributes:{role:'status','aria-live':'polite','aria-atomic':'true'}});
 actions.append(apply,clear);form.append(actions);
 if(more.querySelector('label'))form.append(more);
 if(searchDisabled){
  const hint=uiElement('p',{text:'Search is unavailable with your current access. You can still browse the records shared with you.',className:'ui-filter-hint',attributes:{id:'filter-hint-'+crypto.randomUUID()}});
  search.setAttribute('aria-describedby',hint.id);form.append(hint);
 }
 form.append(result);
 let busy=false;
 const refreshClear=()=>{clear.hidden=!(search.value||select.value||query||status||additional.some(item=>item.key!=='page_size'&&item.key!=='order'&&item.control.value));};
 search.addEventListener('input',refreshClear);
 // Clear only a submitted query, retaining class, year, status and sort.
 if(query&&!searchDisabled){
  const resetQuery=()=>{
   if(busy)return;
   search.value='';search.focus();form.requestSubmit();
  };
  const reset=actionButton({label:'Clear search',iconName:'Close',variant:'quiet',onClick:resetQuery});
  if(status||additional.some(({key,control})=>!['page_size','order'].includes(key)&&control.value))actions.insertBefore(reset,clear);
  search.addEventListener('keydown',event=>{
   if(event.key!=='Escape'||event.isComposing)return;
   event.preventDefault();event.stopPropagation();resetQuery();
  });
 }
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
 return{element:form,focus:label=>{
  const target=[...form.elements].find(el=>el.getAttribute('aria-label')===label&&el.offsetParent&&!el.disabled);
  (target||(!searchDisabled?search:statuses.length?select:apply)).focus();
 },updateResults:({count=0,page=1,pageSize=25,hasPagination=false,hasMore=false})=>{
  result.textContent=hasPagination?tableRange(page,pageSize,count,hasMore?null:(page-1)*pageSize+count)+(hasMore?' · More available':''):`${count} ${count===1?'record':'records'}`;
 }};

}

/** Keep refund receipts separate from the original numbered payment receipts. */
export function adjustmentReceipts(statement,review){
 const panel=dom('section',null,{'aria-label':'Credits and refunds'});
 if(statement.transfers?.length)panel.append(dom('h5','Credit history'));
 for(const t of statement.transfers||[]){
  const entry=dom('details'),amount=t.currency+' '+t.amount;
  const receipt=dom('section',null,{'aria-label':'Credit receipt'});
  const partial=!t.reversed_at&&t.reversals?.length;
  entry.append(dom('summary',(t.reversed_at?'Reversed credit ':partial?'Partially reversed credit ':'Applied ')+amount+' to '+t.target+' · '+t.recorded_at.slice(0,10)),receipt);
  receipt.append(dom('h5',t.reversed_at?'Credit receipt (reversed)':partial?'Credit receipt (partially reversed)':'Credit receipt'),dom('p',statement.student.display_name),
   dom('p','Receipt CR-'+t.id),dom('p','Recorded '+new Date(t.recorded_at).toLocaleString()),
   dom('p','From '+t.source+' · '+t.source_period),dom('p','To '+t.target+' · '+t.target_period),
   dom('p',(t.reversals?.length?'Original credit: ':'Credit applied: ')+amount,{class:'total'}),
   ...(t.reversals||[]).map(r=>dom('p','Reversed '+t.currency+' '+r.amount+' · '+new Date(r.recorded_at).toLocaleString()+' · RV-'+r.id)),
   ...(t.reversals?.length?[dom('p','Still applied: '+t.currency+' '+t.remaining,{class:'total'})]:[]),
   dom('p','Existing credit used. No new payment received.'),
   printButton('Print credit receipt',()=>printReport(receipt)));
  if(review)review(entry,t);
  panel.append(entry);
 }
 if(!statement.refunds?.length)return panel.childElementCount?panel:document.createDocumentFragment();
 panel.append(dom('h5','Refunds'));
 for(const refund of statement.refunds){
  const entry=dom('details'),amount=refund.currency+' '+refund.amount;
  const receipt=dom('section',null,{'aria-label':'Refund receipt'});
  entry.append(dom('summary','Refunded '+amount+' · '+refund.recorded_at.slice(0,10)),receipt);
  receipt.append(dom('h5','Refund receipt'),dom('p',statement.student.display_name+' · '+refund.description),
   dom('p','Receipt RF-'+refund.id),dom('p','Recorded '+new Date(refund.recorded_at).toLocaleString()),
   dom('p','Amount returned: '+amount,{class:'total'}),printButton('Print refund receipt',()=>printReport(receipt)));
  panel.append(entry);
 }
 return panel;
}
