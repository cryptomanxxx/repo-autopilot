// Offline proposal only. Inputs must come from an independently trusted host.
// No authentication, GitHub writes, agent dispatch or completion mapping.
import {validateResearchManifest} from './research-plan.js';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const blocked=reason=>({state:'blocked',reason,writeAuthorized:false,dispatchAuthorized:false});
export function proposeResearchPrMapping({session,assignment,plan,manifest,pull,now}={}){
 if(!session||!assignment||!plan||!pull||!Number.isSafeInteger(now)||now<0||
 !sha(plan.sha)||session.repository!==plan.repository||session.planSha!==plan.sha||
 assignment.repository!==session.repository||assignment.sessionId!==session.sessionId||
 assignment.planSha!==session.planSha||assignment.sessionRevision!==session.revision||
 !Number.isSafeInteger(session.updatedAt)||!Number.isSafeInteger(session.deadline)||
 now<session.updatedAt||now>=session.deadline||session.stopRequested!==false||session.clockFault!==false||
 !Array.isArray(session.agents)||!Array.isArray(session.milestoneIds))return blocked('scope_or_session');
 const agent=session.agents.find(a=>a.agentId===assignment.agentId);
 if(!agent||agent.milestoneId!==assignment.milestoneId||agent.revision!==assignment.agentRevision||
 !['reserved','running'].includes(agent.status)||!session.milestoneIds.includes(agent.milestoneId))return blocked('reservation');
 // The branch and head SHA must be supplied by the owning task controller, not inferred from PR text.
 if(typeof assignment.headRef!=='string'||!assignment.headRef.startsWith('symphony/')||
 assignment.headRef.length>200||!sha(assignment.headSha)||!positive(pull.number)||
 pull.state!=='open'||pull.merged!==false||pull.base?.repo?.full_name!==plan.repository||
 typeof plan.branch!=='string'||!plan.branch||pull.base.ref!==plan.branch||
 pull.head?.repo?.full_name!==plan.repository||pull.head.ref!==assignment.headRef||
 pull.head.sha!==assignment.headSha||pull.head.ref===plan.branch||
 (agent.pr!==null&&agent.pr!==pull.number)||
 session.agents.some(a=>a.agentId!==agent.agentId&&a.pr===pull.number))return blocked('pull_scope');
 let groups;
 try{groups=validateResearchManifest(manifest);}catch{return blocked('manifest_invalid');}
 const items=groups.flatMap(g=>g.items),item=items.find(i=>i.id===agent.milestoneId);
 if(!item||item.pr!==null)return blocked('milestone_missing_or_completion_mapped');
 if(items.some(i=>i.id!==item.id&&(i.pr===pull.number||i.progressPrs.includes(pull.number))))return blocked('pr_conflict');
 if(item.progressPrs.includes(pull.number))return {state:'already_mapped',milestoneId:item.id,pr:pull.number,writeAuthorized:false,dispatchAuthorized:false};
 // Preserve unknown extension fields and all existing mappings; validate the proposed document again.
 const next={...manifest,groups:manifest.groups.map(g=>({...g,items:g.items.map(i=>i.id===item.id?{...i,progressPrs:[...(i.progressPrs||[]),pull.number]}:i)}))};
 try{
  validateResearchManifest(next);
  if(new TextEncoder().encode(JSON.stringify(next,null,2)+'\n').length>65536)return blocked('manifest_limit');
 }catch{return blocked('manifest_limit');}
 return {state:'proposal',repository:plan.repository,expectedPlanSha:plan.sha,sessionId:session.sessionId,sessionRevision:session.revision,agentId:agent.agentId,agentRevision:agent.revision,milestoneId:item.id,pr:pull.number,expectedHeadSha:assignment.headSha,manifest:next,writeAuthorized:false,dispatchAuthorized:false};
}
