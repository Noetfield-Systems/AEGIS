/** Portable, private, hash-bound SQLite data transfer. No public export API. */
import {contentHash} from '../assurance/replay.mjs';
import {verifyReviewJournal} from '../assurance/review-journal.mjs';
const tables={documents:['tenant','name','value'],principals:['id','tenant','role','token_hash','revoked'],access_audit:['seq','at','actor','tenant','action']};
const order={documents:'tenant,name',principals:'id',access_audit:'seq'};
export function exportLogical(db){
 const body={schema:'aegis.portable-snapshot.v1',tables:Object.fromEntries(Object.entries(tables).map(([name,columns])=>[name,db.prepare('SELECT '+columns.join(',')+' FROM '+name+' ORDER BY '+order[name]).all().map(row=>Object.fromEntries(columns.map(c=>[c,row[c]])))]))};
 return {...body,receiptHash:contentHash(body)};
}
export function importLogical(db,transaction,snapshot,expected,{expectedDestinationHash=null}={}){
 const {receiptHash,...body}=snapshot??{};
 if(!expected||receiptHash!==expected||contentHash(body)!==expected||body.schema!=='aegis.portable-snapshot.v1'||!body.tables)throw Error('Snapshot integrity mismatch');
 if(Object.keys(body.tables).sort().join(',')!==Object.keys(tables).sort().join(','))throw Error('Unexpected snapshot tables');
 for(const [name,columns] of Object.entries(tables)){
  if(!Array.isArray(body.tables[name]))throw Error('Invalid snapshot rows');
  for(const row of body.tables[name]){
   if(!row||Object.keys(row).sort().join(',')!==[...columns].sort().join(','))throw Error('Invalid snapshot columns');
   if(name==='documents'){if(Buffer.byteLength(row.value,'utf8')>1900000)throw Error('Document exceeds destination SQL bound');const value=JSON.parse(row.value);if(row.name==='journal')verifyReviewJournal(value);if(row.tenant==='internal'&&row.name==='state'&&value.schema!==1)throw Error('Unknown state schema')}
   if(name==='principals'&&!/^[a-f0-9]{64}$/.test(row.token_hash))throw Error('Invalid credential hash');
  }
 }
 if(!body.tables.documents.some(r=>r.tenant==='internal'&&r.name==='state')||!body.tables.documents.some(r=>r.tenant==='internal'&&r.name==='journal'))throw Error('Missing internal records');
 return transaction(()=>{
  if(expectedDestinationHash!==null){
   if(!/^sha256:[a-f0-9]{64}$/.test(expectedDestinationHash))throw Error('Invalid destination precondition');
   if(exportLogical(db).receiptHash!==expectedDestinationHash)throw Error('Destination changed since verified snapshot');
   // All portable records, including principal credentials and audit sequence IDs,
   // are replaced atomically only against the exact previously verified snapshot.
   for(const name of Object.keys(tables))db.prepare('DELETE FROM '+name).run();
  }else{
   for(const name of Object.keys(tables))if(db.prepare('SELECT COUNT(*) AS n FROM '+name).get().n!==0)throw Error('Destination must be empty');
  }
  for(const [name,columns] of Object.entries(tables)){
   const put=db.prepare('INSERT INTO '+name+' ('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');
   for(const row of body.tables[name])put.run(...columns.map(c=>row[c]));
  }
  const restored=exportLogical(db);if(restored.receiptHash!==expected)throw Error('Destination readback mismatch');
  return {receiptHash:expected,counts:Object.fromEntries(Object.keys(tables).map(k=>[k,body.tables[k].length])),operatorSessionsMigrated:false};
 });
}
