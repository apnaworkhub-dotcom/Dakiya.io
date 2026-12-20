// PostgreSQL-compatible, offline fixtures. No network calls, accounts or deliveries.
import {PGlite} from '@electric-sql/pglite';
import {z} from 'zod';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const q=async(sql,params)=>(await db.query(sql,params)).rows;
const one=async(...args)=>(await q(...args))[0];
const run=async(...args)=>(await db.query(...args)).affectedRows;
await db.exec(`CREATE TABLE users(id uuid PRIMARY KEY,email text,email_verified boolean DEFAULT true,role text DEFAULT 'user',status text DEFAULT 'active',
 name text DEFAULT 'Test',plan_id text DEFAULT 'free',welcome_sent_at timestamptz,offer_sent_at timestamptz,created_at timestamptz DEFAULT now());
 CREATE TABLE payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,plan_id text DEFAULT 'starter',provider text DEFAULT 'upi',provider_ref text,
 status text,amount_usd numeric DEFAULT 5,pay_amount numeric DEFAULT 500,tx_hash text,expires_at timestamptz DEFAULT now()-interval '2 hours',created_at timestamptz);
 CREATE TABLE coupons(code text UNIQUE,percent_off int,note text,active boolean DEFAULT true,expires_at timestamptz,amount_off numeric,used int DEFAULT 0,max_uses int);
 CREATE TABLE newsletter_optouts(email text);
 CREATE TABLE settings(key text PRIMARY KEY,value jsonb);`);
for(let i=0;i<2;i++)await db.exec(read('automation.sql'));
const routes={};
Function('r','wrap','one','z',read('preferences.inc'))({get:(p,f)=>routes.get=f,put:(p,f)=>routes.put=f},fn=>fn,one,z);
async function preferences(id,body){
  let result,status=200;
  await routes[body?'put':'get']({user:{id},is:()=>true,body},{status(n){status=n;return this},json(o){result=o}});
  return {status,...result};
}
const deliveries=[];
const cfg={welcome:true,checkout_recovery:true,offer:true,offer_code:'TEST10',offer_after_days:3,offer_percent:10};
const deps={config:{appUrl:'https://example.invalid'},q,one,run,escapeHtml:s=>s.replaceAll('<','&lt;'),brand:()=>'Dakiya',textFooter:()=>'',lifecycleSettings:async()=>cfg,
 getSetting:async key=>(await one('SELECT value FROM settings WHERE key=$1',[key]))?.value,
 unsubUrl:()=> 'https://example.invalid/u/n/test',
 sendSystemEmail:async(to,subject,html,text,opts)=>{deliveries.push({to,subject,html,text,opts});return true}};
deps.renderDakiyaNotice=Function('config','brand','escapeHtml',read('maildesign.inc').replace('export function','function')+';return emailShell')(deps.config,deps.brand,deps.escapeHtml);
const {sendWelcome,runAccountMessages}=Function(...Object.keys(deps),read('lifecycle.inc').replace('export async','async')+';return {sendWelcome,runAccountMessages}')(...Object.values(deps));
const account=async(key,age=5)=>{
 const id=crypto.randomUUID();
 await run("INSERT INTO users(id,email,created_at) VALUES($1,$2,now()-make_interval(days=>$3::int))",[id,key+'@example.invalid',age]);
 return id;
};
const payment=(id,status,hours=3)=>run('INSERT INTO payments(user_id,status,created_at) VALUES($1,$2,now()-make_interval(hours=>$3::int))',[id,status,hours]);
const opt=async id=>{
 assert.equal((await preferences(id)).offers,false);
 const result=await preferences(id,{offers:true,reminders:true});
 assert.equal(result.status,200);assert.equal(result.offers,true);assert.equal(result.reminders,true);
 await run("UPDATE dakiya_mail_choices SET reminders_since=now()-interval '10 hours' WHERE user_id=$1",[id]);
};
try{
 const old=await account('old');
 await run("INSERT INTO settings VALUES('dakiya_automation_start',to_jsonb(now()-interval '8 hours'))");
 await db.exec(read('activate.sql'));
 assert.equal(await sendWelcome({id:old}),false);
 const f=await account('new',0);
 await Promise.all([sendWelcome({id:f}),sendWelcome({id:f})]);
 assert.equal(deliveries.length,1);
 const noOpt=await account('declined');await payment(noOpt,'expired');
 await assert.rejects(preferences(noOpt,{offers:true,reminders:true,user_id:f}));
 for(const k of ['recovery','recent','review','paid','expiredBeforeOpt','oldCheckout','renewed','blocked','unsubscribed','offer','unverified','paidPlan']){
  const id=await account(k);await opt(id);
  if(k!=='offer')await payment(id,'expired',k==='recent'?1:k==='oldCheckout'?9:3);
  if(k==='expiredBeforeOpt')await run('UPDATE dakiya_mail_choices SET reminders_since=now() WHERE user_id=$1',[id]);
  if(k==='renewed')await payment(id,'pending',1);
  if(['review','paid'].includes(k))await payment(id,k,18);
  if(k==='unsubscribed'){
   await run('INSERT INTO newsletter_optouts(email) SELECT upper(email) FROM users WHERE id=$1',[id]);
   assert.equal((await preferences(id,{offers:true,reminders:true})).status,409);
  }
  if(k==='unverified')await run('UPDATE users SET email_verified=false WHERE id=$1',[id]);
  if(k==='blocked')await run("UPDATE users SET status='suspended' WHERE id=$1",[id]);
  if(k==='paidPlan')await run("UPDATE users SET plan_id='starter' WHERE id=$1",[id]);
 }
 await runAccountMessages({...cfg,checkout_recovery:false,offer:false});
 assert.equal(deliveries.length,1);
 await Promise.all([runAccountMessages(cfg),runAccountMessages(cfg)]);
 await runAccountMessages(cfg);
 assert.deepEqual(deliveries.map(m=>m.to.split('@')[0]).sort(),['new','offer','recovery']);
 for(const [key,kind] of [['new','welcome'],['offer','offer'],['recovery','checkout']]){
   const message=deliveries.find(m=>m.to.startsWith(key));
   assert.ok(message.html.includes('/mail-v4/'+kind+'.png'));
   assert.doesNotMatch(message.html,/undefined|logo[.]png|#0f1218/);
   assert.ok(message.html.includes('href="https://example.invalid/dashboard'+(kind==='welcome'?'':'/billing')+'"'));
 }
 assert.match(deliveries.find(m=>m.to.startsWith('offer')).html,/TEST10/);
 for(const mail of deliveries.slice(1)){
   assert.match(mail.html,/Unsubscribe/);assert.match(mail.text,/Unsubscribe/);
   assert.equal(mail.opts.headers['List-Unsubscribe-Post'],'List-Unsubscribe=One-Click');
 }
 await run("UPDATE coupons SET active=false WHERE code='TEST10'");
 const disabled=await account('disabled');await opt(disabled);await runAccountMessages(cfg);
 assert.equal(deliveries.length,3);
 assert.equal((await one("SELECT active FROM coupons WHERE code='TEST10'")).active,false);
 console.log('Automation checks passed for consent, activation time, checkout age, paid, review, suppression, invalid owner, duplicates, disabled coupons and headers.');
}finally{await db.close()}
