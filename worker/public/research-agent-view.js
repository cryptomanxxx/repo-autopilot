// Reference journal observations, never a live agent count or authorization.
export function agentActivityModel(snapshot){
 const unavailable={label:'Agent activity unavailable — live agents not verified.',byMilestone:new Map()};
 const a=snapshot?.agentActivity;
 if(snapshot?.state!=='loaded'||!a||a.repository!==snapshot.repository||a.planSha!==snapshot.sha||a.liveVerified!==false||a.dispatchAuthorized!==false||!Number.isSafeInteger(a.observedAt)||a.observedAt<0||!Array.isArray(a.activities)||a.activities.length>1000)return unavailable;
 if(a.state==='no-reference-session'&&a.activities.length===0)return {...unavailable,label:'No reference journal session — live agents not verified.'};
 if(a.state!=='reference'||typeof a.sessionId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(a.sessionId)||!Number.isSafeInteger(a.sessionRevision)||a.sessionRevision<0||a.sessionRevision>2048)return unavailable;
 const known=new Set(snapshot.groups.flatMap(g=>g.items.map(i=>i.id))),seen=new Set(),byMilestone=new Map();
 for(const x of a.activities){
  if(!x||typeof x.agentId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(x.agentId)||seen.has(x.agentId)||!known.has(x.milestoneId)||!['reserved','running','completed','failed','cancelled','unconfirmed'].includes(x.status)||!Number.isSafeInteger(x.observedAt)||x.observedAt<0||x.observedAt>a.observedAt||!(x.pr===null||Number.isSafeInteger(x.pr)&&x.pr>0))return unavailable;
  seen.add(x.agentId);
  const list=byMilestone.get(x.milestoneId)||[];
  list.push({agentId:x.agentId,status:x.status,pr:x.pr,observedAt:x.observedAt});byMilestone.set(x.milestoneId,list);
 }
 return {label:'Reference journal only — '+seen.size+' recorded agent observations; live agents not verified. Snapshot: '+new Date(a.observedAt).toISOString(),byMilestone};
}
export function agentObservationLabel(a){
 return a.agentId+' · '+a.status+' at observation (reference only) · '+new Date(a.observedAt).toISOString();
}
