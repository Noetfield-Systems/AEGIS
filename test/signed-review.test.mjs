import test from 'node:test';import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {reviewStatement,verifySignedReview} from '../assurance/signed-review.mjs';
import {appendCase,appendSignedReview,emptyReviewJournal,verifyReviewJournal} from '../assurance/review-journal.mjs';
import {runNative} from '../assurance/native.mjs';import {integratedFixture} from '../fixtures/integrated.mjs';
const now='2026-12-04T19:00:00Z';const key=generateKeyPairSync('ed25519');
const result=runNative({mode:'integrated',input:integratedFixture()});
const initial=appendCase(emptyReviewJournal(),result,now).journal;
const trusted=[{id:'test-key',publicKeyPem:key.publicKey.export({type:'spki',format:'pem'}),allowAssuranceReviews:true,reviewerDisplayName:'Configured test key',allowedCaseScenarioIds:[result.scenarioId]}];
function payload(extra={}){let p={caseReceiptHash:result.receiptHash,decision:'REJECT',reason:'Measurement review required',issuedAt:now,nonce:randomUUID(),reviewerKeyId:'test-key',...extra};return {...p,signature:sign(null,Buffer.from(JSON.stringify(reviewStatement(p))),key.privateKey).toString('base64')};}
test('scoped signed review persists exact evidence in existing hash chain and rejects replay',()=>{const p=payload();const x=appendSignedReview(initial,p,trusted,now);assert.equal(verifyReviewJournal(x.journal),true);assert.equal(x.event.independentReviewClaimed,false);assert.equal(x.event.signature,p.signature);assert.equal(x.event.identityMode,'ED25519_REVIEWER_KEY_VERIFIED');assert.throws(()=>appendSignedReview(x.journal,p,trusted,now),/Duplicate/);});
test('tampering, expired signatures, unknown keys, and wrong scopes rejected',()=>{const p=payload();for(const [candidate,keys,pattern] of [[{...p,decision:'APPROVE'},trusted,/Invalid reviewer signature/],[p,[],/not authorized/],[p,[{...trusted[0],allowedCaseScenarioIds:['other']}],/not authorized/],[payload({issuedAt:'2026-12-02T00:00:00Z'}),trusted,/timestamp/]])assert.throws(()=>appendSignedReview(initial,candidate,keys,now),pattern);});
