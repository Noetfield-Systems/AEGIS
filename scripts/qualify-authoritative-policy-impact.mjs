import {readFile,writeFile} from 'node:fs/promises';import {join} from 'node:path';import {contentHash} from '../assurance/replay.mjs';import {runNative} from '../assurance/native.mjs';import {digest} from './capture-federal-sources.mjs';
const [out,aia]=process.argv.slice(2);const data=JSON.parse(await readFile(join(out,'policy-version-pairs.json'),'utf8')),manifest=JSON.parse(await readFile(join(aia,'manifest.json'),'utf8'));
const observations=[];for(const rec of manifest.records.filter(x=>x.locale==='en'&&x.status==='CAPTURED_PUBLIC_JSON')){
 const raw=await readFile(join(aia,rec.filename));if(digest(raw)!==rec.sourceDigest)throw Error('AIA source digest mismatch');const d=JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,''));const fixture={schema:{version:'string',data:'boolean'},records:[{version:typeof d.version==='string'?d.version:null,data:Boolean(d.data)}]};
 observations.push({id:rec.id,sourceDigest:rec.sourceDigest,nativeData:runNative({mode:'data',input:fixture}),fixtureHash:contentHash(fixture)});
}
const results=[];
for(const pair of data.pairs){
 const baseline=runNative({mode:'policy-impact',input:{sourceId:'DIRECTIVE_ADM',before:pair.before,after:pair.after,mappings:[],systems:[],workItems:[]}});
 const changed=new Set(baseline.changedClauses.map(x=>x.clauseId));
 // These are candidate review dependencies, not obligations or actual department determinations.
 const candidateSections=['5.1','5.2','6.1.1','6.1.3','6.2.7','6.3.1','6.3.5','6.3.6','6.3.7','6.3.11','8.3.4','1.2.1','1.2.2'];
 const mappings=candidateSections.filter(s=>changed.has('CLA-'+s)).map(s=>({id:'C-CANDIDATE-'+s,clauseId:'CLA-'+s,kind:'data',metric:'missingRate',field:'version',operator:'<=',threshold:0,mappingStatus:'PROPOSED'}));
 const systems=observations.map(x=>({id:x.id,controlIds:mappings.map(m=>m.id)})),workItems=systems.flatMap(x=>['COMPLETED','IN_PROGRESS','PLANNED'].map(phase=>({id:x.id+'-'+phase,systemId:x.id,phase})));
 const input={sourceId:'DIRECTIVE_ADM',before:pair.before,after:pair.after,mappings,systems,workItems};
 const result=runNative({mode:'policy-impact',input}),again=runNative({mode:'policy-impact',input});
 if(result.receiptHash!==again.receiptHash||result.proposedControls.some(x=>x.isActive||x.complianceFinding!=='UNABLE_TO_DETERMINE'))throw Error('Invalid reproducibility or automatic approval');
 results.push({locale:pair.locale,changed:result.changedClauses,proposedControls:result.proposedControls,impactedSystems:result.impactedSystems,queue:result.reassessmentQueue,receiptHash:result.receiptHash,sourceDigests:[pair.before.sourceDigest,pair.after.sourceDigest]});
}
const report={schema:'aegis.authoritative-version-comparison.v1',acquisition:data.archiveAcquisition,results,observations,legalApplicabilityValidated:false,actualDepartmentReassessments:false,limitations:['Prior version selected from exact link in preserved current official publication.','Same-ID textual clause diff excludes tables/appendices and is not semantic renumbering analysis.','Public AIA documents are real; dependencies, work items and metadata check are constructed review scenarios, not actual departmental action or legal thresholds.','No candidate is activated. Human interpretation required.']};
await writeFile(join(out,'authoritative-policy-impact.json'),JSON.stringify({...report,receiptHash:contentHash(report)},null,2)+'\n');console.log(JSON.stringify({schema:report.schema,versionPairs:results.length,observations:observations.length,results:results.map(x=>({locale:x.locale,changed:x.changed.length,changeTypes:Object.fromEntries(['ADDED','MODIFIED','RETIRED'].map(k=>[k,x.changed.filter(c=>c.changeType===k).length])),proposed:x.proposedControls.length,impacted:x.impactedSystems.length,queue:x.queue.length,receiptHash:x.receiptHash,sourceDigests:x.sourceDigests})),receiptHash:contentHash(report)}));
