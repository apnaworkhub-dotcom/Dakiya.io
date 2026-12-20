import Stripe from 'stripe';
import express from 'express';
import {catalog,purchasedPlans,id} from './platform.mjs';
import {createHash} from 'node:crypto';

function expiry(start,months){
 const dt=new Date(start),day=dt.getUTCDate();
 dt.setUTCDate(1);dt.setUTCMonth(dt.getUTCMonth()+months);
 const last=new Date(dt);last.setUTCMonth(last.getUTCMonth()+1,0);
 dt.setUTCDate(Math.min(day,last.getUTCDate()));return +dt;
}
export function installBilling(app,{origin,key,secret,account,store,live=false,client}){
 if(!origin||new URL(origin).origin!==origin||!secret?.startsWith('whsec_')||
   !key?.startsWith(live?'sk_live_':'sk_test_')||(live&&!origin.startsWith('https://'))||
   typeof account!=='function'||!store||(live&&client))throw Error('Incomplete Stripe configuration');
 const stripe=client||new Stripe(key,{timeout:10000,maxNetworkRetries:1});
 const {db,tx}=store;
 const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
 app.post('/billing/checkout',express.urlencoded({extended:false,limit:'4kb'}),async(req,res)=>{
  if(req.get('origin')!==origin)return res.sendStatus(403);
  const owner=await account(req);
  if(!owner)return res.sendStatus(401);
  const {sku,term}=req.body||{};
  if(!Object.hasOwn(catalog,sku)||typeof sku!=='string'||sku==='free'||!['1','12'].includes(term))return res.status(400).send('Invalid plan');
  const months=Number(term),cents=catalog[sku][0]*(months===1?1:10),now=Date.now();
  const pending=tx(()=>{
   if(one("SELECT 1 FROM purchases WHERE owner=? AND status='paid' AND expires>?",owner,now))return null;
   if(one("SELECT 1 FROM orders WHERE owner=? AND status='processing'",owner))return null;
   const old=one("SELECT * FROM orders WHERE owner=? AND status='pending' AND created>? ORDER BY created DESC LIMIT 1",owner,now-3600000);
   if(old)return old.sku===sku&&old.months===months?old:null;
   const order=id();run("INSERT INTO orders VALUES(?,?,?,?,?,NULL,'pending')",order,owner,sku,months,now);
   return {id:order,created:now};
  });
  if(!pending)return res.status(409).send('Check your active plan or finish the existing checkout before changing plans.');
  try{
   const description='Dakiya email delivery service · '+sku+' · '+months+' month'+(months===1?'':'s');
   const opts={mode:'payment',locale:'auto',adaptive_pricing:{enabled:true},
    client_reference_id:pending.id,metadata:{order:pending.id,sku,term},billing_address_collection:'required',
    name_collection:{individual:{enabled:true,optional:false}},customer_creation:'always',
    payment_intent_data:{description},expires_at:Math.floor(pending.created/1000)+3600,
    line_items:[{price_data:{currency:'usd',unit_amount:cents,product_data:{name:description,description:'One-time payment. No automatic renewal.'}},quantity:1}],
    success_url:origin+'/dashboard#billing',cancel_url:origin+'/#plans'};
   const session=pending.session?await stripe.checkout.sessions.retrieve(pending.session):
    await stripe.checkout.sessions.create(opts,{idempotencyKey:createHash('sha256').update(pending.id).digest('hex')});
   if(!session.id||!session.url||new URL(session.url).origin!=='https://checkout.stripe.com')return res.status(409).send('Check your payment status before trying again.');
   run('UPDATE orders SET session=? WHERE id=? AND owner=?',session.id,pending.id,owner);
   res.redirect(303,session.url);
  }catch{return res.status(503).send('Unable to open Stripe Checkout. Please try again later.')}
 });
 app.post('/billing/webhook',express.raw({type:'application/json',limit:'256kb'}),(req,res)=>{
  let event;
  try{event=stripe.webhooks.constructEvent(req.body,req.get('stripe-signature'),secret)}
  catch{return res.sendStatus(400)}
  if(event.livemode!==live)return res.sendStatus(400);
  const s=event.data.object;
  if(['charge.refunded','charge.dispute.created'].includes(event.type)&&typeof s.payment_intent==='string'){
   tx(()=>{
    run('INSERT OR IGNORE INTO holds VALUES(?,?,?)',s.payment_intent,event.type,Date.now());
    run("UPDATE purchases SET status='review' WHERE intent=?",s.payment_intent);
   });
   return res.sendStatus(200);
  }
  if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.expired','checkout.session.async_payment_failed'].includes(event.type)||!s.metadata?.order)return res.sendStatus(200);
  const o=one('SELECT * FROM orders WHERE id=?',s.metadata.order);
  if(!o||s.id!==o.session||s.client_reference_id!==o.id||s.metadata.sku!==o.sku||s.metadata.term!==String(o.months))return res.sendStatus(400);
  if(!Object.hasOwn(purchasedPlans,o.sku))return res.sendStatus(400);
  const cents=purchasedPlans[o.sku][0]*(o.months===12?10:1);
  if(s.mode!=='payment'||s.currency!=='usd'||s.amount_total!==cents)return res.sendStatus(400);
  if(['checkout.session.expired','checkout.session.async_payment_failed'].includes(event.type)){
   run("UPDATE orders SET status='closed' WHERE id=? AND status!='paid'",o.id);return res.sendStatus(200);
  }
  if(s.payment_status!=='paid'){
   run("UPDATE orders SET status='processing' WHERE id=? AND status='pending'",o.id);return res.sendStatus(200);
  }
  const p=s.presentment_details||{presentment_amount:cents,presentment_currency:'usd'};
  if(!/^[a-z]{3}$/.test(p.presentment_currency)||!Number.isSafeInteger(p.presentment_amount)||p.presentment_amount<=0||typeof s.payment_intent!=='string'||!s.payment_intent)return res.sendStatus(400);
  try{
   tx(()=>{
    if(one('SELECT 1 FROM purchases WHERE session=?',s.id))return;
    const now=Date.now();
    const review=one('SELECT 1 FROM holds WHERE intent=?',s.payment_intent)||one("SELECT 1 FROM purchases WHERE owner=? AND status='paid' AND expires>?",o.owner,now);
    run('INSERT INTO purchases VALUES(?,?,?,?,?,?,?,?,?,?,?)',s.id,o.owner,s.payment_intent,o.sku,o.months,cents,p.presentment_currency,p.presentment_amount,now,expiry(now,o.months),review?'review':'paid');
    run("UPDATE orders SET status='paid' WHERE id=?",o.id);
   });
   return res.sendStatus(200);
  }catch{return res.sendStatus(503)}
 });
}
