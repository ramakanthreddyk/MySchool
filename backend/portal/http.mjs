import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {setupError} from '../setup/service.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUIRES_STUDENT=new Set(['attendance','results','child-overview']);
const ALLOWED_KEYS=new Set(['studentId','limit','cursor']);

/**
 * Parse the canonical portal query. Unknown, repeated or out-of-range values are rejected before any owner runs.
 * Security: the studentId is only a filter; the owner still checks guardian authority and published state.
 */
function portalQuery(search,kind){
 const params=new URLSearchParams(search);
 const invalid=()=>new AuthError('VALIDATION_FAILED',422);
 for(const key of new Set(params.keys())){if((!ALLOWED_KEYS.has(key)&&!(kind==='notices'&&key==='purpose')&&!(kind==='results'&&key==='reportVersion'))||params.getAll(key).length!==1)throw invalid();}
 const studentId=params.get('studentId');
 if(studentId!==null&&!UUID.test(studentId))throw invalid();
 if(REQUIRES_STUDENT.has(kind)&&studentId===null)throw invalid();
 const limitText=params.get('limit');
 if(kind==='child-overview'&&(limitText!==null||params.has('cursor')))throw invalid();
 if(limitText!==null&&(!/^[1-9]\d{0,2}$/.test(limitText)||Number(limitText)>100))throw invalid();
 const cursor=params.get('cursor');
 if(cursor!==null&&(cursor===''||cursor.length>512))throw invalid();
 const versioned=params.has('reportVersion');
 if(versioned&&(params.get('reportVersion')!=='1'||cursor))throw invalid();
 const purpose=params.get('purpose');
 if(purpose!==null&&!['academic','transaction'].includes(purpose))throw invalid();
 return{studentId,...(versioned?{reportVersion:true}:{}),...(purpose?{purpose}:{}),limit:limitText===null?50:Number(limitText),cursor};
}

/**
 * Serve children, attendance and results through the guardian portal owners.
 * Security: requires the session cookie, rejects bearer headers and non-GET methods, and never returns data without a service.
 */
export function portalHttp({settings,service}={}){
 return async(req,res,url,headers,send)=>{
  const match=/^\/api\/v1\/tenants\/([^/]+)\/portal\/(children|attendance|results|notices|child-overview)$/.exec(url.pathname);
  if(!match)return false;
  const [,tenant,kind]=match;
  try{
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));
   if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
   if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);
   const query=portalQuery(url.search,kind);
   const ownerKind=kind==='child-overview'?'childOverview':kind;
   if(typeof service?.[ownerKind]!=='function')throw new AuthError('UNAVAILABLE',503);
   send(200,await service[ownerKind]({tenant,token,...query}));
  }catch(error){
   const safe=setupError(error);
   send(safe.status,{code:safe.code,message:'The family portal request could not be completed.',correlation_id:headers['X-Correlation-ID']});
  }
  return true;
 };
}
