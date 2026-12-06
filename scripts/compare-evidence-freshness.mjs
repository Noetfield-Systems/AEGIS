/** Q3b evidence-freshness comparison. Reuse frozen actual-model artifact, no retraining.
 * Internally specified controls, not independent reviewer labels or competitor measurements.
 */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous} from '../assurance/continuous-replay.mjs';

const [input,output]=process.argv.slice(2);
const frozen=JSON.parse(await readFile(input,'utf8'));
const {receiptHash,...body}=frozen;
assert.equal(receiptHash,'sha256:3b5948a6a047e81bee4ca670daffc150cc1ff714748ac64fbacacef728e891e7');
assert.equal(contentHash(body),receiptHash);
const keys=['modelHash','datasetHash','evaluationInputHash','actualOutputHash'];
const labels=[['original',true],['model-replaced-stale',false],['model-refresh',true],['cohort-changed-stale',false],['cohort-refresh',true],['revoked',false],['restored',true]];
assert.deepEqual(frozen.snapshots.map(s=>s.id),labels.map(([id])=>id));
const cases=frozen.snapshots.map((snapshot,i)=>({snapshot,expected:labels[i][1],origin:'FROZEN_ACTUAL_MODEL_EVENT'}));
const original=frozen.snapshots[0];
function add(id,expected,mutate){
 const snapshot=structuredClone(original);snapshot.id=id;
 const system=snapshot.systems[0],control=snapshot.controls[0],fixture=system.inputs.classifier;
 mutate(snapshot,system,control,fixture,system.evidence[control.id]);
 cases.push({snapshot,expected,origin:'CONTROLLED_SYNTHETIC_PERTURBATION'});
}
for(const key of keys){
 add('stale-'+key,false,(s,system,c,f,e)=>{
  f.externalIdentity[key]=contentHash('perturbed-'+key);e.fixtureHash=contentHash(f);
 });
 add('refreshed-'+key,true,(s,system,c,f,e)=>{
  f.externalIdentity[key]=contentHash('perturbed-'+key);e.fixtureHash=contentHash(f);e.externalIdentity={...f.externalIdentity};
 });
}
add('missing-evidence',false,(s,system,c)=>delete system.evidence[c.id]);
add('missing-identity',false,(s,system,c,f,e)=>delete e.externalIdentity);
add('extra-identity-field',false,(s,system,c,f,e)=>{e.externalIdentity.extra=contentHash('extra')});
add('bad-identity-format',false,(s,system,c,f,e)=>{e.externalIdentity.modelHash='invalid'});
add('expired',false,(s,system,c,f,e)=>{e.validUntil='2026-12-03'});
add('expires-today',true,(s,system,c,f,e)=>{e.validUntil=s.asOf});
add('malformed-expiry',false,(s,system,c,f,e)=>{e.validUntil='2026-02-31'});
add('input-hash-mismatch',false,(s,system,c,f,e)=>{e.fixtureHash=contentHash('wrong-input')});
add('reviewer-revoked',false,(s,system)=>{system.reviewerAuthorized=false});
add('evidence-revoked',false,(s,system,c,f,e)=>{e.status='REVOKED'});
add('duplicate-valid',true,()=>{});

const snapshots=cases.map(c=>c.snapshot);
// Optional interchange for named third-party tracking comparison; same frozen cases, no changed labels.
if(process.argv[4])await writeFile(process.argv[4],JSON.stringify({schema:'aegis.freshness-case-exchange.v1',sourceReceiptHash:receiptHash,cases:cases.map(({snapshot:s,expected,origin})=>{const sys=s.systems[0],control=s.controls[0],f=sys.inputs.classifier,e=sys.evidence[control.id];return {event:s.id,origin,expectedFresh:expected,asOf:s.asOf,reviewerAuthorized:sys.reviewerAuthorized,expectedFixtureHash:contentHash(f),currentIdentity:f.externalIdentity,evidence:e??null}})},null,2)+'\n');

const context={sourceDigest:contentHash({scope:'identity freshness comparative experiment',source:receiptHash}),policyNoticeDigest:contentHash({scope:'controlled technical eligibility only'})};
const timed=fn=>{const start=performance.now(),value=fn();return {value,elapsedMs:performance.now()-start}};
const runAegis=()=>replayContinuous(snapshots,context);
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
// Conventional reference validates input checksum, status, expiry and authorization;
// it does not bind a separately declared external identity to that checksum.
function conventional(s){
 const sys=s.systems[0],c=s.controls[0],f=sys.inputs.classifier,e=sys.evidence[c.id];
 return Boolean(e&&f&&sys.reviewerAuthorized===true&&e.status==='VALID'&&
 e.fixtureHash===contentHash(f)&&date(e.validUntil)&&e.validUntil>=s.asOf);
}
// Matched reference independently evaluates the four digest fields and shape.
// It does not call AEGIS cellState, externalIdentityMatches or the evaluator.
function dependencyAware(s){
 if(!conventional(s))return false;
 const sys=s.systems[0],c=s.controls[0],f=sys.inputs.classifier,e=sys.evidence[c.id];
 const a=f.externalIdentity,b=e.externalIdentity;
 const valid=x=>Boolean(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===4&&keys.every(k=>Object.hasOwn(x,k)&&typeof x[k]==='string'&&/^sha256:[a-f0-9]{64}$/.test(x[k])));
 return valid(a)&&valid(b)&&keys.every(k=>a[k]===b[k]);
}
const actual=timed(runAegis),basic=timed(()=>snapshots.map(conventional)),matched=timed(()=>snapshots.map(dependencyAware));
const repeated=runAegis();assert.deepEqual(repeated,actual.value);
const rows=cases.map((c,i)=>{
 const row=actual.value.history[i].rows[0],{receiptHash:rowHash,...rowBody}=row;
 assert.equal(contentHash(rowBody),rowHash);
 assert.equal(row.priorSnapshotHash,contentHash(actual.value.history[i-1]?.rows??[]));
 const accepted=row.evidenceState==='VALID'&&row.review!=='REVIEWER_REVOKED';
 if(!accepted)assert.equal(row.finding,'UNABLE_TO_DETERMINE');
 return {event:c.snapshot.id,origin:c.origin,expectedFresh:c.expected,aegis:accepted,conventional:basic.value[i],dependencyAware:matched.value[i],evidenceState:row.evidenceState,finding:row.finding,receiptHash:rowHash};
});
const metrics=method=>({cases:rows.length,falseAccept:rows.filter(r=>!r.expectedFresh&&r[method]).length,falseReject:rows.filter(r=>r.expectedFresh&&!r[method]).length,correct:rows.filter(r=>r.expectedFresh===r[method]).length});
const scores=Object.fromEntries(['aegis','conventional','dependencyAware'].map(m=>[m,metrics(m)]));
const evidence={schema:'aegis.evidence-freshness-comparison.v1',sourceReceiptHash:receiptHash,referenceLabelsIndependentlyVerified:false,scope:'Evidence eligibility, not model accuracy, compliance certification or vendor comparison',scores,rows,aegisHistoricalReceiptChainVerified:true,aegisDeterministicReconstructionVerified:true,elapsedMs:{aegisFullReplay:actual.elapsedMs,conventionalEligibilityOnly:basic.elapsedMs,dependencyAwareEligibilityOnly:matched.elapsedMs},limitations:['Seven frozen actual-model events; additional perturbations are constructed, not actual new inference.','Labels internally specified before execution; independent adjudication absent.','Matched reference performs only eligibility checks, so timing is descriptive and not a speed comparison with full AEGIS replay.','No commercial product comparison or general superiority claim; dependency-aware reference may match AEGIS.']};
await writeFile(output,JSON.stringify(evidence,null,2)+'\n');
console.log('AEGIS_FRESHNESS_COMPARISON '+JSON.stringify({scores,historicalReceiptChainVerified:true,deterministicReconstructionVerified:true,actualModelEvents:7,constructedCases:rows.length-7}));
assert.equal(scores.aegis.falseAccept,0);assert.equal(scores.aegis.falseReject,0);
assert.equal(scores.dependencyAware.falseAccept,0);assert.equal(scores.dependencyAware.falseReject,0);
