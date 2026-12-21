import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('useLoginReturn.js',import.meta.url),'utf8').replace("import {useEffect} from 'react';",'').replace('export function','function');
const active={role:'user',status:'active',email_verified:true};
async function mount(user,{search='',path='/login',mode='login',recent=false,cancel=false}={}){
  let result='',calls=0;
  const window={location:{search,pathname:path,replace:url=>result=url}};
  const sessionStorage={getItem:()=>recent?Date.now():null,setItem(){}};
  const fetch=async(url,opts)=>{
    calls++;
    assert.equal(url,'/api/me');
    assert.equal(opts.credentials,'same-origin');
    return {ok:!!user,json:async()=>user};
  };
  const run=Function('window','sessionStorage','fetch','useEffect',code+';return useLoginReturn')(window,sessionStorage,fetch,fn=>{const stop=fn();if(cancel)stop?.()});
  run(mode);
  await new Promise(resolve=>setImmediate(resolve));
  return [result,calls];
}
assert.deepEqual(await mount(active),['/dashboard',1]);
for(const user of [null,{}, {...active,status:'suspended'},{...active,email_verified:false},{...active,role:'admin'}])
 assert.deepEqual(await mount(user),['',1]);
for(const opts of [{path:'/'},{search:'?error=google_failed'},{mode:'signup'}])
 assert.deepEqual(await mount(active,opts),['',0]);
for(const opts of [{recent:true},{cancel:true}])assert.deepEqual(await mount(active,opts),['',1]);
console.log('11 login return cases passed');
