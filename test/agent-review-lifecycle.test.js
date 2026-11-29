import test from 'node:test';
import assert from 'node:assert/strict';
import {assessReviewLifecycle} from '../worker/src/agent-review-lifecycle.js';
const head='a'.repeat(40),old='b'.repeat(40),now=100000;
function fixture(){
 const assignment={repository:'owner/repo',pr:163,headSha:head,sessionId:'session',sessionRevision:2,agentId:'agent',agentRevision:3,taskId:'task',milestoneId:'RA-SYMPHONY-12',policySha:'c'.repeat(40),planSha:'d'.repeat(40)};
 return {assignment,now,observation:{...assignment,complete:true,observedAt:now,positiveReview:'thumbs-up',reviewHeadSha:head,clearedAt:99000,findings:[{findingId:'123',commit:old,createdAt:90000}],threads:[{findingId:'123',resolved:true,replies:[{replyId:'456',actorId:'789',createdAt:97000}]}]},receipts:[{...assignment,findingId:'123',replyId:'456',githubActorId:'789',correctionVerified:true,testsVerified:true,disputed:false,fixSha:head,fixedAt:96000,replyVerified:true}]};
}
test('verified lifecycle requires correction, attributed reply, current review and resolved thread',()=>{
 const x=fixture(),r=assessReviewLifecycle(x);
 assert.equal(r.state,'reference-complete');assert.equal(r.findings[0].state,'verified-resolved');assert.equal(r.allActionableRepliesVerified,true);assert.equal(r.mergeAuthorized,false);assert.equal(r.resolveAuthorized,false);assert.equal(r.liveVerified,false);
});
test('closed thread alone never verifies correction',()=>{
 const x=fixture();x.receipts=[];const r=assessReviewLifecycle(x);
 assert.equal(r.state,'blocked');assert.equal(r.findings[0].state,'needs-remediation');assert.equal(r.allActionableRepliesVerified,false);
});
test('unverified or disputed corrections and missing tests block',()=>{
 for(const patch of [{correctionVerified:false},{testsVerified:false},{disputed:true},{fixSha:old},{fixedAt:89999}]){const x=fixture();Object.assign(x.receipts[0],patch);assert.equal(assessReviewLifecycle(x).findings[0].state,'needs-remediation');}
});
test('wrong actor, absent reply and reply preceding correction block',()=>{
 for(const patch of [{actorId:'999'},{replyId:'999'},{createdAt:95000}]){const x=fixture();Object.assign(x.observation.threads[0].replies[0],patch);assert.equal(assessReviewLifecycle(x).findings[0].state,'needs-reply');}
});
test('current-head clearance is required before resolution',()=>{
 for(const patch of [{reviewHeadSha:old},{positiveReview:null},{clearedAt:95000}]){const x=fixture();Object.assign(x.observation,patch);assert.equal(assessReviewLifecycle(x).findings[0].state,'awaiting-review');}
 const x=fixture();x.observation.threads[0].resolved=false;const r=assessReviewLifecycle(x);assert.equal(r.findings[0].state,'ready-to-resolve');assert.equal(r.resolveAuthorized,false);assert.equal(r.state,'blocked');
});
test('current-head findings and unrelated unresolved threads block',()=>{
 const x=fixture();x.observation.findings[0].commit=head;assert.equal(assessReviewLifecycle(x).state,'blocked');
 const y=fixture();y.observation.threads.push({findingId:'999',resolved:false,replies:[]});assert.equal(assessReviewLifecycle(y).state,'blocked');
});
test('missing, stale, future, mismatched and duplicate evidence fails closed',()=>{
 assert.equal(assessReviewLifecycle().state,'unavailable');
 for(const patch of [{complete:false},{observedAt:now-30001},{observedAt:now+1},{sessionRevision:9},{headSha:old}]){const x=fixture();Object.assign(x.observation,patch);assert.equal(assessReviewLifecycle(x).state,'unavailable');}
 const x=fixture();x.receipts.push(x.receipts[0]);assert.equal(assessReviewLifecycle(x).state,'unavailable');
 const y=fixture();y.receipts[0].agentRevision=9;assert.equal(assessReviewLifecycle(y).state,'unavailable');
});
test('empty complete finding history still requires positive review and no open threads',()=>{
 const x=fixture();x.observation.findings=[];x.observation.threads=[];x.receipts=[];assert.equal(assessReviewLifecycle(x).state,'reference-complete');x.observation.positiveReview=null;assert.equal(assessReviewLifecycle(x).state,'blocked');
});
