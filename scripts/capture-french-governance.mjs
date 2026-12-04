import {captureSource} from './capture-federal-sources.mjs';
import {mkdir,writeFile} from 'node:fs/promises';import {join} from 'node:path';
const base='https://www.canada.ca/fr/gouvernement/systeme/gouvernement-numerique/';
const sources=[
 {id:'DIRECTIVE_ADM',kind:'DIRECTIVE_REQUIREMENT',url:'https://www.tbs-sct.canada.ca/pol/doc-fra.aspx?id=32592'},
 {id:'POLICY_SERVICE_DIGITAL',kind:'POLICY_REQUIREMENT',url:'https://www.tbs-sct.canada.ca/pol/doc-fra.aspx?id=32603'},
 {id:'AI_ETHICS',kind:'GUIDANCE',url:base+'innovations-gouvernementales-numeriques/utilisation-responsable-ai/ethique-responsabilites-matiere-ia.html'},
 {id:'AI_STRATEGY',kind:'GUIDANCE',url:base+'innovations-gouvernementales-numeriques/utilisation-responsable-ai/gc-ai-strategie-apercu.html'},
 {id:'AIA',kind:'GUIDANCE',url:base+'innovations-gouvernementales-numeriques/utilisation-responsable-ai/prise-decisions-automatisee/evaluation-incidence-algorithmique.html'},
 {id:'DADM_AMENDMENTS_2023',kind:'CHANGE_NOTICE',url:base+'politiques-normes/annonces-politique-services-numerique/modifications-directive-prise-decisions-automatisee.html'},
 {id:'DADM_SCOPE_GUIDE',kind:'GUIDANCE',url:base+'innovations-gouvernementales-numeriques/utilisation-responsable-ai/prise-decisions-automatisee/guide-portee-directive-prise-decisions-automatisee.html'}
];const dir=process.argv[2];if(!dir)throw Error('Output directory required');await mkdir(dir,{recursive:true});
const records=[],failures=[];for(const source of sources){try{const {bytes,record}=await captureSource(source);const filename=source.id+'-'+record.sourceDigest.slice(7)+'.bin';await writeFile(join(dir,filename),bytes);records.push({...record,filename,locale:'fr'});}catch(e){failures.push({id:source.id,error:String(e.message).slice(0,200)});}}
await writeFile(join(dir,'manifest.json'),JSON.stringify({records,failures,complete:records.length===sources.length},null,2));console.log(JSON.stringify({captured:records.length,failures}));if(!records.length)process.exitCode=1;
