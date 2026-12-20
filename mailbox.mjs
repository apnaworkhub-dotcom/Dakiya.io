import express from 'express';
import {api,deliverTests,ensure,id} from './platform.mjs';

const folders={
 inbox:"folder='normal' AND has_in=1",starred:"starred=1 AND folder NOT IN ('trash','spam')",
 snoozed:"folder='snoozed'",sent:"has_out=1 AND folder NOT IN ('trash','spam')",
 archive:"folder='archive'",all:"folder NOT IN ('trash','spam')",spam:"folder='spam'",trash:"folder='trash'",
 label:"label=? AND folder NOT IN ('trash','spam')"
};
const actions={star:'starred=1',unstar:'starred=0',read:'unread=0',unread:'unread=1',label:'label=?',
 snooze:"folder='snoozed',wake=?",restore:"folder='normal',wake=0",archive:"folder='archive',wake=0",
 trash:"folder='trash',wake=0",spam:"folder='spam',wake=0"};
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,150}$/.test(v);
const field=(v,max)=>{ensure(typeof v==='string'&&v.length<=max&&!/[\0\r\n]/.test(v),'Invalid mailbox field');return v.trim()};
const draftData=b=>{
 ensure(typeof b.text==='string'&&b.text.length<=60000&&!b.text.includes('\0'),'Draft exceeds 60,000 characters');
 return {from:field(b.from,254),to:field(b.to,254),subject:field(b.subject,240),text:b.text,reply_id:field(b.reply_id||'',130)};
};
// A signed inbound event can join a thread only inside this account and between the same two addresses.
export function joinReceived(db,owner,received,parent,sender,recipient){
 if(typeof parent!=='string'||!parent.trim()||parent.length>500)return;
 const match=db.prepare(`SELECT l.thread FROM letter l JOIN inbox i ON i.owner=l.owner AND i.id=substr(l.id,3)
 WHERE l.owner=? AND l.incoming=1 AND i.reference=? AND i.sender=? AND i.recipient=? LIMIT 1`).get(owner,parent.trim(),sender,recipient)
 ||db.prepare(`SELECT l.thread FROM letter l JOIN messages m ON m.owner=l.owner AND m.id=substr(l.id,3)
 WHERE l.owner=? AND l.incoming=0 AND '<'||m.id||'@'||substr(m.sender,instr(m.sender,'@')+1)||'>'=? AND m.recipient=? AND m.sender=? LIMIT 1`).get(owner,parent.trim(),sender,recipient);
 if(!match||match.thread==='i-'+received)return;
 db.prepare('UPDATE letter SET thread=? WHERE owner=? AND id=?').run(match.thread,owner,'i-'+received);
 db.prepare('DELETE FROM folder_state WHERE owner=? AND thread=?').run(owner,'i-'+received);
 db.prepare("UPDATE folder_state SET unread=1,folder=CASE WHEN folder IN ('archive','snoozed') THEN 'normal' ELSE folder END,wake=0 WHERE owner=? AND thread=?").run(owner,match.thread);
}
export function installMailbox(app,{store,origin,account,permitted,sender}){
 const {db,tx}=store;
 const one=(q,...args)=>db.prepare(q).get(...args),all=(q,...args)=>db.prepare(q).all(...args),run=(q,...args)=>db.prepare(q).run(...args);
 app.use('/mail/api',async(req,res,next)=>{
  if(req.get('authorization'))return res.sendStatus(403);
  if(req.method!=='GET'&&(req.method!=='POST'||req.get('origin')!==origin||!req.is('application/json')))return res.sendStatus(403);
  const owner=await account(req);
  if(!owner)return res.sendStatus(401);
  if(!permitted(owner,'dashboard',req.sourceAddress))return res.sendStatus(403);
  res.locals.owner=owner;next();
 },express.json({limit:'400kb'}));
 app.get('/mail/api/list',async(req,res)=>{
  const owner=res.locals.owner,{folder='inbox',label='',q='',page='0'}=req.query;
  ensure(typeof folder==='string'&&(Object.hasOwn(folders,folder)||folder==='drafts')&&typeof q==='string'&&q.length<=150&&typeof label==='string'&&label.length<=45&&/^\d{1,5}$/.test(page),'Invalid filter');
  if(!sender.domain(owner))await deliverTests(store,owner);
  run("UPDATE folder_state SET folder='normal',wake=0 WHERE owner=? AND folder='snoozed' AND wake<=?",owner,Date.now());
  const counts=one(`SELECT count(*) AS inbox FROM folder_state WHERE owner=? AND folder='normal' AND unread=1 AND EXISTS(SELECT 1 FROM letter l WHERE l.owner=folder_state.owner AND l.thread=folder_state.thread AND incoming=1)`,owner);
  counts.drafts=one('SELECT count(*) AS n FROM drafts WHERE owner=?',owner).n;
  const labels=all("SELECT DISTINCT label FROM folder_state WHERE owner=? AND label<>'' ORDER BY label",owner).map(x=>x.label);
  const off=Number(page)*30;
  let rows;
  if(folder==='drafts')rows=all(`SELECT id AS thread,updated AS created,json_extract(data,'$.to') AS recipient,json_extract(data,'$.subject') AS subject,
   substr(json_extract(data,'$.text'),1,130) AS snippet FROM drafts WHERE owner=? AND instr(lower(data),lower(?))>0 ORDER BY updated DESC LIMIT 31 OFFSET ?`,owner,q,off);
  else{
   const filters=[],args=[];
   for(const token of q.trim().split(/\s+/).filter(Boolean)){
    const [prefix,...rest]=token.split(':'),v=rest.join(':');
    if(token==='is:unread'){filters.push('s.unread=1');continue}
    if(token==='is:starred'){filters.push('s.starred=1');continue}
    const col={from:'c.sender',to:'c.recipient',subject:'c.subject'}[prefix];
    if(v&&typeof col==='string'){filters.push('instr(lower('+col+'),lower(?))>0');args.push(v)}
    else{filters.push("instr(lower(c.subject||' '||c.sender||' '||c.recipient||' '||c.body),lower(?))>0");args.push(token)}
   }
   ensure(filters.length<=12,'Try fewer search terms');
   const match=filters.length?'AND EXISTS (SELECT 1 FROM correspondence c WHERE c.owner=x.owner AND c.thread=x.thread AND '+filters.join(' AND ')+')':'';
   rows=all(`WITH ranked AS (
    SELECT owner,id,thread,created,row_number() OVER w AS rn,max(incoming) OVER g AS has_in,
    max(1-incoming) OVER g AS has_out,count(*) OVER g AS total FROM letter WHERE owner=?
    WINDOW g AS (PARTITION BY thread),w AS (PARTITION BY thread ORDER BY created DESC,id DESC)
   ), top AS (SELECT x.*,s.unread,s.starred,s.label,s.folder,s.wake FROM ranked x
    JOIN folder_state s USING(owner,thread) WHERE rn=1 AND ${folders[folder]} ${match} ORDER BY x.created DESC,x.id DESC LIMIT 31 OFFSET ?)
    SELECT top.*,m.sender,m.recipient,m.subject,substr(m.body,1,130) AS snippet,m.incoming,m.state
    FROM top JOIN correspondence m ON top.owner=m.owner AND top.id=m.id ORDER BY top.created DESC,top.id DESC`,
    owner,...(folder==='label'?[label]:[]),...args,off);
   for(const row of rows)delete row.owner;
  }
  res.json({rows:rows.slice(0,30),more:rows.length>30,counts,labels,domains:sender.all(owner),test:!sender.domain(owner)});
 });
 app.get('/mail/api/thread/:id',(req,res)=>{
  const owner=res.locals.owner,thread=req.params.id;
  const meta=one('SELECT thread,unread,starred,label,folder,wake FROM folder_state WHERE owner=? AND thread=?',owner,thread);
  ensure(meta,'Conversation not found',404);
  const offset=Number(req.query.offset||0);
  ensure(Number.isSafeInteger(offset)&&offset>=0,'Invalid offset');
  const items=all('SELECT id,created,sender,recipient,subject,body,incoming,state,format FROM correspondence WHERE owner=? AND thread=? ORDER BY created DESC,id DESC LIMIT 21 OFFSET ?',owner,thread,offset);
  res.json({...meta,items:items.slice(0,20).reverse(),older:items.length>20});
 });
 app.post('/mail/api/move',(req,res)=>{
  const owner=res.locals.owner,{threads,action,value}=req.body;
  ensure(Array.isArray(threads)&&threads.length&&threads.length<=30&&threads.every(validId)&&typeof action==='string'&&Object.hasOwn(actions,action),'Invalid action');
  const extra=[];
  if(action==='label')extra.push(field(value,45));
  if(action==='snooze'){ensure(Number.isSafeInteger(value)&&value>Date.now()&&value<Date.now()+366*86400000,'Choose a time within one year');extra.push(value)}
  tx(()=>{
   for(const t of new Set(threads)){
    const r=run('UPDATE folder_state SET '+actions[action]+' WHERE owner=? AND thread=?',...extra,owner,t);
    ensure(r.changes,'Conversation not found',404);
   }
  });res.json({ok:true});
 });
 app.get('/mail/api/draft/:id',(req,res)=>{
  const d=one('SELECT id,rev,data FROM drafts WHERE owner=? AND id=?',res.locals.owner,req.params.id);
  ensure(d,'Draft unavailable',404);res.json({id:d.id,rev:d.rev,...JSON.parse(d.data)});
 });
 app.post('/mail/api/draft',(req,res)=>{
  const owner=res.locals.owner,b=req.body,data=JSON.stringify(draftData(b));
  if(!b.id){
   ensure(one('SELECT count(*) AS n FROM drafts WHERE owner=?',owner).n<100,'Discard some drafts first',409);
   const key=id();run('INSERT INTO drafts VALUES(?,?,1,?,?)',owner,key,Date.now(),data);return res.json({id:key,rev:1});
  }
  ensure(validId(b.id)&&Number.isSafeInteger(b.rev),'Invalid draft');
  ensure(run('UPDATE drafts SET rev=rev+1,updated=?,data=? WHERE owner=? AND id=? AND rev=?',Date.now(),data,owner,b.id,b.rev).changes,'Draft changed in another window. Copy your text before reopening.',409);
  res.json({id:b.id,rev:b.rev+1});
 });
 app.post('/mail/api/discard',(req,res)=>{
  const {id,rev}=req.body;
  ensure(validId(id)&&Number.isSafeInteger(rev)&&run('DELETE FROM drafts WHERE owner=? AND id=? AND rev=?',res.locals.owner,id,rev).changes,'Draft changed or unavailable',409);
  res.json({ok:true});
 });
 app.post('/mail/api/send',async(req,res)=>{
  const owner=res.locals.owner,{id:key,rev}=req.body;
  ensure(validId(key)&&Number.isSafeInteger(rev),'Invalid draft');
  const d=one('SELECT data FROM drafts WHERE owner=? AND id=? AND rev=?',owner,key,rev);
  if(!d){
   const previous=one('SELECT result FROM requests WHERE owner=? AND request_key=?',owner,'mail:'+key+':'+rev);
   if(previous)return res.json(JSON.parse(previous.result));
   ensure(false,'Draft changed or unavailable',409);
  }
  const response=await api(new Request(origin+'/v1/emails',{method:'POST',headers:{origin,'content-type':'application/json','idempotency-key':'mail:'+key+':'+rev},body:d.data}),store,owner,
   {mailbox:true,domainFor:sender.domain,domainsFor:sender.all,sentDraft:{id:key,rev}});
  res.status(response.status).json(await response.json());
 });
 app.use('/mail/api',(err,req,res,next)=>{
  if(err.publicError)return res.status(err.status).json({error:err.message});
  if(err.type==='entity.parse.failed')return res.status(400).json({error:'Invalid JSON'});
  next(err);
 });
}
