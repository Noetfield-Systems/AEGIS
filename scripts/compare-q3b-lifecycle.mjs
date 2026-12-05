/** Q3b lifecycle equivalence qualification. Frozen cases are internally authored, not independent policy or model labels. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,openSync,closeSync,fsyncSync,renameSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous} from '../assurance/continuous-replay.mjs';
const frozen=JSON.parse(readFileSync(new URL('../fixtures/q3b-lifecycle-frozen.json',import.meta.url),'utf8'));
const context={sourceDigest:contentHash(frozen),policyNoticeDigest:contentHash('constructed lifecycle policy changes')};
const keys=['modelHash','datasetHash','evaluationInputHash','actualOutputHash'];
const identity=(m='m1',d='d1')=>Object.fromEntries(keys.map((k,i)=>[k,contentHash([k,[m,d,'input','output'][i]])]));
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function snapshot(e){
 const data=e.mode==='dependency-change',bad=['bad','policy-replacement'].includes(e.mode);
 const c=data?{id:'C',kind:'data',metric:'missingRate',field:'x',operator:'<=',threshold:.1}:{id:'C',kind:'classifier',metric:'accuracy',operator:'>=',threshold:e.mode==='policy-replacement'?.5:.9,requireExternalIdentity:true};
 const ident=identity(['model-stale','data-stale','data-refresh'].includes(e.mode)?'m2':'m1',['data-stale','data-refresh'].includes(e.mode)?'d2':'d1');
 const fixture=data?{schema:{x:'string'},records:[{x:'yes'},{x:null}]}:{labels:[0,1,0,1],predictions:bad?[0,0,0,0]:[0,1,0,1],externalIdentity:ident};
 const ev={status:e.mode==='revoked'?'REVOKED':'VALID',fixtureHash:contentHash(fixture),validUntil:e.mode==='expired'?'2026-12-02':'2027-01-01'};
 if(!data)ev.externalIdentity=['model-stale','data-stale'].includes(e.mode)?identity():ident;
 const s={id:'S',inputs:{[c.kind]:fixture},versions:{[c.kind]:data?'data-v2':ident.modelHash},reviewerAuthorized:e.mode!=='reviewer-revoked',evidence:{C:ev}};
 return {id:e.id,asOf:e.date,policyVersion:e.mode==='policy-replacement'?'v2':'v1',systems:e.mode==='empty'?[]:[s],controls:[c]};
}
// Strong reference: independent eligibility, metric and dependency logic. Both arms
// can memoize measurements across events; both share only canonical hashing/contract.
function reference(ss,full=false){
 let totalCalls=0,totalRows=0;const history=[];let previous=new Map(),memo=new Map();
 const validIdentity=x=>Boolean(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)&&typeof x[k]==='string'&&/^sha256:[a-f0-9]{64}$/.test(x[k])));
 for(const s of ss){
  assert(date(s.asOf));if(full)memo=new Map();
  const before=totalCalls,next=new Map(),rows=[],dirty=[],prior=history.at(-1)?.eventReceipt;
  for(const x of s.systems)for(const c of s.controls){
   const f=x.inputs[c.kind],e=x.evidence[c.id],inputHash=contentHash(f??null);
   const idsRequired=c.requireExternalIdentity===true||f?.externalIdentity!==undefined||e?.externalIdentity!==undefined;
   const match=!idsRequired||validIdentity(f?.externalIdentity)&&validIdentity(e?.externalIdentity)&&keys.every(k=>f.externalIdentity[k]===e.externalIdentity[k]);
   const evidenceState=!e?'MISSING':f==null?'INPUT_MISSING':e.status!=='VALID'?(typeof e.status==='string'&&e.status?e.status:'INVALID'):e.fixtureHash!==inputHash?'INPUT_MISMATCH':!match?'EXTERNAL_IDENTITY_MISMATCH':!date(e.validUntil)?'INVALID_EXPIRATION':e.validUntil<s.asOf?'EXPIRED':'VALID';
   const review=x.reviewerAuthorized===true?'PENDING_HUMAN_REVIEW':'REVIEWER_REVOKED';
   const state={systemId:x.id,controlId:c.id,control:c,inputHash,inputVersion:x.versions[c.kind],evidenceHash:contentHash(e??null),evidenceState,review};
   const id=JSON.stringify([x.id,c.id]),old=previous.get(id);
   const same=old&&Object.keys(state).every(k=>k==='control'?contentHash(state[k])===contentHash(old.state[k]):state[k]===old.state[k]);
   let body;
   if(!full&&same)body=old.body;
   else{
    dirty.push(x.id+':'+c.id);let measurement=null,finding='UNABLE_TO_DETERMINE';
    if(c.applicable===false)finding='NOT_APPLICABLE';
    else if(evidenceState==='VALID'){
     const key=c.kind+':'+inputHash;
     if(!memo.has(key)){
      totalCalls++;let n,v;
      if(c.kind==='classifier'){n=f.labels.length;v=f.labels.filter((l,i)=>l===f.predictions[i]).length;}
      else if(c.kind==='data'){n=f.records.length;v=f.records.filter(r=>r[c.field]==null||r[c.field]==='').length;}
      else throw Error('Unsupported frozen reference metric');
      totalRows+=n;memo.set(key,n?Number((v/n).toFixed(6)):null);
     }
     measurement=memo.get(key);
     if(measurement!==null)finding=(c.operator==='>='?measurement>=c.threshold:measurement<=c.threshold)?'MET':'NOT_MET';
    }
    if(review==='REVIEWER_REVOKED'&&c.applicable!==false)finding='UNABLE_TO_DETERMINE';
    body={...state,finding,measurement,action:finding==='UNABLE_TO_DETERMINE'?'REVIEW_EVIDENCE_OR_AUTHORIZATION':finding==='NOT_MET'?'REMEDIATE':finding==='NOT_APPLICABLE'?'RETAIN_HISTORY':'REVIEW_TECHNICAL_RESULT'};
   }
   next.set(id,{state,body});
   const row={...body,event:s.id,...context,policyVersion:s.policyVersion,priorSnapshotHash:prior?.rowsHash??contentHash([])};
   rows.push({...row,receiptHash:contentHash(row)});
  }
  previous=next;
  const b={schema:'aegis.continuous-event.v1',sequence:history.length,event:s.id,asOf:s.asOf,policyVersion:s.policyVersion,...context,rowsHash:contentHash(rows),previousEventHash:prior?.receiptHash??null};
  history.push({event:s.id,dirty,rows,evaluationCalls:totalCalls-before,eventReceipt:{...b,receiptHash:contentHash(b)}});
 }
 return {history,totalCalls,totalRows};
}
const arms={aegis:ss=>replayContinuous(ss,context),matched:ss=>reference(ss),full:ss=>reference(ss,true)};
const semantic=r=>r.history.map(({event,rows,eventReceipt})=>({event,rows,eventReceipt}));
function audit(result,expected){
 let prior=null,correct=0,incorrect=0,falseAccept=0,falseReject=0,eligibilityFalseAccept=0,eligibilityFalseReject=0;
 assert.equal(result.history.length,expected.length);
 for(let i=0;i<expected.length;i++){
  const h=result.history[i],e=expected[i],{receiptHash,...b}=h.eventReceipt;
  assert.equal(h.event,e.id);assert.equal(b.asOf,e.date);assert.equal(b.sequence,i);
  assert.equal(b.previousEventHash,prior?.receiptHash??null);assert.equal(b.rowsHash,contentHash(h.rows));assert.equal(receiptHash,contentHash(b));
  assert.equal(h.rows.length,e.expected.length?1:0);
  for(const row of h.rows){
   const {receiptHash:r,...body}=row;assert.equal(r,contentHash(body));assert.equal(row.priorSnapshotHash,prior?.rowsHash??contentHash([]));
   const fresh=row.evidenceState==='VALID',expectedFresh=e.expected[0]==='VALID',pass=row.finding==='MET',expectedPass=e.expected[1]==='MET';
   if(fresh&&!expectedFresh)eligibilityFalseAccept++;if(!fresh&&expectedFresh)eligibilityFalseReject++;
   if(pass&&!expectedPass)falseAccept++;if(!pass&&expectedPass)falseReject++;
   if(row.evidenceState===e.expected[0]&&row.finding===e.expected[1])correct++;else incorrect++;
  }
  prior=h.eventReceipt;
 }
 return {correct,incorrect,falseAccept,falseReject,eligibilityFalseAccept,eligibilityFalseReject};
}
function materialize(name,arrivals){
 const byId=new Map(),seen=new Map(),history=[],counts={ACCEPTED:0,DUPLICATE:0,CONFLICT:0,STALE:0};let prior=null;
 let totals={calls:0,rows:0,reassessments:0,correct:0,incorrect:0,falseAccept:0,falseReject:0,eligibilityFalseAccept:0,eligibilityFalseReject:0};
 for(const [index,raw] of arrivals.entries()){
  const e=raw.duplicateOf===undefined?raw:arrivals[raw.duplicateOf],k=JSON.stringify([e.id,e.revision]),hash=contentHash(e);
  let disposition;
  if(seen.has(k))disposition=seen.get(k)===hash?'DUPLICATE':'CONFLICT';
  else if((byId.get(e.id)?.revision??0)>e.revision)disposition='STALE';
  else {disposition='ACCEPTED';byId.set(e.id,e);seen.set(k,hash);}
  counts[disposition]++;
  const timeline=[...byId.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  // All arms receive identical durable-journal and replay semantics; no comparator
  // is deprived of memoization inside a replay. Cross-arrival caching is not claimed.
  const result=arms[name](timeline.map(snapshot));
  const metrics=audit(result,timeline);
  for(const [k,v] of Object.entries(metrics))totals[k]+=v;
  totals.calls+=result.totalCalls;totals.rows+=result.totalRows;totals.reassessments+=result.history.reduce((n,h)=>n+h.dirty.length,0);
  const canonical=semantic(result),payload={index,arrivalHash:contentHash(raw),disposition,previousArrivalHash:prior,canonicalHash:contentHash(canonical)};
  const receipt={...payload,receiptHash:contentHash(payload)};prior=receipt.receiptHash;
  history.push({receipt,canonical,metrics,calls:result.totalCalls,rows:result.totalRows,reassessments:result.history.reduce((n,h)=>n+h.dirty.length,0)});
 }
 return {history,counts,totals,order:[...byId.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).map(e=>e.id)};
}
function durableWrite(path,value){
 const temp=path+'.tmp';const fd=openSync(temp,'w');try{writeFileSync(fd,JSON.stringify(value));fsyncSync(fd);}finally{closeSync(fd);}
 renameSync(temp,path);const d=openSync(dirname(path),'r');try{fsyncSync(d)}finally{closeSync(d);}
}
const [mode,arm,path]=process.argv.slice(2);
if(mode==='interrupt'){
 // Actual subprocess death after durable input and computation, before publication.
 let accepted=0;const prefix=[];
 const limit=frozen.interruptAfterAcceptedArrival;
 for(const e of frozen.events){prefix.push(e);if(e.duplicateOf===undefined&&e.expectedDisposition!=='CONFLICT')accepted++;if(accepted===limit)break;}
 durableWrite(path,prefix);materialize(arm,prefix);process.kill(process.pid,'SIGKILL');
}else if(mode==='recover'){
 const prefix=JSON.parse(readFileSync(path,'utf8'));
 assert.deepEqual(prefix,frozen.events.slice(0,prefix.length));
 const prefixResult=materialize(arm,prefix);
 const result=materialize(arm,frozen.events);
 assert.deepEqual(prefixResult.history,result.history.slice(0,prefix.length));
 durableWrite(path+'.result',{prefixLength:prefix.length,result});
}else{
 const out=mode??'/tmp/q3b-lifecycle';mkdirSync(out,{recursive:true});
 const measurements=[],results={},recoveries={},failures=[];
 const names=Object.keys(arms);
 for(let i=0;i<frozen.repetitions;i++)for(const name of names.slice(i%names.length).concat(names.slice(0,i%names.length))){
  const start=performance.now(),cpu=process.cpuUsage(),result=materialize(name,frozen.events),usage=process.cpuUsage(cpu);
  measurements.push({arm:name,iteration:i+1,elapsedMs:performance.now()-start,cpuMs:(usage.user+usage.system)/1000});
  if(results[name])assert.deepEqual(results[name],result);else results[name]=result;
 }
 for(const name of names){
  const x=results[name];
  for(const [k,v] of Object.entries(frozen.expectedDispositionCounts))if(x.counts[k]!==v)failures.push(name+' disposition '+k);
  if(JSON.stringify(x.order)!==JSON.stringify(frozen.expectedCanonicalOrder))failures.push(name+' order');
  if(x.totals.incorrect)failures.push(name+' incorrect outcomes');
  const pre=x.history[2].canonical.map(h=>h.event),post=x.history[5].canonical.map(h=>h.event);
  if(JSON.stringify(pre)!=='["a","b","c"]'||JSON.stringify(post)!=='["a","c","b"]')failures.push(name+' effective-date reconstruction');
  const dir=mkdtempSync(join(tmpdir(),'aegis-lifecycle-')),journal=join(dir,'journal.json');
  try{
   const killed=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'interrupt',name,journal],{encoding:'utf8'});
   assert.equal(killed.signal,'SIGKILL',killed.stderr);
   const start=performance.now(),resumed=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'recover',name,journal],{encoding:'utf8'});
   const recoveryMs=performance.now()-start;
   assert.equal(resumed.status,0,resumed.stderr);
   const saved=JSON.parse(readFileSync(journal+'.result','utf8'));
   assert.deepEqual(saved.result,x);
   recoveries[name]={signal:killed.signal,prefixLength:saved.prefixLength,recoveryMs,outputHash:contentHash(saved.result.history.map(h=>h.receipt)),recoveredExactly:true};
  }catch(e){recoveries[name]={recoveredExactly:false,error:String(e)};failures.push(name+' recovery');}
  finally{rmSync(dir,{recursive:true,force:true});}
  writeFileSync(join(out,name+'-raw.json'),JSON.stringify(x,null,2)+'\n');
 }
 const canonicalHashes=Object.fromEntries(names.map(n=>[n,contentHash(results[n].history.map(h=>h.receipt))]));
 if(new Set(Object.values(canonicalHashes)).size!==1)failures.push('Cross-arm receipt/output inequality');
 const median=arr=>[...arr].sort((a,b)=>a-b)[Math.floor(arr.length/2)];
 const scores=Object.fromEntries(names.map(n=>[n,{...results[n].totals,medianMs:median(measurements.filter(m=>m.arm===n).map(m=>m.elapsedMs)),medianCpuMs:median(measurements.filter(m=>m.arm===n).map(m=>m.cpuMs)),canonicalHash:canonicalHashes[n]}]));
 const report={schema:'aegis.lifecycle-qualification.v1',sourceFreezeHash:contentHash(frozen),scores,measurements,recoveries,failures,limitations:['Internally authored synthetic full snapshots; no actual external inference, independent human adjudication, or vendor comparator.','Arrival journal and recovery wrapper are experiment-only and shared; no claim of production durability or superior recovery mechanism.','Every arrival rematerializes the canonical timeline, including duplicates; both incremental arms have equivalent within-replay memoization.','One small constructed timeline, repeated timing measurements; not generalizable performance evidence.','Recovery includes child startup and prefix plus complete replay; one interruption per arm, not a stable latency estimate.','No superiority claim unless equivalent output and materially stronger measured outcome; a tie or adverse result is retained.']};
 writeFileSync(join(out,'summary.json'),JSON.stringify({...report,receiptHash:contentHash(report)},null,2)+'\n');
 console.log(JSON.stringify(report));
 if(failures.length)process.exitCode=1;
}
