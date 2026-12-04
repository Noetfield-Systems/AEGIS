/** Matched subprocess benchmark. No simulated delay or external cost claim.
 * Cold process and JIT-warmed process; each timed replay starts with a fresh metric cache.
 * Per-event calls identify cache reuse within replay. CPU profiling is separate from timing.
 */
import {spawnSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {Session} from 'node:inspector';
import {availableParallelism,cpus,platform,arch,totalmem} from 'node:os';
import assert from 'node:assert/strict';
import {contentHash} from '../assurance/replay.mjs';
import {replayContinuous} from '../assurance/continuous-replay.mjs';
import {snapshots,reference,checkReceipts,context} from '../fixtures/continuous-native-workload.mjs';
const [mode,...args]=process.argv.slice(2);
if(mode==='worker'){
 const [arm,size,density,condition,profilePath]=args;
 const ss=snapshots({size:Number(size),density:Number(density)});
 const fn=()=>arm==='aegis'?replayContinuous(ss,context):reference(ss,arm==='full');
 const exercise=()=>{const r=fn(),auditRows=checkReceipts(r.history),outputHash=contentHash(r.history.map(e=>e.rows));return {r,auditRows,outputHash}};
 if(condition==='warm')exercise();
 const session=profilePath?new Session():null;
 const post=(name,params={})=>new Promise((resolve,reject)=>session.post(name,params,(err,value)=>err?reject(err):resolve(value)));
 if(session){session.connect();await post('Profiler.enable');await post('Profiler.start')}
 const baselineRss=process.memoryUsage().rss,cpu=process.cpuUsage(),t=performance.now(),{r,auditRows,outputHash}=exercise(),elapsedMs=performance.now()-t,u=process.cpuUsage(cpu);
 if(session){const {profile}=await post('Profiler.stop');session.disconnect();await writeFile(profilePath,JSON.stringify(profile))}
 console.log(JSON.stringify({arm,size:Number(size),density:Number(density),condition,elapsedMs,cpuMs:(u.user+u.system)/1000,baselineRssBytes:baselineRss,peakProcessRssKiB:process.resourceUsage().maxRSS,afterRssBytes:process.memoryUsage().rss,auditRows,outputHash,calls:r.totalCalls,reassessments:r.history.reduce((n,e)=>n+e.dirty.length,0),events:r.history.map(e=>({id:e.event,calls:e.evaluationCalls,dirty:e.dirty.length,dirtyHash:contentHash(e.dirty)}))}));
}else{
 const out=mode;await mkdir(out,{recursive:true});
 const arms=['aegis','full','incremental'],sizes=[4,16,48],densities=[.05,.5],conditions=['cold','warm'],repetitions=6,runs=[];
 function worker(arm,size,density,condition,profilePath){const r=spawnSync(process.execPath,[new URL(import.meta.url).pathname,'worker',arm,String(size),String(density),condition,...(profilePath?[profilePath]:[])],{encoding:'utf8',timeout:120000,maxBuffer:2_000_000});assert.equal(r.status,0,r.stderr||r.error?.message);return JSON.parse(r.stdout)}
 for(const size of sizes)for(const density of densities)for(const condition of conditions){
  let hash;
  for(let i=0;i<repetitions;i++){
   const order=i%2===0?arms.slice(i%3).concat(arms.slice(0,i%3)):arms.slice(i%3).concat(arms.slice(0,i%3)).reverse();
   const batch=[];
   for(const arm of order){const x=worker(arm,size,density,condition);hash??=x.outputHash;assert.equal(x.outputHash,hash);batch.push({...x,iteration:i+1,order:order.indexOf(arm)+1})}
   const a=batch.find(x=>x.arm==='aegis'),b=batch.find(x=>x.arm==='incremental');
   assert.deepEqual(a.events.map(e=>e.dirtyHash),b.events.map(e=>e.dirtyHash));assert.equal(a.calls,b.calls);
   runs.push(...batch);await writeFile(join(out,'raw-measurements.json'),JSON.stringify(runs,null,2)+'\n');
  }
 }
 const median=a=>{const x=[...a].sort((a,b)=>a-b),n=x.length;return (x[Math.floor((n-1)/2)]+x[Math.floor(n/2)])/2};
 const summaries=[];
 for(const size of sizes)for(const density of densities)for(const condition of conditions){
  const group=runs.filter(x=>x.size===size&&x.density===density&&x.condition===condition);
  const comparison=Object.fromEntries(arms.map(arm=>{const r=group.filter(x=>x.arm===arm);return [arm,{medianElapsedMs:median(r.map(x=>x.elapsedMs)),medianCpuMs:median(r.map(x=>x.cpuMs)),medianPeakRssKiB:median(r.map(x=>x.peakProcessRssKiB)),calls:r[0].calls,reassessments:r[0].reassessments}]}));
  const paired=[];for(let i=1;i<=repetitions;i++){const batch=group.filter(x=>x.iteration===i);const a=batch.find(x=>x.arm==='aegis'),f=batch.find(x=>x.arm==='full'),m=batch.find(x=>x.arm==='incremental');paired.push({vsFullMs:f.elapsedMs-a.elapsedMs,vsIncrementalMs:m.elapsedMs-a.elapsedMs})}
  summaries.push({size,density,condition,comparison,paired,pairedMedianFullBenefitMs:median(paired.map(x=>x.vsFullMs)),pairedFullRangeMs:[Math.min(...paired.map(x=>x.vsFullMs)),Math.max(...paired.map(x=>x.vsFullMs))],pairedMedianIncrementalBenefitMs:median(paired.map(x=>x.vsIncrementalMs)),pairedIncrementalRangeMs:[Math.min(...paired.map(x=>x.vsIncrementalMs)),Math.max(...paired.map(x=>x.vsIncrementalMs))]});
 }
 for(const arm of arms)worker(arm,48,.05,'warm',join(out,arm+'.cpuprofile'));
 const receipt={schema:'aegis.native-workload-grid.v1',environment:{node:process.version,platform:platform(),arch:arch(),availableParallelism:availableParallelism(),cpu:cpus()[0]?.model,totalMemory:totalmem()},sizes,densities,conditions,repetitions,summaries,limitations:['Constructed observations attached to repeated public inventory contexts, not independent real federal models.','Cold and JIT-warmed processes use fresh metric caches per replay; warm reuse is measured inside event sequence, not a persistent cache.','Peak RSS is whole subprocess high-water mark including fixture allocation and warm-up, not incremental allocation. Paired ranges describe observed variation, not inferential confidence intervals.','Profiler runs excluded from timing; no monetary cost, actual inference, human productivity or commercial competitor claim.']};
 await writeFile(join(out,'summary.json'),JSON.stringify({...receipt,receiptHash:contentHash(receipt)},null,2)+'\n');console.log('AEGIS_GRID_SUMMARY '+JSON.stringify(receipt));
}
