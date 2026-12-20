// Server-side client. Keep API keys out of browser bundles.
export class Dakiya{
 #key;#base;
 constructor({apiKey,origin='https://dakiya.io'}){
  const url=new URL(origin);
  if(url.origin!==origin||(url.protocol!=='https:'&&url.hostname!=='127.0.0.1'))throw Error('Use an HTTPS origin');
  if(!apiKey)throw Error('Missing Dakiya key');
  this.#key=apiKey;this.#base=origin+'/v1/';
 }
 async #call(path,value,requestId){
  const response=await fetch(this.#base+path,{method:value?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(15000),
   headers:{authorization:'Bearer '+this.#key,...(value?{'content-type':'application/json','idempotency-key':requestId||crypto.randomUUID()}:{})},
   body:value?JSON.stringify(value):undefined});
  if(!response.ok)throw Object.assign(Error('Dakiya API returned '+response.status),{status:response.status});
  return response.json()
 }
 send(message,requestId){return this.#call('emails',message,requestId)}
 batch(messages,requestId){return this.#call('emails/batch',messages,requestId)}
 emails(){return this.#call('emails')}
 events(){return this.#call('events')}
}
