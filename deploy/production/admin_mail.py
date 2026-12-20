"""Restrict hosted mail to active, verified platform admins. No data migration."""
from pathlib import Path
import json,re,sys
from pricing import once
from public_home import build
from mobile import add_import

here=Path(__file__).resolve().parent
owner="u.role = 'admin' AND u.status = 'active' AND u.email_verified IS TRUE"
lookup='SELECT m.id, m.password_hash, m.status FROM mailboxes m JOIN users u ON u.id=m.user_id WHERE m.address = $1 AND '+owner

def restrict(routes,lib,submission):
    routes="import {requireUser as requireAdminSession} from '../lib/auth.js';\n"+routes
    for name,path in [('webmail','/mail'),('account','/mailboxes'),('adminMail','/admin/mailboxes')]:
        marker='export const '+name+' = Router();'
        gate=(here/'mail_admin.inc').read_text() if name=='webmail' else ''
        login='requireAdminSession, ' if name=='webmail' else ''
        routes=once(routes,marker,gate+marker+f"\n{name}.use('{path}', {login}mailboxAdmin);")
    key="'SELECT id, password_hash, status FROM mailboxes WHERE address = $1'"
    routes=once(routes,key+', [d.address]', '`'+lookup+' AND m.user_id = $2`, [d.address, req.user.id]')
    submission=once(submission,key,'`'+lookup+'`')
    key='WHERE m.id = $1`'
    lib=once(lib,key+', [mid]', 'WHERE m.id = $1 AND m.user_id = $2 AND '+owner+'`, [mid, req.user.id]')
    submission=once(submission,key,'WHERE m.id = $1 AND '+owner+'`')
    lib=once(lib,'`SELECT * FROM mailboxes WHERE address = $1`',
             '`SELECT m.* FROM mailboxes m JOIN users u ON m.user_id=u.id WHERE m.address = $1 AND '+owner+'`')
    return routes,lib,submission

def install(dest):
    app=dest/'web/app'
    parts=dest/'web/components'
    api=dest/'api/src'
    updates={}
    paths=[api/'routes/mail.js',api/'lib/mailbox.js',api/'lib/submission.js']
    if 'function mailboxAdmin(' not in paths[0].read_text():
        updates.update(zip(paths,restrict(*(p.read_text() for p in paths))))
    home=app/'_homepage.json'
    doc=json.loads(home.read_text())
    doc['body']=build()
    updates[home]=json.dumps(doc,ensure_ascii=False)
    gate=(here/'MailGate.jsx').read_text()
    target=app/'mail/layout.js'
    if target.exists() and target.read_text()!=gate:raise ValueError('Mailbox layout already exists')
    updates[target]=gate
    dashboard=app/'dashboard'
    layout=dashboard/'layout.js'
    s=layout.read_text()
    if 'const dkAdmin=' not in s:
        s=once(s,'const logout = async','const dkAdmin=user.role==="admin" && user.status==="active";\n  const logout = async')
        s=once(s,'NAV.map((item, i)',"NAV.filter(item=>dkAdmin||item?.[0]!=='/dashboard/mailbox').map((item, i)")
        updates[layout]=s
        page=dashboard/'mailbox/page.js'
        original=page.read_text()
        updates[page]=once(add_import(original,"import {useUser} from '@/components/user';"),
            'export default function Mailboxes() {',"""export default function Mailboxes(){
  const {user}=useUser();
  if(user.role!=='admin'||user.status!=='active')return <p><a href="/dashboard">Back to dashboard</a></p>;
  return <OwnedMailboxes/>;
}
function OwnedMailboxes() {""")
        page=dashboard/'page.js'
        s=add_import(page.read_text(),"import {useUser} from '@/components/user';")
        s=once(s,'export default function Overview() {',"""export default function Overview() {
  const {user}=useUser(),dkAdmin=user.role==='admin'&&user.status==='active';""")
        for route in ['/mail','/dashboard/mailbox']:
            link=re.search(r'<a href="'+route+'">[^<]*</a>',s)[0]
            s=once(s,link,'{dkAdmin?'+link+':null}')
        updates[page]=s
    def change(path,items):
        s=path.read_text()
        for old,new in items:s=s.replace(old,new)
        updates[path]=s
    def strip(path,pattern):
        s=updates.get(path,path.read_text())
        updates[path]=re.sub(pattern,'',s,flags=re.M)
    change(dashboard/'settings/page.js', [(', including your mailbox,', '')])
    change(app/'pricing/page.js',[('tracking, webhooks and a mailbox on your domain.','tracking and webhooks.')])
    strip(app/'pricing/page.js',r'^.*(?:What is the brand mailbox\?|1 brand mailbox, free for a year).*$')
    strip(app/'about/page.js',r'^.*Mailboxes for your brand.*$')
    change(parts/'Site.js',[('<Link href="/#mailboxes" className="hide-s">Mailboxes</Link>','<Link href="/#plan-finder" className="hide-s">Plan finder</Link>'),
      ('<Link href="/mail/login">Web inbox</Link>','<Link href="/#plan-finder">Plan finder</Link>')])
    change(parts/'AuthPanel.js',[('1,000 emails a month and a mailbox for your brand.', '1,000 emails a month, with delivery tracking.')])
    change(parts/'AuthShell.js',[('Connect your domain, send a campaign or set up your first team mailbox.', 'Connect your domain, send a campaign and track delivery.'),
      ("{mode==='mail'?'/login':'/mail/login'}","{mode==='mail'?'/dashboard':'/docs'}"),
      ("{mode==='mail'?'Dashboard sign in':'Open webmail'}","{mode==='mail'?'Dashboard':'API docs'}")])
    change(parts/'partner/Pages.js',[('order updates, campaigns and a mailbox on my own domain','order updates and campaigns on my own domain')])
    strip(parts/'Lost.js',r"^.*\['/mail/login'.*$")
    strip(parts/'MailLogin.js',r'<div className="join">\s*<div><b>No mailbox yet\?</b>.*?</div>\s*<Link [^\n]+</Link>\s*</div>')
    change(parts/'admin/Shell.js',[("user.role === 'admin' || slug === '' || (user.staff_permissions || []).includes(slug)",
        "slug==='mailboxes' ? user.role==='admin' && user.status==='active' : user.role === 'admin' || slug === '' || (user.staff_permissions || []).includes(slug)")])
    strip(parts/'admin/Panels.js',r'^\s*<Field label="Mailboxes"><input [^\n]+</Field>')
    panel=parts/'admin/Panels.js'
    updates[panel]=re.sub(r'Every mailbox on the platform\.[^<]*','Hosted mailboxes are reserved for active, verified administrators.',updates[panel])
    for p in [parts/'Site.js',parts/'AuthPanel.js',parts/'AuthShell.js',app/'pricing/page.js',app/'about/page.js']:
        if re.search('mailbox|/mail/login|open webmail',updates[p],re.I):
            raise ValueError('Review remaining reference in '+p.name+' '+p.parent.name)
    if "slug==='mailboxes'" not in updates[parts/'admin/Shell.js']:raise ValueError('Staff permissions changed')
    for p,s in updates.items():p.write_text(s)
    print('Admin mailbox access only. Public pages and plan finder ready.')

if __name__=='__main__':install(Path(sys.argv[1]).resolve())
