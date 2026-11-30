// Offline read-only integration reference. Trusted receipt storage is a prerequisite;
// matching snapshots are not independent signature verification or live authorization.
import {journalActivity,readSymphonyReference} from './symphony-journal-bridge.js';
const time=n=>Number.isSafeInteger(n)&&n>=0;
export function receiptActivity(sql,transaction,plan,now){
 const denied=()=>({state:'unavailable',activities:[],liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false});
 try{return transaction(()=>{
  const session=readSymphonyReference(sql),projection=journalActivity(plan,session,now);
  if(projection.state!=='reference')return denied();
  // Never create schema. Limit both the number and size of returned receipts.
  const rows=sql.exec('SELECT revision, CASE WHEN length(snapshot)<=4096 THEN snapshot ELSE NULL END AS snapshot FROM symphony_observation_receipts ORDER BY revision LIMIT 2049').toArray();
  if(rows.length>2048)return denied();
  const latest=new Map();let previous=0;
  for(const row of rows){
   if(typeof row.snapshot!=='string')return denied();
   const r=JSON.parse(row.snapshot),a=session.agents.find(x=>x.agentId===r.agentId),prior=latest.get(r.agentId);
   if(!a||r.repository!==session.repository||r.sessionId!==session.sessionId||r.planSha!==session.planSha||r.milestoneId!==a.milestoneId||!Number.isSafeInteger(r.revision)||r.revision!==row.revision||r.revision<=previous||r.revision>session.revision||!Number.isSafeInteger(r.agentRevision)||r.agentRevision!==(prior?prior.agentRevision+1:2)||r.agentRevision>a.revision||!['running','completed','failed','cancelled'].includes(r.status)||!(r.pr===null||Number.isSafeInteger(r.pr)&&r.pr>0)||!time(r.reportedAt)||!time(r.recordedAt)||r.reportedAt<session.startedAt||r.recordedAt<r.reportedAt||r.recordedAt>session.updatedAt||prior&&(prior.status!=='running'||r.reportedAt<prior.recordedAt||prior.pr!==null&&r.pr!==prior.pr))return denied();
   previous=r.revision;latest.set(r.agentId,r);
  }
  const activities=[];
  for(const a of session.agents){
   const r=latest.get(a.agentId);
   if(a.status==='reserved'){if(r||a.revision!==1)return denied();continue;}
   if(!r||r.agentRevision!==a.revision||r.status!==a.status||r.pr!==a.pr||r.recordedAt!==a.observedAt)return denied();
   const activity=projection.activities.find(x=>x.agentId===a.agentId);
   if(!activity)return denied();
   activities.push({...activity,receiptRevision:r.revision,agentRevision:r.agentRevision,reportedAt:r.reportedAt,evidence:'persisted-reference-receipt'});
  }
  return {...projection,activities,journalWriteAuthorized:false};
 });}catch{return denied();}
}
