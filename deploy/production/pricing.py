"""Upgrade a release copy. The live plan catalog is migrated separately by plans.sql."""
import json, re, sys
from pathlib import Path

here=Path(__file__).resolve().parent
sales='mailto:support@dakiya.io?subject=Dakiya%20Enterprise%20pricing'
translations={
    'en':('Tell us your monthly email volume and how many domains you need. We’ll prepare a custom quote.', 'Contact Sales'),
    'hi':('हर महीने कितने ईमेल भेजने हैं और कितने डोमेन चाहिए, हमें बताएं। हम आपके लिए कीमत तय करेंगे।','सेल्स टीम से बात करें'),
    'es':('Indica cuántos correos envías al mes y cuántos dominios necesitas para recibir un presupuesto a medida.','Contactar con ventas'),
    'pt':('Informe o volume mensal de emails e o número de domínios para receber uma proposta personalizada.','Falar com vendas'),
    'fr':('Précisez votre volume mensuel d’e-mails et le nombre de domaines souhaité pour obtenir un devis personnalisé.','Contacter les ventes'),
    'de':('Nennen Sie uns Ihr monatliches E-Mail-Volumen und die Anzahl der Domains für ein individuelles Angebot.','Vertrieb kontaktieren'),
    'ar':('أخبرنا بعدد الرسائل الشهرية والنطاقات التي تحتاج إليها لنعدّ لك عرض سعر مخصصًا.','تواصل مع المبيعات'),
    'zh':('告诉我们您每月的邮件发送量和所需域名数量，获取专属报价。','联系销售团队'),
    'ja':('月間のメール送信数と必要なドメイン数をお知らせください。個別にお見積もりします。','営業に問い合わせる')
}
css=(here/'pricing.css').read_text()
enterprise=f'''<aside class="dk-enterprise" aria-label="Enterprise"><div><strong class="dk-title">Enterprise</strong><span class="dk-copy" data-i="enterpriseCopy">{translations['en'][0]}</span></div><a class="dk-sales" href="{sales}" data-i="sales">Contact Sales</a></aside>'''
volume='''{g.options.length > 1 ? (
                <select className="dk-volume" aria-label={g.name+' monthly email volume'} value={p.id}
                  onChange={e=>setPicked({...picked,[g.key]:e.target.value})}>
                  {g.options.map(o=><option key={o.id} value={o.id}>{num(o.monthly_emails)} emails / mo</option>)}
                </select>
              ) : <div className="dk-volume">{num(p.monthly_emails)} emails / mo</div>}'''
new_options='[[1000,0],[10000,5],[50000,17,100000,29.75],[100000,76.50,200000,136,500000,297.50,1000000,552.50,1500000,701.25,2500000,977.50]]'

def once(s,old,new):
    if s.count(old)!=1:
        raise ValueError('Check release source around '+old[:45])
    return s.replace(old,new,1)

def homepage(s):
    if 'dk-enterprise" aria-label' in s:
        if 'const options='+new_options not in s or sales not in s:
            raise ValueError('Check existing homepage prices')
        return s
    s=once(s,'[[1000,0],[10000,5],[50000,15,100000,25,200000,40],[300000,50,500000,80,1000000,150]]',new_options)
    s=once(s,'populate(sel,[0,2,4].map','populate(sel,Array.from({length:list.length/2},(_,j)=>j*2).map')
    s=once(s,"['pro50','pro100','pro200'],['scale300','scale500','scale1000']",
           "['pro-v4-50k','pro-v4-100k'],['scale-v4-100k','scale-v4-200k','scale-v4-500k','scale-v4-1m','scale-v4-1500k','scale-v4-2500k']")
    s=once(s,'US$15</bdi>','US$17</bdi>')
    s=once(s,'US$50</bdi>','US$76.50</bdi>')
    s=once(s,'<option>300,000 emails/month</option>','<option>100,000 emails/month</option>')
    s=once(s,'<p id="note"',enterprise+'<p id="note"')
    start=s.index('const messages=')+len('const messages=')
    end=s.index(';\nconst {currencies,',start)
    words=json.loads(s[start:end])
    for lang,row in words.items():
        row['enterpriseCopy'],row['sales']=translations[lang]
    s=s[:start]+json.dumps(words,ensure_ascii=False,indent=1)+s[end:]
    return once(s,'</head>','<style>\n'+css+'</style>\n</head>')

def page(s):
    if 'className="dk-enterprise"' in s:
        return s
    section=s.index('<section className="plans ')
    start=s.index('{g.options.length > 1 ? (',section)
    marker=') : <div className="sizes-gap" />}'
    end=s.index(marker,start)+len(marker)
    if not all(key in s for key in ('setPicked','picked','num(')):
        raise ValueError('Unexpected selection state')
    s=s[:start]+volume+s[end:]
    pos=s.index('</section>',start)+len('</section>')
    jsx=re.sub(' data-i="[a-zA-Z]+"','',enterprise).replace('class=','className=')
    return s[:pos]+'\n        '+jsx+s[pos:]

def install(dest):
    app=dest/'web/app'
    home=app/'_homepage.json'
    doc=json.loads(home.read_text())
    doc['body']=homepage(doc['body'])
    cssfile=app/'globals.css'
    styles=cssfile.read_text()
    updates={home:json.dumps(doc,ensure_ascii=False),cssfile:styles if 'Dakiya plans v4' in styles else styles+'\n'+css}
    for relative in ('pricing/page.js','dashboard/billing/page.js'):
        path=app/relative
        updates[path]=page(path.read_text())
    for path,content in updates.items():
        path.write_text(content)
    print('Updated homepage, pricing and billing in candidate. Apply plans.sql at cutover.')

if __name__=='__main__':
    install(Path(sys.argv[1]).resolve())
