'use client';
import {useEffect,useRef,useState} from 'react';
export default function WorkspaceTools({label="Workspace"}){
  const box=useRef(null),field=useRef(null);
  const [items,setItems]=useState([]),[search,filter]=useState('');
  function open(){
    const links=[...document.querySelectorAll('.shell .side nav a[href]')]
      .filter(a=>a.origin===location.origin&&a.textContent.trim().length)
      .map(a=>({url:a.pathname+a.search+a.hash,name:a.textContent.trim()}));
    setItems(links);filter('');
    box.current.showModal();field.current.focus();
  }
  useEffect(()=>{
    const shortcut=e=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!e.shiftKey&&!e.altKey&&
         !e.target.closest('input,textarea,select,[contenteditable],dialog')&&!document.querySelector('.modal,[aria-modal=true]')){
        e.preventDefault();open();
      }
    };
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[]);
  const found=items.filter(row=>row.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="dk-toolrow">
    <span className="dk-overline">{label}</span>
    <button type="button" onClick={open}>Find a page <kbd>Ctrl K</kbd></button>
    <dialog ref={box} aria-label="Find a page" onClick={e=>{if(e.target===box.current)box.current.close()}}>
      <div><div className="dk-searchtop"><input ref={field} className="input" type="search" placeholder="Find a page" aria-label="Find a page" value={search} onChange={e=>filter(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&found.length&&!e.nativeEvent.isComposing)location.assign(found[0].url)}}/>
      <button type="button" onClick={()=>box.current.close()}>Close</button></div>
      <div className="dk-results">{found.map((item,i)=><a key={i} href={item.url}>{item.name}<span aria-hidden="true">↗</span></a>)}
        {!found.length?<p>No matching pages</p>:null}</div></div>
    </dialog>
  </div>;
}
