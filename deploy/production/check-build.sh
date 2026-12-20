#!/usr/bin/env bash
set -Eeuo pipefail
: "${NEW_WEB:?Set NEW_WEB to the candidate web image}"
: "${PREVIOUS_WEB:?Set PREVIOUS_WEB to the running web container}"
: "${REPORT:?Set REPORT to a private check directory}"
here=$(cd "$(dirname "$0")" && pwd)
umask 077
mkdir -p "$REPORT"
candidate=$(docker run --rm -d --network none --cpus 0.6 --memory 512m "$NEW_WEB")
trap 'docker stop --time 5 "$candidate" >/dev/null || true' EXIT
for i in {1..30}; do
 if docker exec "$candidate" node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then break; fi
 sleep 1
done
docker exec -i "$PREVIOUS_WEB" node --input-type=module - original <"$here/probe.mjs" >"$REPORT/previous.txt"
docker exec -i "$candidate" node --input-type=module - candidate <"$here/probe.mjs" >"$REPORT/candidate.txt"
diff -u "$REPORT/previous.txt" "$REPORT/candidate.txt"
wc -l "$REPORT/candidate.txt"
echo 'ROUTES_MATCHED'
