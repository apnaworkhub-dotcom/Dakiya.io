#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
die(){ printf '%s\n' "$*" >&2; exit 1; }
mode=${1:---check}
if [[ "$mode" != --check ]]; then export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin; fi
case "$mode" in --check|--install|--update) ;; *) die 'Use --check, --install or --update' ;; esac
files=(package.json package-lock.json index.html dashboard.html mail.html server.mjs localize.mjs database.mjs platform.mjs mailbox.mjs demo.mjs network.mjs provider.mjs relay.mjs smtp.mjs stripe.mjs backup.mjs drizzle/*.sql)
for f in "${files[@]}" deploy/dakiya.service; do
  [[ -f "$f" && ! -L "$f" ]] || die "Missing or linked file $f"
done
command -v npm >/dev/null || die 'Install Node 24 with npm'
node -e 'if(process.versions.node.split(".")[0]!=="24")throw Error("Use Node 24.x")'
for f in *.mjs; do node --check "$f"; done
if [[ "$mode" == --check ]]; then
  if command -v systemd-analyze >/dev/null; then systemd-analyze verify deploy/dakiya.service; fi
  echo 'Source and runtime preflight passed. No service changes made.'
  exit 0
fi
[[ $EUID -eq 0 ]] || die 'Run install or update under sudo'
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[[ -d /run/systemd/system && $(node -p 'process.versions.node.split(".")[0]') == 24 ]] || die 'Use a systemd VPS with system-wide Node 24'
base=/opt/dakiya
unit=/etc/systemd/system/dakiya.service
if [[ "$mode" == --install ]]; then
  [[ ! -e "$base" && ! -e "$unit" && ! -e /var/lib/dakiya && ! -e /etc/dakiya && ! -e "$unit.d" ]] || die 'Existing installation found. Inspect before updating.'
  if id dakiya >/dev/null 2>&1 || getent group dakiya >/dev/null; then die 'Account or group dakiya already in use'; fi
  node -e 'const s=require("node:net").createServer();s.listen(3000,"127.0.0.1",()=>s.close())'
else
  [[ -L "$base/current" && -f "$base/managed-v1" && -f "$unit" ]] || die 'Managed installation not found'
  old=$(readlink -f "$base/current")
  [[ "$old" == "$base"/releases/* ]] || die 'Unexpected release path'
fi
tmp=$(mktemp -d /var/tmp/dakiya-build.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/drizzle"
for f in "${files[@]}"; do install -m 0644 "$f" "$tmp/$f"; done
# Use an isolated build identity without access to the application database.
chown -R nobody:nogroup "$tmp"
(cd "$tmp"; runuser -u nobody -- env -i PATH="$PATH" HOME="$tmp" npm ci --omit=dev --ignore-scripts --no-audit --no-fund --cache="$tmp/.npm")
(cd "$tmp"; runuser -u nobody -- env -i PATH="$PATH" HOME="$tmp" node --input-type=module -e 'import "./server.mjs"; import {database} from "./database.mjs";database().db.close()')
rm -rf -- "$tmp/.npm"
chown -R root:root "$tmp"
chmod -R u=rwX,go=rX "$tmp"
if [[ "$mode" == --install ]]; then
  useradd --system --user-group --home-dir /var/lib/dakiya --no-create-home --shell /usr/sbin/nologin dakiya
  install -d -m 0755 "$base/releases"
  install -d -m 0750 -o root -g dakiya /etc/dakiya
  install -m 0644 deploy/dakiya.service "$unit"
  touch "$base/managed-v1"
  systemctl daemon-reload
fi
release="$base/releases/$(date -u +%Y%m%dT%H%M%SZ)-$$"
mv -T "$tmp" "$release"
ln -s "$release" "$base/.next-$$"
mv -Tf "$base/.next-$$" "$base/current"
if [[ "$mode" == --install ]]; then
  systemctl enable --now dakiya
else
  printf 'Previous release %s\n' "$old"
  systemctl restart dakiya
fi
sleep 3
systemctl is-active --quiet dakiya || die 'Startup failed. Review journalctl -u dakiya and recovery notes.'
if [[ "$mode" == --install ]]; then
  curl --noproxy '*' -fsS --max-time 5 http://127.0.0.1:3000/mail/api/list >/dev/null
  echo 'Private demo ready. Use an SSH tunnel. Public access, mail and charges are disabled.'
else
  echo 'Service restarted. Verify readiness and mail queue before resuming traffic.'
fi
