# Dakiya platform 0.4.0

This is a working staging build and integration kit. The existing dakiya.io application, user database, private dashboard sessions, DNS and payment account were unavailable. Do not deploy over them without the reconciliation in LAUNCH.md. Start with synthetic contacts.

## Hostinger KVM 1

Use [KVM1.md](KVM1.md) for the private demo, Ubuntu service, HTTPS proxy and rollback. Read [LAUNCH.md](LAUNCH.md) for the existing login integration, domain verification, client IP rules, provider setup, Stripe sandbox and launch checks. Never commit real .env files, credentials or customer data.

## Try the standalone version

Install Node.js 24.x with npm, Python 3.10+ and OpenSSL. The last two are only needed by the test suite. Run these commands from the extracted folder.

    npm ci --ignore-scripts
    npm test
    npm run demo

Open http://127.0.0.1:3000/dashboard locally. The demo binds to loopback, uses a single local identity and stores data in demo.sqlite. Never expose the demo to a network. No secrets, SMTP server, payment provider or domain are needed for it. Stop it with Ctrl+C.

Open http://127.0.0.1:3000/mail for the standalone inbox. Open a sample conversation, reply, close the editor, recover the saved draft and send a test. Search with from:maya, subject:delivery, is:unread or is:starred. Select several conversations to label, archive, snooze, mark as spam or move to trash. Use Move to inbox to restore. Press C to compose, / to search and Escape to close the editor or return to the list. The mailbox UI is in English. No Google account or Gmail API is required.

In the dashboard try these checks.

1. Choose Compose. Keep the example addresses, add a subject and text, then send a test. Under Emails, choose Simulate to add an open, click, bounce, complaint or reply.
2. Check Inbox and Events. Simulated bounces and complaints suppress the address. Use a different synthetic address for the next test.
3. Save a template with {{name}} and {{email}} placeholders. Under Automations, set a welcome template for the General segment. Add a new consenting example contact such as alex@example.com,Alex,General. Refresh Overview to process due test messages.
4. Import another synthetic contact and try a campaign with an alternate subject. The two groups alternate by sorted email address. The results table reports unique messages per event and variant, not statistical significance.
5. Under API keys issue separate send and read keys. Copy the value once and store it securely. A key is bound to the current mode. Revocation invalidates subsequent calls.

## What runs where

| Capability | Private preview | Standalone server |
| --- | --- | --- |
| Homepage, pricing, locale | Nine languages, 152 reference currencies | Same |
| Dashboard and records | English, private signed-in identity, Cloudflare D1 | English, existing session integration, local SQLite |
| Campaigns and welcome messages | Simulation | Simulation by default, real sending for provisioned accounts |
| API access | Signed-in browser only | Session or scoped server API key |
| Inbound and activity | Simulated events | Verified Resend webhooks when configured |
| Mailbox | Basic dashboard inbox | /mail with folders, search, bulk updates and drafts |
| Stripe and SMTP | Disabled | Opt-in integrations with separate secrets |

The preview uses worker.mjs, generated from index.html, dashboard.html, platform.mjs, localize.mjs and preview.mjs by npm run build. It expects a DB binding and trusted user identity injected by its private host. Do not deploy it on a public origin that passes through identity headers. The Node service starts with npm start and uses server.mjs. It never accepts the preview identity headers. Use LAUNCH.md for deployment.

## REST and clients

Use Authorization with a Bearer key from the server and the application/json content type. Supply an Idempotency-Key for retryable submissions. Reuse it only with the same route and exact body. The root URL in client.mjs and dakiya.py must be your own deployed server. Do not use the existing domain until that integration is complete.

| Method and path | Purpose |
| --- | --- |
| POST /v1/emails | One recipient, text or HTML, optional tag and ISO scheduled_at up to 30 days ahead |
| POST /v1/emails/batch | JSON array of 1 to 100 messages, subject to request size limits |
| GET /v1/emails | Last 100 sent or queued records, read key |
| GET /v1/events | Last 100 delivery events, read key |
| GET /v1/dashboard | Signed-in workspace, account data and payment history |
| POST /v1/emails/cancel or /v1/emails/reschedule | Signed-in changes to queued messages before the first attempt |
| POST /v1/contacts or /v1/contacts/unsubscribe | Signed-in contact import or opt-out |
| POST /v1/templates, /v1/workflows or /v1/broadcasts | Signed-in templates, first-contact automations and campaigns |
| POST /v1/keys or /v1/keys/revoke | Signed-in key creation and revocation |
| POST /v1/suppressions or /v1/events/replay | Signed-in suppression or replay to a preconfigured endpoint |

JavaScript example with a local test key

    import {Dakiya} from './client.mjs'
    const client = new Dakiya({apiKey:process.env.DAKIYA_KEY,origin:'http://127.0.0.1:3000'})
    const response = await client.send({
      from:'hello@example.com',to:'reader@example.net',subject:'Order status',text:'Your order is ready.'
    },'order-123-ready')
    console.log(response.id)

Python example

    import os
    from dakiya import Dakiya
    api = Dakiya(os.environ['DAKIYA_KEY'], 'http://127.0.0.1:3000')
    print(api.send({
        'from':'hello@example.com', 'to':'reader@example.net',
        'subject':'Order status', 'text':'Your order is ready.'
    }, 'order-456-ready'))

## Limits to review

The homepage uses public plan prices reviewed on 20 December 2026. Starter has 12,000 messages including the 2,000 bonus. Quotas count accepted submissions by UTC calendar month, plus a daily cap for Free. Cancellations and suppressions do not return quota. Confirm this policy, bonus renewal and existing quota periods before migration. Contact limits currently use the published base limits of 250, 1,000, 2,500 or 20,000 by tier. Domain provisioning is manual.

A single Node instance with a persistent local disk is the supported topology. The queue is deliberately conservative. The worker processes one queued recipient per tick and serializes webhook delivery. This build has no measured Scale throughput. Imports accept 100 contacts per request. Segment sends cap at 10,000 recipients and cumulative content at 4 million characters, with smaller limits possible per database statement. The dashboard shows recent records and one segment per contact. Test mode processes due schedules on dashboard refresh. Keep production and sandbox data separate.

Full Resend feature parity is outstanding. This version omits a full visual newsletter designer, multi-step journeys, attachments, threaded mailbox synchronization, team administration, customer-managed sender onboarding, a hosted MCP endpoint, enterprise SSO management, multi-region queues, managed IP warming, compliance certifications and support SLAs. It includes two client libraries and one inbound/outbound mail provider. The existing Dakiya web inbox, authentication, docs and legal pages remain external links. No production users or balances were migrated.
