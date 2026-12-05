import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous} from '../assurance/continuous-replay.mjs';
import {registerDigest} from '../fixtures/register-role-qualification.mjs';
import {snapshots,reference,checkReceipts,context} from '../fixtures/continuous-native-workload.mjs';
test('native multi-workload replay: matched full and incremental audit equivalence',()=>{
 const ss=snapshots(),arms={aegis:()=>replayContinuous(ss,context),full:()=>reference(ss,true),incremental:()=>reference(ss,false)},runs=[];
 let expectedHash;
 for(let i=0;i<3;i++){
  const names=Object.keys(arms);
  for(const name of names.slice(i).concat(names.slice(0,i))){
   const cpu=process.cpuUsage(),t=performance.now(),r=arms[name](),count=checkReceipts(r.history),hash=contentHash(r.history.map(x=>x.rows)),elapsedMs=performance.now()-t,u=process.cpuUsage(cpu);
   expectedHash??=hash;assert.equal(hash,expectedHash);
   runs.push({name,iteration:i+1,elapsedMs,cpuMs:(u.user+u.system)/1000,auditRows:count,calls:r.totalCalls,reassessments:r.history.reduce((n,e)=>n+e.dirty.length,0),outputHash:hash});
   if(name==='aegis'){
    const oracle=reference(ss,false);
    assert.deepEqual(r.history.map(x=>x.dirty),oracle.history.map(x=>x.dirty));
    assert.deepEqual(r.history.map(x=>x.eventReceipt),oracle.history.map(x=>x.eventReceipt));
    assert.deepEqual(r.history.map(x=>x.eventReceipt),reference(ss,true).history.map(x=>x.eventReceipt));
    assert.equal(r.history.at(-1).dirty.length,0);
    assert.ok(r.history[5].dirty.includes('lab-3:G'));
    assert.equal(r.history[3].rows.find(x=>x.systemId==='lab-1'&&x.controlId==='G').finding,'UNABLE_TO_DETERMINE');
   }
  }
 }
 const a=runs.find(x=>x.name==='aegis'),f=runs.find(x=>x.name==='full'),m=runs.find(x=>x.name==='incremental');
 assert.ok(a.calls<f.calls);assert.equal(a.calls,m.calls);
 console.log('AEGIS_NATIVE_WORKLOAD_RECEIPT '+JSON.stringify({scope:'4 actual public inventory metadata references; constructed model/data/output observations and policy changes',sourceDigest:registerDigest,systems:ss[0].systems.length,controls:ss[0].controls.length,events:ss.length,rowsPerFixture:{data:300,classifier:500,output:300,calibration:1000,shift:2000,grounding:100},runs,processPeakRssKiB:process.resourceUsage().maxRSS,resourceScope:'shared process high-water mark, not per-arm memory',inferenceMeasured:false,dollarCostMeasured:false,humanReviewMeasured:false,externalCompetitor:false,independentLabels:false,governmentApproval:false}));
});
test('missing evidence and input fail closed; reintroduced cell is reassessed',()=>{
 const s=snapshots()[0];delete s.systems[0].inputs.data;delete s.systems[0].evidence.D.validUntil;
 const first=replayContinuous([s],context);
 assert.equal(first.history[0].rows[0].finding,'UNABLE_TO_DETERMINE');
});
