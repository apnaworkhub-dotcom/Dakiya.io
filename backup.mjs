import {DatabaseSync,backup} from 'node:sqlite';
import {existsSync,chmodSync} from 'node:fs';
process.umask(0o077);
const file=process.env.DATABASE_FILE,destination=process.argv[2];
if(!file||!existsSync(file)||!destination||existsSync(destination))throw Error('Choose an existing DATABASE_FILE and a new backup path');
const source=new DatabaseSync(file,{readOnly:true});
try{await backup(source,destination)}finally{source.close()}
chmodSync(destination,0o600);
const copy=new DatabaseSync(destination,{readOnly:true});
try{
 if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Backup failed integrity check');
 console.log('SQLite backup integrity check passed.');
}finally{copy.close()}
