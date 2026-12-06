/** Representative simulated institutional journey against existing HTTP interfaces and SQLite restart.
 * Official captured bytes and public inventory context; hypothetical thresholds and reviewer roles.
 */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,createHash} from 'node:crypto';
import net from 'node:net';
import {digest} from './capture-federal-sources.mjs';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous} from '../assurance/continuous-replay.mjs';
import {proposeObligation} from '../assurance/obligations.mjs';
import {registerRoleFixture,registerDigest} from '../fixtures/register-role-qualification.mjs';
import {captureGitHubEvidence,assessOperationalChange,exportOperationalProv} from '../assurance/github-operational-evidence.mjs';
import {verifyReviewJournal} from '../assurance/review-journal.mjs';
import {rowsFrom,prepare} from './qualify-federal-register.mjs';
const [original,versions,out,priorModelDir,modelRefreshDir]=process.argv.slice(2);
assert.equal(Boolean(priorModelDir),Boolean(modelRefreshDir),'Both frozen model artifact paths are required together');
await mkdir(out,{recursive:true});
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const captured=await json(join(original,'manifest.json'));
const pinned=await json('ops/policy-snapshots/FEDERAL_REFERENCE_2026-12-04.manifest.json');
async function capturedBytes(id){const r=captured.records.find(x=>x.id===id),p=pinned.records.find(x=>x.id===id);assert.equal(r.sourceDigest,p.sourceDigest);const b=await readFile(join(original,r.filename));assert.equal(digest(b),p.sourceDigest);return b}
const bytes=await capturedBytes('DIRECTIVE_ADM'),register=await capturedBytes('GC_AI_REGISTER_MVP');assert.equal(digest(register),registerDigest);
const pair=(await json(join(versions,'policy-version-pairs.json'))).pairs.find(p=>p.locale==='en');
assert.equal(pair.after.sourceDigest,digest(bytes));assert.equal(pair.before.sourceDigest,'sha256:b7ffc2e90a0d46323a47bdc18d36596d759a88fc6a019e01f1bc1efffaa24e4e');
const archived=await json(join(versions,'archive','manifest.json')),old=archived.records.find(x=>x.locale==='en'&&x.status==='CAPTURED_ARCHIVED_PUBLICATION');assert.equal(digest(await readFile(join(versions,'archive',old.filename))),pair.before.sourceDigest);
const candidates=pair.after.clauses.filter(c=>pair.before.clauses.some(o=>o.id===c.id&&o.text!==c.text)).map(c=>({c,input:{sourceId:'DIRECTIVE_ADM',sourceDigest:pair.after.sourceDigest,section:c.section,locale:'en',kind:'DIRECTIVE_REQUIREMENT',text:c.text}})).filter(x=>proposeObligation(x.input).disposition==='PROPOSED');
assert(candidates.length,'No changed clause with single candidate');
const selected=candidates[0],candidate=proposeObligation(selected.input).candidateControlIds[0];
const fixture=registerRoleFixture(),oldControl=fixture.replay.before.controls[0].id;
const observed=prepare(rowsFrom(register));
for(let i=0;i<fixture.replay.systems.length;i++){const system=fixture.replay.systems[i];const id=['2526-ATSSC-SCDATA-002','2526-AAFC-AAC-002','2526-CBSA-ASFC-004','2526-CBSA-ASFC-005'][i];assert.equal(system.inputs.data.records[0].notification,observed.find(x=>x.id===id).notification)}
fixture.policy.before=pair.before;fixture.policy.after=pair.after;
fixture.policy.mappings[0]={...fixture.policy.mappings[0],id:candidate,clauseId:selected.c.id};
for(const phase of ['before','after']){fixture.replay[phase].version=pair[phase].version;fixture.replay[phase].controls[0].id=candidate}
for(const system of fixture.replay.systems){system.controlIds=[candidate];system.evidence[candidate]=system.evidence[oldControl];delete system.evidence[oldControl]}
for(const system of fixture.policy.systems)system.controlIds=[candidate];
for(const a of fixture.replay.assessments){a.policyVersion=pair.before.version;a.findings={[candidate]:a.findings[oldControl]}}
const dir=await mkdtemp(join(tmpdir(),'aegis-institutional-')),password=randomBytes(24).toString('hex'),secret=randomBytes(32).toString('hex');
const port=await new Promise(resolve=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})});
const base='http://127.0.0.1:'+port;let child,admin;
const steps=[];
async function start(){child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,ADMIN_PASSWORD:password,SESSION_SECRET:secret,AEGIS_QUALIFY_ON_START:'0'},stdio:['ignore','ignore','inherit']});for(let i=0;i<100;i++){try{const r=await fetch(base+'/api/auth/status');if(r.ok)return}catch{}await new Promise(r=>setTimeout(r,50))}throw Error('Server not ready')}
async function stop(signal='SIGTERM'){if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill(signal);await exited}child=null}
async function request(path,token,body){const headers={'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(path.startsWith('/api/admin/')?{Cookie:admin}:{})};return fetch(base+path,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)})})}
async function expect(path,token,body,status=200){const r=await request(path,token,body);assert.equal(r.status,status,path+' '+await r.clone().text());return r}
const tenant=(route,token,body,status)=>expect('/api/tenant/'+route,token,body,status);
const verifyResult=result=>{const {receiptHash,...body}=result;assert.equal(contentHash(body),receiptHash);return receiptHash};
try{
 await start();
 const login=await expect('/api/auth/login',null,{password});admin=login.headers.get('set-cookie').split(';')[0];
 async function provision(userId,role,tenantId='lab-department'){return (await (await expect('/api/admin/principals',null,{userId,role,tenantId},201)).json()).token}
 const analyst=await provision('lab-analyst','analyst'),replacement=await provision('lab-replacement','analyst'),reviewer=await provision('lab-reviewer','reviewer'),viewer=await provision('lab-viewer','viewer'),other=await provision('lab-other','viewer','lab-other-department');
 const proposal=(await (await tenant('interpretations',analyst,selected.input)).json()).proposal;const proposalHash=verifyResult(proposal);fixture.interpretationReceipt=proposalHash;
 await tenant('cases',analyst,{input:fixture},400);steps.push('unapproved-interpretation-denied');
 const approval={caseReceiptHash:proposalHash,decision:'APPROVE',reason:'Simulated reviewer authorizes technical candidate review only'};
 await tenant('reviews',analyst,approval,403);await tenant('reviews',reviewer,approval);
 const status=await (await tenant('interpretations?receipt='+encodeURIComponent(proposalHash),viewer)).json();assert.equal(status.approvalStatus,'AUTHORIZED_TECHNICAL_APPROVAL');assert.equal(status.legalApplicability,'UNDETERMINED');steps.push('source-linked-named-review');
 const tampered=structuredClone(fixture);tampered.policy.after.sourceDigest=contentHash('unrelated source');await tenant('cases',analyst,{input:tampered},400);steps.push('unrelated-source-denied');
 const saved=await (await tenant('cases',analyst,{input:fixture})).json();const resultHash=verifyResult(saved.result);assert.equal(saved.case.interpretationReceipt,proposalHash);assert.equal(saved.result.summary.historicalAssessmentsReexecuted,2);assert.equal(saved.result.summary.changedTechnicalFindings,1);assert.equal(saved.result.summary.pendingActiveOrPlanned,2);steps.push('integrated-native-replay');
 const repeat=await (await tenant('run',analyst,{mode:'integrated',input:fixture})).json();assert.equal(verifyResult(repeat.result),resultHash);steps.push('deterministic-reconstruction');
 const review={caseReceiptHash:resultHash,decision:'REQUEST_CHANGES',reason:'Simulated technical reviewer requests correction of missing notification metadata'};
 await tenant('reviews',reviewer,review);
 await tenant('report-detail',other,{input:fixture,lang:'en'},400);steps.push('cross-tenant-report-denied');
 const before=await (await tenant('cases',viewer)).json();assert(verifyReviewJournal({schema:1,...before}));
 const reportHashes={};for(const lang of ['en','fr']){const r=await tenant('report-detail',viewer,{input:fixture,lang});const html=await r.text();assert(html.includes(resultHash)&&html.includes(review.reason));assert(html.includes('lang="'+lang+'-CA"'));reportHashes[lang]=contentHash(html);await writeFile(join(out,'tenant-report-'+lang+'.html'),html)}
 steps.push('bilingual-reviewed-reports');
 await stop('SIGKILL');await start();const after=await (await tenant('cases',viewer)).json();assert.deepEqual(after,before);assert(verifyReviewJournal({schema:1,...after}));
 for(const lang of ['en','fr'])assert.equal(contentHash(await (await tenant('report-detail',viewer,{input:fixture,lang})).text()),reportHashes[lang]);steps.push('abrupt-process-restart-and-report-readback');
 const remed=(token,action,extra={},status=200)=>tenant('remediations',token,{caseReceiptHash:resultHash,targetId:saved.case.remediationTargets[0].id,action,reason:'Representative technical remediation workflow',...extra},status);
 const target=saved.case.remediationTargets[0];assert.equal(target.originalFinding,'NOT_MET');
 await remed(viewer,'ASSIGN',{assignee:'lab-analyst'},403);
 await remed(reviewer,'ASSIGN',{assignee:'lab-other'},400);
 await remed(reviewer,'ASSIGN',{assignee:'lab-analyst'});
 await remed(reviewer,'CLOSE',{},400);
 await remed(replacement,'RESOLVE',{fixture:{schema:{notification:'string'},records:[{notification:'disclosed'}]}},400);
 const failed=(await (await remed(analyst,'RESOLVE',{fixture:{schema:{notification:'string'},records:[{notification:null}]}})).json()).event;
 assert.equal(failed.status,'FAILED');await remed(reviewer,'CLOSE',{},400);
 await remed(reviewer,'ESCALATE');await remed(reviewer,'ASSIGN',{assignee:'lab-replacement'});
 const refreshed={schema:{notification:'string'},records:[{notification:'disclosed in simulated corrective record'}]};
 const resolved=(await (await remed(replacement,'RESOLVE',{fixture:refreshed})).json()).event;
 assert.equal(resolved.status,'RESOLVED');assert.equal(resolved.resolution.native.finding,'MET');assert.equal(resolved.resolution.refresh.inputHash,contentHash(refreshed));
 const native=(await (await tenant('run',replacement,{mode:'data',input:refreshed})).json()).result;assert.equal(native.metrics.fields.notification.missingRate,0);
 const closed=(await (await remed(reviewer,'CLOSE')).json()).event;assert.equal(closed.status,'CLOSED');assert.equal(closed.closureResolutionHash,resolved.resolution.receiptHash);
 await remed(reviewer,'CLOSE',{},400);steps.push('accountable-remediation-failure-escalation-refresh-native-reassessment-and-closure');
 const remediationBefore=await (await tenant('remediations',viewer)).json();assert.equal(remediationBefore.events.length,6);assert.equal((await (await tenant('remediations',other)).json()).events.length,0);
 const closureReports={};for(const lang of ['en','fr']){const html=await (await tenant('report-detail',viewer,{input:fixture,lang})).text();assert(html.includes(closed.eventHash));closureReports[lang]=contentHash(html);await writeFile(join(out,'closed-report-'+lang+'.html'),html)}
 // Methodological integration: reuse actual PR73/78 inference bytes without retraining.
 // Exercise them under the SAME tenant and process as the source-linked remediation,
 // rather than inferring institutional integration from separate successful experiments.
 let modelIntegration=null,modelQueries=[],modelReference;
 if(modelRefreshDir){
  modelReference=await json(join(modelRefreshDir,'identity-refresh.json'));
  const modelReceiptHash=verifyResult(modelReference);
  assert.equal(modelReceiptHash,'sha256:3b5948a6a047e81bee4ca670daffc150cc1ff714748ac64fbacacef728e891e7');
  assert.equal(modelReference.externalSourceAttested,false);assert.equal(modelReference.sovereignHostingVerified,false);
  const snapshots=modelReference.snapshots;
  assert.deepEqual(snapshots.map(s=>s.id),['original','model-replaced-stale','model-refresh','cohort-changed-stale','cohort-refresh','revoked','restored']);
  const oldIdentity=snapshots[0].systems[0].inputs.classifier.externalIdentity;
  const changedIdentity=snapshots[2].systems[0].inputs.classifier.externalIdentity;
  const cohortIdentity=snapshots[4].systems[0].inputs.classifier.externalIdentity;
  for(const [identity,dir,files] of [
   [oldIdentity,priorModelDir,['model.onnx','dataset.json','heldout-input.json','runtime-output.json']],
   [changedIdentity,modelRefreshDir,['replacement.onnx',null,null,'replacement-output.json']],
   [cohortIdentity,modelRefreshDir,['replacement.onnx','cohort.json','cohort-input.json','cohort-output.json']]
  ]){
   for(const [i,key] of ['modelHash','datasetHash','evaluationInputHash','actualOutputHash'].entries())
    if(files[i])assert.equal(digest(await readFile(join(dir,files[i]))),identity[key]);
  }
  assert.equal(changedIdentity.datasetHash,oldIdentity.datasetHash);assert.equal(changedIdentity.evaluationInputHash,oldIdentity.evaluationInputHash);
  const control=snapshots[0].controls[0];
  const continuous=replayContinuous(snapshots,{sourceDigest:contentHash({scope:'simulated technical control only',control}),policyNoticeDigest:contentHash({scope:'simulated qualification event sequence',version:'simulated-v1'})});
  // PR90 added event-level receipts to the current engine. The immutable prior
  // artifact predates them: preserve exact comparison of every original field,
  // and verify the added chain against the original rows and snapshot metadata.
  const {history,...totals}=continuous;
  assert.deepEqual(JSON.parse(JSON.stringify({...totals,history:history.map(({eventReceipt,...entry})=>entry)})),modelReference.result);
  let priorEventHash=null;
  for(const [i,{eventReceipt,rows}] of history.entries()){
   assert.equal(verifyResult(eventReceipt),eventReceipt.receiptHash);
   assert.equal(eventReceipt.schema,'aegis.continuous-event.v1');
   assert.equal(eventReceipt.sequence,i);
   assert.equal(eventReceipt.event,snapshots[i].id);
   assert.equal(eventReceipt.asOf,snapshots[i].asOf);
   assert.equal(eventReceipt.policyVersion,snapshots[i].policyVersion);
   assert.equal(eventReceipt.rowsHash,contentHash(rows));
   assert.equal(eventReceipt.previousEventHash,priorEventHash);
   assert.equal(eventReceipt.sourceDigest,rows[0].sourceDigest);
   assert.equal(eventReceipt.policyNoticeDigest,rows[0].policyNoticeDigest);
   priorEventHash=eventReceipt.receiptHash;
  }
  const rows=continuous.history.map(h=>h.rows[0]);
  assert.deepEqual(rows.map(r=>r.finding),['NOT_MET','UNABLE_TO_DETERMINE','NOT_MET','UNABLE_TO_DETERMINE','NOT_MET','UNABLE_TO_DETERMINE','NOT_MET']);
  for(const i of [1,3,5])assert.equal(continuous.history[i].evaluationCalls,0);
  modelQueries=snapshots.map(s=>{
   const f=s.systems[0].inputs.classifier,e=s.systems[0].evidence[control.id],id=s.id;
   return {mode:'golden-replay',input:{scenarioId:id,before:{version:'lab-v1',controls:[{...control,threshold:.8}]},after:{version:'lab-v2',controls:[control]},systems:[{id:'external-model',controlIds:[control.id],inputs:{classifier:f},evidence:{[control.id]:e}}],assessments:[{id:'record-'+id,systemId:'external-model',status:'completed',policyVersion:'lab-v1',inputHashes:{classifier:contentHash(f)},findings:{[control.id]:'UNABLE_TO_DETERMINE'}}]}};
  });
  await tenant('run',null,modelQueries[0],401);
  for(const [i,q] of modelQueries.entries()){
   const observed=(await (await tenant('run',analyst,q)).json()).result;
   assert.deepEqual(observed,modelReference.tenantReplayResults[i]);
  }
  modelIntegration={modelReceiptHash,sourceLinkedCaseReceipt:resultHash,closureEventHash:closed.eventHash,events:rows.map((r,i)=>({id:snapshots[i].id,finding:r.finding,evidenceState:r.evidenceState,evaluationCalls:continuous.history[i].evaluationCalls})),externalSourceAttested:false,sovereignHostingVerified:false,scope:'Frozen actual non-federal inference bytes, same simulated institutional tenant; no new model execution or independent organizational attestation'};
  steps.push('same-tenant-frozen-external-model-identity-native-reassessment');
 }
 await stop('SIGKILL');await start();assert.deepEqual(await (await tenant('remediations',viewer)).json(),remediationBefore);
 for(const lang of ['en','fr'])assert.equal(contentHash(await (await tenant('report-detail',viewer,{input:fixture,lang})).text()),closureReports[lang]);
 steps.push('remediation-closure-journal-and-bilingual-restart-readback');
 if(modelIntegration){
  for(const i of [1,6])assert.deepEqual((await (await tenant('run',analyst,modelQueries[i])).json()).result,modelReference.tenantReplayResults[i]);
  modelIntegration.restartReassessmentReadback=true;
  const integrated={...modelIntegration,receiptHash:contentHash(modelIntegration)};
  await writeFile(join(out,'institutional-model-integration.json'),JSON.stringify(integrated,null,2)+'\n');
  assert.equal(verifyResult(await json(join(out,'institutional-model-integration.json'))),integrated.receiptHash);
  steps.push('same-tenant-external-model-reassessment-after-restart');

  // Bind the newly implemented temporal query and open exchange to the SAME
  // authenticated institutional journey and immutable actual-model inputs.
  // Effective/knowledge dates and role actions are constructed lab conditions.
  const frozen=modelReference.snapshots;
  const initial={...structuredClone(frozen[0]),id:'initial-model',asOf:'2026-12-04'};
  const replacement={...structuredClone(frozen[2]),id:'replacement-model',asOf:'2026-12-05'};
  const revoked=structuredClone(replacement);
  revoked.systems[0].evidence[replacement.controls[0].id].status='REVOKED';
  const at=d=>'2026-12-'+d+'T12:00:00.000Z';
  const journal=[{recordedAt:at('04'),revision:1,snapshot:initial},{recordedAt:at('05'),revision:1,snapshot:replacement},{recordedAt:at('06'),revision:2,snapshot:revoked}];
  const context={sourceDigest:pair.after.sourceDigest,policyNoticeDigest:contentHash({scope:'simulated technical model threshold',control:replacement.controls[0]})};
  const q={observations:journal,validOn:'2026-12-05',knownAt:at('05'),context};
  const corrected={...q,knownAt:at('06')};
  const native=async(mode,input)=>(await (await tenant('run',analyst,{mode,input})).json()).result;
  await tenant('run',null,{mode:'bitemporal-query',input:q},401);
  const prior=await native('bitemporal-query',q),current=await native('bitemporal-query',corrected);
  assert.equal(verifyResult(prior),prior.receiptHash);assert.equal(verifyResult(current),current.receiptHash);
  assert.deepEqual(prior,await native('bitemporal-query',{...q,observations:journal.slice(0,2)}));
  assert.equal(prior.history.at(-1).rows[0].finding,'NOT_MET');
  assert.equal(current.history.at(-1).rows[0].finding,'UNABLE_TO_DETERMINE');
  assert.equal(current.history.at(-1).rows[0].evidenceState,'REVOKED');
  assert.equal(current.selectedEvent.revision,2);
  const impactInput={observations:journal,validOn:q.validOn,previousKnownAt:q.knownAt,knownAt:corrected.knownAt,context};
  const impact=await native('technical-impact-export',impactInput);
  assert.equal(impact.statement.predicate.priorReceipt,prior.receiptHash);assert.equal(impact.statement.predicate.currentReceipt,current.receiptHash);
  assert.equal(impact.statement.predicate.changes.length,1);
  assert.equal(impact.statement.predicate.changes[0].disposition,'REASSESSMENT_REQUIRED');
  for(const subject of impact.statement.subject)assert.equal(subject.digest.sha256,createHash('sha256').update(impact.artifacts[subject.name]).digest('hex'));
  const oscalInput={query:corrected,assessmentPlanHref:'simulated-assessment-plan.json',controlMapping:[{aegisControlId:replacement.controls[0].id,oscalControlId:'simulated-model-accuracy'}],collectedAt:at('06')};
  const oscal=await native('oscal-observation-export',oscalInput);
  assert.equal(oscal.queryReceipt,current.receiptHash);assert.equal(oscal.externalPlanVerified,false);
  assert.equal(oscal.document['assessment-results'].results[0].observations.length,1);
  assert.equal(oscal.documentSha256,createHash('sha256').update(JSON.stringify(oscal.document)+'\n').digest('hex'));
  await stop('SIGKILL');await start();
  assert.deepEqual(await native('bitemporal-query',q),prior);
  assert.deepEqual(await native('technical-impact-export',impactInput),impact);
  assert.deepEqual(await native('oscal-observation-export',oscalInput),oscal);
  const temporal={schema:'aegis.institutional-temporal-exchange.v1',sourceLinkedCaseReceipt:resultHash,originalModelReceipt:modelIntegration.modelReceiptHash,closureEventHash:closed.eventHash,priorReceipt:prior.receiptHash,currentReceipt:current.receiptHash,priorFinding:prior.history.at(-1).rows[0].finding,currentFinding:current.history.at(-1).rows[0].finding,impactStatementHash:impact.statementHash,oscalDocumentSha256:oscal.documentSha256,checks:['authenticated native query','anonymous denial','no future knowledge leakage','late revocation','exact in-toto subjects','mapped OSCAL observation','abrupt restart deterministic readback'],observationsPersisted:false,independentReviewer:false,sovereignHostingVerified:false,scope:'Original model inference bytes; simulated effective and knowledge dates; caller-supplied observation journal; no formal OSCAL assessment or external acceptance'};
  await writeFile(join(out,'institutional-temporal-exchange.json'),JSON.stringify({...temporal,receiptHash:contentHash(temporal)},null,2)+'\n');
  await writeFile(join(out,'institutional-oscal-observations.json'),JSON.stringify(oscal.document)+'\n');
  await writeFile(join(out,'institutional-technical-impact.json'),JSON.stringify(impact,null,2)+'\n');
  console.log('AEGIS_INSTITUTIONAL_TEMPORAL_EXCHANGE_PASS '+JSON.stringify({...temporal,receiptHash:contentHash(temporal)}));
  steps.push('same-tenant-temporal-actual-model-revocation-and-open-exchange-restart');

 }

 await writeFile(join(out,'remediation-receipt.json'),JSON.stringify({target,events:remediationBefore.events,closureReports,fixture:refreshed,legalApplicability:'UNDETERMINED',simulated:true},null,2)+'\n');
 await tenant('reviews',reviewer,{...approval,decision:'REVOKE'});await tenant('cases',analyst,{input:fixture},400);steps.push('revoked-interpretation-denies-reassessment');
 // Real external operational evidence: existing GitHub API adapter, read-only current-repository scope.
 const repository='Noetfield-Systems/AEGIS';
 const observations=await captureGitHubEvidence([{system:'AEGIS-public-delivery',repository,runId:47433791467},{system:'AEGIS-institutional-journey',repository,runId:47435399275}],{token:process.env.GITHUB_TOKEN,allowRepositories:[repository]});
 assert.equal(observations[0].sourceSha,'5f45a5b8bf5e4bc8908c2e9ebe85fc1ad737096d');assert.equal(observations[0].conclusion,'failure');
 assert.equal(observations[1].sourceSha,'2bbbb8bf0ec92ea07b2f2f7cc3a58fa5aa53faf4');assert.equal(observations[1].conclusion,'success');
 const opBefore={version:'lab-ci-v1',authorityDigest:contentHash('Constructed workflow-success rule'),requiredJobs:[],rule:'WORKFLOW_SUCCESS'};
 const opAfter={version:'lab-ci-v2',authorityDigest:contentHash('Constructed required-journey rule'),requiredJobs:['journey'],rule:'REQUIRED_JOB_EXECUTION'};
 const operational=assessOperationalChange({before:opBefore,after:opAfter,observations,asOf:'2026-12-04'});
 assert.deepEqual(operational.results.map(x=>x.after.finding),['UNABLE_TO_DETERMINE','PARTIALLY_MET']);
 const prov=exportOperationalProv(operational);
 const interop={classification:'PRIVATE_INTERNAL',scope:'Actual GitHub workflow REST metadata; constructed internal policy, no governmental or external model evaluation',institutionalResultHash:resultHash,closureEventHash:closed.eventHash,observations,operational,prov};
 await writeFile(join(out,'external-operational-evidence.json'),JSON.stringify(interop,null,2)+'\n');
 const restored=await json(join(out,'external-operational-evidence.json'));for(const row of restored.observations){const {receiptHash,...body}=row;assert.equal(contentHash(body),receiptHash)}
 const {receiptHash:opHash,...opBody}=restored.operational;assert.equal(contentHash(opBody),opHash);assert.deepEqual(restored.prov,exportOperationalProv(restored.operational));assert.equal(restored.closureEventHash,closed.eventHash);
 steps.push('authorized-live-github-operational-import-reassessment-prov-export-readback');
 // Five existing source instruments: exact preserved source text; no claim of
 // complete executable coverage or independently adjudicated applicability.
 const instruments=[
  {sourceId:'POLICY_SERVICE_DIGITAL',section:'4.1.28.1',kind:'POLICY_REQUIREMENT',text:'Ensuring that decisions produced using these systems are efficient, accountable, and unbiased; and',expected:'PROPOSED'},
  {sourceId:'DIRECTIVE_ADM',section:'5.1',kind:'DIRECTIVE_REQUIREMENT',text:'This directive applies to any automated decision system in production used to make an administrative decision or a related assessment about a client.',expected:'PROPOSED'},
  {sourceId:'AIA',section:'3.1',kind:'GUIDANCE',text:'The AIA should be  completed at the beginning of the design phase of a project.',expected:'ABSTAIN'},
  {sourceId:'AI_STRATEGY',section:'Overview navigation',kind:'REFERENCE_LINK_ONLY',text:'Expectations for federal organizations',expected:'ABSTAIN'},
  {sourceId:'AI_ETHICS',section:'Departmental responsibilities index',kind:'REFERENCE_LINK_ONLY',text:'Guide on Departmental AI Responsibilities',expected:'ABSTAIN'}
 ];
 const instrumentResults=[];
 for(const {expected,...c} of instruments){
  const sourceBytes=await capturedBytes(c.sourceId);assert(sourceBytes.includes(Buffer.from(c.text)));const input={...c,sourceDigest:digest(sourceBytes),locale:'en'};
  const proposal=(await (await tenant('interpretations',analyst,input)).json()).proposal;assert.equal(proposal.disposition,expected);verifyResult(proposal);
  const review={caseReceiptHash:proposal.receiptHash,decision:'APPROVE',reason:'Simulated named reviewer technical candidate qualification'};
  await tenant('reviews',analyst,review,403);
  await tenant('reviews',reviewer,review,expected==='PROPOSED'?200:400);
  if(expected==='ABSTAIN'){
   const forged=(await (await tenant('interpretations',analyst,{...input,kind:'DIRECTIVE_REQUIREMENT',text:input.text})).json()).proposal;
   assert.equal(forged.disposition,'ABSTAIN');await tenant('reviews',reviewer,{...review,caseReceiptHash:forged.receiptHash},400);
  }
  const state=await (await tenant('interpretations?receipt='+encodeURIComponent(proposal.receiptHash),viewer)).json();
  assert.equal(state.approvalStatus,expected==='PROPOSED'?'AUTHORIZED_TECHNICAL_APPROVAL':'PENDING');assert.equal(state.legalApplicability,'UNDETERMINED');
  instrumentResults.push({sourceId:c.sourceId,sourceDigest:input.sourceDigest,proposalReceipt:proposal.receiptHash,disposition:proposal.disposition,approvalStatus:state.approvalStatus,legalApplicability:state.legalApplicability});
 }
 steps.push('five-instrument-source-kind-and-authorized-context-abstention');
 const retention=await (await expect('/api/admin/retention',null,{tenantId:'lab-department',reviewerId:'lab-reviewer',retentionDays:30,legalHold:true})).json();
 const exportResult=await (await tenant('retention/export',reviewer)).json();
 assert.equal(exportResult.policy.revision,retention.revision);assert(verifyReviewJournal(exportResult.journal));assert.equal(exportResult.journalHash,contentHash(exportResult.journal));
 await tenant('retention/export',viewer,undefined,403);await tenant('retention/export',other,undefined,403);
 await tenant('retention/purge-expired',reviewer,{expectedJournalHash:exportResult.journalHash,expectedPolicyRevision:retention.revision},400);
 const updatedRetention=await (await expect('/api/admin/retention',null,{tenantId:'lab-department',reviewerId:'lab-reviewer',retentionDays:30,legalHold:false})).json();
 await tenant('retention/purge-expired',reviewer,{expectedJournalHash:exportResult.journalHash,expectedPolicyRevision:updatedRetention.revision},400);
 assert.equal((await (await tenant('retention/export',reviewer)).json()).journalHash,exportResult.journalHash);
 steps.push('organization-delegated-export-legal-hold-and-unexpired-deletion-denial');
 const coverage={schema:'aegis.five-instrument-retention-qualification.v1',instrumentResults,retention:{policyRevision:updatedRetention.revision,exportHash:exportResult.journalHash,legalHoldDenied:true,unexpiredDeletionDenied:true,unauthorizedExportDenied:true,actualExpiredDeletion:'separate-isolated-SQLite-unit-test',backupErasureVerified:false,residencyVerified:false},limitations:['Two normative candidate approvals; AIA guidance and strategy/ethics navigation references abstain. No complete operative text or independent expert labels for all five instruments.','Retention is delegated whole-journal expiry, explicit execution only; no backup/log erasure or Canadian residency claim.']};
 await writeFile(join(out,'five-instrument-retention.json'),JSON.stringify({...coverage,receiptHash:contentHash(coverage)},null,2)+'\n');
 console.log('AEGIS_INSTRUMENT_RETENTION '+JSON.stringify({...coverage,receiptHash:contentHash(coverage)}));
 const result={schema:'aegis.institutional-source-replay.v1',externalOperationalReceipt:opHash,externalModelIntegrationReceipt:modelIntegration?contentHash(modelIntegration):null,sourceDigests:[pair.before.sourceDigest,pair.after.sourceDigest,registerDigest],section:selected.c.section,candidate,proposalHash,resultHash,reportHashes,steps,technicalSummary:saved.result.summary,limitations:['Simulated departmental roles and hypothetical metadata threshold; not legally approved or actual departmental model evaluation.','Accountable simulated remediation assignment, failed resolution, escalation, evidence refresh and closure exercised; actual GitHub operational metadata read via existing adapter, but no external sovereign AI model integration or refreshed source attestation.','Captured current/archive comparison is not complete semantic or effective-date adjudication.'],trl6Established:false};
 await writeFile(join(out,'institutional-receipt.json'),JSON.stringify({...result,receiptHash:contentHash(result)},null,2)+'\n');console.log('AEGIS_INSTITUTIONAL_RECEIPT '+JSON.stringify(result));
}finally{await stop();await rm(dir,{recursive:true,force:true})}
