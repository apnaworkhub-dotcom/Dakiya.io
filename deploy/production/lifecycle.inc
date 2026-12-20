// A release boundary prevents a rollout from generating mail for historical sign-ups or abandoned payments.
async function automationStart(){
  const start=await getSetting('dakiya_automation_start');
  return typeof start==='string'&&Number.isFinite(Date.parse(start))?start:null;
}
function lifecycleMessage({heading,copy,cta,code,unsub}){
  const safe=v=>escapeHtml(String(v||''));
  const base=config.appUrl.replace(/\/$/,'');
  const footer=unsub?`<a style="color:#594acb" href="${safe(unsub)}">Unsubscribe</a> &nbsp;·&nbsp; <a style="color:#594acb" href="${safe(base)}/dashboard/billing#email-preferences">Preferences</a>`:'';
  const action=unsub?'/dashboard/billing':'/dashboard';
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
<style>@media (prefers-color-scheme:dark){.canvas{background:#101729!important}.sheet{background:#1c2439!important;color:#f1f3ff!important;border-color:#34415d!important}.sheet p,.sheet small{color:#c8d3e9!important}.sheet a{color:#cac1ff!important}.sheet a.cta{color:#fff!important}.sheet .promo{background:#332f5f!important;color:#eeeaff!important}}@media(max-width:480px){.inset{padding:24px 18px!important}.canvas{padding:14px 8px!important}}</style></head>
<body style="margin:0"><table role="presentation" cellspacing="0" cellpadding="0" width="100%"><tr><td class="canvas" align="center" style="background:#f3f5fc;padding:32px 12px">
<table role="presentation" width="100%" class="sheet" cellspacing="0" cellpadding="0" style="max-width:520px;background:#fff;border:1px solid #e1e5f1;border-radius:20px;color:#142043">
<tr><td class="inset" style="font-family:Arial,Helvetica,sans-serif;padding:32px;text-align:left;overflow-wrap:anywhere">
<div style="font-size:18px;font-weight:bold;letter-spacing:1px"><img alt="" width="32" height="32" style="padding:4px;border-radius:9px;background:#f3f2ff;vertical-align:middle" src="${safe(base)}/dakiya-mail-v3.png">&nbsp; ${safe(brand())}</div>
<h1 style="font-size:25px;line-height:1.25;margin:24px 0 12px;letter-spacing:-.6px">${safe(heading)}</h1>
${copy.map(p=>`<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#4c5976">${safe(p)}</p>`).join('')}
${code?`<div class="promo" style="font-size:22px;font-family:monospace;letter-spacing:1px;color:#42329f;background:#f2f0ff;text-align:center;border-radius:14px;padding:18px 8px;margin:14px 0;word-break:break-all">${safe(code)}</div>`:''}
<a class="cta" href="${safe(base+action)}" style="display:inline-block;background:#5742d6;border-radius:12px;padding:14px 20px;color:white;text-decoration:none;font-weight:bold;line-height:20px">${safe(cta)}</a>
<div style="border-top:1px solid #d9dff1;margin-top:24px;padding-top:16px;line-height:21px;font-size:13px;color:#54617f">
<small style="font-size:13px">${unsub?'You opted in to this email in your account.':'You received this email because you opened an account.'}</small><br>
${footer}${unsub?' &nbsp;·&nbsp; ':''}<a style="color:#594acb" href="${safe(base)}/contact">Support</a><br>
<small style="font-size:13px">&copy; ${new Date().getFullYear()} ${safe(config.companyName||brand())}${config.companyAddress?'<br>'+safe(config.companyAddress):''}</small></div>
</td></tr></table></td></tr></table></body></html>`;
  const text=[heading,...copy,code,cta+' '+base+action,unsub?'Unsubscribe '+unsub:''].filter(Boolean).join('\n\n')+textFooter();
  return {html,text};
}
async function enqueueLifecycle(address,subject,message){
  const {html,text}=lifecycleMessage(message);
  const headers=message.unsub?{'List-Unsubscribe':'<'+message.unsub+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}:{};
  return sendSystemEmail(address,subject,html,text,{lifo:false,headers});
}
export async function sendWelcome(user){
  const start=await automationStart();
  if(!start||!(await lifecycleSettings()).welcome)return false;
  const claimed=await one(`UPDATE users SET welcome_sent_at=now() WHERE id=$1 AND welcome_sent_at IS NULL
    AND email_verified AND status='active' AND role='user' AND created_at>=$2::timestamptz RETURNING email,name`,[user.id,start]);
  if(!claimed)return false;
  const first=String(claimed.name||'').trim().split(/\s+/)[0].slice(0,50);
  const ok=await enqueueLifecycle(claimed.email,'Welcome to '+brand(),{
    heading:first?'Welcome, '+first:'Welcome to '+brand(),
    copy:['Your account is ready. Start by adding a domain you own and verifying its DNS records.',
      'Create an API key to send from your app, or set up a mailbox to send and receive email from your browser.'],
    cta:'Open dashboard'});
  if(!ok)await run('UPDATE users SET welcome_sent_at=NULL WHERE id=$1',[user.id]);
  return Boolean(ok);
}
const eligible=`u.email_verified AND u.status='active' AND u.role='user' AND u.plan_id='free'
  AND c.verified_address=lower(u.email)
  AND NOT EXISTS(SELECT 1 FROM payments x WHERE x.user_id=u.id AND x.status IN ('paid','review'))
  AND NOT EXISTS(SELECT 1 FROM newsletter_optouts o WHERE lower(o.email)=lower(u.email))`;
const canOffer=`${eligible} AND c.offers AND u.offer_sent_at IS NULL
  AND u.created_at>=now()-interval '60 days' AND u.created_at<=now()-make_interval(days=>$1::int)
  AND (u.welcome_sent_at IS NULL OR u.welcome_sent_at < now()-interval '24 hours')
  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.user_id=u.id AND
    (p.created_at>now()-interval '24 hours' OR (p.status='pending' AND p.expires_at>now())))
  AND NOT EXISTS (SELECT 1 FROM dakiya_recoveries h WHERE h.user_id=u.id AND h.claimed_at>now()-interval '24 hours')`;
const canRemind=`${eligible} AND c.reminders AND p.user_id=u.id AND p.created_at>=c.reminders_since
  AND p.created_at >= $1::timestamptz AND p.created_at<=now()-interval '2 hours' AND p.created_at>now()-interval '26 hours'
  AND p.status IN ('expired','pending') AND p.amount_usd>0 AND COALESCE(p.tx_hash,'')=''
  AND ((p.provider IN ('upi','crypto') AND p.pay_amount>0) OR (p.provider='binance' AND p.provider_ref IS NOT NULL))
  AND NOT EXISTS(SELECT 1 FROM payments newer WHERE newer.user_id=u.id AND (newer.created_at,newer.id)>(p.created_at,p.id))
  AND (u.offer_sent_at IS NULL OR u.offer_sent_at<now()-interval '24 hours')`;
async function runRecovery(start){
  const due=await q(`SELECT u.id,p.id AS payment_id FROM users u JOIN dakiya_mail_choices c ON c.user_id=u.id
    JOIN payments p ON p.user_id=u.id WHERE ${canRemind}
    AND NOT EXISTS(SELECT 1 FROM dakiya_recoveries h WHERE h.user_id=u.id AND h.claimed_at>now()-interval '7 days')
    ORDER BY p.created_at LIMIT 20`,[start]);
  for(const item of due){
    const claimed=await one(`INSERT INTO dakiya_recoveries AS r(user_id,payment_id)
      SELECT u.id,p.id FROM users u JOIN dakiya_mail_choices c ON c.user_id=u.id JOIN payments p ON p.user_id=u.id
      WHERE ${canRemind} AND u.id=$2 AND p.id=$3
      ON CONFLICT(user_id) DO UPDATE SET payment_id=excluded.payment_id,claimed_at=now(),state='claimed'
      WHERE r.claimed_at<=now()-interval '7 days' AND r.payment_id<>excluded.payment_id RETURNING user_id`,[start,item.id,item.payment_id]);
    if(!claimed)continue;
    let state='skipped';
    try{
      const fresh=await one(`SELECT u.email FROM users u JOIN dakiya_mail_choices c ON c.user_id=u.id
        JOIN payments p ON p.user_id=u.id WHERE ${canRemind} AND u.id=$2 AND p.id=$3`,[start,item.id,item.payment_id]);
      if(fresh){
        const ok=await enqueueLifecycle(fresh.email,'Continue your '+brand()+' checkout',{
          heading:'Ready to finish your checkout?',
          copy:['You started choosing a paid plan. You can review the current price and billing period in your dashboard.',
                'If you already paid, check your payment status before trying again. You can ignore this email if you want to stay on the free plan.'],
          cta:'Review checkout',unsub:unsubUrl(fresh.email)});
        state=ok?'queued':'failed';
      }
    }catch{state='failed'}
    await run('UPDATE dakiya_recoveries SET state=$1 WHERE user_id=$2 AND payment_id=$3',[state,item.id,item.payment_id]);
  }
}
async function runOffers(cfg){
  const days=Number(cfg.offer_after_days),percent=Number(cfg.offer_percent),code=String(cfg.offer_code||'').toUpperCase();
  if(!Number.isInteger(days)||days<0||days>60||!Number.isInteger(percent)||percent<1||percent>100||!/^[A-Z0-9_-]{3,30}$/.test(code))return;
  const due=await q(`SELECT u.id FROM users u JOIN dakiya_mail_choices c ON c.user_id=u.id
    WHERE ${canOffer} ORDER BY u.created_at LIMIT 20`,[days]);
  if(!due.length)return;
  // A disabled or differently configured coupon is never silently reactivated or overwritten.
  await run(`INSERT INTO coupons(code,percent_off,note) VALUES($1,$2,'Automatic offer for new accounts') ON CONFLICT(code) DO NOTHING`,[code,percent]);
  for(const item of due){
    const claimed=await one(`UPDATE users u SET offer_sent_at=now() FROM dakiya_mail_choices c
      WHERE c.user_id=u.id AND u.id=$2 AND ${canOffer}
        AND EXISTS(SELECT 1 FROM coupons WHERE code=$3 AND active AND percent_off=$4 AND COALESCE(amount_off,0)=0
          AND (expires_at IS NULL OR expires_at>now()) AND (max_uses IS NULL OR used<max_uses))
      RETURNING u.email`,[days,item.id,code,percent]);
    if(!claimed)continue;
    const ok=await enqueueLifecycle(claimed.email,percent+'% off your first paid plan',{
      heading:'Save '+percent+'% on your first paid plan',
      copy:['Enter this promo code at checkout. Review the discounted total before paying.'],
      code,cta:'Compare plans',unsub:unsubUrl(claimed.email)});
    if(!ok)await run('UPDATE users SET offer_sent_at=NULL WHERE id=$1',[item.id]);
  }
}
async function runAccountMessages(cfg){
  const start=await automationStart();
  if(!start)return;
  if(cfg.welcome){
    const fresh=await q(`SELECT id FROM users WHERE welcome_sent_at IS NULL AND email_verified AND role='user'
      AND status='active' AND created_at>=$1::timestamptz ORDER BY created_at LIMIT 20`,[start]);
    for(const u of fresh)await sendWelcome(u).catch(()=>console.error('Welcome queue error'));
  }
  if(cfg.checkout_recovery)await runRecovery(start).catch(()=>console.error('Recovery queue error'));
  if(cfg.offer)await runOffers(cfg).catch(()=>console.error('Offer queue error'));
}
