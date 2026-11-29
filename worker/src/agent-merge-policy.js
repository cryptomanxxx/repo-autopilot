// Offline R10 reference. Inputs are hypothetical trusted-controller evidence.
// Never a permission, authentication, or merge capability.
export const MERGE_EVIDENCE_MAX_AGE_MS=30000;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
const repo=v=>typeof v==='string'&&/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const positive=v=>Number.isSafeInteger(v)&&v>0;
const fresh=(v,now)=>time(v)&&time(now)&&v<=now&&now-v<=MERGE_EVIDENCE_MAX_AGE_MS;
const same=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
const scope=['repository','sessionId','sessionRevision','planSha','policySha','agentId','agentRevision','milestoneId','taskId','pr','base'];
const headScope=['repository','pr','base','headSha'];
export function assessAgentMerge({assignment:a,session:s,authorization:u,pull:p,checks:c,review:r,readiness:g,now}={}){
 const blockers=[];
 const gate=(ok,code)=>{if(!ok)blockers.push(code);};
 gate(repo(a?.repository)&&id(a?.sessionId)&&id(a?.agentId)&&id(a?.milestoneId)&&id(a?.taskId)&&time(a?.sessionRevision)&&positive(a?.agentRevision)&&sha(a?.planSha)&&sha(a?.policySha)&&positive(a?.pr)&&typeof a?.base==='string'&&a.base.length>0&&a.base.length<=255&&sha(a?.headSha),'invalid-assignment');
 gate(s&&same(a,s,['repository','sessionId','planSha','policySha'])&&s.revision===a?.sessionRevision&&s.version===1&&s.stopRequested===false&&s.clockFault===false&&time(s.startedAt)&&time(s.updatedAt)&&time(s.deadline)&&time(now)&&s.startedAt<=s.updatedAt&&s.updatedAt<=now&&now<s.deadline&&fresh(s.updatedAt,now),'session-inactive-or-stale');
 const agents=Array.isArray(s?.agents)&&s.agents.length<=1000?s.agents:[];
 const matching=agents.filter(x=>x?.agentId===a?.agentId);
 const agent=matching[0];
 gate(matching.length===1&&agent?.status==='running'&&agent?.milestoneId===a?.milestoneId&&agent?.revision===a?.agentRevision&&agent?.pr===a?.pr&&fresh(agent?.observedAt,now)&&agent.observedAt<=s?.updatedAt&&Array.isArray(s?.milestoneIds)&&s.milestoneIds.includes(a?.milestoneId),'assignment-not-current');
 gate(u&&same(a,u,scope)&&u.explicitConsent===true&&u.revoked===false&&u.policyVerified===true&&u.budgetVerified===true&&u.dependenciesVerified===true&&u.headFenceSupported===true&&fresh(u.observedAt,now)&&time(u.expiresAt)&&time(now)&&now<u.expiresAt&&u.expiresAt<=s?.deadline,'authorization-or-safety-missing');
 gate(u?.mode==='manual'||u?.mode==='autonomous','invalid-merge-mode');
 if(u?.mode==='manual'||a?.restrictedAction!==false){
  gate(u?.individualApproval===true&&u?.approvedHeadSha===a?.headSha,'individual-approval-required');
 }
 gate(p&&same(a,p,headScope)&&p.headRepository===a?.repository&&p.defaultBranch===a?.base&&p.state==='open'&&p.draft===false&&p.scopeVerified===true&&fresh(p.observedAt,now),'pull-scope-or-state-invalid');
 gate(c&&same(a,c,headScope)&&fresh(c.observedAt,now)&&c.complete===true&&c.requiredChecksPassed===true&&c.state==='success','ci-not-clear');
 gate(r&&same(a,r,headScope)&&fresh(r.observedAt,now)&&['thumbs-up','approved'].includes(r.positiveReview)&&r.findingsComplete===true&&r.openFindings===0&&r.unverifiedFindings===0&&r.waitingFindings===0&&r.allActionableRepliesVerified===true&&r.allConversationsResolved===true,'codex-not-clear');
 gate(g&&same(a,g,headScope)&&fresh(g.observedAt,now)&&g.state==='ready'&&g.branchProtectionSatisfied===true&&g.requiredReviewsSatisfied===true,'github-not-ready');
 return {state:blockers.length?'blocked':'reference-gates-met',blockers,headSha:sha(a?.headSha)?a.headSha:null,mergeAuthorized:false,liveVerified:false,dispatchAuthorized:false};
}
