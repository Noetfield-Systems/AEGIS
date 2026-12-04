import {mkdir,writeFile,readFile} from 'node:fs/promises';import {join} from 'node:path';import {digest} from './capture-federal-sources.mjs';
const pack=JSON.parse(await readFile(new URL('../fixtures/agent03-federal-cases.json',import.meta.url),'utf8'));const dir=process.argv[2];await mkdir(dir,{recursive:true});
const records=[];
for(const [id,source] of Object.entries(pack.sources))for(const locale of ['en','fr']){
 const original=source[locale+'_json'];if(!original)continue;
 try{
  let url=new URL(original),response;const parts=url.pathname.match(/\/resource\/([a-f0-9-]+)\/download\/([^/]+)$/);if(!parts)throw Error('Invalid fixed resource');
  for(let i=0;i<5;i++){
   response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json,application/octet-stream,text/plain'}});
   if(![301,302,303,307,308].includes(response.status))break;
   const target=new URL(response.headers.get('location'),url);
   if(target.protocol!=='https:'||target.username||target.password||target.hash||target.port)throw Error('Invalid redirect');
   if(target.origin!=='https://open.canada.ca'&&!(target.origin==='https://opencanada.blob.core.windows.net'&&target.pathname==='/opengovprod/resources/'+parts[1]+'/'+parts[2]))throw Error('Redirect outside exact approved resource');
   url=target;await response.body?.cancel();
  }
  if(!response.ok)throw Error('HTTP '+response.status);
  const reader=response.body.getReader(),chunks=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8*1024*1024)throw Error('Source too large');chunks.push(Buffer.from(value));}}finally{await reader.cancel();}
  const raw=Buffer.concat(chunks),document=JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,''));if(!document||typeof document!=='object'||Object.keys(document).length===0)throw Error('Not an AIA JSON document');
  const fields=Object.keys(document);const filename=id+'-'+locale+'.json';await writeFile(join(dir,filename),raw);
  records.push({id,locale,filename,requestedUrl:original,finalUrl:url.origin+url.pathname,status:'CAPTURED_PUBLIC_JSON',httpStatus:response.status,contentType:response.headers.get('content-type'),capturedAt:new Date().toISOString(),sourceDigest:digest(raw),bytes:raw.length,topLevelKeys:fields,licence:'NOT_VERIFIED',effectiveDate:null});
 }catch(e){records.push({id,locale,requestedUrl:original,status:'FAILED',error:String(e.message).slice(0,180)})}
}
await writeFile(join(dir,'manifest.json'),JSON.stringify({records,independentApproval:false},null,2)+'\n');console.log(JSON.stringify({aiaSources:records.map(r=>({id:r.id,locale:r.locale,status:r.status,bytes:r.bytes,digest:r.sourceDigest,error:r.error,keys:r.topLevelKeys?.slice(0,10)}))}));
