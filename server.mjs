import {installMailbox} from './mailbox.mjs';
import {readFileSync,realpathSync} from 'node:fs';
import {getRates,regionalPage} from './localize.mjs';
import express from 'express';
import {pathToFileURL} from 'node:url';
import {sourcePolicy,httpPeer} from './network.mjs';
import {randomBytes} from 'node:crypto';
import {importSPKI,jwtVerify} from 'jose';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import {database} from './database.mjs';
import {api,entitlement} from './platform.mjs';
import {installBilling} from './stripe.mjs';
import {delivery} from './provider.mjs';

const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const home=read('index.html'),
 dashboard=read('dashboard.html').replace('<b id="mode">','<a href="/mail">Open mailbox &#8599;&#65038;</a><b id="mode">'),mail=read('mail.html');
function html(res,page){
 const nonce=randomBytes(18).toString('base64');
 res.set('Content-Security-Policy',"default-src 'self'; script-src 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self' https://checkout.stripe.com");
 res.set('Cache-Control','private, no-store').type('html').send(page.replace('<script>','<script nonce="'+nonce+'">'));
}
export function installHomepage(app,{countryFor=()=>'',canBuy=()=>false}={}){
 app.get('/local-prices.json',async(req,res)=>{
  const rates=await getRates();
  res.set('Cache-Control',rates?'public, max-age=3600':'no-store').status(rates?200:503).json(rates||{});
 });
 app.get(['/', '/index.html'],async(req,res)=>{
  let page=regionalPage(home,await countryFor(req));
  if(await canBuy(req)===true)page=page.replaceAll('<form hidden class="buy"','<form class="buy"');
  html(res,page);
 });
}
// An existing Dakiya backend can pass a callback that resolves its own verified user session.
export function createApp({origin,store,account,providers={},webhook,checkout,countryFor,transport,proxy,mailboxAdmins=[]}){
 if(new URL(origin).origin!==origin||typeof account!=='function')throw Error('Set canonical ORIGIN and a verified session resolver');
 const app=express();
 if(proxy&&proxy!=='loopback')throw Error('Only a controlled loopback proxy is supported');
 const permitted=sourcePolicy(providers);
 if(proxy)app.set('trust proxy','loopback');
 app.disable('x-powered-by');app.use(helmet({contentSecurityPolicy:false,strictTransportSecurity:origin.startsWith('https://')?undefined:false}));
 app.use((req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(req.get('host')!==new URL(origin).host)return res.sendStatus(400);
  req.sourceAddress=httpPeer(req,!!proxy);
  if(!proxy){delete req.headers['x-forwarded-for'];delete req.headers.forwarded}
  if(!req.sourceAddress)return res.status(400).json({error:'Client address unavailable'});
  next();
 });
 const limiter=limit=>rateLimit({limit,windowMs:60000,standardHeaders:'draft-7',legacyHeaders:false});
 app.use('/billing/checkout',limiter(30),rateLimit({limit:8,windowMs:60000,keyGenerator:async req=>'user:'+((await account(req))||'guest'),legacyHeaders:false}));
 if(checkout)installBilling(app,{...checkout,account:async req=>{
  const owner=await account(req);
  if(!permitted(owner,'dashboard',req.sourceAddress))return null;
  return owner&&(!checkout.live||sender.domain(owner))?owner:null;
 },origin,store});
 if(Object.keys(providers).length&&!webhook)throw Error('Set the email signing secret first');
 const admins=new Set(mailboxAdmins);
 const mailboxAllowed=owner=>Boolean(owner)&&admins.has(owner);
 const sender=delivery(store,origin,providers,transport,undefined,mailboxAllowed);sender.mount(app,webhook);
 app.use(limiter(180));
 app.use('/v1',limiter(100));
 installHomepage(app,{countryFor,canBuy:async req=>{
  if(!checkout)return false;
  const owner=await account(req);
  return !!owner&&permitted(owner,'dashboard',req.sourceAddress)&&(!checkout.live||!!sender.domain(owner))&&(await entitlement(store,owner)).sku==='free';
 }});
 app.use('/mail',async(req,res,next)=>{
  const owner=await account(req);
  if(!owner)return res.sendStatus(401);
  if(!mailboxAllowed(owner))return res.sendStatus(403);
  next();
 });
 installMailbox(app,{store,origin,account,permitted,sender});
 app.get(['/dashboard','/mail'],async(req,res)=>{
  const owner=await account(req);
  if(!owner)return res.status(401).type('html').send('<p>Sign in to Dakiya to continue.</p><a href="/login">Sign in</a>');
  if(!permitted(owner,'dashboard',req.sourceAddress))return res.sendStatus(403);
  html(res,req.path==='/dashboard'?(mailboxAllowed(owner)?dashboard:read('dashboard.html')):mail);
 });
 app.use(['/v1','/unsubscribe'],express.raw({type:()=>true,limit:'500kb'}),async(req,res)=>{
  const headers=new Headers();
  for(const h of ['authorization','content-type','origin','idempotency-key'])if(req.get(h))headers.set(h,req.get(h));
  const payload=['GET','HEAD'].includes(req.method)?undefined:req.body;
  const request=new Request(origin+req.originalUrl,{method:req.method,headers,body:payload});
  const owner=headers.has('authorization')?null:await account(req);
  const response=await api(request,store,owner,{sourceAllowed:(who,channel)=>permitted(who,channel,req.sourceAddress),mailbox:mailboxAllowed(owner),domainFor:sender.domain,domainsFor:sender.all,canReplay:sender.hasHook(owner),billing:!!checkout});
  response.headers.forEach((v,k)=>res.set(k,v));
  res.status(response.status).send(Buffer.from(await response.arrayBuffer()));
 });
 app.use((err,req,res,next)=>{if(res.headersSent)return next(err);res.status(err.status===413?413:500).json({error:err.status===413?'Payload too large':'Unable to complete request'})});
 return {app,permitted,tick:sender.tick,domainFor:sender.domain,domainsFor:sender.all};
}
export async function verifiedAccount({issuer,audience,publicKey}){
 if(!issuer||!audience)throw Error('Configure session issuer and audience');
 const key=await importSPKI(publicKey,'RS256');
 return async req=>{
  const token=req.get('cookie')?.match(/(?:^|;\s*)__Host-dakiya=([^;]+)/)?.[1];
  if(!token)return null;
  try{
   const {payload}=await jwtVerify(token,key,{issuer,audience,algorithms:['RS256'],requiredClaims:['sub','iat','exp'],maxTokenAge:'1h'});
   return typeof payload.sub==='string'&&/^[A-Za-z0-9_:@.\-]{1,150}$/.test(payload.sub)?payload.sub:null;
  }catch{return null}
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){
 process.umask(0o077);
 const e=process.env,dev=process.argv.includes('--demo');
 if(dev&&e.NODE_ENV==='production')throw Error('Demo disabled in production');
 const origin=dev?'http://127.0.0.1:3000':e.ORIGIN;
 if(!dev&&(!origin?.startsWith('https://')||!e.DATABASE_FILE))throw Error('Set HTTPS ORIGIN and a persistent DATABASE_FILE');
 const account=dev?async()=> 'local-demo':await verifiedAccount({issuer:e.JWT_ISSUER,audience:e.JWT_AUDIENCE,publicKey:readFileSync(e.JWT_PUBLIC_KEY_FILE,'utf8')});
 const store=database(dev?'demo.sqlite':e.DATABASE_FILE);
 if(dev)(await import('./demo.mjs')).sampleMail(store);
 const providers=!dev&&e.MAIL_ENABLED==='true'?JSON.parse(readFileSync(e.MAIL_CONFIG_FILE,'utf8')):{};
 const checkout=!dev&&e.STRIPE_ENABLED==='true'?{key:e.STRIPE_SECRET_KEY,secret:e.STRIPE_WEBHOOK_SECRET,live:e.STRIPE_LIVE==='true'}:null;
 if(checkout?.live&&(!Object.keys(providers).length||!e.RESEND_WEBHOOK_SECRET))throw Error('Configure and verify email fulfillment first');
 if(checkout?.live&&e.LIVE_REVIEWED!=='yes')throw Error('Complete the launch checks before enabling live payments');
 if(checkout&&!checkout.live&&Object.keys(providers).length)throw Error('Use separate test accounts and database for Stripe sandbox payments');
 const profile=dev?'demo':checkout&&!checkout.live?'stripe-sandbox':Object.keys(providers).length?'production':'staging';
 store.db.exec('CREATE TABLE IF NOT EXISTS runtime_profile (singleton INTEGER PRIMARY KEY CHECK(singleton=1), name TEXT NOT NULL)');
 store.db.prepare('INSERT OR IGNORE INTO runtime_profile VALUES(1,?)').run(profile);
 if(store.db.prepare('SELECT name FROM runtime_profile').get().name!==profile)throw Error('Use a separate database for each environment profile');
 const cfg=createApp({origin,store,account,providers,checkout,webhook:e.RESEND_WEBHOOK_SECRET,
  mailboxAdmins:dev?['local-demo']:(e.MAILBOX_ADMIN_IDS||'').split(',').map(s=>s.trim()).filter(Boolean),
  proxy:!dev&&e.TRUST_LOOPBACK_PROXY==='true'?'loopback':undefined,
  countryFor:req=>!dev&&e.TRUST_COUNTRY_HEADER==='true'?req.get('cf-ipcountry'):''});
 if(!dev&&e.SMTP_ENABLED==='true'){
  const {smtp}=await import('./smtp.mjs');
  const relay=smtp({store,origin,permitted:cfg.permitted,proxyProtocol:e.SMTP_LOOPBACK_PROXY_PROTOCOL==='true',domainFor:cfg.domainFor,domainsFor:cfg.domainsFor,key:readFileSync(e.SMTP_KEY_FILE),cert:readFileSync(e.SMTP_CERT_FILE)});
  relay.on('error',()=>console.error('SMTP listener error'));
  relay.listen(Number(e.SMTP_PORT||2465),'127.0.0.1');
  process.once('SIGTERM',()=>relay.close());
 }
 const server=cfg.app.listen(dev?3000:Number(e.PORT||3000),'127.0.0.1',()=>console.log('Dakiya ready at '+origin+'/dashboard'));
 let busy=false;
 const timer=setInterval(async()=>{
  if(busy)return;busy=true;try{await cfg.tick()}catch{console.error('Email worker error. Check service health.')}finally{busy=false}
 },1000);
 process.on('SIGTERM',()=>{clearInterval(timer);server.close()});
}
