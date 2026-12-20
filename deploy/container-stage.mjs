// Private single-user demo. The matching Compose file publishes only to host loopback.
import {existsSync} from 'node:fs';
import {createApp} from '../server.mjs';
import {database} from '../database.mjs';
import {sampleMail} from '../demo.mjs';

if(!existsSync('/.dockerenv')||process.cwd()!=='/state'||process.getuid()===0||
   process.env.NODE_ENV!=='development'||process.env.DAKIYA_PRIVATE_STAGE!=='1'){
 throw Error('Run via compose.staging.yaml only');
}
process.umask(0o077);
const store=database('/state/staging-demo.sqlite');
sampleMail(store);
const {app}=createApp({origin:'http://127.0.0.1:3000',store,account:async()=> 'local-demo'});
// Payment, mail provider, SMTP and webhook configuration is deliberately absent.
const server=app.listen(3000,'0.0.0.0',()=>console.log('Private Dakiya staging ready'));
function stop(){server.close(()=>store.db.close())}
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
