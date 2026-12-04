/** Import actual external model outputs through existing named-tenant API.
 * Export reproducible PROV-O exchange receipt. No new product service.
 */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,createHash} from 'node:crypto';
import net from 'node:net';
import {contentHash} from '../assurance/replay.mjs';
import {runNative} from '../assurance/native.mjs';
const [mode,out]=process.argv.slice(2);
const read=async name=>JSON.parse(await readFile(join(out,name),'utf8'));
const hash=async name=>'sha256:'+createHash('sha256').update(await readFile(join(out,name))).digest('hex');
const training=await read('training-receipt.json'),runtime=await read('runtime-receipt.json'),data=await read('dataset.json'),heldout=await read('heldout-input.json'),outputs=await read('runtime-output.json');
for(const [key,file] of [['datasetHash','dataset.json'],['modelHash','model.onnx'],['inputHash','heldout-input.json']]){
 assert.equal(training[key],await hash(file));assert.equal(runtime[key],training[key]);
}
assert.equal(runtime.trainingReceiptHash,await hash('training-receipt.json'));assert.equal(runtime.actualOutputHash,await hash('runtime-output.json'));
assert.equal(runtime.exactLabelAgreement,true);assert.equal(runtime.sovereignHostingVerified,false);
assert.equal(heldout.labels.length,45);assert.equal(outputs.predictions.length,45);
assert.deepEqual(heldout.labels,heldout.rowIds.map(i=>data.labels[i]));
const classifier={labels:heldout.labels,predictions:outputs.predictions},calibration={datasetVersion:training.datasetHash,modelVersion:training.modelHash,labels:heldout.labels,probabilities:outputs.probabilities,bins:10};
const inputHash=contentHash(classifier),scenarioId='external-onnx-iris-lab-v1';
const control={id:'C-MODEL',kind:'classifier',metric:'accuracy',operator:'>=',threshold:.70},updated={...control,threshold:.90};
const before={version:'lab-v1',controls:[control]},after={version:'lab-v2',controls:[updated]};
const prior=[{id:'LAB-ACC',section:'Simulated model quality requirement',text:'Accuracy at least 0.70'}],next=[{...prior[0],text:'Accuracy at least 0.90'}];
const native=runNative({mode:'classifier',input:classifier});
const system={id:'external-onnx-iris',controlIds:[control.id],inputs:{classifier},evidence:{[control.id]:{status:'VALID',fixtureHash:inputHash,source:runtime.actualOutputHash,modelHash:runtime.modelHash,datasetHash:runtime.datasetHash}}};
const historical={id:'external-assessment-v1',systemId:system.id,status:'completed',policyVersion:before.version,inputHashes:{classifier:inputHash},findings:{[control.id]:native.metrics.accuracy>=control.threshold?'MET':'NOT_MET'}};
const policy={sourceId:'DIRECTIVE_ADM',before:{version:before.version,sourceDigest:contentHash(prior),clauses:prior},after:{version:after.version,sourceDigest:contentHash(next),clauses:next},mappings:[{...updated,clauseId:'LAB-ACC',mappingStatus:'PROPOSED'}],systems:[{id:system.id,controlIds:[control.id]}],workItems:[{id:historical.id,systemId:system.id,phase:'COMPLETED'}]};
const integrated={scenarioId,policy,replay:{scenarioId,before,after,systems:[system],assessments:[historical]}};
const neg=structuredClone(integrated);neg.replay.systems[0].evidence[control.id].status='REVOKED';
const urn=h=>'urn:sha256:'+h.slice(7);
function prov(result){return {'@context':{'prov':'http://www.w3.org/ns/prov#','aegis':'https://aegis.noetfield.com/ns#'},'@graph':[
 ...[['model',runtime.modelHash],['dataset',runtime.datasetHash],['input',runtime.inputHash],['output',runtime.actualOutputHash]].map(([type,h])=>({'@id':urn(h),'@type':'prov:Entity','aegis:kind':type})),
 {'@id':urn(runtime.actualOutputHash)+':inference','@type':'prov:Activity','prov:used':[urn(runtime.modelHash),urn(runtime.inputHash)].map(id=>({'@id':id})),'prov:generated':{'@id':urn(runtime.actualOutputHash)}},
 {'@id':urn(result.receiptHash),'@type':'prov:Entity','prov:wasDerivedFrom':{'@id':urn(runtime.actualOutputHash)},'aegis:classifierInputHash':inputHash}
]}}
if(mode==='verify'){
 const receipt=await read('aegis-model-exchange.json');const {receiptHash,...body}=receipt;assert.equal(contentHash(body),receiptHash);
 for(const [key,input] of [['classifier',classifier],['calibration',calibration],['integrated',integrated],['revoked',neg]]){
  const result=runNative({mode:key==='calibration'?'binary-calibration':key==='revoked'?'integrated':key,input});
  assert.deepEqual(receipt.results[key],result);
 }
 assert.deepEqual(receipt.provenance,prov(receipt.results.integrated));
 assert.equal(receipt.runtimeReceiptHash,await hash('runtime-receipt.json'));
 console.log('AEGIS_ML_READBACK_PASS '+receiptHash);
}else{
 const dir=await mkdtemp(join(tmpdir(),'aegis-external-model-')),password=randomBytes(24).toString('hex'),secret=randomBytes(32).toString('hex');
 const port=await new Promise(resolve=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})});
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,ADMIN_PASSWORD:password,SESSION_SECRET:secret,AEGIS_QUALIFY_ON_START:'0'},stdio:['ignore','ignore','inherit']});
 const base='http://127.0.0.1:'+port;
 async function post(path,input,headers={},status=200){const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(input)});assert.equal(r.status,status,path+' '+await r.clone().text());return r}
 try{
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/api/auth/status')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert(ready);
  const login=await post('/api/auth/login',{password}),cookie=login.headers.get('set-cookie').split(';')[0];
  const principal=await (await post('/api/admin/principals',{userId:'ml-lab-analyst',tenantId:'ml-lab',role:'analyst'},{Cookie:cookie},201)).json();
  const headers={Authorization:'Bearer '+principal.token};
  await post('/api/tenant/run',{mode:'classifier',input:classifier},{},401);
  const results={};
  for(const [key,input] of [['classifier',classifier],['calibration',calibration],['integrated',integrated],['revoked',neg]]){
   const m=key==='calibration'?'binary-calibration':key==='revoked'?'integrated':key;
   results[key]=(await (await post('/api/tenant/run',{mode:m,input},headers)).json()).result;
   assert.deepEqual(results[key],runNative({mode:m,input}));
  }
  assert.equal(results.revoked.findingsTrace[0].recomputedCurrent,'UNABLE_TO_DETERMINE');
  const record={schema:'aegis.ml-exchange.assurance.v1',systemIdentity:'external-onnx-iris',runtimeReceiptHash:await hash('runtime-receipt.json'),modelHash:runtime.modelHash,datasetHash:runtime.datasetHash,evaluationInputHash:runtime.inputHash,actualOutputHash:runtime.actualOutputHash,nativeClassifierInputHash:inputHash,results,provenance:prov(results.integrated),limitations:['Public non-federal Iris dataset, actual trained model and portable ONNX execution, hypothetical technical thresholds.','Separate mainstream runtime and independent process readback; no independent organization or hosted sovereign AI platform, no regulatory approval.'],sovereignIntegrationVerified:false,governmentOperation:false};
  const receipt={...record,receiptHash:contentHash(record)};await writeFile(join(out,'aegis-model-exchange.json'),JSON.stringify(receipt,null,2)+'\n');
  console.log('AEGIS_ML_EXCHANGE '+JSON.stringify({receiptHash:receipt.receiptHash,modelHash:runtime.modelHash,datasetHash:runtime.datasetHash,evaluationInputHash:runtime.inputHash,actualOutputHash:runtime.actualOutputHash,accuracy:results.classifier.metrics.accuracy,n:results.classifier.metrics.n,brier:results.calibration.metrics.brierScore,replay:results.integrated.findingsTrace,revoked:results.revoked.findingsTrace[0].recomputedCurrent,sovereignIntegrationVerified:false}));
 }finally{if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done}await rm(dir,{recursive:true,force:true})}
}
