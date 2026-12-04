import test from 'node:test';
import assert from 'node:assert/strict';
import {captureSource,digest,SOURCES} from '../scripts/capture-federal-sources.mjs';
const source={id:'TEST',url:'https://www.canada.ca/test',kind:'POLICY'};
const response=(body,type='text/html')=>new Response(body,{headers:{'content-type':type}});
test('captures exact bytes, never asserts applicability',async()=>{
 const {bytes,record}=await captureSource(source,async()=>response('test\r\n'));
 assert.equal(record.sourceDigest,digest(Buffer.from('test\r\n')));
 assert.equal(bytes.toString(),'test\r\n');
 assert.equal(record.effectiveVersion,null);
 assert.equal(record.applicabilityReview,'PENDING');
});
test('rejects off-government redirects before a second fetch',async()=>{
 let calls=0;
 await assert.rejects(captureSource(source,async()=>{calls++;return new Response(null,{status:302,headers:{location:'https://example.com/private'}})}),/Non-government/);
 assert.equal(calls,1);
});
test('fails closed on HTTP failure, oversized and empty payloads',async()=>{
 await assert.rejects(captureSource(source,async()=>new Response('error',{status:503})),/HTTP 503/);
 await assert.rejects(captureSource(source,async()=>response('12345'),{maxBytes:4}),/byte limit/);
 await assert.rejects(captureSource(source,async()=>response('')),/Empty source/);
});
test('does not treat HTML as official register CSV',async()=>{
 await assert.rejects(captureSource({...source,kind:'REGISTER_CSV'},async()=>response('<html>login</html>')),/not CSV/);
});

test('reports only the rejected redirect origin, never credentials or query tokens',async()=>{
 let calls=0;
 await assert.rejects(captureSource(source,async()=>{calls++;return new Response(null,{status:302,headers:{location:'https://example.com/download?token=private-value'}})}),err=>err.message==='Non-government HTTPS destination: https://example.com');
 assert.equal(calls,1);
});

const register=SOURCES.find(s=>s.id==='GC_AI_REGISTER_MVP');
const blob='https://opencanada.blob.core.windows.net/opengovprod/resources/369f6f34-148a-42ed-b581-8c164e941a89/gc-ai-register-mvp-registre-de-lia-du-gc-pmv-04-26.csv';
test('allows only the official register redirect and removes SAS from evidence',async()=>{
 const calls=[];
 const {record,bytes}=await captureSource(register,async url=>{calls.push(url);return calls.length===1?new Response(null,{status:302,headers:{location:blob+'?sig=secret&se=expiry'}}):response('id,name\\n1,test','text/csv');});
 assert.equal(calls.length,2);assert.equal(calls[1],blob+'?sig=secret&se=expiry');
 assert.equal(record.finalUrl,blob);assert.ok(!JSON.stringify(record).includes('secret'));
 assert.equal(record.sourceDigest,digest(bytes));
});
test('rejects other cloud resources and direct storage inputs',async()=>{
 for(const target of [blob.replace('369f6f34','00000000'),blob.replace('opencanada.blob','attacker.blob'),blob.replace('https:','http:')]){
  let calls=0;await assert.rejects(captureSource(register,async()=>{calls++;return new Response(null,{status:302,headers:{location:target}});}),/Non-government/);assert.equal(calls,1);
 }
 await assert.rejects(captureSource({...register,url:blob},async()=>{throw Error('must not fetch');}),/Non-government/);
 await assert.rejects(captureSource(source,async()=>new Response(null,{status:302,headers:{location:blob}})),/Non-government/);
});
