import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,stat} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';
import {openPersistence} from '../security/persistence.mjs';
test('transactional migration is idempotent; backup restores exact committed state; revoked and tenant-scoped keys persist',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'aegis-db-'));t.after(()=>rm(dir,{recursive:true,force:true}));let db=openPersistence(dir);
 assert.deepEqual(db.initialize({schema:1,marker:'legacy'},{schema:1,cases:[],events:[]}).state,{schema:1,marker:'legacy'});
 db.writeInternal('state',{schema:1,marker:'committed'});
 assert.equal(db.initialize({schema:1,marker:'stale'},{}).state.marker,'committed');
 const a=db.provision({userId:'a',tenantId:'one',role:'analyst'}),b=db.provision({userId:'b',tenantId:'two',role:'viewer'});
 const p=db.authenticate('Bearer '+a.token),q=db.authenticate('Bearer '+b.token);
 assert.throws(()=>db.updateTenant(p,()=>({items:[]}),()=>{throw Error('injected rollback')},['analyst'],'write'),/injected rollback/);
 assert.equal(db.read('one','journal'),null);
 db.updateTenant(p,()=>({items:[]}),j=>({journal:{items:['case-1']}}),['analyst'],'write');
 assert.deepEqual(db.journal(q,()=>({items:[]})),{items:[]});assert.throws(()=>db.updateTenant(q,()=>({}),()=>({journal:{}}),['analyst'],'write'),/not authorized/);
 assert.equal(db.revoke('a'),true);assert.equal(db.authenticate('Bearer '+a.token),null);
 const backupPath=join(dir,'backup.sqlite');await db.snapshot(backupPath);assert.equal((await stat(backupPath)).mode&0o777,0o600);db.close();
 db=openPersistence(dir);assert.equal(db.read('internal','state').marker,'committed');assert.equal(db.authenticate('Bearer '+a.token),null);db.close();
 const restored=new DatabaseSync(backupPath,{readOnly:true});assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.deepEqual(JSON.parse(restored.prepare("SELECT value FROM documents WHERE tenant='one' AND name='journal'").get().value),{items:['case-1']});assert.equal(restored.prepare("SELECT revoked FROM principals WHERE id='a'").get().revoked,1);restored.close();
});
