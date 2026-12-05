import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {authorizeMigration,createMigrationExport,migrationConfig} from '../security/migration-export.mjs';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'test-key',alg:'RS256'};
const sha='a'.repeat(40),now=Date.now(),sec=Math.floor(now/1000);
const cfg={sha,run:'9876',until:now+600000};
const base={iss:'https://token.actions.githubusercontent.com',aud:'urn:noetfield:aegis:private-migration:v1',repository:'Noetfield-Systems/sina_founder_os',repository_id:'1449180560',repository_visibility:'private',ref:'refs/heads/main',workflow_ref:'Noetfield-Systems/sina_founder_os/.github/workflows/aegis-private-source-export.yml@refs/heads/main',workflow_sha:sha,sha,run_id:'9876',event_name:'push',exp:sec+300,iat:sec,nbf:sec,jti:'unique-proof'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function token(overrides={},key=privateKey){const s=encode({alg:'RS256',kid:'test-key'})+'.'+encode({...base,...overrides});return 'Bearer '+s+'.'+sign('RSA-SHA256',Buffer.from(s),key).toString('base64url')}
const options={clock:()=>now,keys:async()=>[jwk]};
test('exact signed CI workflow identity only',async()=>{
 assert.equal(await authorizeMigration(token(),cfg,options),'unique-proof');
 for(const overrides of [{repository_id:'1'},{repository_visibility:'public'},{workflow_sha:'b'.repeat(40)},{sha:'b'.repeat(40)},{run_id:'123'},{aud:'other'},{event_name:'pull_request'},{ref:'refs/heads/other'},{exp:sec-1},{nbf:sec+100},{iat:sec-1000}])assert.equal(await authorizeMigration(token(overrides),cfg,options),false);
 const other=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
 assert.equal(await authorizeMigration(token({},other),cfg,options),false);
 assert.equal(await authorizeMigration(token(),{...cfg,until:now-1},options),false);
 assert.equal(migrationConfig({}),null);
});
function response(){return {status:null,headers:null,body:null,writeHead(s,h){this.status=s;this.headers=h},end(b){this.body=b}}}
test('export disabled by default; exact path; no unauthenticated data; replay denied',async()=>{
 let calls=0;const persistence={exportPortable(){calls++;return {schema:'test',receiptHash:'sha256:fixture'}}};
 const disabled=createMigrationExport({persistence,config:null});let r=response();
 assert.equal(await disabled({url:'/__migration/export',method:'POST',headers:{}},r),true);assert.equal(r.status,404);
 const handler=createMigrationExport({persistence,config:cfg,authorize:async(h,c)=>authorizeMigration(h,c,options)});
 assert.equal(await handler({url:'/api/health'},response()),false);
 r=response();await handler({url:'/__migration/export',method:'POST',headers:{}},r);assert.equal(r.status,401);assert.equal(calls,0);
 r=response();await handler({url:'/__migration/export',method:'POST',headers:{authorization:token()}},r);assert.equal(r.status,200);assert.equal(calls,1);assert.match(r.headers['Cache-Control'],/no-store/);
 r=response();await handler({url:'/__migration/export',method:'POST',headers:{authorization:token()}},r);assert.equal(r.status,401);assert.equal(calls,1);
});

 test('only an authorized export attests the configured full source freeze',async()=>{
 for(const sourceFrozen of [false,true]){
  const persistence={exportPortable(){return {schema:'test',receiptHash:'sha256:fixture'}}};
  const handler=createMigrationExport({persistence,config:cfg,authorize:async h=>h==='Bearer proof'?'proof':false,sourceFrozen});
  let r=response();await handler({url:'/__migration/export',method:'POST',headers:{}},r);
  assert.equal(r.status,401);assert.equal(r.headers['X-AEGIS-Source-Write-Fence'],undefined);
  r=response();await handler({url:'/__migration/export',method:'POST',headers:{authorization:'Bearer proof'}},r);
  assert.equal(r.status,200);assert.equal(r.headers['X-AEGIS-Source-Write-Fence'],sourceFrozen?'active':'inactive');
 }
});
