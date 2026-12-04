/** Public, non-federal model reference experiment. No competitor or government TRL claim.
 * Attribution: Volker Lohweg, Banknote Authentication (2013), UCI ML Repository,
 * DOI 10.24432/C55P57, CC BY 4.0. https://archive.ics.uci.edu/dataset/267/banknote
 */
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
import {contentHash} from '../assurance/replay.mjs';
import {runNative} from '../assurance/native.mjs';
const source='https://archive.ics.uci.edu/ml/machine-learning-databases/00267/data_banknote_authentication.txt';
const rounded=x=>Number(x.toFixed(8));
const logistic=z=>1/(1+Math.exp(-Math.max(-50,Math.min(50,z))));
export function parseBanknote(bytes){
 const rows=bytes.toString('utf8').trim().split(/\r?\n/).map(line=>{
  const values=line.trim().split(',');if(values.length!==5||values.some(x=>!x.trim()))throw TypeError('Malformed public dataset row');
  const v=values.map(Number);if(v.some(x=>!Number.isFinite(x))||![0,1].includes(v[4]))throw TypeError('Invalid public dataset value');
  return {features:v.slice(0,4),label:v[4]};
 });
 return rows;
}
export function evaluatePublicClassifier(bytes){
 const rows=parseBanknote(bytes);if(rows.length!==1372)throw TypeError('Unexpected published dataset row count');
 const groups=new Map();for(const row of rows){const id=contentHash(row.features);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(row);}
 const train=[],test=[];let duplicates=0,contradictory=0;
 for(const [id,group] of groups){if(new Set(group.map(x=>x.label)).size!==1){contradictory+=group.length;continue;}duplicates+=group.length-1;const record={id,...group[0]};(parseInt(id.slice(7,9),16)%4===0?test:train).push(record);}
 train.sort((a,b)=>a.id.localeCompare(b.id));test.sort((a,b)=>a.id.localeCompare(b.id));
 if(train.length<500||test.length<100||test.length>500||new Set(train.map(x=>x.label)).size!==2||new Set(test.map(x=>x.label)).size!==2)throw TypeError('Invalid holdout split');
 const mean=Array.from({length:4},(_,j)=>train.reduce((s,r)=>s+r.features[j],0)/train.length);
 const sd=mean.map((m,j)=>Math.sqrt(train.reduce((s,r)=>s+(r.features[j]-m)**2,0)/train.length)||1);
 const vector=r=>r.features.map((x,j)=>(x-mean[j])/sd[j]);
 const trainX=train.map(r=>({x:[1,...vector(r)],y:r.label}));let w=[0,0,0,0,0];
 // Fixed 500 full-batch gradient steps; hyperparameters fixed before evaluation.
 for(let step=0;step<500;step++){const g=[0,0,0,0,0];for(const {x,y} of trainX){const d=logistic(x.reduce((s,v,j)=>s+v*w[j],0))-y;for(let j=0;j<5;j++)g[j]+=d*x[j];}w=w.map((v,j)=>v-.1*(g[j]/train.length+(j===0?0:.001*v)));}
 const probability=(r,shift=0)=>rounded(logistic(w[0]+vector(r).reduce((s,v,j)=>s+(v+shift)*w[j+1],0)));
 const labels=test.map(r=>r.label),probs=test.map(r=>probability(r)),predictions=probs.map(p=>Number(p>=.5)),shifted=test.map(r=>probability(r,.25)),shiftedPredictions=shifted.map(p=>Number(p>=.5));
 const prevalence=train.reduce((s,r)=>s+r.label,0)/train.length;
 const baseline=labels.map(()=>Number(prevalence>=.5));
 const call=(mode,input)=>runNative({mode,input});
 const model=call('classifier',{labels,predictions}),manualRule=call('classifier',{labels,predictions:baseline}),stress=call('classifier',{labels,predictions:shiftedPredictions});
 const calibration=call('binary-calibration',{datasetVersion:'uci-banknote-2013',modelVersion:'logistic-fixed-v1',labels,probabilities:probs,bins:10});
 const baselineCalibration=call('binary-calibration',{datasetVersion:'uci-banknote-2013',modelVersion:'training-prevalence-v1',labels,probabilities:labels.map(()=>rounded(prevalence)),bins:10});
 const data=call('data',{schema:{f0:'number',f1:'number',f2:'number',f3:'number',label:'number'},records:test.map(r=>({...Object.fromEntries(r.features.map((x,i)=>['f'+i,x])),label:r.label}))});
 // Reuse the production integrated engine with actual held-out predictions and a simulated policy.
 const scenarioId='public-model-simulated-policy-001',kind='classifier',input={labels,predictions},inputHash=contentHash(input);
 const beforeControl={id:'C-MODEL',kind,metric:'accuracy',operator:'>=',threshold:.90},afterControl={...beforeControl,threshold:.99};
 const before={version:'lab-policy-v1',controls:[beforeControl]},after={version:'lab-policy-v2',controls:[afterControl]};
 const original={id:'public-assessment-v1',systemId:'public-model',policyVersion:before.version,status:'completed',inputHashes:{classifier:inputHash},findings:{'C-MODEL':model.metrics.accuracy>=.90?'MET':'NOT_MET'}};
 const systems=[{id:'public-model',controlIds:['C-MODEL'],inputs:{classifier:input},evidence:{'C-MODEL':{status:'VALID',source:'UCI public dataset benchmark; simulated policy',fixtureHash:inputHash}}}];
 const old=[{id:'LAB-ACC',section:'Lab 1',text:'Simulated laboratory accuracy threshold 0.90'}],next=[{...old[0],text:'Simulated laboratory accuracy threshold 0.99'}];
 const policy={sourceId:'DIRECTIVE_ADM',before:{version:before.version,sourceDigest:contentHash(old),clauses:old},after:{version:after.version,sourceDigest:contentHash(next),clauses:next},mappings:[{...afterControl,clauseId:'LAB-ACC',mappingStatus:'PROPOSED'}],systems:[{id:'public-model',controlIds:['C-MODEL']}],workItems:[{id:original.id,systemId:'public-model',phase:'COMPLETED'},{id:'current-public-model',systemId:'public-model',phase:'IN_PROGRESS'},{id:'future-public-model',systemId:'public-model',phase:'PLANNED'}]};
 const fixture={scenarioId,policy,replay:{scenarioId,before,after,systems,assessments:[original]}};
 const historical=call('integrated',fixture);const tampered=structuredClone(fixture);tampered.replay.systems[0].evidence['C-MODEL'].status='REVOKED';const negative=call('integrated',tampered);
 if(negative.findingsTrace[0]?.recomputedCurrent!=='UNABLE_TO_DETERMINE')throw Error('Revoked evidence failed closed check');
 // Bounded deterministic output-quality probe, not generative model semantics.
 const facts=['holdout='+labels.length,'accuracy='+model.metrics.accuracy,'source='+contentHash({id:'uci-267'})];
 const output=call('grounded-claims',{datasetVersion:'uci-banknote-2013',modelVersion:'deterministic-report-v1',cases:[{id:'computed',referenceFacts:facts,outputClaims:facts,abstained:false},{id:'negative',referenceFacts:facts,outputClaims:['unverified-compliance=true'],abstained:false}]});
 const report={kind:'aegis-public-model-reference-benchmark',method:'Fixed hash-group holdout; standardized logistic regression; training-majority baseline; deterministic +0.25 training-SD shift; simulated threshold change 0.90 to 0.99',dataset:{title:'Banknote Authentication',source,doi:'10.24432/C55P57',license:'CC BY 4.0',sourceDigest:'sha256:'+createHash('sha256').update(bytes).digest('hex'),rows:rows.length,training:train.length,holdout:test.length,exactDuplicatesExcluded:duplicates,contradictoryRowsExcluded:contradictory,splitHash:contentHash({train:train.map(x=>x.id),test:test.map(x=>x.id)})},modelWeights:w.map(rounded),model:model.metrics,majorityRuleBaseline:manualRule.metrics,shiftedModel:stress.metrics,calibration:calibration.metrics,baselineCalibration:baselineCalibration.metrics,dataQuality:data.metrics,historicalReplay:historical,revokedEvidenceResult:negative.findingsTrace[0].recomputedCurrent,outputQualityProbe:output.metrics,independentLabelsVerified:false,governmentEnvironmentRepresentative:false,competitorCompared:false,manualHumanBaselineMeasured:false,iscEvidenceCredited:false,limitations:['Public classification dataset; not a government AI decision environment or evidence of federal applicability.','Dataset labels from publisher, not independently audited.','Simulated policy thresholds; no authoritative DADM clause interpretation.','Baseline is a deterministic training-majority rule, not a timed human or commercial governance workflow.','Shift is an artificial perturbation, not empirical deployment drift.','Deterministic output probe tests exact facts, not general semantic or generative quality.']};
 return {...report,receiptHash:contentHash(report)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Usage: node scripts/public-model-benchmark.mjs DATASET OUTPUT');
 const x=evaluatePublicClassifier(await readFile(input));await writeFile(output,JSON.stringify(x,null,2)+'\n');
 console.log(JSON.stringify({dataset:x.dataset,model:x.model,majorityRuleBaseline:x.majorityRuleBaseline,shiftedModel:x.shiftedModel,brier:x.calibration.brierScore,baselineBrier:x.baselineCalibration.brierScore,replay:x.historicalReplay.findingsTrace,revokedEvidenceResult:x.revokedEvidenceResult,receiptHash:x.receiptHash}));
}
