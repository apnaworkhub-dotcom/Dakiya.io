
const storyAudience=`FROM users u JOIN dakiya_mail_choices c ON c.user_id=u.id
 WHERE u.status='active' AND u.role='user' AND u.email_verified
 AND c.offers AND c.verified_address=lower(u.email)
 AND NOT EXISTS(SELECT FROM newsletter_optouts o WHERE lower(o.email)=lower(u.email))
 AND NOT EXISTS(SELECT FROM suppressions s WHERE lower(s.email)=lower(u.email))
 AND NOT EXISTS(SELECT FROM dk_stories s WHERE s.user_id=u.id)`;
async function sendStoryOffers(){
  const claims=await q(`INSERT INTO dk_story_notices(user_id,address)
    SELECT u.id,lower(u.email) ${storyAudience}
    AND NOT EXISTS(SELECT FROM dk_story_notices n WHERE n.user_id=u.id OR n.address=lower(u.email))
    ORDER BY u.created_at LIMIT 20 ON CONFLICT DO NOTHING RETURNING user_id,address`);
  for(const {user_id,address} of claims){
    let state='skipped';
    try{
      if(await one(`SELECT u.id ${storyAudience} AND u.id=$1 AND lower(u.email)=$2`,[user_id,address])){
        const ok=await enqueueLifecycle(address,'Share your Dakiya story for 3,000 bonus sends',{
          kind:'story',heading:'Get 3,000 extra email sends',
          copy:['Tell us what you built with Dakiya in an original public Instagram story or X post. Include your dashboard code and disclose the reward. Submit the link in your dashboard for review.'],
          cta:'Get my story code',unsub:unsubUrl(address),
          note:'One reward per verified account after approval. Daily limits apply. Following @dakiya_io is optional.'});
        state=ok?'queued':'failed';
      }
    }catch{state='failed'}
    await run('UPDATE dk_story_notices SET state=$2 WHERE user_id=$1',[user_id,state]);
  }
}
