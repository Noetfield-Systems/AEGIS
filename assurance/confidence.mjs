import {FINDING_STATES,contentHash} from './replay.mjs';
const validTime=t=>typeof t==='string'&&Number.isFinite(Date.parse(t));
export function assuranceDimensions({technicalFinding,evidence,asOf,requirements=[],approval=null,sourceAuthority='UNVERIFIED',expectedDigest}={}){
 if(!FINDING_STATES.includes(technicalFinding)||!validTime(asOf)||!Array.isArray(requirements)||requirements.length>80)throw TypeError('Invalid assurance dimensions');
 const authority=['CAPTURED_OFFICIAL_BYTES','AUTHORIZED_INTERNAL_POLICY','UNVERIFIED'].includes(sourceAuthority)?sourceAuthority:'UNVERIFIED';
 const integrity=expectedDigest&&evidence?.payload!==undefined?contentHash(evidence.payload)===expectedDigest?'MATCH':'MISMATCH':'UNVERIFIED';
 const freshness=validTime(evidence?.expiresAt)&&validTime(evidence?.observedAt)&&Date.parse(evidence.observedAt)<=Date.parse(asOf)&&Date.parse(evidence.expiresAt)>=Date.parse(asOf)?'CURRENT':'STALE_OR_UNKNOWN';
 const complete=evidence?.complete===true?'ASSERTED_COMPLETE':'INCOMPLETE_OR_UNKNOWN';
 const bounds=new Map();let conflicting=false;
 for(const r of requirements){if(!r||typeof r.metric!=='string'||!['>=','<='].includes(r.operator)||!Number.isFinite(r.threshold)||r.threshold<0||r.threshold>1)throw TypeError('Invalid requirement bound');const p=bounds.get(r.metric)??[0,1];if(r.operator==='>=')p[0]=Math.max(p[0],r.threshold);else p[1]=Math.min(p[1],r.threshold);bounds.set(r.metric,p);if(p[0]>p[1])conflicting=true;}
 // This is an assertion inspection, not identity/signature validation.
 const review=approval?.revoked===true?'REVOKED':approval?.decision==='APPROVE'?'ASSERTED_APPROVAL':'PENDING_OR_NOT_APPROVED';
 const reasons=[];if(authority==='UNVERIFIED')reasons.push('UNVERIFIED_SOURCE');if(integrity!=='MATCH')reasons.push('UNVERIFIED_OR_MISMATCHED_EVIDENCE');if(freshness!=='CURRENT')reasons.push('STALE_EVIDENCE');if(complete!=='ASSERTED_COMPLETE')reasons.push('INCOMPLETE_EVIDENCE');if(conflicting)reasons.push('CONFLICTING_REQUIREMENTS');if(review==='REVOKED')reasons.push('REVOKED_APPROVAL');
 const finding=reasons.length?'UNABLE_TO_DETERMINE':technicalFinding;
 return {technicalFinding,assuranceFinding:finding,sourceAuthority:authority,evidenceCompleteness:complete,cryptographicIntegrity:integrity,integrityMeans:'CONTENT_HASH_MATCH_ONLY',freshness,conflictingRequirements:conflicting,evaluationUncertainty:reasons,humanApproval:review,regulatoryCompliance:'UNABLE_TO_DETERMINE'};
}
