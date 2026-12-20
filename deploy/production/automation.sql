BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
CREATE TABLE IF NOT EXISTS dakiya_mail_choices(
 user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 verified_address text NOT NULL,
 offers boolean NOT NULL DEFAULT false,
 reminders boolean NOT NULL DEFAULT false,
 reminders_since timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS dakiya_recoveries(
 user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 payment_id uuid NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
 claimed_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'claimed' CHECK (state IN ('claimed','queued','failed','skipped'))
);
CREATE INDEX IF NOT EXISTS dakiya_reminder_window ON dakiya_mail_choices(reminders_since) WHERE reminders;
CREATE INDEX IF NOT EXISTS dakiya_payments_recent ON payments(user_id,created_at DESC);
COMMIT;
