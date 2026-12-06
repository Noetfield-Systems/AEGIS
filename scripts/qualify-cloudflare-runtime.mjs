/** Real workerd local persistence qualification, no Cloudflare account or production data. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {contentHash} from '../assurance/replay.mjs';
import {DatabaseSync} from 'node:sqlite';
import {openPersistence} from '../security/persistence.mjs';
import {exportLogical} from '../security/portable-snapshot.mjs';
import {seed} from '../model.mjs';
import {appendCase,emptyReviewJournal} from '../assurance/review-journal.mjs';
import {runNative} from '../assurance/native.mjs';
import {integratedFixture} from '../fixtures/integrated.mjs';
const wrangler=process.argv[2],dir=await mkdtemp(join(tmpdir(),'aegis-edge-'));
const password=randomBytes(24).toString('hex'),key=randomBytes(32).toString('hex'),base='http://127.0.0.1:38189';
const sourceDir=await mkdtemp(join(tmpdir(),'aegis-source-'));
const source=openPersistence(sourceDir);source.initialize(seed(),emptyReviewJournal());const prior=source.provision({userId:'migrated-analyst',tenantId:'migrated-lab',role:'analyst'});source.close();
const db=new DatabaseSync(join(sourceDir,'aegis.sqlite'),{readOnly:true});const snapshot=exportLogical(db);db.close();const migrationSecret=randomBytes(32).toString('hex');
let child,currentSnapshotHash=snapshot.receiptHash;
async function start({maintenance=false,destinationHash=null}={}){
 child=spawn(wrangler,['dev','--local','--config','wrangler.private.json','--ip','127.0.0.1','--port','38189','--persist-to',dir,'--var','ADMIN_PASSWORD:'+password,'--var','SESSION_SECRET:'+key,'--var','MIGRATION_SECRET:'+migrationSecret,'--var','EXPECTED_SNAPSHOT_HASH:'+currentSnapshotHash,...(maintenance?['--var','AEGIS_MIGRATION_MAINTENANCE:1']:[]),...(destinationHash?['--var','EXPECTED_DESTINATION_SNAPSHOT_HASH:'+destinationHash]:[])],{stdio:'inherit',env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});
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
 // Mutate the source after the initial import, then replace only the exact
 // prior destination in maintenance mode. No live destination writes allowed.
 const changed=openPersistence(sourceDir);
 const second=changed.provision({userId:'final-reviewer',tenantId:'migrated-lab',role:'reviewer'});
 const input=integratedFixture();
 const result=runNative({mode:'integrated',input});
 const sourceAnalyst=changed.authenticate('Bearer '+prior.token);
 changed.updateTenant(sourceAnalyst,emptyReviewJournal,
  journal=>appendCase(journal,result,'2026-12-05T20:00:00Z',undefined,undefined,input),['analyst'],'record-case');
 changed.close();
 const finalDb=new DatabaseSync(join(sourceDir,'aegis.sqlite'),{readOnly:true});
 const finalSnapshot=exportLogical(finalDb);finalDb.close();
 assert.notEqual(finalSnapshot.receiptHash,snapshot.receiptHash);
 await stop();currentSnapshotHash=finalSnapshot.receiptHash;
 await start({maintenance:true,destinationHash:snapshot.receiptHash});
 await request('/api/state',{expected:503});
 await request('/__migration/qualify',{headers:{Authorization:'Bearer '+migrationSecret},body:{},expected:409});
 await request('/__migration/import',{headers:{Authorization:'Bearer '+migrationSecret},body:{...finalSnapshot,receiptHash:'sha256:'+'0'.repeat(64)},expected:400});
 // A rejected import must not prevent a subsequent valid conditional replacement.
 const finalReceipt=await(await request('/__migration/import',{headers:{Authorization:'Bearer '+migrationSecret},body:finalSnapshot})).json();
 assert.equal(finalReceipt.receiptHash,finalSnapshot.receiptHash);
 assert.deepEqual(finalReceipt.counts,Object.fromEntries(Object.entries(finalSnapshot.tables).map(([k,v])=>[k,v.length])));
 await request('/__migration/qualify',{body:{},expected:401});
 const qualification=await(await request('/__migration/qualify',{headers:{Authorization:'Bearer '+migrationSecret},body:{}})).json();
 assert.equal(qualification.status,'PASS');
 assert.equal(qualification.receiptHash,finalSnapshot.receiptHash);
 assert.deepEqual(qualification.steps,['anonymous-private-denial','configured-operator-login','authenticated-session','imported-state-read','native-evaluation','report-en','report-fr','logout','revoked-session-denial','portable-snapshot-unchanged']);
 assert.equal(qualification.sourceCredentialParity,false);
 assert.equal(qualification.publicRouteVerified,false);
 await request('/api/state',{expected:503});
 assert.deepEqual(await(await request('/__migration/receipt',{headers:{Authorization:'Bearer '+migrationSecret}})).json(),finalReceipt);
 await stop();await start();
 assert.deepEqual(await(await request('/__migration/receipt',{headers:{Authorization:'Bearer '+migrationSecret}})).json(),finalReceipt);
 const reviewerHeaders={Authorization:'Bearer '+second.token};
 const analystHeaders={Authorization:'Bearer '+prior.token};
 const readCases=async headers=>(await request('/api/tenant/cases',{headers})).json();
 const migrated=await readCases(reviewerHeaders);
 assert.deepEqual(migrated.reviewerInbox,[{receiptHash:result.receiptHash,pendingDecision:true,pendingClosures:0}]);
 assert.equal((await readCases(analystHeaders)).reviewerInbox,undefined);
 const detail=await (await request('/api/tenant/case-detail?receipt='+encodeURIComponent(result.receiptHash),{headers:reviewerHeaders})).json();
 assert.equal(detail.reconstructed,true);
 assert.equal(detail.result.receiptHash,result.receiptHash);
 await request('/api/state',{expected:401});
 const demo=await(await request('/api/public/demo')).json();assert.equal(demo.synthetic,true);assert.equal(demo.evidenceCredited,false);
 await request('/login');
 const login=await request('/api/auth/login',{body:{password}}),cookie=login.headers.get('set-cookie').split(';')[0],headers={Cookie:cookie};
 const state=await(await request('/api/state',{headers})).json();
 const analyst=await(await request('/api/admin/principals',{headers,body:{userId:'edge-analyst',tenantId:'edge-lab',role:'analyst'},expected:201})).json();
 const token={Authorization:'Bearer '+analyst.token};
 const before=await(await request('/api/tenant/cases',{headers:token})).json();
 const data={schema:{x:'string'},records:[{x:'ok'}]};
 const temporal={streamId:'operational-source',revision:1,snapshot:{id:'source-v1',asOf:'2026-12-01',policyVersion:'v1',controls:[{id:'C',kind:'data',metric:'missingRate',field:'x',operator:'<=',threshold:0}],systems:[{id:'S',versions:{data:'v1'},inputs:{data},reviewerAuthorized:true,evidence:{C:{status:'VALID',fixtureHash:contentHash(data),validUntil:'2026-12-30'}}}]}};
 const append=async(body,headers,expected)=>(await request('/api/tenant/temporal/observations',{body,headers,expected})).json();
 const first=await append(temporal,analystHeaders,201);
 const retry=await append(temporal,analystHeaders,200);assert.equal(retry.created,false);assert.equal(retry.observation.receiptHash,first.observation.receiptHash);
 await append({...temporal,revision:2},reviewerHeaders,403);
 await new Promise(r=>setTimeout(r,25));
 const changedTemporal=structuredClone(temporal);changedTemporal.revision=2;changedTemporal.snapshot.systems[0].evidence.C.status='REVOKED';
 const revoked=await append(changedTemporal,analystHeaders,201);
 const query=async(knownAt,headers=reviewerHeaders,expected=200)=>(await request('/api/tenant/temporal/query?'+new URLSearchParams({streamId:temporal.streamId,validOn:'2026-12-02',knownAt}),{headers,expected})).json();
 const earlier=await query(first.observation.createdAt),later=await query(revoked.observation.createdAt);
 assert.equal(earlier.result.history.at(-1).rows[0].finding,'MET');assert.equal(later.result.history.at(-1).rows[0].finding,'UNABLE_TO_DETERMINE');
 await query(first.observation.createdAt,token,400);await query(first.observation.createdAt,{},401);
 await stop();await start();
 assert.deepEqual(await query(first.observation.createdAt),earlier);assert.deepEqual(await query(revoked.observation.createdAt),later);
 assert.equal((await(await request('/api/tenant/temporal/streams',{headers:reviewerHeaders})).json()).streams[0].observations,2);
 console.log('AEGIS_DURABLE_TEMPORAL_PASS server knowledge time, immutable revisions, prior/current native findings, cross-tenant denial, restart readback');

 assert.deepEqual(await(await request('/api/state',{headers})).json(),state);
 assert.deepEqual(await readCases(reviewerHeaders),migrated);
 assert.deepEqual(await(await request('/api/tenant/cases',{headers:token})).json(),before);
 await request('/api/admin/principals/revoke',{headers,body:{userId:'edge-analyst'}});
 await request('/api/tenant/cases',{headers:token,expected:401});
 await request('/api/auth/logout',{headers,body:{}});
 await request('/api/state',{headers,expected:401});
 console.log('AEGIS_WORKER_NATIVE_PASS persisted operator session, named principal, evidence state, revocation, logout, public fixture and private denial');
}finally{await stop();await rm(dir,{recursive:true,force:true});await rm(sourceDir,{recursive:true,force:true})}
