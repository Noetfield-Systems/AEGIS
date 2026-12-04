import test from 'node:test';import assert from 'node:assert/strict';
import {parseCsv,evaluateRegister} from '../scripts/evaluate-federal-register.mjs';
import {digest} from '../scripts/capture-federal-sources.mjs';
test('CSV quotes, embedded newlines, BOM, empty cells and row width are handled',()=>{
 const b=Buffer.from('\uFEFFid,name\r\n1,"a,b"\r\n2,"line\nnext"\r\n3,\r\n3,\r\ninvalid\r\n');
 const a=evaluateRegister(b,digest(b));assert.equal(a.rows,5);assert.equal(a.validRows,4);assert.equal(a.malformedRows,1);assert.equal(a.exactDuplicateRows,1);assert.equal(a.fields[1].missing,2);assert.deepEqual(a,evaluateRegister(b,digest(b)));assert.equal(a.iscEvidenceCredited,false);
});
test('invalid or changed inputs fail closed',()=>{assert.throws(()=>parseCsv('a,b\n1,"bad'),/Unclosed/);assert.throws(()=>evaluateRegister(Buffer.from('a,b\n1,2'), 'sha256:'+'0'.repeat(64)),/digest/);});
test('duplicates across native chunk boundary count globally',()=>{const b=Buffer.from('id,name\n'+Array.from({length:501},(_,i)=>i===500?'0,x':i+',x').join('\n'));const a=evaluateRegister(b,digest(b));assert.equal(a.exactDuplicateRows,1);assert.equal(a.validRows,501);assert.equal(a.chunkReceipts.length,2);});
