/** Real production-process qualification, bounded to loopback and a fixed synthetic request.
 * Never logs credentials, private payloads, cookies, source data or customer records.
 * No production data replacement or external writes.
 */
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {contentHash} from '../assurance/replay.mjs';
import {verifyReviewJournal} from '../assurance/review-journal.mjs';
import {integratedFixture} from '../fixtures/integrated.mjs';
import {registerRoleFixture} from '../fixtures/register-role-qualification.mjs';
import {randomUUID} from 'node:crypto';
const check=(x,s)=>{if(!x)throw Error(s)};
export async function qualifyProduction({port,admin,persistence,dataDir,fetcher=fetch}){
 const base='http://127.0.0.1:'+port,steps=[];let cookie=null,dir=null,namespace=null;
 const headers={'Content-Type':'application/json','User-Agent':'AEGIS-production-qualification-v1'};
 const request=(route,options={})=>fetcher(base+route,{signal:AbortSignal.timeout(10000),redirect:'error',...options});
 const post=(route,body)=>request(route,{method:'POST',headers:{...headers,...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
 try{
  check((await request('/api/state')).status===401,'anonymous-private-denial');steps.push('anonymous-private-denial');
  const login=await post('/api/auth/login',{password:admin});check(login.status===200,'admin-login');cookie=login.headers.get('set-cookie')?.split(';')[0];check(cookie,'session-cookie');steps.push('admin-login');
  const auth=await (await request('/api/auth/status',{headers:{Cookie:cookie}})).json();check(auth.authenticated===true,'session-readback');steps.push('session-readback');
  const privateState=await request('/api/state',{headers:{Cookie:cookie}});check(privateState.ok&&(await privateState.json()).state?.schema===1,'private-read');steps.push('private-read');
  const evaluation=await post('/api/assurance/run',{mode:'integrated',input:integratedFixture()});const result=await evaluation.json();check(evaluation.ok&&result.result?.summary?.changedTechnicalFindings===2&&result.evidenceCredited===false,'native-evaluation');steps.push('native-evaluation');
  for(const lang of ['en','fr']){const report=await post('/api/assurance/report-detail',{input:integratedFixture(),lang});check(report.ok&&report.headers.get('content-disposition')?.includes('-'+lang+'.html')&&(await report.text()).includes('<html'),'report-'+lang);steps.push('report-'+lang);}
  // Real role handoffs through named credentials against a separate QA namespace.
  namespace='qa-'+randomUUID();
  const provision=async(suffix,tenant,role)=>{const res=await post('/api/admin/principals',{userId:namespace+'-'+suffix,tenantId:namespace+'-'+tenant,role});check(res.status===201,'named-provision');const value=await res.json();check(value.role===role&&value.tenantId===namespace+'-'+tenant&&value.token,'named-provision-readback');return value.token};
  const [analyst,reviewer,otherReviewer,viewer]=await Promise.all([provision('analyst','a','analyst'),provision('reviewer','a','reviewer'),provision('other','b','reviewer'),provision('viewer','b','viewer')]);steps.push('named-role-provision');
  const tenantRequest=(token,route,body)=>request('/api/tenant/'+route,{method:body===undefined?'GET':'POST',headers:{...headers,Authorization:'Bearer '+token},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const fixture=registerRoleFixture();
  const [saved,denied]=await Promise.all([tenantRequest(analyst,'cases',{input:fixture}),tenantRequest(viewer,'cases',{input:fixture})]);check(saved.ok&&denied.status===403,'role-write-scope');const s=await saved.json();
  check(s.result.summary.historicalAssessmentsReexecuted===2&&s.result.summary.changedTechnicalFindings===1&&s.result.summary.pendingActiveOrPlanned===2,'register-native-replay');steps.push('named-register-native-replay');
  const review={caseReceiptHash:s.case.receiptHash,decision:'REQUEST_CHANGES',reason:'Automated qualification of the hypothetical metadata control'};
  const [badRole,badTenant,goodReview]=await Promise.all([tenantRequest(analyst,'reviews',review),tenantRequest(otherReviewer,'reviews',review),tenantRequest(reviewer,'reviews',review)]);
  check(badRole.status===403&&badTenant.status===400&&goodReview.ok,'role-tenant-review-scope');steps.push('reviewer-role-and-cross-tenant-denial');
  const [same,other,legacy]=await Promise.all([tenantRequest(reviewer,'cases'),tenantRequest(viewer,'cases'),request('/api/state',{headers:{Authorization:'Bearer '+analyst}})]);
  const own=await same.json(),foreign=await other.json();check(own.cases.length===1&&own.events.length===1&&foreign.cases.length===0&&foreign.events.length===0&&legacy.status===401,'isolated-result-readback');steps.push('tenant-isolated-result-readback');
  check((await post('/api/admin/principals/revoke',{userId:namespace+'-analyst'})).ok&&(await tenantRequest(analyst,'cases')).status===401,'named-revocation');steps.push('named-credential-revocation');
  persistence.cleanupQualification(namespace);namespace=null;steps.push('isolated-qa-cleanup');
  const logout=await post('/api/auth/logout',{});check(logout.ok,'logout');check((await request('/api/state',{headers:{Cookie:cookie}})).status===401,'revocation');cookie=null;steps.push('logout-revocation');
  const before={state:contentHash(persistence.read('internal','state')),journal:contentHash(persistence.read('internal','journal'))};
  dir=await mkdtemp(join(dataDir,'.restore-drill-'));const file=join(dir,'restore.sqlite');await persistence.snapshot(file);
  const copy=new DatabaseSync(file,{readOnly:true});let restored;
  try{check(copy.prepare('PRAGMA integrity_check').get().integrity_check==='ok','restore-integrity');const read=name=>JSON.parse(copy.prepare("SELECT value FROM documents WHERE tenant='internal' AND name=?").get(name).value);const state=read('state'),journal=read('journal');check(state.schema===1&&verifyReviewJournal(journal),'restore-schema-and-chain');restored={state:contentHash(state),journal:contentHash(journal)}}finally{copy.close()}
  const after={state:contentHash(persistence.read('internal','state')),journal:contentHash(persistence.read('internal','journal'))};
  check(JSON.stringify(before)===JSON.stringify(after),'concurrent-state-change-during-drill');check(JSON.stringify(before)===JSON.stringify(restored),'restored-state-differs');steps.push('live-volume-snapshot-isolated-restore');
  return {status:'PASS',steps,privateDataLogged:false,productionDataReplaced:false,externalBrowserVerified:false,independentReviewer:false};
 }catch(e){return {status:'FAIL',steps,failedStep:typeof e.message==='string'&&/^[a-z-]+$/.test(e.message)?e.message:'bounded-qualification-error',privateDataLogged:false,productionDataReplaced:false}}
 finally{if(namespace)try{persistence.cleanupQualification(namespace)}catch{}if(cookie)try{await post('/api/auth/logout',{})}catch{}if(dir)await rm(dir,{recursive:true,force:true})}
}
