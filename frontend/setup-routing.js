import {setupMeta} from './setup-meta.js';
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const routes=Object.entries(setupMeta).map(([table,meta])=>{
 const keys=[];
 const pattern=meta.route.split('/').map(segment=>{
  if(segment.startsWith(':')){keys.push(segment.slice(1));return '('+uuid+')';}
  return segment.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 }).join('/');
 const forms=['students','guardians','guardian_links','enrolments','programmes','grades','sections','subjects'];
 // The academic-year shortcut opens a new term at a school-scoped URL.
 const suffix=forms.includes(table)?'(?:/('+uuid+'|new)(/edit)?)?':table==='terms'?'(?:/('+uuid+'|new))?':'(?:/('+uuid+'))?';
 return{table,keys,pattern:new RegExp('^'+pattern+suffix+'$')};
});
export function setupRoute(pathname){
 for(const route of routes){const match=route.pattern.exec(pathname);if(!match)continue;
  const values=Object.fromEntries(route.keys.map((key,i)=>[key,match[i+1]]));
  const id=match[route.keys.length+1]||null,editing=!!match[route.keys.length+2];if(id==='new'&&editing)return null;
  return{table:route.table,tenantId:values.tenantId,schoolId:values.schoolId||null,id:id==='new'?null:id,...(id==='new'?{action:'create'}:editing?{action:'edit'}:{})};
 }return null;
}

/** Generate a setup URL only from a known route and validated identifiers. */
export function setupPath(table,tenantId,{schoolId=null,recordId=null}={}){
 const route=setupMeta[table]?.route;
 if(!route||!new RegExp('^'+uuid+'$').test(tenantId))return null;
 if(route.includes(':schoolId')&&!new RegExp('^'+uuid+'$').test(schoolId||''))return null;
 if(recordId&&!new RegExp('^'+uuid+'$').test(recordId))return null;
 let path=route.replace(':tenantId',encodeURIComponent(tenantId));
 if(route.includes(':schoolId'))path=path.replace(':schoolId',encodeURIComponent(schoolId));
 if(recordId)path+='/'+encodeURIComponent(recordId);
 return path;
}
