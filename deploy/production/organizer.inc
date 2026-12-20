// Extra mailbox operations inherit the existing verified mailbox session and API limits.
const deskBad=(text,status=422)=>new HttpError(status,text,'validation_error');
function deskInput(req){
  if(!req.is('application/json'))throw deskBad('Send JSON',415);
  return req.body;
}
webmail.get('/mail/desk',requireMailbox,wrap(async(req,res)=>{
 const owner=req.mailbox.id;
 const folder=z.enum(['inbox','sent','starred','snoozed','archive','spam','trash','all','label','drafts']).parse(req.query.folder||'inbox');
 const search=z.string().max(160).parse(req.query.q||'').trim();
 const label=z.string().max(45).parse(req.query.label||'');
 const offset=z.coerce.number().int().min(0).max(1000000).parse(req.query.offset||'0');
 await run(`WITH awake AS (
  UPDATE mailbox_messages m SET folder='inbox' FROM dakiya_flags f
  WHERE m.id=f.mail_id AND m.mailbox_id=$1 AND m.folder='snoozed' AND f.wake_at<=now() RETURNING m.id
 ) UPDATE dakiya_flags SET wake_at=null WHERE mail_id IN (SELECT id FROM awake)`,[owner]);
 const stats=await one(`SELECT (SELECT count(*)::int FROM dakiya_drafts WHERE owner=$1) AS drafts,
  (SELECT count(*)::int FROM mailbox_messages WHERE mailbox_id=$1 AND folder='inbox' AND NOT seen) AS unread`,[owner]);
 const labels=(await q(`SELECT DISTINCT f.label FROM dakiya_flags f JOIN mailbox_messages m ON m.id=f.mail_id
   WHERE m.mailbox_id=$1 AND f.label<>'' ORDER BY f.label LIMIT 200`,[owner])).map(r=>r.label);
 let rows;
 if(folder==='drafts'){
  rows=await q(`SELECT id, rev, updated AS created_at, body->>'to' AS to_addrs,body->>'subject' AS subject,left(body->>'text',140) AS preview,true AS seen
   FROM dakiya_drafts WHERE owner=$1 AND ($2='' OR strpos(lower(body::text),lower($2))>0)
   ORDER BY updated DESC,id DESC LIMIT 41 OFFSET $3`,[owner,search,offset]);
 }else{
  const values=[owner,offset];
  const bind=v=>{values.push(v);return '$'+values.length};
  const rules=['m.mailbox_id=$1'];
  if(['starred','all','label'].includes(folder)){
   rules.push("m.folder NOT IN ('trash','spam')");
   if(folder==='starred')rules.push('f.starred IS TRUE');
   if(folder==='label')rules.push('f.label='+bind(label));
  }else rules.push('m.folder='+bind(folder));
  const words=search.split(/\s+/).filter(Boolean);
  if(words.length>12)throw deskBad('Please use fewer search terms');
  for(const word of words){
   if(word==='is:unread'){rules.push('NOT m.seen');continue}
   if(word==='is:starred'){rules.push('f.starred IS TRUE');continue}
   const spec=word.match(/^(from|to|subject):(.+)$/i);
   const col=spec?{from:'m.from_addr',to:'m.to_addrs',subject:'m.subject'}[spec[1].toLowerCase()]:"concat_ws(' ',m.subject,m.from_addr,m.from_name,m.to_addrs,m.text_body)";
   rules.push('strpos(lower('+col+'),lower('+bind(spec?spec[2]:word)+'))>0');
  }
  rows=await q(`SELECT m.id,m.folder,m.from_addr,m.from_name,m.to_addrs,m.subject,m.seen,m.created_at,
   m.message_id,m.in_reply_to,left(coalesce(m.text_body,''),140) AS preview,
   EXISTS(SELECT 1 FROM mailbox_attachments a WHERE a.message_id=m.id) AS has_files,
   coalesce(f.starred,false) AS starred,coalesce(f.label,'') AS label,f.wake_at
   FROM mailbox_messages m LEFT JOIN dakiya_flags f ON f.mail_id=m.id WHERE ${rules.join(' AND ')}
   ORDER BY m.created_at DESC,m.id DESC LIMIT 41 OFFSET $2`,values);
 }
 res.json({data:rows.slice(0,40),more:rows.length>40,labels,...stats});
}));
webmail.post('/mail/desk/action',requireMailbox,wrap(async(req,res)=>{
 const d=z.object({ids:z.array(z.string().uuid()).min(1).max(40),action:z.enum(['star','unstar','read','unread','spam','archive','inbox','trash','label','snooze']),label:z.string().trim().max(45).optional(),wake:z.number().int().optional()}).parse(deskInput(req));
 const ids=[...new Set(d.ids)], owner=req.mailbox.id;
 if(d.action==='snooze'&&(!d.wake||d.wake<=Date.now()||d.wake>Date.now()+366*86400000))throw deskBad('Choose a future time within one year');
 const args=[owner,ids];
 const owned=`WITH owned AS (SELECT id FROM mailbox_messages WHERE mailbox_id=$1 AND id=ANY($2::uuid[]) FOR UPDATE),
   chosen AS (SELECT id FROM owned WHERE (SELECT count(*) FROM owned)=cardinality($2::uuid[])) `;
 let result;
 if(['read','unread'].includes(d.action)){
  result=await q(owned+'UPDATE mailbox_messages SET seen=$3 WHERE id IN (SELECT id FROM chosen) RETURNING id',[...args,d.action==='read']);
 }else if(['label','star','unstar'].includes(d.action)){
  const column=d.action==='label'?'label':'starred';
  const value=d.action==='label'?(d.label||''):d.action==='star';
  result=await q(owned+`INSERT INTO dakiya_flags(mail_id,${column}) SELECT id,$3 FROM chosen
   ON CONFLICT(mail_id) DO UPDATE SET ${column}=EXCLUDED.${column} RETURNING mail_id`,[...args,value]);
 }else{
  const snooze=d.action==='snooze';
  result=await q(owned+`, moved AS (UPDATE mailbox_messages SET folder=$3 WHERE id IN (SELECT id FROM chosen) RETURNING id)
   INSERT INTO dakiya_flags(mail_id,wake_at) SELECT id,$4::timestamptz FROM moved
   ON CONFLICT(mail_id) DO UPDATE SET wake_at=EXCLUDED.wake_at RETURNING mail_id`,
    [...args,snooze?'snoozed':d.action,snooze?new Date(d.wake).toISOString():null]);
 }
 if(result.length!==ids.length)throw deskBad('Message not found',404);
 res.json({ok:true});
}));
webmail.get('/mail/desk/related/:id',requireMailbox,wrap(async(req,res)=>{
 const m=await ownMessage(req);
 const refs=[m.message_id,m.in_reply_to].filter(x=>x&&x.trim());
 if(!refs.length)return res.json({data:[]});
 const messages=await q(`SELECT id,from_addr,to_addrs,subject,created_at,folder,seen FROM mailbox_messages
   WHERE mailbox_id=$1 AND id<>$2 AND folder NOT IN ('spam','trash')
   AND (message_id=ANY($3::text[]) OR in_reply_to=ANY($3::text[]))
   AND ((lower(from_addr)=lower($4) AND lower(to_addrs)=lower($5)) OR (lower(from_addr)=lower($5) AND lower(to_addrs)=lower($4)))
   ORDER BY created_at DESC LIMIT 25`,[req.mailbox.id,m.id,refs,m.from_addr,m.to_addrs]);
 res.json({data:messages});
}));
webmail.get('/mail/desk/drafts/:id',requireMailbox,wrap(async(req,res)=>{
 const key=z.string().uuid().parse(req.params.id);
 const r=await one('SELECT id,rev,body FROM dakiya_drafts WHERE owner=$1 AND id=$2',[req.mailbox.id,key]);
 if(!r)throw deskBad('Draft not found',404);
 res.json(r);
}));
webmail.post('/mail/desk/drafts',requireMailbox,wrap(async(req,res)=>{
 const line=n=>z.string().max(n).regex(/^[^\x00\r\n]*$/);
 const {id,rev,body}=z.object({id:z.string().uuid(),rev:z.number().int().min(0),body:z.object({to:line(3000),cc:line(3000),subject:line(900),text:z.string().max(500000),in_reply_to:line(500)})}).parse(deskInput(req));
 const owner=req.mailbox.id;
 const r=rev===0?
  await one(`INSERT INTO dakiya_drafts (id,owner,body) SELECT $1,$2,$3::jsonb WHERE (SELECT count(*) FROM dakiya_drafts WHERE owner=$2)<100
   ON CONFLICT(id) DO NOTHING RETURNING id,rev`,[id,owner,JSON.stringify(body)]):
  await one('UPDATE dakiya_drafts SET updated=now(),rev=rev+1,body=$4 WHERE owner=$1 AND id=$2 AND rev=$3 RETURNING id,rev',[owner,id,rev,JSON.stringify(body)]);
 if(!r)throw deskBad('Draft changed elsewhere or limit reached. Copy your text before closing.',409);
 res.json(r);
}));
webmail.post('/mail/desk/discard',requireMailbox,wrap(async(req,res)=>{
 const {id,rev}=z.object({id:z.string().uuid(),rev:z.number().int().positive()}).parse(deskInput(req));
 const row=await one('DELETE FROM dakiya_drafts WHERE owner=$1 AND id=$2 AND rev=$3 RETURNING id',[req.mailbox.id,id,rev]);
 if(!row)throw deskBad('Draft changed or no longer available',409);
 res.json({ok:true});
}));
