-- Preserve purchased and pending plan IDs. Only change availability for new checkouts.
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '30s';
LOCK TABLE plans IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE new_rates (
  id text PRIMARY KEY, family text, price_usd numeric(10,2), monthly_emails int,
  max_domains int, max_contacts int, sort int
) ON COMMIT DROP;
INSERT INTO new_rates VALUES
  ('pro-v4-50k',    'pro',    17.00,   50000,   5,   2500, 10),
  ('pro-v4-100k',   'pro',    29.75,  100000,  10,   5000, 11),
  ('scale-v4-100k', 'scale',  76.50,  100000,  20,  10000, 20),
  ('scale-v4-200k', 'scale', 136.00,  200000,  50,  20000, 21),
  ('scale-v4-500k', 'scale', 297.50,  500000, 100,  40000, 22),
  ('scale-v4-1m',   'scale', 552.50, 1000000, 200, 100000, 23),
  ('scale-v4-1500k','scale', 701.25, 1500000, 300, 150000, 24),
  ('scale-v4-2500k','scale', 977.50, 2500000, 500, 250000, 25);
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM plans WHERE id='free' AND active AND price_usd=0 AND monthly_emails=1000)
    OR NOT EXISTS (SELECT 1 FROM plans WHERE id='starter' AND active AND price_usd=5
                   AND monthly_emails=12000 AND bonus_emails=2000)
    OR (SELECT count(*) FROM plans WHERE id IN ('pro','pro-100k','pro-200k','scale','scale-500k','scale-1m')) <> 6
  THEN RAISE EXCEPTION 'Unexpected base plans'; END IF;
  IF EXISTS (SELECT 1 FROM plans p JOIN new_rates n USING(id)
    WHERE (p.price_usd,p.family,p.monthly_emails,p.max_domains,p.max_contacts,p.daily_emails,p.bonus_emails,p.sort)
      IS DISTINCT FROM (n.price_usd,n.family,n.monthly_emails,n.max_domains,n.max_contacts,0,0,n.sort))
  THEN RAISE EXCEPTION 'New plan ID already used with different terms'; END IF;
END $guard$;
INSERT INTO plans(id,name,price_usd,monthly_emails,daily_emails,max_domains,max_contacts,description,sort,active,family,bonus_emails)
SELECT id,initcap(family),price_usd,monthly_emails,0,max_domains,max_contacts,
 CASE WHEN family='pro' THEN 'For growing lists and regular campaigns.'
 ELSE 'For larger audiences across multiple domains.' END,sort,true,family,0
FROM new_rates ON CONFLICT(id) DO UPDATE SET active=true WHERE NOT plans.active;
UPDATE plans SET active=false WHERE active AND id IN ('pro','pro-100k','pro-200k','scale','scale-500k','scale-1m');
DO $guard$
BEGIN
 IF (SELECT count(*) FROM plans WHERE active)<>10 OR (SELECT count(*) FROM plans p JOIN new_rates n USING(id) WHERE p.active)<>8
 THEN RAISE EXCEPTION 'Review additional active plans'; END IF;
END $guard$;
COMMIT;
