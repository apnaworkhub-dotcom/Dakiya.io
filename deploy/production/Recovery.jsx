'use client';
import CodeBoxes from '@/components/CodeBoxes';
import Link from 'next/link';
import {useState} from 'react';
import Logo from '@/components/Logo';
import PasswordInput,{PasswordStrength} from '@/components/PasswordInput';
import {Button,ErrorNote,Field} from '@/components/ui';
import {APP,api,useAction} from '@/lib/api';

export default function Recovery(){
 const [step,go]=useState(0),[f,set]=useState({email:'',code:'',password:'',confirm:''});
 const act=useAction();
 const input=k=>({value:f[k],onChange:e=>set({...f,[k]:e.target.value})});
 const request=(path,body)=>api('/auth/'+path,{method:'POST',body});
 const submit=e=>{
   e.preventDefault();
   act.run(async()=>{
     const {email,code,password,confirm,grant}=f;
     if(!step){await request('forgot',{email});go(1)}
     else if(step===1){
       const result=await request('reset/verify',{email,code});
       if(!result?.grant)throw Error('Request another code.');
       set({...f,grant:result.grant,code:''});go(2);
     }else{
       if(password!==confirm)throw Error('Passwords must match.');
       await request('reset',{email,password,confirm,grant});
       window.location.replace('/dashboard');
     }
   });
 };
 return <main className="auth dk-recover"><section className="auth-card">
  <form className="body auth-form" onSubmit={submit} key={step}>
   <Link href="/" className="brand"><Logo/>{APP}</Link>
   <div className="dk-process">Account recovery · {step+1} of 3<div>{[0,1,2].map(i=><i key={i} data-active={i<=step}/>)}</div></div>
   <div aria-live="polite"><h1>{['Reset your password','Check your email','Set a new password'][step]}</h1>
   <p className="muted">{['Enter your account email to request a six-digit code.',<>If <b>{f.email}</b> has an account, a code is on its way. It expires in 15 minutes.</>,'Email verified. Choose your new password within five minutes.'][step]}</p></div>
   {!step?<Field label="Email"><input className="input" type="email" required autoFocus {...input('email')} autoComplete="email"/></Field>:
    step===1?<Field label="Verification code"><CodeBoxes required autoFocus {...input('code')}/></Field>:<>
     <input hidden readOnly autoComplete="username" value={f.email}/>
     <Field label="New password"><PasswordInput autoFocus required minLength={8} {...input('password')} autoComplete="new-password"/></Field>
     <Field label="Confirm password"><PasswordInput required {...input('confirm')} autoComplete="new-password"/></Field>
     {f.confirm&&f.confirm!==f.password?<p role="status">Passwords must match.</p>:null}
     <PasswordStrength value={f.password}/>
    </>}
   <ErrorNote>{act.error}</ErrorNote>
   <Button type="submit" variant="primary" busy={act.busy} disabled={step===1?f.code.length!==6:step===2&&(!f.password||f.confirm!==f.password)}>{['Send code','Verify code','Change password'][step]}</Button>
   <div className="spread"><Link href="/login">Back to sign in</Link>{step>0?<button type="button" disabled={act.busy} className="btn" onClick={()=>{set({email:f.email,code:'',password:'',confirm:''});go(0)}}>Request a new code</button>:null}</div>
  </form>
 </section></main>;
}
