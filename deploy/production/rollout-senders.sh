#!/usr/bin/env bash
# One-time upgrade from the Dakiya story reward release on Hostinger.
set -Eeuo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd /opt/dakiya
test "$(id -u)" = 0 || { echo 'Use the VPS root terminal'; exit 1; }
test -f .env && test -f docker-compose.yml || exit 1
exec 9>/run/lock/dakiya-login.lock
flock -n 9 || { echo 'Deployment already running'; exit 1; }
files=(api/src/lib/sysmail.js api/src/lib/lifecycle.js api/src/lib/newsletter.js api/src/routes/newsletter.js api/src/routes/webhooks.js api/src/worker.js web/app/dashboard/billing/EmailPreferences.jsx)
policy=api/src/lib/sender-policy.mjs
monitor=/usr/local/sbin/dakiya-sender-health
cron=/etc/cron.d/dakiya-sender-health
for f in "$policy" "$monitor" "$cron"; do test ! -e "$f"; done
systemctl is-active --quiet cron
ts=$(date -u +%Y%m%dT%H%M%SZ)
umask 077
backup=$(mktemp -d "/root/dakiya-senders-$ts.XXXXXX")
stage=$(mktemp -d /opt/dakiya-login.XXXXXX)
log=$backup/build.log
echo "Backup and log in $backup"
switched=0
finish(){
  rc=$?
  trap - EXIT INT TERM HUP
  set +e
  if ((rc!=0)); then
    echo "DEPLOY FAILED - step $step"
    if ((switched)); then
      echo 'Restoring previous release'
      rm -f "$policy" "$cron" "$monitor"
      if docker tag "dakiya-worker:before-$ts" dakiya-worker:latest && tar -xzf "$backup/source.tgz" &&
         docker tag "dakiya-api:before-$ts" dakiya-api:latest &&
         docker tag "dakiya-web:before-$ts" dakiya-web:latest &&
         docker compose up -d --no-deps --no-build --force-recreate api web worker >>"$log" 2>&1
      then echo 'Previous release restored'; else echo 'ROLLBACK FAILED - check server'; fi
    else echo 'Live release unchanged'; fi
  fi
  rm -rf -- "$stage"
  exit "$rc"
}
step=backup
trap finish EXIT
trap 'exit 130' INT TERM HUP
tar -czf "$backup/source.tgz" "${files[@]}"
tar -tzf "$backup/source.tgz" >/dev/null
for svc in api web worker; do
  docker tag "$(docker inspect -f '{{.Image}}' "dakiya-$svc-1")" "dakiya-$svc:before-$ts"
done
docker compose exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' >"$backup/database.dump"
test -s "$backup/database.dump"
step=integration
echo '1/4 Checking email policy'
umask 022
cp -a web "$stage/"
mkdir -p "$stage/api/src/routes" "$stage/api/src/lib"
cp -a --parents "${files[@]}" "$stage/"
python3 "$here/sender-install.py" "$stage" >>"$log" 2>&1
step=api
echo '2/4 Testing API'
for svc in api worker;do
  printf 'FROM dakiya-%s:before-%s\nCOPY src/ /app/src/\nRUN node --check src/worker.js\n' "$svc" "$ts" |
    docker build --pull=false -t "dakiya-$svc:login-$ts" -f - "$stage/api" >>"$log" 2>&1
  docker run --rm --network none --env-file .env "dakiya-$svc:login-$ts" node --input-type=module -e "import './src/lib/lifecycle.js';import './src/routes/webhooks.js';process.exit(0)" >>"$log" 2>&1
done
step=web
echo '3/4 Building web and checking routes'
docker build --build-arg NEXT_PUBLIC_APP_NAME="$(docker exec dakiya-api-1 printenv APP_NAME)" -t "dakiya-web:login-$ts" "$stage/web" >>"$log" 2>&1
step=routes
NEW_WEB="dakiya-web:login-$ts" PREVIOUS_WEB=dakiya-web-1 REPORT="$backup/routes" bash "$here/check-build.sh" >>"$log" 2>&1
tar --compare -zf "$backup/source.tgz" >>"$log" 2>&1
step=switch
echo '4/4 Switching API and web'
switched=1
cp "$stage/$policy" "$policy"
for f in "${files[@]}"; do cp -a "$stage/$f" "$f"; done
for svc in api web worker; do docker tag "dakiya-$svc:login-$ts" "dakiya-$svc:latest"; done
docker compose up -d --no-deps --no-build --force-recreate api web worker >>"$log" 2>&1
step=health
for i in {1..15}; do
  if curl -fsS --max-time 5 https://app.dakiya.io/api/auth/options 2>/dev/null |
    python3 -c 'import json,sys;sys.exit(json.load(sys.stdin).get("google") is not True)' 2>/dev/null &&
    curl -fsS --max-time 5 -o /dev/null https://app.dakiya.io/login 2>/dev/null &&
    curl -fsS --max-time 5 -o /dev/null https://app.dakiya.io/dashboard 2>/dev/null
  then
    test "$(docker compose ps --status running --services|grep -Ec '^(web|api|worker)$')" = 3
    step=monitor
    install -m 700 "$here/sender-health.sh" "$monitor"
    "$monitor" >>"$log" 2>&1
    echo "17 * * * * root $monitor" > "$stage/cron"
    install -m 644 "$stage/cron" "$cron"
    switched=0
    echo 'SENDERS_OK'
    exit 0
  fi
  sleep 2
done
exit 1
