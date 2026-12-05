/** Actual identity-refresh evidence through existing replay and named tenant API. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';import {once} from 'node:events';import {randomBytes,createHash} from 'node:crypto';import net from 'node:net';
import {contentHash} from '../assurance/replay.mjs';import {replayContinuous} from '../assurance/continuous-replay.mjs';import {runNative} from '../assurance/native.mjs';
const [mode,old,out]=process.argv.slice(2);
const read=async(dir,name)=>JSON.parse(await readFile(join(dir,name),'utf8'));
const digest=async(dir,name)=>'sha256:'+createHash('sha256').update(await readFile(join(dir,name))).digest('hex');
const prev=await read(old,'runtime-receipt.json'),r=await read(out,'refresh-receipt.json'),heldout=await read(old,'heldout-input.json'),cohort=await read(out,'cohort-input.json');
for(const [key,dir,file] of [['oldModelHash',old,'model.onnx'],['sourceDatasetHash',old,'dataset.json'],['replacementModelHash',out,'replacement.onnx'],['fullInputHash',old,'heldout-input.json'],['replacementOutputHash',out,'replacement-output.json'],['cohortDatasetHash',out,'cohort.json'],['cohortInputHash',out,'cohort-input.json'],['cohortOutputHash',out,'cohort-output.json'],['priorRuntimeReceiptHash',old,'runtime-receipt.json']])assert.equal(r[key],await digest(dir,file));
assert.equal(prev.actualOutputHash,await digest(old,'runtime-output.json'));assert.equal(prev.modelHash,r.oldModelHash);assert.equal(prev.datasetHash,r.sourceDatasetHash);assert.equal(prev.inputHash,r.fullInputHash);
const build=(input,output,modelHash,datasetHash,evaluationInputHash,actualOutputHash)=>({labels:input.labels,predictions:output.predictions,externalIdentity:{modelHash,datasetHash,evaluationInputHash,actualOutputHash}});
const prior=build(heldout,await read(old,'runtime-output.json'),r.oldModelHash,r.sourceDatasetHash,r.fullInputHash,prev.actualOutputHash);
const changed=build(heldout,await read(out,'replacement-output.json'),r.replacementModelHash,r.sourceDatasetHash,r.fullInputHash,r.replacementOutputHash);
const subset=build(cohort,await read(out,'cohort-output.json'),r.replacementModelHash,r.cohortDatasetHash,r.cohortInputHash,r.cohortOutputHash);
assert.notEqual(prior.externalIdentity.modelHash,changed.externalIdentity.modelHash);assert.notEqual(changed.externalIdentity.datasetHash,subset.externalIdentity.datasetHash);
const c={id:'C-MODEL',kind:'classifier',metric:'accuracy',operator:'>=',threshold:.9,requireExternalIdentity:true};
const evidence=(f,identity=f.externalIdentity,status='VALID')=>({status,fixtureHash:contentHash(f),externalIdentity:identity,validUntil:'2027-01-01'});
const cases=[['original',prior,evidence(prior)],['model-replaced-stale',changed,evidence(changed,prior.externalIdentity)],['model-refresh',changed,evidence(changed)],['cohort-changed-stale',subset,evidence(subset,changed.externalIdentity)],['cohort-refresh',subset,evidence(subset)],['revoked',subset,evidence(subset,subset.externalIdentity,'REVOKED')],['restored',subset,evidence(subset)]];
const snapshots=cases.map(([id,f,e])=>({id,asOf:'2026-12-04',policyVersion:'simulated-v1',controls:[c],systems:[{id:'external-model',reviewerAuthorized:true,versions:{classifier:contentHash(f.externalIdentity)},inputs:{classifier:f},evidence:{[c.id]:e}}]}));
const result=replayContinuous(snapshots,{sourceDigest:contentHash({scope:'simulated technical control only',control:c}),policyNoticeDigest:contentHash({scope:'simulated qualification event sequence',version:'simulated-v1'})});const rows=result.history.map(h=>h.rows[0]);for(const i of [1,3,5]){assert.equal(rows[i].finding,'UNABLE_TO_DETERMINE');assert.equal(result.history[i].evaluationCalls,0)}
for(const i of [0,2,4,6])assert.equal(rows[i].finding,runNative({mode:'classifier',input:cases[i][1]}).metrics.accuracy>=.9?'MET':'NOT_MET');
assert.equal(rows[1].evidenceState,'EXTERNAL_IDENTITY_MISMATCH');assert.equal(rows[3].evidenceState,'EXTERNAL_IDENTITY_MISMATCH');assert.equal(rows[0].inputHash,contentHash(prior));
function historic(f,e,id){return {scenarioId:id,before:{version:'lab-v1',controls:[{...c,threshold:.8}]},after:{version:'lab-v2',controls:[c]},systems:[{id:'external-model',controlIds:[c.id],inputs:{classifier:f},evidence:{[c.id]:e}}],assessments:[{id:'record-'+id,systemId:'external-model',status:'completed',policyVersion:'lab-v1',inputHashes:{classifier:contentHash(f)},findings:{[c.id]:'UNABLE_TO_DETERMINE'}}]}}
const queries=cases.map(([id,f,e])=>({mode:'golden-replay',input:historic(f,e,id)}));
const expected=queries.map(q=>runNative(q));
for(let i=0;i<expected.length;i++)assert.equal(expected[i].assessmentsReplayed[0].controlChanges[0].recomputedAfter.finding,rows[i].finding);
const urn=h=>'urn:sha256:'+h.slice(7);
const provenance={'@context':{'prov':'http://www.w3.org/ns/prov#','aegis':'https://aegis.noetfield.com/ns#'},'@graph':cases.map(([id,f],i)=>({'@id':urn(rows[i].receiptHash),'@type':'prov:Entity','prov:wasDerivedFrom':Object.values(f.externalIdentity).map(h=>({'@id':urn(h)})),'aegis:event':id,'aegis:finding':rows[i].finding}))};
const make=()=>{const body={schema:'aegis.actual-model-identity-refresh.v1',priorRuntimeReceiptHash:r.priorRuntimeReceiptHash,executionReceiptHash:contentHash(r),snapshots,result,tenantReplayResults:expected,provenance,externalSourceAttested:false,sovereignHostingVerified:false,limitations:['Actual distinct trained model and actual inference; derived subset of original public non-federal Iris holdout, not an independent dataset.','Digest equality and separate process readback, not third-party attestation or legal approval.','Simulated technical thresholds and role; no comparative superiority claim.']};return {...body,receiptHash:contentHash(body)}};
if(mode==='verify'){const actual=await read(out,'identity-refresh.json');const {receiptHash,...body}=actual;assert.equal(contentHash(body),receiptHash);assert.deepEqual(actual,JSON.parse(JSON.stringify(make())));console.log('AEGIS_IDENTITY_REFRESH_READBACK '+make().receiptHash)}
else if(mode==='run'){
 const dir=await mkdtemp(join(tmpdir(),'aegis-id-refresh-')),password=randomBytes(24).toString('hex'),secret=randomBytes(32).toString('hex');
 const port=await new Promise(resolve=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})});
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,ADMIN_PASSWORD:password,SESSION_SECRET:secret,AEGIS_QUALIFY_ON_START:'0'},stdio:['ignore','ignore','inherit']});
 try{const url='http://127.0.0.1:'+port;let ready=false;for(let i=0;i<100;i++){try{if((await fetch(url+'/api/auth/status')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert(ready);
 const post=async(path,body,headers={},status=200)=>{const res=await fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});assert.equal(res.status,status,path+' '+await res.clone().text());return res};
 const login=await post('/api/auth/login',{password});const principal=await(await post('/api/admin/principals',{userId:'identity-analyst',tenantId:'identity-lab',role:'analyst'},{Cookie:login.headers.get('set-cookie').split(';')[0]},201)).json();
 const headers={Authorization:'Bearer '+principal.token};await post('/api/tenant/run',queries[0],{},401);
 for(let i=0;i<queries.length;i++){const actual=await(await post('/api/tenant/run',queries[i],headers)).json();assert.deepEqual(actual.result,expected[i])}
 const receipt=make();await writeFile(join(out,'identity-refresh.json'),JSON.stringify(receipt,null,2)+'\n');
 console.log('AEGIS_IDENTITY_REFRESH '+JSON.stringify({receiptHash:receipt.receiptHash,events:rows.map((row,i)=>({id:cases[i][0],finding:row.finding,evidenceState:row.evidenceState,metric:row.measurement,n:cases[i][1].labels.length,calls:result.history[i].evaluationCalls})),modelHash:r.replacementModelHash,cohortDatasetHash:r.cohortDatasetHash,sovereignHostingVerified:false}));
 }finally{if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done}await rm(dir,{recursive:true,force:true})}
}else throw Error('run|verify OLD REFRESH');
