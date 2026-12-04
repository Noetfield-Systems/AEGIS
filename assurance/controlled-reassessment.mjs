// Controlled evaluation of versioned scope, evidence and separable native checks.
// A laboratory technical result, never a government or human compliance finding.
import {contentHash} from './replay.mjs';
import {evaluateClassifier,runNative} from './native.mjs';
import {assuranceDimensions} from './confidence.mjs';
const asOf='2026-12-04T00:00:00Z';
export function controlledReassessment(c,sourceDigest){
 if(!c||!['completed','active','future'].includes(c.stage)||!['modified','added','retired','replaced','unchanged'].includes(c.change)||!['valid','missing','revoked','stale','conflicting'].includes(c.evidence)||!Array.isArray(c.checks)||c.checks.length>20||c.checks.some(x=>typeof x!=='boolean')||typeof c.applicable!=='boolean'||typeof c.approved_mapping!=='boolean'||!/^sha256:[0-9a-f]{64}$/.test(sourceDigest))throw TypeError('Invalid controlled reassessment');
 const input={labels:c.checks.map(()=>1),predictions:c.checks.map(Number)},inputHash=contentHash(input);
 const old={id:'C-LAB',kind:'classifier',metric:'accuracy',operator:'>=',threshold:0};
 const next={...old,threshold:1,...(c.checks.length>1?{partialThreshold:1/c.checks.length}:{})};
 const before={version:'lab-before',controls:c.change==='added'?[]:[old]};
 const after={version:'lab-after',controls:c.change==='retired'?[{id:old.id,applicable:false}]:c.change==='unchanged'?[old]:[next]};
 const affectedScope=c.applicable||c.change==='retired';
 const systems=[{id:c.id,controlIds:affectedScope?[old.id]:[],inputs:{classifier:input},evidence:{[old.id]:{status:c.evidence==='valid'&&c.approved_mapping?'VALID':'INVALID',fixtureHash:inputHash,sourceDigest}}}];
 const historical={id:'H-'+c.id,systemId:c.id,status:'completed',policyVersion:before.version,inputHashes:{classifier:inputHash},findings:{[old.id]:'MET'}};
 const replay=runNative({mode:'golden-replay',input:{scenarioId:c.id,before,after,systems,assessments:c.stage==='completed'?[historical]:[]}});
 const affected=replay.affectedSystems.some(x=>x.systemId===c.id);
 const measurement=evaluateClassifier(input);const accuracy=measurement.metrics.accuracy;
 const nativeFinding=accuracy===null?'UNABLE_TO_DETERMINE':accuracy===1?'MET':accuracy===0?'NOT_MET':'PARTIALLY_MET';
 const dimensions=assuranceDimensions({technicalFinding:nativeFinding,sourceAuthority:'CAPTURED_OFFICIAL_BYTES',expectedDigest:inputHash,asOf,evidence:{payload:input,complete:c.evidence!=='missing',observedAt:'2026-12-03T00:00:00Z',expiresAt:c.evidence==='stale'?'2026-12-03T23:00:00Z':'2026-12-05T00:00:00Z'},approval:{revoked:c.evidence==='revoked'||!c.approved_mapping},requirements:c.evidence==='conflicting'?[{metric:'accuracy',operator:'>=',threshold:1},{metric:'accuracy',operator:'<=',threshold:0}]:[]});
 const finding=!c.applicable||c.change==='retired'?'NOT_APPLICABLE':dimensions.assuranceFinding;
 const action=!affected?'NONE':c.change==='retired'?'RETIRE_CURRENT_RETAIN_HISTORY':!c.approved_mapping?'REVIEW_MAPPING':c.stage==='completed'?'HISTORICAL_REASSESSMENT':c.stage==='active'?'REASSESS_BEFORE_APPROVAL':'UPDATE_REQUIREMENTS';
 const result={id:c.id,sourceDigest,inputHash,policyVersions:[before.version,after.version],finding,affected,action,originalAssessmentHash:c.stage==='completed'?contentHash(historical):null,originalPreserved:c.stage==='completed',nativeReplayReceipt:replay.receiptHash,nativeMeasurementHash:contentHash(measurement),dimensions,technicalOnly:true,regulatoryCompliance:'UNABLE_TO_DETERMINE'};
 return {...result,receiptHash:contentHash(result)};
}
