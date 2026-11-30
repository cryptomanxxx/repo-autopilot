// Read-only reference journal projection. Authenticated access is not live agent authentication.
import {projectResearchAgentActivity} from './research-agent-activity.js';
const time=n=>Number.isSafeInteger(n)&&n>=0;
const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(s);
export function journalActivity(plan,s,now){
 const base={repository:plan.repository,planSha:plan.sha,observedAt:now,activities:[],liveVerified:false,dispatchAuthorized:false};
 const unavailable=state=>({...base,state});
 if(!time(now)||plan.state!=='loaded')return unavailable('unavailable');
 if(s===null)return unavailable('no-reference-session');
 if(s?.version!==1||s.repository!==plan.repository||s.planSha!==plan.sha||!id(s.sessionId)||!time(s.startedAt)||!time(s.updatedAt)||s.updatedAt<s.startedAt||s.updatedAt>now||!Number.isSafeInteger(s.revision)||s.revision<0||s.revision>2048||typeof s.stopRequested!=='boolean'||typeof s.clockFault!=='boolean'||!Array.isArray(s.milestoneIds)||s.milestoneIds.length<1||s.milestoneIds.length>120||new Set(s.milestoneIds).size!==s.milestoneIds.length||!Array.isArray(s.agents)||s.agents.length>1000)return unavailable('unavailable');
 const known=new Set(plan.groups.flatMap(g=>g.items.map(i=>i.id)));
 if(s.milestoneIds.some(x=>!known.has(x)))return unavailable('unavailable');
 const seen=new Set(),active=new Set(),observations=[];
 for(const a of s.agents){
  if(!a||seen.has(a.agentId)||!s.milestoneIds.includes(a.milestoneId)||!time(a.observedAt)||a.observedAt>s.updatedAt||!Number.isSafeInteger(a.revision)||a.revision>s.revision)return unavailable('unavailable');
  seen.add(a.agentId);
  if(['reserved','running'].includes(a.status)){if(active.has(a.milestoneId))return unavailable('unavailable');active.add(a.milestoneId);}
  observations.push({repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,agentId:a.agentId,milestoneId:a.milestoneId,revision:a.revision,observedAt:a.observedAt,status:a.status,pr:a.pr});
 }
 const result=projectResearchAgentActivity({plan,session:s,observations,now});
 if(result.state!=='reference')return unavailable('unavailable');
 return {...base,state:'reference',sessionId:s.sessionId,sessionRevision:s.revision,activities:result.activities.map(a=>({...a,status:(s.stopRequested||s.clockFault)&&['reserved','running'].includes(a.status)?'unconfirmed':a.status}))};
}
export async function readJournalActivity(store,plan,now){
 try{return journalActivity(plan,await store.readSymphonyReference(),now);}
 catch{return {...journalActivity(plan,null,now),state:'unavailable'};}
}
// Existing storage only. No schema creation, migration, write or history scan.
export function readSymphonyReference(sql){
 const table=sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='symphony_session'").toArray();
 if(!table.length)return null;
 const row=sql.exec('SELECT CASE WHEN length(snapshot)<=524288 THEN snapshot ELSE NULL END AS snapshot FROM symphony_session WHERE slot=1').toArray()[0];
 if(!row)return null;
 if(typeof row.snapshot!=='string')throw Error('Journal snapshot unavailable');
 return JSON.parse(row.snapshot);
}
