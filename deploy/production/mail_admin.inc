// Only the authenticated, verified account owner may use the mailbox interface.
function mailboxAdmin(req,res,next){
  const u=req.user;
  if(u?.role==='admin' && u.status==='active' && u.email_verified===true)return next();
  return res.status(403).json({statusCode:403,name:'forbidden',message:'Administrator access required.'});
}
