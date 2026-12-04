import {readFile,writeFile} from 'node:fs/promises';import {captureGitHubEvidence,normalizeGitHubRun,assessOperationalChange,exportOperationalProv} from '../assurance/github-operational-evidence.mjs';
const [configPath,outputPath]=process.argv.slice(2);if(!configPath||!outputPath)throw Error('Private configuration and output path required');const c=JSON.parse(await readFile(configPath,'utf8'));
let observations,acquisition;
if(c.capturedResponses){observations=c.capturedResponses.map(r=>normalizeGitHubRun(r.system,r.repository,r.run,r.jobs));acquisition='AUTHORIZED_CONNECTOR_CAPTURE_REPLAY'}else{observations=await captureGitHubEvidence(c.specs,{token:process.env.AEGIS_GITHUB_READ_TOKEN,allowRepositories:c.allowRepositories});acquisition='LIVE_GITHUB_REST_READ'};
const assessment=assessOperationalChange({before:c.before,after:c.after,observations,asOf:c.asOf});
const report={classification:'PRIVATE_INTERNAL',acquisition,observations,assessment,provenance:exportOperationalProv(assessment)};
await writeFile(outputPath,JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log(JSON.stringify({observations:observations.length,systems:assessment.systems.length,changed:assessment.results.filter(x=>x.changed).length,findings:Object.fromEntries(['MET','PARTIALLY_MET','NOT_MET','NOT_APPLICABLE','UNABLE_TO_DETERMINE'].map(k=>[k,assessment.results.filter(x=>x.after.finding===k).length])),receiptHash:assessment.receiptHash,acquisition}));
