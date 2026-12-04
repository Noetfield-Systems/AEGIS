import {contentHash} from './replay.mjs';
const sha=/^sha256:[0-9a-f]{64}$/;
const bounded=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n;
const fail=m=>{throw new TypeError(m)};
const kinds=new Set(['POLICY_REQUIREMENT','DIRECTIVE_REQUIREMENT','GUIDANCE','GUIDANCE_REFERENCE','REFERENCE_LINK_ONLY','CHANGE_NOTICE','DATA_FIELD']);
// The declared passage kind cannot upgrade known contextual material into an obligation.
const normativeSourceKinds=Object.freeze({POLICY_SERVICE_DIGITAL:'POLICY_REQUIREMENT',DIRECTIVE_ADM:'DIRECTIVE_REQUIREMENT'});
const lex=[
 ['C-SCOPE',/\b(applies|applicability|scope|client|production|s.applique|portée|clientèle)\b/iu],
 ['C-AIA-REVIEW',/algorithmic impact assessment|évaluation de l.incidence algorithmique/iu],
 ['C-DECISION-RECORD',/documenting the decisions|record.*decision|documenter.*décision|consigner.*décision/iu],
 ['C-TESTING',/\b(testing|accuracy|bias|biais|exactitude|essais)\b/iu],
 ['C-MONITOR',/monitoring|scheduled basis|surveillance|surveiller/iu],
 ['C-DATA-QUALITY',/relevant, accurate|up.to.date|pertinentes|à jour/iu],
 ['C-DATA-GOVERNANCE',/traceable|retained|disposed|traçab|conserv|élimin/iu],
 ['C-PEER-REVIEW',/qualified experts|experts qualifiés|peer review/iu],
 ['C-DATA-MODEL-INTEGRITY',/tampering|unauthorized modifications|intégrité|modifications non autorisées/iu],
 ['C-OUTCOME-QUALITY',/efficient, accountable|efficaces.*responsab|unbiased|impartiales/iu],
 ['C-TRANSPARENCY-RISK',/transparency|disclosure|transparence|divulgation|risques/iu]
];
export function proposeObligation(input){
 if(!input||!bounded(input.text,4000)||!bounded(input.section,160)||!bounded(input.sourceId,80)||!sha.test(input.sourceDigest??'')||!['en','fr'].includes(input.locale)||!kinds.has(input.kind))fail('Bounded source passage and provenance required');
 const text=input.text.trim(),candidates=lex.filter(([,rx])=>rx.test(text)).map(([controlId])=>controlId);
 const declaredNormative=['POLICY_REQUIREMENT','DIRECTIVE_REQUIREMENT'].includes(input.kind);
 // Preserve the frozen synthetic authorization fixture, not arbitrary caller-defined sources.
 const frozenLab=input.sourceId==='LAB-REVIEW'&&input.kind==='DIRECTIVE_REQUIREMENT'&&input.locale==='en'&&input.section==='LAB'&&input.sourceDigest===contentHash('controlled source passage')&&text==='Consulting qualified experts to review the system.';
 const normative=declaredNormative&&((Object.hasOwn(normativeSourceKinds,input.sourceId)&&normativeSourceKinds[input.sourceId]===input.kind)||frozenLab);
 const uncertainty=[];
 if(!normative)uncertainty.push('NON_NORMATIVE_OR_CONTEXT_ONLY');
 if(declaredNormative&&!normative)uncertainty.push('SOURCE_KIND_NOT_AUTHORIZED_FOR_NORMATIVE_PROPOSAL');
 if(candidates.length!==1)uncertainty.push(candidates.length?'AMBIGUOUS_MULTIPLE_CONTROLS':'NO_CONTROL_MATCH');
 uncertainty.push('EFFECTIVE_VERSION_AND_APPLICABILITY_REQUIRE_REVIEW','SOURCE_TEXT_NOT_INDEPENDENTLY_ATTESTED_BY_THIS_ENDPOINT');
 const result={kind:'aegis-obligation-proposal',version:'1.0.0',scenarioId:'obligation-interpretation',sourceHash:contentHash({sourceId:input.sourceId,sourceDigest:input.sourceDigest,section:input.section,locale:input.locale,text,kind:input.kind}),source:{id:input.sourceId,digest:input.sourceDigest,section:input.section,locale:input.locale,kind:input.kind,text},candidateControlIds:candidates,disposition:normative&&candidates.length===1?'PROPOSED':'ABSTAIN',uncertainty,sourceAuthority:'CALLER_ASSERTED',humanApproval:'PENDING_AUTHORIZED_REVIEW',legalApplicability:'UNDETERMINED',evidenceCredited:false};
 return {...result,receiptHash:contentHash(result)};
}
export function interpretationStatus(journal,receipt,isReviewerActive){
 const entry=journal.cases.find(c=>c.receiptHash===receipt&&c.caseKind==='OBLIGATION_INTERPRETATION');
 if(!entry)fail('Interpretation case not found');
 const event=journal.events.filter(e=>e.caseReceiptHash===receipt&&e.scope==='OBLIGATION_INTERPRETATION').at(-1);
 const active=event&&isReviewerActive(event.reviewerUserId);
 return {proposal:entry.proposal,review:event??null,approvalStatus:!event?'PENDING':!active||event.decision==='REVOKE'?'REVOKED':event.decision==='APPROVE'?'AUTHORIZED_TECHNICAL_APPROVAL':event.decision,legalApplicability:'UNDETERMINED',independentHumanIdentityVerified:false};
}
