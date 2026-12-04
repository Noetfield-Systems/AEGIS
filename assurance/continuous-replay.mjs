/** Bounded extension of the existing native replay kernel. No persistent registry or scheduler. */
import {contentHash,assessReplayControl} from './replay.mjs';
import {evaluateData,evaluateClassifier,evaluateOutputs} from './native.mjs';
const evaluators={data:evaluateData,classifier:evaluateClassifier,output:evaluateOutputs};
export function cellState(system,control,asOf){
 const input=system.inputs[control.kind],inputHash=contentHash(input),evidence=system.evidence[control.id];
 const evidenceState=!evidence?'MISSING':evidence.status!=='VALID'?evidence.status:evidence.fixtureHash!==inputHash?'INPUT_MISMATCH':evidence.validUntil<asOf?'EXPIRED':'VALID';
 const review=system.reviewerAuthorized?'PENDING_HUMAN_REVIEW':'REVIEWER_REVOKED';
 return {systemId:system.id,controlId:control.id,control,inputHash,inputVersion:system.versions[control.kind],evidenceHash:contentHash(evidence??null),evidenceState,review};
}
export function replayContinuous(snapshots,{sourceDigest,policyNoticeDigest}={}){
 const history=[],previous=new Map(),cache=new Map();let totalCalls=0,totalRows=0;
 for(const snapshot of snapshots){
  const rows=[],dirty=[],callsBefore=totalCalls,prior=contentHash(history.at(-1)?.rows??[]);
  for(const s of snapshot.systems)for(const c of snapshot.controls){
   const state=cellState(s,c,snapshot.asOf),id=s.id+':'+c.id,key=contentHash(state),old=previous.get(id);
   let body;
   if(old?.key===key)body=old.body;
   else{
    dirty.push(id);
    const wrapped=Object.fromEntries(Object.entries(evaluators).map(([k,fn])=>[k,input=>{totalCalls++;totalRows+=k==='data'?input.records.length:k==='classifier'?input.labels.length:input.outputs.length;return fn(input)}]));
    const system={...s,evidence:{...s.evidence,[c.id]:{...s.evidence[c.id],status:state.evidenceState}}};
    const native=assessReplayControl(c,system,wrapped,cache);
    const finding=state.review==='REVIEWER_REVOKED'&&c.applicable!==false?'UNABLE_TO_DETERMINE':native.finding;
    body={...state,finding,measurement:native.measurement,action:finding==='UNABLE_TO_DETERMINE'?'REVIEW_EVIDENCE_OR_AUTHORIZATION':finding==='NOT_MET'?'REMEDIATE':finding==='NOT_APPLICABLE'?'RETAIN_HISTORY':'REVIEW_TECHNICAL_RESULT'};
    previous.set(id,{key,body});
   }
   const row={...body,event:snapshot.id,sourceDigest,policyNoticeDigest,policyVersion:snapshot.policyVersion,priorSnapshotHash:prior};
   rows.push({...row,receiptHash:contentHash(row)});
  }
  history.push({event:snapshot.id,dirty,rows,evaluationCalls:totalCalls-callsBefore});
 }
 return {history,totalCalls,totalRows};
}
