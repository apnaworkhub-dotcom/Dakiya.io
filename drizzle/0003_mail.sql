CREATE TABLE letter (
 owner TEXT NOT NULL, id TEXT NOT NULL, thread TEXT NOT NULL, incoming INTEGER NOT NULL,
 created INTEGER NOT NULL, PRIMARY KEY(owner,id)
);
CREATE INDEX by_thread ON letter(owner,thread,created);
CREATE INDEX by_date ON letter(owner,created DESC);
CREATE INDEX inbox_ref ON inbox(owner,reference);
CREATE TABLE folder_state (
 owner TEXT NOT NULL, thread TEXT NOT NULL, folder TEXT NOT NULL DEFAULT 'normal',
 starred INTEGER NOT NULL DEFAULT 0, unread INTEGER NOT NULL DEFAULT 0, wake INTEGER NOT NULL DEFAULT 0,
 label TEXT NOT NULL DEFAULT '', PRIMARY KEY(owner,thread)
);
CREATE INDEX by_folder ON folder_state(owner,folder,unread);
CREATE TABLE drafts (
 owner TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL CHECK(rev>0),
 updated INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(owner,id)
);
CREATE INDEX draft_dates ON drafts(owner,updated DESC);
INSERT INTO letter SELECT owner,'i-'||id,'i-'||id,1,created FROM inbox;
INSERT INTO letter SELECT owner,'o-'||id,'o-'||id,0,created FROM messages WHERE campaign IS NULL;
INSERT INTO folder_state(owner,thread,unread) SELECT owner,thread,incoming FROM letter;
CREATE TRIGGER index_received AFTER INSERT ON inbox BEGIN
 INSERT INTO letter VALUES(new.owner,'i-'||new.id,'i-'||new.id,1,new.created);
 INSERT INTO folder_state(owner,thread,unread) VALUES(new.owner,'i-'||new.id,1);
END;
CREATE TRIGGER index_sent AFTER INSERT ON messages WHEN new.campaign IS NULL BEGIN
 INSERT INTO letter VALUES(new.owner,'o-'||new.id,'o-'||new.id,0,new.created);
 INSERT INTO folder_state(owner,thread) VALUES(new.owner,'o-'||new.id);
END;
CREATE VIEW correspondence AS
 SELECT l.owner,l.id,l.thread,l.incoming,l.created,i.sender,i.recipient,i.subject,i.body,
 'received' AS state,'text' AS format,i.reference FROM letter l JOIN inbox i ON i.owner=l.owner AND i.id=substr(l.id,3) WHERE l.incoming=1
 UNION ALL
 SELECT l.owner,l.id,l.thread,l.incoming,l.created,m.sender,m.recipient,m.subject,m.body,
 m.state,m.format,'' FROM letter l JOIN messages m ON m.owner=l.owner AND m.id=substr(l.id,3) WHERE l.incoming=0;
