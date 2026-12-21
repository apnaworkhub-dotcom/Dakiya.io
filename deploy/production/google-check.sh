#!/usr/bin/env bash
# Dakiya Hostinger API only. Fixed stage labels, no user data or token logging.
set -Eeuo pipefail
cd /opt/dakiya
exec 9>/run/lock/dakiya-login.lock
flock -n 9 || { echo 'Deployment already running'; exit 1; }
f=api/src/routes/auth.js
if ! grep -q 'DK_GOOGLE_CHECK' "$f"; then
  test -f .env && test -f docker-compose.yml && test "$(id -u)" = 0 || exit 1
  umask 077
  b=$(mktemp -d /root/dakiya-check.XXXXXXXX)
  tag=${b##*/}
  echo "Private backup $b"
  cp -a "$f" "$b/original.js"
  docker tag "$(docker inspect -f '{{.Image}}' dakiya-api-1)" "dakiya-api:$tag"
  changed=0
  finish(){
    rc=$?
    trap - EXIT HUP INT TERM
    if ((changed)); then
      echo 'Restoring prior API'
      cp -a "$b/original.js" "$f"
      docker tag "dakiya-api:$tag" dakiya-api:latest
      docker compose up -d --no-deps --no-build --force-recreate api >>"$b/log" 2>&1
    fi
    if ((rc)); then echo "CHECK SETUP FAILED - $step"; fi
    exit "$rc"
  }
  step=prepare
  trap finish EXIT
  trap 'exit 130' INT TERM HUP
  mkdir "$b/build"
  python3 - "$f" "$b/build/auth.js" <<'PY'
import re,sys
from pathlib import Path
s=Path(sys.argv[1]).read_text()
i=s.index("r.get('/auth/google/callback'")
j=s.index("backToLogin(res, 'google_failed')",s.index("console.error('google sign-in'",i))
body=s[i:j]
def before(anchor,label):
    global body
    if body.count(anchor)!=1:raise SystemExit("Unexpected callback layout at "+label)
    body=body.replace(anchor,"dkStage='"+label+"';\n    "+anchor)
start=body.index('{',body.index('=>'))+1
body=body[:start]+"""
  let dkStage='state';
  const dkStop=(dest,reason,detail='')=>{
    console.warn('DK_GOOGLE_CHECK '+dkStage+detail);
    return backToLogin(dest,reason);
  };
  """+body[start:]
body=body.replace('backToLogin(res,','dkStop(res,')
before("const tr = await fetch(","exchange")
body=re.sub(r"if\s*\(!tr\.ok\s*\|\|\s*!tok\.id_token\)\s*return dkStop\(res,\s*'google_failed'\);","""if (!tr.ok || !tok.id_token) {
      const known=['invalid_client','invalid_grant','redirect_uri_mismatch','invalid_request','unauthorized_client','access_denied'];
      return dkStop(res,'google_failed','_'+(known.includes(tok?.error)?tok.error:'other'));
    }""",body)
if "const known=" not in body:raise SystemExit('Unexpected token response guard')
before('const ticket=await new OAuth2Client()', 'verify')
before("let u = await one('SELECT id,role,email_verified,status,google_sub", 'account')
before("let kind = 'google';",'link')
before("const general = await getSetting(", 'registration')
before('await trustDevice(req, res, u.id);','device')
before('await recordLogin(req, u.id, kind);','record')
before('await setSession(req, res, u.id);','session')
before("await securityMail(req,u.id,'google');",'alert')
body=body.replace("res.redirect(303, '/dashboard?signin=google');","(console.info('DK_GOOGLE_CHECK redirected'),res.redirect(303, '/dashboard?signin=google'));")
body=body.replace("console.error('google sign-in', e.message);","""const allowed=['23505','23502','23503','23514','42703','42P01','ETIMEDOUT','ECONNRESET','ENOTFOUND','EAI_AGAIN'];
    const dkCause=e?.cause?.code||e?.code;
    console.error('DK_GOOGLE_CHECK '+dkStage+'_'+(allowed.includes(dkCause)?dkCause:'exception'));""")
if 'const dkCause=' not in body:raise SystemExit('Unexpected error handler')
Path(sys.argv[2]).write_text(s[:i]+body+s[j:])
PY
  chmod 644 "$b/build/auth.js"
  step=build
  printf 'FROM dakiya-api:%s\nCOPY auth.js /app/src/routes/auth.js\n' "$tag" |
    docker build --pull=false -t "dakiya-api:check-$tag" -f - "$b/build" >"$b/log" 2>&1
  docker run --rm --network none --env-file .env "dakiya-api:check-$tag" node --input-type=module -e "import './src/routes/auth.js';process.exit(0)" >>"$b/log" 2>&1
  cmp -s "$b/original.js" "$f"
  step=switch
  changed=1
  cp "$b/build/auth.js" "$f"
  docker tag "dakiya-api:check-$tag" dakiya-api:latest
  docker compose up -d --no-deps --no-build --force-recreate api >>"$b/log" 2>&1
  step=health
  for i in {1..15};do
    if curl -fsS --max-time 5 https://app.dakiya.io/api/auth/options 2>/dev/null | grep -q '"google":true';then changed=0;break;fi
    sleep 2
  done
  if ((changed)); then exit 1; fi
fi
since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
echo 'READY - try Google sign-in in another tab within 3 minutes'
for i in {1..60}; do
  result=$(docker logs --since "$since" dakiya-api-1 2>&1 | grep -oE 'DK_GOOGLE_CHECK [a-zA-Z0-9_]+' | tail -1 || true)
  if [[ -n "$result" ]];then echo "$result"; exit 0; fi
  sleep 3
done
echo 'No diagnostic in this window'
