CREATE TABLE contacts (
 owner TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, segment TEXT NOT NULL,
 consent INTEGER NOT NULL, blocked INTEGER NOT NULL DEFAULT 0, token TEXT NOT NULL UNIQUE,
 created INTEGER NOT NULL, PRIMARY KEY(owner,email)
);
--> statement-breakpoint
CREATE TABLE templates (owner TEXT NOT NULL, name TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(owner,name));
--> statement-breakpoint
CREATE TABLE api_keys (id TEXT PRIMARY KEY, owner TEXT NOT NULL, label TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, scope TEXT NOT NULL, mode TEXT NOT NULL, created INTEGER NOT NULL, revoked INTEGER);
--> statement-breakpoint
CREATE TABLE messages (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, sender TEXT NOT NULL, recipient TEXT NOT NULL,
 subject TEXT NOT NULL, body TEXT NOT NULL, format TEXT NOT NULL, campaign TEXT,
 state TEXT NOT NULL, due INTEGER NOT NULL, created INTEGER NOT NULL, provider TEXT UNIQUE,
 tries INTEGER NOT NULL DEFAULT 0, lease INTEGER NOT NULL DEFAULT 0, first_try INTEGER,
 variant TEXT NOT NULL DEFAULT 'A', tag TEXT NOT NULL DEFAULT '', mode TEXT NOT NULL,
 reply_id TEXT, request_key TEXT NOT NULL, UNIQUE(owner,request_key)
);
--> statement-breakpoint
CREATE INDEX queue ON messages(mode,state,due);
--> statement-breakpoint
CREATE INDEX activity ON messages(owner,created DESC);
--> statement-breakpoint
CREATE TABLE events (id TEXT PRIMARY KEY, owner TEXT NOT NULL, mail TEXT NOT NULL, kind TEXT NOT NULL, created INTEGER NOT NULL, detail TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, retry INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX timeline ON events(owner,created DESC);
--> statement-breakpoint
CREATE TABLE suppressions (owner TEXT NOT NULL, email TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(owner,email));
--> statement-breakpoint
CREATE TABLE inbox (id TEXT PRIMARY KEY, owner TEXT NOT NULL, sender TEXT NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, reference TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE usage (owner TEXT NOT NULL, bucket TEXT NOT NULL, used INTEGER NOT NULL CHECK(used>=0), PRIMARY KEY(owner,bucket));
--> statement-breakpoint
CREATE TABLE purchases (session TEXT PRIMARY KEY, owner TEXT NOT NULL, intent TEXT NOT NULL UNIQUE, sku TEXT NOT NULL, months INTEGER NOT NULL, usd INTEGER NOT NULL, currency TEXT NOT NULL, amount INTEGER NOT NULL, paid INTEGER NOT NULL, expires INTEGER NOT NULL, status TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX owner_purchases ON purchases(owner,expires DESC);
--> statement-breakpoint
CREATE TABLE orders (id TEXT PRIMARY KEY, owner TEXT NOT NULL, sku TEXT NOT NULL, months INTEGER NOT NULL, created INTEGER NOT NULL, session TEXT UNIQUE, status TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE holds (intent TEXT PRIMARY KEY, reason TEXT NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE requests (owner TEXT NOT NULL, request_key TEXT NOT NULL, digest TEXT NOT NULL, result TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(owner,request_key));
--> statement-breakpoint
CREATE TABLE audit (id TEXT PRIMARY KEY, owner TEXT NOT NULL, action TEXT NOT NULL, actor TEXT NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX history ON audit(owner,created DESC);
--> statement-breakpoint
CREATE TABLE workflows (owner TEXT NOT NULL, segment TEXT NOT NULL, template TEXT NOT NULL, sender TEXT NOT NULL, delay INTEGER NOT NULL, mode TEXT NOT NULL, PRIMARY KEY(owner,segment,mode));
