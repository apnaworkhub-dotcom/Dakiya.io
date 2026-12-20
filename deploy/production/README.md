# Production upgrade for the existing Dakiya installation

The production VPS has a separate private Next.js, PostgreSQL and SMTP codebase. This directory contains only new integration code. It does not contain the original application sources, access credentials or customer data. Standalone demo deployment is documented separately.

Keep the original reverse proxy and paths. The integrated build uses existing login, billing, campaign, referral, mail delivery, forwarding, download and account services. The shared staging account and staging database are never used here. Homepage currency values are estimates. The active billing provider determines payment eligibility and final currency. Spam is a manual folder.

Before an upgrade, back up PostgreSQL and the original files, record the running web and API image IDs and keep their tags. Export a clean private copy of web and api into an empty candidate directory. Run python3 deploy/production/assemble.py with that directory as the argument. Build the candidate images separately. Test them and compare original and new paths before switching. Only after checking the target database, apply upgrade.sql with ON_ERROR_STOP enabled. It creates two additive tables and indexes. The previous images can continue using the same database. Never replace production with compose.staging.yaml.

Restart only the web and api services using the candidate images. Recheck HTTPS, mailbox authorization, dashboard access, static assets and public routes. On failure restore both prior tags and matching web and API files, leaving the live database intact. Preserve added records for reconciliation. Never commit the private application export, generated release, environment or backups to this repository.

## Workspace release

The web and API images form one release. Use the original, clean private export for each build. The integration also updates web/components, the report router and the health response header. Persist matching files after verifying the container switch. Test the two image IDs before persisting source changes. Keep old images and a private copy of the database and files for rollback.

The report at GET /api/workspace/activity accepts days of 7, 30 or 90 and a channel of all, direct or broadcasts. It is restricted to the verified dashboard account. The daily UTC summaries and CSV include no addresses or message content. Sent includes delivered and reported mail. The separate delivered metric counts confirmed deliveries only. The dashboard page finder uses the current account's navigation. The sign-in form, sessions, mail login and payment endpoints remain owned by the private installation.

Test activity.test.mjs in an isolated Node test directory with activity.inc, Zod 3 and PGlite installed. Run check-build.sh with NEW_WEB, PREVIOUS_WEB and REPORT set to compare routes before switching. Verify the X-Dakiya-UI header on the homepage, X-Dakiya-API on /health and the report authorization response over HTTPS.
