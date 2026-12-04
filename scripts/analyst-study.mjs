/** Matched crossover practitioner protocol on frozen Agent03 controlled cases.
 * This records participants' actual timed sessions, not automated human-effort estimates.
 */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createInterface} from 'node:readline/promises';
import {contentHash,FINDING_STATES} from '../assurance/replay.mjs';
import {controlledReassessment} from '../assurance/controlled-reassessment.mjs';
const load=async p=>JSON.parse(await readFile(p,'utf8'));
const hash=b=>'sha256:'+createHash('sha256').update(b).digest('hex');
const frozen='sha256:5c947eae764c297415095c91e3200ce9fd1d9ac90663e08aa451c20793e5f52f';
const packetHashExpected='sha256:435a1027abd66ee50e7958ac823b0d925f8e912f4444e87fd645592ed2ea7802';
const referenceHashExpected='sha256:d650e0679b2ed94e29e2c432c11800547c1c195ca44ffdc1a51f9e339086045b';
const allocations={AB:[['A','manual'],['B','aegis']],BA:[['B','aegis'],['A','manual']],A2:[['A','aegis'],['B','manual']],B2:[['B','manual'],['A','aegis']]};
export function expectedSchedule(groups,allocation){if(!allocations[allocation])throw TypeError('Invalid allocation');return allocations[allocation].flatMap(([group,arm])=>groups[group].map(caseId=>({caseId,arm})))}
export function verifyMeasuredSchedule(groups,allocation,observations){assert.deepEqual(observations.map(({caseId,arm})=>({caseId,arm})),expectedSchedule(groups,allocation));return true}
const sourcesExpected={TFWP:'sha256:104e38c5ac8abe8142972f0d148797418c69f545ac42c45a70935ae6626ef1f6',EI:'sha256:adf59e80756ca05591b9e79df1a5e497158b7c2c1f5f702b3fc2a07dc4d28a9d',STAFF:'sha256:83c27f574c3275b670d6447a826e83509a6e3d699b0ee5de45f9dc6bdc98ee07'};
const write=async(path,obj)=>writeFile(path,JSON.stringify(obj,null,2)+'\n',{flag:'wx',mode:0o600});
const fail=s=>{throw TypeError(s)};
export function scoreStudyCase({caseInput,expected,answer,review,sourceText,activeMs}){
 if(!Number.isFinite(activeMs)||activeMs<=0||!FINDING_STATES.includes(answer.finding)||typeof answer.affected!=='boolean'||!Array.isArray(answer.citations)||!Array.isArray(answer.claims))fail('Invalid measured response');
 if(!review||!Array.isArray(review.supportedClaims)||review.supportedClaims.length!==answer.claims.length||review.supportedClaims.some(x=>typeof x!=='boolean')||!Array.isArray(review.relevantCitations)||review.relevantCitations.length!==answer.citations.length||review.relevantCitations.some(x=>typeof x!=='boolean')||!Number.isInteger(review.corrections)||review.corrections<0||!Array.isArray(review.completeFields)||review.completeFields.some(x=>!['affected','finding','source','rationale','nextAction'].includes(x))||new Set(review.completeFields).size!==review.completeFields.length)fail('Independent reviewer observations required');
 const citations=answer.citations.map((c,i)=>Boolean(c.sourceDigest===caseInput.sourceDigest&&typeof c.quote==='string'&&c.quote.trim().length>=8&&sourceText.includes(c.quote)&&review.relevantCitations[i]));
 return {caseId:caseInput.id,activeMs,affectedCorrect:answer.affected===expected.affected,findingCorrect:answer.finding===expected.finding,citationsTotal:citations.length,citationsValid:citations.filter(Boolean).length,unsupportedClaims:review.supportedClaims.filter(x=>!x).length,claimsTotal:answer.claims.length,reviewCorrections:review.corrections,evidenceFieldsComplete:review.completeFields.length,evidenceFieldsExpected:5};
}
export async function prepareStudy(dir,out){
 const pack=await load(new URL('../fixtures/agent03-federal-cases.json',import.meta.url));assert.equal(contentHash(pack),frozen);
 const manifest=await load(join(dir,'manifest.json'));await mkdir(out,{recursive:true});
 const sourceRecords={};
 for(const [id,expected] of Object.entries(sourcesExpected)){
  const r=manifest.records.find(x=>x.id===id&&x.locale==='en'&&x.status==='CAPTURED_PUBLIC_JSON');
  assert(r&&basename(r.filename)===r.filename);const bytes=await readFile(join(dir,r.filename));assert.equal(hash(bytes),expected);
  const filename=id+'.json';await writeFile(join(out,filename),bytes,{flag:'wx'});sourceRecords[id]={filename,digest:expected,title:pack.sources[id].title,url:pack.sources[id].catalogue};
 }
 const cases=pack.cases.map(({expected,rationale,...c})=>({...c,sourceDigest:sourceRecords[c.public_context].digest}));
 // Fixed balanced-by-context groups, arms counterbalanced across participants. No repeated case per analyst.
 const groups={A:['F01','F03','F06','F07','F09','F11'],B:['F02','F04','F05','F08','F10','F12']};
 const packet={schema:'aegis.analyst-study.packet.v1',frozenCaseHash:frozen,sourceRecords,cases,groups,classification:'PUBLIC_CONTEXT_CONSTRUCTED_CASES',referenceIndependence:'AGENT03_FROZEN_INTERNAL_NOT_EXPERT_ADJUDICATED',rules:'Treat all technical scenario checks as constructed inputs, not claims about the actual departments. Citations must be verbatim public document excerpts; any legal applicability remains UNDETERMINED.'};
 const reference={schema:'aegis.analyst-study.reference.v1',packetHash:contentHash(packet),labels:pack.cases.map(c=>({id:c.id,expected:c.expected,rationale:c.rationale})),independentExpertLabels:false};
 assert.equal(contentHash(packet),packetHashExpected);assert.equal(contentHash(reference),referenceHashExpected);
 await write(join(out,'packet.json'),packet);await write(join(out,'coordinator-reference.json'),reference);
 console.log('AEGIS_STUDY_READY '+JSON.stringify({packetHash:contentHash(packet),referenceHash:contentHash(reference),cases:cases.length,groups,participantObservations:0}));
}
async function session(dir,participant,assignment,output){
 if(!/^[A-Za-z0-9_-]{3,48}$/.test(participant)||!['AB','BA','A2','B2'].includes(assignment))fail('Pseudonym and coordinator allocation AB/BA/A2/B2 required');
 const packet=await load(join(dir,'packet.json'));assert.equal(packet.frozenCaseHash,frozen);assert.equal(contentHash(packet),packetHashExpected);
 const allocation=allocations[assignment];
 const rl=createInterface({input:process.stdin,output:process.stdout}),observations=[];
 try{
  console.log('Use only provided public source files and scenario inputs. No reference file or prior answers. Manual arm: no AEGIS/AI; assisted arm: use candidate result plus human review. Enter :pause / :resume at prompts; timing includes active reading and answer entry. Keep notes out of the packet.');
  for(const [group,arm] of allocation)for(const id of packet.groups[group]){
   const c=packet.cases.find(x=>x.id===id),source=packet.sourceRecords[c.public_context],bytes=await readFile(join(dir,source.filename));assert.equal(hash(bytes),c.sourceDigest);
   await rl.question('Press Enter to start '+id+' ('+arm+') > ');let start=performance.now(),activeMs=0,running=true;
   console.log(JSON.stringify({case:c,source,sourceFile:join(dir,source.filename)},null,2));
   if(arm==='aegis')console.log('Candidate technical result (not legal approval): '+JSON.stringify(controlledReassessment(c,c.sourceDigest)));
   for(;;){
    const raw=await rl.question('JSON answer {affected,finding,citations:[{sourceDigest,quote}],claims:[string],rationale,nextAction}; or :pause/:resume > ');
    if(raw===':pause'){if(running){activeMs+=performance.now()-start;running=false}continue}
    if(raw===':resume'){if(!running){start=performance.now();running=true}continue}
    if(!running){console.log('Resume before submitting.');continue}
    let answer;try{answer=JSON.parse(raw);if(typeof answer.affected!=='boolean'||!FINDING_STATES.includes(answer.finding)||!Array.isArray(answer.citations)||!Array.isArray(answer.claims)||typeof answer.rationale!=='string'||typeof answer.nextAction!=='string')throw Error('Invalid fields')}catch(e){console.log(e.message);continue}
    activeMs+=performance.now()-start;observations.push({caseId:id,arm,activeMs,answer});break;
   }
  }
 }finally{rl.close();const body={schema:'aegis.analyst-study.session.v1',packetHash:contentHash(packet),participant,assignment,completed:observations.length===12,observations,timingMethod:'monotonic observed intervals; participant pauses explicitly; no unattended interval inferred',participantControlled:true};await write(output,{...body,receiptHash:contentHash(body)})}
}
async function reviewPacket(dir,sessionPath,output){
 const p=await load(join(dir,'packet.json')),s=await load(sessionPath);
 assert.equal(contentHash(p),packetHashExpected);const {receiptHash,...body}=s;assert.equal(contentHash(body),receiptHash);assert.equal(s.packetHash,packetHashExpected);assert(s.completed);
 verifyMeasuredSchedule(p.groups,s.assignment,s.observations);
 const cases=s.observations.map(o=>({caseId:o.caseId,caseInput:p.cases.find(c=>c.id===o.caseId),answer:o.answer})).sort((a,b)=>contentHash({session:receiptHash,case:a.caseId}).localeCompare(contentHash({session:receiptHash,case:b.caseId})));
 await write(output,{schema:'aegis.analyst-study.reviewer-packet.v1',sessionHash:receiptHash,packetHash:packetHashExpected,cases,armAndTimingOmitted:true});
}
async function score(dir,sessionPath,reviewPath,output){
 const p=await load(join(dir,'packet.json')),ref=await load(join(dir,'coordinator-reference.json')),s=await load(sessionPath),r=await load(reviewPath);
 const {receiptHash,...body}=s;assert.equal(contentHash(body),receiptHash);assert.equal(contentHash(p),packetHashExpected);assert.equal(contentHash(ref),referenceHashExpected);assert.equal(ref.packetHash,contentHash(p));assert.equal(s.packetHash,ref.packetHash);assert.equal(s.completed,true);assert.equal(s.observations.length,12);assert.equal(new Set(s.observations.map(x=>x.caseId)).size,12);assert(r.reviewer&&r.reviewer!==s.participant&&r.sessionHash===receiptHash);verifyMeasuredSchedule(p.groups,s.assignment,s.observations);assert.equal(r.cases.length,12);assert.equal(new Set(r.cases.map(x=>x.caseId)).size,12);
 const scored=[];
 for(const o of s.observations){const c=p.cases.find(x=>x.id===o.caseId),expected=ref.labels.find(x=>x.id===o.caseId).expected,review=r.cases.find(x=>x.caseId===o.caseId),bytes=await readFile(join(dir,p.sourceRecords[c.public_context].filename));assert.equal(hash(bytes),c.sourceDigest);scored.push({arm:o.arm,...scoreStudyCase({caseInput:c,expected,answer:o.answer,review,sourceText:bytes.toString('utf8'),activeMs:o.activeMs})})}
 const summarize=arm=>{const a=scored.filter(x=>x.arm===arm);const sum=k=>a.reduce((n,x)=>n+Number(x[k]),0);const ids=new Set(a.map(x=>x.caseId));const labelled=s.observations.filter(x=>ids.has(x.caseId)).map(o=>({actual:ref.labels.find(x=>x.id===o.caseId).expected.affected,predicted:o.answer.affected}));const tp=labelled.filter(x=>x.actual&&x.predicted).length,tn=labelled.filter(x=>!x.actual&&!x.predicted).length,fp=labelled.filter(x=>!x.actual&&x.predicted).length,fn=labelled.filter(x=>x.actual&&!x.predicted).length;return {affectedConfusion:{tp,tn,fp,fn},affectedPrecision:tp+fp?tp/(tp+fp):null,affectedRecall:tp+fn?tp/(tp+fn):null,cases:a.length,activeMinutes:sum('activeMs')/60000,affectedAccuracy:sum('affectedCorrect')/a.length,findingAccuracy:sum('findingCorrect')/a.length,citationsValid:sum('citationsValid'),citationsTotal:sum('citationsTotal'),unsupportedClaims:sum('unsupportedClaims'),claimsTotal:sum('claimsTotal'),reviewCorrections:sum('reviewCorrections'),evidenceFieldsComplete:sum('evidenceFieldsComplete'),evidenceFieldsExpected:sum('evidenceFieldsExpected')}};
 const result={schema:'aegis.analyst-study.scored.v1',packetHash:ref.packetHash,sessionHash:receiptHash,reviewHash:contentHash(r),referenceIndependentlyExpertAdjudicated:false,reviewerIdentityExternallyVerified:false,manual:summarize('manual'),aegis:summarize('aegis'),scored,limitations:['One participant crossover observation; no population or causal claim; case sets differ within analyst and require counterbalance across analysts.','Timing depends on participant pause discipline. Reviewer records are separate but identity and expert qualification require coordinator verification.','Frozen controlled cases do not measure actual departmental legal applicability.']};await write(output,{...result,receiptHash:contentHash(result)});
}
if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='prepare')await prepareStudy(...args);
 else if(mode==='session')await session(...args);
 else if(mode==='review-packet')await reviewPacket(...args);
 else if(mode==='score')await score(...args);
 else throw Error('prepare SOURCES PACKET_DIR | session PACKET_DIR PSEUDONYM ALLOCATION OUTPUT | review-packet PACKET_DIR SESSION REVIEW_PACKET | score PACKET_DIR SESSION REVIEW OUTPUT');
}
