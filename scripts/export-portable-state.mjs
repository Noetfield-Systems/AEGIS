/** Run only inside an authorized private runtime. Never upload this output as a CI artifact. */
import {DatabaseSync} from 'node:sqlite';
import {writeFile} from 'node:fs/promises';
import {exportLogical} from '../security/portable-snapshot.mjs';
const [source,destination]=process.argv.slice(2);
if(!source||!destination)throw Error('Usage: node scripts/export-portable-state.mjs /data/aegis.sqlite /secure/path/snapshot.json');
const db=new DatabaseSync(source,{readOnly:true});
try{
 db.exec('BEGIN');
 if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Source SQLite integrity check failed');
 const snapshot=exportLogical(db);
 db.exec('COMMIT');
 await writeFile(destination,JSON.stringify(snapshot),{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({receiptHash:snapshot.receiptHash,counts:Object.fromEntries(Object.entries(snapshot.tables).map(([name,rows])=>[name,rows.length]))}));
}finally{db.close()}
