(()=>{'use strict';
const $=id=>document.getElementById(id),fr=document.documentElement.lang==='fr-CA';
const t=fr?{loading:'Chargement du scénario publié…',error:'Scénario temporairement indisponible. Ouvrez la console ou réessayez.',ready:'Scénario synthétique chargé depuis le moteur AEGIS.',copied:'Copié',copyFail:'Sélectionnez et copiez le point d’accès.',policy:'Versions de politique comparées',systems:'Systèmes touchés',replay:'Évaluations historiques réexécutées',receipt:'Empreinte reproductible du résultat',clauses:'clauses modifiées',changed:'constats techniques modifiés',unaffected:'systèmes non touchés',hash:'Résultat technique synthétique, non validé indépendamment.'}:{loading:'Loading the published scenario…',error:'Scenario temporarily unavailable. Open the console or try again.',ready:'Synthetic scenario loaded from the AEGIS engine.',copied:'Copied',copyFail:'Select and copy the endpoint.',policy:'Policy versions compared',systems:'Affected systems',replay:'Historical evaluations replayed',receipt:'Reproducible result hash',clauses:'changed clauses',changed:'changed technical findings',unaffected:'unaffected systems',hash:'Synthetic technical result, not independently validated.'};
let data=null,step=0;
const set=(id,v)=>{$(id).textContent=String(v??'—')};
function render(){if(!data)return;const s=data.summary;const stages=[
[t.policy,data.sourceVersions.before+' → '+data.sourceVersions.after,s.changedClauses+' '+t.clauses,'policy'],
[t.systems,data.affectedSystemIds.join(', ')||'—',data.unaffectedSystemIds.length+' '+t.unaffected,'systems'],
[t.replay,s.historicalAssessmentsReexecuted,s.changedTechnicalFindings+' '+t.changed,'evaluation'],
[t.receipt,data.receiptHash.slice(0,16)+'…',t.hash,'evidence']];
const row=stages[step];set('preview-label',row[0]);set('preview-value',row[1]);set('preview-detail',row[2]);$('preview-link').href='/tour#'+row[3];
document.querySelectorAll('[data-step]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.step)===step)));}
document.querySelectorAll('[data-step]').forEach(b=>b.addEventListener('click',()=>{step=Number(b.dataset.step);render()}));
const endpoint=new URL('/api/public/demo',location.origin).href;set('agent-endpoint',endpoint);
$('copy-endpoint').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(endpoint);set('copy-status',t.copied)}catch{set('copy-status',t.copyFail)}});
async function load(){try{const r=await fetch('/api/public/demo',{credentials:'omit',headers:{Accept:'application/json'},cache:'no-store'});if(!r.ok)throw Error('HTTP');const p=await r.json();if(p.synthetic!==true||p.evidenceCredited!==false||p.readOnly!==true||p.result?.kind!=='integrated-ai-assurance-simulation')throw Error('unexpected envelope');const d=p.result,s=d.summary;if(!d.sourceVersions||!Array.isArray(d.affectedSystemIds)||!Array.isArray(d.unaffectedSystemIds)||typeof d.receiptHash!=='string'||!s)throw Error('unexpected result');const vals=[s.changedClauses,s.affectedSystems,s.historicalAssessmentsReexecuted,s.changedTechnicalFindings];if(vals.some(v=>!Number.isInteger(v)||v<0))throw Error('invalid metrics');data=d;vals.forEach((v,i)=>set('metric-'+i,v));set('receipt-hash',d.receiptHash);set('preview-status',t.ready);render()}catch{set('preview-label',t.error);set('preview-status',t.error)}}
load();
})();