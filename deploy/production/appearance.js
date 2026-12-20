// Runs before paint in both the public document and the Next.js root layout.
(function () {
  const root=document.documentElement, key='dakiya.theme';
  const pref=window.matchMedia('(prefers-color-scheme: dark)');
  const clean=v=>v==='light'||v==='dark'?v:'system';
  let mode='system';
  try {mode=clean(localStorage.getItem(key))} catch {}
  function sync(){
    root.dataset.mode=mode;
    root.dataset.theme=mode==='system'?(pref.matches?'dark':'light'):mode;
    document.querySelectorAll('select[data-appearance]').forEach(el=>{el.value=mode});
  }
  sync();
  if(pref.addEventListener)pref.addEventListener('change',sync);
  else pref.addListener(sync);
  window.addEventListener('pageshow',sync);
  document.addEventListener('DOMContentLoaded',sync);
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null){mode=clean(event.newValue);sync()}
  });
  document.addEventListener('change',event=>{
    if(!event.target.matches('select[data-appearance]'))return;
    mode=clean(event.target.value);
    try{if(mode==='system')localStorage.removeItem(key);else localStorage.setItem(key,mode)}catch{}
    sync();
  });
})();
