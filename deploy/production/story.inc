// Authenticated, verified workspace routes. No external request is made to a proof URL.
const storyPath='/workspace/story-bonus';
const storyEligible="u.role='user' AND u.status='active' AND u.email_verified";
const storyAdmin=req=>req.user.role==='admin'&&req.user.status==='active'&&req.user.email_verified===true;
function storyUrl(raw){
  const m=/^https:\/\/(?:www\.)?(x\.com|twitter\.com|instagram\.com)\/([a-zA-Z0-9_.]+)\/([a-zA-Z0-9_.]+)\/(\d{5,24})\/?(?:[?#][^\s]*)?$/.exec(raw);
  if(!m)return null;
  const [,host,a,b,id]=m; if(id.startsWith("0"))return null;
  if(host==='instagram.com'&&a==='stories'&&/^[a-z0-9_][a-z0-9_.]{0,29}$/i.test(b))
    return 'https://www.instagram.com/stories/'+b.toLowerCase()+'/'+id+'/';
  if(host!=='instagram.com'&&b==='status'&&/^[a-z0-9_]{1,15}$/i.test(a))
    return 'https://x.com/'+a.toLowerCase()+'/status/'+id;
  return null;
}
r.get(storyPath,wrap(async(req,res)=>{
  const data=await one(`SELECT u.bonus_emails AS balance, upper(left(replace(u.id::text,'-',''),10)) AS code,
    s.state,s.note,s.proof FROM users u LEFT JOIN dk_stories s ON s.user_id=u.id WHERE u.id=$1 AND ${storyEligible}`,[req.user.id]);
  res.json(data||{eligible:false});
}));
r.post(storyPath,wrap(async(req,res)=>{
  if(!req.is('application/json'))return res.sendStatus(415);
  const d=z.object({link:z.string().trim().max(800),disclosed:z.literal(true)}).strict().parse(req.body);
  const link=storyUrl(d.link);
  if(!link)return res.status(400).json({message:'Use a public Instagram story or X post link.'});
  try{
    const row=await one(`INSERT INTO dk_stories(user_id,proof)
      SELECT u.id,$2 FROM users u WHERE u.id=$1 AND ${storyEligible}
      ON CONFLICT(user_id) DO UPDATE SET proof=excluded.proof,id=gen_random_uuid(),state='pending',submitted=now(),reviewed=null,reviewer=null,note=''
      WHERE dk_stories.state='revise' RETURNING state,proof`,[req.user.id,link]);
    if(row)return res.json(row);
  }catch(e){if(e.code!=='23505')throw e}
  res.status(409).json({message:'This account or link is not eligible for another claim.'});
}));
r.get(storyPath+'/review',wrap(async(req,res)=>{
  if(!storyAdmin(req))return res.sendStatus(403);
  const rows=await q(`SELECT s.id,s.proof,s.submitted,u.email,upper(left(replace(u.id::text,'-',''),10)) AS code
    FROM dk_stories s JOIN users u ON u.id=s.user_id WHERE state='pending' AND ${storyEligible} ORDER BY submitted LIMIT 40`);
  res.json({rows});
}));
r.post(storyPath+'/review',wrap(async(req,res)=>{
  if(!storyAdmin(req))return res.sendStatus(403);
  if(!req.is('application/json'))return res.sendStatus(415);
  const {id,decision,note}=z.object({id:z.string().uuid(),decision:z.enum(['approved','revise']),note:z.string().trim().max(180)}).strict().parse(req.body);
  if(decision==='revise'&&!note)return res.status(400).json({message:'Explain what to change.'});
  // Lock the eligible account and claim together. A second reviewer cannot award this claim again.
  const result=await one(`WITH target AS (
    SELECT s.id FROM dk_stories s JOIN users u ON s.user_id=u.id
    WHERE s.id=$1 AND s.state='pending' AND ${storyEligible} FOR UPDATE OF s,u
  ), marked AS (
    UPDATE dk_stories s SET state=$2, note=$3, reviewed=now(), reviewer=$4
    FROM target WHERE s.id=target.id AND s.state='pending' RETURNING s.user_id,s.state
  ), credited AS (
    UPDATE users u SET bonus_emails=coalesce(u.bonus_emails,0)+3000 FROM marked
    WHERE u.id=marked.user_id AND marked.state='approved' RETURNING u.id
  ) SELECT state FROM marked`,[id,decision,decision==='revise'?note:'',req.user.id]);
  if(!result)return res.status(409).json({message:'Already reviewed or no longer eligible. Refresh the queue.'});
  res.json(result);
}));
