import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compilePolicyImpact} from '../assurance/policy.mjs';
const data=JSON.parse(readFileSync(process.argv[2],'utf8'));
const results=[];
for(const pair of data.pairs){
  for(const side of ['before','after']){
    const before=pair[side],same=structuredClone(before);
    same.version='controlled-identical';
    const input={sourceId:'DIRECTIVE_ADM',before,after:same,mappings:[],systems:[],workItems:[]};
    const identical=compilePolicyImpact(input);
    assert.equal(identical.changedClauses.length,0);
    const edited=structuredClone(same);
    edited.version='controlled-single-edit';
    edited.clauses[0].text+=' [Constructed test edit; not an official obligation.]';
    // Constructed source hash identifies synthetic input, not an official capture.
    const {contentHash}=await import('../assurance/replay.mjs');
    edited.sourceDigest=contentHash(edited.clauses);
    const one=compilePolicyImpact({...input,after:edited});
    assert.equal(one.changedClauses.length,1);
    assert.equal(one.changedClauses[0].clauseId,before.clauses[0].id);
    assert.equal(one.changedClauses[0].changeType,'MODIFIED');
    results.push({locale:pair.locale,side,sourceDigest:before.sourceDigest,clauses:before.clauses.length,identicalChanges:0,knownEditChanges:1,identicalReceipt:identical.receiptHash,knownEditReceipt:one.receiptHash});
  }
}
assert.equal(results.length,4);
console.log(JSON.stringify(results));
