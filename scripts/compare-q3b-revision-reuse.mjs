/** Distinct exploratory mechanism: selective temporal revision reconstruction.
 * All comparisons produce full historical row/event receipts, with equally
 * capable independently implemented prefix-aware reference.
 */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous,createRevisionReplay} from '../assurance/continuous-replay.mjs';
const spec=JSON.parse(readFileSync(new URL('../fixtures/q3b-revision-reuse-frozen.json',import.meta.url),'utf8'));
const context={sourceDigest:contentHash(spec),policyNoticeDigest:contentHash('constructed temporal corrections')};
const controls=spec.controls.map(c=>({...c,metric:'accuracy',operator:'>='}));
function makeSystem(i,j,corrected=false){
 const labels=Array.from({length:spec.modelRows},(_,k)=>(k+i)%2);
 // Distinct context IDs model different versioned evaluations; both references
 // are allowed to retain their results across revisions.
 const input={labels,predictions:labels.map((x,k)=>corrected&&k<spec.modelRows/2?1-x:x),fixtureId:'system-'+i+'-event-'+j+(corrected?'-corrected':'')};
 return {id:'S'+i,inputs:{classifier:input},versions:{classifier:input.fixtureId},reviewerAuthorized:true,evidence:Object.fromEntries(controls.map(c=>[c.id,{status:'VALID',fixtureHash:contentHash(input),validUntil:'2027-01-01'}]))};
}
function workload(size){
 const timeline=Array.from({length:spec.events},(_,j)=>({id:'e'+j,asOf:'2026-12-'+String(j+1).padStart(2,'0'),policyVersion:'v1',controls,systems:Array.from({length:size},(_,i)=>makeSystem(i,j))}));
 const result=[{snapshots:structuredClone(timeline),corrected:[]}],changed=new Set();
 for(const j of spec.revisionIndices){
  if(j!==null){if(changed.has(j))changed.delete(j);else changed.add(j);timeline[j].systems[0]=makeSystem(0,j,changed.has(j));}
  result.push({snapshots:structuredClone(timeline),corrected:[...changed].sort((a,b)=>a-b)});
 }
 return result;
}
// Independent optimized dependency-aware reference. No AEGIS cell-state,
// evaluator or sealing functions. Both methods can reuse the same immutable
// prefix and cache the same measurement across revisions.
function createReference(){
 let hashes=[],history=[],memo=new Map();
 return input=>{
  const ss=structuredClone(input),nextHashes=ss.map(s=>contentHash(s));
  let prefix=0;while(prefix<hashes.length&&prefix<nextHashes.length&&hashes[prefix]===nextHashes[prefix])prefix++;
  let prior=new Map(),calls=0,records=0,reassessments=0;
  for(const row of history[prefix-1]?.rows??[]){
   const {event,sourceDigest,policyNoticeDigest,policyVersion,priorSnapshotHash,receiptHash,...body}=row;
   const {finding,measurement,action,...state}=body;
   prior.set(JSON.stringify([state.systemId,state.controlId]),{state,body});
  }
  history=history.slice(0,prefix);
  for(const s of ss.slice(prefix)){
   const rows=[],dirty=[],next=new Map(),previous=history.at(-1)?.eventReceipt,before=calls;
   for(const x of s.systems)for(const c of s.controls){
    const f=x.inputs[c.kind],e=x.evidence[c.id],inputHash=contentHash(f),id=JSON.stringify([x.id,c.id]);
    const evidenceState=!e?'MISSING':e.status!=='VALID'?e.status:e.fixtureHash!==inputHash?'INPUT_MISMATCH':e.validUntil<s.asOf?'EXPIRED':'VALID';
    const review=x.reviewerAuthorized===true?'PENDING_HUMAN_REVIEW':'REVIEWER_REVOKED';
    const state={systemId:x.id,controlId:c.id,control:c,inputHash,inputVersion:x.versions[c.kind],evidenceHash:contentHash(e??null),evidenceState,review};
    const old=prior.get(id);
    let body;
    if(old&&Object.keys(state).every(k=>k==='control'?contentHash(state[k])===contentHash(old.state[k]):state[k]===old.state[k]))body=old.body;
    else{
     dirty.push(x.id+':'+c.id);reassessments++;
     let measurement=null,finding='UNABLE_TO_DETERMINE';
     if(evidenceState==='VALID'){
      const key=inputHash+':'+c.kind;
      if(!memo.has(key)){calls++;records+=f.labels.length;memo.set(key,Number((f.labels.filter((v,i)=>v===f.predictions[i]).length/f.labels.length).toFixed(6)));}
      measurement=memo.get(key);finding=measurement>=c.threshold?'MET':'NOT_MET';
     }
     if(review==='REVIEWER_REVOKED')finding='UNABLE_TO_DETERMINE';
     body={...state,finding,measurement,action:finding==='UNABLE_TO_DETERMINE'?'REVIEW_EVIDENCE_OR_AUTHORIZATION':finding==='NOT_MET'?'REMEDIATE':'REVIEW_TECHNICAL_RESULT'};
    }
    next.set(id,{state,body});
    const row={...body,event:s.id,...context,policyVersion:s.policyVersion,priorSnapshotHash:previous?.rowsHash??contentHash([])};
    rows.push({...row,receiptHash:contentHash(row)});
   }
   prior=next;
   const b={schema:'aegis.continuous-event.v1',sequence:history.length,event:s.id,asOf:s.asOf,policyVersion:s.policyVersion,...context,rowsHash:contentHash(rows),previousEventHash:previous?.receiptHash??null};
   history.push({event:s.id,dirty,rows,evaluationCalls:calls-before,eventReceipt:{...b,receiptHash:contentHash(b)}});
  }
  hashes=nextHashes;if(memo.size>4096)memo=new Map();
  return {history:structuredClone(history),reusedEvents:prefix,evaluatorCallsThisRevision:calls,recordsThisRevision:records,reassessmentsThisRevision:reassessments};
 };
}
function baseline(ss){
 const x=replayContinuous(structuredClone(ss),context);
 return {history:structuredClone(x.history),reusedEvents:0,evaluatorCallsThisRevision:x.totalCalls,recordsThisRevision:x.totalRows,reassessmentsThisRevision:x.history.reduce((n,h)=>n+h.dirty.length,0)};
}
const semantic=x=>x.history.map(({event,rows,eventReceipt})=>({event,rows,eventReceipt}));
function verify(result,corrected,size){
 assert.equal(result.history.length,spec.events);let prev=null,correct=0,wrong=0,falseAccept=0,falseReject=0;
 const changed=new Set(corrected);
 for(let j=0;j<result.history.length;j++){
  const h=result.history[j],{receiptHash,...b}=h.eventReceipt;
  assert.equal(h.rows.length,size*controls.length);assert.equal(b.sequence,j);assert.equal(b.previousEventHash,prev?.receiptHash??null);
  assert.equal(b.rowsHash,contentHash(h.rows));assert.equal(receiptHash,contentHash(b));
  for(const row of h.rows){
   const {receiptHash:r,...body}=row;assert.equal(r,contentHash(body));assert.equal(row.priorSnapshotHash,prev?.rowsHash??contentHash([]));
   const expected=row.systemId==='S0'&&changed.has(j)?'NOT_MET':'MET';
   if(row.finding===expected)correct++;else wrong++;
   if(row.finding==='MET'&&expected!=='MET')falseAccept++;
   if(row.finding!=='MET'&&expected==='MET')falseReject++;
   assert.equal(row.evidenceState,'VALID');
   assert.equal(row.measurement,expected==='MET'?1:.5);
  }
  prev=h.eventReceipt;
 }
 return {correct,wrong,falseAccept,falseReject,hash:contentHash(semantic(result))};
}
const out=process.argv[2]??'/tmp/q3b-revision-reuse';mkdirSync(out,{recursive:true});
const measurements=[],failures=[],raw=[],names=['baseline','revisionAware','optimizedReference'];
try{
 for(const size of spec.systemCounts){
  const cases=workload(size),expectedHashes=new Map();
  for(let rep=0;rep<spec.replicates;rep++){
   const native=createRevisionReplay(context),reference=createReference();
   const arms={baseline,revisionAware:ss=>native.replay(ss),optimizedReference:reference};
   for(const name of names.slice(rep%names.length).concat(names.slice(0,rep%names.length))){
    for(const [revision,c] of cases.entries()){
     const start=performance.now(),cpu=process.cpuUsage(),r=arms[name](c.snapshots),usage=process.cpuUsage(cpu),elapsedMs=performance.now()-start;
     const v=verify(r,c.corrected,size);
     const key=size+':'+revision;
     if(expectedHashes.has(key))assert.equal(v.hash,expectedHashes.get(key));else expectedHashes.set(key,v.hash);
     assert.equal(v.wrong,0);
     measurements.push({size,rep:rep+1,revision,arm:name,elapsedMs,cpuMs:(usage.user+usage.system)/1000,reusedEvents:r.reusedEvents,evaluatorCalls:r.evaluatorCallsThisRevision,records:r.recordsThisRevision,reassessments:r.reassessmentsThisRevision,...v});
     // Preserve full outputs for each arm on its first repetition.
     if(rep===0)raw.push({size,revision,arm:name,corrected:c.corrected,history:semantic(r)});
     // Prove caller-mutated output cannot alter the next reconstruction.
     if(name==='revisionAware'&&revision===0)r.history[0].rows[0].finding='MUTATED_BY_CALLER';
    }
   }
  }
 }
}catch(e){failures.push(String(e?.stack??e));}
const median=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;
const sum=(xs,key)=>xs.reduce((n,x)=>n+x[key],0);
const groups=Object.fromEntries(spec.systemCounts.map(size=>[size,Object.fromEntries(names.map(arm=>{
 const x=measurements.filter(m=>m.size===size&&m.arm===arm);
 const perRep=Array.from({length:spec.replicates},(_,i)=>x.filter(m=>m.rep===i+1)).filter(m=>m.length===spec.revisionIndices.length+1);
 return [arm,{completeRepetitions:perRep.length,medianStreamElapsedMs:median(perRep.map(m=>sum(m,'elapsedMs'))),medianStreamCpuMs:median(perRep.map(m=>sum(m,'cpuMs'))),evaluatorCallsPerStream:perRep[0]?sum(perRep[0],'evaluatorCalls'):null,recordsPerStream:perRep[0]?sum(perRep[0],'records'):null,reassessmentsPerStream:perRep[0]?sum(perRep[0],'reassessments'):null,reusedEventsPerStream:perRep[0]?sum(perRep[0],'reusedEvents'):null,correctRowsPerStream:perRep[0]?sum(perRep[0],'correct'):null,wrongRows:sum(x,'wrong'),falseAccept:sum(x,'falseAccept'),falseReject:sum(x,'falseReject')}];
}))]));
const summary={schema:'aegis.q3b-revision-reuse.v1',freezeHash:contentHash(spec),groups,measurementCount:measurements.length,failures,limitations:['Synthetic classifier inputs and internally authored labels, distinct versioned context IDs; not actual federal inference or independent validation.','Both optimized methods have equivalent prefix and immutable result reuse; prior AEGIS is a within-product baseline, not a weaker substitute for the optimized reference.','In-memory optimization, not a persistent cache, recovery, legal compliance or TRL claim.','Full result materialization and snapshot hashing included in timings; verification runs outside measured interval equally.','An improved prior AEGIS implementation is not by itself state-of-the-art superiority.']};
writeFileSync(join(out,'measurements.json'),JSON.stringify(measurements,null,2)+'\n');
writeFileSync(join(out,'raw-histories.json'),JSON.stringify(raw)+'\n');
writeFileSync(join(out,'summary.json'),JSON.stringify({...summary,receiptHash:contentHash(summary)},null,2)+'\n');
console.log(JSON.stringify(summary));
if(failures.length)process.exitCode=1;
