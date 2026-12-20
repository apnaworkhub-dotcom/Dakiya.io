// Run in the test harness with @electric-sql/pglite and zod installed.
import {PGlite} from '@electric-sql/pglite';
import {z} from 'zod';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const db=new PGlite();
const q=async(s,p)=>(await db.query(s,p)).rows;
await db.exec(`CREATE TABLE emails(user_id int, status text, created_at timestamptz, opened_at timestamptz, clicked_at timestamptz, broadcast_id int);
 INSERT INTO emails VALUES(1,'sent',now(),null,null,null),(1,'delivered',now(),now(),now(),34),(1,'failed',now()-interval '8 days',null,null,34),
 (1,'bounced',now()-interval '60 days',null,null,34),(2,'complained',now(),null,null,34),(1,'sent',now()-interval '92 days',null,null,null)`);
let handler;
Function('r','wrap','q','z',readFileSync(new URL('./activity.inc',import.meta.url),'utf8'))({get:(path,fn)=>{assert.equal(path,'/workspace/activity');handler=fn}},x=>x,q,z);
async function report(query={},id=1){
 let body;
 await handler({query,user:{id}},{set:(k,v)=>assert.match(v,/no-store/),json:r=>body=r});
 assert.equal(body.days.length,body.range);
 return Object.fromEntries(['total','sent','delivered','opened','clicked','bounced','failed','complained'].map(k=>[k,body.days.reduce((n,d)=>n+d[k],0)]));
}
try{
 assert.deepEqual(await report({days:'7',user_id:2}),{total:2,sent:2,delivered:1,opened:1,clicked:1,bounced:0,failed:0,complained:0});
 assert.equal((await report({channel:'broadcasts'})).total,2);
 assert.equal((await report({channel:'direct'})).total,1);
 assert.equal((await report({days:'90'})).bounced,1);
 assert.equal((await report({days:'90'},2)).complained,1);
 assert.equal((await report({},3)).total,0);
 await assert.rejects(report({days:'900'}));
 await assert.rejects(report({channel:['direct']}));
 console.log('PostgreSQL activity report passed, including account isolation, date cutoffs, empty days, channel filters and invalid inputs.');
}finally{await db.close()}
