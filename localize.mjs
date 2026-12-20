// Daily USD reference rates. Only the server contacts the public data source.
const sources=[
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
  'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json'
];
let cache,expiry=0,inflight;
async function update(){
  for(const url of sources){
    try{
      const resp=await fetch(url,{signal:AbortSignal.timeout(3500),redirect:'error'});
      if(!resp.ok)continue;
      const {date,usd}=await resp.json();
      const age=Date.now()-Date.parse(date+'T00:00:00Z');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!(age>=-86400000&&age<7*86400000)||usd?.usd!==1)continue;
      const rates={};
      for(const [k,v] of Object.entries(usd)){
        if(/^[a-z]{3}$/.test(k)&&Number.isFinite(v)&&v>0&&v<1e10)rates[k.toUpperCase()]=v;
      }
      if(Object.keys(rates).length<100)continue;
      if(!cache||date>=cache.date)cache={date,rates};
      expiry=Date.now()+21600000;return cache;
    }catch{}
  }
  expiry=Date.now()+300000;
  return cache;
}
async function getRates(){
  if(Date.now()<expiry)return cache;
  if(!inflight)inflight=update().finally(()=>{inflight=null});
  return inflight;
}
function regionalPage(html,country){
  const code=typeof country==='string'&&/^[a-z]{2}$/i.test(country)?country.toUpperCase():'';
  return html.replace('data-country=""','data-country="'+code+'"');
}

export {getRates,regionalPage};
