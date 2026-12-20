// Isolated rendering tests. Does not read environment settings or send mail.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('maildesign.inc',import.meta.url),'utf8');
const config={appUrl:'https://dakiya.invalid',companyName:'Dakiya & Co.',companyAddress:'Test <address>',supportEmail:'help@dakiya.invalid'};
const html=Function('config','brand','escapeHtml',code.replace('export function','function')+'\nreturn emailShell;')(config,()=> 'Dakiya',v=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'));
for(const heading of ['Confirm your email address','Reset your password','Your sign-in code']){
  const message=html({heading,verificationCode:'012345',intro:'Test instructions',note:'Never share this code',preheader:'A code for your account'});
  for(const expected of ['>012345<','15 minutes','Never share this code','prefers-color-scheme:dark','/privacy','/terms','/anti-spam','/contact','help@dakiya.invalid','Test &lt;address&gt;','Dakiya &amp; Co.'])assert.ok(message.includes(expected),expected);
  assert.equal((message.match(/<table /g)||[]).length,(message.match(/<\/table>/g)||[]).length);
  assert.doesNotMatch(message,/<script|<form|<iframe|javascript:|<input/i);
}
assert.ok(!html({verificationCode:'<script>',heading:'Verify'}).includes('<script>'));
console.log('Three code email variants rendered with a single selectable code, escaped values, expiration, support and policy links.');
const notice=html({heading:'Mail delivery check',intro:'Hello',body:'<strong>Reference</strong>',note:'No action needed.'});
assert.match(notice,/mail-v4\/notice.png/);
assert.match(notice,/<strong>Reference<\/strong>/);
assert.doesNotMatch(notice,/logo.png|#0f1218|Unsubscribe|undefined/i);
for(const kind of ['welcome','checkout','offer']){
 const marketing=kind!=='welcome';
 const msg=html({kind,heading:'<A & B>',paragraphs:['<name & example>'],cta:'Open',promo:kind==='offer'?'SAVE10':undefined,unsub:marketing?'https://dakiya.invalid/remove?t=1&v=2':undefined});
 for(const piece of ['&lt;A &amp; B&gt;','&lt;name &amp; example&gt;', '/mail-v4/'+kind+'.png',marketing?'/dashboard/billing"':'/dashboard"'])assert.ok(msg.includes(piece),piece);
 assert.equal(msg.includes('Unsubscribe'),marketing);
 if(marketing)assert.ok(msg.includes('remove?t=1&amp;v=2'));
 assert.equal(msg.includes('SAVE10'),kind==='offer');
 assert.ok(msg.length<20000);
}
console.log('Delivery, welcome, checkout and promotion variants passed.');
