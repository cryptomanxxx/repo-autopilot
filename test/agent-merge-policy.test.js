import test from 'node:test';
import assert from 'node:assert/strict';
import {assessAgentMerge,MERGE_EVIDENCE_MAX_AGE_MS} from '../worker/src/agent-merge-policy.js';
const now=100000;
function fixture(){
 const assignment={repository:'owner/repo',sessionId:'session',sessionRevision:2,planSha:'a'.repeat(40),policySha:'b'.repeat(40),agentId:'agent',agentRevision:2,milestoneId:'RA-SYMPHONY-12',taskId:'task',pr:161,base:'main',headSha:'c'.repeat(40),restrictedAction:false};
 const {repository,pr,base,headSha}=assignment;
 const evidence={repository,pr,base,headSha,observedAt:now};
 return {now,assignment,session:{version:1,repository,sessionId:assignment.sessionId,planSha:assignment.planSha,policySha:assignment.policySha,revision:2,startedAt:0,updatedAt:now,deadline:200000,stopRequested:false,clockFault:false,milestoneIds:[assignment.milestoneId],agents:[{agentId:'agent',revision:2,milestoneId:assignment.milestoneId,pr,status:'running',observedAt:now}]},authorization:{...assignment,mode:'autonomous',explicitConsent:true,revoked:false,policyVerified:true,budgetVerified:true,dependenciesVerified:true,headFenceSupported:true,observedAt:now,expiresAt:200000},pull:{...evidence,headRepository:repository,defaultBranch:base,state:'open',draft:false,scopeVerified:true},checks:{...evidence,complete:true,requiredChecksPassed:true,state:'success'},review:{...evidence,positiveReview:'thumbs-up',findingsComplete:true,openFindings:0,unverifiedFindings:0,waitingFindings:0,allActionableRepliesVerified:true,allConversationsResolved:true},readiness:{...evidence,state:'ready',branchProtectionSatisfied:true,requiredReviewsSatisfied:true}};
}
test('all reference gates met never grants live merge or dispatch authority',()=>{
 const x=fixture();assert.deepEqual(assessAgentMerge(x),{state:'reference-gates-met',blockers:[],headSha:x.assignment.headSha,mergeAuthorized:false,liveVerified:false,dispatchAuthorized:false});
 x.review.positiveReview='approved';assert.equal(assessAgentMerge(x).state,'reference-gates-met');
});
test('missing evidence fails closed',()=>{
 assert.equal(assessAgentMerge().state,'blocked');
 for(const k of ['assignment','session','authorization','pull','checks','review','readiness','now']){
  const x=fixture();delete x[k];assert.equal(assessAgentMerge(x).state,'blocked',k);
 }
});
test('CI, Codex and GitHub readiness are separate mandatory exact-head gates',()=>{
 for(const [key,field,value] of [['checks','state','pending'],['checks','complete',false],['checks','requiredChecksPassed',false],['review','positiveReview',null],['review','findingsComplete',false],['review','openFindings',1],['review','unverifiedFindings',1],['review','waitingFindings',1],['review','allActionableRepliesVerified',false],['review','allConversationsResolved',false],['readiness','state','blocked'],['readiness','branchProtectionSatisfied',false],['readiness','requiredReviewsSatisfied',false]]){
  const x=fixture();x[key][field]=value;assert.equal(assessAgentMerge(x).state,'blocked',field);
 }
 for(const key of ['pull','checks','review','readiness']){const x=fixture();x[key].headSha='d'.repeat(40);assert.equal(assessAgentMerge(x).state,'blocked',key);}
});
test('stale or future observations and deadline equality block',()=>{
 for(const key of ['authorization','pull','checks','review','readiness'])for(const timestamp of [now-MERGE_EVIDENCE_MAX_AGE_MS-1,now+1]){
  const x=fixture();x[key].observedAt=timestamp;assert.equal(assessAgentMerge(x).state,'blocked',key);
 }
 for(const field of ['deadline','updatedAt']){const x=fixture();x.session[field]=field==='deadline'?now:now+1;assert.equal(assessAgentMerge(x).state,'blocked');}
});
test('revocation, budget, dependencies, policy and current reservation are mandatory',()=>{
 for(const [key,field,value] of [['authorization','explicitConsent',false],['authorization','revoked',true],['authorization','budgetVerified',false],['authorization','policyVerified',false],['authorization','dependenciesVerified',false],['authorization','headFenceSupported',false],['authorization','expiresAt',now],['authorization','mode','auto'],['authorization','taskId','other'],['session','stopRequested',true],['session','clockFault',true],['session','revision',3],['session','policySha','d'.repeat(40)],['pull','headRepository','fork/repo'],['pull','defaultBranch','dev'],['pull','draft',true],['pull','scopeVerified',false]]){
  const x=fixture();x[key][field]=value;assert.equal(assessAgentMerge(x).state,'blocked',field);
 }
 const x=fixture();x.session.agents[0].status='completed';assert.equal(assessAgentMerge(x).state,'blocked');
});
test('manual and restricted tasks require individually approved exact head',()=>{
 for(const mode of ['manual','autonomous']){
  const x=fixture();x.authorization.mode=mode;x.assignment.restrictedAction=true;
  assert.equal(assessAgentMerge(x).state,'blocked');
  x.authorization.individualApproval=true;x.authorization.approvedHeadSha=x.assignment.headSha;
  assert.equal(assessAgentMerge(x).state,'reference-gates-met');
  x.authorization.approvedHeadSha='d'.repeat(40);assert.equal(assessAgentMerge(x).state,'blocked');
 }
 const x=fixture();x.authorization.mode='manual';assert.equal(assessAgentMerge(x).state,'blocked');
});
