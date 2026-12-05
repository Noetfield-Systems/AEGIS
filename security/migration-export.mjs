import {createPublicKey,verify} from 'node:crypto';
const issuer='https://token.actions.githubusercontent.com';
const audience='urn:noetfield:aegis:private-migration:v1';
const repo='Noetfield-Systems/sina_founder_os';
const repoId='1449180560';
const workflow=repo+'/.github/workflows/aegis-private-source-export.yml@refs/heads/main';
const hex=/^[a-f0-9]{40}$/;
export function migrationConfig(env=process.env){
 const sha=env.AEGIS_MIGRATION_WORKFLOW_SHA,run=env.AEGIS_MIGRATION_RUN_ID,until=Number(env.AEGIS_MIGRATION_UNTIL);
 if(!hex.test(sha||'')||!/^\d{1,24}$/.test(run||'')||!Number.isSafeInteger(until)||until<=Date.now()||until>Date.now()+7200000)return null;
 return {sha,run,until};
}
export async function authorizeMigration(header,config,{clock=Date.now,keys=async()=>{
 const r=await fetch(issuer+'/.well-known/jwks',{redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('JWKS unavailable');return (await r.json()).keys;
}}={}){
 if(!config||config.until<=clock())return false;
 try{
  const token=String(header||'').match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
  if(!token||token.length>12000)return false;
  const [a,b,c]=token.split('.');
  const h=JSON.parse(Buffer.from(a,'base64url')),p=JSON.parse(Buffer.from(b,'base64url'));
  const now=Math.floor(clock()/1000);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||h.kid.length>200)return false;
  if(p.iss!==issuer||p.aud!==audience||p.repository!==repo||String(p.repository_id)!==repoId||
     p.repository_visibility!=='private'||p.ref!=='refs/heads/main'||p.workflow_ref!==workflow||
     p.workflow_sha!==config.sha||p.sha!==config.sha||String(p.run_id)!==config.run||
     !['push','workflow_dispatch'].includes(p.event_name)||
     !Number.isSafeInteger(p.exp)||!Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.nbf)||
     p.exp<=now||p.nbf>now+30||p.iat>now+30||p.iat<now-600||p.exp-p.iat>600||
     typeof p.jti!=='string'||p.jti.length>250)return false;
  const jwk=(await keys()).find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256'));
  if(!jwk||!verify('RSA-SHA256',Buffer.from(a+'.'+b),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(c,'base64url')))return false;
  return p.jti;
 }catch{return false}
}
export function createMigrationExport({persistence,config=migrationConfig(),authorize=authorizeMigration,sourceFrozen=false}){
 const used=new Set();let inFlight=false;
 return async (req,res)=>{
  if(req.url!=='/__migration/export')return false;
  const respond=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))};
  if(!config||config.until<=Date.now()){respond(404,{error:'Not found'});return true}
  if(req.method!=='POST'){respond(405,{error:'Method not allowed'});return true}
  const jti=await authorize(req.headers.authorization,config);
  if(!jti||used.has(jti)||used.size>=32){respond(401,{error:'Unauthorized'});return true}
  if(inFlight){respond(409,{error:'Export busy'});return true}
  used.add(jti);inFlight=true;
  try{
   const snapshot=persistence.exportPortable();
   const bytes=JSON.stringify(snapshot);
   if(Buffer.byteLength(bytes)>20000000){respond(413,{error:'Snapshot exceeds import bound'});return true}
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-AEGIS-Source-Write-Fence':sourceFrozen?'active':'inactive'});res.end(bytes);
  }catch{respond(503,{error:'Source snapshot unavailable'})}finally{inFlight=false}
  return true;
 };
}
