import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openPersistence} from '../security/persistence.mjs';
import {exportLogical} from '../security/portable-snapshot.mjs';
import {seed} from '../model.mjs';
import {emptyReviewJournal} from '../assurance/review-journal.mjs';

test('frozen source rejects writes and startup qualification without changing portable records',{timeout:30000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'aegis-frozen-source-'));
 let child;
 try{
  const store=openPersistence(dir);store.initialize(seed(),emptyReviewJournal());store.close();
  const readSnapshot=()=>{const db=new DatabaseSync(join(dir,'aegis.sqlite'),{readOnly:true});try{return exportLogical(db)}finally{db.close()}};
  const before=readSnapshot();
  const socket=createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const password='test-password-not-production';
  child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,ADMIN_PASSWORD:password,SESSION_SECRET:'test-secret-with-more-than-32-characters',AEGIS_MIGRATION_SOURCE_FREEZE:'1',AEGIS_QUALIFY_ON_START:'1'},stdio:'ignore'});
  const base='http://127.0.0.1:'+port;
  let health;
  for(let i=0;i<100;i++){try{health=await fetch(base+'/api/health');if(health.ok)break}catch{}if(child.exitCode!==null)throw Error('Frozen source stopped');await new Promise(r=>setTimeout(r,100))}
  assert.equal(health?.status,200);assert.equal((await health.json()).migrationFrozen,true);
  const write=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
  assert.equal(write.status,503);
  assert.equal((await fetch(base+'/api/state')).status,503);
  assert.deepEqual(readSnapshot(),before);
 }finally{
  if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill('SIGTERM');await exited}
  await rm(dir,{recursive:true,force:true});
 }
});
