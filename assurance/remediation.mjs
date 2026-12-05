/** Tenant remediation is a bounded extension of the existing hash-chained journal.
 * This records technical workflow results, not legal approval or source attestation.
 */
import {contentHash,assessReplayControl,externalIdentityMatches} from './replay.mjs';
import {verifyReviewJournal} from './review-journal.mjs';
import {runNative} from './native.mjs';
const fail=m=>{throw TypeError(m)};
const isHash=x=>typeof x==='string'&&/^sha256:[0-9a-f]{64}$/.test(x);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const reasons=x=>typeof x==='string'&&x.trim().length>=12&&x.length<=1200;
const eventsFor=(j,receipt,id)=>j.events.filter(x=>x.scope==='TECHNICAL_REMEDIATION'&&x.caseReceiptHash===receipt&&x.targetId===id);
export function remediationTargets(result,input){
 return result.findingsTrace.filter(f=>['NOT_MET','PARTIALLY_MET','UNABLE_TO_DETERMINE'].includes(f.recomputedCurrent)).map(f=>{
  const control=input.replay.after.controls.find(c=>c.id===f.controlId),a=input.replay.assessments.find(a=>a.id===f.assessmentId);
  if(!control||!a||!isHash(f.evidenceInputHash))fail('Remediation requires a recorded control and original evidence');
  return {id:contentHash({assessment:f.assessmentId,control:f.controlId}),assessmentId:f.assessmentId,systemId:a.systemId,control,originalInputHash:f.evidenceInputHash,originalFinding:f.recomputedCurrent,sourceDigest:f.currentSourceDigest};
 });
}
export function appendRemediation(j,p,actor,at,{activeAnalyst,activeInterpretation}){
 verifyReviewJournal(j);
 if(!p||!isHash(p.caseReceiptHash)||!isHash(p.targetId)||!reasons(p.reason)||!Number.isFinite(Date.parse(at)))fail('Invalid remediation request');
 if(j.events.length>=5000)fail('Journal capacity exhausted');
 const c=j.cases.find(x=>x.receiptHash===p.caseReceiptHash),target=c?.remediationTargets?.find(x=>x.id===p.targetId);
 if(!target||!c.interpretationReceipt)fail('Source-linked recorded remediation target required');
 const prior=eventsFor(j,p.caseReceiptHash,p.targetId).at(-1),reviewer=actor.role==='reviewer',analyst=actor.role==='analyst';
 const action=p.action;let status,assignee=prior?.assignee??null,resolution=null;
 if(action==='ASSIGN'){
  if(!reviewer||prior&&!['ESCALATED','FAILED'].includes(prior.status)||!validId(p.assignee)||!activeAnalyst(p.assignee))fail('Active reviewer and same-tenant analyst assignment required');
  if(!activeInterpretation(c.interpretationReceipt))fail('Active interpretation required');assignee=p.assignee;status='ASSIGNED';
 }else if(action==='RESOLVE'){
  if(!analyst||!prior||prior.status!=='ASSIGNED'||assignee!==actor.userId||!activeAnalyst(assignee)||!activeInterpretation(c.interpretationReceipt))fail('Active assigned analyst and interpretation required');
  if(!p.fixture||typeof p.fixture!=='object'||Array.isArray(p.fixture))fail('Refreshed fixture required');
  const inputHash=contentHash(p.fixture);if(inputHash===target.originalInputHash)fail('Refreshed input must differ from original');
  const refresh={kind:'CALLER_SUPPLIED_REFRESH_NOT_SOURCE_ATTESTED',caseReceiptHash:c.receiptHash,targetId:target.id,inputHash,recordedAt:at,actorUserId:actor.userId};
  // A strict external refresh requires an explicitly supplied, matching identity;
  // this is caller-supplied integrity linkage, not an external source attestation.
  if(!externalIdentityMatches(target.control,p.fixture,{externalIdentity:p.externalIdentity}))fail('Refreshed external identity missing or mismatched');
  if(p.externalIdentity!==undefined)refresh.externalIdentity=structuredClone(p.externalIdentity);
  const evidence={status:'VALID',fixtureHash:inputHash,refreshReceipt:contentHash(refresh),...(p.externalIdentity===undefined?{}:{externalIdentity:structuredClone(p.externalIdentity)})};
  const native=assessReplayControl(target.control,{inputs:{[target.control.kind]:p.fixture},evidence:{[target.control.id]:evidence}},{[target.control.kind]:fixture=>runNative({mode:target.control.kind,input:fixture})},new Map());
  resolution={refresh,evidence,native,receiptHash:contentHash({refresh,evidence,native})};status=native.finding==='MET'?'RESOLVED':'FAILED';
 }else if(action==='ESCALATE'){
  if(!reviewer||!prior||!['ASSIGNED','FAILED','RESOLVED'].includes(prior.status))fail('Active reviewer and unresolved target required');status='ESCALATED';
 }else if(action==='CLOSE'){
  if(!reviewer||!prior||prior.status!=='RESOLVED'||prior.resolution?.native.finding!=='MET'||!activeAnalyst(assignee)||!activeInterpretation(c.interpretationReceipt)||actor.userId===assignee)fail('Verified resolution and active reviewer required for closure');
  status='CLOSED';
 }else fail('Unsupported remediation action');
 const event={id:'REMEDIATION-'+String(j.events.length+1).padStart(6,'0'),scope:'TECHNICAL_REMEDIATION',caseReceiptHash:c.receiptHash,targetId:target.id,action,status,assignee,actorUserId:actor.userId,actorRole:actor.role,reason:p.reason.trim(),recordedAt:at,priorTargetEventHash:prior?.eventHash??null,prevHash:j.events.at(-1)?.eventHash??null,resolution,closureResolutionHash:action==='CLOSE'?prior.resolution.receiptHash:null,legalApplicability:'UNDETERMINED',iscEvidenceCredited:false};
 const record={...event,eventHash:contentHash(event)};return {journal:{...j,events:[...j.events,record]},event:record};
}
