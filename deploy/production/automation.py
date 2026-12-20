"""Attach account automation to the existing protected routes, admin controls and scheduled worker."""
from mobile import change, text, add_import, source
import shutil
import re

def integrate(web,api):
    lib=api/'src/lib'
    routes=api/'src/routes'
    life=lib/'lifecycle.js'
    s=life.read_text()
    s=change(s,'LIFECYCLE_DEFAULTS = { welcome:','LIFECYCLE_DEFAULTS = { checkout_recovery: true, welcome:')
    for name in ['sendWelcome','sendOffer']:
        pattern=r'(?m)^(?:export )?async function '+name+r'\(.*?^\}'
        s,n=re.subn(pattern,'',s,flags=re.S)
        if n!=1:raise ValueError('Review '+name+' integration')
    start=s.index('export async function runLifecycle()')
    a=s.index('const cfg = await lifecycleSettings();',start)+len('const cfg = await lifecycleSettings();')
    b=s.index('// The CEO',a)
    s=s[:a]+"\n  await runAccountMessages(cfg);\n  "+s[b:]
    life.write_text(s+'\n'+text('lifecycle.inc'))
    admin=routes/'admin.js'
    admin.write_text(change(admin.read_text(),'lifecycle: z.object({ welcome:', 'lifecycle: z.object({ checkout_recovery: z.boolean().default(true), welcome:'))
    report=routes/'webhooks.js'
    report.write_text(change(report.read_text(),"r.get('/workspace/activity',",text('preferences.inc')+"\nr.get('/workspace/activity',"))
    panels=web/'components/admin/Panels.js'
    s=panels.read_text()
    s=change(s,'Emails that send themselves','Automated emails')
    s=change(s,"These go out without you doing anything. The welcome email and the CEO's letter also go, once, to accounts that already exist.",
             'Welcome new accounts and follow up with free customers who choose to receive reminders or offers in Plan and billing.')
    s=change(s,'<label className="check"><input type="checkbox" checked={v.offer}', '''<label className="check"><input type="checkbox" checked={v.checkout_recovery!==false} onChange={(e)=>set('checkout_recovery',e.target.checked)} /><span><b>Checkout reminder</b> after 2 hours, at most once per week. Paid, under-review and unsubscribed accounts are excluded.</span></label>
      <label className="check"><input type="checkbox" checked={v.offer}''')
    s=s.replace("0 sends it within minutes of joining.","After the welcome email, allow at least 24 hours.").replace("Created for you under Promo codes when the first offer goes out.","Use a new code or a matching active discount. Disabled codes stay disabled.")
    panels.write_text(s)
    folder=web/'app/dashboard/billing'
    shutil.copyfile(source/'EmailPreferences.jsx',folder/'EmailPreferences.jsx')
    page=folder/'page.js'
    s=add_import(page.read_text(),"import EmailPreferences, {ResumePlan} from './EmailPreferences';")
    s=change(s,'<div className="dk-section">','<ResumePlan payments={b.payments} plans={plans.data} onReview={setBuy}/>\n        <div className="dk-section">')
    marker=s.index('<section className="panel dk-history">')
    pos=s.index('</section>',marker)+len('</section>')
    page.write_text(s[:pos]+'\n        <EmailPreferences/>'+s[pos:])
    with (web/'app/globals.css').open('a') as css:
        css.write("""\n.shell .dk-consent{padding:20px;gap:14px}
.shell .dk-consent label{align-items:flex-start;line-height:1.45;cursor:pointer}
.shell .dk-consent input{margin-top:3px}
.shell .dk-consent small{font-size:14px;display:block;color:var(--ink-2);margin-top:3px}
.shell .dk-consent b{color:var(--ink)}
.shell .dk-consent .btn{min-height:44px}
""")
    server=api/'src/server.js'
    server.write_text(change(server.read_text(),"'X-Dakiya-API','mobile-v3'","'X-Dakiya-API','mobile-v3.1'"))
