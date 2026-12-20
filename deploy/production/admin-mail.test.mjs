// No credentials or mail server required.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
const gate=Function(readFileSync(new URL('mail_admin.inc',import.meta.url),'utf8')+';return mailboxAdmin')();
const active={role:'admin',status:'active',email_verified:true};
for(const user of [null,{},active,{...active,role:'staff'},{...active,role:'user'},{...active,status:'suspended'},{...active,email_verified:false}]){
  const res={status(n){this.code=n;return this},json(){return this.code}};
  assert.equal(gate({user},res,()=>200),user===active?200:403);
}
const home=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
assert.doesNotMatch(home,/mailbox|web inbox|\/mail\/login/i);
const options=JSON.parse(home.match(/const options=(\[.*\]);/)[1]);
const pick=runInNewContext(home.slice(home.indexOf('function recommend('),home.indexOf('function suggestPlan()'))+';recommend',{options});
for(const [month,peak,usd] of [[1000,100,0],[1000,101,5],[12000,12000,5],[12001,3000,17],[50001,3000,29.75],[100001,5000,136],[2500000,100000,977.5]]){
  assert.equal(pick(month,peak).usd,usd);
}
assert.ok(pick(2500001,90000).enterprise);
for(const args of [[1,2],[0,0],[1.5,1],[10,NaN]])assert.equal(pick(...args),null);
console.log('Role checks and plan finder thresholds passed.');
