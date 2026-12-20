import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from './worker.mjs';
import {regionalPage} from './localize.mjs';
const html=fs.readFileSync(new URL('index.html',import.meta.url),'utf8');
const client=html.split('<script>')[1].split('</script>')[0];
const sandbox={Intl,console};
vm.runInNewContext(client.split('const prefs=')[0]+';this.public={currencies,zones,snapshot,detectCountry,browserLanguage,fresh,messages}',sandbox);
const {currencies,snapshot,detectCountry,browserLanguage,fresh,messages}=sandbox.public;
for(const [country,code] of Object.entries({IN:'INR',US:'USD',GB:'GBP',KW:'KWD',PL:'PLN',CA:'CAD',AE:'AED',BR:'BRL',DE:'EUR',FR:'EUR',JP:'JPY',NP:'NPR',ZA:'ZAR',AU:'AUD',BD:'BDT',TH:'THB',ID:'IDR',MX:'MXN',CN:'CNY',BG:'EUR'})){
 const req=new Request('https://example.org/');
 Object.defineProperty(req,'cf',{value:{country}});
 const response=await worker.fetch(req);
 assert.match(response.headers.get('cache-control'),/no-store/);
 const page=await response.text();
 assert.equal(page.replace(/<script nonce="[^"]+">/,"<script>"),regionalPage(html,country));
 const detected=detectCountry(page.match(/data-country="([^"]*)"/)[1],'America/New_York',['en-US']);
 assert.equal(currencies[detected],code);
}
for(const [region,code] of Object.entries(currencies)){
 assert.ok(snapshot.rates[code]>0);
 for(const lang of Object.keys(messages)) {
   const locale=lang+'-'+region;
   new Intl.NumberFormat(locale,{style:'currency',currency:code}).format(5*snapshot.rates[code]);
 }
}
assert.equal(detectCountry('XX','Asia/Calcutta',['en-US']),'IN');
assert.equal(detectCountry('','Europe/Paris',['en-GB']),'FR');
assert.equal(detectCountry('','UTC',['en-AU']),'AU');
assert.equal(detectCountry('T1','UTC',['en']),'');
assert.equal(browserLanguage(['it-IT','es-MX']),'es');
assert.equal(browserLanguage(['bn-BD']),'en');
assert.equal(browserLanguage(['zh-Hans-CN']),'zh');
assert.equal(fresh('2026-01-01',Date.parse('2026-01-08')),false);
assert.equal(fresh('2026-01-07',Date.parse('2026-01-08')),true);
assert.equal(regionalPage(html,'"><script>'),html);
for(const [lang,texts] of Object.entries(messages)){
 assert.deepEqual(Object.keys(texts),Object.keys(messages.en));
 for(const [key,value] of Object.entries(texts)){
  assert.ok(value.length);
  assert.deepEqual(value.match(/\{\w+\}/g)?.sort(),messages.en[key].match(/\{\w+\}/g)?.sort());
 }
}
const real=globalThis.fetch;
let calls=0;
const get=()=>worker.fetch(new Request('https://example.org/local-prices.json'));
try{
 globalThis.fetch=async()=>{calls++;if(calls===1)throw Error('primary unavailable');return Response.json({date:new Date().toISOString().slice(0,10),usd:Object.fromEntries(Object.entries(snapshot.rates).map(([k,v])=>[k.toLowerCase(),v]))})};
 const [a,b]=await Promise.all([get(),get()]);
 assert.equal((await a.json()).rates.INR,snapshot.rates.INR);
 assert.equal((await b.json()).rates.EUR,snapshot.rates.EUR);
 assert.equal((await get()).status,200);
 assert.equal(calls,2);
}finally{globalThis.fetch=real}
console.log('Passed:',Object.keys(messages).length,'languages,',Object.keys(currencies).length,'region codes,',Object.keys(snapshot.rates).length,'currencies, country fallback, cache and mocked secondary feed.');
const {installHomepage}=await import('./server.mjs');
const {default:express}=await import('express');
const app=express();
installHomepage(app,{countryFor:()=> 'IN'});
const server=app.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
try{
 const res=await fetch('http://127.0.0.1:'+server.address().port);
 const body=await res.text();
 assert.match(body,/data-country="IN"/);
 assert.match(body,/<form hidden class="buy"/);
 assert.match(res.headers.get('cache-control'),/no-store/);
 console.log('Express localization and payment visibility passed.');
}finally{server.close()}
