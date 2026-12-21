"""Install on a clean release copy after protect.py."""
from pathlib import Path
import re,sys
from mobile import add_import

def install(dest):
    web=dest/'web'
    panel=web/'components/AuthPanel.js'
    source=panel.read_text()
    if 'useLoginReturn(' in source:raise ValueError('Already installed')
    # Keep initial callback errors visible even when AuthPanel resets its mode.
    effect=r"(useEffect\(\(\)\s*=>\s*\{\s*setStep\('form'\);\s*setError\(''\);\s*setNote\(''\);\s*\},\s*\[mode\]\);)"
    match=re.search(effect,source)
    if not match:raise ValueError('Review mode effect before applying')
    s=source[:match.start()]+source[match.end():]
    i=s.rindex('useEffect(',0,s.index("api('/auth/options')"))
    s=s[:i]+match[0]+"\n  useLoginReturn(mode);\n  "+s[i:]
    s=add_import(s,"import {useLoginReturn} from '@/components/useLoginReturn';")
    auth=dest/'api/src/routes/auth.js'
    backend=auth.read_text()
    callback=backend.index("r.get('/auth/google/callback'")
    ok=backend.index("await securityMail(req,u.id,'google');",callback)
    end=backend.index('} catch',ok) if '} catch' in backend[ok:] else backend.index('}catch',ok)
    block=backend[ok:end]
    redirect=r"res\.redirect\([^;]+\);"
    if len(re.findall(redirect,block))!=1:raise ValueError('Review callback redirect')
    # Never switch hosts between issuing a session and opening the workspace.
    backend=backend[:ok]+re.sub(redirect,"res.redirect(303, '/dashboard?signin=google');",block)+backend[end:]
    client=web/'lib/api.js'
    helper=client.read_text()
    assignment=r"""window\.location\.href\s*=\s*['"]/login['"]"""
    if len(re.findall(assignment,helper))!=1:raise ValueError('Review dashboard expiry redirect')
    # An unrelated widget may return 401. Confirm session expiry with the
    # authoritative endpoint instead of discarding a valid workspace.
    redirect_check="""void confirmDashboardExpiry()"""
    helper=re.sub(assignment,redirect_check,helper)
    helper+="""
let pendingExpiry;
function confirmDashboardExpiry(){
  if(pendingExpiry)return pendingExpiry;
  const start=window.location.href;
  pendingExpiry=fetch('/api/me',{cache:'no-store',credentials:'same-origin',redirect:'error'})
    .then(r=>{
      if(r.status!==401||window.location.href!==start)return;
      const google=new URLSearchParams(window.location.search).get('signin')==='google';
      window.location.replace(google?'/login?error=google_session':'/login');
    }).catch(()=>{}).finally(()=>{pendingExpiry=null});
  return pendingExpiry;
}
"""
    s=s.replace("google_failed:", "google_session: 'Google sign-in finished, but the dashboard could not confirm your session. Allow cookies for this site or sign in with your password.',\n  google_failed:",1)
    if 'google_session:' not in s:raise ValueError('Review callback error map')
    auth.write_text(backend)
    client.write_text(helper)
    (web/'components/useLoginReturn.js').write_text(Path(__file__).with_name('useLoginReturn.js').read_text())
    panel.write_text(s)
    print('Login return UI installed')
if __name__=='__main__':install(Path(sys.argv[1]).resolve())
