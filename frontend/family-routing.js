const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const family=new RegExp('^/tenants/('+uuid+')/family(?:/children/('+uuid+')/(attendance|results))?$');
export const familyHomePath=tenantId=>'/tenants/'+encodeURIComponent(tenantId)+'/family';
export const familyAttendancePath=(tenantId,studentId)=>familyHomePath(tenantId)+'/children/'+encodeURIComponent(studentId)+'/attendance';
export const familyResultsPath=(tenantId,studentId)=>familyHomePath(tenantId)+'/children/'+encodeURIComponent(studentId)+'/results';
export function familyRoute(pathname){const match=family.exec(pathname);return match?{tenantId:match[1],studentId:match[2]||null,view:match[3]||'children'}:null;}
