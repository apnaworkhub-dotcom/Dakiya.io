import {one} from './src/db.js';
import {emailShell,textFooter} from './src/lib/emailtpl.js';
import {sendSystemEmail,systemSender} from './src/lib/sysmail.js';
import {unsubUrl} from './src/lib/newsletter.js';
import {allowed,identity} from './src/lib/sender-policy.mjs';
const to=process.argv[2];
if(!/^[a-z0-9.]+@gmail\.com$/i.test(to))throw Error('Expected one Gmail recipient');
for(const kind of ['offer','checkout','story','newsletter','preview'])await allowed(one,to,kind);
for(const [kind,heading,copy,cta] of [
 ['security','Dakiya security alert test','This is a delivery test you requested. No sign-in or password change took place. No action is needed.'],
 ['welcome','Welcome to Dakiya','Ready to send your first email? Connect your domain in the dashboard, then send a test message to yourself.','Open dashboard'],
 ['preview','Compare Dakiya email plans','Starter costs $5 per month. If you need 50,000 sends a month, Pro starts at $17. Compare the plans before you upgrade.','Compare plans']
]){
 const s=await systemSender(kind);
 if(!s.signed||s.address!==identity(kind))throw Error('Check sender '+kind);
 const subject=heading+' · DK3S21G';
 if(await one('SELECT 1 FROM emails WHERE subject=$1 AND lower(to_addrs[1])=$2',[subject,to])){console.log(kind,'already exists');continue}
 const unsub=kind==='preview'?unsubUrl(to):'';
 const headers=unsub?{'List-Unsubscribe':'<'+unsub+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}:{};
 const html=emailShell({heading,kind:unsub?'offer':kind,paragraphs:[copy],preheader:copy,cta,unsub});
 const text=[heading,copy,cta&&'https://app.dakiya.io/dashboard'+(unsub?'/billing':''),unsub&&'Unsubscribe '+unsub].filter(Boolean).join('\n\n')+textFooter();
 if(process.argv[3]==='send'&&!await sendSystemEmail(to,subject,html,text,{kind,headers,lifo:false}))throw Error('Not queued '+kind);
 console.log(s.address,process.argv[3]==='send'?'queued':'ready');
}
process.exit(0);
