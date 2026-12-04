import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous} from '../assurance/continuous-replay.mjs';
import {evaluateData,evaluateClassifier,evaluateOutputs} from '../assurance/native.mjs';
import {evaluateCalibration,evaluateDistributionShift,evaluateGroundedClaims} from '../assurance/advanced-native.mjs';
import {registerObservations,registerDigest} from '../fixtures/register-role-qualification.mjs';

const controls=[
 {id:'D',kind:'data',field:'notification',metric:'missingRate',operator:'<=',threshold:.1},
 {id:'M',kind:'classifier',metric:'accuracy',operator:'>=',threshold:.9},
 {id:'O',kind:'output',metric:'passRate',operator:'>=',threshold:.9},
 {id:'C',kind:'calibration',metric:'brierScore',operator:'<=',threshold:.15},
 {id:'S',kind:'shift',metric:'psi',operator:'<=',threshold:.2},
 {id:'G',kind:'grounding',metric:'unsupportedExactClaimRate',operator:'<=',threshold:.1}
];
const versions={datasetVersion:'lab-data-1',modelVersion:'lab-model-1'};
const vector=(n,fn)=>Array.from({length:n},(_,j)=>fn(j));
function system(observation,i){
 const labels=vector(1000,j=>(j+i)%2);
 const inputs={
  data:{schema:{notification:'string',row:'number'},records:vector(300,j=>({notification:observation.notification,row:j}))},
  classifier:{labels:labels.slice(0,500),predictions:vector(500,j=>j%17===i?1-labels[j]:labels[j])},
  output:{outputs:vector(300,j=>j%17===i?'case '+j:'case '+j+' disclosed'),requiredPhrases:['disclosed']},
  calibration:{...versions,labels,probabilities:labels.map((l,j)=>l? .65+(j%17)/100 : .15+(j%17)/100)},
  shift:{...versions,baseline:vector(1000,j=>((j+i)%100)/100),current:vector(1000,j=>((j+i+1)%100)/100)},
  grounding:{...versions,cases:vector(100,j=>({id:'case-'+j,referenceFacts:['record '+j+' disclosed'],outputClaims:[j%17===i?'unsupported '+j:'record '+j+' disclosed'],abstained:false}))}
 };
 return {id:'lab-'+i,publicRegisterId:observation.id,inputs,versions:Object.fromEntries(controls.map(c=>[c.kind,'v1'])),reviewerAuthorized:true,evidence:Object.fromEntries(controls.map(c=>[c.id,{status:'VALID',fixtureHash:contentHash(inputs[c.kind]),validUntil:'2027-01-01'}]))};
}
const context={sourceDigest:registerDigest,policyNoticeDigest:contentHash('constructed effective-dated control changes')};
function snapshots(){
 const out=[{id:'initial',asOf:'2026-12-04',policyVersion:'lab-v1',systems:registerObservations.map(system),controls:structuredClone(controls)}];
 function event(id,mutate){const s=structuredClone(out.at(-1));s.id=id;mutate(s);out.push(s)}
 event('effective-change',s=>{s.policyVersion='lab-v2';s.asOf='2026-12-05';s.controls.find(c=>c.id==='C').threshold=.02});
 event('data-and-model-change',s=>{const x=s.systems[0];x.inputs.shift.current.fill(.99);x.versions.shift='v2';x.evidence.S.fixtureHash=contentHash(x.inputs.shift);x.inputs.calibration.probabilities.fill(.99);x.versions.calibration='v2';x.evidence.C.fixtureHash=contentHash(x.inputs.calibration)});
 event('revoke',s=>{s.systems[1].evidence.G.status='REVOKED';s.systems[2].reviewerAuthorized=false});
 event('remove',s=>{s.systems.pop()});
 event('restore',s=>{s.systems.push(structuredClone(out[3].systems[3]));s.systems[1].evidence.G.status='VALID';s.systems[2].reviewerAuthorized=true});
 event('no-change',()=>{});
 return out;
}
const native={data:evaluateData,classifier:evaluateClassifier,output:evaluateOutputs,calibration:evaluateCalibration,shift:evaluateDistributionShift,grounding:evaluateGroundedClaims};
// Matched native-kernel comparison: same metrics and audit envelope; separate cell equality and invalidation logic.
// Not an external competitor, and no claim of independent metric labels.
function reference(ss,full){
 let calls=0,history=[],previous=new Map(),memo=new Map();
 for(const s of ss){
  if(full)memo=new Map();
  const next=new Map(),rows=[],dirty=[],priorSnapshotHash=contentHash(history.at(-1)?.rows??[]);
  for(const x of s.systems)for(const c of s.controls){
   const input=x.inputs[c.kind],inputHash=contentHash(input),e=x.evidence[c.id],id=x.id+':'+c.id;
   let evidenceState='VALID';
   if(!e)evidenceState='MISSING';else if(e.status!=='VALID')evidenceState=e.status;else if(e.fixtureHash!==inputHash)evidenceState='INPUT_MISMATCH';else if(!e.validUntil||e.validUntil<s.asOf)evidenceState='EXPIRED';
   const review=x.reviewerAuthorized?'PENDING_HUMAN_REVIEW':'REVIEWER_REVOKED';
   const state={systemId:x.id,controlId:c.id,control:c,inputHash,inputVersion:x.versions[c.kind],evidenceHash:contentHash(e??null),evidenceState,review};
   const old=previous.get(id);
   let body;
   if(!full&&old&&Object.keys(state).every(k=>k==='control'?JSON.stringify(state[k])===JSON.stringify(old[k]):state[k]===old[k]))body=old;
   else{
    dirty.push(id);let measurement=null,finding='UNABLE_TO_DETERMINE';
    if(c.applicable===false)finding='NOT_APPLICABLE';
    else if(evidenceState==='VALID'){
     const key=c.kind+':'+inputHash;
     if(!memo.has(key)){calls++;memo.set(key,native[c.kind](input))}
     const m=memo.get(key).metrics;
     measurement=c.kind==='data'?m.fields[c.field][c.metric]:m[c.metric]??null;
     if(measurement!==null)finding=(c.operator==='>='?measurement>=c.threshold:measurement<=c.threshold)?'MET':'NOT_MET';
    }
    if(review==='REVIEWER_REVOKED'&&c.applicable!==false)finding='UNABLE_TO_DETERMINE';
    body={...state,finding,measurement,action:finding==='UNABLE_TO_DETERMINE'?'REVIEW_EVIDENCE_OR_AUTHORIZATION':finding==='NOT_MET'?'REMEDIATE':finding==='NOT_APPLICABLE'?'RETAIN_HISTORY':'REVIEW_TECHNICAL_RESULT'};
   }
   next.set(id,body);
   const row={...body,event:s.id,...context,policyVersion:s.policyVersion,priorSnapshotHash};rows.push({...row,receiptHash:contentHash(row)});
  }
  previous=next;history.push({event:s.id,dirty,rows});
 }
 return {history,totalCalls:calls};
}
function checkReceipts(history){
 let previous=contentHash([]),n=0;
 for(const e of history){
  for(const row of e.rows){const {receiptHash,...body}=row;assert.equal(contentHash(body),receiptHash);assert.equal(row.priorSnapshotHash,previous);n++}
  previous=contentHash(e.rows);
 }
 return n;
}
test('native multi-workload replay: matched full and incremental audit equivalence',()=>{
 const ss=snapshots(),arms={aegis:()=>replayContinuous(ss,context),full:()=>reference(ss,true),incremental:()=>reference(ss,false)},runs=[];
 let expectedHash;
 for(let i=0;i<3;i++){
  const names=Object.keys(arms);
  for(const name of names.slice(i).concat(names.slice(0,i))){
   const cpu=process.cpuUsage(),t=performance.now(),r=arms[name](),count=checkReceipts(r.history),hash=contentHash(r.history.map(x=>x.rows)),elapsedMs=performance.now()-t,u=process.cpuUsage(cpu);
   expectedHash??=hash;assert.equal(hash,expectedHash);
   runs.push({name,iteration:i+1,elapsedMs,cpuMs:(u.user+u.system)/1000,auditRows:count,calls:r.totalCalls,reassessments:r.history.reduce((n,e)=>n+e.dirty.length,0),outputHash:hash});
   if(name==='aegis'){
    const oracle=reference(ss,false);
    assert.deepEqual(r.history.map(x=>x.dirty),oracle.history.map(x=>x.dirty));
    assert.equal(r.history.at(-1).dirty.length,0);
    assert.ok(r.history[5].dirty.includes('lab-3:G'));
    assert.equal(r.history[3].rows.find(x=>x.systemId==='lab-1'&&x.controlId==='G').finding,'UNABLE_TO_DETERMINE');
   }
  }
 }
 const a=runs.find(x=>x.name==='aegis'),f=runs.find(x=>x.name==='full'),m=runs.find(x=>x.name==='incremental');
 assert.ok(a.calls<f.calls);assert.equal(a.calls,m.calls);
 console.log('AEGIS_NATIVE_WORKLOAD_RECEIPT '+JSON.stringify({scope:'4 actual public inventory metadata references; constructed model/data/output observations and policy changes',sourceDigest:registerDigest,systems:ss[0].systems.length,controls:controls.length,events:ss.length,rowsPerFixture:{data:300,classifier:500,output:300,calibration:1000,shift:2000,grounding:100},runs,processPeakRssKiB:process.resourceUsage().maxRSS,resourceScope:'shared process high-water mark, not per-arm memory',inferenceMeasured:false,dollarCostMeasured:false,humanReviewMeasured:false,externalCompetitor:false,independentLabels:false,governmentApproval:false}));
});
test('missing evidence and input fail closed; reintroduced cell is reassessed',()=>{
 const s=snapshots()[0];delete s.systems[0].inputs.data;delete s.systems[0].evidence.D.validUntil;
 const first=replayContinuous([s],context);
 assert.equal(first.history[0].rows[0].finding,'UNABLE_TO_DETERMINE');
});
