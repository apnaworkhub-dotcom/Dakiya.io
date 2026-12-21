# Production upgrade for the existing Dakiya installation

The production VPS has a separate private Next.js, PostgreSQL and SMTP codebase. This directory contains only new integration code. It does not contain the original application sources, access credentials or customer data. Standalone demo deployment is documented separately.

Keep the original reverse proxy and paths. The integrated build uses existing login, billing, campaign, referral, mail delivery, forwarding, download and account services. The shared staging account and staging database are never used here. Homepage currency values are estimates. The active billing provider determines payment eligibility and final currency. Spam is a manual folder.

Before an upgrade, back up PostgreSQL and the original files, record the running web and API image IDs and keep their tags. Export a clean private copy of web and api into an empty candidate directory. Run python3 deploy/production/assemble.py with that directory as the argument. Build the candidate images separately. Test them and compare original and new paths before switching. Only after checking the target database, apply upgrade.sql with ON_ERROR_STOP enabled. It creates two additive tables and indexes. The previous images can continue using the same database. Never replace production with compose.staging.yaml.

Restart only the web and api services using the candidate images. Recheck HTTPS, mailbox authorization, dashboard access, static assets and public routes. On failure restore both prior tags and matching web and API files, leaving the live database intact. Preserve added records for reconciliation. Never commit the private application export, generated release, environment or backups to this repository.

## Workspace release

The web and API images form one release. Use the original, clean private export for each build. The integration also updates web/components, the report router and the health response header. Persist matching files after verifying the container switch. Test the two image IDs before persisting source changes. Keep old images and a private copy of the database and files for rollback.

The report at GET /api/workspace/activity accepts days of 7, 30 or 90 and a channel of all, direct or broadcasts. It is restricted to the verified dashboard account. The daily UTC summaries and CSV include no addresses or message content. Sent includes delivered and reported mail. The separate delivered metric counts confirmed deliveries only. The dashboard page finder uses the current account's navigation. The sign-in form, sessions, mail login and payment endpoints remain owned by the private installation.

Test activity.test.mjs in an isolated Node test directory with activity.inc, Zod 3 and PGlite installed. Run check-build.sh with NEW_WEB, PREVIOUS_WEB and REPORT set to compare routes before switching. Verify the X-Dakiya-UI header on the homepage, X-Dakiya-API on /health and the report authorization response over HTTPS.

## Mobile and appearance

The mobile-v3 web and API images use the same component and template hooks as the private application. The site and dashboard share the dakiya.theme preference. System is the default. Explicit choices are local to each browser. Switching to System removes the saved override. The selector is in the header on the site and in the workspace toolbar on dashboard pages.

Billing uses the width available to the plan grid, with one, two or four columns. Narrow payment tables show labelled fields. The workspace footer follows page content and moves to the bottom of the viewport on short pages.

Verification messages use a dedicated code block inside the shared layout. Custom mail, plain text, validation, rate limits and credentials stay separate. The raster mark is the existing Dakiya header vector exported at 100 pixels for mail clients. Keep web/public/dakiya-mail-v3.png with each release. Run node deploy/production/verification.test.mjs for offline checks. Test color schemes in the target mail clients as some providers apply their own colors.

## Account email automation

Build web, API and the existing background worker together. Before enabling the release, back up files, database and all three images. Run automation.sql with ON_ERROR_STOP and validate compatibility with the production schema. After replacing the previous scheduler, run activate.sql once. The stored timestamp is never reset on redeploy. Leave the original SMTP system, authentication settings and payment logic in place.

Welcome is limited to newly created, verified, active user accounts. The optional checkout reminder and free-account offer use independent, unchecked preferences under Plan and billing. The global opt-out and a change of verified address override those settings. A paid or under-review payment suppresses both. Checkout reminders cover the latest recorded payment attempt, not visits to pricing. They start two hours after the attempt, stop after 26 hours and are limited to one per account in seven days. The billing link opens a review step, never an automatic charge. The offer uses the current administrator settings and does not reactivate disabled coupons.

The worker checks eligibility every five minutes. Database claims favor avoiding duplicates on an uncertain enqueue outcome. Check queue and SMTP delivery status separately. Run automation.test.mjs beside the SQL and include files in an isolated Node test directory with Zod 3 and PGlite installed.

## Illustrated system messages

For a copy of the live mobile-v3.1 release, run `python3 deploy/production/mail_design.py CANDIDATE` on the isolated directory containing web and api. The clean assembler runs this automatically. Verify the common emailShell, lifecycle.js and all five web/public/mail-v4/*.png files before switching. The templates use the existing public brand mark. Only the system wrapper and the account messages use this design. Customer HTML, sender authentication, consent, checkout and queue settings stay under the existing application.

Run verification.test.mjs and automation.test.mjs with maildesign.inc present. Test narrow devices, disabled images and the light and dark color schemes. For new artwork, render.mjs regenerates the included PNGs with local Inkscape and ImageMagick. Rebuild the web, API and worker containers and check each artwork URL. No database migration is needed for this template update.

## Price and volume changes

Back up the database and application images. Run `python3 deploy/production/pricing.py CANDIDATE` on the isolated production copy after the mail design installation. The clean assembler includes both steps. Apply `plans.sql` at cutover with PostgreSQL ON_ERROR_STOP enabled. It keeps Free and Starter, retires the previous six public tiers and validates the new plan list in a transaction. The historical IDs remain available to previous orders. If rolling back, use `revert-plans.sql` and restore the previous images together. Test both migrations with `plans.test.mjs` in an isolated PGlite directory first.

The Enterprise button opens an email draft to the existing support mailbox. It does not create an order. The self-hosted Stripe example has separate versioned SKUs and keeps previous order prices for webhook verification. Production checkout uses the existing provider and PostgreSQL prices.

## Administrator mailboxes

On a release copy apply mail_design.py, pricing.py and then admin_mail.py. The last step regenerates the translated homepage, preserves the legacy feature anchor and gates both webmail and mailbox management. Login requires an active verified administrator session and the password of a mailbox owned by that administrator. The SMTP and inbound address lookups also check the owner. This change never deletes mail. Customer API sending, campaigns and bounce processing remain separate. Run admin-mail.test.mjs and check the original and candidate routes before deployment.

## Mobile sign-in and developer playground

Run python3 deploy/production/login_ui.py CANDIDATE on a copy of the admin-only release, then build and smoke-test only the web image. This changes no verification endpoints. Sign-in, confirmation and recovery keep one native one-time-code field behind six visible digits. Keep the Sign in links on narrow screens. The homepage API Playground formats snippets locally. Never request or persist an API key there. The examples read DAKIYA_API_KEY from the developer’s environment.

## Story campaign

Apply story.py to an isolated copy of the mobile login release. Run story.sql once during cutover with ON_ERROR_STOP. All verified active customers can submit. Offers require address-specific consent and are claimed at most once. Check dk_story_notices after rollout. The administrator overview shows the oldest 40 pending stories first. Inspect each link and match the campaign code and disclosure before approving. An X follow is optional and is never checked. Bonus sends use the existing balance after monthly quota and keep the daily cap. Reverting images must preserve the claims and account balances. Run story.test.mjs with PGlite and Zod 3 in an isolated directory.

### Account security

Apply login_security.py after story.py. Rebuild both API and worker from the updated API package and run story.sql before switching images. Only a successful code check returns a five-minute grant, kept in React memory. Use the Google Cloud Web application client type and register the exact callback https://app.dakiya.io/api/auth/google/callback for the production APP_URL. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the private runtime environment only. Leave both empty to disable the button. Existing verified customer accounts can link an authoritative Gmail or Workspace identity. Staff and admins keep their current sign-in method. Login alerts use a local GeoLite country lookup via geoip-country. Update the data package regularly. This product includes GeoLite2 data created by MaxMind, available from https://www.maxmind.com.

### Password screening and missing pages

On a private copy of the security release, run protect.py and rebuild API and web. Run node password-policy.test.mjs first. This release requires outbound HTTPS to api.pwnedpasswords.com during password creation only. Never log passwords, lookup URLs or responses. Only a five-character SHA-1 prefix is sent for a padded range lookup. The service has no role in login or password storage. An outage asks users to retry. The minimum is 12 characters with a 72-byte maximum for the current bcrypt implementation. Existing credentials remain valid. The custom not-found component retains the HTTP 404 status.

### Google sign-in return

Use google_return.py on a fresh copy of the password screening release. Build API and web together. The callback redirects only to the local dashboard after session creation. A login page with an existing verified customer session returns to the dashboard once, with a loop guard. Errors remain visible. Run node google-return.test.mjs before deployment. Verify a real customer login on the callback host and check the session response before diagnosing any further redirect. Never record callback URLs, codes or cookies.
