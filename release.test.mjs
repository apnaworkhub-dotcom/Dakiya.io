import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,symlinkSync,mkdirSync,writeFileSync} from 'node:fs';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateKeyPairSync} from 'node:crypto';
import {createServer} from 'node:net';
import {database} from './database.mjs';
const tmp=mkdtempSync(join(tmpdir(),'dakiya-start-'));
const current=join(tmp,'current'),state=join(tmp,'state');
symlinkSync(fileURLToPath(new URL('.',import.meta.url)),current,'dir');
mkdirSync(state);
const db=join(state,'staging.sqlite'),pub=join(tmp,'public.pem');
const {publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
writeFileSync(pub,publicKey.export({type:'spki',format:'pem'}));
async function run(demo){
 const probe=createServer();
 probe.listen(demo?3000:0,'127.0.0.1');await once(probe,'listening');
 const port=probe.address().port;probe.close();await once(probe,'close');
 const host='http://127.0.0.1:'+port;
 const env=demo?{NODE_ENV:'development'}:{NODE_ENV:'production',DATABASE_FILE:db,ORIGIN:'https://127.0.0.1:'+port,
  JWT_ISSUER:'fixture',JWT_AUDIENCE:'fixture',JWT_PUBLIC_KEY_FILE:pub,PORT:String(port),TRUST_LOOPBACK_PROXY:'true'};
 const child=spawn(process.execPath,['--max-old-space-size=512',join(current,'server.mjs'),...(demo?['--demo']:[])],{env,cwd:state,stdio:['ignore','pipe','inherit']});
 const exited=once(child,'exit');
 try{
  const response=await Promise.race([once(child.stdout,'data',{signal:AbortSignal.timeout(8000)}),exited.then(()=>{throw Error('Service quit before listening')})]);
  assert.match(String(response[0]),/Dakiya ready/);
  const url=host+'/mail/api/list';
  const r=await fetch(url,{headers:{'x-forwarded-for':'192.0.2.54'},signal:AbortSignal.timeout(4000)});
  if(demo){
   assert.equal(r.status,200);assert.equal((await r.json()).rows.length,5);
   assert.equal((await fetch(host+'/mail')).status,200);
  }else{
   assert.equal(r.status,401);assert.equal((await fetch(url)).status,400);
   assert.equal((await fetch(host+'/mail',{headers:{'x-forwarded-for':'192.0.2.54'}})).status,401);
  }
 }finally{
  child.kill('SIGTERM');await exited;
 }
}
try{
 await run(true);await run(true);
 await run(false);
 const {db:live}=database(db);assert.equal(live.prepare('SELECT count(*) n FROM inbox').get().n,0);live.close();
 console.log('Release symlink, demo restart, separate data, forwarded client and anonymous access checks passed.');
}finally{rmSync(tmp,{recursive:true,force:true})}
