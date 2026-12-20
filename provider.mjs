import {joinReceived} from './mailbox.mjs';
import {customerRelay} from './relay.mjs';
import {Webhook} from 'svix';
import {createHmac} from 'node:crypto';
import {address,id} from './platform.mjs';
import express from 'express';

export function delivery(store,origin,settings={},request=fetch,createRelay,mailboxAllowed=()=>false){
 const {db,tx}=store;
 const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
 const routes=new Map();
 const domains=new Map(),owners=new Map(),verified=new Map(),byDomain=new Map();
 for(const [owner,conf] of Object.entries(settings)){
  if(!conf.key?.startsWith('re_')||!conf.domainId?.match(/^[\w-]{6,100}$/)||!conf.domain?.match(/^[a-z0-9.-]+\.[a-z]{2,}$/)||domains.has(conf.domain)||!conf.postal?.trim()||!owner)throw Error('Invalid dedicated sending domain configuration');
  if(conf.hook&&(!conf.hook.startsWith('https://')||!conf.hookSecret||conf.hookSecret.length<32||new URL(conf.hook).username))throw Error('Invalid outbound hook');
  const relay=customerRelay(conf,createRelay);
  const route=relay?.route||'resend';
  const previous=one('SELECT route FROM delivery_routes WHERE owner=?',owner)?.route||'resend';
  if(previous!==route&&one("SELECT 1 FROM messages WHERE owner=? AND mode='live' AND state IN ('queued','submitting','review') LIMIT 1",owner))
   throw Error('Reconcile the existing queue before changing the delivery route');
  run('INSERT OR REPLACE INTO delivery_routes VALUES(?,?)',owner,route);
  if(relay)routes.set(owner,relay);
  domains.set(conf.domain,owner);owners.set(owner,conf);byDomain.set(conf.domain,conf);
  for(const extra of conf.extraDomains||[]){
   if(!extra.domain?.match(/^[a-z0-9.-]+\.[a-z]{2,}$/)||domains.has(extra.domain)||!extra.domainId?.match(/^[\w-]{6,100}$/))throw Error('Invalid extra domain');
   domains.set(extra.domain,owner);byDomain.set(extra.domain,{...conf,domain:extra.domain,domainId:extra.domainId,receive:!!extra.receive});
  }
 }
 async function remote(c,path,payload,key){
  const response=await request('https://api.resend.com/'+path,{method:payload?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+c.key,'Content-Type':'application/json','User-Agent':'Dakiya/1.0',...(key?{'Idempotency-Key':key}:{})},body:payload?JSON.stringify(payload):undefined});
  if(!response.ok)throw Object.assign(Error('Provider rejected request'),{permanent:[400,401,403,404,422].includes(response.status)});
  return response.json();
 }
 async function domainCheck(c){
  if((verified.get(c.domain)||0)>Date.now())return;
  const d=await remote(c,'domains/'+c.domainId);
  if(d.name!==c.domain||d.status!=='verified')throw Error('Domain verification required');
  verified.set(c.domain,Date.now()+300000);
 }
 function event(m,kind,detail='',key=id()){
  run('INSERT OR IGNORE INTO events(id,owner,mail,kind,created,detail) VALUES(?,?,?,?,?,?)',key,m.owner,m.id,kind,Date.now(),detail);
 }
 async function send(m){
  const c=byDomain.get(m.sender.split('@')[1]);
  if(!c||domains.get(c.domain)!==m.owner)throw Error('Sender not enabled');
  await domainCheck(c);
  let content=m.body;
  const headers={};
  if(m.reply_id&&/^[^\r\n]{1,500}$/.test(m.reply_id))headers['In-Reply-To']=m.reply_id;
  if(m.campaign){
   const contact=one('SELECT token FROM contacts WHERE owner=? AND email=? AND consent>0 AND blocked=0',m.owner,m.recipient);
   if(!contact)return null;
   const link=origin+'/unsubscribe/'+contact.token;
   headers['List-Unsubscribe']='<'+link+'>';headers['List-Unsubscribe-Post']='List-Unsubscribe=One-Click';
   content+='\n\n'+c.postal+'\nUnsubscribe: '+link;
  }
  if(one('SELECT 1 FROM suppressions WHERE owner=? AND email=?',m.owner,m.recipient))return null;
  const relay=routes.get(m.owner);
  if(relay){
   // SMTP has no guaranteed idempotency. Never resend automatically after an uncertain handoff.
   if(!run("UPDATE messages SET state='submitting' WHERE id=? AND state='queued'",m.id).changes)throw Error('Unexpected queue state');
   return relay.submit(m,content,headers);
  }
  const info=await remote(c,'emails',{from:m.sender,to:[m.recipient],subject:m.subject,[m.format]:content,headers,tags:[{name:'dakiya_id',value:m.id}]},m.id);
  if(!info.id)throw Error('Missing provider ID');
  return info.id;
 }
 async function tick(){
  const now=Date.now();
  run("UPDATE messages SET state='review' WHERE state='submitting' AND lease<?",now);
  const m=tx(()=>{
   const next=one("SELECT * FROM messages WHERE mode='live' AND state='queued' AND due<=? AND lease<=? ORDER BY due LIMIT 1",now,now);
   if(!next)return;
   if(next.tries>=7||(next.first_try&&now-next.first_try>23*3600000)){
    run("UPDATE messages SET state='review' WHERE id=?",next.id);event(next,'review');return;
   }
   run('UPDATE messages SET lease=?,tries=tries+1,first_try=coalesce(first_try,?) WHERE id=?',now+60000,now,next.id);return next;
  });
  if(m)try{
   const provider=await send(m);
   const status=provider?'sent':'suppressed';
   tx(()=>{run('UPDATE messages SET state=?,provider=? WHERE id=?',status,provider,m.id);event(m,status)});
  }catch(e){
   if(one("SELECT 1 FROM messages WHERE id=? AND state='submitting'",m.id)){
    tx(()=>{run("UPDATE messages SET state='review' WHERE id=?",m.id);event(m,'review','Check relay outcome before resending')});
    return;
   }
   const stop=e.permanent||m.tries>=6;
   tx(()=>{run("UPDATE messages SET state=?,lease=? WHERE id=?",stop?'failed':'queued',Date.now()+30000*(2**m.tries),m.id);event(m,stop?'failed':'retry')});
  }
  for(const [owner,c] of owners){
   if(!c.hook)continue;
   const e=one('SELECT * FROM events WHERE owner=? AND attempts<8 AND retry<=? ORDER BY created LIMIT 1',owner,now);
   if(!e)continue;
   if(!run('UPDATE events SET attempts=attempts+1,retry=? WHERE id=? AND attempts=?',now+30000*(2**e.attempts),e.id,e.attempts).changes)continue;
   const payload=JSON.stringify({id:e.id,type:e.kind,message_id:e.mail,created:e.created});
   const ts=String(Math.floor(Date.now()/1000));
   const signature=createHmac('sha256',c.hookSecret).update(ts+'.'+payload).digest('hex');
   try{
    const response=await request(c.hook,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json','Dakiya-Timestamp':ts,'Dakiya-Signature':signature},body:payload});
    if(response.ok)run('UPDATE events SET attempts=9 WHERE id=?',e.id);
   }catch{}
  }
 }
 function mount(app,secret){
  if(!secret||!owners.size)return;
  const wh=new Webhook(secret);
  app.post('/hooks/email',express.raw({type:'application/json',limit:'1mb'}),async(req,res)=>{
   let payload;
   try{wh.verify(req.body,{'svix-id':req.get('svix-id'),'svix-timestamp':req.get('svix-timestamp'),'svix-signature':req.get('svix-signature')});payload=JSON.parse(req.body.toString('utf8'))}catch{return res.sendStatus(400)}
   const key='provider-'+req.get('svix-id'),data=payload.data,kind=payload.type?.replace(/^email\./,'');
   if(!data||!(/^[a-zA-Z0-9_-]{5,120}$/.test(data.email_id||'')))return res.sendStatus(400);
   if(one('SELECT 1 FROM events WHERE id=?',key))return res.sendStatus(200);
   if(kind==='received'){
    const recipients=[...new Set([data.to].flat().filter(x=>typeof x==='string').map(x=>x.toLowerCase()))];
    const to=recipients.find(r=>domains.has(r.split('@')[1]));
    if(!to)return res.sendStatus(200);
    const owner=domains.get(to.split('@')[1]),conf=byDomain.get(to.split('@')[1]);
    if(!conf.receive||!mailboxAllowed(owner))return res.sendStatus(200);
    await domainCheck(conf);
    const inbound=await remote(conf,'emails/receiving/'+data.email_id);
    const from=address(String(inbound.from).replace(/^[^<>]*<([^<>]+)>$/,'$1'));
    tx(()=>{
     const inserted=run('INSERT OR IGNORE INTO inbox VALUES(?,?,?,?,?,?,?,?)',data.email_id,owner,from,address(to),String(inbound.subject||'').slice(0,240),String(inbound.text||'').slice(0,32000),Date.now(),String(inbound.message_id||'').slice(0,500));
     if(inserted.changes)joinReceived(db,owner,data.email_id,inbound.headers?.['in-reply-to']||inbound.headers?.['In-Reply-To'],from,address(to));
     event({id:data.email_id,owner},'received','',key);
    });
    return res.sendStatus(200);
   }
   const m=one("SELECT * FROM messages WHERE mode='live' AND provider=?",data.email_id);
   if(!m)return res.sendStatus(data.tags?.dakiya_id?503:200);
   if(!['sent','delivered','delivery_delayed','bounced','complained','opened','clicked','failed','suppressed'].includes(kind))return res.sendStatus(200);
   tx(()=>{
    event(m,kind,String(data.bounce?.type||'').slice(0,50),key);
    if(['bounced','complained','suppressed'].includes(kind))run('INSERT OR IGNORE INTO suppressions VALUES(?,?,?,?)',m.owner,m.recipient,kind,Date.now());
    if(['delivered','bounced','complained','failed','suppressed'].includes(kind))run("UPDATE messages SET state=? WHERE id=? AND state NOT IN ('bounced','complained','suppressed')",kind,m.id);
   });
   res.sendStatus(200);
  });
 }
 return {mount,tick,hasHook:o=>!!owners.get(o)?.hook,all:o=>owners.has(o)?[...domains.keys()].filter(k=>domains.get(k)===o):['example.com'],domain:owner=>owners.get(owner)?.domain};
}
