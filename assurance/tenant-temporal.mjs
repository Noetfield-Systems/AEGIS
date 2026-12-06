/** Durable named-tenant observations using the existing transactional review journal.
 * Knowledge time is assigned by this runtime, not caller-supplied or externally attested.
 * No additional database, retention bypass, or legal determination.
 */
import {contentHash} from './replay.mjs';
import {queryBitemporal} from './bitemporal.mjs';
import {verifyReviewJournal} from './review-journal.mjs';
const fail=m=>{throw new TypeError(m)};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(x);
const temporal=c=>c.caseKind==='TEMPORAL_OBSERVATION';
export function temporalStreams(j){
 verifyReviewJournal(j);
 const streams=new Map();
 for(const c of j.cases.filter(temporal)){
  const s=streams.get(c.streamId)||{streamId:c.streamId,observations:0,latestRecordedAt:null,latestReceipt:null};
  s.observations++;s.latestRecordedAt=c.createdAt;s.latestReceipt=c.receiptHash;streams.set(c.streamId,s);
 }
 return [...streams.values()];
}
const streamEntries=(j,streamId)=>j.cases.filter(c=>temporal(c)&&c.streamId===streamId);
const observations=entries=>entries.map(c=>({recordedAt:c.createdAt,revision:c.revision,snapshot:c.snapshot}));
export function appendTemporalObservation(j,input,principal,at){
 verifyReviewJournal(j);
 if(!input||Object.keys(input).some(k=>!['streamId','revision','snapshot'].includes(k))||!id(input.streamId)||!Number.isSafeInteger(input.revision)||input.revision<1||!input.snapshot||!id(input.snapshot.id)||principal.role!=='analyst')fail('Stream, revision, native snapshot and analyst required');
 const entries=streamEntries(j,input.streamId),digest=contentHash(input.snapshot),prior=entries.filter(c=>c.snapshot.id===input.snapshot.id);
 const same=prior.find(c=>c.revision===input.revision);
 if(same){if(same.sourceHash!==digest)fail('Conflicting observation revision');return {journal:j,entry:same,created:false}}
 if(input.revision!==(prior.at(-1)?.revision??0)+1)fail('Observation revision must follow recorded revision');
 if(entries.length>=128||j.cases.length>=2000||(!entries.length&&temporalStreams(j).length>=16))fail('Temporal stream or journal capacity reached');
 if(entries.length&&at<entries.at(-1).createdAt)fail('Runtime clock precedes recorded observation');
 const next={recordedAt:at,revision:input.revision,snapshot:input.snapshot};
 // Validate the complete currently known effective timeline with the existing native evaluator.
 queryBitemporal({observations:[...observations(entries),next],validOn:'9999-12-31',knownAt:at});
 const base={caseKind:'TEMPORAL_OBSERVATION',caseId:'CASE-'+String(j.cases.length+1).padStart(5,'0'),streamId:input.streamId,createdAt:at,sourceHash:digest,revision:input.revision,snapshot:structuredClone(input.snapshot),actorUserId:principal.userId,previousObservationReceipt:entries.at(-1)?.receiptHash??null,sourceTimeExternallyVerified:false,iscEvidenceCredited:false};
 const record={...base,receiptHash:contentHash(base)},entry={...record,entryHash:contentHash(record)},journal={...j,cases:[...j.cases,entry]};
 if(Buffer.byteLength(JSON.stringify(journal),'utf8')>1600000)fail('Tenant journal capacity reached; use the existing authorized retention workflow.');
 verifyReviewJournal(journal);return {journal,entry,created:true};
}
export function readTemporalAssurance(j,{streamId,validOn,knownAt}){
 verifyReviewJournal(j);if(!id(streamId))fail('Stream ID required');
 const entries=streamEntries(j,streamId);if(!entries.length)fail('Temporal stream not found');
 const result=queryBitemporal({observations:observations(entries),validOn,knownAt});
 const known=entries.filter(c=>c.createdAt<=knownAt);
 return {streamId,recordedObservations:known.length,latestObservationReceipt:known.at(-1)?.receiptHash??null,result,knowledgeTimeSource:'AEGIS_RUNTIME_CLOCK',independentTimestampVerified:false};
}
