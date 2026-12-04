import {readFile,writeFile,access} from 'node:fs/promises';
import {join,basename,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {digest} from './capture-federal-sources.mjs';
import {parseCsv} from './evaluate-federal-register.mjs';
import {contentHash} from '../assurance/replay.mjs';
import {runNative} from '../assurance/native.mjs';
import {performance} from 'node:perf_hooks';
import {registerObservations,registerDigest} from '../fixtures/register-role-qualification.mjs';
const load=async p=>JSON.parse(await readFile(p,'utf8'));
const native=(mode,input)=>runNative({mode,input});
export async function verifyTrace(dir,map,pinned){
 const manifest=await load(join(dir,'manifest.json'));if(!manifest.complete||manifest.records.length!==8)throw Error('Original capture required');
 const buffers=new Map();for(const rec of manifest.records){const expected=pinned.records.find(x=>x.id===rec.id);if(!expected||rec.sourceDigest!==expected.sourceDigest||basename(rec.filename)!==rec.filename)throw Error('Unexpected source');const bytes=await readFile(join(dir,rec.filename));if(digest(bytes)!==expected.sourceDigest)throw Error('Source digest mismatch');buffers.set(rec.id,bytes)}
 if(map.expertApproval!==false||map.legalApplicability!=='UNDETERMINED')throw Error('No external approval');
 const entries=[];for(const e of map.entries){const bytes=buffers.get(e.sourceId),needle=Buffer.from(e.anchor);const at=bytes?.indexOf(needle)??-1;if(at<0||bytes.indexOf(needle,at+needle.length)>=0)throw Error('Missing or ambiguous source anchor: '+e.sourceId+' '+e.anchor);if(e.implementation)await access(e.implementation);entries.push({...e,sourceDigest:digest(bytes),byteStart:at,byteEndExclusive:at+needle.length,anchorDigest:digest(bytes.subarray(at,at+needle.length))});}
 if(new Set(entries.map(e=>e.sourceId)).size!==8)throw Error('All eight sources must be covered');
 const receipt={kind:'federal-source-control-trace',entries,sourceCount:8,expertApproval:false,legalApplicability:'UNDETERMINED',iscEvidenceCredited:false,limitations:map.limitations};
 return {trace:{...receipt,receiptHash:contentHash(receipt)},register:buffers.get('GC_AI_REGISTER_MVP')};
}
export function rowsFrom(bytes){const [header,...rows]=parseCsv(bytes.toString('utf8'));if(rows.some(x=>x.length!==header.length))throw Error('Malformed inventory');return rows.map(x=>Object.fromEntries(header.map((h,i)=>[h,x[i].trim()])))}
const phases={'in production':'COMPLETED','in development':'IN_PROGRESS'};
const c0={id:'C-LAB-NOTICE-METADATA',kind:'data',metric:'missingRate',field:'notification',operator:'<=',threshold:1},c1={...c0,threshold:0};
export function prepare(rows){
 const source=rows.map(x=>({id:x.ai_register_id,status:x.ai_system_status_en.toLowerCase(),personal:x.involves_personal_information,notification:x.notification_ai}));
 if(new Set(source.map(x=>x.id)).size!==source.length||source.some(x=>!x.id))throw Error('Missing/duplicate register identifiers');return source;
}
// This is a hypothetical metadata-review policy, not a federal legal applicability determination.
export function runIntegrated(rows,sourceDigest){
 const receipts=[],out=[];
 for(let off=0;off<rows.length;off+=40){
  const group=rows.slice(off,off+40),scenarioId='register-lab-'+off;
  const old=[{id:'LAB-NOTICE',section:'Laboratory metadata check',text:'Allow missing notification metadata'}],next=[{...old[0],text:'Flag missing notification metadata for review'}];
  const before={version:'lab-v1',controls:[c0]},after={version:'lab-v2',controls:[c1]};
  const systems=group.map(x=>{const input={schema:{notification:'string'},records:[{notification:x.notification}]};const applies=Boolean(phases[x.status])&&x.personal==='Y';return {id:x.id,controlIds:applies?[c0.id]:[],inputs:{data:input},evidence:applies?{[c0.id]:{status:'VALID',source:sourceDigest,fixtureHash:contentHash(input)}}:{}}});
  const workItems=group.filter(x=>phases[x.status]).map(x=>({id:'LAB-'+x.id,systemId:x.id,phase:phases[x.status]}));
  const assessments=systems.filter(x=>workItems.some(w=>w.systemId===x.id&&w.phase==='COMPLETED')).map(x=>({id:'LAB-'+x.id,systemId:x.id,status:'completed',policyVersion:before.version,inputHashes:{data:contentHash(x.inputs.data)},findings:x.controlIds.length?{[c0.id]:'MET'}:{}}));
  const policy={sourceId:'DIRECTIVE_ADM',before:{version:before.version,sourceDigest:contentHash(old),clauses:old},after:{version:after.version,sourceDigest:contentHash(next),clauses:next},mappings:[{...c1,clauseId:'LAB-NOTICE',mappingStatus:'PROPOSED'}],systems:systems.map(s=>({id:s.id,controlIds:s.controlIds})),workItems};
  const result=native('integrated',{scenarioId,policy,replay:{scenarioId,before,after,systems,assessments}});
  receipts.push(result.receiptHash);
  const impacted=new Set(result.affectedSystemIds);
  for(const x of group){const finding=result.findingsTrace.find(f=>f.assessmentId==='LAB-'+x.id);const queued=result.reassessmentQueue.find(w=>w.systemId===x.id);out.push({id:x.id,affected:impacted.has(x.id),finding:finding?.recomputedCurrent??null,action:queued?.action??null,sourceDigest,inputHash:contentHash(x),traceHash:result.receiptHash});}
 }
 return {rows:out,receipts};
}
// Independently coded plain row-wise spreadsheet-equivalent reference rules.
// No native engine or impact compiler used here. Not a timed human analyst.
export function manualEquivalent(rows,sourceDigest){const out=[];for(const x of rows){const active=x.status==='in production',development=x.status==='in development';let affected=false,finding=null,action=null;if((active||development)&&x.personal==='Y'){affected=true;if(active){finding=x.notification===''?'NOT_MET':'MET';action='SCHEDULE_HISTORICAL_NATIVE_REPLAY'}else action='REBASE_AND_REASSESS_BEFORE_APPROVAL'}out.push({id:x.id,affected,finding,action,sourceDigest,inputHash:contentHash(x),traceHash:null})}return {rows:out}}
export function compareRegister(bytes){
 const sourceDigest=digest(bytes),rows=prepare(rowsFrom(bytes));const observations=[];
 let engine,reference;
 for(let i=0;i<5;i++){const order=i%2?[['reference',manualEquivalent],['engine',runIntegrated]]:[['engine',runIntegrated],['reference',manualEquivalent]];for(const [name,fn] of order){const t=performance.now(),x=fn(rows,sourceDigest),ms=performance.now()-t;observations.push({iteration:i+1,method:name,ms:Number(ms.toFixed(4))});if(name==='engine'){if(engine&&contentHash(engine)!==contentHash(x))throw Error('Engine reproducibility failure');engine=x}else{if(reference&&contentHash(reference)!==contentHash(x))throw Error('Reference reproducibility failure');reference=x}}}
 const labels=reference.rows.map(x=>Number(x.affected)),predictions=engine.rows.map(x=>Number(x.affected));
 const impact=native('classifier',{labels,predictions}).metrics;
 const matches=engine.rows.filter((x,i)=>x.id===reference.rows[i].id&&x.affected===reference.rows[i].affected&&x.finding===reference.rows[i].finding&&x.action===reference.rows[i].action).length;
 const facts=x=>['id='+x.id,'affected='+x.affected,'finding='+String(x.finding),'action='+String(x.action)];
 const output=native('grounded-claims',{datasetVersion:'gc-ai-register-lab-v1',modelVersion:'aegis-integrated-output-v1',cases:engine.rows.map((x,i)=>({id:x.id,referenceFacts:facts(reference.rows[i]),outputClaims:facts(x),abstained:false}))}).metrics;
 const audit=x=>['id','affected','finding','action','sourceDigest','inputHash','traceHash'].reduce((n,k)=>n+Number(Object.hasOwn(x,k)&&(k!=='traceHash'||x[k]!==null)),0);
 const deterministic={kind:'aegis-register-integrated-lab',sourceDigest,rows:rows.length,impact,matches,engineAuditFields:engine.rows.reduce((n,x)=>n+audit(x),0),referenceAuditFields:reference.rows.reduce((n,x)=>n+audit(x),0),auditFieldsPossible:rows.length*7,engineReceipts:engine.receipts,outputQuality:{cases:output.cases,totalSupported:output.totalSupported,totalUnsupported:output.totalUnsupported},engineRowsHash:contentHash(engine.rows),referenceRowsHash:contentHash(reference.rows),humanAnalystTimeMeasured:false,independentLabelsVerified:false,representativeFederalProductionEnvironment:false,iscEvidenceCredited:false,limitations:['Real federal public inventory metadata; lab workflow and threshold are hypothetical.','Completed assessments are constructed lab baselines, not historical institutional assessment records.','Exact rule agreement measures workflow conformance, not legal decision accuracy.','Timing is machine execution on a matched input, not human effort or end-to-end customer cost.','Trace completeness rubric counts emitted content receipt; reference is not a commercial product.']};
 return {deterministic:{...deterministic,receiptHash:contentHash(deterministic)},observations};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [dir,out]=process.argv.slice(2);if(!dir||!out)throw Error('capture directory and output required');
 const map=await load('ops/policy-mappings/FEDERAL_trace_v1.json'),pinned=await load('ops/policy-snapshots/FEDERAL_REFERENCE_2026-12-04.manifest.json');
 const {trace,register}=await verifyTrace(dir,map,pinned);
 const rawRows=rowsFrom(register);if(digest(register)!==registerDigest)throw Error('Role fixture source mismatch');for(const x of registerObservations){const row=rawRows.find(r=>r.ai_register_id===x.id);if(!row||row.ai_system_status_en!==x.status||row.involves_personal_information!==x.personal||row.notification_ai!==x.notification)throw Error('Public role fixture mismatch')}
 const report=compareRegister(register);
 await writeFile(join(out,'source-trace.json'),JSON.stringify(trace,null,2)+'\n');await writeFile(join(out,'register-integrated.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({sources:trace.sourceCount,anchors:trace.entries.length,traceReceipt:trace.receiptHash,...report.deterministic,observations:report.observations}));
}
