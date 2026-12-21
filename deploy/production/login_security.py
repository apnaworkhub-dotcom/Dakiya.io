"""Apply to a copy of the story release, before building web, API and worker."""
from pathlib import Path
import json,sys
from mobile import change
here=Path(__file__).resolve().parent
def read(name):return (here/name).read_text()

def install(dest):
    web=dest/'web'
    api=dest/'api'
    lib=api/'src/lib'
    routes=api/'src/routes'
    out={web/'app/forgot/page.js':read('Recovery.jsx')}
    pkg=api/'package.json'
    data=json.loads(pkg.read_text())
    data['dependencies'].update({'google-auth-library':'11.4.1','geoip-country':'5.0.202612190236'})
    out[pkg]=json.dumps(data,indent=2)+'\n'
    out[lib/'security.js']="""import geo from 'geoip-country';
import {one} from '../db.js';
import {device,clientIp} from './ips.js';
"""+read('security.inc').replace("async function securityMail","export async function securityMail")
    imp="import {securityMail} from '../lib/security.js';\n"
    p=routes/'auth.js'
    s=p.read_text()
    if 'reset/verify' in s:raise ValueError('Use the previous release as input')
    s=imp+"import {OAuth2Client} from 'google-auth-library';\n"+s
    i=s.index("r.post('/auth/reset',")
    j=s.index('}));',s.index("res.json({ ok: true });",i))+4
    s=s[:i]+read('reset.inc')+s[j:]
    s=change(s,"await sendResetCode(u.email, await issueCode(u.id, 'reset')).catch(() => {});","{ await run('DELETE FROM dk_reset_passes WHERE user_id=$1',[u.id]); await sendResetCode(u.email, await issueCode(u.id, 'reset')).catch(() => {}); }")
    i=s.index('// The token came straight')
    j=s.index('const email = String(info.email',i)
    s=s[:i]+"""const ticket=await new OAuth2Client().verifyIdToken({idToken:tok.id_token,audience:config.googleId});
    const info=ticket.getPayload();
    if(!info?.sub)return backToLogin(res,'google_failed');
    """+s[j:]
    s=change(s,"let u = await one('SELECT id, role FROM users WHERE email = $1', [email]);","""let u = await one('SELECT id,role,email_verified,status,google_sub FROM users WHERE email = $1',[email]);
    if(u && (!u.email_verified || u.status!=='active' || (u.google_sub && u.google_sub!==info.sub)))return backToLogin(res,'google_failed');
    if(!u?.google_sub && !email.endsWith('@gmail.com') && !info.hd)return backToLogin(res,'google_email');""")
    i=s.index("await run('UPDATE users SET email_verified = true, google_sub")
    s=s[:i]+"""if(!await one("UPDATE users SET google_sub=$2 WHERE id=$1 AND email=$3 AND role='user' AND status='active' AND email_verified AND (google_sub IS NULL OR google_sub='' OR google_sub=$2) RETURNING id",[u.id,info.sub,email]))return backToLogin(res,'google_failed');"""+s[s.index(';',i)+1:]
    for marker,event in [("await recordLogin(req, u.id, kind);","google"),("await recordLogin(req, u.id, 'login');","login"),("await recordLogin(req, u.id, 'admin_login');","admin"),("r.post('/me/password'","change")]:
        i=s.index(';',s.index('await setSession(',s.index(marker)))+1
        uid='req.user.id' if event=='change' else 'u.id'
        s=s[:i]+f"\n  await securityMail(req,{uid},'{event}');"+s[i:]
    out[p]=s
    p=routes/'admin.js'
    out[p]=imp+change(p.read_text(),'res.json({ password });',"await securityMail(req,req.params.id,'admin_reset');\n  res.json({ password });")
    p=lib/'sysmail.js'
    out[p]=change(p.read_text(),"await run('UPDATE auth_codes SET used_at = now() WHERE id = $1', [row.id]);","if(!await one('UPDATE auth_codes SET used_at=now() WHERE id=$1 AND used_at IS NULL AND expires_at>now() AND attempts<5 RETURNING id',[row.id]))throw new HttpError(422,'Request a new code.','code_wrong');")
    p=lib/'lifecycle.js'
    s=change(p.read_text(),"kind==='welcome'?'/dashboard'","(kind==='welcome'||kind==='story')?'/dashboard'")
    out[p]=change(s,"if(cfg.offer)await runOffers(cfg)","if(cfg.offer)await sendStoryOffers().catch(()=>console.error('Story queue error'));\n  if(cfg.offer)await runOffers(cfg)")+read('story_notice.inc')
    p=lib/'emailtpl.js'
    out[p]=change(change(p.read_text(),"mode==='welcome'?'/dashboard'","(mode==='welcome'||mode==='story')?'/dashboard'"),"welcome:'Getting started'","story:'Developer reward',welcome:'Getting started'")
    p=web/'components/AuthPanel.js'
    s=change(p.read_text(),'<span className="g" aria-hidden="true">G</span>','''<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.99.66-2.25 1.05-3.71 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.1a6.61 6.61 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88Z"/><path fill="#EA4335" d="M12 5.37c1.62 0 3.07.56 4.21 1.65l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.84 9.9A6.5 6.5 0 0 1 12 5.37Z"/></svg>''')
    s=s.replace("Enter your email and password to open your dashboard.","Manage your domains, API keys and deliveries.").replace("It takes less than a minute. We send a 6-digit code to confirm your email.","Start with 1,000 emails each month. No card required.")
    s=s.replace('Free plan, no end date','Email API').replace('No card needed','Campaigns').replace('1,000 emails a month','Delivery logs')
    out[p]=change(s,"<h1>{signup ?",'<div className="dk-eyebrow">Developer workspace</div><h1>{signup ?')
    p=web/'app/globals.css'
    out[p]=p.read_text()+'\n'+read('access.css')
    for p,s in out.items():p.write_text(s)
    print('Security integration ready')
if __name__=='__main__':install(Path(sys.argv[1]).resolve())
