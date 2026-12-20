import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createApp} from './server.mjs';
import {database} from './database.mjs';
import {sampleMail} from './demo.mjs';
import {joinReceived} from './mailbox.mjs';

const store=database(),{db}=store;sampleMail(store);sampleMail(store);
const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port,owner='local-demo';
server.on('request',createApp({origin,store,mailboxAdmins:[owner,'bob'],account:async r=>r.get('x-test')||null}).app);
const call=(path,body,who=owner,h={})=>fetch(origin+'/mail/api/'+path,{method:body?'POST':'GET',headers:{origin,'x-test':who,'content-type':'application/json',...h},body:body?JSON.stringify(body):undefined});
async function json(path,body,who){const r=await call(path,body,who);assert(r.ok,path+' '+r.status);return r.json()}
const row='i-sample-0',move=(action,value)=>json('move',{threads:[row],action,value});
const list=folder=>json('list?folder='+folder);
const draft={from:'hello@example.com',to:'maya@example.org',subject:'Re: Delivery',text:'Sure!',reply_id:'sample-0'};
try{
 await test('Mime-safe draft storage, session isolation, CSRF and stale tab protection',async()=>{
  assert.equal((await call('list',null,'')).status,401);
  assert.equal((await call('list',null,'customer')).status,403);
  assert.equal((await call('draft',draft,'customer')).status,403);
  assert.equal((await fetch(origin+'/mail',{headers:{'x-test':'customer'}})).status,403);
  assert.equal((await call('list',null,owner,{authorization:'Bearer test'})).status,403);
  assert.equal((await call('draft',draft,owner,{origin:'https://other.example'})).status,403);
  assert.equal((await call('draft',{...draft,subject:'x\r\nHeader'})).status,400);
  const first=await json('draft',draft),second=await json('draft',{...first,...draft,text:'Edited!'});
  assert.equal((await call('draft',{...first,...draft})).status,409);
  assert.equal((await call('draft/'+second.id,null,'bob')).status,404);
  assert.equal((await call('discard',second,'bob')).status,409);
  assert.equal((await call('send',second,'bob')).status,409);
  assert.equal((await json('draft/'+second.id)).text,'Edited!');
  await json('discard',second);
  assert.equal((await list('drafts')).rows.length,0);
 });
 await test('Replies, duplicate protection, sent items and conversation permissions',async()=>{
  const saved=await json('draft',draft);
  const sent=await json('send',saved);assert.equal(sent.mode,'test');
  const again=await json('send',saved);assert.deepEqual(again,sent);
  assert.equal((await list('drafts')).rows.length,0);
  assert.equal((await list('sent')).rows.length,1);
  const thread=await json('thread/'+row);assert.equal(thread.items.length,2);
  assert.equal((await call('thread/'+row,null,'bob')).status,404);
  assert.equal((await call('move',{threads:[row],action:'spam'},'bob')).status,404);
  assert.equal((await json('list?folder=all&q=from:maya%20subject:delivery')).rows.length,1);
  assert.equal((await json('list?folder=all&q=from:maya',null,'bob')).rows.length,0);
  const wrong=await json('draft',{...draft,to:'other@example.com'});
  assert.equal((await call('send',wrong)).status,400);await json('discard',wrong);
 });
 await test('Bulk changes are atomic. Snoozed mail returns. Archive, spam and trash are reversible.',async()=>{
  assert.equal((await call('move',{threads:[row,'invalid'],action:'read'})).status,404);
  assert.equal((await list('inbox')).counts.inbox,2);
  await move('read');assert.equal((await list('inbox')).counts.inbox,1);
  await move('star');await move('label','Priority');
  assert.equal((await list('label&label=Priority')).rows[0].starred,1);
  await move('snooze',Date.now()+60000);assert.equal((await list('snoozed')).rows.length,1);
  db.prepare("UPDATE folder_state SET wake=0 WHERE folder='snoozed'").run();
  assert.equal((await list('snoozed')).rows.length,0);
  for(const f of ['archive','spam','trash']){await move(f);assert.equal((await list(f)).rows.length,1)}
  await move('restore');assert.equal((await list('inbox')).rows.length,5);
  assert.equal((await call('list?folder=constructor')).status,400);
 });
 await test('Inbound references only join matching participants and wake archived conversations',async()=>{
  await move('archive');
  const from=draft.to,to=draft.from;
  db.prepare('INSERT INTO inbox VALUES(?,?,?,?,?,?,?,?)').run('next',owner,from,to,'Follow up','New text',Date.now(),'<new@example.org>');
  joinReceived(db,owner,'next','<sample-0@example.org>','another@example.org',to);
  assert.equal((await json('thread/'+row)).items.length,2);
  joinReceived(db,owner,'next','<sample-0@example.org>',from,to);
  const thread=await json('thread/'+row);assert.equal(thread.items.length,3);assert.equal(thread.folder,'normal');assert.equal(thread.unread,1);
 });
}finally{server.close();db.close()}
