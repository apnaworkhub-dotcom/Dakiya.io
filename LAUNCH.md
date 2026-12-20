# Dakiya launch checklist

## Inputs from the owner

- Connect the existing live application repository or provide an export with secrets and customer data removed. Identify the stack, hosting provider, test environment, DNS manager, database engine, login/session format and existing queue.
- Provide a staging account and a schema-only export for users, domains, consent records, suppressions, quotas, subscriptions and credits. Preserve existing customer IDs, entitlements, inbox routes and unsubscribe links.
- Confirm the Stripe business country, international payments status, settlement currencies, tax treatment, refund handling and whether the current one-time terms should stay. This release charges once for 1 month or 12 months. It never starts recurring subscriptions.
- Confirm your existing mail infrastructure or a provider account approved for your business model and volume. The default implementation uses Resend as upstream for real mail. Confirm permitted use, operating cost, verified sending domains, opt-in proof, sender identity, return address and inbound routing. Provider charges are separate from Dakiya revenue.
- Store secret values only in hosting secrets or protected server files. Never paste passwords, private keys, webhook secrets, session cookies or API credentials into chat, source control or frontend code.

## Application and data

1. Back up the current app and database, test restoration, then produce a staging migration and rollback plan. Review existing route conflicts, especially /dashboard, /mail, /v1, /billing, /hooks and /unsubscribe. Route the existing login, signup, plan details, policy pages and webmail to their current upstream. Avoid a blanket domain replacement.
2. Install the pinned dependencies with npm ci --omit=dev --ignore-scripts and run a single Node 24 instance as an unprivileged service. Bind it to loopback behind HTTPS. Preserve Host and Origin. The proxy must overwrite untrusted forwarded headers and restrict direct origin access. Only enable trust flags when the named source is controlled. Keep the application root private, with no web file browsing.
3. Use .env.example as a variable list. The process reads injected environment variables. Set ORIGIN to the canonical HTTPS origin with no trailing slash. Use separate persistent DATABASE_FILE paths for demo, staging, Stripe sandbox and production. Back up with node backup.mjs /secure/path/new-copy.sqlite. Encrypt the disk and offsite copies, review retention for stored mail and audit data, verify restoration under an isolated service and restrict file access.
4. Connect existing sessions via createApp's account callback, returning a stable server-verified account ID or null. The default entry instead verifies a short-lived RS256 JWT in the __Host-dakiya cookie. Configure an issuer, audience and public key file. The existing login service must issue a Secure, HttpOnly, SameSite cookie on / with no Domain attribute and refresh it within one hour. Implement revocation, MFA and account recovery at that service. No public registration or password database is created by this package.
5. Provision rate limits at the edge for login, checkout, SMTP, API and signed callbacks. Only accept exact callback paths. Review CPU, body size and request limits. Configure encrypted backups, monitoring, job failure alerts, data deletion, abuse review, incident handling, key rotation and an operator for refund/dispute reviews.

## Stripe

1. Enable Adaptive Pricing under https://dashboard.stripe.com/settings/adaptive-pricing and allowed methods under https://dashboard.stripe.com/settings/payment_methods. Check account eligibility separately in sandbox and live. For an Indian account confirm international payment approval, required business/export information and purpose code. Consult https://docs.stripe.com/india-accept-international-payments.
2. Set STRIPE_ENABLED=true with sandbox credentials and STRIPE_LIVE=false. Keep MAIL_ENABLED=false. Put the secret key and endpoint signing secret in STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET. Use a dedicated endpoint at /billing/webhook for checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired, charge.refunded and charge.dispute.created.
3. Rehearse the three plan families, seven volume combinations and both durations. Test cancellation, re-entry, declines, delayed success and failures, webhook retries, refunds and disputes. Check country-specific Stripe test customers as documented at https://docs.stripe.com/payments/currencies/localize-prices/adaptive-pricing. Verify both the final customer currency and the USD catalog amount. The manual homepage currency selector changes estimates only. Stripe determines the final available currencies and exchange rate. USD remains the fallback where eligible local pricing is unavailable. The brand can receive a different settlement currency under its agreement.
4. The catalog is fixed in platform.mjs. Annual totals equal ten monthly fees. Orders use Stripe-hosted Checkout and signed webhook confirmation. The database stores payment amounts in Stripe minor units. Access is granted once per session and payment intent. A pending checkout for a different plan can block other choices for one hour. Completed unpaid orders wait for a final event. Refunds and disputes hold access pending manual review. Reconcile delayed, partial or overlapping payments with existing entitlements. No automated tax calculation, subscription changes or proration is included.
5. After staging acceptance, configure distinct live webhooks, keys and production database. The included entry requires mail provisioning, STRIPE_LIVE=true and LIVE_REVIEWED=yes for live checkout. Only authenticated mail-enabled accounts without active paid access see the live purchase controls. Verify actual purchases with an authorized test customer before opening to everyone.

## Mail

- Create a protected server-side JSON file based on mail.example.json, keyed by trusted account ID. Configure MAIL_CONFIG_FILE, MAIL_ENABLED=true and RESEND_WEBHOOK_SECRET. This adapter assumes one managed upstream workspace and its webhook endpoint. Each owner must have an exclusive sending domain and scoped access approved by the operator. Extra domains use objects with domain, domainId and receive. Provider permissions must support checking domain status and reading mail when inbound is enabled.
- Verify DNS ownership and provider-required records including DKIM and SPF. Review DMARC alignment. For receiving use a dedicated subdomain, enable receive only after testing, and leave existing MX routes in place. Configure /hooks/email for email.sent, email.delivered, email.delivery_delayed, email.bounced, email.complained, email.opened, email.clicked, email.failed, email.suppressed and email.received as available. Turn on tracking only after privacy review. Receiving stores up to 32,000 characters of plain text and replies use the source Message-ID when available.
- Set a real sender identity and postal address. Marketing includes an opt-out URL and one-click headers. Import permissioned contacts only. Ensure old suppressions and opt-outs are migrated before sending. Only server-approved sending domains are accepted. Check complaint, bounce, retry and suppression behavior with controlled recipients.
- Optional HTTPS event delivery uses an operator-approved hook and a secret of at least 32 random bytes. Restrict egress and block internal destinations. Verify Dakiya-Signature as hex HMAC-SHA256 over the exact Dakiya-Timestamp, a dot and the raw body, compare in constant time, enforce a short timestamp window and deduplicate event IDs. Event replay resends the same ID. Do not expose endpoint configuration to ordinary tenants.
- Optional SMTP submission requires SMTP_ENABLED=true and a TLS key and chain. The listener binds to loopback on port 2465 by default. Use TLS pass-through with network allowlists, connection throttling and abuse controls. Authenticate as dakiya using a dedicated send key. One recipient per message, maximum 128 KB, no attachments. A fixed Message-ID with the same recipient deduplicates retries. This is a submission gateway, not an inbound MX server.
- Throughput and reliability need load testing with your actual provider quota. Provision durable worker supervision and review queued records before any cutover. Stop queue admission, drain and reconcile in-flight work before rollback. Never replay uncertain payments or deliveries blindly.

## Validation status

The local tests cover core API, storage, signed event fixtures, session validation, checkout amounts, duplicate prevention, suppression, client libraries, localization and a loopback SMTP TLS round trip. A local release test starts the application through the same symlink used by systemd, restarts the private demo and checks that staging rejects anonymous mailbox access. No real payment or mail was sent. The private test preview uses its own D1 database. The signed-in hosted customer workflow has not been verified end to end. No external penetration test, compliance audit, production DNS check, hosted Stripe transaction, live mail deliverability test, or production load and recovery drill has been completed.

## Reference documents

- https://docs.stripe.com/payments/currencies/localize-prices/adaptive-pricing
- https://docs.stripe.com/webhooks/signature
- https://resend.com/pricing
- https://resend.com/docs/webhooks/verify-webhooks-requests
- https://resend.com/docs/dashboard/emails/idempotency-keys
- https://resend.com/docs/dashboard/receiving/introduction
- https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html

The browser uses region data from Unicode CLDR 49, IANA time zones and USD reference rates from https://github.com/fawazahmed0/exchange-api. The daily server feed has a secondary source and a six-hour in-process cache. A dated fallback table from 19 December 2026 expires after seven days. If fresh rates are unavailable the page shows USD.

## Hostinger and network policy

Use KVM1.md for the Ubuntu systemd deployment. The standalone /mail route uses the same authenticated account as /dashboard. Point the main web entry at the new route only after comparing it with existing mail login and inbox data. The sandbox worker does not serve this SQLite mailbox.

For every approved account, optional allowedSources in its protected mail.json can narrow API, dashboard and SMTP access separately. This example uses documentation addresses. Replace them before enabling.

```json
{
  "allowedSources": {
    "api": ["203.0.113.8/32", "2001:db8:10::/48"],
    "dashboard": ["198.51.100.12"],
    "smtp": ["203.0.113.8"]
  }
}
```

An omitted channel keeps normal credential checks without a network restriction. An empty array denies that channel. Standard sessions or scoped keys are always required outside the private demo. The HTTP listener trusts a single X-Forwarded-For value only from a local proxy when explicitly enabled. The proxy must remove incoming forwarding headers and use the actual peer. Keep untrusted users off the VPS. Shared VPNs and mobile networks may change addresses. Check the recovery route before applying a new restriction.

For remote SMTP submission, use an operator-managed loopback TLS pass-through proxy that sends PROXY protocol v1 and set SMTP_LOOPBACK_PROXY_PROTOCOL=true. Never forward a client-supplied PROXY line. Without this option the SMTP service sees only the immediate peer. Verify the real source and test a denied source at the edge. The SMTP process limits attempts by IPv4 address or IPv6 /64 in memory. Review access log retention separately. No client IP is inserted into outgoing message headers by Dakiya.

## Delivery routes

Leave outboundRelay absent to use the default Resend API. Set DNS, verify sender ownership, authenticate webhooks and request provider-managed dedicated IPs if required. A customer device IP cannot be assigned to outgoing mail by adding a header. For a customer-operated mail server, the operator may optionally add outboundRelay to that account after verifying ownership. It needs a fixed public address, hostname under the primary approved domain, user, password and ownershipVerified set to true. Use implicit TLS on port 465 with a valid certificate and an egress firewall restricted to the approved IP. This option still requires Resend domain verification. Never accept a relay destination from a message or ordinary API caller.

The customer server controls the actual outbound IP and needs authorized DNS, SPF, DKIM, DMARC, reverse DNS, abuse controls and separate bounce/complaint handling. SMTP acceptance only means the relay accepted the message. It does not supply Resend delivery analytics. An uncertain handoff is placed in review for reconciliation without automatic resending. Reconcile all queued and in-flight work before changing delivery routes. No automatic fallback sends mail through a different provider.

## Mailbox scope

The account-level mailbox supports plain text, one recipient per send, autosaved drafts, replies and forwards, folders, labels, search and bulk actions. It includes direct non-campaign submissions in Sent. It groups Dakiya replies and matching inbound references within an account and address pair. Providers may rewrite identifiers. Unmatched messages stay separate. The receiving adapter handles the first matching configured recipient per inbound event. This release has no attachment handling, CC/BCC, external IMAP synchronization, per-address employee login, automatic spam classification, trash purge or storage quota enforcement. Review retention, access and disk usage before using it for real customer mail. The mailbox workflow adds no paid seat plan or automatic renewal.
