/** AEGIS-103: acquire verifiable public source bytes. No legal or ISC score decisions. */
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {SOURCE_REFERENCES} from '../assurance/source-registry.mjs';

const base='https://www.canada.ca/en/government/system/digital-government/';
export const SOURCES=Object.freeze([
 ...SOURCE_REFERENCES.map(s=>({...s,kind:s.instrument})),
 {id:'DADM_AMENDMENTS_2023',url:base+'policies-standards/policy-service-digital-announcements/amendments-directive-automated-decision-making.html',kind:'CHANGE_NOTICE'},
 {id:'GC_AI_REGISTER_MVP',url:'https://open.canada.ca/data/dataset/fcbc0200-79ba-4fa4-94a6-00e32facea6b/resource/369f6f34-148a-42ed-b581-8c164e941a89/download/gc-ai-register-mvp-registre-de-lia-du-gc-pmv-04-26.csv',kind:'REGISTER_CSV'}
]);
// Open Canada's exact register resource may redirect to its Azure blob store.
// Never allow arbitrary cloud hosts, unrelated blob paths, or direct blob inputs.
const REGISTER_RESOURCE='369f6f34-148a-42ed-b581-8c164e941a89';
const REGISTER_FILENAME='gc-ai-register-mvp-registre-de-lia-du-gc-pmv-04-26.csv';
const REGISTER_BLOB_PATH='/opengovprod/resources/'+REGISTER_RESOURCE+'/'+REGISTER_FILENAME;
function approvedRegisterRedirect(source,from,target){
 const official=SOURCES.find(s=>s.id==='GC_AI_REGISTER_MVP');
 return source.id===official.id&&source.kind===official.kind&&source.url===official.url&&
  from.origin==='https://open.canada.ca'&&from.pathname.includes('/resource/'+REGISTER_RESOURCE+'/download/'+REGISTER_FILENAME)&&
  target.origin==='https://opencanada.blob.core.windows.net'&&!target.username&&!target.password&&!target.hash&&
  target.pathname===REGISTER_BLOB_PATH;
}
function publicFinalUrl(url){
 // Azure SAS tokens are ephemeral credentials; never place them in logs or artifacts.
 return url.hostname==='opencanada.blob.core.windows.net'?url.origin+url.pathname:url.href;
}
export const digest=bytes=>'sha256:'+createHash('sha256').update(bytes).digest('hex');
function allowed(url){
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!(u.hostname==='canada.ca'||u.hostname.endsWith('.canada.ca')||u.hostname==='gc.ca'||u.hostname.endsWith('.gc.ca')))throw Error('Non-government HTTPS destination');
 return u;
}
export async function captureSource(source,fetcher=fetch,{maxBytes=20*1024*1024,timeoutMs=30000}={}){
 let url=allowed(source.url);
 const signal=AbortSignal.timeout(timeoutMs);
 for(let i=0;i<=5;i++){
  const response=await fetcher(url.href,{redirect:'manual',signal,headers:{'user-agent':'AEGIS public policy research/1.0','accept':'text/html,text/csv,application/xml,application/octet-stream'}});
  if([301,302,303,307,308].includes(response.status)){
   const next=response.headers.get('location');
   await response.body?.cancel();
   if(!next||i===5)throw Error('Invalid or excessive redirect');
   const target=new URL(next,url);
   // Preserve a diagnostic without logging credentials, query tokens or private paths.
   try{url=allowed(target.href);}catch{
    if(approvedRegisterRedirect(source,url,target))url=target;
    else throw Error('Non-government HTTPS destination: '+target.protocol+'//'+target.host);
   }
   continue;
  }
  if(!response.ok)throw Error('HTTP '+response.status);
  const type=response.headers.get('content-type')||'';
  if(!response.body||!(/text\/html|text\/csv|application\/xml|text\/xml|application\/octet-stream|text\/plain/i.test(type)))throw Error('Unexpected source type: '+type);
  const reader=response.body.getReader();const chunks=[];let length=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>maxBytes)throw Error('Source exceeds byte limit');chunks.push(Buffer.from(value));}}
  finally{await reader.cancel();}
  if(!length)throw Error('Empty source');
  const bytes=Buffer.concat(chunks);
  // Avoid treating a successful HTML login/error page as a CSV inventory.
  if(source.kind==='REGISTER_CSV'&&(/text\/html/i.test(type)||/^\s*</.test(bytes.toString('utf8',0,100))))throw Error('Register response is not CSV');
  return {bytes,record:{id:source.id,kind:source.kind,requestedUrl:source.url,finalUrl:publicFinalUrl(url),contentType:type,byteLength:length,sourceDigest:digest(bytes),capturedAt:new Date().toISOString(),etag:response.headers.get('etag'),lastModified:response.headers.get('last-modified'),effectiveVersion:null,applicabilityReview:'PENDING',status:'CAPTURED_PUBLIC_BYTES'}};
 }
 throw Error('Redirect limit');
}
export async function captureAll(directory,fetcher=fetch){
 await mkdir(directory,{recursive:true});
 const records=[];
 for(const source of SOURCES){
  try{
   const {bytes,record}=await captureSource(source,fetcher);
   const filename=source.id+'-'+record.sourceDigest.slice(7)+'.bin';
   await writeFile(join(directory,filename),bytes);
   records.push({...record,filename});
  }catch(error){records.push({id:source.id,requestedUrl:source.url,status:'FAILED',error:String(error.message).slice(0,300)});}
 }
 const manifest={schema:'aegis.federal-source-capture.v1',records,complete:records.every(r=>r.status==='CAPTURED_PUBLIC_BYTES'),iscEvidenceCredited:false,independentReview:false,limitations:['HTTP retrieval does not establish effective version, legal applicability, historical pre-amendment bytes or representative TRL.','Public register rows are inventory metadata, not observed model decisions or test labels.','Change notice is not a complete archived prior directive.']};
 await writeFile(join(directory,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 return manifest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(!process.argv[2]){console.error('Usage: node scripts/capture-federal-sources.mjs OUTPUT_DIRECTORY');process.exitCode=2;}
 else{const result=await captureAll(process.argv[2]);console.log(JSON.stringify(result,null,2));if(!result.complete)process.exitCode=1;}
}
