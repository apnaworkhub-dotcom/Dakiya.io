// Run from an isolated directory with PGlite installed and the two migration files.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const sql=name=>readFileSync(new URL(name+'.sql',import.meta.url),'utf8');
const list=async()=> (await db.query('SELECT id,price_usd,monthly_emails FROM plans WHERE active ORDER BY sort')).rows;
await db.exec(`CREATE TABLE plans(id text PRIMARY KEY,name text,price_usd numeric(10,2),monthly_emails integer,
  daily_emails int,max_domains int,max_contacts int,description text,sort int,active boolean,family text,bonus_emails int);
  INSERT INTO plans(id,price_usd,monthly_emails,sort,active,bonus_emails) VALUES
   ('free',0,1000,0,true,0),('starter',5,12000,1,true,2000),('pro',15,50000,10,true,0),
   ('pro-100k',25,100000,11,true,0),('pro-200k',40,200000,12,true,0),
   ('scale',50,300000,20,true,0),('scale-500k',80,500000,21,true,0),('scale-1m',150,1000000,22,true,0);
  CREATE TABLE payments(plan_id text REFERENCES plans(id),amount numeric);
  INSERT INTO payments VALUES('pro',15),('scale-500k',80);`);
const before=await list();
await db.exec(sql('plans'));
const after=await list();
assert.deepEqual(after.map(p=>Number(p.price_usd)),[0,5,17,29.75,76.5,136,297.5,552.5,701.25,977.5]);
assert.deepEqual(after.map(p=>p.monthly_emails),[1000,12000,50000,100000,100000,200000,500000,1000000,1500000,2500000]);
assert.equal((await db.query('SELECT * FROM payments h JOIN plans p ON p.id=h.plan_id WHERE h.amount=p.price_usd AND NOT p.active')).rows.length,2);
await db.exec(sql('plans'));
assert.deepEqual(await list(),after);
await db.exec(sql('revert-plans'));
assert.deepEqual(await list(),before);
await db.exec(sql('plans'));
assert.deepEqual(await list(),after);
await db.exec("UPDATE plans SET price_usd=20 WHERE id='pro-v4-50k'");
await assert.rejects(db.exec(sql('plans')),/different terms/);
await db.exec('ROLLBACK');
await db.close();
console.log('Plan migration, legacy payments, rollback, reapplication and conflict checks passed.');
