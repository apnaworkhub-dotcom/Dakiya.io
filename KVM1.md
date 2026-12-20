# Dakiya on Hostinger KVM 1

## Private Docker staging on an existing VPS

Use the Docker option on a VPS that already has a production website. Keep the production checkout, reverse proxy and databases separate. The following commands assume Docker Engine 28+ with the Compose plugin, a free local port 3000 and an account allowed to manage Docker. Check the expected Git commit first. Use synthetic data only. This project is a single-user demo for a trusted host. Anyone able to access this server's loopback interface can use it.

```bash
git clone https://github.com/apnaworkhub-dotcom/Dakiya.io.git /opt/dakiya-staging
cd /opt/dakiya-staging
git rev-parse HEAD
docker compose -f compose.staging.yaml config --quiet
docker compose -f compose.staging.yaml up -d --build --wait --wait-timeout 90
docker compose -f compose.staging.yaml ps
curl --noproxy '*' -fsS http://127.0.0.1:3000/mail/api/list >/dev/null
```

On the client device, open an SSH tunnel using an existing SSH account and the VPS hostname or IP from Hostinger.

```bash
ssh -N -L 127.0.0.1:3000:127.0.0.1:3000 YOUR_SSH_USER@YOUR_VPS_HOST
```

Keep the tunnel open and visit [Home](http://127.0.0.1:3000/), [Dashboard](http://127.0.0.1:3000/dashboard) and [Mail](http://127.0.0.1:3000/mail) on the same device. A mobile SSH app can use the same local port forwarding settings. Use the numeric loopback address for the browser URL. Links to external account and policy pages can still open the live website.

The container has its own SQLite volume, CPU and memory limits. No production secrets, SMTP, delivery or Stripe configuration is used. Never connect this demo to a public hostname or production network. For updates, review the new commit in the staging checkout, then use git pull --ff-only and repeat the Compose checks and build. Stop with docker compose -f compose.staging.yaml stop from that checkout. Keep the named volume to preserve test data.

## Standalone systemd alternative

The following steps target a fresh Ubuntu 24.04 LTS VPS with systemd. Run one Node 24 process with a local SQLite disk. The service limits the Node heap to 512 MB and the systemd control group to 1 GB. This is a starting configuration. Measure peak memory, disk use, database latency and the queue before taking paying customers.

## Private first run

1. Take a VPS snapshot and preserve SSH access. Start with TCP 22 restricted to your administration network. Keep ports 3000 and 2465 private.
2. Install Git, curl, CA certificates, Python 3 and OpenSSL. Install system-wide Node.js 24.x with npm under /usr/bin or /usr/local/bin. Follow the [NodeSource Debian and Ubuntu guide](https://github.com/nodesource/distributions/blob/master/DEV_README.md) if needed. Check the release and package source before installing. A shell-only Node version manager will not be visible to the service.
3. As an ordinary sudo-capable account, clone the public repository, review the selected revision, then run the following commands.

```bash
sudo apt-get update
sudo apt-get install -y git curl ca-certificates openssl python3
node --version
npm --version
git clone https://github.com/apnaworkhub-dotcom/Dakiya.io.git dakiya
cd dakiya
git rev-parse HEAD
bash deploy/install-kvm1.sh --check
npm ci --ignore-scripts
npm test
npm run check:release
npm audit --audit-level=low
sudo bash deploy/install-kvm1.sh --install
sudo systemctl status dakiya --no-pager
```

The initial check:release test uses port 3000 on loopback and a temporary directory. Run it before starting the service, or on a clean test host.

From your computer, use the SSH user and IP shown in Hostinger hPanel. Keep this command running and visit [the mailbox](http://127.0.0.1:3000/mail) or [the dashboard](http://127.0.0.1:3000/dashboard).

```bash
ssh -N -L 3000:127.0.0.1:3000 YOUR_SSH_USER@YOUR_VPS_IP
```

The installer creates a dedicated user, /opt/dakiya/releases, /opt/dakiya/current, /etc/dakiya and a systemd service. The demo uses /var/lib/dakiya/demo.sqlite and five example messages. It accepts one implicit local identity. Never put the demo behind a public proxy. Do not install it on a shared machine with untrusted local users. The installer leaves DNS, firewall rules, proxy configuration and existing databases alone.

## Connect the authenticated app

Read [LAUNCH.md](LAUNCH.md) before enabling integrations. This project expects an existing sign-in service. The live login, signup, webmail migration and production data are separate from this repository.

1. Decide which host will issue the signed session cookie. Use an isolated staging hostname first. Set the staging ORIGIN to that exact HTTPS URL. Configure the existing login service to issue __Host-dakiya. Use its public verification key here. Keep its private signing key at the login service.
2. Copy .env.example into /etc/dakiya/service.env as root with mode 0600. Use absolute paths for secrets. Set NODE_ENV=production, PORT=3000 and DATABASE_FILE=/var/lib/dakiya/staging.sqlite. Leave Stripe, SMTP and mail disabled for the first verification. Set TRUST_LOOPBACK_PROXY=true for the direct Caddy configuration below. Leave TRUST_COUNTRY_HEADER=false. The browser uses language and time zone as location hints. Put the JWT public key under /etc/dakiya and make files read by the service root:dakiya mode 0640. Ensure each path matches service.env. Avoid shell expressions in systemd environment files.
3. Stop the demo and switch entry points before exposing a web route.

```bash
sudo systemctl stop dakiya
sudo install -d -m 0755 /etc/systemd/system/dakiya.service.d
sudo install -m 0644 deploy/production.conf /etc/systemd/system/dakiya.service.d/production.conf
sudo systemctl daemon-reload
sudo systemctl start dakiya
sudo journalctl -u dakiya --since '5 minutes ago' --no-pager
```

4. Adapt deploy/Caddyfile for your actual staging hostname and existing application upstream. The example assumes Caddy directly faces the client. An additional CDN or load balancer changes trust boundaries. Keep direct origin access restricted and configure verified proxy ranges first. Validate your merged Caddyfile using caddy validate before reloading. Preserve existing services. Point only the staging DNS record at the VPS, open TCP 80 and 443 for HTTPS, and check certificate issuance.
5. Verify an anonymous request to /mail gets HTTP 401, login works, and two different users cannot access each other's data. Test /dashboard, /mail, local pricing, the callback URLs and the existing signup and policy pages. Do not overwrite existing webmail or MX records. Use a separate verified receiving subdomain.
6. Configure each production integration as described in LAUNCH.md. Use separate database files and credentials for staging, Stripe sandbox and production. Verify payments, delivery and restoration before a planned cutover to dakiya.io. DNS records and production switches require operator access.

## Updates, backups and recovery

Review the GitHub revision before installing. Pause submissions, drain the queue and reconcile uncertain deliveries. Write backups to a protected location outside the web root. Substitute the current DATABASE_FILE and a fresh backup filename.

```bash
sudo install -d -m 0700 /var/backups/dakiya
sudo env DATABASE_FILE=/var/lib/dakiya/platform.sqlite node /opt/dakiya/current/backup.mjs /var/backups/dakiya/before-update.sqlite
git pull --ff-only
git log -1 --oneline
npm ci --ignore-scripts
npm test
bash deploy/install-kvm1.sh --check
sudo bash deploy/install-kvm1.sh --update
sudo systemctl status dakiya --no-pager
```

The updater keeps the old release, unit and environment. Check for changes in service templates separately. For recovery, stop dakiya, preserve the failed database together with its WAL and SHM files, point /opt/dakiya/current at the previous release and restore the matching backup to a fresh path owned by dakiya with mode 0600. Update DATABASE_FILE and restart the service. Check queue and payment records against the providers before resuming. Never blindly restore over a database with accepted mail or new paid orders. Encrypt off-server backups and rehearse restoration.

Use journalctl -u dakiya for startup failures. Monitor disk space, process restarts, messages stuck in review, callback failures and delays. The installer has been checked locally. No Hostinger account, DNS record or live server is provisioned by this repository.

### Standalone mailbox access

The standalone server blocks mailbox access by default. Only place authenticated administrator account IDs in MAILBOX_ADMIN_IDS, separated by commas. Remove an ID when its administrator role is revoked and restart the standalone server. Never use a user-supplied email or request header for the list. Local demonstration mode uses a single fixture administrator. The production application uses its own verified database role and session checks in deploy/production.
