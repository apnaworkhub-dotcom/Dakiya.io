// SHA-1 is used solely for compatibility with Pwned Passwords range lookups.
// The existing application password hasher is still responsible for storage.
import {createHash} from 'node:crypto';

export async function breachMatch(password,request=fetch){
  const hex=createHash('sha1').update(password,'utf8').digest('hex').toUpperCase();
  const response=await request('https://api.pwnedpasswords.com/range/'+hex.slice(0,5),{
    headers:{'Add-Padding':'true','User-Agent':'Dakiya-Password-Screening'},
    signal:AbortSignal.timeout(4500),redirect:'error',credentials:'omit',cache:'no-store'
  });
  if(response.status!==200)throw Error('Range unavailable');
  const body=await response.text();
  const rows=body.trim().split(/\r?\n/);
  if(rows.length<800||body.length>1000000||!rows.every(r=>/^[0-9A-F]{35}:\d+$/i.test(r)))
    throw Error('Invalid range');
  return rows.some(r=>r.slice(0,35).toUpperCase()===hex.slice(5)&&Number(r.slice(36))>0);
}

export async function screen(password,score,request=fetch){
  if([...password].length<12||Buffer.byteLength(password)>72)
    return [422,'Use at least 12 characters and at most 72 bytes. Some symbols take extra space.','password_length'];
  if(score(password,['dakiya','dakiya.io']).score<3)
    return [422,'This password is easy to guess. Try four unrelated words with a capital, a number and a symbol.','password_weak'];
  try{
    if(await breachMatch(password,request))
      return [422,'This password appeared in a data breach. Choose a different, unique password or use a password manager.','password_breached'];
  }catch{
    return [503,'We could not check this password against known breaches. Please try again shortly.','password_check_unavailable'];
  }
  return null;
}
