import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(process.cwd()+'/package.json');
const jwt=require('jsonwebtoken'),geo=require('geoip-lite');
const read=f=>readFileSync(f,'utf8');
assert(geo.lookup('8.8.8.8')?.country);
assert(['207.97.227.239','81.2.69.142','128.101.101.101','1.1.1.1'].some(ip=>geo.lookup(ip)?.city));
const config={secret:randomBytes(32),ipLock:true};
let role='user',revoked=new Set(),sent;
const ctx={jwt,config,sessionBytes:randomBytes,COOKIE:'sid',SESSION_DAYS:3,
  one:async(sql,p)=>sql.includes('dk_logged_out')?revoked.has(p[0]):{role,pv:'v'},
  run:async(sql,p)=>{if(sql.startsWith('INSERT'))revoked.add(p[0])},
  netKey:x=>x,clientIp:r=>r.ip,sha256:x=>createHash('sha256').update(x).digest('hex'),HttpError:Error};
const source=read('src/lib/auth.js');
const block=source.slice(source.indexOf('const BINDING='),source.indexOf('// A paid plan')).replaceAll('export ','');
const {setSession,checkSession,endSession}=Function(...Object.keys(ctx),block+';return {setSession,checkSession,endSession}')(...Object.values(ctx));
const req={cookies:{},ip:'network1'},opts={},res={cookie(k,v,o){req.cookies[k]=v;opts[k]=o},clearCookie(k){delete req.cookies[k]}};
await setSession(req,res,1);
assert.equal(opts.sid.maxAge,259200000);
assert(opts.sid.secure&&opts.sid.httpOnly&&opts.sid.sameSite==='lax');
const token=req.cookies.sid,payload=jwt.verify(token,config.secret);
assert.equal(payload.exp-payload.iat,259200);
req.ip='network2';
await checkSession(req,{role},payload,token);
await assert.rejects(checkSession({...req,cookies:{}},{role},payload,token));
const old={...req,cookies:{...req.cookies}};
await endSession(req,res);
assert(!req.cookies.sid&&!req.cookies['__Host-dk-device']);
await assert.rejects(checkSession(old,{role},payload,token));
role='admin';
await setSession(req,res,1);
req.ip='network3';
await assert.rejects(checkSession(req,{role},jwt.verify(req.cookies.sid,config.secret),req.cookies.sid));
role='user';
await setSession(req,res,1,{remember:false});
assert(!opts.sid.maxAge);
const sec=read('src/lib/security.js');
const notify=Function('geo','one','clientIp','device','sendSystemEmail','emailShell','textFooter',sec.slice(sec.indexOf('async function securityMail'))+';return securityMail')({lookup:()=>({city:'Lucknow',country:'IN'})},async()=>({email:'sample@example.org'}),()=> '192.0.2.1',()=> 'Chrome',(...args)=>sent=args,JSON.stringify,()=> '');
await notify({headers:{}},1,'google');
for(const part of sent.slice(2)){assert(part.includes('Lucknow, India'));assert(!part.includes('192.0.2.1'))}
console.log('Session and mail tests passed');
