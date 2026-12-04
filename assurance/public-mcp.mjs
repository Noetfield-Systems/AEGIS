import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
/** Public, stateless, read-only synthetic data only. Same handler on Node and edge. */
export async function publicMcp(request,envelope){
 const origin=request.headers.get('origin');
 if(origin&&origin!==new URL(request.url).origin)return new Response('Forbidden origin',{status:403});
 if(request.method!=='POST')return new Response('Method not allowed',{status:405,headers:{Allow:'POST'}});
 const length=Number(request.headers.get('content-length')||0);
 if(length>16384)return new Response('Request too large',{status:413});
 const reader=request.body?.getReader();if(!reader)return new Response('JSON body required',{status:400});
 let total=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>16384){await reader.cancel();return new Response('Request too large',{status:413})}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 if(envelope?.synthetic!==true||envelope?.readOnly!==true||envelope?.evidenceCredited!==false)return new Response('Public fixture unavailable',{status:503});
 const server=new McpServer({name:'aegis-public-assurance',version:'1.0.0'},{capabilities:{tools:{}}});
 const ann={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
 const reply=value=>({content:[{type:'text',text:JSON.stringify(value)}]});
 server.registerTool('get_public_assurance_scenario',{description:'Inspect the fixed synthetic AEGIS technical assurance result. No customer records or live evaluation.',inputSchema:{},annotations:ann},async()=>reply(envelope));
 server.registerTool('get_public_evidence_receipt',{description:'Inspect the deterministic result hash, source versions and synthetic evidence limitations.',inputSchema:{},annotations:ann},async()=>reply({synthetic:true,evidenceCredited:false,readOnly:true,sourcePolicyOfficiallyVerified:envelope.sourcePolicyOfficiallyVerified,sourceVersions:envelope.result.sourceVersions,receiptHash:envelope.result.receiptHash,disclaimer:envelope.disclaimer}));
 server.registerTool('get_public_reassessment_queue',{description:'Inspect historical, current and future reassessment actions from the fixed synthetic result. Read-only; not a live system.',inputSchema:{},annotations:ann},async()=>reply({synthetic:true,readOnly:true,evidenceCredited:false,sourceVersions:envelope.result.sourceVersions,receiptHash:envelope.result.receiptHash,reassessmentQueue:envelope.result.reassessmentQueue??[],disclaimer:envelope.disclaimer}));
 const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
 await server.connect(transport);
 try{return await transport.handleRequest(new Request(request.url,{method:'POST',headers:request.headers,body:bytes}));}
 finally{await server.close();}
}
