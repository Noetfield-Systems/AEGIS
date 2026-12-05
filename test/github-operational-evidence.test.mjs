import test from 'node:test';import assert from 'node:assert/strict';import {normalizeGitHubRun,captureGitHubEvidence,assessOperationalChange,exportOperationalProv} from '../assurance/github-operational-evidence.mjs';
const run={id:12,head_sha:'a'.repeat(40),name:'runtime',event:'push',status:'completed',conclusion:'success',run_started_at:'2026-12-04T10:00:00Z',updated_at:'2026-12-04T10:01:00Z'};
const jobs=[{id:15,name:'live',status:'completed',conclusion:'skipped',steps:[]}];
test('read-only connector, repository scope, actual response receipt and changed finding',async()=>{let calls=[];const fetcher=async(url,options)=>{calls.push([url,options.redirect]);return {ok:true,json:async()=>url.includes('/jobs?')?{total_count:1,jobs}:run}};const observations=await captureGitHubEvidence([{system:'X',repository:'Org/Repo',runId:12}],{token:'test',allowRepositories:['Org/Repo'],fetcher});assert.equal(calls.length,2);assert(calls.every(([url,redirect])=>url.startsWith('https://api.github.com/')&&redirect==='error'));await assert.rejects(()=>captureGitHubEvidence([{system:'X',repository:'Other/Repo',runId:12}],{token:'test',allowRepositories:['Org/Repo'],fetcher}));const before={version:'1',authorityDigest:'sha256:'+'a'.repeat(64),rule:'WORKFLOW_SUCCESS',requiredJobs:[]},after={version:'2',authorityDigest:'sha256:'+'b'.repeat(64),rule:'REQUIRED_JOB_EXECUTION',requiredJobs:['live']};const a=assessOperationalChange({before,after,observations,asOf:'2026-12-04T11:00:00Z'});assert.equal(a.results[0].before.finding,'MET');assert.equal(a.results[0].after.finding,'UNABLE_TO_DETERMINE');assert.equal(a.results[0].changed,true);assert.equal(exportOperationalProv(a)['@graph'].length,3);observations[0].conclusion='failure';assert.throws(()=>assessOperationalChange({before,after,observations,asOf:'2026-12-04T11:00:00Z'}));});

test('required operational jobs must all be uniquely present and completed',()=>{
 const before={version:'1',authorityDigest:'sha256:'+'a'.repeat(64),rule:'WORKFLOW_SUCCESS',requiredJobs:[]};
 const after={version:'2',authorityDigest:'sha256:'+'b'.repeat(64),rule:'REQUIRED_JOB_EXECUTION',requiredJobs:['live','verify']};
 const job=(id,name,status='completed',conclusion='success')=>({id,name,status,conclusion,steps:[]});
 const evaluate=(jobs,policy=after)=>assessOperationalChange({before,after:policy,observations:[normalizeGitHubRun('X','Org/Repo',run,jobs)],asOf:'2026-12-04T11:00:00Z'}).results[0].after.finding;
 assert.equal(evaluate([job(1,'live')]),'UNABLE_TO_DETERMINE');
 assert.equal(evaluate([job(1,'live'),job(2,'verify')]),'PARTIALLY_MET');
 assert.equal(evaluate([job(1,'live'),job(2,'verify'),job(3,'verify')]),'UNABLE_TO_DETERMINE');
 assert.equal(evaluate([job(1,'live'),job(2,'verify','in_progress','success')]),'UNABLE_TO_DETERMINE');
 assert.equal(evaluate([job(1,'live','completed','failure')]),'NOT_MET');
 assert.equal(evaluate([job(1,'live')],{...after,requiredJobs:[]}),'UNABLE_TO_DETERMINE');
 assert.throws(()=>evaluate([job(1,'live')],{...after,requiredJobs:['live','live']}));
 assert.throws(()=>evaluate([job(1,'live')],{...after,requiredJobs:[' ']}));
});
