#!/bin/bash
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin
cd /opt/dakiya
umask 077
tmp=$(mktemp /root/.sender-health.XXXXXX)
trap 'rm -f "$tmp"' EXIT
{
date -u
for pair in bounces:spf1 dk1._domainkey:DKIM1 _dmarc:DMARC1;do
  if dig +time=4 +tries=2 +short TXT "${pair%:*}.dakiya.io" | grep -i "v=${pair#*:}" >/dev/null;then echo "$pair present";else echo "$pair CHECK";fi
done
docker compose exec -T postgres sh -c 'psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$POSTGRES_DB"' <<'SQL'
SELECT substring(lower(from_addr) from '(security|hello|offers)@dakiya[.]io'),status,count(*)
FROM emails WHERE is_system AND created_at>=now()-interval '24 hours'
AND lower(from_addr) ~ '(security|hello|offers)@dakiya[.]io>?$' GROUP BY 1,2 ORDER BY 1,2;
SQL
} > "$tmp"
mv "$tmp" /root/dakiya-sender-health.txt
