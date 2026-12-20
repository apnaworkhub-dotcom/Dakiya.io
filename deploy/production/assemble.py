"""Generate a production release in a clean private export of the existing Next.js and API sources."""
from mobile import enhance_home, apply
from automation import integrate
from mail_design import install as install_mail
from pricing import install as install_pricing
from pathlib import Path
import sys, json, re, shutil

addon = Path(__file__).resolve().parent
repo = addon.parents[1]
dest = Path(sys.argv[1]).resolve()
web, api = dest / "web", dest / "api"
app = web / "app"
if not (web / 'next.config.mjs').is_file() or not (api / 'src/routes/mail.js').is_file() or (dest/'.git').exists() or (dest/'.env').exists():
    raise SystemExit("Use a separate, clean source export for the release")
if (app/'route.js').exists():
    raise SystemExit('The release directory has already been prepared')
mobile = app/'mail/page.js'
old = mobile.read_text()
if 'function Password(' not in old or 'function Compose(' not in old:
    raise SystemExit('Mailbox version mismatch')
# Keep original password change and connected mail apps. Never export private server sources.
before = old.split('function Compose(')[0]
pw = old[old.index('function Password('):]
pw = re.split(r'\n(?:export default |function (?!Password))',pw,maxsplit=1)[0]
if not pw.rstrip().endswith('}'):
    raise SystemExit('Unexpected password component')
(app/'mail/ExistingPassword.jsx').write_text(before+pw+'\nexport default Password;\n')
shutil.copyfile(addon/'Inbox.jsx',mobile)
shutil.copyfile(addon/'maildesk.css',app/'mail/maildesk.css')
with (app/'globals.css').open('a') as f:
    f.write('\n'+(addon/'theme.css').read_text())
home = (repo/'index.html').read_text().replace('href="https://dakiya.io/','href="/')
home=home.replace("q('#action').href='https://dakiya.io/'+path","q('#action').href='/'+path")
home=home.replace('data-i="pricing" class="" href="#plans"','data-i="pricing" class="" href="/pricing"')
home=home.replace('data-i="see" class="button" href="#plans"', 'data-i="see" class="button" href="/pricing"')
home=home.replace('<section class="split" id="features">','<div id="mailboxes"></div><section class="split" id="features">')
home=home.replace('render();\nasync function refresh()',"""render();
function syncProduct(){
 if(location.hash==='#mailboxes'||location.hash==='#features'){
  const i=location.hash==='#mailboxes'?2:0;
  all('.tabs button')[i]?.click();
  q('#features').scrollIntoView();
 }
}
window.addEventListener('hashchange',syncProduct);
syncProduct();
async function refresh()""")
home=home.replace('</head>','<link rel="icon" href="/favicon.png"></head>')
home=re.sub(r'<form hidden class="buy".*?</form>','',home,flags=re.S)
# Use provider-neutral checkout descriptions for all languages on this installation.
start=home.index("const messages=")+len("const messages=")
stop=home.index(";\nconst {currencies,",start)
words=json.loads(home[start:stop])
for lang,line in words.items():
    line.pop('pay',None)
    line['estimate']=re.split(r'(?<=\.) |(?<=।) |(?<=。)',line['estimate'])[0]
    line['base']=re.split(r'(?<=\.) |(?<=।) |(?<=。)',line['base'])[0]
home=home[:start]+json.dumps(words,ensure_ascii=False)+home[stop:]
home=home.replace('Stripe confirms the final currency at checkout.','Checkout confirms the final currency.')
assert 'Stripe' not in home
assert 'id="mailboxes"' in home and 'syncProduct()' in home and 'href="/pricing"' in home
assert 'href="/mail/login"' in home and 'href="/dashboard"' in home and 'href="/login"' in home
assert '/billing/checkout' not in home
home=enhance_home(home)
# Framework route handler returns a full document so the existing URLs and hash anchors stay valid.
(app/'page.js').rename(app/'_previous-home.jsx')
(app/'_homepage.json').write_text(json.dumps({'body':home},ensure_ascii=False))
(app/'route.js').write_text("""import doc from './_homepage.json';
export const dynamic='force-dynamic';
export function GET(){
 return new Response(doc.body,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-dakiya-ui':'mobile-v3.1'}});
}
""")
rates=app/'local-prices.json'
rates.mkdir(exist_ok=True)
shutil.copyfile(repo/'localize.mjs',rates/'rates.mjs')
(rates/'route.js').write_text("""import {getRates} from './rates.mjs';
export const dynamic='force-dynamic';
export async function GET(){
 const data=await getRates();
 return Response.json(data||{},{status:data?200:503,headers:{'cache-control':data?'public,max-age=3600':'no-store'}});
}
""")
def patch(src,marker,replacement):
    if src.count(marker)!=1:
        raise SystemExit('Unexpected source for '+marker[:90])
    return src.replace(marker,replacement,1)

# Reuse the application's original forms, login handlers, session handling and page addresses.
components=web/'components'
for source,target in [('AuthShell.jsx','AuthShell.js'),('Brand.jsx','Logo.js')]:
    assert (components/target).is_file()
    shutil.copyfile(addon/source,components/target)
illustration=re.search(r'<svg viewBox="0 0 540 500".*?</svg>',home,re.S)[0]
assert '<script' not in illustration and 'href=' not in illustration
(components/'_illustration.json').write_text(json.dumps({'svg':illustration}))

# Retain original quota and setup sections below the new report.
dash=app/'dashboard/page.js'
s=dash.read_text()
s=patch(s,"import Link from 'next/link';","import Link from 'next/link';\nimport Activity from './Activity';")
s=patch(s,'title="Overview" desc="How your sending looked over the last 30 days."',
        'title="Email overview" desc="Track delivery and engagement across your workspace."')
s=patch(s,'</PageHead>', '''</PageHead>
      <div className="dk-links" aria-label="Quick links">
        <a href="/mail">Open webmail ↗</a><a href="/dashboard/emails">Email logs</a>
        <a href="/dashboard/mailbox">Mailboxes</a><a href="/dashboard/domains">Domains</a>
        <a href="/dashboard/api-keys">API keys</a>
      </div>
      <Activity />''')
stats=s.index('<div className="stats">')
start=s.rindex('<section',0,stats)
end=s.index('</section>',s.index('<div className="bars"',stats))+len('</section>')
assert '<Meter ' in s[:start] and s[start:end].count('<section')==2
dash.write_text((s[:start].rstrip()+s[end:]).replace('const max = Math.max(1, ...s.days.map((d) => d.total));','').replace('num, pct, useApi','num, useApi'))
layout=app/'dashboard/layout.js'
s=layout.read_text()
pos=s.index('import ')
s=s[:pos]+"import WorkspaceTools from './WorkspaceTools';\n"+s[pos:]
layout.write_text(patch(s,'<div className="inner">','<div className="inner"><WorkspaceTools />'))
for module in ['WorkspaceTools.jsx','Activity.jsx']:
    shutil.copyfile(addon/module,app/'dashboard'/module)

# Use only existing role-filtered navigation and the same snapshot as the control panel.
admin=components/'admin'
shutil.copyfile(addon/'QueueSummary.jsx',admin/'QueueSummary.jsx')
shell=admin/'Shell.js'
s=shell.read_text()
pos=s.index('import ')
s=s[:pos]+"import WorkspaceTools from '@/app/dashboard/WorkspaceTools';\n"+s[pos:]
shell.write_text(patch(s,'<header className="admin-head">','<WorkspaceTools label="Control panel" /><header className="admin-head">'))
panels=admin/'Panels.js'
s=panels.read_text()
pos=s.index('import ')
s=s[:pos]+"import QueueSummary from './QueueSummary';\n"+s[pos:]
pos=s.index('</section>',s.index('num(o.payments_to_review)'))+len('</section>')
panels.write_text(s[:pos]+'\n      {user.role==="admin"?<QueueSummary queue={o.queue}/>:null}'+s[pos:])


# Price conversions are informational. Checkout still uses server-side plan and coupon validation.
pricing=app/'pricing/page.js'
data=json.loads(re.search(r'const \{currencies,zones,snapshot\}=(.*?);\n',home)[1])
(pricing.parent/'_countries.json').write_text(json.dumps(data))
shutil.copyfile(addon/'Region.jsx',pricing.parent/'Region.jsx')
s=pricing.read_text()
s=patch(s,'export default function Pricing() {',"""import {useRegion} from './Region';
export default function Pricing() {
  const regional=useRegion();""")
s=patch(s,'<form className="promo"', '{regional.picker}\n        <form className="promo"')
s=patch(s,'<b>{list ? `$${Number.isInteger(shown) ? shown : shown.toFixed(2)}` : \'$0\'}</b>',
    '<b>{regional.format(shown)}</b>')
s=patch(s,'<div className="amount">','''{regional.converted&&list>0?<div className="muted small">US${Number(shown.toFixed(2))} per month</div>:null}
              <div className="amount">''')
s=s.replace('Plans for every budget','Find your email plan').replace('Start free. Starter is $5 a month. Pro and Scale come in several sizes, so you pay for the volume you send. Every plan includes the API, campaigns, tracking, webhooks and a mailbox for your brand.', 'Choose your sending volume. Every plan includes the email API, campaigns, tracking, webhooks and a mailbox on your domain.')
s=s.replace('<s>${yearly ?', '<s>US${yearly ?')
pricing.write_text(s)

report=api/'src/routes/webhooks.js'
s=report.read_text()
assert 'req.user.id' in s and "r.get('/stats'" in s and "from '../db.js'" in s
report.write_text(patch(s,"r.get('/stats',",(addon/'activity.inc').read_text()+"\nr.get('/stats',"))
server=api/'src/server.js'
s=server.read_text()
assert "app.use('/api', requireUser, requireVerified, ...resources, webhooks," in s
server.write_text(patch(s,"app.get('/health', (req, res) => res.json({ ok: true }));",
    "app.get('/health', (req, res) => res.set('X-Dakiya-API','mobile-v3').json({ ok: true }));"))

mail=api/'src/routes/mail.js'
src=mail.read_text()
marker="webmail.get('/mail/messages',"
assert marker in src and 'const ownMessage' in src and 'const deskBad=' not in src
mail.write_text(src.replace(marker,(addon/'organizer.inc').read_text()+'\n'+marker,1))
apply(web,api)
integrate(web,api)
install_mail(dest)
install_pricing(dest)
# Leave the production configuration, auth middleware, payment providers, queue and worker untouched.
print('Preserved application pages',len(list(app.rglob('page.js'))),'plus the root HTML handler')
