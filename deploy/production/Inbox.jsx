'use client';
import {useState,useEffect,useRef,useCallback} from 'react';
import {api,fullDate,when} from '@/lib/api';
import MailApps from '@/components/MailApps';
import {Modal} from '@/components/ui';
import Password from './ExistingPassword';
import './maildesk.css';

const folders={inbox:'Inbox',starred:'Starred',snoozed:'Snoozed',sent:'Sent',drafts:'Drafts',archive:'Archive',all:'All mail',spam:'Spam',trash:'Trash'};
const paths={inbox:'M2 14l4-10h12l4 10v6H2zM2 14h6q4 6 8 0h6',starred:'M12 2l3 6 7 1-5 5 1.3 7L12 18l-6.3 3L7 14 2 9l7-1z',snoozed:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM12 7v5l4 2',sent:'M3 3l19 9-19 9 3-9zM6 12h16',drafts:'M4 21V3h11l5 5v13zM14 3v6h6M8 13h8M8 17h6',archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',spam:'M8 2h8l6 6v8l-6 6H8l-6-6V8zM12 7v6m0 4v.1',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',all:'M3 5h18v14H3zM3 6l9 7 9-7',label:'M3 5h12l6 7-6 7H3z',compose:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',menu:'M3 6h18M3 12h18M3 18h18',back:'M20 12H4m7-7-7 7 7 7',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6'};
function I({k}){return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={paths[k]}/></svg>}
const empty={to:'',cc:'',subject:'',text:'',in_reply_to:''};
const post=(name,body)=>api('/mail/desk/'+name,{method:'POST',body});
function Editor({draft,close,from}){
 const [fields,set]=useState(draft.body),[status,info]=useState(''),[error,fail]=useState(''),[busy,disable]=useState(false);
 const live=useRef(draft.body),key=useRef({id:draft.id,rev:draft.rev}),saved=useRef(draft.rev?JSON.stringify(draft.body):JSON.stringify(empty)),chain=useRef(Promise.resolve()),timer=useRef(),locked=useRef(false);
 const save=useCallback(()=>{
  clearTimeout(timer.current);
  chain.current=chain.current.catch(()=>{}).then(async()=>{
   const body=live.current, snapshot=JSON.stringify(body);
   if(snapshot===saved.current)return;
   info('Saving…');
   key.current=await post('drafts',{...key.current,body});
   saved.current=snapshot;info('Saved');fail('');
  });
  return chain.current;
 },[]);
 useEffect(()=>{
  const warn=e=>{if(locked.current||JSON.stringify(live.current)!==saved.current){e.preventDefault();e.returnValue=true}};
  const hidden=()=>{if(document.hidden&&!locked.current)save().catch(e=>fail(e.message))};
  window.addEventListener('beforeunload',warn);document.addEventListener('visibilitychange',hidden);
  return ()=>{clearTimeout(timer.current);window.removeEventListener('beforeunload',warn);document.removeEventListener('visibilitychange',hidden)};
 },[save]);
 function change(e){
  const next={...live.current,[e.target.name]:e.target.value};live.current=next;set(next);clearTimeout(timer.current);info('Editing…');
  timer.current=setTimeout(()=>save().catch(e=>{info('');fail(e.message)}),700);
 }
 async function finish(kind){
  if(locked.current)return;
  if(kind==='discard'&&!window.confirm('Discard this draft?'))return;
  locked.current=true;disable(true);clearTimeout(timer.current);
  try{
   if(kind==='discard')await chain.current.catch(()=>{});
   else await save();
   if(kind==='send'){
    const f=live.current;
    await api('/mail/send',{method:'POST',body:{to:f.to,cc:f.cc||undefined,subject:f.subject,text:f.text,in_reply_to:f.in_reply_to||undefined}});
    try{await post('discard',key.current)}catch{close('Email sent. A copy may still be in Drafts.');return}
   }
   if(kind==='discard'&&key.current.rev)await post('discard',key.current);
   close(kind==='send'?'Email sent.':kind==='discard'?'Draft discarded.':key.current.rev?'Draft saved.':'');
  }catch(e){fail(e.message);info('');disable(false);locked.current=false}
 }
 return <Modal title={fields.in_reply_to?'Reply':'New message'} wide onClose={()=>finish('save')}><form className="dk-editor" onSubmit={e=>{e.preventDefault();finish('send')}}>
 <small>From {from}</small>
 {['to','cc','subject'].map((k,i)=><label key={k}>{['To','Cc','Subject'][i]}<input className="input" name={k} disabled={busy} required={i!==1} autoFocus={!i&&!fields.to} value={fields[k]} maxLength={i===2?900:3000} onChange={change} placeholder={i?'':'Separate addresses with commas'}/></label>)}
 <textarea className="input" disabled={busy} required autoFocus={!!fields.to} name="text" rows={9} maxLength={500000} value={fields.text} onChange={change} aria-label="Message" placeholder="Write your message…"/>
 {error&&<p role="alert">{error}</p>}
 <div className="dk-tools"><button className="btn primary" disabled={busy}>Send</button><small role="status">{status}</small><button className="btn" type="button" disabled={busy} onClick={()=>finish('save')}>Save &amp; close</button><button className="btn" type="button" disabled={busy} onClick={()=>finish('discard')}>Discard</button></div>
 </form></Modal>
}
export default function Mail(){
 const [me,account]=useState(null),[folder,pick]=useState('inbox'),[label,filter]=useState(''),[query,search]=useState(''),[offset,page]=useState(0),[data,list]=useState(null),[open,read]=useState(null),[checked,select]=useState([]),[panel,show]=useState(''),[draft,edit]=useState(null),[menu,toggle]=useState(false),[note,tell]=useState(''),[error,fail]=useState('');
 const seq=useRef(0),reading=useRef(0);
 const loadMe=useCallback(async()=>{try{account(await api('/mail/me'))}catch{window.location.assign('/mail/login')}},[]);
 const refresh=useCallback(async()=>{
  const n=++seq.current;try{
   const response=await api('/mail/desk?'+new URLSearchParams({folder,q:query,label,offset}));
   if(n!==seq.current)return;
   if(offset>0&&!response.data.length){page(0);return}list(response);fail('');
  }catch(e){if(n===seq.current)fail(e.message)}
 },[folder,query,label,offset]);
 useEffect(()=>{loadMe()},[loadMe]);
 useEffect(()=>{if(!me)return;const id=setTimeout(refresh,query?240:0);return ()=>clearTimeout(id)},[refresh,!!me]);
 useEffect(()=>{const id=setInterval(()=>{if(!document.hidden&&!draft&&!checked.length){refresh();loadMe()}},30000);return ()=>clearInterval(id)},[refresh,loadMe,draft,checked.length]);
 useEffect(()=>{if(!note)return;const id=setTimeout(()=>tell(''),4600);return ()=>clearTimeout(id)},[note]);
 const back=()=>{reading.current++;read(null);select([])};
 const reset=()=>{seq.current++;back();page(0);list(null);toggle(false)};
 const go=(k,l='')=>{reset();pick(k);search('');filter(l);if(k===folder&&l===label&&!offset&&!query)refresh()};
 const newMail=(values={})=>edit({id:crypto.randomUUID(),rev:0,body:{...empty,...values}});
 async function view(m){
  const n=++reading.current;
  try{
   if(folder==='drafts'){const d=await api('/mail/desk/drafts/'+m.id);if(n===reading.current)edit(d);return}
   const item=await api('/mail/messages/'+m.id);
   if(n!==reading.current)return;
   read({...m,...item});select([]);refresh();loadMe();
   const related=await api('/mail/desk/related/'+m.id).catch(()=>null);
   if(n===reading.current&&related)read(x=>x&&{...x,related:related.data});
  }catch(e){fail(e.message)}
 }
 async function move(action,ids,keep=false){
  const body={action,ids};
  if(action==='label'){body.label=prompt('Label name · Clear to remove',open?.label||'');if(body.label===null)return}
  if(action==='snooze'){const hours=prompt('Snooze for how many hours?','24');if(!hours)return;body.wake=Date.now()+Math.round(3600000*Number(hours))}
  try{await post('action',body);if(!keep)back();else read(m=>m&&{...m,starred:action==='star'});refresh();loadMe();tell('Mailbox updated.')}catch(e){fail(e.message)}
 }
 async function remove(){
  if(!window.confirm('Permanently delete this email and its attachments?'))return;
  try{await api('/mail/messages/'+open.id,{method:'DELETE'});back();refresh();loadMe()}catch(e){fail(e.message)}
 }
 const quote=m=>'\n\nOn '+fullDate(m.created_at)+', '+(m.from_name||m.from_addr)+' wrote:\n'+(m.text_body||'').split('\n').map(s=>'> '+s).join('\n');
 const reply=m=>newMail({to:m.folder==='sent'?m.to_addrs:m.from_addr,subject:/^re:/i.test(m.subject)?m.subject:'Re: '+m.subject,in_reply_to:m.message_id||'',text:quote(m)});
 const forward=m=>newMail({subject:'Fwd: '+m.subject,text:'\n\nForwarded message\nFrom '+m.from_addr+'\nSent '+fullDate(m.created_at)+'\nSubject '+m.subject+'\n\n'+(m.text_body||'')});
 const star=m=><button className={'dk-star '+(m.starred?'is-star':'')} aria-label={m.starred?'Remove star':'Star'} title={m.starred?'Remove star':'Star'} onClick={()=>move(m.starred?'unstar':'star',[m.id],true)}><I k="starred"/></button>;
 const operations=ids=><div className="dk-tools">{[['archive','Archive'],['inbox','Move to inbox'],['label','Label'],['snooze','Snooze'],['unread','Mark unread'],['read','Mark read'],['spam','Move to spam'],['trash','Trash']].map(([key,name])=><button key={key} onClick={()=>move(key,ids)}>{name}</button>)}</div>;
 if(!me)return <div className="auth"><p>Opening your mailbox…</p></div>;
 const rows=data?.data||[],drafts=folder==='drafts';
 return <><div className="dk-mail">
 <header><button aria-label="Toggle folders" aria-expanded={menu} className="dk-menu" onClick={()=>toggle(!menu)}><I k="menu"/></button><a className="dk-brand" href="/"><I k="all"/> DAKIYA</a>
 <label><I k="search"/><input type="search" value={query} maxLength={160} aria-label="Search mail" placeholder="Search this folder" title="Try from:, to:, subject:, is:unread or is:starred" onChange={e=>{back();page(0);search(e.target.value)}}/></label>
 <button onClick={()=>show('account')} className="dk-user">{me.address}</button></header>
 <div className={'dk-shell '+(menu?'show':'')}><aside>
 <button className="dk-write" onClick={()=>newMail()}><I k="compose"/>Compose</button>
 {Object.entries(folders).map(([k,name])=><button key={k} aria-current={folder===k?'page':undefined} onClick={()=>go(k)}><I k={k}/>{name}<b>{k==='inbox'?data?.unread||'':k==='drafts'?data?.drafts||'':''}</b></button>)}
 {data?.labels?.length>0&&<h3>Labels</h3>}
 {data?.labels?.map(l=><button key={l} onClick={()=>go('label',l)} aria-current={folder==='label'&&l===label?'page':undefined}><I k="label"/><span>{l}</span></button>)}
 <hr/><button onClick={()=>show('account')}>Account &amp; limits</button><button onClick={()=>show('apps')}>Mail apps and Gmail</button>
 <button onClick={()=>show('pw')}>Change password</button>
 <button onClick={async()=>{try{await api('/mail/logout',{method:'POST'});window.location.replace('/mail/login')}catch(e){fail(e.message)}}}>Sign out</button></aside>
 <main>
 {error&&<p className="dk-error" role="alert">{error}</p>}
 {open?<><div className="dk-bar"><button onClick={back}><I k="back"/>Back</button>{star(open)}{operations([open.id])}{open.folder==='trash'&&<button onClick={remove}>Delete forever</button>}</div>
 <article><h1>{open.subject||'(No subject)'}</h1><div className="dk-from"><span>{open.from_name||open.from_addr}</span> {open.from_name&&open.from_addr}<small>{fullDate(open.created_at)}</small></div>
 <p>To {open.to_addrs}{open.cc&&' · Cc '+open.cc}</p>
 {open.files?.map(f=><a className="btn sm" key={f.id} href={'/api/mail/files/'+f.id}>{f.filename} ({Math.ceil(f.size/1024)} KB)</a>)}
 {open.html_body?<iframe sandbox="" referrerPolicy="no-referrer" title="Email content" srcDoc={open.html_body}/>:<pre>{open.text_body}</pre>}
 <div className="dk-tools"><button className="dk-write" onClick={()=>reply(open)}>Reply</button><button onClick={()=>forward(open)}>Forward</button></div>
 {open.related?.length>0&&<><h3>Conversation</h3>{open.related.map(m=><button className="dk-related" key={m.id} onClick={()=>view(m)}>{m.from_addr} · {m.subject} · {when(m.created_at)}</button>)}</>}
 </article></>:<>
 <div className="dk-bar">{!drafts&&rows.length>0&&<input type="checkbox" aria-label="Select page" checked={!!checked.length&&checked.length===rows.length} onChange={e=>select(e.target.checked?rows.map(m=>m.id):[])}/>}
 {checked.length?operations(checked):<><h1>{folder==='label'?label:folders[folder]}</h1><button onClick={refresh}>Refresh</button></>}
 <div className="dk-pager">{offset>0&&<button onClick={()=>{page(Math.max(offset-40,0));select([])}}>Previous</button>}{rows.length>0&&<small>{offset+1}–{offset+rows.length}</small>}{data?.more&&<button onClick={()=>{page(offset+40);select([])}}>Next</button>}</div></div>
 {!data&&!error?<p className="dk-empty">Loading…</p>:!rows.length&&!error?<div className="dk-empty"><I k={folder}/><h2>{query?'No matching mail':'No messages here'}</h2><button onClick={()=>newMail()}>Write email</button></div>:null}
 {rows.map(m=><div key={m.id} className={'dk-row '+(!m.seen?'unread ':'')+(checked.includes(m.id)?'picked':'')}>
 {!drafts&&<><input type="checkbox" aria-label={'Select '+m.subject} checked={checked.includes(m.id)} onChange={e=>select(e.target.checked?[...checked,m.id]:checked.filter(id=>id!==m.id))}/>{star(m)}</>}
 <button className="dk-open" onClick={()=>view(m)}><span>{m.folder==='sent'||drafts?'To '+(m.to_addrs||'…'):m.from_name||m.from_addr}</span><span>{m.label&&<em>{m.label}</em>}{m.has_files?'📎 ':''}{m.subject||'(No subject)'}<small> — {m.preview}</small></span><time>{m.wake_at?'Until '+fullDate(m.wake_at):when(m.created_at)}</time></button>
 </div>)}</>}
 </main></div>
 <button className="dk-fab dk-write" onClick={()=>newMail()}><I k="compose"/>Compose</button>
 {note&&<div role="status" className="dk-toast">{note}</div>}</div>
 {draft&&<Editor draft={draft} from={me.address} close={msg=>{edit(null);tell(msg);refresh();loadMe()}}/>}
 {panel==='pw'&&<Password onClose={()=>show('')}/>}
 {panel==='apps'&&<Modal title="Mail apps and Gmail" onClose={()=>show('')} wide><MailApps me={me} onSaved={loadMe}/></Modal>}
 {panel==='account'&&<Modal title="Your account" onClose={()=>show('')}><p>{me.address}</p>{me.unlimited?<p>Unlimited mailbox</p>:<><p>{me.usage.today} of {me.daily_limit} emails today</p><p>{me.usage.month} of {me.monthly_limit} this month</p>{me.free_until&&<p>{me.expired?'The free year is over. Ask the account owner to extend it.':'Free until '+new Date(me.free_until).toLocaleDateString()}</p>}</>}<div className="dk-tools"><button className="btn" onClick={()=>show('apps')}>Mail apps and Gmail</button><button className="btn" onClick={()=>show('pw')}>Change password</button></div></Modal>}
 </>;
}
