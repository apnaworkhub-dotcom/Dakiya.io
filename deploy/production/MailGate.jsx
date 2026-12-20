'use client';
import {useApi} from '@/lib/api';
import {useEffect} from 'react';

export default function MailGate({children}){
  const {data:user,error}=useApi('/me');
  const allowed=user?.role==='admin'&&user.status==='active'&&user.email_verified===true;
  useEffect(()=>{
    if(error)window.location.replace('/login');
    else if(user&&!allowed)window.location.replace('/dashboard');
  },[user,error,allowed]);
  return allowed?children:<main role="status" style={{padding:24}}>Checking account access…</main>;
}
