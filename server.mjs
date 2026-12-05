import http from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createSessionRegistry} from './security/auth.mjs';
import {openPersistence} from './security/persistence.mjs';
import {verifyReviewJournal} from './assurance/review-journal.mjs';
import {qualifyProduction} from './security/production-qualification.mjs';
import {createMigrationExport} from './security/migration-export.mjs';
import {createAegisHandler} from './app.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const dataDir=process.env.DATA_DIR||path.join(root,'data');
const admin=process.env.ADMIN_PASSWORD,key=process.env.SESSION_SECRET;
if(!admin||admin.length<12||!key||key.length<32){console.error('ADMIN_PASSWORD (>=12 chars) and SESSION_SECRET (>=32 chars) required.');process.exit(1)}
const port=Number(process.env.PORT||3000);
let trustedReviewerKeys=[];
if(process.env.AEGIS_TRUSTED_REVIEW_KEYS_JSON){try{trustedReviewerKeys=JSON.parse(process.env.AEGIS_TRUSTED_REVIEW_KEYS_JSON);if(!Array.isArray(trustedReviewerKeys)||trustedReviewerKeys.length>30)throw Error('invalid trusted keys')}catch{console.error('AEGIS_TRUSTED_REVIEW_KEYS_JSON must be a valid, bounded array');process.exit(1)}}
await mkdir(dataDir,{recursive:true,mode:0o700});
const authSessions=await createSessionRegistry({dir:dataDir,secret:key,adminPassword:admin});
const persistence=openPersistence(dataDir);
async function legacy(name,file,validate){if(persistence.read('internal',name)!==null)return null;try{const data=JSON.parse(await readFile(path.join(dataDir,file),'utf8'));validate(data);return data}catch(e){if(e.code!=='ENOENT')throw e;return null}}
const legacyState=await legacy('state','aegis-isc.json',s=>{if(!s||s.schema!==1)throw Error('Unknown store schema')});
const legacyJournal=await legacy('journal','aegis-assurance-reviews.json',verifyReviewJournal);
const readAsset=(name,encoding)=>readFile(path.join(root,name==='vendor/tabler.min.css'?'node_modules/@tabler/core/dist/css/tabler.min.css':name.startsWith('ops/')?name:'public/'+name),encoding);
const handler=createAegisHandler({admin,key,persistence,authSessions,legacyState,legacyJournal,trustedReviewerKeys,readAsset});
const writeFenced=process.env.AEGIS_MIGRATION_READ_ONLY==='1';
const migration=createMigrationExport({persistence,writeFenced});
const server=http.createServer(async(req,res)=>{
 if(await migration(req,res))return;
 // Only use this source-side fence during an explicitly authorized cutover.
 // All mutable API paths (including login, review, provisioning, purge) stop.
 // Read-only public MCP remains available and rejects all write tools itself.
 if(writeFenced&&!['GET','HEAD','OPTIONS'].includes(req.method)&&new URL(req.url,'http://localhost').pathname!=='/mcp'){
  res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store','Retry-After':'60'});
  return res.end(JSON.stringify({error:'AEGIS migration in progress; source writes temporarily unavailable.'}));
 }
 return handler(req,res);
});
server.listen(port,'0.0.0.0',()=>{
 console.log(`AEGIS ISC listening on :${port}`);
 if(!writeFenced&&(process.env.RAILWAY_ENVIRONMENT_ID||process.env.AEGIS_QUALIFY_ON_START==='1')){
  qualifyProduction({port,admin,persistence,dataDir}).then(result=>console.log('AEGIS_PRODUCTION_QUALIFICATION '+JSON.stringify(result))).catch(()=>console.log('AEGIS_PRODUCTION_QUALIFICATION '+JSON.stringify({status:'FAIL',failedStep:'qualification-exception'})));
 }
});