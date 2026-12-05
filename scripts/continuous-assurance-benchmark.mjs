import {readFile,writeFile} from 'node:fs/promises';import {join} from 'node:path';import {performance} from 'node:perf_hooks';
import {digest} from './capture-federal-sources.mjs';import {rowsFrom,prepare} from './qualify-federal-register.mjs';import {contentHash} from '../assurance/replay.mjs';import {replayContinuous,sealContinuousEvent} from '../assurance/continuous-replay.mjs';
const clone=structuredClone;
const [dir,out]=process.argv.slice(2);
const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));
async function original(id){const r=manifest.records.find(x=>x.id===id);const bytes=await readFile(join(dir,r.filename));if(digest(bytes)!==r.sourceDigest)throw Error('Source digest mismatch');return {bytes,digest:r.sourceDigest}}
const register=await original('GC_AI_REGISTER_MVP'),notice=await original('DADM_AMENDMENTS_2023');
const observations=prepare(rowsFrom(register.bytes)),sourceDigest=register.digest,policyNoticeDigest=notice.digest;
const controls=[{id:'C-DATA',kind:'data',metric:'missingRate',field:'notification',operator:'<=',threshold:1},{id:'C-MODEL',kind:'classifier',metric:'accuracy',operator:'>=',threshold:.75},{id:'C-OUTPUT',kind:'output',metric:'passRate',operator:'>=',threshold:.75}];
const systems=observations.map((r,i)=>{
 // Actual inventory metadata only for data. Model and output checks are constructed laboratory observations, not federal model outcomes.
 const inputs={data:{schema:{notification:'string'},records:[{notification:r.notification}]},classifier:{labels:[0,1,0,1],predictions:i%3===0?[0,1,1,1]:[0,1,0,1]},output:{outputs:[r.id+' disclosed',r.id+(i%5===0?'':' disclosed')],requiredPhrases:['disclosed'],forbiddenPhrases:[]}};
 return {id:r.id,inputs,versions:{data:'dataset-v1',classifier:'model-v1',output:'output-v1'},reviewerAuthorized:true,evidence:Object.fromEntries(controls.map(c=>[c.id,{status:'VALID',fixtureHash:contentHash(inputs[c.kind]),validUntil:i%17===0?'2026-12-07':'2027-01-01'}]))};
});
const snapshots=[{id:'baseline',asOf:'2026-12-04',policyVersion:'lab-v1',systems,controls}];
function event(id,mutate){const s=clone(snapshots.at(-1));s.id=id;mutate(s);snapshots.push(s)}
event('regulatory-change-notice-simulation',s=>{s.policyVersion='lab-v2';s.controls[0].threshold=0});
event('model-version',s=>{s.systems.forEach((x,i)=>{if(i%11===0){x.versions.classifier='model-v2';x.inputs.classifier.predictions[1]=0;x.evidence['C-MODEL'].fixtureHash=contentHash(x.inputs.classifier)}})});
event('dataset-version',s=>{s.systems.forEach((x,i)=>{if(i%13===0){x.versions.data='dataset-v2';x.inputs.data.records[0].notification=null;x.evidence['C-DATA'].fixtureHash=contentHash(x.inputs.data)}})});
event('evaluation-threshold',s=>{s.policyVersion='lab-v3';s.controls[1].threshold=1});
event('evidence-expiration',s=>{s.asOf='2026-12-08'});
event('evidence-revocation',s=>{s.systems.forEach((x,i)=>{if(i%19===0)x.evidence['C-OUTPUT'].status='REVOKED'})});
event('reviewer-authorization-revocation',s=>{s.systems.forEach((x,i)=>{if(i%23===0)x.reviewerAuthorized=false})});
event('unchanged-event',()=>{});
event('compound-recovery',s=>{s.systems.forEach((x,i)=>{if(i%19===0)x.evidence['C-OUTPUT'].status='VALID';if(i%23===0)x.reviewerAuthorized=true;if(i%17===0)for(const e of Object.values(x.evidence))e.validUntil='2027-01-01'})});
const context={sourceDigest,policyNoticeDigest};
// Independent reference: explicit equality of dependency fields, independently computed scalar metrics.
// Same substantive output, source, scope, state, audit, receipt generation. Both incremental arms can reuse metrics.
function reference(full){
 let totalCalls=0,totalRows=0;const history=[],priorCells=new Map();let memo=new Map();
 for(const s of snapshots){if(full)memo=new Map();const dirty=[],rows=[],beforeCalls=totalCalls,priorSnapshotHash=history.at(-1)?.eventReceipt.rowsHash??contentHash([]);
  for(const sys of s.systems)for(const control of s.controls){
   const input=sys.inputs[control.kind],inputHash=contentHash(input),e=sys.evidence[control.id],id=sys.id+':'+control.id;
   let evidenceState='VALID';if(!e)evidenceState='MISSING';else if(e.status!=='VALID')evidenceState=e.status;else if(e.fixtureHash!==inputHash)evidenceState='INPUT_MISMATCH';else if(e.validUntil<s.asOf)evidenceState='EXPIRED';
   const review=sys.reviewerAuthorized?'PENDING_HUMAN_REVIEW':'REVIEWER_REVOKED';
   const state={systemId:sys.id,controlId:control.id,control,inputHash,inputVersion:sys.versions[control.kind],evidenceHash:contentHash(e??null),evidenceState,review};
   const old=priorCells.get(id);
   const changed=!old||Object.keys(state).some(k=>k==='control'?JSON.stringify(state[k])!==JSON.stringify(old.state[k]):state[k]!==old.state[k]);
   let body;if(!full&&!changed)body=old.body;else{
    dirty.push(id);let measurement=null,finding='UNABLE_TO_DETERMINE';
    if(control.applicable===false)finding='NOT_APPLICABLE';
    else if(evidenceState==='VALID'){
     const key=control.kind+':'+inputHash;
     if(!memo.has(key)){
      totalCalls++;let n=0,value;
      if(control.kind==='data'){n=input.records.length;value=input.records.filter(x=>x.notification===null||x.notification===undefined||x.notification==='').length/n}
      else if(control.kind==='classifier'){n=input.labels.length;value=input.labels.filter((x,i)=>x===input.predictions[i]).length/n}
      else {n=input.outputs.length;value=input.outputs.filter(x=>input.requiredPhrases.every(p=>x.toLowerCase().includes(p.toLowerCase()))&&input.forbiddenPhrases.every(p=>!x.toLowerCase().includes(p.toLowerCase()))).length/n}
      totalRows+=n;memo.set(key,Number(value.toFixed(6)));
     }
     measurement=memo.get(key);finding=control.operator==='>='?measurement>=control.threshold?'MET':'NOT_MET':measurement<=control.threshold?'MET':'NOT_MET';
    }
    if(review==='REVIEWER_REVOKED'&&control.applicable!==false)finding='UNABLE_TO_DETERMINE';
    body={...state,finding,measurement,action:finding==='UNABLE_TO_DETERMINE'?'REVIEW_EVIDENCE_OR_AUTHORIZATION':finding==='NOT_MET'?'REMEDIATE':finding==='NOT_APPLICABLE'?'RETAIN_HISTORY':'REVIEW_TECHNICAL_RESULT'};
    priorCells.set(id,{state,body});
   }
   const row={...body,event:s.id,sourceDigest,policyNoticeDigest,policyVersion:s.policyVersion,priorSnapshotHash};rows.push({...row,receiptHash:contentHash(row)});
  }
  const eventReceipt=sealContinuousEvent(s,rows,history.at(-1)?.eventReceipt.receiptHash??null,context,history.length);history.push({event:s.id,dirty,rows,evaluationCalls:totalCalls-beforeCalls,eventReceipt});
 }
 return {history,totalCalls,totalRows};
}
const arms={aegis:()=>replayContinuous(snapshots,context),full:()=>reference(true),incremental:()=>reference(false)};
const measurements=[],results={};
function verify(x){let count=0,prior=contentHash([]);for(const event of x.history){for(const row of event.rows){const {receiptHash,...body}=row;if(contentHash(body)!==receiptHash||row.priorSnapshotHash!==prior)throw Error('Receipt reconstruction failed');count++}prior=contentHash(event.rows)}return count}
for(let i=0;i<5;i++)for(const name of Object.keys(arms).slice(i%3).concat(Object.keys(arms).slice(0,i%3))){
 const cpu=process.cpuUsage(),start=performance.now(),x=arms[name](),audit=verify(x),outputHash=contentHash(x.history.map(h=>h.rows)),ms=performance.now()-start,usage=process.cpuUsage(cpu);
 if(results[name]&&results[name].outputHash!==outputHash)throw Error('Non-reproducible '+name);
 results[name]={...x,outputHash,audit};measurements.push({name,iteration:i+1,ms:Number(ms.toFixed(4)),cpuMs:Number(((usage.user+usage.system)/1000).toFixed(3))});
}
const full=results.full,oracle=results.incremental,events=snapshots.map((s,i)=>{
 const a=results.aegis.history[i],r=oracle.history[i],f=full.history[i],expected=new Set(r.dirty),actual=new Set(a.dirty);
 const stale=a.rows.filter((x,j)=>x.finding!==f.rows[j].finding).length,unequal=a.rows.filter((x,j)=>contentHash(x)!==contentHash(f.rows[j])).length;
 return {id:s.id,cells:a.rows.length,expectedImpacts:expected.size,actualImpacts:actual.size,missed:[...expected].filter(x=>!actual.has(x)).length,unnecessary:[...actual].filter(x=>!expected.has(x)).length,staleFindings:stale,unequal,fullReassessments:f.dirty.length,engineCalls:a.evaluationCalls,fullCalls:f.evaluationCalls,referenceCalls:r.evaluationCalls};
});
const median=x=>[...x].sort((a,b)=>a-b)[Math.floor(x.length/2)];
const eventHashes=Object.values(results).map(v=>contentHash(v.history.map(h=>h.eventReceipt)));if(new Set(eventHashes).size!==1)throw Error('Event receipt equivalence failed');
const summary={schema:'aegis.continuous-assurance.experiment.v1',sourceDigest,policyNoticeDigest,systems:systems.length,controls:controls.length,events,arms:Object.fromEntries(Object.entries(results).map(([k,v])=>[k,{outputHash:v.outputHash,auditRows:v.audit,evaluationCalls:v.totalCalls,recordsEvaluated:v.totalRows,reassessments:v.history.reduce((n,e)=>n+e.dirty.length,0),medianMs:median(measurements.filter(x=>x.name===k).map(x=>x.ms)),medianCpuMs:median(measurements.filter(x=>x.name===k).map(x=>x.cpuMs)),repetitions:5}])),measurements,limitations:['Actual public register metadata and actual change-notice bytes; versioned controls and events are constructed, not verified old/new authoritative directive texts.','Model and output observations are constructed, not actual federal AI outputs.','Reference uses independently implemented scalar metrics and dependency field comparisons; not an independent human evaluation or competitor.','Both incremental arms reuse measurements; full arm reuses within each event only. CPU time and record evaluations are proxies, not dollar cost or analyst effort.','All outputs remain technical findings; no legal applicability or human approval.'],humanAnalystTimeMeasured:false,independentLabels:false};
await writeFile(join(out,'continuous-assurance.json'),JSON.stringify({...summary,receiptHash:contentHash(summary)},null,2)+'\n');
for(const [k,v] of Object.entries(results))await writeFile(join(out,k+'-continuous-rows.json'),JSON.stringify(v.history,null,2)+'\n');
console.log(JSON.stringify({...summary,receiptHash:contentHash(summary)}));
if(new Set(Object.values(results).map(x=>x.outputHash)).size!==1||events.some(x=>x.missed||x.unnecessary||x.staleFindings||x.unequal))process.exitCode=1;
