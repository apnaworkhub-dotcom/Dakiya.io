
const storyAudience=`FROM users u JOIN dakiya_mail_choices c ON c.user_id=u.id
 WHERE u.status='active' AND u.role='user' AND u.email_verified
 AND NOT EXISTS(SELECT FROM dk_original_offer o WHERE o.user_id=u.id) AND c.offers AND c.verified_address=lower(u.email)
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
          copy:['First follow both @dakiya_io on X and @dakiya.io on Instagram. Then share your original public Instagram story tagging @dakiya.io or X post tagging @dakiya_io. Include your dashboard story code and disclose the reward. DM the tagged account your registered email privately. Submit both handles and the post link in your dashboard.'],
          cta:'Get my story code',unsub:unsubUrl(address),
          note:'One reward per verified account after approval. Daily limits apply. We check both follows and the tag before approval. Never share a password or OTP.'});
        state=ok?'queued':'failed';
      }
    }catch{state='failed'}
    await run('UPDATE dk_story_notices SET state=$2 WHERE user_id=$1',[user_id,state]);
  }
}
