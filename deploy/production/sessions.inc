import {randomBytes as sessionBytes} from 'node:crypto';
const BINDING='__Host-dk-device';
const sessionOptions={httpOnly:true,secure:true,sameSite:'lax',path:'/'};
export async function setSession(req,res,userId,{remember=true}={}){
  const {pv,role}=await one('SELECT left(md5(password_hash), 12) AS pv, role FROM users WHERE id = $1',[userId]);
  const options={...sessionOptions,...(remember?{maxAge:SESSION_DAYS*86400000}:{})};
  const proof=sessionBytes(32).toString('hex');
  const token=jwt.sign({uid:userId,net:netKey(clientIp(req)),pv,
    ...(role==='user'&&remember?{device:sha256(proof)}:{})},config.secret,
    {algorithm:'HS256',jwtid:sessionBytes(24).toString('hex'),expiresIn:remember?SESSION_DAYS+'d':'12h'});
  if(role==='user'&&remember)res.cookie(BINDING,proof,options);
  else res.clearCookie(BINDING,sessionOptions);
  res.cookie(COOKIE,token,options);
}
export async function endSession(req,res){
  const token=req.cookies?.[COOKIE];
  let claims;
  if(token)try{claims=jwt.verify(token,config.secret,{algorithms:['HS256']})}catch{}
  if(claims?.uid && Number.isFinite(claims.exp)){
    await run('INSERT INTO dk_logged_out(digest,expires_at) VALUES ($1,to_timestamp($2)) ON CONFLICT DO NOTHING',[sha256(token),claims.exp]);
    await run('DELETE FROM dk_logged_out WHERE expires_at<=now()');
  }
  res.clearCookie(BINDING,sessionOptions);
  res.clearCookie('gst',{path:'/'});
  clearSession(res);
}
async function checkSession(req,user,payload,token){
  if(await one('SELECT 1 FROM dk_logged_out WHERE digest=$1',[sha256(token)]))
    throw new HttpError(401,'Sign in again.','unauthorized');
  if(user.role==='user'&&payload.device){
    const proof=req.cookies?.[BINDING];
    if(!proof||sha256(proof)!==payload.device)throw new HttpError(401,'Sign in again.','unauthorized');
  }else if(config.ipLock&&payload.net!==netKey(clientIp(req))){
    throw new HttpError(401,'Your network changed. Sign in again.','network_changed');
  }
}
