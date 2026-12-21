BEGIN;
SET LOCAL lock_timeout='4s';
CREATE TABLE IF NOT EXISTS dk_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  proof text UNIQUE NOT NULL CHECK(length(proof)<=200),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','revise')),
  submitted timestamptz NOT NULL DEFAULT now(),
  reviewed timestamptz, reviewer uuid REFERENCES users(id) ON DELETE SET NULL,
  note varchar(180) NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS dk_story_pending ON dk_stories(submitted) WHERE state='pending';
CREATE UNIQUE INDEX IF NOT EXISTS dk_story_proof ON dk_stories
  (split_part(proof,'/',3), (substring(rtrim(proof,'/') from '[0-9]+$')));
CREATE TABLE IF NOT EXISTS dk_story_notices (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  address text UNIQUE NOT NULL, claimed_at timestamptz DEFAULT now(),
  state text NOT NULL DEFAULT 'claimed'
);
CREATE TABLE IF NOT EXISTS dk_reset_passes (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  digest text NOT NULL, expires timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS dk_google_identity ON users(google_sub) WHERE google_sub IS NOT NULL AND google_sub<>'';
COMMIT;
