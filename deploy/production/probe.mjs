// Use only inside an authorized Dakiya Next.js container. Never send customer sessions.
import {readFileSync} from 'node:fs';
const newer=process.argv[2]==='candidate';
const files=JSON.parse(readFileSync('.next/server/app-paths-manifest.json','utf8'));
const paths=new Set(['/']);
for(const key of Object.keys(files)){
 if(!key.endsWith('/page')||key.startsWith('/_'))continue;
 const path=key.slice(0,-5).replace('/[[...section]]','').replace('[id]','00000000-0000-4000-8000-000000000000')||'/';
 if(path.includes('[')||path.includes('('))throw Error('Review dynamic route '+key);
 paths.add(path);
}
if(paths.size<39)throw Error('Incomplete application route list: '+paths.size);
let errors=0;
for(const path of [...paths].sort()){
 const r=await fetch('http://127.0.0.1:3000'+path,{redirect:'manual',signal:AbortSignal.timeout(12000)});
 const body=await r.text();
 if(newer&&r.status===200&&!body.includes("prefers-color-scheme"))throw Error("Missing system appearance "+path);
 if(newer&&["/","/pricing","/login"].includes(path)&&!body.includes("data-appearance="))throw Error("Missing appearance control "+path);
 if(r.status>=400||body.length<120&&r.status===200)errors++;
 if(path==='/'&&newer){
  for(const wanted of ['id="mailboxes"','id="features"','href="/pricing"','href="/signup"','href="/login"','id="plan-finder"','class="dk-sales"','href="/dashboard"','id="currency"','id="language"']){
   if(!body.includes(wanted))throw Error('Missing homepage control '+wanted);
  }
  if(r.headers.get('x-dakiya-ui')!=='mobile-v3.1')throw Error('New homepage was not served');
 }
 if(newer&&path==='/'&&/\/mail\/login|business mailboxes|Web inbox/i.test(body))throw Error('Public mailbox promotion');
 if(newer&&['/login','/signup'].includes(path)&&r.status===200&&!body.includes('data-dakiya="workspace-v2"'))throw Error('Login shell missing '+path);
 if(newer&&['/mail','/dashboard','/login','/pricing'].includes(path)){
  const assets=[...body.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+[.](?:js|css))"/g)].map(m=>m[1]);
  if(!assets.length&&r.status===200)throw Error('Missing static assets '+path);
  for(const file of new Set(assets)){
   const a=await fetch('http://127.0.0.1:3000'+file,{signal:AbortSignal.timeout(5000)});
   await a.arrayBuffer();
   if(a.status!==200)throw Error('Missing asset '+file);
  }
 }
 console.log(path,r.status);
}
if(errors)throw Error('Review route failures: '+errors);
