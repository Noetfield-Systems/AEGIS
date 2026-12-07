(()=>{'use strict';
const $=id=>document.getElementById(id),fr=document.documentElement.lang==='fr-CA';
if(!$('preview'))return;
const t=fr?{loading:'Chargement du scénario publié…',error:'Scénario temporairement indisponible. Ouvrez la console ou réessayez.',ready:'Scénario fictif publié chargé (précalculé sur le site public).',copied:'Copié',copyFail:'Sélectionnez et copiez le point d’accès.',policy:'Versions de politique comparées',systems:'Systèmes touchés',replay:'Évaluations historiques réexécutées',receipt:'Empreinte reproductible du résultat',clauses:'clauses modifiées',changed:'constats techniques modifiés',unaffected:'systèmes non touchés',hash:'Résultat technique synthétique, non validé indépendamment.'}:{loading:'Loading the published scenario…',error:'Scenario temporarily unavailable. Open the console or try again.',ready:'Published synthetic scenario loaded (precomputed on the public edge).',copied:'Copied',copyFail:'Select and copy the endpoint.',policy:'Policy versions compared',systems:'Affected systems',replay:'Historical evaluations replayed',receipt:'Reproducible result hash',clauses:'changed clauses',changed:'changed technical findings',unaffected:'unaffected systems',hash:'Synthetic technical result, not independently validated.'};
let data=null,step=0;
const set=(id,v)=>{$(id).textContent=String(v??'—')};
function render(){if(!data)return;const s=data.summary;const stages=[
[t.policy,data.sourceVersions.before+' → '+data.sourceVersions.after,s.changedClauses+' '+t.clauses,'policy'],
[t.systems,data.affectedSystemIds.join(', ')||'—',data.unaffectedSystemIds.length+' '+t.unaffected,'systems'],
[t.replay,s.historicalAssessmentsReexecuted,s.changedTechnicalFindings+' '+t.changed,'evaluation'],
[t.receipt,data.receiptHash.slice(0,16)+'…',t.hash,'evidence']];
const row=stages[step];set('preview-label',row[0]);set('preview-value',row[1]);set('preview-detail',row[2]);$('preview-link').href='/tour#'+row[3];
document.querySelectorAll('[data-step]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.step)===step)));document.querySelectorAll('[data-graph-step]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.graphStep)===step)));}
document.querySelectorAll('[data-graph-step]').forEach(b=>b.addEventListener('click',()=>{step=Number(b.dataset.graphStep);render()}));
document.querySelectorAll('[data-step]').forEach(b=>b.addEventListener('click',()=>{step=Number(b.dataset.step);render()}));
const mcp=new URL('/mcp',location.origin).href;set('mcp-endpoint',mcp);$('copy-mcp').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(mcp);set('mcp-status',t.copied)}catch{set('mcp-status',t.copyFail)}});
const endpoint=new URL('/api/public/demo',location.origin).href;set('agent-endpoint',endpoint);
$('copy-endpoint').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(endpoint);set('copy-status',t.copied)}catch{set('copy-status',t.copyFail)}});
async function load(){try{const r=await fetch('/api/public/demo',{credentials:'omit',headers:{Accept:'application/json'},cache:'no-store'});if(!r.ok)throw Error('HTTP');const p=await r.json();if(p.synthetic!==true||p.evidenceCredited!==false||p.readOnly!==true||p.result?.kind!=='integrated-ai-assurance-simulation')throw Error('unexpected envelope');const d=p.result,s=d.summary;if(!d.sourceVersions||!Array.isArray(d.affectedSystemIds)||!Array.isArray(d.unaffectedSystemIds)||typeof d.receiptHash!=='string'||!s)throw Error('unexpected result');const vals=[s.changedClauses,s.affectedSystems,s.historicalAssessmentsReexecuted,s.changedTechnicalFindings];if(vals.some(v=>!Number.isInteger(v)||v<0))throw Error('invalid metrics');data=d;[s.changedClauses,s.affectedSystems,s.historicalAssessmentsReexecuted,d.receiptHash.slice(0,8)+'…'].forEach((v,i)=>set('graph-'+i,v));vals.forEach((v,i)=>set('metric-'+i,v));set('receipt-hash',d.receiptHash);set('preview-status',t.ready);render()}catch{set('preview-label',t.error);set('preview-status',t.error)}}
load();
})();

/* Scientific register: public manifest only; preserve negative results and unknowns. */
(()=>{'use strict';
const $=id=>document.getElementById(id);if(!$('ev-content'))return;
const fr=document.documentElement.lang==='fr-CA',locale=fr?'fr-CA':'en-CA';
const tr=fr?{loading:'Chargement des preuves…',error:'Registre indisponible. Consultez le JSON original ou réessayez.',ready:'Manifeste public chargé. Résultats déclarés par le développeur; aucune certification indépendante.',count:'preuves affichées',empty:'Aucune preuve correspondante.',version:'Version du manifeste',claims:'Preuves répertoriées',trl:'Niveau de maturité autoévalué',unknown:'Non établi',none:'Aucune limite propre à cette entrée; consultez les limites générales.',comparison:'Comparaison mesurée',method:'Méthode',calls:'Appels d’évaluation',time:'Temps médian (ms)',reassess:'Réévaluations',full:'Réévaluation intégrale',incremental:'Référence incrémentale',run:'Exécution source ↗',artifact:'Artefact source ↗',unavailable:'—'}:{loading:'Loading evidence…',error:'Evidence register unavailable. Inspect the original JSON or retry.',ready:'Public manifest loaded. Developer-reported results; not independently certified.',count:'evidence records shown',empty:'No matching evidence.',version:'Manifest version',claims:'Evidence records',trl:'Engineering self-assessed TRL',unknown:'Not established',none:'No claim-specific limitations listed; see overall limitations.',comparison:'Measured comparison',method:'Method',calls:'Evaluator calls',time:'Median elapsed (ms)',reassess:'Reassessments',full:'Full reassessment',incremental:'Incremental reference',run:'Source run ↗',artifact:'Source artifact ↗',unavailable:'—'};
const claimNames={
'bilingual-corpus':['Bilingual federal source corpus','Corpus fédéral bilingue'],
'frozen-federal-qualification':['Frozen federal qualification cases','Cas fédéraux de qualification figés'],
'equivalent-output-q3b':['Equivalent-output comparison (Q3b)','Comparaison à résultats équivalents (Q3b)'],
'source-aware-retrieval':['Source-aware retrieval','Recherche liée aux sources'],
'public-browser':['Public browser journeys','Parcours publics dans le navigateur'],
'runtime-authorization':['Runtime authorization checks','Contrôles d’autorisation du service'],
'multi-event-continuous-assurance':['Continuous assurance across changes','Assurance continue lors des changements'],
'heldout-source-retrieval':['Held-out source retrieval','Recherche sur les sources réservées'],
'authoritative-version-comparison':['Official source version comparison','Comparaison des versions officielles'],
'native-workload-continuous-assurance':['Native evaluation workload','Charge de travail de l’évaluation native'],
'paired-native-workload-grid':['Paired native workload grid','Grille appariée de charges natives'],
'captured-directive-clause-alignment':['Captured Directive clause alignment','Alignement des clauses de la Directive'],
'optimized-native-workload-grid':['Optimized native workload grid','Grille de charges natives optimisées'],
'institutional-remediation-closure':['Institutional remediation closure','Clôture des corrections institutionnelles'],
'mainstream-portable-ml-exchange':['Portable ML model exchange','Échange de modèles ML portables'],
'frozen-practitioner-experiment-readiness':['Practitioner study readiness','Préparation de l’étude auprès des praticiens'],
'evidence-freshness-comparison':['Evidence freshness comparison','Comparaison de la validité des preuves'],
'continuous-lifecycle-recovery':['Continuous lifecycle recovery','Reprise du cycle de vie continu'],
'revision-selective-reuse':['Selective revision reuse','Réutilisation sélective des révisions'],
'named-institutional-workbench-qualification':['Named institutional Workbench','Qualification de l’espace institutionnel nominatif'],
'controlled-directive-diff-qualification':['Controlled Directive difference test','Essai contrôlé des différences de la Directive'],
'semantic-source-retrieval-comparison':['Semantic retrieval comparison','Comparaison de la recherche sémantique']};
const claimTitle=id=>claimNames[id]?.[fr?1:0]||id.replaceAll('-',' ');
let manifest=null,selected=null;
const el=(tag,txt)=>{const node=document.createElement(tag);if(txt!==undefined)node.textContent=String(txt);return node};
function format(v){return typeof v==='number'&&Number.isFinite(v)?v.toLocaleString(locale,{maximumFractionDigits:2}):tr.unavailable}
function link(url,label){try{const u=new URL(url);if(u.protocol!=='https:'||u.hostname!=='github.com'||u.username||u.password)return null;const a=el('a',label);a.href=u.href;a.className='btn ae-outline';return a}catch{return null}}
function listText(node,values){node.replaceChildren(...values.map(v=>el('li',v)))}
function comparison(c){const root=$('ev-comparison');root.replaceChildren();if(!c.arms||Array.isArray(c.arms)||!['aegis','full','incremental'].every(k=>c.arms[k]&&Number.isFinite(c.arms[k].medianMs)))return;
root.append(el('h4',tr.comparison));const table=el('table');table.className='table ae-evidence-table';const head=el('thead'),row=el('tr');for(const v of [tr.method,tr.calls,tr.time,tr.reassess]){const th=el('th',v);th.scope='col';row.append(th)}head.append(row);table.append(head);const body=el('tbody');for(const [k,n] of [['full',tr.full],['incremental',tr.incremental],['aegis','AEGIS']]){const a=c.arms[k],r=el('tr'),th=el('th',n);th.scope='row';r.append(th,...[a.evaluationCalls,a.medianMs,a.reassessments].map(v=>el('td',format(v))));body.append(r)}table.append(body);const wrap=el('div');wrap.className='ae-evidence-tablewrap';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',tr.comparison);wrap.append(table);root.append(wrap);
const mobile=el('div');mobile.className='ae-evidence-comparison-mobile';
for(const [key,name] of [['full',tr.full],['incremental',tr.incremental],['aegis','AEGIS']]){const arm=c.arms[key],row=el('section');row.append(el('h5',name));const dl=el('dl');for(const [label,value] of [[tr.calls,arm.evaluationCalls],[tr.time,arm.medianMs],[tr.reassess,arm.reassessments]]){const d=el('div');d.append(el('dt',label),el('dd',format(value)));dl.append(d)}row.append(dl);mobile.append(row)}root.append(mobile)}
function renderClaim(c){const detail=$('ev-claim-title').closest('article');detail.hidden=!c;if(!c){selected=null;return}selected=c.id;$('ev-claim-title').textContent=claimTitle(c.id);$('ev-claim-id').textContent=c.id;$('ev-scope').textContent=c.scope||tr.unavailable;comparison(c);listText($('ev-limits'),Array.isArray(c.limitations)&&c.limitations.length?c.limitations:[tr.none]);$('ev-links').replaceChildren(...[link(c.run||c.ciRun,tr.run),link(c.artifact,tr.artifact)].filter(Boolean));$('ev-raw').textContent=JSON.stringify(c,null,2);for(const b of $('ev-list').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.claim===selected))}
function renderList(){const term=$('ev-search').value.trim().toLowerCase(),claims=manifest.claims.filter(c=>(c.id+' '+claimTitle(c.id)+' '+c.scope).toLowerCase().includes(term));$('ev-count').textContent=claims.length+' '+tr.count;$('ev-list').replaceChildren();for(const c of claims){const li=el('li'),b=el('button',claimTitle(c.id));b.type='button';b.dataset.claim=c.id;b.addEventListener('click',()=>renderClaim(c));li.append(b);$('ev-list').append(li)}if(!claims.length)$('ev-list').append(el('li',tr.empty));renderClaim(claims.find(c=>c.id===selected)||claims.find(c=>c.id==='multi-event-continuous-assurance')||claims[0])}
async function load(){manifest=null;$('ev-content').hidden=true;$('ev-retry').hidden=true;$('ev-status').textContent=tr.loading;try{const r=await fetch('/technical-evidence-v1.json',{credentials:'omit',cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP');const p=await r.json();if(p.schema!=='aegis.public-technical-evidence.v1'||p.privateEvidenceIncluded!==false||p.governmentApproval!==false||p.independentCertification!==false||!Array.isArray(p.claims)||!p.claims.length||p.claims.some(c=>typeof c.id!=='string'||typeof c.scope!=='string')||new Set(p.claims.map(c=>c.id)).size!==p.claims.length)throw Error('Invalid manifest');manifest=p;const pairs=[[tr.version,p.version],[tr.claims,p.claims.length],[tr.trl,p.maturity?.engineeringSelfAssessment??tr.unknown]];$('ev-summary').replaceChildren(...pairs.map(([label,v])=>{const d=el('div');d.append(el('small',label),el('strong',v));return d}));listText($('ev-global-limits'),Array.isArray(p.limitations)?p.limitations:[]);$('ev-content').hidden=false;renderList();$('ev-status').textContent=tr.ready}catch{$('ev-content').hidden=true;$('ev-retry').hidden=false;$('ev-status').textContent=tr.error}}
$('ev-search').addEventListener('input',()=>{if(manifest)renderList()});$('ev-retry').addEventListener('click',load);load();
})();
