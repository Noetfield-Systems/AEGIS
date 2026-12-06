import test from 'node:test';
import assert from 'node:assert/strict';
import {appendCase,appendReview,emptyReviewJournal,reviewerInbox,verifyReviewJournal} from '../assurance/review-journal.mjs';
import {appendRemediation,remediationTargets} from '../assurance/remediation.mjs';
import {runNative} from '../assurance/native.mjs';
import {contentHash} from '../assurance/replay.mjs';
import {registerRoleFixture} from '../fixtures/register-role-qualification.mjs';

test('reviewer inbox projects initial decisions and distinct latest remediation states without changing history',()=>{
 const input=registerRoleFixture();
 const result=runNative({mode:'integrated',input});
 const at='2026-12-05T20:00:00Z';
 const reviewer={userId:'test-reviewer',role:'reviewer'};
 const analyst={userId:'test-analyst',role:'analyst'};
 const interpretationReceipt=contentHash('authorized interpretation test stand-in');
 const {entry,journal:initial}=appendCase(emptyReviewJournal(),result,at,interpretationReceipt,remediationTargets(result,input),input);
 const {receiptHash}=entry;
 const row=(pendingDecision,pendingClosures)=>[{receiptHash,pendingDecision,pendingClosures}];
 assert.deepEqual(reviewerInbox(initial),row(true,0));
 const review={caseReceiptHash:receiptHash,decision:'REQUEST_CHANGES',reason:'Synthetic review requires corrective action',reviewerDisplayName:'Internal test reviewer'};
 const local=appendReview(initial,review,'local-admin',at).journal;
 assert.deepEqual(reviewerInbox(local),row(true,0));
 let {journal}=appendReview(initial,review,reviewer,at);
 assert.deepEqual(reviewerInbox(journal),[]);

 const targetId=entry.remediationTargets.find(target=>target.originalFinding==='NOT_MET').id;
 const act=(action,actor,fields={})=>{
  const outcome=appendRemediation(journal,{caseReceiptHash:receiptHash,targetId,action,reason:review.reason,...fields},actor,at,{
   activeAnalyst:id=>id===analyst.userId,
   activeInterpretation:receipt=>receipt===interpretationReceipt
  });
  journal=outcome.journal;
  return outcome.event;
 };
 act('ASSIGN',reviewer,{assignee:analyst.userId});
 assert.deepEqual(reviewerInbox(journal),[]);
 const failed=act('RESOLVE',analyst,{fixture:{schema:{notification:'string'},records:[{notification:null}]}});
 assert.equal(failed.status,'FAILED');
 assert.deepEqual(reviewerInbox(journal),[]);
 act('ASSIGN',reviewer,{assignee:analyst.userId});
 const resolved=act('RESOLVE',analyst,{fixture:{schema:{notification:'string'},records:[{notification:'Disclosed in the synthetic correction'}]}});
 assert.equal(resolved.status,'RESOLVED');
 assert.deepEqual(reviewerInbox(journal),row(false,1));
 const closed=act('CLOSE',reviewer);
 assert.equal(closed.closureResolutionHash,resolved.resolution.receiptHash);
 const restored=JSON.parse(JSON.stringify(journal));
 assert.equal(verifyReviewJournal(restored),true);
 assert.deepEqual(reviewerInbox(restored),[]);
 assert.deepEqual(restored.cases[0],entry);
});
