export function cookieName(settings,kind){return(settings.secure?'__Host-':'')+'myschool_'+kind;}
export function cookie(settings,kind,value,seconds){return cookieName(settings,kind)+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+seconds+(settings.secure?'; Secure':'');}
export function readCookie(header,name){const parts=(header||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));if(parts.length!==1)return null;const value=parts[0].slice(name.length+1);return/^[A-Za-z0-9_-]{43}$/.test(value)?value:null;}
