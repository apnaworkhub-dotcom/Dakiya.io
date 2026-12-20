import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {api} from './platform.mjs';
import {createApp} from './server.mjs';
import {database} from './database.mjs';
import {delivery} from './provider.mjs';
import {sourcePolicy,httpPeer,smtpWindows} from './network.mjs';
const origin='https://app.example.org';
const conf={domain:'mail.example.org',domainId:'domain_1',key:'re_fixture',postal:'Fixture'};
const relay={address:'93.184.216.34',hostname:'smtp.mail.example.org',user:'fixture',password:'fixture',ownershipVerified:true};
const body={from:'a@mail.example.org',to:'b@example.com',subject:'Example',text:'Sample',ip:'203.0.113.44'};
const enqueue=(store,sender)=>api(new Request(origin+'/v1/emails',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}),store,'org',{domainFor:sender.domain});
await test('Trusted ingress, source filtering by account and channel, IPv6 throttling',()=>{
 const check=sourcePolicy({org:{allowedSources:{api:['192.0.2.0/24','2001:db8::/64'],smtp:[]}}});
 assert(check('org','api','::ffff:192.0.2.14'));assert(check('org','api','2001:db8::1'));
 assert(!check('org','api','2001:db8:1::1'));assert(!check('org','smtp','192.0.2.14'));
 assert(check('second','smtp','192.0.2.14'));assert(check('org','dashboard','192.0.2.14'));
 assert.throws(()=>sourcePolicy({org:{allowedSources:{api:['192.0.2.3/33']}}}));
 const req={socket:{remoteAddress:'192.0.2.14'},get:()=>'198.51.100.4'};
 assert.equal(httpPeer(req,false),'192.0.2.14');assert.equal(httpPeer(req,true),null);
 req.socket.remoteAddress='127.0.0.1';assert.equal(httpPeer(req,true),'198.51.100.4');
 req.get=()=>'198.51.100.4, 127.0.0.1';assert.equal(httpPeer(req,true),null);
 const allow=smtpWindows();for(let i=1;i<=30;i++)assert(allow('2001:db8::'+i,'auth',1));
 assert(!allow('2001:db8::125','auth',2));assert(allow('2001:db8::125','auth',60002));
});
await test('HTTP dashboard, mailbox and bearer calls use separate IP rules behind one proxy',async()=>{
 const server=createServer(),store=database();
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  const {app}=createApp({origin,store,account:async()=>'org',providers:{org:{...conf,allowedSources:{dashboard:['192.0.2.1'],api:['192.0.2.2']}}},proxy:'loopback',webhook:'whsec_'+randomBytes(32).toString('base64')});
  server.on('request',app);
  const call=(path,address,payload,auth)=>fetch(origin+path,{method:payload?'POST':'GET',headers:{origin,'x-forwarded-for':address,'content-type':'application/json',...(auth?{authorization:'Bearer '+auth}:{})},body:payload?JSON.stringify(payload):undefined});
  for(const path of ['/dashboard','/v1/dashboard','/mail','/mail/api/list'])assert.equal((await call(path,'192.0.2.2')).status,403);
  assert.equal((await call('/mail','192.0.2.1, 192.0.2.2')).status,400);
  const {key}=await (await call('/v1/keys','192.0.2.1',{label:'fixture',scope:'send'})).json();
  assert(key);assert.equal((await call('/v1/emails','192.0.2.1',body,key)).status,403);
  assert.equal((await call('/v1/emails','192.0.2.2',body,key)).status,202);
 }finally{server.close();store.db.close()}
});
await test('Only an approved TLS relay can replace default delivery, no personal IP leaks or uncertain retries',async()=>{
 const store=database(),confFor=r=>({org:{...conf,outboundRelay:r}});
 for(const r of [{...relay,address:'127.0.0.1'},{...relay,hostname:'other.example.org'},{...relay,ownershipVerified:false}])assert.throws(()=>delivery(store,origin,confFor(r)));
 const calls=[],http=async url=>{assert(url.endsWith('/domains/domain_1'));return Response.json({name:conf.domain,status:'verified'})};
 const sender=delivery(store,origin,confFor(relay),http,opt=>{
  assert.equal(opt.host,relay.address);assert.equal(opt.tls.servername,relay.hostname);assert(opt.secure&&opt.tls.rejectUnauthorized);
  return {sendMail:async m=>{calls.push(m);if(calls.length===2)throw Error('Timeout');return {accepted:[body.to]}}};
 });
 assert.equal((await enqueue(store,sender)).status,202);
 assert.throws(()=>delivery(store,origin,{org:conf}),/Reconcile/);
 await sender.tick();assert.equal(calls.length,1);assert(!JSON.stringify(calls).includes(body.ip));
 await enqueue(store,sender);await sender.tick();await sender.tick();
 assert.equal(calls.length,2);assert.equal(store.db.prepare("SELECT count(*) AS n FROM messages WHERE state='review'").get().n,1);
 store.db.close();
});
