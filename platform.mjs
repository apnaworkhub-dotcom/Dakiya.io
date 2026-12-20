export const catalog = {
 free:[0,1000],starter:[500,12000],
 'pro-v4-50k':[1700,50000], 'pro-v4-100k':[2975,100000],
 'scale-v4-100k':[7650,100000], 'scale-v4-200k':[13600,200000],
 'scale-v4-500k':[29750,500000], 'scale-v4-1m':[55250,1000000],
 'scale-v4-1500k':[70125,1500000], 'scale-v4-2500k':[97750,2500000]
};
// Honor outstanding orders and active purchases at their original rate.
export const purchasedPlans = {...catalog,pro50:[1500,50000],pro100:[2500,100000],pro200:[4000,200000],scale300:[5000,300000],scale500:[8000,500000],scale1000:[15000,1000000]};
export const id=()=>crypto.randomUUID();
export const digest=async str=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str))),x=>x.toString(16).padStart(2,'0')).join('');
export function ensure(ok,message,status=400){if(!ok)throw Object.assign(new Error(message),{status,publicError:true})}
function clean(v,n=150){
 ensure(typeof v==='string'&&v.trim()&&v.length<=n&&!/[\x00-\x1F\x7F]/.test(v),'Invalid field');
 return v.trim();
}
export function address(v){
 const s=clean(v,254).toLowerCase();
 ensure(/^[a-z0-9][a-z0-9._%+'-]{0,63}@[a-z0-9][a-z0-9.-]*\.[a-z]{2,63}$/.test(s)&&!s.includes('..'),'Enter a valid email address');
 return s;
}
export function bodyText(v){
 ensure(typeof v==='string'&&v.trim()&&v.length<=60000&&!v.includes('\x00'),'Body must contain 1 to 60,000 characters');return v
}
const fmt=(s,c)=>s.replace(/{{(name|email)}}/g,(_,k)=>c[k]||'');
export const result=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function sql(db){
 const stmt=(s,...args)=>db.prepare(s).bind(...args);
 return {stmt,one:(...a)=>stmt(...a).first(),run:(...a)=>stmt(...a).run(),list:async(...a)=>(await stmt(...a).all()).results};
}
export async function entitlement(db,owner){
 const p=await sql(db).one("SELECT sku,expires FROM purchases WHERE owner=? AND status='paid' AND expires>? ORDER BY paid DESC LIMIT 1",owner,Date.now());
 return p||{sku:'free',expires:null};
}
export async function api(req,db,identity,config={}){
 try{
  const {one,run,list,stmt}=sql(db),now=Date.now(),url=new URL(req.url),path=url.pathname;
  const post=req.method==='POST',get=req.method==='GET',auth=req.headers.get('authorization');
  ensure(get||post,'Method not allowed',405);
  if(path.startsWith('/unsubscribe/')){
   const token=path.split('/')[2];ensure(/^[a-f0-9-]{36}$/.test(token),'Invalid link',404);
   if(get)return new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Dakiya</title><form method="post"><button style="padding:16px">Unsubscribe from marketing email</button></form>',{headers:{'content-type':'text/html','cache-control':'no-store','referrer-policy':'no-referrer'}});
   await run('UPDATE contacts SET blocked=1 WHERE token=?',token);
   return new Response('You are unsubscribed.',{headers:{'cache-control':'no-store'}});
  }
  let owner=identity,actor='dashboard',scope='owner';
  if(auth){
   ensure(/^Bearer dk_[a-f0-9]{64}$/.test(auth),'Invalid credential',401);
   const k=await one('SELECT owner,scope,id,mode FROM api_keys WHERE digest=? AND revoked IS NULL',await digest(auth.slice(7)));
   ensure(k,'Invalid credential',401);owner=k.owner;actor=k.id;scope=k.scope;
   ensure(k.mode===((config.domainFor?.(owner)||config.fromDomain)?'live':'test'),'Reissue the key after changing modes',403);
   ensure((scope==='send'&&post&&['/v1/emails','/v1/emails/batch'].includes(path))||(scope==='read'&&get&&['/v1/emails','/v1/events'].includes(path)),'Key scope denied',403);
  }else if(post)ensure(req.headers.get('origin')===url.origin,'Invalid origin',403);
  ensure(owner,'Sign in required',401);
  if(config.sourceAllowed)ensure(config.sourceAllowed(owner,auth?'api':'dashboard'),'Source network is not approved for this account',403);
  const fromDomain=config.domainFor?.(owner)||config.fromDomain;
  const allowedDomains=config.domainsFor?.(owner)||[fromDomain||'example.com'];
  const mode=fromDomain?'live':'test';
  const plan=await entitlement(db,owner);
  const max=purchasedPlans[plan.sku][1];
  const day=new Date(now).toISOString().slice(0,10),month=day.slice(0,7);
  const audit=(action)=>stmt('INSERT INTO audit VALUES(?,?,?,?,?)',id(),owner,action,actor,now);
  const mailList=()=>list('SELECT id,sender,recipient,subject,state,created,due,campaign,variant,tag,mode FROM messages WHERE owner=? ORDER BY created DESC LIMIT 100',owner);
  const events=()=>list('SELECT id,mail,kind,created,detail,attempts FROM events WHERE owner=? ORDER BY created DESC LIMIT 100',owner);
  if(get&&path==='/v1/emails')return result(await mailList());
  if(get&&path==='/v1/events')return result(await events());
  if(get&&path==='/v1/dashboard'){
   await deliverTests(db,owner);
   const [messages,contacts,templates,keys,timeline,inbox,usage,purchases,suppressed,log,stats,variants]=await Promise.all([
    mailList(),list('SELECT name,email,segment,blocked,consent FROM contacts WHERE owner=? ORDER BY created DESC LIMIT 250',owner),
    list('SELECT name,subject,body FROM templates WHERE owner=? ORDER BY updated DESC LIMIT 60',owner),
    list('SELECT id,label,scope,mode,created FROM api_keys WHERE owner=? AND revoked IS NULL',owner),events(),
    config.mailbox?list('SELECT id,sender,recipient,subject,body,created FROM inbox WHERE owner=? ORDER BY created DESC LIMIT 40',owner):[],
    one('SELECT used FROM usage WHERE owner=? AND bucket=?',owner,mode+month),
    list('SELECT sku,months,currency,amount,paid,expires,status FROM purchases WHERE owner=? ORDER BY paid DESC LIMIT 15',owner),
    list('SELECT email,reason FROM suppressions WHERE owner=? ORDER BY created DESC LIMIT 100',owner),
    list('SELECT action,created,actor FROM audit WHERE owner=? ORDER BY created DESC LIMIT 30',owner),
    list('SELECT kind,count(DISTINCT mail) AS n FROM events WHERE owner=? AND created>? GROUP BY kind',owner,now-30*86400000),
    list('SELECT m.campaign,m.variant,e.kind,count(DISTINCT m.id) AS n FROM messages m JOIN events e ON e.mail=m.id AND e.owner=m.owner WHERE m.owner=? AND m.campaign IS NOT NULL GROUP BY m.campaign,m.variant,e.kind ORDER BY max(m.created) DESC LIMIT 40',owner)
   ]);
   const workflows=await list('SELECT segment,sender,template,delay FROM workflows WHERE owner=? AND mode=?',owner,mode);
   return result({mailbox:!!config.mailbox,canReplay:!!config.canReplay,workflows,allowedDomains,mode,domain:fromDomain||'example.com',plan,max,used:usage?.used||0,messages,contacts,templates,keys,timeline,inbox,purchases,suppressed,log,stats,variants,billing:!!config.billing});
  }
  ensure(post,'Unknown endpoint',404);
  ensure(req.headers.get('content-type')?.split(';')[0]==='application/json','Send JSON',415);
  ensure(Number(req.headers.get('content-length')||0)<=512000,'Payload too large',413);
  const raw=await req.text();ensure(raw.length<=512000,'Payload too large',413);
  let b;try{b=JSON.parse(raw)}catch{ensure(false,'Invalid JSON')}
  ensure(b&&typeof b==='object','Invalid payload');
  const actions=[];
  if(path==='/v1/keys'){
   ensure(['read','send'].includes(b.scope),'Invalid scope');
   const key='dk_'+(id()+id()).replaceAll('-','');
   actions.push(stmt('INSERT INTO api_keys(id,owner,label,digest,scope,mode,created) VALUES(?,?,?,?,?,?,?)',id(),owner,clean(b.label,60),await digest(key),b.scope,mode,now),audit('key.created'));
   await db.batch(actions);return result({key},201);
  }
  if(path==='/v1/events/replay'){
   ensure(mode==='live'&&config.canReplay,'Event replay not enabled',403);
   actions.push(stmt('UPDATE events SET attempts=0,retry=0 WHERE owner=? AND id=?',owner,clean(b.id)));
  }else if(path==='/v1/keys/revoke')actions.push(stmt('UPDATE api_keys SET revoked=? WHERE owner=? AND id=?',now,owner,clean(b.id)));
  else if(path==='/v1/workflows'){
   const segment=clean(b.segment,60);
   if(b.remove===true)actions.push(stmt('DELETE FROM workflows WHERE owner=? AND segment=? AND mode=?',owner,segment,mode));
   else{
    const template=clean(b.templateName,60),sender=address(b.from),delay=Number(b.minutes);
    ensure(allowedDomains.includes(sender.split('@')[1]),'Use an approved sender');
    ensure(Number.isInteger(delay)&&delay>=0&&delay<=43200,'Choose a delay between 0 and 43200 minutes');
    ensure(await one('SELECT 1 FROM templates WHERE owner=? AND name=?',owner,template),'Template missing',404);
    actions.push(stmt('INSERT OR REPLACE INTO workflows VALUES(?,?,?,?,?,?)',owner,segment,template,sender,delay,mode));
   }
  }else if(path==='/v1/templates'){
   actions.push(stmt('INSERT INTO templates VALUES(?,?,?,?,?) ON CONFLICT(owner,name) DO UPDATE SET subject=excluded.subject,body=excluded.body,updated=excluded.updated',owner,clean(b.name,60),clean(b.subject,240),bodyText(b.body),now));
  }else if(path==='/v1/contacts'){
   const rows=b.contacts||[b];
   ensure(Array.isArray(rows)&&rows.length>0&&rows.length<=100&&b.consent===true,'Confirm permission and supply 1–100 contacts');
   const emails=new Set(),welcome=[];
   const rules=await list('SELECT w.*,t.subject,t.body FROM workflows w JOIN templates t ON t.owner=w.owner AND t.name=w.template WHERE w.owner=? AND w.mode=?',owner,mode);
   const exists=rules.length?new Set((await list('SELECT email FROM contacts WHERE owner=? AND email IN (SELECT value FROM json_each(?))',owner,JSON.stringify(rows.map(c=>address(c?.email))))).map(c=>c.email)):new Set();
   for(const c of rows){
    const email=address(c?.email);ensure(!emails.has(email),'Duplicate email in import');emails.add(email);
    const rule=rules.find(w=>w.segment===clean(c.segment||'General',60));
    if(rule&&!exists.has(email)){
     const ctx={name:clean(c.name||email.split('@')[0],80),email};
     const mid=id();
     welcome.push(mid);
     actions.push(stmt(`INSERT INTO messages(id,owner,sender,recipient,subject,body,format,campaign,state,due,created,mode,request_key)
      VALUES(?,?,?,?,?,?,'text',?,'queued',?,?,?,?)`,mid,owner,rule.sender,email,clean(fmt(rule.subject,ctx),240),bodyText(fmt(rule.body,ctx)),'Welcome · '+rule.segment,now+rule.delay*60000,now,mode,'welcome:'+mode+':'+email));
    }
    actions.push(stmt('INSERT INTO contacts(owner,email,name,segment,consent,token,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner,email) DO UPDATE SET name=excluded.name,segment=excluded.segment',owner,email,clean(c.name||email.split('@')[0],80),clean(c.segment||'General',60),now,id(),now));
   }
   if(welcome.length){
    for(const [bucket,limit] of [[mode+month,max],...(plan.sku==='free'?[[mode+day,100]]:[])]){
     actions.push(stmt('INSERT INTO usage VALUES(?,?,?) ON CONFLICT(owner,bucket) DO UPDATE SET used=CASE WHEN used+excluded.used>? THEN -1 ELSE used+excluded.used END',owner,bucket,welcome.length,limit));
    }
   }
   const cap=plan.sku==='free'?250:plan.sku==='starter'?1000:plan.sku.startsWith('pro')?2500:20000;
   actions.push(stmt("INSERT OR REPLACE INTO usage(owner,bucket,used) SELECT ?,'contacts',CASE WHEN count(*)>? THEN -1 ELSE count(*) END FROM contacts WHERE owner=?",owner,cap,owner));
  }else if(path==='/v1/contacts/unsubscribe')actions.push(stmt('UPDATE contacts SET blocked=1 WHERE owner=? AND email=?',owner,address(b.email)));
  else if(path==='/v1/suppressions')actions.push(stmt("INSERT OR IGNORE INTO suppressions VALUES(?,?,'manual',?)",owner,address(b.email),now));
  else if(path==='/v1/emails/cancel'||path==='/v1/emails/reschedule'){
   const due=path.endsWith('cancel')?0:Date.parse(b.scheduled_at);
   ensure(due===0&&path.endsWith('cancel')||due>now&&due<now+30*86400000,'Invalid schedule');
   const changed=await run("UPDATE messages SET state=?,due=? WHERE owner=? AND id=? AND state='queued' AND tries=0 RETURNING id",due?'queued':'cancelled',due,owner,clean(b.id));
   ensure(changed.meta.changes,'Message already processed or not found',409);
  }else if(path==='/v1/simulate'){
   ensure(mode==='test','Test mode only',403);
   const m=await one("SELECT * FROM messages WHERE id=? AND owner=? AND mode='test' AND state IN ('delivered','sent')",clean(b.id),owner);
   ensure(m,'Choose a delivered test message',404);
   ensure(['opened','clicked','bounced','complained','received'].includes(b.kind),'Unknown event');
   const eid=id();
   actions.push(stmt('INSERT INTO events(id,owner,mail,kind,created) VALUES(?,?,?,?,?)',eid,owner,m.id,b.kind,now));
   if(['bounced','complained'].includes(b.kind))actions.push(stmt('INSERT OR IGNORE INTO suppressions VALUES(?,?,?,?)',owner,m.recipient,b.kind,now),stmt('UPDATE messages SET state=? WHERE owner=? AND id=?',b.kind,owner,m.id));
   if(b.kind==='received'){
    ensure(config.mailbox,'Administrator access required',403);
    actions.push(stmt('INSERT INTO inbox VALUES(?,?,?,?,?,?,?,?)',eid,owner,m.recipient,m.sender,'Re: '+m.subject,'Thanks, I received your test email.',now,'<'+eid+'@example.com>'));
    if(config.mailbox&&!m.campaign)actions.push(
     stmt('UPDATE letter SET thread=(SELECT thread FROM letter WHERE owner=? AND id=?) WHERE owner=? AND id=?',owner,'o-'+m.id,owner,'i-'+eid),
     stmt('DELETE FROM folder_state WHERE owner=? AND thread=?',owner,'i-'+eid),
     stmt("UPDATE folder_state SET unread=1,folder=CASE WHEN folder IN ('archive','snoozed') THEN 'normal' ELSE folder END,wake=0 WHERE owner=? AND thread=(SELECT thread FROM letter WHERE owner=? AND id=?)",owner,owner,'o-'+m.id));
   }
  }else if(['/v1/emails','/v1/emails/batch','/v1/broadcasts'].includes(path)){
   const key=clean(req.headers.get('idempotency-key')||id(),128);
   const hash=await digest(path+'|'+mode+'|'+raw);
   const prev=await one('SELECT digest,result FROM requests WHERE owner=? AND request_key=?',owner,key);
   if(prev){ensure(prev.digest===hash,'Idempotency key used with a different payload',409);return result(JSON.parse(prev.result))}
   const batch=path.endsWith('/batch'),campaign=path.endsWith('broadcasts')?clean(b.campaign,80):null;
   let rows=batch?b:[b];
   if(campaign){
    const recipients=await list('SELECT email,name FROM contacts c WHERE c.owner=? AND segment=? AND blocked=0 AND consent>0 AND NOT EXISTS(SELECT 1 FROM suppressions s WHERE s.owner=c.owner AND s.email=c.email) ORDER BY email LIMIT 10001',owner,clean(b.segment,60));
    ensure(recipients.length>0,'No subscribed recipients in this segment');
    ensure(recipients.length<=10000,'Split the segment into smaller campaigns');
    rows=recipients.map((c,i)=>({...b,to:c.email,person:c,variant:b.subjectB&&i%2?'B':'A'}));
   }
   ensure(Array.isArray(rows)&&rows.length>0&&rows.length<=(campaign?10000:100),'Invalid batch size');
   const ids=[],out=[],templates=new Map();let totalSize=0;
   for(const row of rows){
    ensure(row&&typeof row==='object','Invalid message');
    const sender=address(clean(row.from,320).replace(/^[^<>]*<([^<>]+)>$/,'$1')),to=address(row.to);
    ensure(allowedDomains.includes(sender.split('@')[1]),'Use the approved sending domain',403);
    let tpl;
    if(row.template){
     const name=clean(row.template,60);
     if(!templates.has(name))templates.set(name,await one('SELECT subject,body FROM templates WHERE owner=? AND name=?',owner,name));
     tpl=templates.get(name);ensure(tpl,'Template not found',404);
    }
    const person=campaign?row.person:{email:to,name:row.name?clean(row.name,80):to.split('@')[0]};
    const subject=clean(fmt(clean(campaign&&row.variant==='B'?b.subjectB:tpl?.subject||row.subject,240),person),240);
    const html=!campaign&&!tpl&&!!row.html;
    const body=html?bodyText(row.html):bodyText(fmt(bodyText(tpl?.body||row.text),person));
    totalSize+=subject.length+body.length;
    ensure(totalSize<4000000,'Reduce campaign size',413);
    const due=row.scheduled_at?Date.parse(row.scheduled_at):now;
    ensure(due>=now-60000&&due<=now+30*86400000,'Schedule within the next 30 days');
    const mid=id();ids.push(mid);
    let reply=null;
    if(row.reply_id){
     ensure(config.mailbox,'Administrator access required',403);
     const original=await one('SELECT reference,sender,recipient FROM inbox WHERE owner=? AND id=?',owner,clean(row.reply_id));
     ensure(original&&original.sender===to&&(!config.sentDraft||sender===original.recipient),'Invalid reply');reply=original.reference||null;
    }
    out.push({mid,sender,to,subject,body,format:html?'html':'text',due,variant:campaign?row.variant:'A',tag:row.tag?clean(row.tag,60):'',reply});
   }
   if(config.sentDraft){
    const {id:key,rev}=config.sentDraft;
    // Abort the entire transaction if another tab edited or discarded the draft.
    actions.push(stmt('INSERT INTO drafts(owner,id,rev,updated,data) SELECT ?,?,0,0,? WHERE NOT EXISTS(SELECT 1 FROM drafts WHERE owner=? AND id=? AND rev=?)',owner,key,'',owner,key,rev),
     stmt('DELETE FROM drafts WHERE owner=? AND id=? AND rev=?',owner,key,rev));
   }
   const answer={id:ids[0],ids,count:ids.length,mode};
   actions.push(stmt('INSERT INTO requests VALUES(?,?,?,?,?)',owner,key,hash,JSON.stringify(answer),now));
   for(const [bucket,cap] of [[mode+month,max],...(plan.sku==='free'?[[mode+day,100]]:[])]){
    actions.push(stmt('INSERT INTO usage VALUES(?,?,CASE WHEN ?>? THEN -1 ELSE ? END) ON CONFLICT(owner,bucket) DO UPDATE SET used=CASE WHEN used+excluded.used>? THEN -1 ELSE used+excluded.used END',owner,bucket,ids.length,cap,ids.length,cap));
   }
   // Bind JSON in small groups so the full batch commits or rolls back together.
   for(let n=0;n<out.length;n+=100){
    const chunk=JSON.stringify(out.slice(n,n+100));ensure(new TextEncoder().encode(chunk).length<1500000,'Reduce batch size');
    actions.push(stmt(`INSERT INTO messages(id,owner,sender,recipient,subject,body,format,campaign,state,due,created,variant,tag,mode,reply_id,request_key)
      SELECT value->>'mid',?,value->>'sender',value->>'to',value->>'subject',value->>'body',value->>'format',?,
      CASE WHEN EXISTS(SELECT 1 FROM suppressions s WHERE s.owner=? AND s.email=(j.value->>'to')) THEN 'suppressed'
      WHEN ?='test' AND (value->>'due')<=? THEN 'delivered' ELSE 'queued' END,
      value->>'due',?,value->>'variant',value->>'tag',?,value->>'reply',value->>'mid' FROM json_each(?) j`,
      owner,campaign,owner,mode,now,now,mode,chunk));
   }
   if((config.sentDraft||config.mailbox)&&b.reply_id&&ids.length===1&&!campaign){
    actions.push(stmt('UPDATE letter SET thread=(SELECT thread FROM letter WHERE owner=? AND id=?) WHERE owner=? AND id=?',owner,'i-'+b.reply_id,owner,'o-'+ids[0]),
     stmt('DELETE FROM folder_state WHERE owner=? AND thread=?',owner,'o-'+ids[0]));
   }
   actions.push(stmt("INSERT INTO events(id,owner,mail,kind,created) SELECT 'create-'||id,owner,id,state,created FROM messages WHERE owner=? AND id IN (SELECT value FROM json_each(?))",owner,JSON.stringify(ids)),audit(path));
   await db.batch(actions);return result(answer,202);
  }else return result({error:'Unknown endpoint'},404);
  actions.push(audit(path));await db.batch(actions);
  return result({ok:true});
 }catch(e){
  if(e.publicError)return result({error:e.message},e.status);
  if(/CHECK constraint failed: rev/i.test(e.message))return result({error:'Draft changed or unavailable'},409);
  if(/CHECK constraint failed/i.test(e.message))return result({error:'Quota exceeded'},429);
  if(/UNIQUE constraint failed/i.test(e.message))return result({error:'Duplicate request. Retry using the same key.'},409);
  return result({error:'Storage error. Please retry.'},503);
 }
}
export async function deliverTests(db,owner){
 if(!owner)return;
 const {stmt}=sql(db),now=Date.now();
 const where="owner=? AND mode='test' AND state='queued' AND due<=?";
 const status="CASE WHEN EXISTS(SELECT 1 FROM suppressions s WHERE s.owner=messages.owner AND s.email=messages.recipient) OR (campaign IS NOT NULL AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.owner=messages.owner AND c.email=messages.recipient AND c.blocked=0)) THEN 'suppressed' ELSE 'delivered' END";
 await db.batch([
  stmt("INSERT OR IGNORE INTO events(id,owner,mail,kind,created) SELECT 'due-'||id,owner,id,"+status+",? FROM messages WHERE "+where,now,owner,now),
  stmt("UPDATE messages SET state="+status+" WHERE "+where,owner,now)
 ]);
}
