r.post('/auth/reset/verify', limiter, accountLimiter('email'), wrap(async (req,res)=>{
  const d=creds.pick({email:true}).extend({code}).parse(req.body);
  const u=await one('SELECT id,password_hash FROM users WHERE email=$1',[d.email]);
  if(!u)throw new HttpError(422,'That code is not right. Check the email and try again.','code_wrong');
  await useCode(u.id,'reset',d.code);
  const grant=randomToken(32);
  await run(`INSERT INTO dk_reset_passes(user_id,digest,expires) VALUES($1,$2,now()+interval '5 minutes')
    ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,expires=excluded.expires`,
    [u.id,sha256(grant+':'+u.password_hash)]);
  return res.set('Cache-Control','no-store').json({grant});
}));

r.post('/auth/reset', limiter, accountLimiter('email'), wrap(async (req,res)=>{
  const d=creds.pick({email:true,password:true}).extend({grant:z.string().length(43),confirm:z.string()}).parse(req.body);
  if(d.confirm!==d.password)throw new HttpError(422,'Passwords must match.','password_mismatch');
  const expired=()=>new HttpError(422,'Verification expired. Please request a new code.','reset_expired');
  const u=await one('SELECT id,password_hash FROM users WHERE email=$1',[d.email]);
  if(!u)throw expired();
  const proof=sha256(d.grant+':'+u.password_hash);
  if(!await one('SELECT 1 FROM dk_reset_passes WHERE user_id=$1 AND digest=$2 AND expires>now()',[u.id,proof]))throw expired();
  const ok=await one(`WITH used AS (DELETE FROM dk_reset_passes WHERE user_id=$1 AND digest=$2 AND expires>now() RETURNING user_id)
    UPDATE users SET password_hash=$3,email_verified=true FROM used WHERE users.id=used.user_id AND users.password_hash IS NOT DISTINCT FROM $4 RETURNING users.id`,
    [u.id,proof,await hashPassword(d.password),u.password_hash]);
  if(!ok)throw expired();
  await forgetDevices(u.id);
  await trustDevice(req,res,u.id);
  await recordLogin(req,u.id,'password_reset');
  await setSession(req,res,u.id);
  await securityMail(req,u.id,'reset');
  res.json({ok:true});
}));
