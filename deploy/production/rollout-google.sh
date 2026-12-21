#!/usr/bin/env bash
# One-time upgrade from the Dakiya password-screening release on Hostinger.
set -Eeuo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd /opt/dakiya
test "$(id -u)" = 0 || { echo 'Use the VPS root terminal'; exit 1; }
test -f .env && test -f docker-compose.yml || exit 1
exec 9>/run/lock/dakiya-login.lock
flock -n 9 || { echo 'Deployment already running'; exit 1; }
new=web/components/useLoginReturn.js
if test -e "$new"; then echo 'STOP - login patch already present. Check active release.'; exit 1; fi
files=(api/src/routes/auth.js web/lib/api.js web/components/AuthPanel.js)
ts=$(date -u +%Y%m%dT%H%M%SZ)
umask 077
backup=$(mktemp -d "/root/dakiya-login-$ts.XXXXXX")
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
      if tar -xzf "$backup/source.tgz" && rm -f "$new" &&
         docker tag "dakiya-api:before-$ts" dakiya-api:latest &&
         docker tag "dakiya-web:before-$ts" dakiya-web:latest &&
         docker compose up -d --no-deps --no-build --force-recreate api web >>"$log" 2>&1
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
for svc in api web; do
  docker tag "$(docker inspect -f '{{.Image}}' "dakiya-$svc-1")" "dakiya-$svc:before-$ts"
done
step=integration
echo '1/4 Checking login patch'
umask 022
cp -a web "$stage/"
mkdir -p "$stage/api/src/routes"
cp -a api/src/routes/auth.js "$stage/api/src/routes/"
python3 "$here/google_return.py" "$stage" >>"$log" 2>&1
step=api
echo '2/4 Testing API'
printf 'FROM dakiya-api:before-%s\nCOPY src/routes/auth.js /app/src/routes/auth.js\n' "$ts" |
  docker build --pull=false -t "dakiya-api:login-$ts" -f - "$stage/api" >>"$log" 2>&1
docker run --rm --network none --env-file .env "dakiya-api:login-$ts" node --input-type=module -e "import './src/routes/auth.js';process.exit(0)" >>"$log" 2>&1
docker run --rm --network none -v "$here:/tests:ro" "dakiya-api:login-$ts" node /tests/google-return.test.mjs >>"$log" 2>&1
step=web
echo '3/4 Building web and checking routes'
docker build --build-arg NEXT_PUBLIC_APP_NAME="$(docker exec dakiya-api-1 printenv APP_NAME)" -t "dakiya-web:login-$ts" "$stage/web" >>"$log" 2>&1
step=routes
NEW_WEB="dakiya-web:login-$ts" PREVIOUS_WEB=dakiya-web-1 REPORT="$backup/routes" bash "$here/check-build.sh" >>"$log" 2>&1
tar --compare -zf "$backup/source.tgz" >>"$log" 2>&1
step=switch
echo '4/4 Switching API and web'
switched=1
for f in "${files[@]}" "$new"; do cp -a "$stage/$f" "$f"; done
for svc in api web; do docker tag "dakiya-$svc:login-$ts" "dakiya-$svc:latest"; done
docker compose up -d --no-deps --no-build --force-recreate api web >>"$log" 2>&1
step=health
for i in {1..15}; do
  if curl -fsS --max-time 5 https://app.dakiya.io/api/auth/options 2>/dev/null |
    python3 -c 'import json,sys;sys.exit(json.load(sys.stdin).get("google") is not True)' 2>/dev/null &&
    curl -fsS --max-time 5 -o /dev/null https://app.dakiya.io/login 2>/dev/null &&
    curl -fsS --max-time 5 -o /dev/null https://app.dakiya.io/dashboard 2>/dev/null
  then
    switched=0
    echo 'DEPLOY OK - test Google sign-in now'
    exit 0
  fi
  sleep 2
done
exit 1
