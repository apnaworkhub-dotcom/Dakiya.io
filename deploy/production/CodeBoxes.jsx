'use client';
import {useRef,useState} from 'react';

// A single native input preserves SMS/email autofill, selection and screen-reader navigation.
export default function CodeBoxes({value='',onChange,autoFocus,required,disabled}){
  const ref=useRef(null);
  const [range,select]=useState(null);
  const sync=e=>select([e.target.selectionStart,e.target.selectionEnd]);
  function update(raw,pos){
    const digits=raw.replace(/[^0-9]/g,'').slice(0,6);
    const next=Math.min(digits.length,raw.slice(0,pos).replace(/[^0-9]/g,'').length);
    onChange({target:{value:digits}});
    select([next,next]);
    requestAnimationFrame(()=>ref.current?.setSelectionRange(next,next));
  }
  return <span className="dk-otp" dir="ltr">
    <input ref={ref} aria-label="Six-digit verification code" type="text" inputMode="numeric"
      autoComplete="one-time-code" pattern="[0-9]{6}" autoFocus={autoFocus} required={required}
      disabled={disabled} value={value} onFocus={sync} onBlur={()=>select(null)} onSelect={sync}
      onClick={e=>{
        const box=e.currentTarget.getBoundingClientRect();
        const i=Math.min(value.length,Math.max(0,Math.floor(6*(e.clientX-box.left)/box.width)));
        e.currentTarget.setSelectionRange(i,Math.min(i+1,value.length));sync(e);
      }}
      onPaste={e=>{
        e.preventDefault();
        const digits=e.clipboardData.getData('text').replace(/\D/g,'');
        if(!digits||digits.length>6)return;
        const {selectionStart:a,selectionEnd:b}=e.currentTarget;
        if(digits.length===6)update(digits,6);
        else update(value.slice(0,a)+digits+value.slice(b),a+digits.length);
      }}
      onChange={e=>update(e.target.value,e.target.selectionStart)}/>
    {Array.from({length:6},(_,i)=><span key={i} aria-hidden="true"
      className={range&&i>=Math.min(5,range[0])&&i<=Math.max(range[0],range[1]-1)?'active':''}>{value[i]||''}</span>)}
  </span>;
}
