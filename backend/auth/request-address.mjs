import {isIP} from 'node:net';

/** Use the same address for native IPv4 and IPv4-mapped socket peers. */
export function canonicalAddress(value){
 if(isIP(value)===4)return value;
 if(isIP(value)!==6||value.includes('%'))return null;
 const address=new URL('http://['+value+']/').hostname.slice(1,-1);
 const mapped=/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(address);
 if(!mapped)return address;
 const high=parseInt(mapped[1],16),low=parseInt(mapped[2],16);
 return [high>>>8,high&255,low>>>8,low&255].join('.');
}

/** Only skip peers explicitly trusted to append the address of their caller. */
export function requesterAddress(req,settings){
 const peer=canonicalAddress(req.socket.remoteAddress)||'unknown';
 const trusted=settings.trustedProxyAddresses;
 const forwarded=req.headers['x-forwarded-for'];
 if(!trusted?.has(peer)||typeof forwarded!=='string')return peer;
 const chain=forwarded.split(',');
 for(let index=chain.length-1;index>=0;index--){
  const address=canonicalAddress(chain[index].trim());
  if(!address)return peer;
  if(!trusted.has(address))return address;
 }
 return peer;
}
