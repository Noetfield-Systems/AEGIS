/** Bounded extension of the existing native replay kernel. No persistent registry or scheduler. */
import {contentHash,prepareReplayInput,externalIdentityMatches} from './replay.mjs';
import {evaluateData,evaluateClassifier,evaluateOutputs} from './native.mjs';
import {evaluateCalibration,evaluateDistributionShift,evaluateGroundedClaims} from './advanced-native.mjs';
const evaluators={data:evaluateData,classifier:evaluateClassifier,output:evaluateOutputs,calibration:evaluateCalibration,shift:evaluateDistributionShift,grounding:evaluateGroundedClaims};
const inputRows=(kind,input)=>({data:()=>input.records.length,classifier:()=>input.labels.length,output:()=>input.outputs.length,calibration:()=>input.labels.length,shift:()=>input.baseline.length+input.current.length,grounding:()=>input.cases.length})[kind]();
// Date-only contract: evidence valid through its UTC calendar day, inclusive.
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function cellState(system,control,asOf){
 return cellStateWithHash(system,control,asOf,contentHash(system.inputs?.[control.kind]??null));
}
function cellStateWithHash(system,control,asOf,inputHash){
 const input=system.inputs?.[control.kind],evidence=system.evidence?.[control.id];
 if(!validDate(asOf))throw TypeError('Snapshot asOf must be a valid UTC calendar date');
 const evidenceState=!evidence?'MISSING':input==null?'INPUT_MISSING':evidence.status!=='VALID'?(typeof evidence.status==='string'&&evidence.status?evidence.status:'INVALID'):evidence.fixtureHash!==inputHash?'INPUT_MISMATCH':!externalIdentityMatches(control,input,evidence)?'EXTERNAL_IDENTITY_MISMATCH':!validDate(evidence.validUntil)?'INVALID_EXPIRATION':evidence.validUntil<asOf?'EXPIRED':'VALID';
 const review=system.reviewerAuthorized===true?'PENDING_HUMAN_REVIEW':'REVIEWER_REVOKED';
 return {systemId:system.id,controlId:control.id,control,inputHash,inputVersion:system.versions?.[control.kind],evidenceHash:contentHash(evidence??null),evidenceState,review};
}
// Event-level lineage complements the legacy per-row chain. Empty snapshots
// still carry a receipt, and effective-date corrections are explicitly bound.
// A digest is tamper-evident only when compared with a trusted retained anchor.
export function sealContinuousEvent(snapshot,rows,previousEventHash,context={},sequence){
 if(!validDate(snapshot.asOf))throw TypeError('Snapshot asOf must be a valid UTC calendar date');
 const body={schema:'aegis.continuous-event.v1',sequence,event:snapshot.id,asOf:snapshot.asOf,policyVersion:snapshot.policyVersion,sourceDigest:context.sourceDigest,policyNoticeDigest:context.policyNoticeDigest,rowsHash:contentHash(rows),previousEventHash};
 return {...body,receiptHash:contentHash(body)};
}
export function replayContinuous(snapshots,{sourceDigest,policyNoticeDigest}={}){
 const history=[],previous=new Map(),cache=new Map();let totalCalls=0,totalRows=0;
 const wrapped=Object.fromEntries(Object.entries(evaluators).map(([k,fn])=>[k,input=>{totalCalls++;totalRows+=inputRows(k,input);return fn(input)}]));
 for(const snapshot of snapshots){
  if(!validDate(snapshot.asOf))throw TypeError('Snapshot asOf must be a valid UTC calendar date');
  const active=new Set();
  const previousEvent=history.at(-1)?.eventReceipt;
  const rows=[],dirty=[],callsBefore=totalCalls,prior=previousEvent?.rowsHash??contentHash([]);
  for(const s of snapshot.systems)for(const c of snapshot.controls){
   const prepared=prepareReplayInput(s.inputs?.[c.kind]);
   const state=cellStateWithHash(s,c,snapshot.asOf,prepared.inputHash),id=s.id+':'+c.id,cellId=JSON.stringify([s.id,c.id]),key=contentHash(state),old=previous.get(cellId);
   active.add(cellId);
   let body;
   if(old?.key===key)body=old.body;
   else{
    dirty.push(id);
    const native=prepared.assess(c,{...s.evidence?.[c.id],status:state.evidenceState},wrapped,cache);
    const finding=state.review==='REVIEWER_REVOKED'&&c.applicable!==false?'UNABLE_TO_DETERMINE':native.finding;
    body={...state,finding,measurement:native.measurement,action:finding==='UNABLE_TO_DETERMINE'?'REVIEW_EVIDENCE_OR_AUTHORIZATION':finding==='NOT_MET'?'REMEDIATE':finding==='NOT_APPLICABLE'?'RETAIN_HISTORY':'REVIEW_TECHNICAL_RESULT'};
    previous.set(cellId,{key,body});
   }
   const row={...body,event:snapshot.id,sourceDigest,policyNoticeDigest,policyVersion:snapshot.policyVersion,priorSnapshotHash:prior};
   rows.push({...row,receiptHash:contentHash(row)});
  }
  for(const id of previous.keys())if(!active.has(id))previous.delete(id);
  const eventReceipt=sealContinuousEvent(snapshot,rows,previousEvent?.receiptHash??null,{sourceDigest,policyNoticeDigest},history.length);
  history.push({event:snapshot.id,dirty,rows,evaluationCalls:totalCalls-callsBefore,eventReceipt});
 }
 return {history,totalCalls,totalRows};
}
