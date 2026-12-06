/** Bounded native technical impact export. No external system, legal decision or signing implied. */
import {createHash} from 'node:crypto';
import {contentHash} from './replay.mjs';
import {queryBitemporal} from './bitemporal.mjs';
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const key=r=>JSON.stringify([r.systemId,r.controlId]);
const fields=['control','inputHash','inputVersion','evidenceHash','evidenceState','review','finding','measurement','action','policyVersion','sourceDigest','policyNoticeDigest'];
const summary=r=>r?{finding:r.finding,evidenceState:r.evidenceState,review:r.review,receiptHash:r.receiptHash}:null;
const ns='https://aegis.noetfield.com';
const prop=(name,value)=>({name,ns,value:String(value)});
const token=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(s);
const timestamp=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const fail=m=>{throw new TypeError(m)};
const uuid=label=>{
 // RFC 9562 UUIDv5, URL namespace. SHA-1 is used for UUID naming only, not artifact integrity.
 const b=createHash('sha1').update(Buffer.from('6ba7b8119dad11d180b400c04fd430c8','hex')).update(ns+':'+label).digest().subarray(0,16);
 b[6]=(b[6]&15)|80;b[8]=(b[8]&63)|128;const h=b.toString('hex');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
};
export function exportTechnicalImpact({observations,validOn,previousKnownAt,knownAt,context={}}={}){
 if(!timestamp(previousKnownAt)||!timestamp(knownAt)||previousKnownAt>knownAt)fail('Invalid ordered knowledge cutoffs');
 const prior=queryBitemporal({observations,validOn,knownAt:previousKnownAt,context});
 const current=queryBitemporal({observations,validOn,knownAt,context});
 const a=new Map((prior.history.at(-1)?.rows??[]).map(r=>[key(r),r]));
 const b=new Map((current.history.at(-1)?.rows??[]).map(r=>[key(r),r]));
 const changes=[];
 for(const k of [...new Set([...a.keys(),...b.keys()])].sort()){
  const x=a.get(k),y=b.get(k);
  const reasonFields=x&&y?fields.filter(f=>contentHash(x[f]??null)!==contentHash(y[f]??null)):[x?'removed':'added'];
  // Receipt changes alone are not substantive changes; the complete prior/current chain remains bound.
  const disposition=!x?'NEW_REVIEW_REQUIRED':!y?'REMOVED_REVIEW_REQUIRED':reasonFields.length?'REASSESSMENT_REQUIRED':y.finding==='UNABLE_TO_DETERMINE'||y.review==='REVIEWER_REVOKED'||y.evidenceState!=='VALID'?'UNRESOLVED_REVIEW_REQUIRED':'RETAIN_TECHNICAL_RESULT';
  changes.push({systemId:(x??y).systemId,controlId:(x??y).controlId,disposition,reasonFields,prior:summary(x),current:summary(y)});
 }
 const artifacts={'prior.json':JSON.stringify(prior)+'\n','current.json':JSON.stringify(current)+'\n'};
 const predicate={schema:'aegis.technical-reassessment.v1',validOn,previousKnownAt,knownAt,priorReceipt:prior.receiptHash,currentReceipt:current.receiptHash,priorStatus:prior.status,currentStatus:current.status,changes,sourceTimeExternallyVerified:false,legalApplicability:'UNDETERMINED',signaturePresent:false,iscEvidenceCredited:false};
 const statement={_type:'https://in-toto.io/Statement/v1',subject:Object.entries(artifacts).map(([name,bytes])=>({name,digest:{sha256:sha(bytes)}})),predicateType:'https://github.com/Noetfield-Systems/AEGIS/blob/main/docs/TECHNICAL_REASSESSMENT_PREDICATE_V1.md',predicate};
 return {statement,artifacts,statementHash:contentHash(statement),signed:false,openVexConformant:false};
}
export function exportOscalObservations({query,assessmentPlanHref,controlMapping,collectedAt}={}){
 if(!timestamp(collectedAt)||typeof assessmentPlanHref!=='string'||assessmentPlanHref.length>400||!/^(?:https:\/\/[^\s<>]+|[A-Za-z0-9][A-Za-z0-9._\/-]*\.json)$/.test(assessmentPlanHref))fail('Provide an assessment-plan reference and explicit UTC collection time');
 if(!Array.isArray(controlMapping)||!controlMapping.length||controlMapping.length>12||controlMapping.some(x=>!x||!token(x.aegisControlId)||!token(x.oscalControlId))||new Set(controlMapping.map(x=>x.aegisControlId)).size!==controlMapping.length)fail('Explicit OSCAL control mapping required');
 const mapping=new Map(controlMapping.map(x=>[x.aegisControlId,x.oscalControlId]));
 const result=queryBitemporal(query),rows=result.history.at(-1)?.rows??[];
 if(!rows.length)fail('No known technical observations to export');
 if(rows.some(r=>!mapping.has(r.controlId)))fail('Unmapped AEGIS control');
 if(collectedAt<result.knownAt)fail('Collection cannot precede knowledge cutoff');
 const exportId=contentHash({receipt:result.receiptHash,assessmentPlanHref,controlMapping,collectedAt});
 const observations=rows.map(r=>({uuid:uuid(exportId+key(r)),title:'AEGIS technical observation '+r.systemId+'/'+r.controlId,description:'Native technical reconstruction. Legal applicability, independent validation and reviewer acceptance are not established.',methods:['TEST'],types:['historic'],collected:collectedAt,props:[prop('aegis-system-id',r.systemId),prop('aegis-control-id',r.controlId),prop('mapped-control-id',mapping.get(r.controlId)),prop('technical-finding',r.finding),prop('evidence-state',r.evidenceState),prop('row-receipt',r.receiptHash),prop('valid-on',result.validOn),prop('known-at',result.knownAt),prop('projected-state',result.projected)]}));
 const document={'assessment-results':{uuid:uuid(exportId+'document'),metadata:{title:'AEGIS reconstructed technical observations','last-modified':collectedAt,version:'1.0.0','oscal-version':'1.2.3',props:[prop('aegis-query-receipt',result.receiptHash),prop('legal-applicability','UNDETERMINED'),prop('external-plan-verified','false')]},'import-ap':{href:assessmentPlanHref},results:[{uuid:uuid(exportId+'result'),title:'Bounded technical reconstruction',description:'Explicit caller-mapped observations only; not a formal assessment or legal determination.',start:collectedAt,end:collectedAt,'reviewed-controls':{'control-selections':[{'include-controls':[...new Set(rows.map(r=>mapping.get(r.controlId)))].sort().map(id=>({'control-id':id}))}]},observations}]}};
 return {document,documentSha256:sha(JSON.stringify(document)+'\n'),queryReceipt:result.receiptHash,externalPlanVerified:false,mappingIndependentlyVerified:false,legalApplicability:'UNDETERMINED',iscEvidenceCredited:false};
}
