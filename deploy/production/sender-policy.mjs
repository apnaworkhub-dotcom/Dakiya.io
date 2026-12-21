// First-party mail only. Application callers choose a purpose, never a From address.
const lanes={security:'security',welcome:'hello',account:'hello',offer:'offers',checkout:'offers',story:'offers',newsletter:'offers',preview:'offers'};
export function identity(kind){
  if(!Object.hasOwn(lanes,kind))throw Error('Unknown sender purpose');
  return lanes[kind]+'@dakiya.io';
}
export const opted=`SELECT DISTINCT lower(n.email) AS email FROM newsletter_subscribers n
  WHERE n.source IN ('website','dashboard')
  AND NOT EXISTS(SELECT FROM newsletter_optouts o WHERE lower(o.email)=lower(n.email))
  AND NOT EXISTS(SELECT FROM suppressions s WHERE lower(s.email)=lower(n.email))`;
export async function allowed(one,to,kind){
  if(identity(kind)!=='offers@dakiya.io')return true;
  const key=[to.toLowerCase()];
  if(kind==='preview')return !await one('SELECT 1 FROM suppressions WHERE lower(email)=$1',key);
  if(kind==='newsletter'||kind==='story')
    return Boolean(await one(opted+' AND lower(n.email)=$1',key));
  const flag=kind==='checkout'?'reminders':'offers';
  return Boolean(await one(`SELECT 1 FROM users u JOIN dakiya_mail_choices c ON u.id=c.user_id
    WHERE u.status='active' AND u.role='user' AND u.email_verified AND c.${flag}
    AND lower(u.email)=$1 AND c.verified_address=$1
    AND NOT EXISTS(SELECT FROM newsletter_optouts WHERE lower(email)=$1)
    AND NOT EXISTS(SELECT FROM suppressions WHERE lower(email)=$1)`,key));
}
