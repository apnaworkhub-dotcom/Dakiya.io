"""Generate a production release in a clean private export of the existing Next.js and API sources."""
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
pw = re.split(r'\n(?:export default |function (?!Password))',pw,1)[0]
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
assert 'id="mailboxes"' in home and 'syncProduct()' in home and 'href="/pricing"' in home
assert 'href="/mail/login"' in home and 'href="/dashboard"' in home and 'href="/login"' in home
assert '/billing/checkout' not in home
# Framework route handler returns a full document so the existing URLs and hash anchors stay valid.
(app/'page.js').rename(app/'_previous-home.jsx')
(app/'_homepage.json').write_text(json.dumps({'body':home},ensure_ascii=False))
(app/'route.js').write_text("""import doc from './_homepage.json';
export const dynamic='force-dynamic';
export function GET(){
 return new Response(doc.body,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-dakiya-ui':'international-v1'}});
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
dash=app/'dashboard/page.js'
s=dash.read_text()
assert '</PageHead>' in s
dash.write_text(s.replace('</PageHead>', '''</PageHead>
      <div className="dk-shortcuts" aria-label="Quick links">
        <a href="/mail">Open webmail ↗</a><a href="/dashboard/mailbox">Manage mailboxes</a>
        <a href="/dashboard/domains">Sending domains</a><a href="/dashboard/api-keys">API keys</a>
      </div>''',1))
mail=api/'src/routes/mail.js'
src=mail.read_text()
marker="webmail.get('/mail/messages',"
assert marker in src and 'const ownMessage' in src and 'const deskBad=' not in src
mail.write_text(src.replace(marker,(addon/'organizer.inc').read_text()+'\n'+marker,1))
# Leave the production configuration, auth middleware, payment providers, queue and worker untouched.
print('Preserved application pages',len(list(app.rglob('page.js'))),'plus the root HTML handler')
