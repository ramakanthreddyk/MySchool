/** Collect new contacts while keeping verification and messaging permission separate. */
export function contactEditor(editor,element,button){
 const section=element('section',null,{'aria-label':'New guardian contacts',class:'contact-collection'}),rows=[];let sequence=0;
 let existing=[];
 section.append(element('h4','Add contact details'),element('p','New contact details await verification before they can be used for messages.',{class:'note'}));
 /** Build the same comparison key for saved contacts and local drafts. */
 function key(kind,purpose,value){
  return JSON.stringify([kind,purpose,...(value===undefined?[]:[kind==='email'?value.toLowerCase():value])]);
 }
 /** Show the format or uniqueness issue beside the affected draft contact. */
 function validate(){
  const values=new Set(existing.filter(contact=>typeof contact.value==='string').map(contact=>key(contact.kind,contact.purpose,contact.value.trim())));
  const primary=new Set(existing.filter(contact=>contact.is_primary).map(contact=>key(contact.kind,contact.purpose)));
  for(const row of rows){
   const kind=row.kind.value,purpose=row.purpose.value,value=row.value.value.trim();
   row.value.inputMode=kind==='address'?'text':kind==='phone'?'tel':'email';
   let issue='';
   if(!value)issue='Enter the contact details.';
   else if(!value.isWellFormed()||/[\u0000-\u001f\u007f]/u.test(value))issue='Enter the contact details on one line.';
   else if(kind==='email'&&(value.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value)))issue='Enter an email address such as name@example.com.';
   else if(kind==='phone'&&!/^\+[1-9][0-9]{6,14}$/.test(value))issue='Enter a phone number with its country code, such as +491234567890.';
   const contactKey=key(kind,purpose,value),primaryKey=key(kind,purpose);
   if(!issue&&values.has(contactKey))issue='This contact already exists for this purpose.';
   if(!issue)values.add(contactKey);
   const primaryIssue=row.primary.checked&&primary.has(primaryKey)?'Only one contact of this kind can be primary for this purpose.':'';
   if(row.primary.checked)primary.add(primaryKey);
   row.value.setCustomValidity(issue);
   row.primary.setCustomValidity(primaryIssue);
   row.feedback.textContent=[row.touched?issue:'',primaryIssue].filter(Boolean).join(' ');
  }
 }
 const add=button('Add contact',()=>{
  if(rows.length>=20)return;const item=element('fieldset'),number=++sequence;
  item.append(element('legend','Contact '+number));
  const kind=element('select',null,{'aria-label':'Contact kind '+number});for(const value of ['email','phone','address'])kind.append(element('option',value.replace(/^./,c=>c.toUpperCase()),{value}));
  const feedbackId=editor.id+'-contact-'+number+'-error';
  const value=element('input',null,{type:'text',required:'required',maxLength:4000,'aria-label':'Contact value '+number,'aria-describedby':feedbackId});
  const purpose=element('select',null,{'aria-label':'Contact purpose '+number});for(const text of ['communication','emergency'])purpose.append(element('option',text.replace(/^./,c=>c.toUpperCase()),{value:text}));
  const primary=element('input',null,{type:'checkbox','aria-label':'Primary contact '+number,'aria-describedby':feedbackId});
  for(const [name,input]of [['Kind',kind],['Contact details',value],['Purpose',purpose],['Primary contact',primary]]){const label=element('label',name);label.append(input);item.append(label);}
  const feedback=element('p',null,{id:feedbackId,class:'setup-field-error','aria-live':'polite'});
  const row={kind,value,purpose,primary,feedback,touched:false};rows.push(row);
  value.addEventListener('input',()=>{row.touched=true;validate();});
  value.addEventListener('invalid',()=>{row.touched=true;validate();});
  item.addEventListener('change',validate);
  item.append(feedback,button('Remove contact '+number,()=>{rows.splice(rows.indexOf(row),1);item.remove();add.disabled=false;validate();}));
  section.insertBefore(item,add);add.disabled=rows.length>=20;validate();
 });section.append(add);editor.append(section);
 return{
  values:()=>rows.map(r=>({kind:r.kind.value,value:r.value.value.trim(),purpose:r.purpose.value,is_primary:r.primary.checked,channel_allowed:false})),
  setExisting:contacts=>{existing=contacts;validate();}
 };
}
