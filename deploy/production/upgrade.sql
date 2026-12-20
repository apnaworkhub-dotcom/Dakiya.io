BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '30s';
CREATE TABLE IF NOT EXISTS dakiya_flags (
  mail_id uuid PRIMARY KEY REFERENCES mailbox_messages(id) ON DELETE CASCADE,
  starred boolean NOT NULL DEFAULT false,
  label varchar(45) NOT NULL DEFAULT '',
  wake_at timestamptz
);
CREATE INDEX IF NOT EXISTS dakiya_flags_wake ON dakiya_flags(wake_at) WHERE wake_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS dakiya_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
  rev int NOT NULL DEFAULT 1,
  updated timestamptz NOT NULL DEFAULT now(),
  body jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS dakiya_by_owner ON dakiya_drafts(owner,updated DESC);
COMMIT;
