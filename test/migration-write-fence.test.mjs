import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import net from 'node:net';
import {openPersistence} from '../security/persistence.mjs';
import {seed} from '../model.mjs';
import {emptyReviewJournal} from '../assurance/review-journal.mjs';
test('source fence preserves imported data and disables mutating startup, rollback restores normal operation',{timeout:25000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'aegis-fence-'));
 const listener=net.createServer();
 await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
 const port=listener.address().port;
 await new Promise(resolve=>listener.close(resolve));
 const base='http://127.0.0.1:'+port,password=randomBytes(24).toString('hex'),key=randomBytes(32).toString('hex');
 let child=null;
 const source=openPersistence(dir);source.initialize(seed(),emptyReviewJournal());
 const principal=source.provision({userId:'fence-reader',tenantId:'fence-tenant',role:'analyst'});
 const original=source.exportPortable();source.close();
 async function start(fence){
  child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),ADMIN_PASSWORD:password,SESSION_SECRET:key,DATA_DIR:dir,AEGIS_MIGRATION_READ_ONLY:fence?'1':'0',AEGIS_QUALIFY_ON_START:fence?'1':'0',RAILWAY_ENVIRONMENT_ID:'',AEGIS_MIGRATION_RUN_ID:''},stdio:'ignore'});
  for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)return}catch{}if(child.exitCode!==null)throw Error('server stopped');await new Promise(r=>setTimeout(r,100))}
  throw Error('server failed to start');
 }
 async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const end=once(child,'exit');child.kill('SIGTERM');await end}child=null}
 const post=(route,body={},headers={})=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 try{
  await start(true);
  assert.equal((await fetch(base+'/api/public/demo')).status,200);
  assert.equal((await fetch(base+'/api/tenant/cases',{headers:{Authorization:'Bearer '+principal.token}})).status,200);
  for(const route of ['/api/auth/login','/api/tenant/cases','/api/admin/principals','/api/tenant/retention/purge-expired','/api/record','/api/delete']){
   const result=await post(route,{password},{Authorization:'Bearer '+principal.token});
   assert.equal(result.status,503,route);assert.equal(result.headers.get('retry-after'),'60');
  }
  await stop();const fenced=openPersistence(dir);assert.equal(fenced.exportPortable().receiptHash,original.receiptHash);fenced.close();
  await start(false);assert.equal((await post('/api/auth/login',{password})).status,200);
 }finally{await stop();await rm(dir,{recursive:true,force:true})}
});
