CREATE TABLE IF NOT EXISTS dk_logged_out (
  digest text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS dk_logged_out_expiry ON dk_logged_out(expires_at);
