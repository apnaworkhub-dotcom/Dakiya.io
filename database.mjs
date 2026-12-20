import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
export function database(path=':memory:'){
 const db=new DatabaseSync(path);
 db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)');
 function tx(fn){
  db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}
 }
 const dir=new URL('drizzle/',import.meta.url);
 for(const file of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()){
  tx(()=>{if(!db.prepare('SELECT 1 FROM migrations WHERE name=?').get(file)){
   db.exec(readFileSync(new URL(file,dir),'utf8'));db.prepare('INSERT INTO migrations VALUES(?)').run(file)
  }});
 }
 return {db,tx,prepare(s){
  const stmt=db.prepare(s);
  return {bind(...args){return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})}}}
 },batch(all){return tx(()=>all.map(q=>q.run()))}};
}
