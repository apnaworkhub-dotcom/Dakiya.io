'use client';
import {useState,useEffect} from 'react';
import {api} from '@/lib/api';

const path='/workspace/email-preferences';
export default function EmailPreferences(){
  const [options,set]=useState(null),[message,notify]=useState(''),[busy,wait]=useState(false);
  useEffect(()=>{
    let active=true;
    api(path).then(data=>{if(active)set(data)}).catch(()=>{if(active)notify('Email preferences are unavailable. Reload to try again.')});
    return ()=>{active=false};
  },[]);
  async function save(){
    wait(true);notify('');
    try{
      const data=await api(path,{method:'PUT',body:{offers:options.offers,reminders:options.reminders}});
      set(data);notify('Preferences saved.');
    }catch{notify('Changes were not saved. Reload and try again.')}
    finally{wait(false)}
  }
  return <section className="panel pad stack dk-consent" id="email-preferences">
    <h2>Email preferences</h2>
    {options?.unsubscribed?<p className="muted">You unsubscribed from promotional emails. Offers and checkout reminders are off.</p>:options?<>
      <label className="check"><input type="checkbox" disabled={busy} checked={options.reminders} onChange={e=>{notify('');set({...options,reminders:e.target.checked})}}/>
        <span><b>Checkout reminders</b><small>Send me one reminder if I leave my first plan purchase unfinished. At most once a week.</small></span></label>
      <label className="check"><input type="checkbox" disabled={busy} checked={options.offers} onChange={e=>{notify('');set({...options,offers:e.target.checked})}}/>
        <span><b>First-plan offer</b><small>Send me a one-time discount if my free account qualifies.</small></span></label>
      <div><button type="button" className="btn" onClick={save} disabled={busy}>{busy?'Saving…':'Save preferences'}</button></div>
    </>:null}
    {message?<div role="status">{message}</div>:null}
  </section>;
}
export function ResumePlan({payments,plans,onReview}){
  const last=payments?.[0],plan=plans?.find(p=>p.id===last?.plan_id);
  if(!plan||!['pending','expired'].includes(last.status)||payments.some(p=>['paid','review'].includes(p.status))||
    Date.now()-Date.parse(last.created_at)>48*3600000||Number(plan.price_usd)<=0)return null;
  return <section className="panel pad stack dk-consent">
    <h2>Continue your checkout</h2>
    <p className="muted">You selected {plan.name}. Review the current price and billing period before paying. If you already paid, check the payment status first.</p>
    <div><button className="btn primary" type="button" onClick={()=>onReview(plan)}>Review {plan.name}</button></div>
  </section>;
}
