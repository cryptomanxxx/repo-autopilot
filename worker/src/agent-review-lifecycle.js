// Pure reference: caller must authenticate all observations and journal receipts.
// No comment, resolve, merge or dispatch capability.
import {MERGE_EVIDENCE_MAX_AGE_MS} from './agent-merge-policy.js';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const id=v=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v);
const scope=['repository','pr','headSha','sessionId','sessionRevision','agentId','agentRevision','taskId','milestoneId','policySha','planSha'];
const same=(a,b)=>scope.every(k=>a?.[k]===b?.[k]);
const fresh=(v,now)=>time(v)&&time(now)&&v<=now&&now-v<=MERGE_EVIDENCE_MAX_AGE_MS;
const bounded=v=>Array.isArray(v)&&v.length<=100;
export function assessReviewLifecycle({assignment:a,observation:o,receipts,now}={}){
 const blocked=reason=>({state:'unavailable',reason,findings:[],allActionableRepliesVerified:false,allConversationsResolved:false,resolveAuthorized:false,mergeAuthorized:false,liveVerified:false});
 if(!a||!scope.every(k=>typeof a[k]==='string'&&a[k].length>0||['pr','sessionRevision','agentRevision'].includes(k)&&Number.isSafeInteger(a[k])&&a[k]>=0)||!sha(a.headSha)||!sha(a.planSha)||!sha(a.policySha)||!Number.isSafeInteger(a.pr)||a.pr<1||!Number.isSafeInteger(a.agentRevision)||a.agentRevision<1||!Number.isSafeInteger(a.sessionRevision)||a.sessionRevision<0)return blocked('invalid-assignment');
 if(!o||!same(a,o)||!fresh(o.observedAt,now)||o.complete!==true||!bounded(o.findings)||!bounded(o.threads)||!bounded(receipts))return blocked('incomplete-or-stale-evidence');
 const unique=(list,key)=>list.every(x=>x&&id(x[key]))&&new Set(list.map(x=>x[key])).size===list.length;
 if(!unique(o.findings,'findingId')||!unique(o.threads,'findingId')||!unique(receipts,'findingId'))return blocked('ambiguous-identities');
 if(o.threads.some(t=>typeof t.resolved!=='boolean'||!bounded(t.replies)||!unique(t.replies,'replyId'))||o.findings.some(f=>!sha(f.commit)||!time(f.createdAt)||f.createdAt>o.observedAt)||receipts.some(r=>!same(a,r)||!id(r.replyId)))return blocked('invalid-evidence');
 const cleared=['thumbs-up','approved'].includes(o.positiveReview)&&o.reviewHeadSha===a.headSha&&time(o.clearedAt)&&o.clearedAt<=o.observedAt;
 const findings=o.findings.map(f=>{
  const t=o.threads.find(t=>t.findingId===f.findingId),r=receipts.find(r=>r.findingId===f.findingId);
  const reply=t?.replies.find(x=>x.replyId===r?.replyId);
  // A journal receipt must be independently issued by a trusted controller,
  // not constructed from a username or self-reported comment body.
  const correction=!!r&&r.correctionVerified===true&&r.testsVerified===true&&r.disputed===false&&sha(r.fixSha)&&r.fixSha===a.headSha&&f.commit!==a.headSha&&time(r.fixedAt)&&r.fixedAt>=f.createdAt&&r.fixedAt<=o.observedAt;
  const replied=correction&&!!reply&&r.replyVerified===true&&id(r.githubActorId)&&reply.actorId===r.githubActorId&&time(reply.createdAt)&&reply.createdAt>=r.fixedAt&&reply.createdAt<=o.observedAt;
  const verified=correction&&replied&&cleared&&o.clearedAt>=r.fixedAt&&o.clearedAt>=f.createdAt;
  const state=!t?'unverified':!correction?'needs-remediation':!replied?'needs-reply':!verified?'awaiting-review':!t.resolved?'ready-to-resolve':'verified-resolved';
  return {findingId:f.findingId,state,replyVerified:replied,correctionVerified:correction,resolved:t?.resolved===true};
 });
 const allActionableRepliesVerified=findings.every(f=>f.replyVerified);
 const allConversationsResolved=o.threads.every(t=>t.resolved===true)&&findings.every(f=>f.resolved);
 return {state:cleared&&findings.every(f=>f.state==='verified-resolved')&&allConversationsResolved?'reference-complete':'blocked',reason:null,findings,allActionableRepliesVerified,allConversationsResolved,resolveAuthorized:false,mergeAuthorized:false,liveVerified:false};
}
