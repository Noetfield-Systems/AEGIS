/** Four actual public inventory observations from the preserved register capture.
 * Case IDs are laboratory identifiers. Historical assessments and threshold are constructed;
 * no claim about legal applicability or actual government system decisions.
 */
import {contentHash} from '../assurance/replay.mjs';
export const registerDigest='sha256:de0a5d2961fac0fb81c0c552104c21bea2c87a0b9c18ad58e2380199b4bfb313';
export const registerObservations=Object.freeze([
 {id:'2526-ATSSC-SCDATA-002',status:'In development',personal:'Y',notification:'Y'},
 {id:'2526-AAFC-AAC-002',status:'In production',personal:'Y',notification:'Y'},
 {id:'2526-CBSA-ASFC-004',status:'In production',personal:'Y',notification:''},
 {id:'2526-CBSA-ASFC-005',status:'In development',personal:'Y',notification:''}
]);
export function registerRoleFixture(){
 const scenarioId='public-register-tenant-lab-v1',oldControl={id:'C-LAB-METADATA',kind:'data',metric:'missingRate',field:'notification',operator:'<=',threshold:1},newControl={...oldControl,threshold:0};
 const before={version:'lab-v1',controls:[oldControl]},after={version:'lab-v2',controls:[newControl]};
 const old=[{id:'LAB-NOTICE',section:'Metadata-review laboratory',text:'Allow missing notice metadata'}],next=[{...old[0],text:'Flag missing notice metadata for review'}];
 const systems=registerObservations.map((x,i)=>{const data={schema:{notification:'string'},records:[{notification:x.notification}]};return {id:'REGISTER-LAB-'+i,controlIds:[oldControl.id],inputs:{data},evidence:{[oldControl.id]:{status:'VALID',source:registerDigest,fixtureHash:contentHash(data)}}}});
 const workItems=systems.map((x,i)=>({id:'ASSESS-LAB-'+i,systemId:x.id,phase:registerObservations[i].status==='In production'?'COMPLETED':'IN_PROGRESS'}));
 const assessments=systems.flatMap((x,i)=>workItems[i].phase==='COMPLETED'?[{id:workItems[i].id,systemId:x.id,policyVersion:before.version,status:'completed',inputHashes:{data:contentHash(x.inputs.data)},findings:{[oldControl.id]:'MET'}}]:[]);
 const policy={sourceId:'DIRECTIVE_ADM',before:{version:before.version,sourceDigest:contentHash(old),clauses:old},after:{version:after.version,sourceDigest:contentHash(next),clauses:next},mappings:[{...newControl,clauseId:'LAB-NOTICE',mappingStatus:'PROPOSED'}],systems:systems.map(x=>({id:x.id,controlIds:x.controlIds})),workItems};
 return {scenarioId,policy,replay:{scenarioId,before,after,systems,assessments}};
}
