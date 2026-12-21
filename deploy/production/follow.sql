BEGIN;
SET LOCAL lock_timeout='4s';
ALTER TABLE dk_stories ADD COLUMN IF NOT EXISTS x_handle varchar(15),
 ADD COLUMN IF NOT EXISTS ig_handle varchar(30),
 ADD COLUMN IF NOT EXISTS follows_checked boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS tag_checked boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS dk_original_offer(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS dk_offer_version(version integer PRIMARY KEY);
DO $$
BEGIN
 IF NOT EXISTS(SELECT FROM dk_offer_version WHERE version=2) THEN
  INSERT INTO dk_original_offer SELECT id FROM users u WHERE u.role='user' AND
    (EXISTS(SELECT FROM dk_stories s WHERE s.user_id=u.id)
    OR EXISTS(SELECT FROM dk_story_notices n WHERE n.user_id=u.id)
    OR EXISTS(SELECT FROM emails e WHERE lower(e.to_addrs[1])=lower(u.email) AND
      e.subject IN ('Tag Dakiya and earn 3,000 free email sends','Share your Dakiya story for 3,000 bonus sends')))
    ON CONFLICT DO NOTHING;
  INSERT INTO dk_offer_version VALUES (2);
 END IF;
END $$;
COMMIT;
