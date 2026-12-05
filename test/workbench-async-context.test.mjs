import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source=await readFile(new URL('../public/workbench.js',import.meta.url),'utf8');
const extract=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+a.length));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
function harness(){
 const nodes=new Map(),errors=[],calls=[],downloads=[];
 const el=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',disabled:false});return nodes.get(id)};
 const pending=deferred();
 const A={id:'a'},B={id:'b'},ra={receiptHash:'a'},rb={receiptHash:'b'};
 const c={fixture:A,result:ra,caseEntry:{receiptHash:'a'},activeScenarioId:'a',publicPreview:false,
 history:{cases:[],events:[]},el,t:x=>x,fail:x=>errors.push(x),clearError(){},renderReview(){},renderReport(){},
 json:(path,opts)=>{calls.push({path,opts});return opts?pending.promise:Promise.resolve({cases:[{receiptHash:'a'},{receiptHash:'b'}],events:[]})},
 api:()=>pending.promise,document:{createElement:()=>({click:()=>downloads.push(true),remove(){}}),body:{append(){}}},
 URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout(){}};
 const fn=runInNewContext(extract('let historyRequest=','async function runAssessment(){')+
 extract('async function recordCase(){','async function validateInteroperability(){')+
 '\n({recordCase,saveReview,downloadReport,refreshCases})',c);
 function switchContext(){c.fixture=B;c.result=rb;c.caseEntry={receiptHash:'b'};c.activeScenarioId='b';el('reason').value='new case';el('flow-status').textContent='new context'}
 return {c,fn,pending,el,errors,calls,downloads,switchContext};
}

test('late case creation cannot bind the previous receipt or status to the selected scenario',async()=>{
 const h=harness();const p=h.fn.recordCase();h.switchContext();
 h.pending.resolve({evidenceCredited:false,case:{receiptHash:'a'}});
 await p;
 assert.equal(h.c.caseEntry.receiptHash,'b');
 assert.equal(h.el('flow-status').textContent,'new context');
 assert.deepEqual(h.errors,[]);
 assert.equal(JSON.parse(h.calls[0].opts.body).input.id,'a');
});
test('late review preserves new scenario draft and status',async()=>{
 const h=harness();h.el('reason').value='original';const p=h.fn.saveReview({preventDefault(){}});
 h.switchContext();h.pending.resolve({independentReviewer:false,event:{caseReceiptHash:'a'}});
 await p;
 assert.equal(h.el('reason').value,'new case');
 assert.equal(h.el('flow-status').textContent,'new context');
 assert.equal(JSON.parse(h.calls[0].opts.body).caseReceiptHash,'a');
 assert.deepEqual(h.errors,[]);
});
test('report resolved after scenario change cannot trigger a misleading download',async()=>{
 const h=harness();const p=h.fn.downloadReport('en');h.switchContext();
 h.pending.resolve({ok:true,headers:{get:()=> 'text/html'},blob:async()=>({})});
 await p;assert.equal(h.downloads.length,0);assert.deepEqual(h.errors,[]);
 assert.equal(h.el('flow-status').textContent,'new context');
});
test('same-context report still downloads',async()=>{
 const h=harness();const p=h.fn.downloadReport('fr');
 h.pending.resolve({ok:true,headers:{get:()=> 'text/html'},blob:async()=>({})});
 await p;assert.equal(h.downloads.length,1);assert.equal(h.el('flow-status').textContent,'reportReady');
});
test('stale history response cannot overwrite more recent history',async()=>{
 const h=harness(),old=deferred(),fresh=deferred();let n=0;
 h.c.json=()=>++n===1?old.promise:fresh.promise;
 const first=h.fn.refreshCases(),second=h.fn.refreshCases();
 fresh.resolve({cases:[{receiptHash:'a',caseId:'new'}],events:[]});await second;
 old.resolve({cases:[{receiptHash:'a',caseId:'old'}],events:[]});await first;
 assert.equal(h.c.caseEntry.caseId,'new');
});
