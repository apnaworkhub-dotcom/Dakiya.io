from pathlib import Path
import sys,json
base=Path(__file__).resolve().parent
dest=Path(sys.argv[1])
def sub(s,a,b):
    if s.count(a)!=1:raise ValueError('Review '+a)
    return s.replace(a,b)
lib=dest/'api/src/lib'
p=lib/'auth.js'
s=p.read_text()
assert 'const SESSION_DAYS = 3;' in s and 'checkSession(' not in s
i=s.index('// A session lasts')
j=s.index('export const clearSession',i)
s=s[:i]+(base/'sessions.inc').read_text()+s[j:]
i=s.index('if (config.ipLock && payload.net')
s=s[:i]+s[s.index('const user = await loadUser(payload.uid);',i):]
p.write_text(sub(s,'const user = await loadUser(payload.uid);','const user = await loadUser(payload.uid); if(user)await checkSession(req,user,payload,token);'))
p=lib.parent/'routes/auth.js'
s=sub(p.read_text(),'checkPassword, clearSession,','checkPassword, endSession,')
s=sub(s,"r.post('/auth/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });","""r.post('/auth/logout', wrap(async (req,res)=>{
  await endSession(req,res);
  await forgetThisDevice(req,res);
  res.set('Cache-Control','no-store').json({ok:true});
}));""")
p.write_text(s)
p=lib/'security.js'
s=sub(p.read_text(),"from 'geoip-country'","from 'geoip-lite'")
s=sub(s,"const country=geo.lookup(ip)?.country;","const {city,country}=geo.lookup(ip)||{};")
s=sub(s,"if(country)place=new Intl.DisplayNames(['en'],{type:'region'}).of(country);","""const name=country?new Intl.DisplayNames(['en'],{type:'region'}).of(country):'';
      place=[city?.trim(),name].filter(Boolean).join(', ')||'Unavailable';""")
p.write_text(sub(s,",'IP address · '+(ip||'Unavailable')",""))
p=dest/'api/package.json'
pkg=json.loads(p.read_text())
pkg['dependencies'].pop('geoip-country',None)
pkg['dependencies']['geoip-lite']='2.0.1'
p.write_text(json.dumps(pkg,indent=2)+'\n')
p=dest/'web/components/AuthPanel.js'
s=sub(p.read_text(),'We ask for a code on a new browser, when your network changes, and every {days} days.', 'After you sign out, you’ll need to verify this browser again.')
s=sub(s,'With "Remember me" on, this browser stays signed in for {days} days. With it off, you are signed out when you close the browser.', 'Google sign-in and “Remember me” keep you signed in for up to 3 days, even when you switch networks. Sign out on shared devices.')
p.write_text(s)
