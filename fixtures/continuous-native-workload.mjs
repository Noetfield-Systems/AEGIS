import assert from 'node:assert/strict';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous,sealContinuousEvent} from '../assurance/continuous-replay.mjs';
import {evaluateData,evaluateClassifier,evaluateOutputs} from '../assurance/native.mjs';
import {evaluateCalibration,evaluateDistributionShift,evaluateGroundedClaims} from '../assurance/advanced-native.mjs';
import {registerObservations,registerDigest} from './register-role-qualification.mjs';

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
export const context={sourceDigest:registerDigest,policyNoticeDigest:contentHash('constructed effective-dated control changes')};
export function snapshots({size=4,density=null}={}){
 if(!Number.isInteger(size)||size<4||size>64||density!==null&&(!Number.isFinite(density)||density<0||density>1))throw TypeError('Invalid workload dimensions');
 const out=[{id:'initial',asOf:'2026-12-04',policyVersion:'lab-v1',systems:Array.from({length:size},(_,i)=>system(registerObservations[i%registerObservations.length],i)),controls:structuredClone(controls)}];
 if(density!==null)for(const x of out[0].systems){for(const c of controls){x.inputs[c.kind].contextId=x.id;x.evidence[c.id].fixtureHash=contentHash(x.inputs[c.kind])}}
 function event(id,mutate){const s=structuredClone(out.at(-1));s.id=id;mutate(s);out.push(s)}
 event('effective-change',s=>{s.policyVersion='lab-v2';s.asOf='2026-12-05';s.controls.find(c=>c.id==='C').threshold=.02});
 event('data-and-model-change',s=>{for(const x of s.systems.slice(0,density===null?1:Math.ceil(size*density))){x.inputs.shift.current.fill(.99);x.versions.shift='v2';x.evidence.S.fixtureHash=contentHash(x.inputs.shift);x.inputs.calibration.probabilities.fill(.99);x.versions.calibration='v2';x.evidence.C.fixtureHash=contentHash(x.inputs.calibration)}});
 event('revoke',s=>{s.systems[1].evidence.G.status='REVOKED';s.systems[2].reviewerAuthorized=false});
 event('remove',s=>{s.systems.pop()});
 event('restore',s=>{s.systems.push(structuredClone(out[3].systems[size-1]));s.systems[1].evidence.G.status='VALID';s.systems[2].reviewerAuthorized=true});
 event('no-change',()=>{});
 return out;
}
const native={data:evaluateData,classifier:evaluateClassifier,output:evaluateOutputs,calibration:evaluateCalibration,shift:evaluateDistributionShift,grounding:evaluateGroundedClaims};
// Matched native-kernel comparison: same metrics and audit envelope; separate cell equality and invalidation logic.
// Not an external competitor, and no claim of independent metric labels.
export function reference(ss,full){
 let calls=0,history=[],previous=new Map(),memo=new Map();
 for(const s of ss){
  if(full)memo=new Map();
  const callsBefore=calls,next=new Map(),rows=[],dirty=[],priorSnapshotHash=history.at(-1)?.eventReceipt.rowsHash??contentHash([]);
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
  previous=next;const eventReceipt=sealContinuousEvent(s,rows,history.at(-1)?.eventReceipt.receiptHash??null,context,history.length);history.push({event:s.id,dirty,rows,evaluationCalls:calls-callsBefore,eventReceipt});
 }
 return {history,totalCalls:calls};
}
export function checkReceipts(history){
 let previous=contentHash([]),previousEventHash=null,sequence=0,n=0;
 for(const e of history){
  for(const row of e.rows){const {receiptHash,...body}=row;assert.equal(contentHash(body),receiptHash);assert.equal(row.priorSnapshotHash,previous);n++}
  previous=contentHash(e.rows);const {receiptHash,...body}=e.eventReceipt;assert.equal(body.sequence,sequence++);assert.equal(body.event,e.event);assert.equal(body.previousEventHash,previousEventHash);assert.equal(body.rowsHash,previous);assert.equal(contentHash(body),receiptHash);previousEventHash=receiptHash;
 }
 return n;
}
