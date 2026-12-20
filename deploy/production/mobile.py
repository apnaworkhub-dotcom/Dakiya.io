"""Production responsive layout, first-paint theme and transactional code emails."""
import base64
import json
from pathlib import Path
import re
import shutil

source=Path(__file__).resolve().parent

def change(s,old,new):
    if s.count(old)!=1:
        raise ValueError('Check markup anchor '+old[:65])
    return s.replace(old,new,1)

def add_import(s,stmt):
    pos=s.index('import ')
    return s[:pos]+stmt+'\n'+s[pos:]

def text(file):
    return (source/file).read_text()

def enhance_home(home):
    controls=text('appearance.html')
    choices={
        'en':['Appearance','System','Light','Dark'],
        'hi':['थीम','सिस्टम','लाइट','डार्क'],
        'es':['Apariencia','Sistema','Claro','Oscuro'],
        'pt':['Aparência','Sistema','Claro','Escuro'],
        'fr':['Apparence','Système','Clair','Sombre'],
        'de':['Darstellung','System','Hell','Dunkel'],
        'ar':['المظهر','النظام','فاتح','داكن'],
        'ja':['外観','システム','ライト','ダーク'],
        'zh':['外观','跟随系统','浅色','深色']
    }
    home=change(home,'</head>', '<style>'+text('appearance.css')+text('home-theme.css')+'</style><script>'+text('appearance.js')+'</script></head>')
    home=change(home,'<label class="picker"><svg width="18"',controls+'<label class="picker"><svg width="18"')
    home=change(home,'document.documentElement.lang=lang;',"""document.documentElement.lang=lang;
  const themes="""+json.dumps(choices,ensure_ascii=False)+"""[lang], picker=q('select[data-appearance]');
  picker.title=themes[0];picker.setAttribute('aria-label',themes[0]);
  Array.from(picker.options).forEach((opt,i)=>{opt.textContent=themes[i+1]});
  picker.value=document.documentElement.dataset.mode||'system';""")
    return home

def controls_component():
    picker=text('appearance.html')
    for k,v in [('class=','className='),('stroke-width=','strokeWidth='),('stroke-linecap=','strokeLinecap='),('stroke-linejoin=','strokeLinejoin='),('<select ','<select ref={field} ')]:
        picker=picker.replace(k,v)
    return """'use client';
import {useEffect,useRef} from 'react';
export default function Appearance(){
  const field=useRef(null);
  useEffect(()=>{field.current.value=document.documentElement.dataset.mode||'system'},[]);
  return ("""+picker+""");
}
"""

def apply(web,api):
    app=web/'app'
    components=web/'components'
    (components/'Appearance.jsx').write_text(controls_component())
    shutil.copyfile(source/'WorkspaceFooter.jsx',components/'WorkspaceFooter.jsx')
    root=app/'layout.js'
    s=change(root.read_text(),'<html lang="en">','<html lang="en" suppressHydrationWarning>')
    if '</script' in text('appearance.js'):
        raise ValueError('Invalid theme bootstrap')
    s=change(s,'<head>','<head>\n        <script id="dk-appearance" dangerouslySetInnerHTML={{__html:'+json.dumps(text('appearance.js'))+'}} />')
    root.write_text(s)
    with (app/'globals.css').open('a') as css:
        for name in ['appearance.css','responsive.css','night.css']:
            css.write('\n'+text(name))
    widgets=[
        (components/'Site.js','<div className="links">','<div className="links"><Appearance/>'),
        (components/'AdminLogin.js','<Logo />{APP}</span>','<Logo />{APP}<Appearance/></span>'),
        (components/'AuthShell.js','<a href={mode===','<Appearance/><a href={mode==='),
        (app/'dashboard/WorkspaceTools.jsx','<button type="button" onClick={open}>','<Appearance/><button type="button" onClick={open}>'),
        (app/'mail/page.js','<button onClick={()=>show(\'account\')} className="dk-user">',"<Appearance/><button onClick={()=>show('account')} className=\"dk-user\">"),
    ]
    for file,anchor,value in widgets:
        s=add_import(file.read_text(),"import Appearance from '@/components/Appearance';")
        file.write_text(change(s,anchor,value))
    for file in [app/'dashboard/layout.js',components/'admin/Shell.js']:
        s=add_import(file.read_text(),"import WorkspaceFooter from '@/components/WorkspaceFooter';")
        file.write_text(change(s,'</main>','<WorkspaceFooter/>\n        </main>'))
    billing=app/'dashboard/billing/page.js'
    s=billing.read_text()
    start=s.index('<PageHead title="Plan and billing"')
    s,body=s[:start],s[start:]
    body=change(body,'<div className="stack">','<div className="stack dk-bill">')
    body=change(body,'<section className="panel pad stack">','<section className="panel pad stack dk-quota">')
    body=change(body,'{b.plan.name} plan</h2>', '''{b.plan.name} plan</h2>
            {Number(b.plan.monthly_emails)>0?<span className="dk-util">{Math.round(100*Number(b.usage.month)/Number(b.plan.monthly_emails))}% used</span>:null}''')
    body=body.replace('{num(b.plan.max_domains)} domains','{num(b.plan.max_domains)} {Number(b.plan.max_domains)===1?"domain":"domains"}')
    body=change(body,'<section className="plans compact four">','''<div className="dk-section"><h2>Compare plans</h2><span>Monthly prices in USD</span></div>
        <section className="plans compact four" aria-label="Available plans">''')
    body=change(body,'<section className="panel">','<section className="panel dk-history">')
    pos=body.index('<tr key={p.id}>')
    stop=body.index('</tr>',pos)
    row=body[pos:stop]
    fields=iter(['Date','Plan','Amount','Paid with','Status',''])
    if row.count('<td')!=6:
        raise ValueError('Check payment columns')
    def label(m):
        field=next(fields)
        return ('<td data-field="'+field+'"') if field else '<td'
    body=body[:pos]+re.sub(r'<td(?=[ >])',label,row)+body[stop:]
    billing.write_text(s+body)
    # Keep customer templates, the general-purpose email wrapper and every auth rule intact.
    image=base64.b64decode(text('mark.png.b64'))
    assert image.startswith(b'\x89PNG')
    (web/'public/dakiya-mail-v3.png').write_bytes(image)
    lib=api/'src/lib'
    tpl=lib/'emailtpl.js'
    old="export function emailShell({ heading, intro, body = '', note = '', preheader = '', unsub = '' }) {"
    new=old.replace("unsub = ''","unsub = '', verificationCode")+"\n  if (verificationCode !== undefined) return verificationEmail({heading,intro,note,preheader,verificationCode});"
    tpl.write_text(change(tpl.read_text(),old,new)+'\n'+text('verification.inc'))
    system=lib/'sysmail.js'
    s=system.read_text()
    if s.count('body: codeBlock(code)')!=3:
        raise ValueError('Check verification email call sites')
    system.write_text(s.replace('body: codeBlock(code)','verificationCode: code'))
