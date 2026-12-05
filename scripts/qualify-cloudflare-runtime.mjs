/** Real workerd local persistence qualification, no Cloudflare account or production data. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {openPersistence} from '../security/persistence.mjs';
import {seed} from '../model.mjs';
import {emptyReviewJournal} from '../assurance/review-journal.mjs';
const wrangler=process.argv[2],dir=await mkdtemp(join(tmpdir(),'aegis-edge-'));
const password=randomBytes(24).toString('hex'),key=randomBytes(32).toString('hex'),base='http://127.0.0.1:38189';
const sourceDir=await mkdtemp(join(tmpdir(),'aegis-source-'));
const source=openPersistence(sourceDir);source.initialize(seed(),emptyReviewJournal());const prior=source.provision({userId:'migrated-analyst',tenantId:'migrated-lab',role:'analyst'});
const snapshot=source.exportPortable();
const added=source.provision({userId:'final-delta-analyst',tenantId:'migrated-lab',role:'analyst'});
const finalSnapshot=source.exportPortable();source.close();
assert.notEqual(finalSnapshot.receiptHash,snapshot.receiptHash);
const migrationSecret=randomBytes(32).toString('hex');
let child;
async function start(expected=snapshot.receiptHash,previous=null){
 child=spawn(wrangler,['dev','--local','--config','wrangler.private.json','--ip','127.0.0.1','--port','38189','--persist-to',dir,'--var','ADMIN_PASSWORD:'+password,'--var','SESSION_SECRET:'+key,'--var','MIGRATION_SECRET:'+migrationSecret,'--var','EXPECTED_SNAPSHOT_HASH:'+expected,...(previous?['--var','EXPECTED_BASE_SNAPSHOT_HASH:'+previous]:[])],{stdio:'inherit',env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});
 for(let i=0;i<120;i++){try{const r=await fetch(base+'/__migration/import');if(r.status===401||r.status===409)return}catch{}if(child.exitCode!==null)throw Error('workerd stopped');await new Promise(r=>setTimeout(r,500))}
 throw Error('workerd not ready');
}
async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const end=once(child,'exit');child.kill('SIGTERM');await end}child=null}
async function request(path,{body,headers={},expected=200}={}){const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});assert.equal(res.status,expected,path+' '+await res.clone().text());return res}
try{
 await start();
 await request('/api/state',{expected:503});
 await request('/__migration/receipt',{expected:401});
 await request('/__migration/receipt',{headers:{Authorization:'Bearer '+migrationSecret},expected:404});
 const imported=await(await request('/__migration/import',{headers:{Authorization:'Bearer '+migrationSecret},body:snapshot})).json();assert.equal(imported.receiptHash,snapshot.receiptHash);
 await stop();await start();
 assert.deepEqual(await(await request('/__migration/receipt',{headers:{Authorization:'Bearer '+migrationSecret}})).json(),imported);
 await stop();await start(finalSnapshot.receiptHash,'sha256:'+'0'.repeat(64));
 await request('/__migration/import',{headers:{Authorization:'Bearer '+migrationSecret},body:finalSnapshot,expected:400});
 await stop();await start(snapshot.receiptHash);
 assert.deepEqual(await(await request('/__migration/receipt',{headers:{Authorization:'Bearer '+migrationSecret}})).json(),imported);
 await stop();await start(finalSnapshot.receiptHash,snapshot.receiptHash);
 const refreshed=await(await request('/__migration/import',{headers:{Authorization:'Bearer '+migrationSecret},body:finalSnapshot})).json();
 assert.equal(refreshed.receiptHash,finalSnapshot.receiptHash);
 await request('/__migration/import',{headers:{Authorization:'Bearer '+migrationSecret},body:finalSnapshot,expected:400});
 await stop();await start(finalSnapshot.receiptHash);
 assert.deepEqual(await(await request('/__migration/receipt',{headers:{Authorization:'Bearer '+migrationSecret}})).json(),refreshed);
 await request('/api/tenant/cases',{headers:{Authorization:'Bearer '+prior.token}});
 await request('/api/tenant/cases',{headers:{Authorization:'Bearer '+added.token}});
 await request('/api/state',{expected:401});
 const demo=await(await request('/api/public/demo')).json();assert.equal(demo.synthetic,true);assert.equal(demo.evidenceCredited,false);
 await request('/login');
 const login=await request('/api/auth/login',{body:{password}}),cookie=login.headers.get('set-cookie').split(';')[0],headers={Cookie:cookie};
 const state=await(await request('/api/state',{headers})).json();
 const analyst=await(await request('/api/admin/principals',{headers,body:{userId:'edge-analyst',tenantId:'edge-lab',role:'analyst'},expected:201})).json();
 const token={Authorization:'Bearer '+analyst.token};
 const before=await(await request('/api/tenant/cases',{headers:token})).json();
 await stop();await start(finalSnapshot.receiptHash,finalSnapshot.receiptHash);
 await request('/__migration/import',{headers:{Authorization:'Bearer '+migrationSecret},body:finalSnapshot,expected:409});
 assert.deepEqual(await(await request('/api/state',{headers})).json(),state);
 assert.deepEqual(await(await request('/api/tenant/cases',{headers:token})).json(),before);
 await request('/api/admin/principals/revoke',{headers,body:{userId:'edge-analyst'}});
 await request('/api/tenant/cases',{headers:token,expected:401});
 await request('/api/auth/logout',{headers,body:{}});
 await request('/api/state',{headers,expected:401});
 console.log('AEGIS_WORKER_NATIVE_PASS persisted operator session, named principal, evidence state, revocation, logout, public fixture and private denial');
}finally{await stop();await rm(dir,{recursive:true,force:true});await rm(sourceDir,{recursive:true,force:true})}
