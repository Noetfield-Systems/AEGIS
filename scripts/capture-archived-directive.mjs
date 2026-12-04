import {readFile,writeFile,mkdir} from 'node:fs/promises';import {join} from 'node:path';import {captureSource,digest} from './capture-federal-sources.mjs';
const [original,output]=process.argv.slice(2);await mkdir(output,{recursive:true});
const current=JSON.parse(await readFile(join(original,'manifest.json'),'utf8')).records.find(x=>x.id==='DIRECTIVE_ADM');
const now=await readFile(join(original,current.filename));if(digest(now)!==current.sourceDigest)throw Error('Preserved directive hash mismatch');
const text=now.toString('utf8');
const match=text.match(/href=["']([^"']*doc-eng\.aspx\?id=32746)["'][^>]*>[^<]*2023-04-24/);
if(!match&&!text.includes('doc-eng.aspx?id=32746'))throw Error('Archived version link absent from current publication');
const records=[];
for(const locale of ['en','fr']){
 const id='DIRECTIVE_ADM_ARCHIVE_2023_'+locale.toUpperCase(),url='https://www.tbs-sct.canada.ca/pol/doc-'+(locale==='en'?'eng':'fra')+'.aspx?id=32746';
 try{
  const {bytes,record}=await captureSource({id,url,kind:'DIRECTIVE_REQUIREMENT'});const content=bytes.toString('utf8');
  if(!content.includes('id="cla5.1"')||!content.includes('id="cla6.1.1"')||!(/2023|2024/.test(content)))throw Error('Archived directive content not verified; reject successful error page');
  const filename=id+'.html';await writeFile(join(output,filename),bytes);records.push({...record,locale,filename,status:'CAPTURED_ARCHIVED_PUBLICATION'});
 }catch(e){records.push({id,locale,url,status:'FAILED',error:String(e.message).slice(0,180)})}
}
await writeFile(join(output,'manifest.json'),JSON.stringify({currentLinkVerified:true,records},null,2)+'\n');console.log(JSON.stringify({archived:records.map(r=>({locale:r.locale,status:r.status,digest:r.sourceDigest,error:r.error}))}));
