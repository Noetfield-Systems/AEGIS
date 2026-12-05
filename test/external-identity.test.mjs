import test from 'node:test';import assert from 'node:assert/strict';
import {contentHash,assessReplayControl,prepareReplayInput} from '../assurance/replay.mjs';
import {runNative,evaluateClassifier} from '../assurance/native.mjs';
import {replayContinuous} from '../assurance/continuous-replay.mjs';
import {integratedFixture} from '../fixtures/integrated.mjs';
const digest=x=>contentHash(x);
const identity={modelHash:digest('model-a'),datasetHash:digest('data-a'),evaluationInputHash:digest('input-a'),actualOutputHash:digest('output-a')};
const fixture={labels:[1,0],predictions:[1,0],externalIdentity:identity};
const control={id:'C',kind:'classifier',metric:'accuracy',operator:'>=',threshold:.9,requireExternalIdentity:true};
const evidence={status:'VALID',fixtureHash:contentHash(fixture),externalIdentity:identity,validUntil:'2027-01-01'};
const evals={classifier:evaluateClassifier};
const assess=(c,f,e)=>assessReplayControl(c,{inputs:{classifier:f},evidence:{C:e}},evals,new Map());
test('strict external identity matches every digest and missing identity never yields MET',()=>{
 assert.equal(assess(control,fixture,evidence).finding,'MET');
 for(const k of Object.keys(identity)){
  const stale={...evidence,externalIdentity:{...identity,[k]:digest('different')}};
  assert.equal(assess(control,fixture,stale).finding,'UNABLE_TO_DETERMINE');
  assert.equal(prepareReplayInput(fixture).assess(control,stale,evals,new Map()).finding,'UNABLE_TO_DETERMINE');
 }
 const plain={labels:[1,0],predictions:[1,0]};
 assert.equal(assess(control,plain,{status:'VALID',fixtureHash:contentHash(plain)}).finding,'UNABLE_TO_DETERMINE');
 assert.equal(assess({...control,requireExternalIdentity:false},plain,{status:'VALID',fixtureHash:contentHash(plain)}).finding,'MET');
 assert.throws(()=>evaluateClassifier({...fixture,externalIdentity:{modelHash:'bad'}}));
});
test('identical predictions cannot mask model replacement; continuous replay invalidates and refreshes',()=>{
 const changed={...fixture,externalIdentity:{...identity,modelHash:digest('model-b')}};
 const stale={...evidence,fixtureHash:contentHash(changed)};
 const fresh={...stale,externalIdentity:changed.externalIdentity};
 const snap=(id,input,ev)=>({id,asOf:'2026-12-04',policyVersion:'lab',controls:[control],systems:[{id:'s',reviewerAuthorized:true,inputs:{classifier:input},evidence:{C:ev}}]});
 const x=replayContinuous([snap('a',fixture,evidence),snap('b',changed,stale),snap('c',changed,fresh),snap('d',changed,{...fresh,status:'REVOKED'})]);
 assert.deepEqual(x.history.map(h=>h.rows[0].finding),['MET','UNABLE_TO_DETERMINE','MET','UNABLE_TO_DETERMINE']);
 assert.equal(x.history[1].rows[0].evidenceState,'EXTERNAL_IDENTITY_MISMATCH');
 assert.equal(x.history[1].evaluationCalls,0);assert.equal(x.history[3].evaluationCalls,0);
 assert.equal(x.history[0].rows[0].inputHash,contentHash(fixture));
});
test('integrated policy mapping cannot silently drop external identity requirement',()=>{
 const f=integratedFixture();const m=f.policy.mappings.find(x=>x.kind==='classifier');if(m){
  m.requireExternalIdentity=true;
  assert.throws(()=>runNative({mode:'integrated',input:f}),/mismatches native evaluator contract/);
 }else{
  const control=f.policy.mappings[0];control.requireExternalIdentity=true;
  assert.throws(()=>runNative({mode:'integrated',input:f}),/opt-in classifier mapping/);
 }
});

import {appendRemediation} from '../assurance/remediation.mjs';
test('strict remediation requires explicit matching replacement identity, then independently authorized closure',()=>{
 const target={id:digest('target'),assessmentId:'prior',systemId:'s',control,originalInputHash:digest('original'),originalFinding:'NOT_MET',sourceDigest:digest('source')};
 const caseBody={receiptHash:digest('case'),sourceHash:digest('source'),interpretationReceipt:digest('interpretation'),remediationTargets:[target]};
 let j={schema:1,cases:[{...caseBody,entryHash:digest(caseBody)}],events:[]};
 const ctx={activeAnalyst:id=>id==='a',activeInterpretation:()=>true},reviewer={userId:'r',role:'reviewer'},analyst={userId:'a',role:'analyst'},at='2026-12-04T00:00:00Z',p={caseReceiptHash:caseBody.receiptHash,targetId:target.id,reason:'Controlled technical correction only'};
 const assign=appendRemediation(j,{...p,action:'ASSIGN',assignee:'a'},reviewer,at,ctx);j=assign.journal;
 assert.throws(()=>appendRemediation(j,{...p,action:'RESOLVE',fixture},analyst,at,ctx),/external identity missing/);
 assert.throws(()=>appendRemediation(j,{...p,action:'RESOLVE',fixture,externalIdentity:{...identity,modelHash:digest('stale')}},analyst,at,ctx),/external identity missing/);
 const resolution=appendRemediation(j,{...p,action:'RESOLVE',fixture,externalIdentity:identity},analyst,at,ctx);
 assert.equal(resolution.event.status,'RESOLVED');assert.equal(resolution.event.resolution.native.finding,'MET');assert.deepEqual(resolution.event.resolution.refresh.externalIdentity,identity);
 const closed=appendRemediation(resolution.journal,{...p,action:'CLOSE'},reviewer,at,ctx);assert.equal(closed.event.status,'CLOSED');
});


test('controlled evidence freshness comparison: hash-only versus independent identity-aware reference',()=>{
 // Authored, deterministic cases, not independent human ground truth or a market benchmark.
 // Same technical threshold, fixture hashes, date, reviewer and evidence status in all arms.
 // Explicit expected validity is assigned before any arm executes.
 const day='2026-12-05', good={...evidence,validUntil:day};
 const changed=(key)=>({...fixture,externalIdentity:{...identity,[key]:digest('replacement-'+key)}});
 const stale=(key)=>{const input=changed(key);return {input,record:{...good,fixtureHash:contentHash(input)}}};
 const freshModel=changed('modelHash');
 const cases=[
  {id:'valid-bound',input:fixture,record:good,expected:true},
  ...Object.keys(identity).map(key=>({id:'stale-'+key,...stale(key),expected:false})),
  {id:'fresh-replacement',input:freshModel,record:{...good,fixtureHash:contentHash(freshModel),externalIdentity:freshModel.externalIdentity},expected:true},
  {id:'expired',input:fixture,record:{...good,validUntil:'2026-12-04'},expected:false},
  {id:'revoked',input:fixture,record:{...good,status:'REVOKED'},expected:false},
  {id:'missing',input:fixture,record:null,expected:false},
  {id:'wrong-fixture',input:fixture,record:{...good,fixtureHash:digest('other-fixture')},expected:false},
  {id:'reviewer-revoked',input:fixture,record:good,reviewer:false,expected:false},
  {id:'missing-identity',input:fixture,record:{status:'VALID',fixtureHash:contentHash(fixture),validUntil:day},expected:false},
  {id:'restored',input:fixture,record:good,expected:true}
 ];
 const snapshots=cases.map(({id,input,record,reviewer})=>({id,asOf:day,policyVersion:'freshness-v1',controls:[control],systems:[{id:'s',reviewerAuthorized:reviewer!==false,inputs:{classifier:input},evidence:record?{C:record}:{}}]}));
 const actual=replayContinuous(snapshots);
 const validHash=(c)=>Boolean(c.record&&c.reviewer!==false&&c.record.status==='VALID'&&c.record.fixtureHash===contentHash(c.input)&&c.record.validUntil>=day);
 // Independently written reference predicate, without using AEGIS identity match helper.
 const identityAware=(c)=>validHash(c)&&['modelHash','datasetHash','evaluationInputHash','actualOutputHash'].every(k=>typeof c.record.externalIdentity?.[k]==='string'&&/^sha256:[a-f0-9]{64}$/.test(c.record.externalIdentity[k])&&c.record.externalIdentity[k]===c.input.externalIdentity?.[k]);
 const results=cases.map((c,i)=>({id:c.id,expected:c.expected,aegis:actual.history[i].rows[0].finding==='MET',hashOnly:validHash(c),identityAware:identityAware(c),receipt:actual.history[i].rows[0].receiptHash}));
 const metrics=arm=>({falseAccept:results.filter(r=>!r.expected&&r[arm]).length,falseReject:results.filter(r=>r.expected&&!r[arm]).length,correct:results.filter(r=>r.expected===r[arm]).length});
 assert.deepEqual(metrics('aegis'),{falseAccept:0,falseReject:0,correct:cases.length});
 assert.deepEqual(metrics('identityAware'),metrics('aegis'));
 assert.deepEqual(metrics('hashOnly'),{falseAccept:5,falseReject:0,correct:cases.length-5});
 assert.deepEqual(replayContinuous(snapshots),actual);
 console.log('AEGIS_FRESHNESS_COMPARISON '+JSON.stringify({cases:cases.length,valid:cases.filter(c=>c.expected).length,invalid:cases.filter(c=>!c.expected).length,aegis:metrics('aegis'),hashOnly:metrics('hashOnly'),identityAware:metrics('identityAware'),results,limitations:'Internally authored controlled cases; hash-only is an ablation, not state of the art. No superiority over identity-aware reference, independent evaluation, or second Q3b advancement claimed.'}));
});
