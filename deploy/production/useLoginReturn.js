'use client';
import {useEffect} from 'react';

export function useLoginReturn(mode){
  useEffect(()=>{
    if(mode!=='login'||window.location.pathname!=='/login')return;
    // Never mask a rejected attempt with an unrelated existing account.
    if(new URLSearchParams(window.location.search).has('error'))return;
    const controller=new AbortController();
    const check=async()=>{
      try{
        const response=await fetch('/api/me',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
        if(!response.ok)return;
        const user=await response.json();
        if(controller.signal.aborted||user?.role!=='user'||user.status!=='active'||!user.email_verified)return;
        if(window.location.pathname!=='/login'||new URLSearchParams(window.location.search).has('error'))return;
        // A secondary dashboard request returning 401 must not create a loop.
        const key='dk.lastLoginReturn', now=Date.now();
        if(now-Number(sessionStorage.getItem(key))<30000)return;
        sessionStorage.setItem(key,String(now));
        window.location.replace('/dashboard');
      }catch{
        // Signed-out visitors and unavailable storage retain the normal form.
      }
    };
    check();
    return ()=>controller.abort();
  },[mode]);
}
