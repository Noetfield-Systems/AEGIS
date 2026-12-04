import test from 'node:test';
import assert from 'node:assert/strict';
import {publicMcp} from '../assurance/public-mcp.mjs';
import {runNative} from '../assurance/native.mjs';
import {integratedFixture} from '../fixtures/integrated.mjs';
const result=runNative({mode:'integrated',input:integratedFixture()});
const envelope={synthetic:true,readOnly:true,evidenceCredited:false,sourcePolicyOfficiallyVerified:false,disclaimer:'Synthetic only',result:{sourceVersions:result.sourceVersions,receiptHash:result.receiptHash,summary:result.summary,reassessmentQueue:result.reassessmentQueue}};
const post=(method,params={},id=1,headers={})=>publicMcp(new Request('https://aegis.example/mcp',{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...headers},body:JSON.stringify({jsonrpc:'2.0',id,method,params})}),envelope);
test('public MCP official SDK initialize, tool discovery, call and evidence equality',async()=>{
 const init=await post('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'aegis-ci',version:'1'}});assert.equal(init.status,200);assert.equal((await init.json()).result.serverInfo.name,'aegis-public-assurance');
 const list=await post('tools/list',{},2,{'mcp-protocol-version':'2025-11-25'});assert.equal(list.status,200);const tools=(await list.json()).result.tools;assert.equal(tools.length,3);assert.ok(tools.every(t=>t.annotations.readOnlyHint));
 const call=await post('tools/call',{name:'get_public_assurance_scenario',arguments:{}},3,{'mcp-protocol-version':'2025-11-25'});assert.equal(call.status,200);assert.deepEqual(JSON.parse((await call.json()).result.content[0].text),envelope);
 const receipt=await post('tools/call',{name:'get_public_evidence_receipt',arguments:{}},4);assert.equal(JSON.parse((await receipt.json()).result.content[0].text).receiptHash,result.receiptHash);
 const queue=await post('tools/call',{name:'get_public_reassessment_queue',arguments:{}},6);assert.deepEqual(JSON.parse((await queue.json()).result.content[0].text).reassessmentQueue,result.reassessmentQueue);
 assert.equal((await post('tools/list',{},5,{origin:'https://evil.example'})).status,403);
 assert.equal((await publicMcp(new Request('https://aegis.example/mcp'),envelope)).status,405);
 const tooBig=await publicMcp(new Request('https://aegis.example/mcp',{method:'POST',body:'x'.repeat(17000)}),envelope);assert.equal(tooBig.status,413);
});
