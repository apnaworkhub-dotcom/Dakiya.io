'use client';
import {useState,useEffect} from 'react';
import {api} from '@/lib/api';
const path='/workspace/story-bonus';
export default function Story({review=false}){
 const [data,set]=useState(null),[error,warn]=useState(''),[busy,wait]=useState(false),[rev,refresh]=useState(0);
 const url=path+(review?'/review':'');
 useEffect(()=>{
   let active=true;
   api(url).then(x=>{if(active){set(x);warn('')}}).catch(()=>{if(active)warn('Could not load story rewards.')});
   return ()=>{active=false};
 },[url,rev]);
 async function save(body){
   if(busy)return;
   wait(true);warn('');
   try{
     const row=await api(url,{method:'POST',body});
     if(review){set(null);refresh(v=>v+1)}
     else set({...data,...row,note:''});
   }catch(e){warn(e.message)}finally{wait(false)}
 }
 if(data?.eligible===false||(!data&&!error))return null;
 const retry=<button type="button" className="btn sm" disabled={busy} onClick={()=>refresh(v=>v+1)}>Refresh</button>;
 const notice=error?<p role="alert" className="error">{error} {retry}</p>:null;
 if(!data)return notice;
 if(review)return <section className="panel pad stack dk-story">
   <div className="spread"><h2 className="section-title">Story rewards · {data.rows.length}{data.rows.length===40?'+':''}</h2>{retry}</div>
   {notice}
   {!data.rows.length?<span className="muted">No stories waiting for review.</span>:<p>Check the original story, Dakiya mention, reward disclosure and matching code before approving. No follow required.</p>}
   {data.rows.map(r=><div className="dk-proof" key={r.id}>
    <b>{r.email}</b> · <code>DK-{r.code}</code>
    <p><a href={r.proof} target="_blank" rel="noopener noreferrer nofollow">{r.proof}</a></p>
    <small>{new Date(r.submitted).toLocaleString()}</small>
    <div className="actions">
      <button className="btn primary" disabled={busy} onClick={()=>{if(confirm('Credit 3,000 sends to '+r.email+'?'))save({id:r.id,decision:'approved',note:''})}}>Approve +3,000</button>
      <button className="btn" disabled={busy} onClick={()=>{const note=prompt('What should the user correct? (180 characters max)');if(note?.trim())save({id:r.id,decision:'revise',note})}}>Request changes</button>
    </div>
   </div>)}
 </section>;
 const {state,code}=data;
 return <section className="panel pad stack dk-story">
  <div className="spread"><div className="dk-overline">Developer reward</div><a href="https://x.com/dakiya_io" target="_blank" rel="noopener noreferrer">Follow @dakiya_io on X ↗</a></div>
  <h2 className="section-title">{state==='approved'?'3,000 bonus sends credited':state==='pending'?'Story submitted for review':'Share your story and earn 3,000 email sends'}</h2>
  {notice}
  {state==='approved'?<p>Your current bonus balance is <b>{Number(data.balance).toLocaleString()}</b> sends.</p>:state==='pending'?<div>We’ll check your post and update this card. {retry}</div>:
  <details open={state==='revise'}>
   <summary>How to claim your bonus</summary>
   {data.note?<p role="status">Please update your submission. {data.note}</p>:null}
   <ol>
    <li>Share what you’re building with Dakiya in an original public Instagram story or X post. Include dakiya.io, <b>@dakiya_io</b> and your campaign code <code>DK-{code}</code>.</li>
    <li>Clearly disclose the incentive, for example “Ad · I can earn 3,000 email sends from Dakiya for this story.” Use the platform’s paid partnership label. Never share keys, login codes or customer data.</li>
    <li>Submit the public link while it’s visible. If it expires before review, we may ask for an updated link.</li>
   </ol>
   <form className="stack" onSubmit={e=>{e.preventDefault();save({link:e.currentTarget.elements.proof.value,disclosed:true})}}>
    <label>Story or post URL<input className="input" type="url" name="proof" maxLength={800} placeholder="https://x.com/yourname/status/…" required/></label>
    <label className="check"><input type="checkbox" required/> I created this story and disclosed the reward.</label>
    <button className="btn primary" disabled={busy}>{busy?'Submitting…':'Submit for review'}</button>
   </form>
  </details>}
  <small className="muted">One reward per verified account after approval. Bonus sends apply after your monthly quota. Daily limits still apply. Following is optional.</small>
 </section>;
}
