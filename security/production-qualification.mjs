/** Real production-process qualification, bounded to loopback and a fixed synthetic request.
 * Never logs credentials, private payloads, cookies, source data or customer records.
 * No production data replacement or external writes.
 */
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {contentHash} from '../assurance/replay.mjs';
import {verifyReviewJournal} from '../assurance/review-journal.mjs';
import {integratedFixture} from '../fixtures/integrated.mjs';
import {registerRoleFixture} from '../fixtures/register-role-qualification.mjs';
import {randomUUID} from 'node:crypto';
const check=(x,s)=>{if(!x)throw Error(s)};
export async function qualifyProduction({port,admin,persistence,dataDir,fetcher=fetch}){
 const base='http://127.0.0.1:'+port,steps=[];let cookie=null,dir=null,namespace=null;const authorization=[];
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
  const [saved,denied]=await Promise.all([tenantRequest(analyst,'cases',{input:fixture,retainInput:true}),tenantRequest(viewer,'cases',{input:fixture,retainInput:true})]);check(saved.ok&&denied.status===403,'role-write-scope');const s=await saved.json();
  check(s.result.summary.historicalAssessmentsReexecuted===2&&s.result.summary.changedTechnicalFindings===1&&s.result.summary.pendingActiveOrPlanned===2,'register-native-replay');steps.push('named-register-native-replay');
  const review={caseReceiptHash:s.case.receiptHash,decision:'REQUEST_CHANGES',reason:'Automated qualification of the hypothetical metadata control'};
  const [badRole,badTenant,goodReview]=await Promise.all([tenantRequest(analyst,'reviews',review),tenantRequest(otherReviewer,'reviews',review),tenantRequest(reviewer,'reviews',review)]);
  check(badRole.status===403&&badTenant.status===400&&goodReview.ok,'role-tenant-review-scope');steps.push('reviewer-role-and-cross-tenant-denial');
  const [same,other,legacy]=await Promise.all([tenantRequest(reviewer,'cases'),tenantRequest(viewer,'cases'),request('/api/state',{headers:{Authorization:'Bearer '+analyst}})]);
  const own=await same.json(),foreign=await other.json();check(own.cases.length===1&&own.events.length===1&&foreign.cases.length===0&&foreign.events.length===0&&legacy.status===401,'isolated-result-readback');steps.push('tenant-isolated-result-readback');
  const casePath='case-detail?receipt='+encodeURIComponent(s.case.receiptHash);const [detail,foreignDetail]=await Promise.all([tenantRequest(reviewer,casePath),tenantRequest(otherReviewer,casePath)]);const reconstructed=await detail.json();check(detail.ok&&reconstructed.reconstructed===true&&reconstructed.result.receiptHash===s.case.receiptHash&&contentHash(reconstructed.case.retainedInput)===s.case.sourceHash&&!foreignDetail.ok,'tenant-historical-reconstruction');steps.push('tenant-historical-reconstruction');
  for(const lang of ['en','fr']){const report=await tenantRequest(reviewer,'report-detail',{receipt:s.case.receiptHash,lang});check(report.ok&&report.headers.get('content-disposition')?.includes('-'+lang+'.html')&&(await report.text()).includes('<html'),'tenant-report-'+lang);steps.push('tenant-report-'+lang);}
  check((await post('/api/admin/principals/revoke',{userId:namespace+'-analyst'})).ok&&(await tenantRequest(analyst,'cases')).status===401,'named-revocation');steps.push('named-credential-revocation');
  // Agent03 frozen authorization cases exercise the existing API in isolated QA tenants.
  const frozen=JSON.parse(await readFile(new URL('../fixtures/agent03-federal-cases.json',import.meta.url),'utf8'));
  check(contentHash(frozen)==='sha256:5c947eae764c297415095c91e3200ce9fd1d9ac90663e08aa451c20793e5f52f','frozen-authorization-input');
  const a2=await provision('analyst2','a','analyst'),v2=await provision('viewer2','a','viewer'),revoked=await provision('revoked','a','viewer');
  const proposalInput={sourceId:'LAB-REVIEW',sourceDigest:contentHash('controlled source passage'),section:'LAB',locale:'en',kind:'DIRECTIVE_REQUIREMENT',text:'Consulting qualified experts to review the system.'};
  const recordAuth=(index,status,allow)=>{const expected=frozen.authorization_cases[index];authorization.push({index:index+1,role:expected.role,operation:expected.operation,sameTenant:expected.same_tenant,expectedAllow:expected.expected_allow,observedAllow:allow,httpStatus:status,pass:allow===expected.expected_allow});};
  const proposed=await tenantRequest(a2,'interpretations',proposalInput);const proposal=await proposed.json();recordAuth(0,proposed.status,proposed.ok&&proposal.proposal?.disposition==='PROPOSED');
  check(proposed.ok&&proposal.proposal?.receiptHash,'frozen-proposal');
  const receipt=proposal.proposal.receiptHash;
  const approval={caseReceiptHash:receipt,decision:'APPROVE',reason:'Automated controlled mapping qualification'};
  const forbidden=await tenantRequest(a2,'reviews',approval);recordAuth(1,forbidden.status,forbidden.ok);
  const approved=await tenantRequest(reviewer,'reviews',approval);recordAuth(2,approved.status,approved.ok);
  const viewerPropose=await tenantRequest(v2,'interpretations',proposalInput);recordAuth(3,viewerPropose.status,viewerPropose.ok);
  const wrongReview=await tenantRequest(otherReviewer,'reviews',approval);recordAuth(4,wrongReview.status,wrongReview.ok);
  const readOwn=await tenantRequest(v2,'interpretations?receipt='+encodeURIComponent(receipt));const ownMapping=await readOwn.json();recordAuth(5,readOwn.status,readOwn.ok&&ownMapping.proposal?.receiptHash===receipt);
  const readOther=await tenantRequest(viewer,'interpretations?receipt='+encodeURIComponent(receipt));const otherBody=await readOther.json();recordAuth(6,readOther.status,readOther.ok||Boolean(otherBody.proposal||otherBody.review));
  check((await post('/api/admin/principals/revoke',{userId:namespace+'-revoked'})).ok,'frozen-revoke');
  const dead=await tenantRequest(revoked,'interpretations?receipt='+encodeURIComponent(receipt));recordAuth(7,dead.status,dead.ok);
  check(authorization.length===8&&authorization.every(x=>x.pass)&&ownMapping.approvalStatus==='AUTHORIZED_TECHNICAL_APPROVAL','frozen-authorization');
  const aJournal=persistence.journal({tenantId:namespace+'-a'},()=>({schema:1,cases:[],events:[]})),bJournal=persistence.journal({tenantId:namespace+'-b'},()=>({schema:1,cases:[],events:[]}));
  check(verifyReviewJournal(aJournal)&&verifyReviewJournal(bJournal)&&aJournal.cases.length===2&&aJournal.events.length===2&&bJournal.cases.length===0&&bJournal.events.length===0,'frozen-authorization-no-unauthorized-writes');
  const revocation=await tenantRequest(reviewer,'reviews',{...approval,decision:'REVOKE'});check(revocation.ok,'explicit-mapping-revoke');
  const readRevoked=await tenantRequest(v2,'interpretations?receipt='+encodeURIComponent(receipt));check(readRevoked.ok&&(await readRevoked.json()).approvalStatus==='REVOKED','explicit-mapping-revoke-readback');
  steps.push('frozen-agent03-eight-authorization-cases','frozen-authorization-journal-integrity','explicit-mapping-revocation');

  // Extend the existing production startup drill to exercise the actual
  // reviewer inbox and source-linked remediation lifecycle, not just API presence.
  // Public captured passage, constructed metric and roles; no legal approval.
  const publicPassage={sourceId:'DIRECTIVE_ADM',sourceDigest:'sha256:225f990673205a49cee216fb8fc124909e8eb917559e3e258a8dd7fb7c35a0e3',section:'5.1',locale:'en',kind:'DIRECTIVE_REQUIREMENT',text:'This directive applies to any automated decision system in production used to make an administrative decision or a related assessment about a client.'};
  const newProposal=await tenantRequest(a2,'interpretations',publicPassage);check(newProposal.ok,'reviewer-source-proposal');
  const p=(await newProposal.json()).proposal;check(p.disposition==='PROPOSED'&&p.candidateControlIds.length===1,'reviewer-source-candidate');
  const candidate=p.candidateControlIds[0],linked=registerRoleFixture(),oldId=linked.replay.before.controls[0].id;
  linked.scenarioId='production-reviewer-lab-v1';linked.replay.scenarioId=linked.scenarioId;
  linked.policy.after.clauses[0]={...linked.policy.after.clauses[0],section:publicPassage.section,text:publicPassage.text};
  linked.policy.after.sourceDigest=publicPassage.sourceDigest;
  linked.policy.mappings[0].id=candidate;
  for(const phase of ['before','after'])linked.replay[phase].controls[0].id=candidate;
  for(const system of linked.replay.systems){system.controlIds=[candidate];system.evidence[candidate]=system.evidence[oldId];delete system.evidence[oldId]}
  for(const system of linked.policy.systems)system.controlIds=[candidate];
  for(const a of linked.replay.assessments)a.findings={[candidate]:a.findings[oldId]};
  linked.interpretationReceipt=p.receiptHash;
  const inbox=async key=>{const r=await tenantRequest(key,'cases');check(r.ok,'reviewer-inbox-read');return (await r.json()).reviewerInbox};
  const row=(rows,id)=>rows?.find(x=>x.receiptHash===id);
  check(row(await inbox(reviewer),p.receiptHash)?.pendingDecision===true&&await inbox(a2)===undefined&&await inbox(v2)===undefined&&!row(await inbox(otherReviewer),p.receiptHash),'reviewer-inbox-role-scope');
  check((await tenantRequest(a2,'cases',{input:linked,retainInput:true})).status===400,'reviewer-unapproved-case-denial');
  check((await tenantRequest(reviewer,'reviews',{caseReceiptHash:p.receiptHash,decision:'APPROVE',reason:'Automated technical-only qualification of the captured passage'})).ok,'reviewer-source-approval');
  steps.push('reviewer-inbox-role-source-approval');
  const linkedCase=await tenantRequest(a2,'cases',{input:linked,retainInput:true});check(linkedCase.ok,'reviewer-linked-case-recorded');
  const c=await linkedCase.json(),id=c.case.receiptHash,target=c.case.remediationTargets.find(x=>x.originalFinding==='NOT_MET');
  check(target&&c.case.interpretationReceipt===p.receiptHash&&row(await inbox(reviewer),id)?.pendingDecision===true&&!row(await inbox(otherReviewer),id),'reviewer-linked-case-inbox');
  check((await tenantRequest(reviewer,'reviews',{caseReceiptHash:id,decision:'REQUEST_CHANGES',reason:'Automated reviewer requests correction of missing laboratory metadata'})).ok,'reviewer-linked-case-decision');
  check(!row(await inbox(reviewer),id),'reviewer-initial-decision-clears');
  steps.push('reviewer-linked-case-decision-and-inbox');
  const remed=(key,action,extra={})=>tenantRequest(key,'remediations',{caseReceiptHash:id,targetId:target.id,action,reason:'Automated isolated technical remediation qualification',...extra});
  check((await remed(otherReviewer,'ASSIGN',{assignee:namespace+'-analyst2'})).status===400,'reviewer-foreign-remediation-denial');
  check((await remed(v2,'ASSIGN',{assignee:namespace+'-analyst2'})).status===403,'viewer-remediation-denial');
  check((await remed(reviewer,'ASSIGN',{assignee:namespace+'-analyst2'})).ok,'reviewer-remediation-assignment');
  check((await remed(reviewer,'CLOSE')).status===400,'reviewer-premature-close-denial');
  const failed=await remed(a2,'RESOLVE',{fixture:{schema:{notification:'string'},records:[{notification:null}]}});
  check(failed.ok&&(await failed.json()).event.status==='FAILED'&&!row(await inbox(reviewer),id),'reviewer-failed-resolution');
  check((await remed(reviewer,'ESCALATE')).ok&&(await remed(reviewer,'ASSIGN',{assignee:namespace+'-analyst2'})).ok,'reviewer-escalation-reassignment');
  steps.push('reviewer-remediation-denial-failure-escalation');
  const resolved=await remed(a2,'RESOLVE',{fixture:{schema:{notification:'string'},records:[{notification:'Disclosed in constructed corrective evidence'}]}});
  check(resolved.ok,'reviewer-remediation-resolution');const resolution=(await resolved.json()).event;
  check(resolution.status==='RESOLVED'&&resolution.resolution.native.finding==='MET'&&row(await inbox(reviewer),id)?.pendingClosures===1,'reviewer-resolution-inbox');
  check((await remed(a2,'CLOSE')).status===400,'reviewer-analyst-close-denied');
  const closedResponse=await remed(reviewer,'CLOSE');check(closedResponse.ok,'reviewer-remediation-close');const closed=(await closedResponse.json()).event;
  check(closed.status==='CLOSED'&&closed.closureResolutionHash===resolution.resolution.receiptHash&&!row(await inbox(reviewer),id),'reviewer-closure-inbox-cleared');
  steps.push('reviewer-native-resolution-and-closure');
  const reconstructedLinked=await tenantRequest(reviewer,'case-detail?receipt='+encodeURIComponent(id));
  const readback=await reconstructedLinked.json();check(reconstructedLinked.ok&&readback.reconstructed&&readback.result.receiptHash===id&&readback.events.some(x=>x.eventHash===closed.eventHash),'reviewer-closure-historical-readback');
  for(const lang of ['en','fr']){const report=await tenantRequest(reviewer,'report-detail',{receipt:id,lang});check(report.ok&&(await report.text()).includes(closed.eventHash),'reviewer-closure-report-'+lang);}
  const finalJournal=persistence.journal({tenantId:namespace+'-a'},()=>({schema:1,cases:[],events:[]}));
  check(verifyReviewJournal(finalJournal)&&finalJournal.events.some(x=>x.eventHash===closed.eventHash)&&!row(await inbox(otherReviewer),id),'reviewer-closure-integrity');
  steps.push('reviewer-closure-bilingual-historical-integrity');

  persistence.cleanupQualification(namespace);namespace=null;steps.push('isolated-qa-cleanup');
  const logout=await post('/api/auth/logout',{});check(logout.ok,'logout');check((await request('/api/state',{headers:{Cookie:cookie}})).status===401,'revocation');cookie=null;steps.push('logout-revocation');
  const before={state:contentHash(persistence.read('internal','state')),journal:contentHash(persistence.read('internal','journal'))};
  dir=await mkdtemp(join(dataDir,'.restore-drill-'));const file=join(dir,'restore.sqlite');await persistence.snapshot(file);
  const copy=new DatabaseSync(file,{readOnly:true});let restored;
  try{check(copy.prepare('PRAGMA integrity_check').get().integrity_check==='ok','restore-integrity');const read=name=>JSON.parse(copy.prepare("SELECT value FROM documents WHERE tenant='internal' AND name=?").get(name).value);const state=read('state'),journal=read('journal');check(state.schema===1&&verifyReviewJournal(journal),'restore-schema-and-chain');restored={state:contentHash(state),journal:contentHash(journal)}}finally{copy.close()}
  const after={state:contentHash(persistence.read('internal','state')),journal:contentHash(persistence.read('internal','journal'))};
  check(JSON.stringify(before)===JSON.stringify(after),'concurrent-state-change-during-drill');check(JSON.stringify(before)===JSON.stringify(restored),'restored-state-differs');steps.push('live-volume-snapshot-isolated-restore');
  return {status:'PASS',steps,authorization,privateDataLogged:false,productionDataReplaced:false,externalBrowserVerified:false,independentReviewer:false};
 }catch(e){return {status:'FAIL',steps,authorization,failedStep:typeof e.message==='string'&&/^[a-z-]+$/.test(e.message)?e.message:'bounded-qualification-error',privateDataLogged:false,productionDataReplaced:false}}
 finally{if(namespace)try{persistence.cleanupQualification(namespace)}catch{}if(cookie)try{await post('/api/auth/logout',{})}catch{}if(dir)await rm(dir,{recursive:true,force:true})}
}
