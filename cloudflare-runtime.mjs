import {DurableObject} from 'cloudflare:workers';
import {Readable} from 'node:stream';
import {timingSafeEqual} from 'node:crypto';
import {importLogical,exportLogical} from './security/portable-snapshot.mjs';
import {createPersistence} from './security/persistence-core.mjs';
import {createSessionRegistry,createLoginGuard} from './security/auth.mjs';
import {createAegisHandler} from './app.mjs';
import matrix from './ops/isc-e1-e6-matrix.json' with {type:'json'};
import {integratedFixture} from './fixtures/integrated.mjs';
export function sqliteDriver(storage){
 const sql=storage.sql;
 return {exec:query=>sql.exec(query),prepare:query=>({
  get:(...args)=>sql.exec(query,...args).toArray()[0],
  all:(...args)=>sql.exec(query,...args).toArray(),
  run:(...args)=>{const cursor=sql.exec(query,...args);cursor.toArray();return {changes:cursor.rowsWritten}}
 })};
}
async function dispatch(handler,request){
 const url=new URL(request.url),headers=Object.fromEntries(request.headers);
 headers.host=url.host;headers['x-forwarded-proto']=url.protocol.slice(0,-1);
 // Materialize at most the existing API limit before dispatch. Do not leave
 // a request stream attached when an authorization branch responds early.
 const chunks=[];let size=0;
 if(request.body){const reader=request.body.getReader();try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>160000){await reader.cancel();return Response.json({error:'Request body too large.'},{status:413})}chunks.push(Buffer.from(value))}}finally{reader.releaseLock()}}
 const req=Readable.from(chunks);
 Object.assign(req,{url:url.pathname+url.search,method:request.method,headers,socket:{encrypted:url.protocol==='https:',remoteAddress:request.headers.get('cf-connecting-ip')||'unknown'}});
 let status=200,result,finished=false;const h=new Headers();
 const res={setHeader:(k,v)=>h.set(k,v),writeHead:(s,values={})=>{status=s;for(const [k,v] of Object.entries(values))h.set(k,v)},end:body=>{if(finished)throw Error('Response already sent');finished=true;result=new Response([204,205,304].includes(status)?null:body??null,{status,headers:h})}};
 await handler(req,res);if(!finished)throw Error('No response');return result;
}
export class AegisRuntime extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.env=env;this.handler=null;this.ready=null}
 async initialize(){
  const {ADMIN_PASSWORD:admin,SESSION_SECRET:key}=this.env;
  if(!admin||admin.length<12||!key||key.length<32)throw Error('Private runtime configuration missing');
  let trustedReviewerKeys=[];
  if(this.env.AEGIS_TRUSTED_REVIEW_KEYS_JSON){trustedReviewerKeys=JSON.parse(this.env.AEGIS_TRUSTED_REVIEW_KEYS_JSON);if(!Array.isArray(trustedReviewerKeys)||trustedReviewerKeys.length>30)throw Error('Invalid reviewer keys')}
  const storage=this.ctx.storage,db=sqliteDriver(storage);
  const persistence=createPersistence(db,fn=>storage.transactionSync(fn));
  storage.sql.exec('CREATE TABLE IF NOT EXISTS edge_auth (name TEXT PRIMARY KEY,value TEXT NOT NULL)');
  const kv=name=>({load:()=>{const row=db.prepare('SELECT value FROM edge_auth WHERE name=?').get(name);return row?JSON.parse(row.value):null},save:value=>db.prepare('INSERT INTO edge_auth(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value').run(name,JSON.stringify(value))});
  const authSessions=await createSessionRegistry({secret:key,adminPassword:admin,storage:kv('sessions')});
  const loginGuard=createLoginGuard({secret:key,countStorage:kv('login-guard')});
  const readAsset=async(name,encoding)=>{
   if(name==='ops/isc-e1-e6-matrix.json')return JSON.stringify(matrix);
   const r=await this.env.ASSETS.fetch(new Request('https://assets.invalid/'+name));
   if(!r.ok)throw Error('Asset missing');
   const bytes=Buffer.from(await r.arrayBuffer());return encoding?bytes.toString(encoding):bytes;
  };
  this.handler=createAegisHandler({admin,key,persistence,authSessions,loginGuard,trustedReviewerKeys,readAsset});
 }
 async qualifyImportedSnapshot(expected){
  const steps=[],storage=this.ctx.storage,db=sqliteDriver(storage);
  const hash=()=>storage.transactionSync(()=>exportLogical(db).receiptHash);
  const check=(condition,step)=>{if(!condition)throw Error('Qualification failed: '+step);steps.push(step)};
  if(hash()!==expected)return new Response('Snapshot mismatch',{status:409,headers:{'Cache-Control':'no-store'}});
  if(!this.ready)this.ready=this.ctx.blockConcurrencyWhile(()=>this.initialize());
  await this.ready;
  let cookie=null;
  const call=(path,body,session=null)=>dispatch(this.handler,new Request('https://aegis-private-runtime.internal'+path,{
   method:body===undefined?'GET':'POST',
   headers:{'Content-Type':'application/json','User-Agent':'AEGIS-private-cutover-qualification',...(session?{Cookie:session}:{})},
   ...(body===undefined?{}:{body:JSON.stringify(body)})}));
  try{
   check((await call('/api/state')).status===401,'anonymous-private-denial');
   const login=await call('/api/auth/login',{password:this.env.ADMIN_PASSWORD});
   cookie=login.headers.get('set-cookie')?.split(';')[0];
   check(login.ok&&cookie&&login.headers.get('set-cookie').includes('Secure'),'configured-operator-login');
   const auth=await call('/api/auth/status',undefined,cookie);
   check(auth.ok&&(await auth.json()).authenticated===true,'authenticated-session');
   const state=await call('/api/state',undefined,cookie);
   check(state.ok&&(await state.json()).state?.schema===1,'imported-state-read');
   const input=integratedFixture();
   const native=await call('/api/assurance/run',{mode:'integrated',input},cookie);
   const measured=await native.json();
   check(native.ok&&measured.evidenceCredited===false&&measured.result?.summary?.changedTechnicalFindings===2,'native-evaluation');
   for(const lang of ['en','fr']){
    const report=await call('/api/assurance/report-detail',{input,lang},cookie);
    check(report.ok&&report.headers.get('content-disposition')?.includes('-'+lang+'.html')&&(await report.text()).includes('<html'),'report-'+lang);
   }
   check((await call('/api/auth/logout',{},cookie)).ok,'logout');
   check((await call('/api/state',undefined,cookie)).status===401,'revoked-session-denial');
   cookie=null;
   check(hash()===expected,'portable-snapshot-unchanged');
   return Response.json({status:'PASS',steps,receiptHash:expected,sourceCredentialParity:false,publicRouteVerified:false,independentReviewer:false},{headers:{'Cache-Control':'no-store'}});
  }catch{
   return Response.json({status:'FAIL',steps},{status:503,headers:{'Cache-Control':'no-store'}});
  }finally{if(cookie)try{await call('/api/auth/logout',{},cookie)}catch{}}
 }
 async fetch(request){
  const migrationPath=new URL(request.url).pathname;
  const maintenance=this.env.AEGIS_MIGRATION_MAINTENANCE==='1';
  if(['/__migration/import','/__migration/receipt','/__migration/qualify'].includes(migrationPath)){
   // The qualification request has no input. Drain its bounded body even on
   // authorization/precondition failures, so workerd cannot reset a live object
   // trying to consume a request stream after an early response.
   if(migrationPath==='/__migration/qualify'&&request.body){
    const reader=request.body.getReader();let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();return new Response('Qualification has no input',{status:413})}}}
    finally{reader.releaseLock()}
   }
   const secret=this.env.MIGRATION_SECRET,expected=this.env.EXPECTED_SNAPSHOT_HASH;
   if(!secret||secret.length<32||!expected)return new Response('Not found',{status:404});
   const a=Buffer.from(request.headers.get('authorization')||''),b=Buffer.from('Bearer '+secret);
   if(request.method!==(migrationPath==='/__migration/receipt'?'GET':'POST')||a.length!==b.length||!timingSafeEqual(a,b))return new Response('Unauthorized',{status:401});
   if(migrationPath==='/__migration/receipt'){
    try{
     const storage=this.ctx.storage,db=sqliteDriver(storage);
     const receipt=storage.transactionSync(()=>{
      const table=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='documents'").get();
      if(!table||!db.prepare("SELECT value FROM documents WHERE tenant='internal' AND name='state'").get())return null;
      const snapshot=exportLogical(db);
      if(snapshot.receiptHash!==expected)return {mismatch:true};
      return {receiptHash:snapshot.receiptHash,counts:Object.fromEntries(Object.entries(snapshot.tables).map(([k,v])=>[k,v.length])),operatorSessionsMigrated:false};
     });
     if(!receipt)return new Response('Not initialized',{status:404,headers:{'Cache-Control':'no-store'}});
     if(receipt.mismatch)return new Response('Snapshot mismatch',{status:409,headers:{'Cache-Control':'no-store'}});
     return Response.json(receipt,{headers:{'Cache-Control':'no-store'}});
    }catch{return new Response('Receipt unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
   }
   if(migrationPath==='/__migration/qualify'){
    // Fixed native qualification may run after the exact final import while customer ingress stays fenced.
    try{return await this.qualifyImportedSnapshot(expected)}catch{return new Response('Qualification unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
   }
   const expectedDestinationHash=this.env.EXPECTED_DESTINATION_SNAPSHOT_HASH||null;
   if(expectedDestinationHash&&!maintenance)return new Response('Replacement requires maintenance mode',{status:409,headers:{'Cache-Control':'no-store'}});
   if(this.ready)return new Response('Destination already initialized',{status:409});
   try{
    const input=await request.text();
    if(Buffer.byteLength(input,'utf8')>20000000)return new Response('Snapshot too large for single transfer',{status:413});
    const storage=this.ctx.storage,db=sqliteDriver(storage);
    const outcome=await this.ctx.blockConcurrencyWhile(async()=>{
     // A rejected callback resets the object; expected validation/CAS failures
     // are returned instead, after the synchronous transaction has rolled back.
     if(this.ready)return {status:409};
     try{
      createPersistence(db,fn=>storage.transactionSync(fn));
      return {status:200,receipt:importLogical(db,fn=>storage.transactionSync(fn),JSON.parse(input),expected,{expectedDestinationHash})};
     }catch{return {status:400}}
    });
    if(outcome.status!==200)return new Response('Snapshot rejected',{status:outcome.status,headers:{'Cache-Control':'no-store'}});
    return Response.json(outcome.receipt,{headers:{'Cache-Control':'no-store'}});
   }catch{return new Response('Snapshot rejected',{status:400,headers:{'Cache-Control':'no-store'}})}
  }
  if(maintenance)return new Response('Private runtime migration in progress',{status:503,headers:{'Cache-Control':'no-store','Retry-After':'60'}});
  // During migration, never seed an empty destination because an early request arrived.
  if(this.env.AEGIS_REQUIRE_IMPORT==='1'&&!this.ready){
   try{
    const row=this.ctx.storage.sql.exec("SELECT value FROM documents WHERE tenant='internal' AND name='state'").toArray()[0];
    if(!row)return new Response('Migration not initialized',{status:503,headers:{'Cache-Control':'no-store'}});
   }catch{return new Response('Migration not initialized',{status:503,headers:{'Cache-Control':'no-store'}})}
  }
  try{
   if(!this.ready)this.ready=this.ctx.blockConcurrencyWhile(()=>this.initialize());
   await this.ready;
   return await dispatch(this.handler,request);
  }catch{this.ready=null;return new Response('Private runtime unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
 }
}
export default {fetch(request,env){return env.AEGIS_RUNTIME.getByName('primary').fetch(request)}};
