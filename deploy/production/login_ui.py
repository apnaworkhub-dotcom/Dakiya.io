"""Apply only web changes to a private release copy."""
import json,re,sys
from pathlib import Path
from mobile import add_import
from public_home import build

def install(dest):
    web=dest/'web'
    here=Path(__file__).resolve().parent
    out={}
    for f in ['components/AuthPanel.js','components/VerifyGate.js','app/forgot/page.js']:
        p=web/f
        s=p.read_text()
        if '<CodeBoxes ' in s: continue
        pattern=r'<input\s+[^<]*?autoComplete="one-time-code".*?/>'
        matches=re.findall(pattern,s,re.S)
        if len(matches)!=1 or 'maxLength={6}' not in matches[0]:raise ValueError(f)
        original=matches[0]
        tag='<CodeBoxes required autoFocus '+original[original.index('value={'):]
        out[p]=add_import(s.replace(original,tag),"import CodeBoxes from '@/components/CodeBoxes';")
    out[web/'components/CodeBoxes.jsx']=(here/'CodeBoxes.jsx').read_text()
    css=web/'app/globals.css'
    if '.dk-otp{' not in css.read_text():out[css]=css.read_text()+'\n'+(here/'codeboxes.css').read_text()
    doc=web/'app/_homepage.json'
    out[doc]=json.dumps({**json.loads(doc.read_text()),'body':build()},ensure_ascii=False)
    region=web/'app/pricing/Region.jsx'
    out[region]=(here/'Region.jsx').read_text()
    for p,s in out.items():p.write_text(s)
    print('Web UI ready')
if __name__=='__main__':install(Path(sys.argv[1]).resolve())
