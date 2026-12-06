import test from 'node:test';
import assert from 'node:assert/strict';
import {queryBitemporal} from '../assurance/bitemporal.mjs';
import {contentHash} from '../assurance/replay.mjs';
const at=d=>'2026-12-'+d+'T12:00:00.000Z';
const mk=(id,asOf,status='VALID',expiry='2026-12-30')=>{
 const input={schema:{x:'string'},records:[{x:'ok'}]};
 return {id,asOf,policyVersion:'v1',controls:[{id:'C',kind:'data',field:'x',metric:'missingRate',operator:'<=',threshold:0}],systems:[{id:'S',inputs:{data:input},versions:{data:'v1'},reviewerAuthorized:true,evidence:{C:{status,fixtureHash:contentHash(input),validUntil:expiry}}}]};
};
const obs=(day,snapshot,revision=1)=>({recordedAt:at(day),snapshot,revision});
const timeline=()=>[obs('01',mk('a','2026-12-01')),obs('03',mk('b','2026-12-03')),obs('05',mk('b','2026-12-02','REVOKED'),2)];
const query=(observations,validOn,knownAt)=>queryBitemporal({observations,validOn,knownAt});
const finding=x=>x.history.at(-1)?.rows[0]?.finding;
test('late correction changes historical validity only when it became known',()=>{
 const xs=timeline(),before=query(xs,'2026-12-02',at('04')),after=query(xs,'2026-12-02',at('05'));
 assert.equal(finding(before),'MET');assert.equal(before.selectedEvent.id,'a');assert.equal(before.projected,true);
 assert.equal(finding(after),'UNABLE_TO_DETERMINE');assert.equal(after.selectedEvent.revision,2);assert.equal(after.projected,false);
 assert.deepEqual(before,query(xs.slice(0,2),'2026-12-02',at('04')));
 assert.notEqual(before.receiptHash,after.receiptHash);
});
test('future effective changes are not applied early even if already known',()=>{
 const xs=[obs('01',mk('a','2026-12-01')),obs('02',mk('b','2026-12-10','REVOKED'))];
 const r=query(xs,'2026-12-03',at('03'));assert.equal(r.knownObservations,2);assert.equal(r.selectedEvent.id,'a');assert.equal(finding(r),'MET');
 assert.equal(finding(query(xs,'2026-12-10',at('03'))),'UNABLE_TO_DETERMINE');
});
test('effective date projection correctly reevaluates expiry without claiming original decision',()=>{
 const xs=[obs('01',mk('a','2026-12-01','VALID','2026-12-02'))];
 assert.equal(finding(query(xs,'2026-12-02',at('03'))),'MET');
 const r=query(xs,'2026-12-03',at('03'));assert.equal(r.projected,true);assert.equal(r.history.at(-1).rows[0].evidenceState,'EXPIRED');assert.equal(finding(r),'UNABLE_TO_DETERMINE');
});
test('empty state, duplicate, stale and conflicting revision are explicit',()=>{
 const xs=timeline();const empty=mk('c','2026-12-06');empty.systems=[];
 xs.push(obs('06',empty),obs('07',empty),obs('08',mk('b','2026-12-03')));
 const r=query(xs,'2026-12-07',at('08'));
 assert.equal(r.selectedEvent.id,'c');assert.deepEqual(r.history.at(-1).rows,[]);assert.deepEqual(r.journal.map(x=>x.disposition),['ACCEPTED','ACCEPTED','ACCEPTED','ACCEPTED','DUPLICATE','DUPLICATE']);
 xs.push(obs('09',mk('b','2026-12-04','REVOKED'),2));assert.throws(()=>query(xs,'2026-12-07',at('09')),/Conflicting/);
 const stale=[obs('01',mk('a','2026-12-01'),2),obs('02',mk('a','2026-12-01'),1)];assert.equal(query(stale,'2026-12-02',at('02')).journal.at(-1).disposition,'STALE');
});
test('no known snapshot is not a valid technical finding; receipts are reproducible and chained',()=>{
 const xs=timeline(),empty=query(xs,'2026-11-30',at('05'));assert.equal(empty.status,'NO_KNOWN_EFFECTIVE_SNAPSHOT');assert.deepEqual(empty.history,[]);
 const a=query(xs,'2026-12-03',at('05'));let prior=null;
 for(const {receiptHash,...body} of a.journal){assert.equal(body.previousReceiptHash,prior);assert.equal(receiptHash,contentHash(body));prior=receiptHash}
 const {receiptHash,...body}=a;assert.equal(receiptHash,contentHash(body));assert.deepEqual(a,query(xs,'2026-12-03',at('05')));
 assert.equal(a.regulatoryStatus,'UNABLE_TO_DETERMINE');assert.equal(a.sourceTimeExternallyVerified,false);
});
test('ambiguous same-date full snapshots and malformed dates fail closed',()=>{
 assert.throws(()=>query([obs('01',mk('a','2026-12-01')),obs('02',mk('b','2026-12-01'))],'2026-12-02',at('02')),/Ambiguous/);
 assert.throws(()=>query(timeline(),'2026-02-30',at('05')),/validOn/);
 assert.throws(()=>query([obs('04',mk('a','2026-12-01')),obs('03',mk('b','2026-12-03'))],'2026-12-04',at('05')),/nondecreasing/);
});

test('native authenticated evaluation dispatch uses the same bounded query contract',async()=>{
 const {runNative}=await import('../assurance/native.mjs');
 const input={observations:timeline(),validOn:'2026-12-02',knownAt:at('05')};
 assert.deepEqual(runNative({mode:'bitemporal-query',input}),queryBitemporal(input));
 assert.throws(()=>query([obs('01',mk('a','2026-12-01')),obs('06',mk('b','2026-12-06')),obs('02',mk('c','2026-12-02'))],'2026-12-03',at('03')),/nondecreasing/);
});
