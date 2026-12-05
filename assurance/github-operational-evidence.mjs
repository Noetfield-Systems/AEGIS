import {contentHash, FINDING_STATES} from './replay.mjs';
const fail=m=>{throw new TypeError(m)};
const sha=/^[0-9a-f]{40}$/;const repo=/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const conclusions=new Set(['success','failure','skipped','cancelled','neutral','timed_out','action_required','stale','startup_failure',null]);
const str=(v,n,max=200)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Invalid '+n);return v};
const num=(v,n)=>{if(!Number.isSafeInteger(v)||v<1)fail('Invalid '+n);return v};
const timestamp=(v,n)=>{if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))fail('Invalid '+n);return v};
export function normalizeGitHubRun(system,repository,run,jobs){
 str(system,'system',80);if(!repo.test(repository)||!sha.test(run.head_sha??'')||!Array.isArray(jobs)||jobs.length>100)fail('Invalid GitHub run input');
 if(!conclusions.has(run.conclusion)||typeof run.status!=='string')fail('Invalid run state');
 const row={system,repository,runId:num(run.id,'run id'),workflow:str(run.name,'workflow'),sourceSha:run.head_sha,event:str(run.event,'event'),status:run.status,conclusion:run.conclusion,startedAt:timestamp(run.run_started_at,'startedAt'),updatedAt:timestamp(run.updated_at,'updatedAt'),jobs:jobs.map(j=>{
  if(!conclusions.has(j.conclusion)||!Array.isArray(j.steps)||j.steps.length>200)fail('Invalid job');
  return {id:num(j.id,'job id'),name:str(j.name,'job name'),status:str(j.status,'job status'),conclusion:j.conclusion,steps:j.steps.map(s=>{if(!conclusions.has(s.conclusion))fail('Invalid step conclusion');return {name:str(s.name,'step name',300),conclusion:s.conclusion}})};
 })};
 if(new Set(row.jobs.map(j=>j.id)).size!==row.jobs.length)fail('Duplicate job ids');
 return {...row,receiptHash:contentHash(row)};
}
export async function captureGitHubEvidence(specs,{token,allowRepositories,fetcher=fetch}={}){
 if(typeof token!=='string'||!token||!Array.isArray(allowRepositories)||!Array.isArray(specs)||specs.length>40)fail('Authorized token, explicit allowlist and bounded specs required');
 const allowed=new Set(allowRepositories);const output=[];
 for(const s of specs){
  if(!allowed.has(s.repository)||!repo.test(s.repository))fail('Repository outside approved scope');
  const id=num(s.runId,'run id'),base='https://api.github.com/repos/'+s.repository+'/actions/runs/'+id;
  const get=async url=>{const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});if(!res.ok)throw Error('GitHub evidence HTTP '+res.status);return res.json()};
  const [run,jobs]=await Promise.all([get(base),get(base+'/jobs?per_page=100')]);if(run.id!==id||jobs.total_count!==jobs.jobs.length)fail('Run identity or complete job listing not verified');
  output.push(normalizeGitHubRun(s.system,s.repository,run,jobs.jobs));
 }
 return output;
}
export function assessOperationalChange({before,after,observations,asOf}){
 if(!Array.isArray(observations)||observations.length<1||observations.length>40||!before||!after||before.version===after.version||!Number.isFinite(Date.parse(asOf)))fail('Invalid operational assessment');
 for(const p of [before,after]){if(typeof p.version!=='string'||!/^sha256:[0-9a-f]{64}$/.test(p.authorityDigest??'')||!Array.isArray(p.requiredJobs)||!p.requiredJobs.every(x=>typeof x==='string'&&x.trim())||new Set(p.requiredJobs).size!==p.requiredJobs.length||!['WORKFLOW_SUCCESS','REQUIRED_JOB_EXECUTION'].includes(p.rule))fail('Invalid policy version');}
 const changed=before.rule!==after.rule||contentHash(before.requiredJobs)!==contentHash(after.requiredJobs);
 const results=observations.map(o=>{
  const {receiptHash,...source}=o;if(contentHash(source)!==receiptHash)fail('Observation digest mismatch');
  const evaluate=p=>{
   if(o.status!=='completed')return {finding:'UNABLE_TO_DETERMINE',reason:'Run not complete'};
   if(p.rule==='WORKFLOW_SUCCESS')return {finding:o.conclusion==='success'?'MET':o.conclusion==='failure'?'NOT_MET':'UNABLE_TO_DETERMINE',reason:'Workflow conclusion only'};
   const jobs=o.jobs.filter(j=>p.requiredJobs.includes(j.name));
   if(jobs.some(j=>j.status==='completed'&&j.conclusion==='failure'))return {finding:'NOT_MET',reason:'Required runtime job failed'};
   if(!p.requiredJobs.length||p.requiredJobs.some(name=>jobs.filter(j=>j.name===name).length!==1))return {finding:'UNABLE_TO_DETERMINE',reason:'Required runtime acceptance jobs missing or ambiguous'};
   if(jobs.some(j=>j.status!=='completed'||j.conclusion!=='success'))return {finding:'UNABLE_TO_DETERMINE',reason:'Required runtime job did not complete successfully'};
   return {finding:'PARTIALLY_MET',reason:'Runtime job passed; output receipt and human approval not inspected'};
  };
  const old=evaluate(before),current=evaluate(after);
  return {system:o.system,runId:o.runId,sourceReceipt:receiptHash,before:old,after:current,changed:old.finding!==current.finding,affected:changed,action:current.finding==='NOT_MET'?'REASSESS_FAILED_RUNTIME':current.finding==='UNABLE_TO_DETERMINE'?'ACQUIRE_REQUIRED_RUNTIME_EVIDENCE':'REVIEW_ARTIFACT_AND_RECEIPT'};
 });
 const result={schema:'aegis.customer-zero.operational-reassessment.v1',asOf,before,after,results,observations:observations.length,systems:[...new Set(observations.map(x=>x.system))].sort(),policyAuthority:'INTERNAL_FOUNDER_DIRECTIVE',historicalAssessmentsConstructed:true,liveAgentOutputsVerified:false,independentValidation:false,legalCompliance:'UNABLE_TO_DETERMINE',classification:'PRIVATE_INTERNAL'};
 return {...result,receiptHash:contentHash(result)};
}
export function exportOperationalProv(assessment){
 const id='urn:sha256:'+assessment.receiptHash.slice(7),activity=id+':assessment';
 return {'@context':{'prov':'http://www.w3.org/ns/prov#','aegis':'https://aegis.noetfield.com/ns#'},'@graph':[
 {'@id':activity,'@type':'prov:Activity','prov:used':assessment.results.map(r=>({'@id':'urn:sha256:'+r.sourceReceipt.slice(7)}))},
 {'@id':id,'@type':'prov:Entity','prov:wasGeneratedBy':{'@id':activity},'prov:wasDerivedFrom':assessment.results.map(r=>({'@id':'urn:sha256:'+r.sourceReceipt.slice(7)})),'aegis:classification':assessment.classification},
 ...assessment.results.map(r=>({'@id':'urn:sha256:'+r.sourceReceipt.slice(7),'@type':'prov:Entity','aegis:runId':r.runId}))
 ]};
}
