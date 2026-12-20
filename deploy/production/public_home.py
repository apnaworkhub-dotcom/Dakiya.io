"""Build the production homepage from the public, translated source."""
import re, json
from pathlib import Path
from mobile import enhance_home

def build():
    repo=Path(__file__).resolve().parents[2]
    home = (repo/'index.html').read_text().replace('href="https://dakiya.io/','href="/')
    home=home.replace("q('#action').href='https://dakiya.io/'+path","q('#action').href='/'+path")
    home=home.replace('data-i="pricing" class="" href="#plans"','data-i="pricing" class="" href="/pricing"')
    home=home.replace('data-i="see" class="button" href="#plans"', 'data-i="see" class="button" href="/pricing"')
    home=home.replace('<section class="split" id="features">','<div id="mailboxes"></div><section class="split" id="features">')
    home=home.replace('render();\nasync function refresh()',"""render();
    function syncProduct(){
     if(location.hash==='#mailboxes'||location.hash==='#features'){
      const i=0;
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
    assert '/mail/login' not in home and 'id="plan-finder"' in home and 'href="/dashboard"' in home and 'href="/login"' in home
    assert '/billing/checkout' not in home
    home=enhance_home(home)
    return home
