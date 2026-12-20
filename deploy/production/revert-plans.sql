-- Restore the previous set of offers without deleting referenced plan rows.
BEGIN;
SET LOCAL lock_timeout = '4s';
LOCK TABLE plans IN SHARE ROW EXCLUSIVE MODE;
UPDATE plans SET active = false WHERE id IN ('pro-v4-50k','pro-v4-100k','scale-v4-100k','scale-v4-200k',
  'scale-v4-500k','scale-v4-1m','scale-v4-1500k','scale-v4-2500k');
UPDATE plans SET active = true WHERE id IN ('pro','pro-100k','pro-200k','scale','scale-500k','scale-1m');
COMMIT;
