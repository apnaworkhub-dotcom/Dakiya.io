"""Upgrade a copy of the security release. Run the tests before switching."""
import json,sys
from pathlib import Path
from mobile import change
here=Path(__file__).resolve().parent

def install(dest):
    api=dest/'api'
    web=dest/'web'
    lib=api/'src/lib'
    out={lib/'password-policy.mjs':(here/'password-policy.mjs').read_text(),
         web/'app/not-found.js':(here/'NotFound.jsx').read_text()}
    pkg=api/'package.json'
    data=json.loads(pkg.read_text())
    data['dependencies']['zxcvbn']='4.4.2'
    out[pkg]=json.dumps(data,indent=2)+'\n'
    p=lib/'limits.js'
    out[p]=change(p.read_text(),"if (p.length < 8) miss.push('8 characters or more');","if ([...p].length < 12) miss.push('12 characters or more');")
    out[lib/'choose-password.js']="""import zxcvbn from 'zxcvbn';
import {HttpError} from './util.js';
import {screen} from './password-policy.mjs';

export async function checkChoice(password){
  const error=await screen(password,zxcvbn);
  if(error)throw new HttpError(...error);
}
"""
    for name,count in [('auth',3),('mail',4),('staff',2)]:
        p=api/'src/routes'/(name+'.js')
        s=p.read_text()
        if name!='auth':
            anchor='await run(`UPDATE users SET name = COALESCE'
            if name=='mail':
                i=s.index('await run(',s.index("adminMail.patch('/admin/mailboxes/:id'"))
            else:i=s.index(anchor)
            s=s[:i]+"if(d.password)await checkChoice(d.password);\n  "+s[i:]
        if name=='auth':
            # Check the grant before expensive work, and before claiming it.
            s=change(s,'const ok=await one(`WITH used AS','await checkChoice(d.password);\n  const ok=await one(`WITH used AS')
            s=change(s,"await run('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.id,","await checkChoice(d.next);\n  await run('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.id,")
            i=s.index('const d =',s.index("r.post('/auth/signup'"))
            i=s.index(';',i)+1
            s=s[:i]+'\n  await checkChoice(d.password);'+s[i:]
        else:
            pos=s.index("adminMail.patch('/admin/mailboxes/:id'") if name=='mail' else s.index("r.patch('/admin/staff/:id'")
            for field in ('d.password','d.next'):
                target='await hashPassword('+field+')'
                while target in s[:pos]:
                    # Evaluate before hashing. The remaining optional edit has a pre-write check above.
                    i=s.index(target)
                    new='await hashChoice('+field+')'
                    s=s[:i]+new+s[i+len(target):]
                    pos+=len(new)-len(target)
        if s.count('await checkChoice(')+s.count('await hashChoice(')!=count:raise ValueError('Unexpected password paths in '+name)
        pre="import {checkChoice} from '../lib/choose-password.js';\n"
        if name!='auth':pre+="async function hashChoice(value){await checkChoice(value);return hashPassword(value)}\n"
        out[p]=pre+s
    p=api/'src/routes/admin.js'
    out[p]=change(p.read_text(),'const password = randomToken(9);',"const password = randomToken(20)+'aA7!';\n  await checkChoice(password);")
    out[p]="import {checkChoice} from '../lib/choose-password.js';\n"+out[p]
    p=web/'lib/password.js'
    out[p]=p.read_text().replace('8 characters or more','12 characters or more').replace('p.length >= 8','[...p].length >= 12')
    for name in ['app/forgot/page.js','app/dashboard/mailbox/page.js','app/dashboard/settings/page.js','components/admin/Panels.js','components/admin/More.js','components/AuthPanel.js']:
        p=web/name
        out[p]=p.read_text().replace('minLength={8}','minLength={12}').replace('signup ? 8 : 1','signup ? 12 : 1').replace('8 or more characters','12 or more characters')
    p=web/'components/PasswordInput.js'
    s=change(p.read_text(),"'Almost there', 'Strong'","'Almost there', 'Format complete. We’ll check for common and leaked passwords when you save.'")
    out[p]=s.replace('Your password needs all five:', 'Use a unique password that meets all five rules.')
    p=web/'app/globals.css'
    out[p]=p.read_text()+'\n'+(here/'lost.css').read_text()
    for p,s in out.items():p.write_text(s)
    print('Password and 404 upgrade ready')
if __name__=='__main__':install(Path(sys.argv[1]).resolve())
