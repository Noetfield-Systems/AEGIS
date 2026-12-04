/** Single-replica transactional persistence on the existing mounted volume.
 * Legacy files remain unmodified after one-time import. SQLite is the source of truth.
 */
import {DatabaseSync,backup} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {existsSync,chmodSync} from 'node:fs';
import path from 'node:path';
const id=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const validId=v=>typeof v==='string'&&id.test(v);
const roles=new Set(['analyst','reviewer','viewer']);
const hash=v=>createHash('sha256').update(v).digest('hex');
const fail=m=>{throw new TypeError(m)};
export function openPersistence(dir){
 const filename=path.join(dir,'aegis.sqlite');
 const db=new DatabaseSync(filename);
 chmodSync(filename,0o600);
 db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;");
 db.exec(`CREATE TABLE IF NOT EXISTS documents (tenant TEXT NOT NULL, name TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(tenant,name));
 CREATE TABLE IF NOT EXISTS principals (id TEXT PRIMARY KEY,tenant TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('analyst','reviewer','viewer')),token_hash TEXT UNIQUE NOT NULL,revoked INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS access_audit (seq INTEGER PRIMARY KEY,at TEXT NOT NULL,actor TEXT NOT NULL,tenant TEXT NOT NULL,action TEXT NOT NULL);`);
 const read=(tenant,name)=>{const x=db.prepare('SELECT value FROM documents WHERE tenant=? AND name=?').get(tenant,name);return x?JSON.parse(x.value):null};
 const put=(tenant,name,value)=>db.prepare('INSERT INTO documents(tenant,name,value) VALUES(?,?,?) ON CONFLICT(tenant,name) DO UPDATE SET value=excluded.value').run(tenant,name,JSON.stringify(value));
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 const audit=(actor,tenant,action)=>db.prepare('INSERT INTO access_audit(at,actor,tenant,action) VALUES(?,?,?,?)').run(new Date().toISOString(),actor,tenant,action);
 function initialize(state,journal){return tx(()=>{if(read('internal','state')===null)put('internal','state',state);if(read('internal','journal')===null)put('internal','journal',journal);return {state:read('internal','state'),journal:read('internal','journal')}})}
 function writeInternal(name,value){if(!['state','journal'].includes(name))fail('unknown document');return tx(()=>put('internal',name,value))}
 function provision({userId,tenantId,role}){
  if(!validId(userId)||!validId(tenantId)||tenantId==='internal'||!roles.has(role))fail('Invalid named principal');
  const token='aegis_'+randomBytes(32).toString('base64url');
  return tx(()=>{if(db.prepare('SELECT id FROM principals WHERE id=?').get(userId))fail('Principal already exists');db.prepare('INSERT INTO principals(id,tenant,role,token_hash) VALUES(?,?,?,?)').run(userId,tenantId,role,hash(token));audit('local-admin',tenantId,'provision:'+userId);return {userId,tenantId,role,token}});
 }
 function authenticate(header){const m=/^Bearer (aegis_[A-Za-z0-9_-]{43})$/.exec(String(header??''));if(!m)return null;const p=db.prepare('SELECT id,tenant,role FROM principals WHERE token_hash=? AND revoked=0').get(hash(m[1]));return p?{userId:p.id,tenantId:p.tenant,role:p.role}:null}
 function revoke(userId){if(!validId(userId))fail('Invalid principal ID');return tx(()=>{const p=db.prepare('SELECT tenant FROM principals WHERE id=? AND revoked=0').get(userId);if(!p)return false;db.prepare('UPDATE principals SET revoked=1 WHERE id=?').run(userId);audit('local-admin',p.tenant,'revoke:'+userId);return true})}
 function journal(p,empty){return read(p.tenantId,'journal')??empty()}
 function updateTenant(p,empty,operation,allowedRoles,action){
  return tx(()=>{const active=db.prepare('SELECT id,tenant,role FROM principals WHERE id=? AND revoked=0').get(p.userId);if(!active||active.tenant!==p.tenantId||active.role!==p.role||!allowedRoles.includes(active.role))fail('Principal not authorized');const x=operation(journal(p,empty));if(x.journal)put(p.tenantId,'journal',x.journal);audit(p.userId,p.tenantId,action);return x})
 }
 async function snapshot(destination){if(existsSync(destination))fail('Backup destination already exists');await backup(db,destination);chmodSync(destination,0o600);const copy=new DatabaseSync(destination,{readOnly:true});try{if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Backup integrity check failed')}finally{copy.close()}return destination}
 return {filename,initialize,read,writeInternal,provision,authenticate,revoke,journal,updateTenant,snapshot,close:()=>db.close()};
}
