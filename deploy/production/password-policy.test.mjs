import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {screen} from './password-policy.mjs';
const sample='Demo-only!7-Garden-Ferry',score=()=>({score:4});
const hash=createHash('sha1').update(sample).digest('hex').toUpperCase();
let calls=0;
function mock(count){
 return async(url,opts)=>{
  calls++;
  assert.equal(url,'https://api.pwnedpasswords.com/range/'+hash.slice(0,5));
  assert.equal(opts.headers['Add-Padding'],'true');
  assert.equal(opts.body,undefined);
  assert.equal(opts.redirect,'error');
  return new Response([...Array.from({length:799},(_,i)=>i.toString(16).padStart(35,'0')+':0'),hash.slice(5)+':'+count].join('\r\n'));
 };
}
assert.equal((await screen('Small!7',score,mock(1)))[2],'password_length');
assert.equal((await screen('🎉'.repeat(20),score,mock(1)))[2],'password_length');
assert.equal((await screen(sample,()=>({score:1}),mock(1)))[2],'password_weak');
assert.equal(calls,0);
assert.equal(await screen(sample,score,mock(0)),null);
assert.equal((await screen(sample,score,mock(42)))[2],'password_breached');
for(const failure of [()=>new Response('invalid'),()=>new Response('',{status:429}),()=>{throw Error()}])
 assert.equal((await screen(sample,score,failure))[0],503);
console.log('Length, UTF-8, weakness, range privacy, padding, breach and outage tests passed');
