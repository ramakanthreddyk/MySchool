// Collected contacts are separate from messaging permission and account proof.
export function contactEditor(editor,element,button){
 const section=element('section',null,{'aria-label':'New guardian contacts',class:'contact-collection'}),rows=[];let sequence=0;
 section.append(element('h4','Add contact details'),element('p','New contact details await verification before they can be used for messages.',{class:'note'}));
 const add=button('Add contact',()=>{
  if(rows.length>=20)return;const item=element('fieldset'),number=++sequence;
  item.append(element('legend','Contact '+number));
  const kind=element('select',null,{'aria-label':'Contact kind '+number});for(const value of ['email','phone','address'])kind.append(element('option',value.replace(/^./,c=>c.toUpperCase()),{value}));
  const value=element('input',null,{type:'text',required:'required',maxLength:4000,'aria-label':'Contact value '+number});
  const purpose=element('select',null,{'aria-label':'Contact purpose '+number});for(const text of ['communication','emergency'])purpose.append(element('option',text.replace(/^./,c=>c.toUpperCase()),{value:text}));
  const primary=element('input',null,{type:'checkbox','aria-label':'Primary contact '+number});
  for(const [name,input]of [['Kind',kind],['Contact details',value],['Purpose',purpose],['Primary contact',primary]]){const label=element('label',name);label.append(input);item.append(label);}
  const row={item,kind,value,purpose,primary};rows.push(row);
  item.append(button('Remove contact '+number,()=>{rows.splice(rows.indexOf(row),1);item.remove();add.disabled=false;}));section.insertBefore(item,add);add.disabled=rows.length>=20;
 });section.append(add);editor.append(section);
 return()=>rows.map(r=>({kind:r.kind.value,value:r.value.value,purpose:r.purpose.value,is_primary:r.primary.checked,channel_allowed:false}));
}
