// These routes are mounted exclusively behind requireUser and requireVerified.
const choiceRead=async id=>one(`SELECT
  COALESCE(c.offers,false) AS offers, COALESCE(c.reminders,false) AS reminders,
  EXISTS(SELECT 1 FROM newsletter_optouts o WHERE lower(o.email)=lower(u.email)) AS unsubscribed
  FROM users u LEFT JOIN dakiya_mail_choices c ON c.user_id=u.id AND c.verified_address=lower(u.email)
  WHERE u.id=$1 AND u.status='active' AND u.email_verified`,[id]);
r.get('/workspace/email-preferences',wrap(async(req,res)=>{
  const prefs=await choiceRead(req.user.id);
  if(!prefs)return res.status(403).json({error:'Active account required'});
  res.json(prefs);
}));
r.put('/workspace/email-preferences',wrap(async(req,res)=>{
  if(!req.is('application/json'))return res.status(415).json({error:'Expected JSON'});
  const d=z.object({offers:z.boolean(),reminders:z.boolean()}).strict().parse(req.body);
  const saved=await one(`INSERT INTO dakiya_mail_choices AS c(user_id,verified_address,offers,reminders,reminders_since)
    SELECT u.id,lower(u.email),$2,$3,CASE WHEN $3 THEN now() END FROM users u
    WHERE u.id=$1 AND u.email_verified AND u.status='active' AND
      (NOT ($2 OR $3) OR NOT EXISTS (SELECT 1 FROM newsletter_optouts o WHERE lower(o.email)=lower(u.email)))
    ON CONFLICT(user_id) DO UPDATE SET verified_address=excluded.verified_address,
      offers=excluded.offers,reminders=excluded.reminders,updated_at=now(),
      reminders_since=CASE WHEN NOT excluded.reminders THEN NULL
        WHEN c.reminders AND c.verified_address=excluded.verified_address THEN c.reminders_since ELSE now() END
    RETURNING user_id`,[req.user.id,d.offers,d.reminders]);
  if(!saved)return res.status(409).json({error:'Check your account or unsubscribe status.'});
  res.json(await choiceRead(req.user.id));
}));
