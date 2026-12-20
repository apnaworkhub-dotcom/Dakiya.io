import {smtp} from './smtp.mjs';
import {database} from './database.mjs';
import {createTransport} from 'nodemailer';
import {api} from './platform.mjs';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const workspace=mkdtempSync(join(tmpdir(),'dakiya-smtp-'));
const store=database(),origin='https://example.org';
let server,checks=0;
try{
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-sha256','-nodes','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout','key.pem','-out','cert.pem','-days','1'],{cwd:workspace,stdio:'ignore'});
 const cert=readFileSync(join(workspace,'cert.pem'));
 server=smtp({store,origin,permitted:(owner,channel,ip)=>{checks++;return owner==='test-user'&&channel==='smtp'&&ip==='127.0.0.1'},key:readFileSync(join(workspace,'key.pem')),cert});
 server.listen(0,'127.0.0.1');await once(server.server,'listening');
 const keyResponse=await api(new Request(origin+'/v1/keys',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({label:'smtp',scope:'send'})}),store,'test-user');
 const {key}=await keyResponse.json();
 const client=createTransport({host:'127.0.0.1',port:server.server.address().port,secure:true,tls:{ca:cert,servername:'localhost'},auth:{user:'dakiya',pass:key}});
 const message={from:'shop@example.com',to:'tester@example.net',subject:'SMTP test',text:'local only',messageId:'<local@example.com>'};
 await client.sendMail(message);await client.sendMail(message);
 const row=store.db.prepare('SELECT count(*) AS n,mode,state FROM messages').get();
 assert(checks>=4);assert.equal(row.n,1);assert.equal(row.mode,'test');assert.equal(row.state,'delivered');
 console.log('SMTP over verified local TLS passed, including duplicate prevention.');
}finally{server?.close();store.db.close();rmSync(workspace,{recursive:true,force:true})}
