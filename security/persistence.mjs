/** Native Node SQLite adapter; production volume behavior is preserved. */
import {DatabaseSync,backup} from 'node:sqlite';
import {existsSync,chmodSync} from 'node:fs';
import path from 'node:path';
import {exportLogical} from './portable-snapshot.mjs';
import {createPersistence} from './persistence-core.mjs';
export function openPersistence(dir){
 const filename=path.join(dir,'aegis.sqlite');
 const db=new DatabaseSync(filename);
 chmodSync(filename,0o600);
 db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;");
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}};
 const core=createPersistence(db,tx);
 async function snapshot(destination){if(existsSync(destination))(()=>{throw new TypeError('Backup destination already exists')})();await backup(db,destination);chmodSync(destination,0o600);const copy=new DatabaseSync(destination,{readOnly:true});try{if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Backup integrity check failed')}finally{copy.close()}return destination}

 function exportPortable(){db.exec('BEGIN');try{if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Source integrity failed');const s=exportLogical(db);db.exec('COMMIT');return s}catch(e){db.exec('ROLLBACK');throw e}}
 return {filename,...core,snapshot,exportPortable,close:()=>db.close()};
}
