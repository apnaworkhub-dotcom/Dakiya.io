-- Initialize once, after verifying the schema and replacing the previous scheduler.
INSERT INTO settings(key,value) VALUES('dakiya_automation_start',to_jsonb(now())) ON CONFLICT(key) DO NOTHING;
