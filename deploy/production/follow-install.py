import sys,base64
from pathlib import Path
here=Path(__file__).resolve().parent
d=Path(sys.argv[1])
def read(f):return (here/f).read_text()
p=d/'api/src/routes/webhooks.js'
s=p.read_text()
assert 'dk_original_offer' not in s
i=s.index('const storyPath=')
j=s.index("r.get('/workspace/email-preferences',",i)
assert 'const choiceRead' not in s[i:j]
p.write_text(s[:i]+read('story.inc')+'\n'+s[j:])
p=d/'api/src/lib/lifecycle.js'
s=p.read_text()
i=s.index('const storyAudience=')
assert s.rstrip().endswith('[user_id,state]);\n  }\n}')
s=s[:i]+read('story_notice.inc')
buttons=''
for icon,url,label,color,gradient in [('x','https://x.com/dakiya_io','Follow on X','#10264a','#090e23,#15488e'),('ig','https://www.instagram.com/dakiya.io/','Follow on Instagram','#af1a68','#aa3516,#c81755,#7023c6')]:
    buttons+=f'<a href="{url}" style="display:block;margin:12px 0;border-radius:14px;text-align:center;background-color:{color};background-image:linear-gradient(115deg,{gradient});color:#fff;font:bold 16px/26px Arial,sans-serif;padding:13px 8px;text-decoration:none"><img alt="" src="https://dakiya.io/mail-v4/{icon}.png" width="24" height="24" style="vertical-align:middle;margin-right:10px;border:0"/> {label}</a>'
    (d/f'web/public/mail-v4/{icon}.png').write_bytes(base64.b64decode(read(icon+'.png.b64')))
assert s.count('preheader:copy[0]')==1
s=s.replace('preheader:copy[0]',"preheader:copy[0],body:kind==='story'?"+repr(buttons)+":''")
s=s.replace('...copy,code,cta+',"""...copy,kind==='story'?'https://x.com/dakiya_io  https://www.instagram.com/dakiya.io/':'',code,cta+""")
p.write_text(s)
(d/'web/components/Story.jsx').write_text(read('Story.jsx'))
p=d/'web/app/globals.css'
p.write_text(p.read_text()+'\n'+read('follow.css'))
