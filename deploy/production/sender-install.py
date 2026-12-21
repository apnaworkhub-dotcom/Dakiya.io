from pathlib import Path
import sys
here=Path(__file__).parent
dest=Path(sys.argv[1])
lib=dest/'api/src/lib'
routes=lib.parent/'routes'
def sub(s,a,b):
    if s.count(a)!=1:raise ValueError('Review '+a)
    return s.replace(a,b)
(lib/'sender-policy.mjs').write_text((here/'sender-policy.mjs').read_text())
p=lib/'sysmail.js'
s="import {identity,allowed} from './sender-policy.mjs';\n"+p.read_text()
s=sub(s,"systemSender() {","systemSender(kind='security') {")
s=sub(s,'const address = config.systemFrom;',"""const address=identity(kind);""")
s=sub(s,'headers = {}, lifo = true','headers = {}, lifo = true, kind = headers[\'List-Unsubscribe\'] ? \'newsletter\' : \'security\'')
s=sub(s,'const s = await systemSender();',"""if(!await allowed(one,to,kind))return null;
  const s=await systemSender(kind);
  if(s.address==='offers@dakiya.io'&&!headers['List-Unsubscribe'])throw Error('Missing unsubscribe');""")
s=sub(s,"value: 'account'","value: kind")
p.write_text(s)
p=lib/'lifecycle.js'
s="import {opted} from './sender-policy.mjs';\n"+p.read_text()
s=sub(s,'{lifo:false,headers}',"{lifo:false,headers,kind:message.kind}")
s=sub(s,'WHERE u.ceo_sent_at IS NULL','WHERE lower(u.email) IN (${opted}) AND u.ceo_sent_at IS NULL')
a=s.index('const storyAudience=')
s=s[:a]+s[a:].replace("JOIN dakiya_mail_choices c ON c.user_id=u.id","").replace("AND c.offers AND c.verified_address=lower(u.email)","AND lower(u.email) IN (${opted})")
assert '${opted}' in s[a:] and 'c.verified_address' not in s[a:]
s=s.replace('a mailbox for your brand, ','')
p.write_text(s)
p=lib/'newsletter.js'
s="import {opted} from './sender-policy.mjs';\n"+p.read_text()
s=s[:s.index('const AUDIENCE =')]+"""const AUDIENCE = `SELECT n.email FROM (${opted}) n
 WHERE $1 IN ('subscribers','both') OR ($1='customers' AND EXISTS(
 SELECT FROM users u WHERE lower(u.email)=n.email AND u.role='user' AND u.status='active' AND u.email_verified))`;
"""+s[s.index('export const audienceSize'):]
s=s.replace('await systemSender()', "await systemSender('newsletter')")
p.write_text(s)
p=routes/'newsletter.js'
s=p.read_text().replace('systemSender(),',"systemSender('newsletter'),")
s=sub(s,"await run('DELETE FROM newsletter_optouts WHERE email = $1', [d.email]); // signing up again means they want it again","// A public form may never reverse an existing unsubscribe.")
p.write_text(s)
p=lib.parent/'worker.js'
s="import {allowed as allowDakiyaMail} from './lib/sender-policy.mjs';\n"+p.read_text()
s=sub(s,'const sys = email.is_system;',"""const sys = email.is_system;
  if(sys && /offers@dakiya[.]io>?$/i.test(email.from_addr)){
    const kind=email.newsletter_id?'newsletter':email.tags?.find(t=>t.name==='system')?.value;
    const purpose=kind||(email.tags?.some(t=>t.name==='newsletter')?'preview':'newsletter');
    if(!['newsletter','offer','checkout','story','preview'].includes(purpose)||email.to_addrs.length!==1||
       !await allowDakiyaMail(one,email.to_addrs[0],purpose))return stop('canceled','Marketing permission missing or withdrawn');
  }""")
p.write_text(s)
p=routes/'webhooks.js'
s=sub(p.read_text(),'COALESCE(c.offers,false) AS offers,',"""EXISTS(SELECT FROM newsletter_subscribers n WHERE lower(n.email)=lower(u.email) AND source IN ('website','dashboard')) AS news,
  COALESCE(c.offers,false) AS offers,""")
s=sub(s,'offers:z.boolean(),reminders:z.boolean()','offers:z.boolean(),reminders:z.boolean(),news:z.boolean().optional()')
s=sub(s,'INSERT INTO dakiya_mail_choices AS c','WITH saved_choice AS (INSERT INTO dakiya_mail_choices AS c')
s=sub(s,'(NOT ($2 OR $3) OR','(NOT ($2 OR $3 OR coalesce($4,false)) OR')
s=sub(s,'RETURNING user_id`,[req.user.id,d.offers,d.reminders]',"""RETURNING user_id,verified_address),added AS (
  INSERT INTO newsletter_subscribers(email,source) SELECT verified_address,'dashboard' FROM saved_choice WHERE $4 IS TRUE
  ON CONFLICT(email) DO UPDATE SET source='dashboard'),removed AS (
  DELETE FROM newsletter_subscribers WHERE lower(email) IN (SELECT verified_address FROM saved_choice) AND $4 IS FALSE)
  SELECT user_id FROM saved_choice`,[req.user.id,d.offers,d.reminders,d.news??null]""")
p.write_text(s)
p=dest/'web/app/dashboard/billing/EmailPreferences.jsx'
s=sub(p.read_text(),'reminders:options.reminders','reminders:options.reminders,news:!!options.news')
s=sub(s,'      <div><button type="button" className="btn" onClick={save}',"""      <label className="check"><input type="checkbox" disabled={busy} checked={!!options.news} onChange={e=>{notify('');set({...options,news:e.target.checked})}}/>
        <span><b>Dakiya news and rewards</b><small>Send me product updates, developer tips and special offers from offers@dakiya.io. I can unsubscribe anytime.</small></span></label>
      <div><button type="button" className="btn" onClick={save}""")
p.write_text(s)
