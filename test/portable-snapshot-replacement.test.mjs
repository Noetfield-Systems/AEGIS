import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createPersistence} from '../security/persistence-core.mjs';
import {exportLogical,importLogical} from '../security/portable-snapshot.mjs';
import {contentHash} from '../assurance/replay.mjs';
import {emptyReviewJournal} from '../assurance/review-journal.mjs';

function setup(){
 const db=new DatabaseSync(':memory:');
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}};
 const store=createPersistence(db,tx);
 return {db,tx,store};
}
test('final migration replaces only a hash-matched destination; preserves credentials and audit',()=>{
 const source=setup(),target=setup();
 try{
  source.store.initialize({schema:1},emptyReviewJournal());
  const a=source.store.provision({userId:'first',tenantId:'tenant-a',role:'analyst'});
  const initial=exportLogical(source.db);
  importLogical(target.db,target.tx,initial,initial.receiptHash);
  source.store.revoke('first');
  const b=source.store.provision({userId:'second',tenantId:'tenant-b',role:'reviewer'});
  const final=exportLogical(source.db);
  assert.throws(()=>importLogical(target.db,target.tx,final,final.receiptHash),/empty/);
  assert.throws(()=>importLogical(target.db,target.tx,final,final.receiptHash,{expectedDestinationHash:final.receiptHash}),/Destination changed/);
  assert.deepEqual(exportLogical(target.db),initial);
  const receipt=importLogical(target.db,target.tx,final,final.receiptHash,{expectedDestinationHash:initial.receiptHash});
  assert.equal(receipt.receiptHash,final.receiptHash);
  assert.deepEqual(exportLogical(target.db),final);
  assert.equal(target.store.authenticate('Bearer '+a.token),null);
  assert.equal(target.store.authenticate('Bearer '+b.token).userId,'second');
  assert.throws(()=>importLogical(target.db,target.tx,final,final.receiptHash,{expectedDestinationHash:initial.receiptHash}),/Destination changed/);
 }finally{source.db.close();target.db.close()}
});
test('failed replacement rolls back deletion and restores prior exact destination',()=>{
 const target=setup();
 try{
  target.store.initialize({schema:1},emptyReviewJournal());
  target.store.provision({userId:'reviewer',tenantId:'tenant-a',role:'reviewer'});
  const original=exportLogical(target.db);
  const {receiptHash,...body}=structuredClone(original);
  body.tables.principals.push(body.tables.principals[0]);
  const bad={...body,receiptHash:contentHash(body)};
  assert.throws(()=>importLogical(target.db,target.tx,bad,bad.receiptHash,{expectedDestinationHash:original.receiptHash}));
  assert.deepEqual(exportLogical(target.db),original);
 }finally{target.db.close()}
});
