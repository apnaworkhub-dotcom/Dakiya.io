'use client';
import {useEffect,useState} from 'react';
import countryData from './_countries.json';
const {currencies,zones,snapshot}=countryData;

const choices=[...new Set(Object.values(currencies))].sort();
function currencyHere(){
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  let region=zones[zone];
  if(!region){
    for(const pref of navigator.languages||[navigator.language]){
      try{region=new Intl.Locale(pref).region;if(currencies[region])break}catch{}
    }
  }
  return currencies[region]||'USD';
}
function valid(t){
  const age=Date.now()-Date.parse(t?.date+'T00:00:00Z');
  return age>=-86400000&&age<604800000&&t?.rates?.USD===1;
}
export function useRegion(){
  const [automatic,detect]=useState('USD'),[selected,choose]=useState('auto'),[table,update]=useState(null);
  useEffect(()=>{
    detect(currencyHere());
    try{const saved=localStorage.getItem('dakiya.currency');if(choices.includes(saved))choose(saved)}catch{}
    if(valid(snapshot))update(snapshot);
    const stop=new AbortController();
    fetch('/local-prices.json',{signal:stop.signal}).then(r=>r.ok?r.json():null).then(t=>{
      if(valid(t)&&(!valid(snapshot)||t.date>=snapshot.date))update(t);
    }).catch(()=>{});
    return ()=>stop.abort();
  },[]);
  const code=selected==='auto'?automatic:selected;
  const rate=table?.rates?.[code];
  const converted=code!=='USD'&&Number.isFinite(rate)&&rate>0;
  const format=v=>converted?'≈ '+new Intl.NumberFormat(undefined,{style:'currency',currency:code,currencyDisplay:'narrowSymbol'}).format(v*rate):'US$'+Number(v.toFixed(2));
  const picker=<div className="dk-region"><label>Currency <select aria-label="Currency" value={selected} onChange={e=>{
    const value=e.target.value;choose(value);try{localStorage.setItem('dakiya.currency',value)}catch{}
  }}>
    <option value="auto">Auto · {automatic}</option>{choices.map(c=><option key={c}>{c}</option>)}
  </select></label>
  <span>{converted?code+' estimates at the '+table.date+' exchange rate. ':code!=='USD'?'Rate unavailable. Showing USD. ':''}Checkout confirms the payment currency and total.</span></div>;
  return {format,picker,converted};
}
