import {sendSystemEmail} from '../lib/sysmail.js';
import {emailShell,textFooter} from '../lib/emailtpl.js';
async function securityMail(req,id,event){
  try{
    const account=await one('SELECT email FROM users WHERE id=$1 AND email_verified',[id]);
    if(!account)return;
    const ip=clientIp(req);
    const admin=event==='admin_reset';
    let place='Unavailable';
    try{
      const country=geo.lookup(ip)?.country;
      if(country)place=new Intl.DisplayNames(['en'],{type:'region'}).of(country);
    }catch{}
    const heading=event==='reset'?'Password reset and signed in':admin?'An administrator reset your password':event==='change'?'Your password changed':'New sign-in to Dakiya';
    const paragraphs=[new Date().toUTCString()];
    if(!admin)paragraphs.push((event==='google'?'Google sign-in · ':'')+device(req.headers['user-agent']),'Approximate location · '+place,'IP address · '+(ip||'Unavailable'));
    paragraphs.push('If this was you, no action is needed. Otherwise, go directly to dakiya.io, reset your password and contact support.');
    const sent=await sendSystemEmail(account.email,heading,emailShell({kind:'security',heading,paragraphs}),[heading,...paragraphs].join('\n\n')+textFooter());
    if(!sent)console.error('Security notification could not be queued');
  }catch{console.error('Security notification unavailable')}
}
