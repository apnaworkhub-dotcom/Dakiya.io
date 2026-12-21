#!/bin/bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd /opt/dakiya
exec 9>/run/lock/dakiya-login.lock
flock -n 9
umask 077
b=$(mktemp -d /root/dk-context.XXXXXXXX)
echo "Private backup $b"
files=(api/package.json api/src/lib/security.js api/src/routes/auth.js)
new=(api/src/lib/login-context.mjs api/src/lib/city.mmdb)
for f in "${new[@]}";do test ! -e "$f";done
tar czf "$b/source.tgz" "${files[@]}"
tag=${b##*/}
docker tag "$(docker inspect -f '{{.Image}}' dakiya-api-1)" "dakiya-api:$tag"
changed=0
restore(){
  if ((changed));then
    tar xzf "$b/source.tgz"
    rm -f "${new[@]}"
    docker tag "dakiya-api:$tag" dakiya-api:latest
    docker compose up -d --no-deps --no-build api
    echo RESTORED
  fi
}
trap restore EXIT
trap 'exit 130' INT TERM HUP
umask 022
mkdir "$b/build"
cp --parents "${files[@]}" "$b/build/"
dir=$b/build/api
cp "$here/login-context.mjs" "$dir/src/lib/"
echo "a7403d07372b8165fa2012ad9fb8ef6aea0b4a1e  $1" | sha1sum -c -
cp "$1" "$dir/src/lib/city.mmdb"
chmod 644 "$dir/src/lib/"{login-context.mjs,city.mmdb}
python3 - "$dir" <<'PY'
from pathlib import Path
import json,sys
d=Path(sys.argv[1])
p=d/'package.json'
pkg=json.loads(p.read_text())
pkg['dependencies']['maxmind']='4.3.24'
p.write_text(json.dumps(pkg,indent=2)+'\n')
p=d/'src/lib/security.js'
s=p.read_text()
a=s.index("let place=")
b=s.index('const heading=',a)
s=s[:a]+"const place=locationFor(ip);\n    "+s[b:]
s=s.replace("import geo from 'geoip-lite';","import {locationFor,browserFor} from './login-context.mjs';").replace("device(req.headers['user-agent'])","browserFor(req.headers)")
s=s.replace("heading,paragraphs}),","""heading,paragraphs,note:'Approximate IP location by <a href="https://db-ip.com">DB-IP</a> and GeoLite. Mobile networks and VPNs can show a nearby city.'}),""").replace("[heading,...paragraphs]","[heading,...paragraphs,'IP location by DB-IP (https://db-ip.com) and GeoLite. Mobile networks and VPNs can show a nearby city.']")
assert 'browserFor(req.headers)' in s and 'DB-IP' in s and 'IP address ·' not in s
p.write_text(s)
p=d/'src/routes/auth.js'
s=p.read_text()
old="device: device(req.headers['user-agent']), ip: clientIp(req)"
assert s.count(old)==1
p.write_text("import {browserFor} from '../lib/login-context.mjs';\n"+s.replace(old,'device: browserFor(req.headers)'))
PY
echo Building
printf 'FROM dakiya-api:%s\nUSER root\nCOPY package.json ./\nRUN npm install --ignore-scripts --omit=dev --no-audit --no-fund\nCOPY src/ ./src/\nUSER node\n' "$tag" | docker build --pull=false -t "dakiya-api:new-$tag" -f - "$dir" >"$b/log" 2>&1
docker run --rm --network none --env-file .env "dakiya-api:new-$tag" node --input-type=module -e "
import './src/routes/auth.js';
import {browserFor as f,locationFor as loc} from './src/lib/login-context.mjs';
import assert from 'node:assert/strict';
assert.equal(f({'user-agent':'Linux Android Chrome/123'}),'Chrome on Android');
assert.equal(f({'user-agent':'X11 Linux Chrome/159'}),'Chrome');
assert.equal(f({'user-agent':'Linux Chrome/159','sec-ch-ua-platform':'Android'}),'Chrome on Android');
assert.equal(f({'user-agent':'iPhone CriOS/15'}),'Chrome on iPhone');
assert.equal(loc('127.0.0.1'),'Unavailable');
assert(loc('8.8.8.8').includes('United States'));
console.log('Context tests passed');process.exit()" >>"$b/log" 2>&1
tar --compare -zf "$b/source.tgz"
changed=1
for f in "${files[@]}" "${new[@]}";do cp "$b/build/$f" "$f";done
docker tag "dakiya-api:new-$tag" dakiya-api:latest
docker compose up -d --no-deps --no-build api >>"$b/log" 2>&1
for i in {1..25};do
 if curl -fsS https://app.dakiya.io/api/auth/options --max-time 5 2>/dev/null | grep -q '"google":true' && docker compose exec -T api node --input-type=module -e "import {one} from './src/db.js';await one('select 1');process.exit()" ;then
 changed=0
 echo CONTEXT_OK
 exit 0
 fi
 sleep 1
done
exit 1
