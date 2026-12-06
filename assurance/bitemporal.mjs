/** Explicit effective-time / knowledge-time query over an ordered, caller-supplied observation journal.
 * Uses the existing native continuous replay; not a database, trusted timestamp service or legal determination.
 */
import {contentHash} from './replay.mjs';
import {replayContinuous} from './continuous-replay.mjs';
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const instant=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const fail=msg=>{throw new TypeError(msg)};
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(x);
export function queryBitemporal({observations,validOn,knownAt,context={}}={}){
 if(!date(validOn)||!instant(knownAt))fail('Expected validOn UTC date and knownAt canonical UTC timestamp');
 if(!Array.isArray(observations)||observations.length>128)fail('Expected at most 128 observations');
 if(!context||typeof context!=='object'||Array.isArray(context)||Object.keys(context).some(k=>!['sourceDigest','policyNoticeDigest'].includes(k)))fail('Invalid replay context');
 for(const v of Object.values(context))if(typeof v!=='string'||!/^sha256:[a-f0-9]{64}$/.test(v))fail('Invalid context digest');
 for(let i=0;i<observations.length;i++){const o=observations[i];if(!o||!instant(o.recordedAt)||(i>0&&o.recordedAt<observations[i-1].recordedAt))fail('Observation timestamps must be canonical and nondecreasing');}
 const byId=new Map(),seen=new Map(),journal=[];let anchor=null;
 for(const [index,o] of observations.entries()){
  if(o.recordedAt>knownAt)break;
  const s=o.snapshot;
  if(!s||!validId(s.id)||!date(s.asOf)||!validId(s.policyVersion)||!Number.isSafeInteger(o.revision)||o.revision<1||!Array.isArray(s.systems)||!Array.isArray(s.controls)||s.systems.length>32||s.controls.length>12)fail('Invalid bounded observation snapshot');
  for(const xs of [s.systems,s.controls])if(xs.some(x=>!x||!validId(x.id))||new Set(xs.map(x=>x.id)).size!==xs.length)fail('Duplicate or invalid system/control identity');
  const key=JSON.stringify([s.id,o.revision]),snapshotHash=contentHash(s);
  let disposition;
  if(seen.has(key)){if(seen.get(key)!==snapshotHash)fail('Conflicting observation revision');disposition='DUPLICATE';}
  else if((byId.get(s.id)?.revision??0)>o.revision){disposition='STALE';seen.set(key,snapshotHash);}
  else{disposition='ACCEPTED';seen.set(key,snapshotHash);byId.set(s.id,{revision:o.revision,snapshot:s,recordedAt:o.recordedAt});}
  const body={index,recordedAt:o.recordedAt,eventId:s.id,revision:o.revision,snapshotHash,disposition,previousReceiptHash:anchor};
  anchor=contentHash(body);journal.push({...body,receiptHash:anchor});
 }
 const effective=[...byId.values()].filter(x=>x.snapshot.asOf<=validOn).sort((a,b)=>a.snapshot.asOf.localeCompare(b.snapshot.asOf));
 if(new Set(effective.map(x=>x.snapshot.asOf)).size!==effective.length)fail('Ambiguous full snapshots with same effective date');
 const selected=effective.at(-1);
 const projectedCells=selected?selected.snapshot.systems.length*selected.snapshot.controls.length:0;
 if(effective.reduce((sum,x)=>sum+x.snapshot.systems.length*x.snapshot.controls.length,0)+projectedCells>4096)fail('Query exceeds bounded replay cell budget');
 const snapshots=effective.map(x=>structuredClone(x.snapshot));
 // Expiry is evaluated on the requested valid date even between source events.
 // This projected query state is never labelled a historically executed assessment.
 const projected=Boolean(selected&&selected.snapshot.asOf!==validOn);
 if(projected)snapshots.push({...structuredClone(selected.snapshot),id:'__as_of__',asOf:validOn});
 const result=replayContinuous(snapshots,context);
 const body={kind:'bitemporal-assurance-query',schema:'aegis.bitemporal-query.v1',validOn,knownAt,context,knowledgeReceiptHash:anchor,knownObservations:journal.length,selectedEvent:selected?{id:selected.snapshot.id,revision:selected.revision,effectiveOn:selected.snapshot.asOf,recordedAt:selected.recordedAt,snapshotHash:contentHash(selected.snapshot)}:null,projected,history:result.history,journal,status:selected?'TECHNICAL_RECONSTRUCTION':'NO_KNOWN_EFFECTIVE_SNAPSHOT',sourceTimeExternallyVerified:false,regulatoryStatus:'UNABLE_TO_DETERMINE',iscEvidenceCredited:false};
 return {...body,receiptHash:contentHash(body)};
}
