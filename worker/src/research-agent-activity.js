// Offline projection reference only. The caller must supply independently authenticated
// journal observations. No production caller, dispatch or authentication implementation.
const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(s);
const timestamp=n=>Number.isSafeInteger(n)&&n>=0;
const unavailable=()=>({state:'unavailable',activities:[],liveVerified:false,dispatchAuthorized:false});
export function projectResearchAgentActivity({plan,session,observations,now}={}){
 if(plan?.state!=='loaded'||!Array.isArray(plan.groups)||!timestamp(now)||
    !session||session.repository!==plan.repository||session.planSha!==plan.sha||
    !id(session.sessionId)||!timestamp(session.startedAt)||!timestamp(session.deadline)||
    session.startedAt>now||session.deadline<=session.startedAt||
    !Number.isInteger(session.maxAgents)||session.maxAgents<1||session.maxAgents>10||
    !Array.isArray(observations)||observations.length>1000)return unavailable();
 const milestones=new Set(plan.groups.flatMap(g=>g.items.map(i=>i.id)));
 const latest=new Map();
 for(const o of observations){
  if(!o||o.repository!==session.repository||o.sessionId!==session.sessionId||
     o.planSha!==session.planSha||!id(o.agentId)||!milestones.has(o.milestoneId)||
     !Number.isSafeInteger(o.revision)||o.revision<1||!timestamp(o.observedAt)||
     o.observedAt<session.startedAt||o.observedAt>now||
     !['reserved','running','completed','failed','cancelled'].includes(o.status)||
     !(o.pr===null||(Number.isSafeInteger(o.pr)&&o.pr>0)))return unavailable();
  const prior=latest.get(o.agentId);
  if(prior&&(o.revision<=prior.revision||o.observedAt<prior.observedAt||
    prior.milestoneId!==o.milestoneId||['completed','failed','cancelled'].includes(prior.status)))return unavailable();
  latest.set(o.agentId,o);
 }
 const active=[...latest.values()].filter(o=>['reserved','running'].includes(o.status));
 if(active.length>session.maxAgents)return unavailable();
 const activities=[...latest.values()].map(o=>({
  agentId:o.agentId,milestoneId:o.milestoneId,pr:o.pr,observedAt:o.observedAt,
  status:['reserved','running'].includes(o.status)&&(now>=session.deadline||now-o.observedAt>60000)?'unconfirmed':o.status
 }));
 // Reference output deliberately cannot be represented as verified live activity.
 return {state:'reference',sessionId:session.sessionId,activities,liveVerified:false,dispatchAuthorized:false};
}
