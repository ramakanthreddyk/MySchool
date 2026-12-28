import assert from 'node:assert/strict';

/** Check the actual cascaded styles in each role, including phone overrides. */
export async function checkListActions(root,name){
 const group=root.getByRole('group',{name,exact:true});
 await group.waitFor();
 const buttons=group.getByRole('button');
 const geometry=await buttons.evaluateAll(items=>items.map(el=>{
  const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
  return {height:rect.height,radius:style.borderRadius,icon:!!el.querySelector('svg[aria-hidden=true]'),
   fits:rect.left>=-1&&rect.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1};
 }));
 assert.ok(geometry.length);
 for(const item of geometry){
  assert.ok(item.height>=44&&item.radius==='8px'&&item.icon&&item.fits,name+' '+JSON.stringify(item));
 }
}
