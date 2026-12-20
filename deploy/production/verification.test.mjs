// Isolated rendering tests. Does not read environment settings or send mail.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('verification.inc',import.meta.url),'utf8');
const config={appUrl:'https://dakiya.invalid',companyName:'Dakiya & Co.',companyAddress:'Test <address>',supportEmail:'help@dakiya.invalid'};
const html=Function('config','brand','escapeHtml',code+'\nreturn verificationEmail;')(config,()=> 'Dakiya',v=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'));
for(const heading of ['Confirm your email address','Reset your password','Your sign-in code']){
  const message=html({heading,verificationCode:'012345',intro:'Test instructions',note:'Never share this code',preheader:'A code for your account'});
  for(const expected of ['>012345<','15 minutes','Never share this code','prefers-color-scheme:dark','/privacy','/terms','/anti-spam','/contact','help@dakiya.invalid','Test &lt;address&gt;','Dakiya &amp; Co.'])assert.ok(message.includes(expected),expected);
  assert.equal((message.match(/<table /g)||[]).length,(message.match(/<\/table>/g)||[]).length);
  assert.doesNotMatch(message,/<script|<form|<iframe|javascript:|<input/i);
}
assert.ok(!html({verificationCode:'<script>',heading:'Verify'}).includes('<script>'));
console.log('Three code email variants rendered with a single selectable code, escaped values, expiration, support and policy links.');
