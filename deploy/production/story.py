from pathlib import Path
import sys,json
from mobile import add_import,change
from public_home import build

def install(dest):
    web=dest/'web'
    here=Path(__file__).resolve().parent
    def read(s):return (here/s).read_text()
    out={web/'components/Story.jsx':read('Story.jsx')}
    routes=dest/'api/src/routes/webhooks.js'
    s=routes.read_text()
    if 'const storyPath=' not in s:
        anchor="r.get('/workspace/email-preferences',"
        out[routes]=change(s,anchor,read('story.inc')+'\n'+anchor)
    for f,anchor,jsx in [
        ('app/dashboard/page.js','<Activity />',"{user.role==='user'&&user.status==='active'?<Story/>:null}"),
        ('components/admin/Panels.js','<div className="stats">',"{user.role==='admin'?<Story review/>:null}")]:
        p=web/f
        s=p.read_text()
        if '<Story' in s:continue
        i=s.index(anchor)
        if f.startswith('components'):i=s.rindex('<section className="panel">',0,i)
        out[p]=add_import(s[:i]+jsx+'\n      '+s[i:],"import Story from '@/components/Story';")
    css=web/'app/globals.css'
    if '.dk-story{' not in css.read_text():out[css]=css.read_text()+'\n'+read('story.css')
    home=web/'app/_homepage.json'
    out[home]=json.dumps({**json.loads(home.read_text()),'body':build()},ensure_ascii=False)
    for p,s in out.items():p.write_text(s)
    print('Story campaign ready')
if __name__=='__main__':install(Path(sys.argv[1]).resolve())
