/** Matched machine benchmark; both arms emit the identical evidence contract. */
import {readFile,writeFile} from 'node:fs/promises';import {join} from 'node:path';import {performance} from 'node:perf_hooks';import {digest} from './capture-federal-sources.mjs';
import {contentHash} from '../assurance/replay.mjs';import {rowsFrom,prepare,runIntegrated,manualEquivalent} from './qualify-federal-register.mjs';import {runNative} from '../assurance/native.mjs';
const [dir,out]=process.argv.slice(2);const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8')),source=manifest.records.find(r=>r.id==='GC_AI_REGISTER_MVP');const bytes=await readFile(join(dir,source.filename));
if(digest(bytes)!==source.sourceDigest)throw Error('Source digest mismatch');
const input=prepare(rowsFrom(bytes)),sourceDigest=source.sourceDigest,policy={id:'LAB-NOTICE',before:'lab-v1',after:'lab-v2',rule:'production or development AND personal Y; missing notification -> reassessment',thresholdBefore:1,thresholdAfter:0},policyHash=contentHash(policy);
const inputs=new Map(input.map(x=>[x.id,x]));
function equivalent(rows){
 return rows.map(x=>{
  const original=inputs.get(x.id);if(!original)throw Error('Unknown row');
  const base={id:x.id,sourceDigest,policyHash,policyFrom:policy.before,policyTo:policy.after,inputHash:x.inputHash,affected:x.affected,finding:x.finding,action:x.action,review:'PENDING',sourceLifecycle:original.status};
  return {...base,receiptHash:contentHash(base)};
 });
}
function audit(rows){
 let valid=0;const seen=new Set();for(const row of rows){
  const {receiptHash,...base}=row,original=inputs.get(row.id);
  if(original&&row.sourceDigest===sourceDigest&&row.policyHash===policyHash&&row.policyFrom===policy.before&&row.policyTo===policy.after&&row.inputHash===contentHash(original)&&row.sourceLifecycle===original.status&&row.review==='PENDING'&&receiptHash===contentHash(base)&&!seen.has(row.id))valid++;
  seen.add(row.id);
 }return {valid,possible:input.length,allRowsUnique:seen.size===input.length};
}
const methods={engine:runIntegrated,reference:manualEquivalent},trials=[],results={};
for(let i=0;i<7;i++)for(const name of (i%2?['reference','engine']:['engine','reference'])){
 const start=performance.now(),result=methods[name](input,sourceDigest),rows=equivalent(result.rows),quality=audit(rows),serialized=JSON.stringify(rows),elapsed=performance.now()-start;
 const outputHash=contentHash(rows);if(results[name]&&results[name].outputHash!==outputHash)throw Error('Reproducibility failed');
 results[name]={rows,outputHash,quality,supplementalNativeReceipts:name==='engine'?result.receipts:[]};
 trials.push({iteration:i+1,method:name,ms:Number(elapsed.toFixed(4)),bytes:Buffer.byteLength(serialized)});
}
const e=results.engine,ref=results.reference;const matched=e.rows.filter((x,i)=>contentHash(x)===contentHash(ref.rows[i])).length;
const impact=runNative({mode:'classifier',input:{labels:ref.rows.map(x=>Number(x.affected)),predictions:e.rows.map(x=>Number(x.affected))}}).metrics;
const median=x=>[...x].sort((a,b)=>a-b)[Math.floor(x.length/2)];
const paired=trials.filter(x=>x.method==='engine').map(x=>x.ms-trials.find(t=>t.iteration===x.iteration&&t.method==='reference').ms);
const report={schema:'aegis.q3b.equivalent-output.v1',sourceDigest,policy,policyHash,rows:input.length,matched,impact,methods:Object.fromEntries(Object.entries(results).map(([k,v])=>[k,{outputHash:v.outputHash,validAuditRows:v.quality.valid,possibleAuditRows:v.quality.possible,reproducibilityRuns:7,medianMs:median(trials.filter(x=>x.method===k).map(x=>x.ms)),supplementalNativeReceipts:v.supplementalNativeReceipts}])),pairedMedianDifferenceMs:median(paired),trials,humanAnalystEffortMeasured:false,interpretationAccuracyMeasured:false,independentLabels:false,limitations:['Equivalent machine-generated row-level output and content receipt for both arms. No structural disadvantage imposed on comparator.','Audit validation checks source, input, policy, lifecycle, review state and receipt reconstruction, not semantic legal approval.','Native supplemental batch traces are retained but not scored as comparator omissions.','Hypothetical metadata policy; no actual federal decisions, competitor or human timing.']};
await writeFile(join(out,'q3b-equivalent-output.json'),JSON.stringify({...report,receiptHash:contentHash(report)},null,2)+'\n');for(const [name,v] of Object.entries(results))await writeFile(join(out,'q3b-'+name+'-rows.json'),JSON.stringify(v.rows,null,2)+'\n');console.log(JSON.stringify({...report,receiptHash:contentHash(report)}));if(matched!==input.length||Object.values(results).some(v=>v.quality.valid!==input.length))process.exitCode=1;
