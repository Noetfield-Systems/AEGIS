import test from 'node:test';
import assert from 'node:assert/strict';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous} from '../assurance/continuous-replay.mjs';
const data={schema:{x:'string'},records:[{x:'ok'}]};
const control={id:'C',kind:'data',field:'x',metric:'missingRate',operator:'<=',threshold:0};
const fixture=()=>({id:'initial',asOf:'2026-12-04',policyVersion:'lab-v1',controls:[control],systems:[{id:'S',inputs:{data},versions:{data:'v1'},reviewerAuthorized:true,evidence:{C:{status:'VALID',fixtureHash:contentHash(data),validUntil:'2026-12-04'}}}]});
const row=s=>replayContinuous([s]).history[0].rows[0];
for(const [name,change,state] of [
 ['missing input',x=>{delete x.inputs.data;x.evidence.C.fixtureHash=contentHash(null)},'INPUT_MISSING'],
 ['missing evidence',x=>delete x.evidence.C,'MISSING'],
 ['absent expiration',x=>delete x.evidence.C.validUntil,'INVALID_EXPIRATION'],
 ['malformed expiration',x=>x.evidence.C.validUntil='zzzz','INVALID_EXPIRATION'],
 ['impossible expiration',x=>x.evidence.C.validUntil='2027-02-30','INVALID_EXPIRATION'],
 ['expired evidence',x=>x.evidence.C.validUntil='2026-12-03','EXPIRED'],
 ['revoked evidence',x=>x.evidence.C.status='REVOKED','REVOKED'],
 ['missing status',x=>delete x.evidence.C.status,'INVALID'],
 ['digest mismatch',x=>x.evidence.C.fixtureHash=contentHash({}),'INPUT_MISMATCH']
])test(name+' independently fails closed',()=>{const s=fixture();change(s.systems[0]);const r=row(s);assert.equal(r.evidenceState,state);assert.equal(r.finding,'UNABLE_TO_DETERMINE');assert.equal(r.measurement,null)});
test('valid expiration is inclusive; malformed asOf rejected',()=>{assert.equal(row(fixture()).finding,'MET');const s=fixture();s.asOf='2026-02-30';assert.throws(()=>row(s),/calendar date/)});
test('truthy nonboolean reviewer authorization cannot authorize finding',()=>{const s=fixture();s.systems[0].reviewerAuthorized='false';assert.equal(row(s).finding,'UNABLE_TO_DETERMINE')});
test('removed cell is reassessed upon identical reintroduction, then reused',()=>{const a=fixture(),b=structuredClone(a),c=structuredClone(a),d=structuredClone(a);b.id='removed';b.systems=[];c.id='restored';d.id='same';const r=replayContinuous([a,b,c,d]);assert.deepEqual(r.history.map(x=>x.dirty),[['S:C'],[],['S:C'],[]]);assert.equal(r.history[2].rows[0].finding,'MET');assert.equal(r.totalCalls,1)});
test('revocation and replacement evidence invalidate findings without destroying historical receipts',()=>{const a=fixture(),b=structuredClone(a),c=structuredClone(a);b.id='revoked';b.systems[0].evidence.C.status='REVOKED';c.id='replaced';const r=replayContinuous([a,b,c]);assert.deepEqual(r.history.map(e=>e.rows[0].finding),['MET','UNABLE_TO_DETERMINE','MET']);for(const e of r.history){const {receiptHash,...body}=e.rows[0];assert.equal(contentHash(body),receiptHash)}});

test('empty snapshots retain chronology and bind effective-date corrections',()=>{
 const a=structuredClone(fixture()),b=structuredClone(a),c=structuredClone(a),d=structuredClone(a);
 b.id='empty';b.systems=[];c.id='restored';d.id='correction';d.asOf='2026-12-03';
 const {history}=replayContinuous([a,b,c,d]);
 let previous=null;
 for(const [i,h] of history.entries()){
  const {receiptHash,...body}=h.eventReceipt;
  assert.equal(body.sequence,i);assert.equal(body.previousEventHash,previous);
  assert.equal(body.rowsHash,contentHash(h.rows));assert.equal(contentHash(body),receiptHash);
  assert.equal(body.asOf,[a,b,c,d][i].asOf);previous=receiptHash;
 }
 assert.equal(history[1].rows.length,0);
 assert.equal(history[2].rows[0].priorSnapshotHash,contentHash([])); // legacy row chain cannot bind the empty event
 const altered=structuredClone(b);altered.id='different-empty';
 const other=replayContinuous([a,altered,c,d]).history;
 assert.equal(contentHash(other[2].rows),contentHash(history[2].rows));
 assert.notEqual(other[2].eventReceipt.receiptHash,history[2].eventReceipt.receiptHash);
 assert.notEqual(other[3].eventReceipt.receiptHash,history[3].eventReceipt.receiptHash);
 const noCorrection=structuredClone(d);noCorrection.asOf=c.asOf;
 assert.notEqual(replayContinuous([a,b,c,noCorrection]).history[3].eventReceipt.receiptHash,history[3].eventReceipt.receiptHash);
});
test('invalid effective date fails closed even when snapshot contains no cells',()=>{
 const a=fixture();a.systems=[];a.asOf='2026-02-30';
 assert.throws(()=>replayContinuous([a]),/calendar date/);
});
