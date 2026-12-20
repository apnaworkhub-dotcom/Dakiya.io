import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {randomBytes,createHmac} from 'node:crypto';
import {Webhook} from 'svix';
import Stripe from 'stripe';
import {SignJWT,generateKeyPair,exportSPKI} from 'jose';
import {createApp,verifiedAccount} from './server.mjs';
import {database} from './database.mjs';
import {api,catalog,entitlement} from './platform.mjs';
import worker from './worker.mjs';
const now=Date.now(),store=database(),{db}=store;
const get=(s,...args)=>db.prepare(s).get(...args);
const key='sk_test_offline',secret='whsec_'+randomBytes(28).toString('hex'),client=new Stripe(key);
let session,checkouts=0;
client.checkout.sessions.create=async(data,opt)=>{
 assert.ok(opt.idempotencyKey);checkouts++;
 session={...data,id:'cs_example_'+checkouts,amount_total:data.line_items[0].price_data.unit_amount,currency:'usd',payment_intent:'pi_'+checkouts,url:'https://checkout.stripe.com/c/pay/offline'};
 return session
};
client.checkout.sessions.retrieve=async()=>session;
const webSecret='whsec_'+randomBytes(32).toString('base64'),wh=new Webhook(webSecret),hookSecret=randomBytes(32).toString('hex');
const server=createServer();server.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const origin='http://127.0.0.1:'+server.address().port;
let sent=[],hooks=[];
const transport=async(url,opts)=>{
 if(url.includes('/domains/'))return Response.json({name:'mail.example.org',status:'verified'});
 if(url.includes('/emails/receiving/'))return Response.json({from:'customer@example.org',text:'hello',subject:'Support',message_id:'<inbox@example.org>'});
 if(url==='https://events.example.org'){
  hooks.push(opts);return Response.json({ok:true})
 }
 if(url==='https://api.resend.com/emails'){sent.push(opts);return Response.json({id:'email_'+sent.length})}
 throw Error('Unexpected request');
};
const {app,tick}=createApp({origin,store,account:async req=>req.get('x-fixture')||null,
 mailboxAdmins:['alice','approved'],providers:{approved:{domain:'mail.example.org',domainId:'domain_1',key:'re_mock',receive:true,postal:'Sample business postal address',hook:'https://events.example.org',hookSecret}},
 webhook:webSecret,checkout:{key,secret,client},transport});
server.on('request',app);
const req=(path,owner='alice',body,headers={})=>fetch(origin+path,{method:body?'POST':'GET',redirect:'manual',headers:{origin,...(owner?{'x-fixture':owner}:{}),'content-type':'application/json',...headers},body:body?typeof body==='string'?body:JSON.stringify(body):undefined});
const post=(p,b,o='alice',h)=>req('/v1/'+p,o,b,h);
const dash=async(o='alice')=>(await req('/v1/dashboard',o)).json();
const email={from:'shop@example.com',to:'test@example.net',subject:'Hello',text:'Example'};
const buy=(sku='starter',term=1,o='payer')=>req('/billing/checkout',o,'sku='+sku+'&term='+term+'&amount=1&currency=zzz',{'content-type':'application/x-www-form-urlencoded'});
async function stripe(changes={},type='checkout.session.completed',live=false){
 const payload=JSON.stringify({type,livemode:live,data:{object:{...session,payment_status:'paid',...changes}}});
 return (await req('/billing/webhook',null,payload,{'stripe-signature':client.webhooks.generateTestHeaderString({payload,secret})})).status;
}
async function mailhook(type,mid,eventId='e_'+type){
 const body=JSON.stringify({type:'email.'+type,data:{email_id:mid,to:['in@mail.example.org']}}),timestamp=new Date();
 return (await req('/hooks/email',null,body,{'svix-id':eventId,'svix-timestamp':String(Math.floor(+timestamp/1000)),'svix-signature':wh.sign(eventId,timestamp,body)})).status;
}
try{
await test('Production sessions require a signed, unexpired token for this audience',async()=>{
 const pair=await generateKeyPair('RS256');
 const resolve=await verifiedAccount({issuer:'https://issuer.example',audience:'dakiya',publicKey:await exportSPKI(pair.publicKey)});
 const token=await new SignJWT({}).setProtectedHeader({alg:'RS256'}).setIssuer('https://issuer.example').setSubject('account-1').setAudience('dakiya').setIssuedAt().setExpirationTime('5m').sign(pair.privateKey);
 assert.equal(await resolve({get:()=>'__Host-dakiya='+token}),'account-1');
 assert.equal(await resolve({get:()=>'__Host-dakiya=bad'}),null);
});
await test('Sign-in, origin, validation, headers and sandbox restrictions',async()=>{
 assert.equal((await req('/dashboard',null)).status,401);
 assert.equal((await req('/v1/dashboard',null)).status,401);
 const ui=await req('/dashboard');
 assert.match(ui.headers.get('content-security-policy'),/script-src 'nonce-/);
 assert.equal(ui.headers.get('x-content-type-options'),'nosniff');
 assert.equal((await post('emails',email,'alice',{origin:'https://elsewhere.example'})).status,403);
 assert.equal((await post('emails',{...email,from:'x@other.example'})).status,403);
 assert.equal((await post('emails',{...email,subject:'Hi\r\n'})).status,400);
 assert.equal((await post('emails/batch',Array(101).fill(email))).status,400);
 assert.equal((await req('/billing/webhook',null,{})).status,400);
 assert.equal((await req('/hooks/email',null,{})).status,400);
});
await test('Batch deduplication, key scopes, revocation and tenant separation',async()=>{
 const {key}=await (await post('keys',{label:'Order updates',scope:'send'})).json();
 assert.equal(get('SELECT digest FROM api_keys').digest.length,64);
 const headers={authorization:'Bearer '+key,'idempotency-key':'batch-1'};
 assert.equal((await req('/v1/dashboard',null,null,headers)).status,403);
 const a=await (await post('emails/batch',[email,email],null,headers)).json();
 assert.equal(a.count,2);
 assert.deepEqual(await (await post('emails/batch',[email,email],null,headers)).json(),a);
 assert.equal((await post('emails/batch',[email],null,headers)).status,409);
 assert.equal((await dash('bob')).messages.length,0);
 assert.equal((await dash()).messages.length,2);
 assert.equal(sent.length,0);
 await post('keys/revoke',{id:(await dash()).keys[0].id});
 assert.equal((await post('emails',email,null,headers)).status,401);
});
await test('Quota overrun rolls back the entire batch',async()=>{
 assert.equal((await post('emails/batch',Array(100).fill(email))).status,429);
 assert.equal((await dash()).used,2);
});
await test('Scheduled delivery, cancellation, rescheduling and isolation',async()=>{
 const future=new Date(now+3600000).toISOString();
 const {id}=await (await post('emails',{...email,scheduled_at:future})).json();
 assert.equal((await post('emails/cancel',{id},'bob')).status,409);
 assert.equal((await post('emails/reschedule',{id,scheduled_at:future})).status,200);
 assert.equal((await post('emails/cancel',{id})).status,200);
 assert.equal(get('SELECT state FROM messages WHERE id=?',id).state,'cancelled');
});
await test('Campaign consent, merge tags, A/B split and one-click unsubscribe',async()=>{
 const contacts=['one','two','three'].map(name=>({name,email:name+'@example.com',segment:'News'}));
 assert.equal((await post('contacts',{contacts})).status,400);
 await post('contacts',{contacts,consent:true});
 await post('templates',{name:'Welcome',subject:'Hello {{name}}',body:'To {{email}}'});
 const token=get('SELECT token FROM contacts WHERE email=?',contacts[2].email).token;
 await req('/unsubscribe/'+token,null,'List-Unsubscribe=One-Click',{'content-type':'application/x-www-form-urlencoded'});
 await post('contacts',{contacts,consent:true});
 const b=await (await post('broadcasts',{campaign:'Welcome',from:email.from,segment:'News',template:'Welcome',subjectB:'Hey {{name}}'})).json();
 assert.equal(b.count,2);
 assert.equal(get('SELECT body FROM messages WHERE id=?',b.id).body,'To one@example.com');
 assert.equal(get('SELECT subject FROM messages WHERE id=?',b.ids[1]).subject,'Hey two');
 await post('simulate',{kind:'received',id:b.id});
 assert.equal((await dash()).inbox.length,1);
 await post('simulate',{kind:'bounced',id:b.id});
 const {id}=await (await post('emails',{...email,to:contacts[0].email})).json();
 assert.equal(get('SELECT state FROM messages WHERE id=?',id).state,'suppressed');
});
await test('Adaptive Pricing, all tiers, monthly and annual totals use trusted amounts',async()=>{
 for(const [sku,[price]] of Object.entries(catalog)){
  if(sku==='free')continue;
  for(const term of [1,12]){
   const r=await buy(sku,term,'acct-'+sku+'-'+term);assert.equal(r.status,303);
   assert.equal(session.amount_total,price*(term===1?1:10));assert.equal(session.currency,'usd');
   assert.equal(session.adaptive_pricing.enabled,true);assert.equal(session.mode,'payment');
  }
 }
 assert.equal((await buy('bad')).status,400);assert.equal((await buy('starter',1,null)).status,401);
});
await test('Signed payments, delayed completion, presentment recording, deduplication, refund hold',async()=>{
 assert.equal((await buy()).status,303);const count=checkouts;await buy();assert.equal(checkouts,count);
 assert.equal(await stripe({currency:'inr'}),400);
 assert.equal(await stripe({amount_total:1}),400);
 assert.equal(await stripe({client_reference_id:'another'}),400);
 assert.equal(await stripe({},'checkout.session.completed',true),400);
 assert.equal(await stripe({payment_status:'unpaid'}),200);
 assert.equal((await entitlement(store,'payer')).sku,'free');
 const details={presentment_details:{presentment_amount:46850,presentment_currency:'inr'}};
 assert.equal(await stripe(details,'checkout.session.async_payment_succeeded'),200);
 assert.equal(await stripe(details),200);
 const info=await dash('payer');
 assert.equal(info.purchases.length,1);assert.equal(info.purchases[0].amount,46850);assert.equal(info.purchases[0].currency,'inr');assert.equal(info.plan.sku,'starter');
 assert.equal(await stripe({},'charge.refunded'),200);
 assert.equal((await entitlement(store,'payer')).sku,'free');
});
await test('Mock provider verifies DNS, delivers email, signs events, receives inbound, suppresses bounces',async()=>{
 const live={...email,from:'shop@mail.example.org'};
 const queued=await (await post('emails',live,'approved')).json();
 assert.equal(queued.mode,'live');await tick();
 assert.equal(sent[0].headers['Idempotency-Key'],queued.id);
 const out=hooks[0];
 assert.equal(out.headers['Dakiya-Signature'],createHmac('sha256',hookSecret).update(out.headers['Dakiya-Timestamp']+'.'+out.body).digest('hex'));
 assert.equal(await mailhook('delivered','email_1'),200);
 assert.equal(await mailhook('delivered','email_1'),200);
 assert.equal(await mailhook('received','received_1'),200);
 assert.equal((await dash('approved')).inbox[0].body,'hello');
 assert.equal(await mailhook('bounced','email_1'),200);
 await post('emails',live,'approved');await tick();assert.equal(sent.length,1);
});
await test('Hosted sandbox blocks anonymous access and keeps simulated traffic isolated',async()=>{
 const env={DB:store};
 const run=(path,opts)=>worker.fetch(new Request('https://preview.example'+path,opts),env);
 assert.equal((await run('/v1/dashboard')).status,401);
 const headers={'oai-authenticated-user-id':'preview-person',origin:'https://preview.example','content-type':'application/json'};
 assert.equal((await run('/dashboard',{headers})).status,200);
 const r=await run('/v1/emails',{headers,method:'POST',body:JSON.stringify(email)});
 assert.equal((await r.json()).mode,'test');
 assert.equal((await (await run('/v1/dashboard',{headers})).json()).messages.length,1);
});
await test('New subscriber welcome runs once, including reimport and delay checks',async()=>{
 const who='welcome-user';
 await post('templates',{name:'Hi',subject:'Welcome {{name}}',body:'Hello {{name}}'},who);
 assert.equal((await post('workflows',{segment:'General',from:'news@example.com',templateName:'Hi',minutes:0},who)).status,200);
 const b={name:'Lina',email:'reader@example.com',consent:true};
 await post('contacts',b,who);await post('contacts',b,who);
 const d=await dash(who);
 assert.equal(d.messages.length,1);assert.equal(d.messages[0].state,'delivered');assert.equal(d.messages[0].subject,'Welcome Lina');
 assert.equal(d.used,1);
 assert.equal((await post('workflows',{segment:'General',from:'news@example.com',templateName:'Hi',minutes:-1},who)).status,400);
});
await test('Signed-in pricing forms, user rate limiting and checkout isolation',async()=>{
 const page=await (await req('/','checkout-test')).text();
 assert.equal(page.match(/<form class="buy"/g).length,3);
 assert.equal((await (await req('/',null)).text()).includes('<form class="buy"'),false);
 // A separate IP-limit window keeps this independent of the number of catalog tiers.
 const isolated=createServer();
 isolated.listen(0,'127.0.0.1');await new Promise(r=>isolated.once('listening',r));
 const base='http://127.0.0.1:'+isolated.address().port;
 isolated.on('request',createApp({origin:base,store,account:async req=>req.get('x-fixture')||null,checkout:{key,secret,client},transport}).app);
 const attempt=(sku,owner)=>fetch(base+'/billing/checkout',{method:'POST',redirect:'manual',
  headers:{origin:base,'x-fixture':owner},body:new URLSearchParams({sku,term:'1'})});
 try{
  for(let i=0;i<8;i++)assert.equal((await attempt('bad','limiter')).status,400);
  assert.equal((await attempt('bad','limiter')).status,429);
  assert.equal((await attempt('starter','different-user')).status,303);
  assert.equal((await attempt('pro50','different-user')).status,400);
  for(let i=0;i<19;i++)assert.equal((await attempt('bad','ip-test-'+i)).status,400);
  assert.equal((await attempt('bad','ip-test-over')).status,429);
 }finally{isolated.close()}
});
await test('Marketing consent is checked again before provider handoff',async()=>{
 await post('contacts',{name:'A',email:'a@example.org',segment:'News',consent:true},'approved');
 const r=await post('broadcasts',{campaign:'Updates',segment:'News',from:'shop@mail.example.org',subject:'Greetings',text:'Hello'},'approved');
 const {id}=await r.json();assert.ok(id);
 await post('contacts/unsubscribe',{email:'a@example.org'},'approved');
 const n=sent.length;await tick();assert.equal(sent.length,n);
 assert.equal(get('SELECT state FROM messages WHERE id=?',id).state,'suppressed');
});
await test('JS and Python clients submit only to the local sandbox',async()=>{
 const {Dakiya}=await import('./client.mjs');
 const {key:apiKey}=await (await post('keys',{label:'Testing clients',scope:'send'},'sdk')).json();
 const js=new Dakiya({origin,apiKey});
 assert.equal((await js.send(email)).mode,'test');
 const {execFile}=await import('node:child_process');
 const {promisify}=await import('node:util');
 const py=await promisify(execFile)('python3',['-B','-c','import os,json;from dakiya import Dakiya;print(Dakiya(os.environ["TEST_KEY"],os.environ["TEST_URL"]).send(json.loads(os.environ["TEST_MESSAGE"]))["mode"])'],{env:{...process.env,TEST_KEY:apiKey,TEST_URL:origin,TEST_MESSAGE:JSON.stringify(email)}});
 assert.equal(py.stdout.trim(),'test');
});
}finally{server.close();db.close()}
