import path from 'node:path';
import {Readable} from 'node:stream';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {createLoginGuard,createSessionRegistry,csvSafeCell} from './security/auth.mjs';
import {proposeObligation,interpretationStatus} from './assurance/obligations.mjs';
import {appendRemediation,remediationTargets} from './assurance/remediation.mjs';
import {assuranceDimensions} from './assurance/confidence.mjs';
import {appendTemporalObservation,readTemporalAssurance,temporalStreams} from './assurance/tenant-temporal.mjs';
import {appendInterpretationCase,reviewerInbox} from './assurance/review-journal.mjs';
import {seed,evaluate,CRITERIA,GATES,SOURCE,NOTICE,DEADLINE,normalizeEntity,isReviewed} from './model.mjs';
import {runNative} from './assurance/native.mjs';
import {getSourceRegistry} from './assurance/source-registry.mjs';
import {governedFixture} from './fixtures/governed.mjs';
import {integratedFixture} from './fixtures/integrated.mjs';
import {scenarioLibrary} from './fixtures/scenario-library.mjs';
import {impactExperimentFixture} from './fixtures/impact-experiment.mjs';
import {emptyReviewJournal,verifyReviewJournal,appendCase,appendReview,appendSignedReview,renderReviewReport} from './assurance/review-journal.mjs';
import {renderIntegratedReport} from './assurance/integrated-report.mjs';
import {publicMcp} from './assurance/public-mcp.mjs';
import {buildOfficerEvidencePack} from './assurance/officer-pack.mjs';
import {getCandidatePolicyMapping} from './assurance/policy-mapping.mjs';
import {adapterKinds,validateAdapterBatch} from './assurance/interop.mjs';
import {interoperabilitySamples} from './fixtures/interop.mjs';

/** Shared request handler; Node and Worker use the same routes and engine. */
export function createAegisHandler({admin,key,persistence,authSessions,loginGuard=createLoginGuard({secret:key}),legacyState=null,legacyJournal=null,trustedReviewerKeys=[],readAsset}){
let state,reviewJournal,mutex=Promise.resolve(),reviewMutex=Promise.resolve();
({state,journal:reviewJournal}=persistence.initialize(legacyState??seed(),legacyJournal??emptyReviewJournal()));
if(state.schema!==1)throw Error('Unknown transactional store schema');verifyReviewJournal(reviewJournal);
async function safeSave(s){persistence.writeInternal('state',s)}
async function persistJournal(next){persistence.writeInternal('journal',next);reviewJournal=next}
function updateJournal(update){
 const job=reviewMutex.then(async()=>{const x=update(reviewJournal);if(x.journal!==reviewJournal)await persistJournal(x.journal);return x;});
 reviewMutex=job.then(()=>{},()=>{});return job;
}

function eq(a,b){const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&timingSafeEqual(x,y)}
function secure(req){return req.headers['x-forwarded-proto']==='https'||Boolean(req.socket.encrypted)}
function authorized(req){return authSessions.valid(req.headers.cookie)}
function respond(res,status,payload,extra={}){const text=JSON.stringify(payload);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra});res.end(text)}
async function body(req){
 let total=0;const chunks=[];
 for await(const chunk of req){total+=chunk.length;if(total>160_000)throw Object.assign(Error('Request body too large.'),{statusCode:413});chunks.push(chunk);}
 let x;try{x=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}catch{throw Object.assign(Error('Invalid JSON.'),{statusCode:400});}
 if(!x||typeof x!=='object'||Array.isArray(x))throw Object.assign(Error('Invalid request body.'),{statusCode:400});
 return x;
}
function originOkay(req){const o=req.headers.origin;if(!o)return true;try{return new URL(o).host===req.headers.host}catch{return false}}
async function mutate(op,actor='operator'){
 const job=mutex.then(async()=>{const s=structuredClone(state);const before=evaluate(s).score;const info=await op(s);const after=evaluate(s).score;const at=new Date().toISOString();
 s.audit=[...(s.audit||[]),{id:randomUUID(),at,actor,action:info?.action||'update',target:info?.target||'',previousScore:before,nextScore:after}].slice(-1200);
 s.history=[...(s.history||[]),{at,score:after,reason:info?.action||'ویرایش'}].slice(-1000);
 await safeSave(s);state=s;return {state:s,derived:evaluate(s),...info};});
 mutex=job.then(()=>{},()=>{});return job;
}
// Public interactive workbench uses only these fixed synthetic fixtures. No API
// endpoint here accepts arbitrary evaluation inputs or accesses persistent records.
const publicPreviewCases=Object.freeze(scenarioLibrary().map(({id,name,nameFr,description,descriptionFr,synthetic,fixture})=>
 ({id,name,nameFr,description,descriptionFr,synthetic,fixture})));
const publicPreviewResults=new Map(publicPreviewCases.map(s=>[s.id,runNative({mode:'integrated',input:s.fixture})]));
const publicPreviewImpact=runNative({mode:'impact-experiment',input:impactExperimentFixture()});
const publicDemonstration=runNative({mode:'integrated',input:integratedFixture()});
const publicDemoEnvelope=Object.freeze({
 synthetic:true,evidenceCredited:false,readOnly:true,sourcePolicyOfficiallyVerified:false,
 disclaimer:'Synthetic, precomputed first-party demonstration; no government compliance or TRL claim',
 result:{kind:publicDemonstration.kind,scenarioId:publicDemonstration.scenarioId,
  sourceVersions:publicDemonstration.sourceVersions,
  affectedSystemIds:publicDemonstration.affectedSystemIds,
  unaffectedSystemIds:publicDemonstration.unaffectedSystemIds,
  findingsTrace:publicDemonstration.findingsTrace,
  reassessmentQueue:publicDemonstration.reassessmentQueue,
  summary:publicDemonstration.summary,receiptHash:publicDemonstration.receiptHash}
});
const files={'/social-preview.png':'social-preview.png','/social-preview-fr.png':'social-preview-fr.png','/platform':'platform.html','/platform/fr':'platform-fr.html','/institutions':'institutions.html','/institutions/fr':'institutions-fr.html','/research':'research.html','/research/fr':'research-fr.html','/engagement':'engagement.html','/engagement/fr':'engagement-fr.html','/technical-evidence-v1.json':'technical-evidence-v1.json','/product-evidence.json':'product-evidence.json','/privacy':'privacy.html','/privacy/fr':'privacy-fr.html','/terms':'terms.html','/terms/fr':'terms-fr.html','/trust':'trust.html','/trust/fr':'trust-fr.html','/developers':'developers.html','/developers/fr':'developers-fr.html','/openapi.json':'openapi.json','/robots.txt':'robots.txt','/sitemap.xml':'sitemap.xml','/.well-known/security.txt':'security.txt','/commercial':'commercial.html','/commercial/fr':'commercial-fr.html','/commercial.css':'commercial.css','/commercial.js':'commercial.js','/theme.js':'theme.js','/workbench-system.css':'workbench-system.css','/tour-system.css':'tour-system.css','/login-system.css':'login-system.css','/isc-system.css':'isc-system.css','/tabler-icons.svg':'tabler-icons.svg','/':'home.html','/fr':'home-fr.html','/login':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css','/premium.css':'premium.css','/locale.js':'locale.js','/aegis-emblem.svg':'aegis-emblem.svg','/ottawa-silhouette.svg':'ottawa-silhouette.svg','/tour':'tour.html','/tour.html':'tour.html','/tour.css':'tour.css','/tour.js':'tour.js','/workbench':'workbench.html','/workbench.html':'workbench.html','/workbench.css':'workbench.css','/workbench.js':'workbench.js','/workbench/tenant':'tenant-workbench.html','/tenant-workbench.js':'tenant-workbench.js','/tenant-workbench.css':'tenant-workbench.css'};
const types={'.json':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8','.xml':'application/xml; charset=utf-8','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
return async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
 if(secure(req))res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 const url=new URL(req.url,'http://localhost');
 try{
  // Self-host the pinned Tabler 1.5.1 CSS; no third-party CDN or runtime external dependency.
  if(url.pathname==='/vendor/tabler.min.css'&&req.method==='GET'){
   const data=await readAsset('vendor/tabler.min.css');
   res.writeHead(200,{'Content-Type':'text/css; charset=utf-8','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(data);
  }
  if(url.pathname==='/llms.txt'){if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'});return res.end()}res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});return res.end('# AEGIS Decision Assurance\nPublic product: https://aegis.noetfield.com/\nProduct evidence pack: /product-evidence.json\nVersioned technical proof: /technical-evidence-v1.json\nDeveloper guide: /developers\nREST description: /openapi.json\nTrust and limitations: /trust\nInteractive synthetic console: /tour\nPublic synthetic evidence: /api/public/demo\nPublic read-only MCP: /mcp (Streamable HTTP, no credentials)\nNo customer data, write access, government endorsement or independent certification.\n')}
  if(url.pathname==='/mcp'){
   const origin=req.headers.origin;
   if(origin&&!originOkay(req)){res.writeHead(403);return res.end('Forbidden origin')}
   const scheme=secure(req)?'https':'http',headers=new Headers();
   for(const [k,v] of Object.entries(req.headers))if(typeof v==='string')headers.set(k,v);
   const request=new Request(scheme+'://'+req.headers.host+'/mcp',{method:req.method,headers,...(req.method==='POST'?{body:Readable.toWeb(req),duplex:'half'}:{})});
   const response=await publicMcp(request,publicDemoEnvelope);
   res.writeHead(response.status,Object.fromEntries(response.headers));return res.end(Buffer.from(await response.arrayBuffer()));
  }
  if(url.pathname==='/api/health'){return respond(res,200,{ok:true,app:'aegis-isc',version:'1.1.0',persistence:'sqlite-transactional'})}
  if(url.pathname==='/api/auth/status'&&req.method==='GET')
   return respond(res,200,{authenticated:authorized(req),identityMode:'SINGLE_OPERATOR'});
  if(url.pathname==='/api/public/workbench'){
   if(req.method!=='GET')return respond(res,405,{error:'Read-only public preview'},{Allow:'GET'});
   const matrix=JSON.parse(await readAsset('ops/isc-e1-e6-matrix.json','utf8'));
   return respond(res,200,{synthetic:true,evidenceCredited:false,readOnly:true,precomputed:true,
    defaultId:'combined',scenarios:publicPreviewCases,sourceRegistry:getSourceRegistry(),
    iscMatrix:matrix,privateCasesIncluded:false,
    disclaimer:'Fixed synthetic example only, not independent evaluation, legal compliance, customer evidence or a TRL finding.'});
  }
  if(url.pathname==='/api/public/workbench-result'){
   if(req.method!=='GET')return respond(res,405,{error:'Read-only public preview'},{Allow:'GET'});
   const scenarioId=url.searchParams.get('scenario')||'combined',result=publicPreviewResults.get(scenarioId);
   if(!result)return respond(res,400,{error:'Unknown synthetic scenario'});
   return respond(res,200,{synthetic:true,evidenceCredited:false,readOnly:true,precomputed:true,result});
  }
  if(url.pathname==='/api/public/impact-preview'){
   if(req.method!=='GET')return respond(res,405,{error:'Read-only public preview'},{Allow:'GET'});
   return respond(res,200,{synthetic:true,evidenceCredited:false,readOnly:true,precomputed:true,
    referenceLabelsIndependentlyVerified:false,result:publicPreviewImpact});
  }
  if(url.pathname==='/api/public/workbench-report'){
   if(req.method!=='GET')return respond(res,405,{error:'Read-only public preview'},{Allow:'GET'});
   const lang=url.searchParams.get('lang')||'en',scenarioId=url.searchParams.get('scenario')||'combined';
   if(!['en','fr'].includes(lang)||!publicPreviewResults.has(scenarioId))return respond(res,400,{error:'Unknown synthetic report'});
   const html=renderIntegratedReport(publicPreviewResults.get(scenarioId),{lang,generatedAt:'2026-11-19T00:00:00Z'});
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8',
    'Content-Disposition':'attachment; filename="aegis-synthetic-workbench-'+lang+'.html"',
    'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"});
   return res.end(html);
  }

  // Public static showcase serves a fixed, precomputed synthetic scenario only.
  // Never accept public caller inputs or expose policy/review/evidence records here.
  if(url.pathname==='/api/public/demo'){
   if(req.method!=='GET')return respond(res,405,{error:'Method not allowed'},{Allow:'GET'});
   return respond(res,200,publicDemoEnvelope);
  }
  if(url.pathname==='/api/auth/login'&&req.method==='POST'){
   if(!originOkay(req))return respond(res,403,{error:'Invalid request origin.'});
   const actor=loginGuard.keyFor(req.headers.cookie,req.socket.remoteAddress,req.headers['user-agent']);
   if(loginGuard.blocked(actor))return respond(res,429,{error:'Too many login attempts. Try again later.'});
   const p=await body(req);
   if(!eq(p.password,admin)){loginGuard.failed(actor);return respond(res,401,{error:'Invalid passphrase.'})}
   loginGuard.success(actor);
   return respond(res,200,{ok:true},{'Set-Cookie':await authSessions.issue(secure(req))});
  }
  if(url.pathname==='/api/auth/logout'&&req.method==='POST'){
   if(!originOkay(req))return respond(res,403,{error:'Invalid request origin.'});
   await authSessions.revoke(req.headers.cookie);
   return respond(res,200,{ok:true},{'Set-Cookie':'aegis_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+(secure(req)?'; Secure':'')});
  }
  // Named API identities are tenant-bound; they never enter the legacy operator namespace.
  if(url.pathname.startsWith('/api/tenant/')){
   const principal=persistence.authenticate(req.headers.authorization);
   if(!principal)return respond(res,401,{error:'Named tenant credential required.'});
   if(req.method!=='GET'&&!originOkay(req))return respond(res,403,{error:'Invalid request origin.'});
   const allowed=principal.role==='analyst';
   if(url.searchParams.has('tenant')||url.searchParams.has('tenantId'))return respond(res,400,{error:'Tenant is derived only from the credential.'});
   try{
    if(url.pathname==='/api/tenant/retention/export'&&req.method==='GET'){
     if(principal.role!=='reviewer')return respond(res,403,{error:'Reviewer role required'});
     return respond(res,200,persistence.exportRetentionJournal(principal));
    }
    if(url.pathname==='/api/tenant/retention/purge-expired'&&req.method==='POST'){
     if(principal.role!=='reviewer')return respond(res,403,{error:'Reviewer role required'});
     return respond(res,200,persistence.purgeExpiredJournal(principal,await body(req)));
    }
    if(url.pathname==='/api/tenant/interpretations'&&req.method==='POST'){
     if(!allowed)return respond(res,403,{error:'Analyst role required.'});
     const proposal=proposeObligation(await body(req));
     const saved=persistence.updateTenant(principal,emptyReviewJournal,j=>appendInterpretationCase(j,proposal,new Date().toISOString()),['analyst'],'propose-obligation');
     return respond(res,200,{proposal:saved.entry.proposal,created:saved.created});
    }
    if(url.pathname==='/api/tenant/interpretations'&&req.method==='GET'){
     const journal=persistence.journal(principal,emptyReviewJournal);verifyReviewJournal(journal);
     return respond(res,200,interpretationStatus(journal,url.searchParams.get('receipt'),userId=>persistence.activeReviewer(userId,principal.tenantId)));
    }
    if(url.pathname==='/api/tenant/assurance-dimensions'&&req.method==='POST'){
     if(!allowed)return respond(res,403,{error:'Analyst role required.'});
     return respond(res,200,assuranceDimensions(await body(req)));
    }
    if(url.pathname==='/api/tenant/session'&&req.method==='GET')return respond(res,200,{principal,identityMode:'NAMED_SCOPED_API_KEY'});
    if(url.pathname==='/api/tenant/temporal/streams'&&req.method==='GET'){
     return respond(res,200,{streams:temporalStreams(persistence.journal(principal,emptyReviewJournal))});
    }
    if(url.pathname==='/api/tenant/temporal/observations'&&req.method==='POST'){
     if(!allowed)return respond(res,403,{error:'Analyst role required'});
     const payload=await body(req);
     const saved=persistence.updateTenant(principal,emptyReviewJournal,j=>appendTemporalObservation(j,payload,principal,new Date().toISOString()),['analyst'],'record-temporal-observation');
     return respond(res,saved.created?201:200,{created:saved.created,observation:saved.entry});
    }
    if(url.pathname==='/api/tenant/temporal/query'&&req.method==='GET'){
     return respond(res,200,readTemporalAssurance(persistence.journal(principal,emptyReviewJournal),{streamId:url.searchParams.get('streamId'),validOn:url.searchParams.get('validOn'),knownAt:url.searchParams.get('knownAt')}));
    }
    if(url.pathname==='/api/tenant/cases'&&req.method==='GET'){
     const journal=persistence.journal(principal,emptyReviewJournal);verifyReviewJournal(journal);
     return respond(res,200,{cases:journal.cases.filter(c=>c.caseKind!=='TEMPORAL_OBSERVATION'),events:journal.events,
      ...(principal.role==='reviewer'?{reviewerInbox:reviewerInbox(journal)}:{})});
    }
    if(url.pathname==='/api/tenant/case-detail'&&req.method==='GET'){
     const journal=persistence.journal(principal,emptyReviewJournal);verifyReviewJournal(journal);
     const entry=journal.cases.find(c=>c.receiptHash===url.searchParams.get('receipt'));
     if(!entry||entry.caseKind==='TEMPORAL_OBSERVATION')return respond(res,404,{error:'Case not found.'});
     const events=journal.events.filter(e=>e.caseReceiptHash===entry.receiptHash);
     if(!entry.retainedInput)return respond(res,200,{case:entry,events,reconstructed:false});
     const result=runNative({mode:'integrated',input:entry.retainedInput});
     if(result.receiptHash!==entry.receiptHash||result.sourceHash!==entry.sourceHash)return respond(res,409,{error:'Historical engine receipt differs; original case remains unchanged.'});
     return respond(res,200,{case:entry,events,result,reconstructed:true});
    }
    if(url.pathname==='/api/tenant/run'&&req.method==='POST'){if(!allowed)return respond(res,403,{error:'Analyst role required.'});const input=await body(req);return respond(res,200,{evidenceCredited:false,result:runNative(input)});}
    if(url.pathname==='/api/tenant/cases'&&req.method==='POST'){if(!allowed)return respond(res,403,{error:'Analyst role required.'});const p=await body(req);const result=runNative({mode:'integrated',input:p.input});const saved=persistence.updateTenant(principal,emptyReviewJournal,j=>{
      const linked=p.input.interpretationReceipt;
      if(linked!==undefined){
       const status=interpretationStatus(j,linked,userId=>persistence.activeReviewer(userId,principal.tenantId));
       if(status.approvalStatus!=='AUTHORIZED_TECHNICAL_APPROVAL')throw TypeError('Active authorized interpretation required');
       const source=status.proposal.source,policy=p.input.policy;
       if(policy.sourceId!==source.id||policy.after.sourceDigest!==source.digest)throw TypeError('Interpretation source digest mismatch');
       const clause=policy.after.clauses.find(c=>c.section===source.section&&c.text.trim()===source.text);
       if(!clause||!policy.mappings.length||policy.mappings.some(m=>m.clauseId!==clause.id||!status.proposal.candidateControlIds.includes(m.id)))throw TypeError('Interpretation clause and candidate control mismatch');
       // Technical approval is not a legal determination or approval of caller-selected metric thresholds.
      }
      const recorded=appendCase(j,result,new Date().toISOString(),linked,linked===undefined?undefined:remediationTargets(result,p.input),p.retainInput===true?p.input:undefined);
      if(p.retainInput===true&&Buffer.byteLength(JSON.stringify(recorded.journal),'utf8')>1600000)throw TypeError('Tenant journal capacity reached; use the existing authorized retention workflow.');
      return recorded;
     },['analyst'],'record-case');return respond(res,200,{created:saved.created,case:saved.entry,result,evidenceCredited:false});}
    if(url.pathname==='/api/tenant/remediations'&&req.method==='GET'){
     const journal=persistence.journal(principal,emptyReviewJournal);verifyReviewJournal(journal);
     return respond(res,200,{cases:journal.cases.filter(c=>c.remediationTargets?.length).map(c=>({receiptHash:c.receiptHash,targets:c.remediationTargets})),events:journal.events.filter(e=>e.scope==='TECHNICAL_REMEDIATION')});
    }
    if(url.pathname==='/api/tenant/remediations'&&req.method==='POST'){
     if(!['analyst','reviewer'].includes(principal.role))return respond(res,403,{error:'Analyst or reviewer role required'});
     const p=await body(req);
     const saved=persistence.updateTenant(principal,emptyReviewJournal,j=>appendRemediation(j,p,principal,new Date().toISOString(),{activeAnalyst:id=>persistence.activeAnalyst(id,principal.tenantId),activeInterpretation:receipt=>interpretationStatus(j,receipt,id=>persistence.activeReviewer(id,principal.tenantId)).approvalStatus==='AUTHORIZED_TECHNICAL_APPROVAL'}),['analyst','reviewer'],'remediation-event');
     return respond(res,200,{event:saved.event,legalApplicability:'UNDETERMINED'});
    }
    if(url.pathname==='/api/tenant/report-detail'&&req.method==='POST'){
     const payload=await body(req),lang=payload.lang??'en';
     if(!['en','fr'].includes(lang))throw TypeError('Only en and fr are available');
     const journal=persistence.journal(principal,emptyReviewJournal);verifyReviewJournal(journal);
     const retained=payload.receipt===undefined?null:journal.cases.find(c=>c.receiptHash===payload.receipt);
     if(payload.receipt!==undefined&&(!retained?.retainedInput||payload.input!==undefined))throw TypeError('Recorded case with retained input required');
     const result=runNative({mode:'integrated',input:retained?retained.retainedInput:payload.input});
     if(retained&&result.receiptHash!==retained.receiptHash)throw TypeError('Historical engine receipt differs; original case remains unchanged.');
     const entry=journal.cases.find(c=>c.receiptHash===result.receiptHash);
     if(!entry)throw TypeError('Recorded tenant case required');
     const review=journal.events.filter(e=>e.caseReceiptHash===result.receiptHash&&e.scope!=='TECHNICAL_REMEDIATION').at(-1)??null;
     const remediations=journal.events.filter(e=>e.caseReceiptHash===result.receiptHash&&e.scope==='TECHNICAL_REMEDIATION');
     const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
     const history=remediations.length?'<section><h2>'+(lang==='fr'?'Historique des corrections techniques':'Technical remediation history')+'</h2><ul>'+remediations.map(e=>'<li>'+esc(e.action)+' / '+esc(e.status)+' — '+esc(e.actorUserId)+' — <code>'+esc(e.eventHash)+'</code></li>').join('')+'</ul></section>':'';
     const html=renderIntegratedReport(result,{lang,review,generatedAt:entry.createdAt}).replace('</main>',history+'</main>');
     res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="aegis-tenant-technical-'+lang+'.html"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});
     return res.end(html);
    }
    if(url.pathname==='/api/tenant/reviews'&&req.method==='POST'){if(principal.role!=='reviewer')return respond(res,403,{error:'Reviewer role required.'});const p=await body(req);const saved=persistence.updateTenant(principal,emptyReviewJournal,j=>appendReview(j,{...p,reviewerDisplayName:principal.userId},{userId:principal.userId,role:'reviewer'},new Date().toISOString()),['reviewer'],'review-case');return respond(res,200,{event:saved.event,independentReviewer:false});}
    return respond(res,404,{error:'Unknown tenant route.'});
   }catch(e){if(e instanceof TypeError||e instanceof RangeError)return respond(res,400,{error:e.message});throw e;}
  }
  if(url.pathname.startsWith('/api/')){
   if(!authorized(req))return respond(res,401,{error:'Private session required.'});
   if(req.method!=='GET'&&!originOkay(req))return respond(res,403,{error:'Invalid request origin.'});
   if(url.pathname==='/api/admin/retention'&&req.method==='POST'){try{return respond(res,200,persistence.configureRetention(await body(req)))}catch(e){if(e instanceof TypeError)return respond(res,400,{error:e.message});throw e;}}
   if(url.pathname==='/api/admin/principals'&&req.method==='POST'){try{return respond(res,201,persistence.provision(await body(req)))}catch(e){if(e instanceof TypeError)return respond(res,400,{error:e.message});throw e;}}
   if(url.pathname==='/api/admin/principals/revoke'&&req.method==='POST'){try{return respond(res,200,{revoked:persistence.revoke((await body(req)).userId)})}catch(e){if(e instanceof TypeError)return respond(res,400,{error:e.message});throw e;}}
   // Experimental assurance lab: authenticated, stateless, read-only, never credits ISC points.
   if(url.pathname==='/api/assurance/run'&&req.method==='POST'){
    try{
     const request=await body(req);
     const result=runNative(request,{trustedReviewerKeys});
     return respond(res,200,{status:'EXPERIMENTAL_ONLY',evidenceCredited:false,result});
    }catch(error){
     if(error instanceof TypeError)return respond(res,400,{error:error.message});
     throw error;
    }
   }

   // Experimental assurance case registry is distinct from the ISC readiness score/evidence store.
   // Only a single local administrator identity exists. Reviewer display names are not verified.
   // Read-only evidence acceptance matrix; this is the self-assessed project document.
   if(url.pathname==='/api/assurance/adapters'&&req.method==='GET')
    return respond(res,200,{schemaVersion:'1.0',adapters:adapterKinds,liveExternalConnectionsVerified:0,
      independentConformanceAttested:false,contractValidationAvailable:true});
   if(url.pathname==='/api/assurance/adapters/examples'&&req.method==='GET')
    return respond(res,200,{synthetic:true,records:interoperabilitySamples});
   if(url.pathname==='/api/assurance/adapters/validate'&&req.method==='POST'){
    try{return respond(res,200,validateAdapterBatch(await body(req)))}
    catch(err){if(err instanceof TypeError||err instanceof RangeError||err instanceof SyntaxError)
      return respond(res,400,{error:err.message});throw err;}
   }
   if(url.pathname==='/api/assurance/policy-mapping'&&req.method==='GET')
    return respond(res,200,getCandidatePolicyMapping());
   if(url.pathname==='/api/assurance/isc-matrix'&&req.method==='GET'){
    const raw=await readAsset('ops/isc-e1-e6-matrix.json','utf8');
    return respond(res,200,JSON.parse(raw));
   }
   if(url.pathname==='/api/assurance/officer-pack'&&req.method==='GET'){
    const matrix=JSON.parse(await readAsset('ops/isc-e1-e6-matrix.json','utf8'));
    return respond(res,200,buildOfficerEvidencePack(matrix));
   }
   // Recompute the bounded native result for a print-ready, separately credited-zero
   // report. The report only includes measurement lineage; it never archives raw input.
   if(url.pathname==='/api/assurance/report-detail'&&req.method==='POST'){
    try{
     const payload=await body(req),lang=payload.lang||'en';
     if(!['en','fr'].includes(lang))return respond(res,400,{error:'Only en and fr are available'});
     const result=runNative({mode:'integrated',input:payload.input});
     verifyReviewJournal(reviewJournal);
     const recorded=reviewJournal.cases.some(c=>c.receiptHash===result.receiptHash);
     const review=recorded?reviewJournal.events.filter(e=>e.caseReceiptHash===result.receiptHash).at(-1)??null:null;
     const html=renderIntegratedReport(result,{lang,review,generatedAt:new Date().toISOString()});
     res.writeHead(200,{'Content-Type':'text/html; charset=utf-8',
      'Content-Disposition':'attachment; filename="aegis-assurance-technical-'+lang+'.html"',
      'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}); 
     return res.end(html);
    }catch(err){if(err instanceof TypeError||err instanceof RangeError)return respond(res,400,{error:err.message});throw err;}
   }
   if(url.pathname==='/api/assurance/sources'&&req.method==='GET')
    return respond(res,200,getSourceRegistry());
   if(url.pathname==='/api/assurance/governed-demo'&&req.method==='GET')
    return respond(res,200,{synthetic:true,fixture:governedFixture()});
   if(url.pathname==='/api/assurance/impact-experiment-demo'&&req.method==='GET')
    return respond(res,200,{synthetic:true,referenceLabelsIndependentlyVerified:false,fixture:impactExperimentFixture()});
   if(url.pathname==='/api/assurance/scenarios'&&req.method==='GET')
    return respond(res,200,{synthetic:true,defaultId:'combined',scenarios:scenarioLibrary()});
   if(url.pathname==='/api/assurance/demo'&&req.method==='GET')
    return respond(res,200,{synthetic:true,fixture:integratedFixture()});
   if(url.pathname==='/api/assurance/cases'&&req.method==='GET'){
    verifyReviewJournal(reviewJournal);
    return respond(res,200,{status:'INTERNAL_EXPERIMENTAL_ONLY',cases:reviewJournal.cases,events:reviewJournal.events,identityMode:'SINGLE_LOCAL_ADMIN'});
   }
   if(url.pathname==='/api/assurance/cases'&&req.method==='POST'){
    try{
     const input=(await body(req)).input;
     const result=runNative({mode:'integrated',input});
     const saved=await updateJournal(j=>appendCase(j,result,new Date().toISOString()));
     return respond(res,200,{status:'EXPERIMENTAL_ONLY',evidenceCredited:false,case:saved.entry,created:saved.created,result});
    }catch(err){if(err instanceof TypeError)return respond(res,400,{error:err.message});throw err;}
   }
   if(url.pathname==='/api/assurance/reviews'&&req.method==='POST'){
    try{
     const payload=await body(req);
     const saved=await updateJournal(j=>appendReview(j,payload,'local-admin',new Date().toISOString()));
     return respond(res,200,{status:'INTERNAL_OPERATOR_REVIEW_ONLY',independentReviewer:false,event:saved.event});
    }catch(err){if(err instanceof TypeError)return respond(res,400,{error:err.message});throw err;}
   }
   // The operator can relay a separately signed technical assessment, without sharing admin credentials.
   // Reviewer scope, signature, age and nonce are verified inside the persistence mutex.
   if(url.pathname==='/api/assurance/reviews/signed'&&req.method==='POST'){
    try{
     const payload=await body(req);
     const saved=await updateJournal(j=>appendSignedReview(j,payload,trustedReviewerKeys,new Date().toISOString()));
     return respond(res,200,{status:'TECHNICAL_REVIEWER_KEY_VERIFIED',independentReviewer:false,evidenceCredited:false,event:saved.event});
    }catch(err){if(err instanceof TypeError)return respond(res,400,{error:err.message});throw err;}
   }
   if(url.pathname==='/api/assurance/report'&&req.method==='GET'){
    try{
     const locale=url.searchParams.get('lang')||'en';
     const html=renderReviewReport(reviewJournal,locale);
     res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="aegis-assurance-internal-'+locale+'.html"'});
     return res.end(html);
    }catch(err){if(err instanceof TypeError)return respond(res,400,{error:err.message});throw err;}
   }
   if(url.pathname==='/api/state'&&req.method==='GET')return respond(res,200,{state,derived:evaluate(state),meta:{criteria:CRITERIA,gates:GATES,source:SOURCE,notice:NOTICE,deadline:DEADLINE}});
   if(url.pathname==='/api/export'&&req.method==='GET'){
    const t=url.searchParams.get('format');if(t==='csv'){
     const csvCell=csvSafeCell;const cols=['id','title','type','status','url','reviewer','observedAt','criteria','tags','claim','limitations'];
     const csv='\uFEFF'+[cols.join(','),...(state.evidence||[]).map(e=>cols.map(k=>csvCell(Array.isArray(e[k])?e[k].join('|'):e[k])).join(','))].join('\r\n');
     res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="aegis-isc-evidence.csv"'});return res.end(csv);
    }
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="aegis-isc-evidence-pack.json"'});return res.end(JSON.stringify({exportedAt:new Date().toISOString(),source:SOURCE,state,derived:evaluate(state)},null,2));
   }
   if(url.pathname==='/api/rating'&&req.method==='POST'){
    const p=await body(req);const c=CRITERIA.find(x=>x.id===p.id);if(!c||!c.options.includes(Number(p.value)))return respond(res,400,{error:'امتیاز خارج از جدول رسمی است.'});
    const r=await mutate(s=>{s.ratings[p.id]=Number(p.value);return {action:'assess-criterion',target:p.id}});return respond(res,200,{state:r.state,derived:r.derived});
   }
   if(url.pathname==='/api/gate'&&req.method==='POST'){
    const p=await body(req);if(!GATES.some(x=>x.id===p.id)||!['unreviewed','passed','failed'].includes(p.value))return respond(res,400,{error:'وضعیت گیت نامعتبر است.'});
    if(p.value==='passed'&&!state.evidence.some(e=>isReviewed(e)&&e.tags?.includes(p.id)))return respond(res,400,{error:'برای PASS ابتدا سند واقعی بازبینی‌شده و مرتبط با این گیت ثبت کنید.'});
    const r=await mutate(s=>{s.gateReviews[p.id]=p.value;return {action:'review-gate',target:p.id}});return respond(res,200,{state:r.state,derived:r.derived});
   }
   if(url.pathname==='/api/record'&&req.method==='POST'){
    const p=await body(req),coll=String(p.collection||'');if(!['evidence','tasks','milestones','people','activities','risks','commercial'].includes(coll))return respond(res,400,{error:'مجموعه نامعتبر است.'});
    const r=await mutate(s=>{const value=normalizeEntity(coll,p.record||{});const i=s[coll].findIndex(x=>x.id===value.id);
     if(coll==='milestones'&&value.status==='done'){
      const model=evaluate(s),proof=(value.linkedEvidence||[]).filter(id=>s.evidence.some(e=>e.id===id&&isReviewed(e)));
      if(!proof.length||model.gateStatuses[value.gate]!=='passed')throw Error('گیت خروج milestone هنوز PASS نشده یا سند بازبینی‌شده ندارد.');
     }
     if(i>=0)s[coll][i]=value;else s[coll].unshift(value);return {action:i>=0?'update-'+coll:'create-'+coll,target:value.id};});
    return respond(res,200,{state:r.state,derived:r.derived});
   }
   if(url.pathname==='/api/delete'&&req.method==='POST'){
    const p=await body(req),coll=String(p.collection||'');if(!['evidence','tasks','people','activities','risks','commercial'].includes(coll))return respond(res,400,{error:'حذف این مجموعه مجاز نیست.'});
    const r=await mutate(s=>{s[coll]=s[coll].filter(x=>x.id!==p.id);return {action:'delete-'+coll,target:p.id}});return respond(res,200,{state:r.state,derived:r.derived});
   }
   return respond(res,404,{error:'API یافت نشد.'});
  }
  if((req.method!=='GET'&&!(req.method==='HEAD'&&['/social-preview.png','/social-preview-fr.png'].includes(url.pathname)))||!files[url.pathname]){res.writeHead(404);return res.end('Not found')}
  const name=files[url.pathname];const data=await readAsset(name);
   const headers={'Content-Type':types[path.extname(name)]};
   if(url.pathname==='/login'||url.pathname==='/index.html')headers['Set-Cookie']=loginGuard.clientCookie(secure(req));
   if(name==='social-preview.png'||name==='social-preview-fr.png'){headers['Cache-Control']='public, max-age=3600';headers['Content-Length']=data.byteLength;}
   res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:data);
 }catch(e){if([400,413].includes(e.statusCode))return respond(res,e.statusCode,{error:e.message});console.error('request failed',e.message);respond(res,/نامعتبر|لازم|الزامی|مجاز|سند|گیت|تاریخ|حجم|خارج|مسئول|عنوان/.test(e.message)?400:500,{error:/نامعتبر|لازم|الزامی|مجاز|سند|گیت|تاریخ|حجم|خارج|مسئول|عنوان/.test(e.message)?e.message:'خطای غیرمنتظره سرور'})}
};
}
