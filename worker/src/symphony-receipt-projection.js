// Offline read-only integration reference. Trusted receipt storage is a prerequisite;
// matching snapshots are not independent signature verification or live authorization.
import {journalActivity,readSymphonyReference} from './symphony-journal-bridge.js';
import {symphonyTransition} from './symphony-journal.js';
const time=n=>Number.isSafeInteger(n)&&n>=0;
export function receiptActivity(sql,transaction,plan,now){
 const denied=()=>({state:'unavailable',activities:[],liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false});
 try{return transaction(()=>{
  const session=readSymphonyReference(sql),projection=journalActivity(plan,session,now);
  if(projection.state!=='reference')return denied();
  // Never create schema. Limit both the number and size of returned receipts.
  const rows=sql.exec('SELECT revision, CASE WHEN length(snapshot)<=4096 THEN snapshot ELSE NULL END AS snapshot FROM symphony_observation_receipts ORDER BY revision LIMIT 2049').toArray();
  if(rows.length>2048)return denied();
  const latest=new Map(),bindings=new Map();let previous=0;
  // Bound each lookup; only load adjacent history for receipt transitions.
  const history=revision=>{
   const row=sql.exec('SELECT CASE WHEN length(snapshot)<=524288 THEN snapshot ELSE NULL END AS snapshot FROM symphony_history WHERE revision=?',revision).toArray()[0];
   if(typeof row?.snapshot!=='string')throw Error('Missing history');
   const s=JSON.parse(row.snapshot);
   if(s.revision!==revision||s.repository!==session.repository||s.sessionId!==session.sessionId||s.planSha!==session.planSha)throw Error('History identity mismatch');
   return s;
  };
  if(JSON.stringify(history(session.revision))!==JSON.stringify(session))return denied();
  const bindingFor=agentId=>{
   if(!bindings.has(agentId)){
    const row=sql.exec('SELECT CASE WHEN length(snapshot)<=4096 THEN snapshot ELSE NULL END AS snapshot FROM symphony_observation_keys WHERE agent_id=?',agentId).toArray()[0];
    if(typeof row?.snapshot!=='string')throw Error('Missing binding');
    bindings.set(agentId,JSON.parse(row.snapshot));
   }
   return bindings.get(agentId);
  };
  for(const row of rows){
   if(typeof row.snapshot!=='string')return denied();
   const r=JSON.parse(row.snapshot),a=session.agents.find(x=>x.agentId===r.agentId),prior=latest.get(r.agentId);
   if(!a||r.repository!==session.repository||r.sessionId!==session.sessionId||r.planSha!==session.planSha||r.milestoneId!==a.milestoneId||!Number.isSafeInteger(r.revision)||r.revision!==row.revision||r.revision<=previous||r.revision>session.revision||!Number.isSafeInteger(r.agentRevision)||r.agentRevision!==(prior?prior.agentRevision+1:2)||r.agentRevision>a.revision||!['running','completed','failed','cancelled'].includes(r.status)||!(r.pr===null||Number.isSafeInteger(r.pr)&&r.pr>0)||!time(r.reportedAt)||!time(r.recordedAt)||r.reportedAt<session.startedAt||r.recordedAt<r.reportedAt||r.recordedAt>session.updatedAt||prior&&(prior.status!=='running'||r.reportedAt<prior.recordedAt||prior.pr!==null&&r.pr!==prior.pr))return denied();
   const b=bindingFor(r.agentId);
   if(!b||!['repository','sessionId','planSha','agentId','milestoneId'].every(k=>b[k]===r[k])||typeof b.revoked!=='boolean'||typeof b.spkiHex!=='string'||! /^[a-f0-9]{182}$/.test(b.spkiHex)||!time(b.issuedAt)||!time(b.expiresAt)||b.issuedAt<session.startedAt||b.issuedAt>r.reportedAt||r.recordedAt>=b.expiresAt||b.expiresAt>session.deadline||r.recordedAt-r.reportedAt>30000)return denied();
   const before=history(r.revision-1),after=history(r.revision);
   const assigned=before.agents.find(x=>x.agentId===r.agentId);
   if(before.stopRequested!==false||before.clockFault!==false||before.updatedAt>r.recordedAt||r.recordedAt>=before.deadline||!assigned||r.reportedAt<assigned.observedAt)return denied();
   const expected=symphonyTransition(before,{type:'observe',repository:r.repository,sessionId:r.sessionId,planSha:r.planSha,revision:r.revision-1,agentId:r.agentId,agentRevision:r.agentRevision-1,milestoneId:r.milestoneId,status:r.status,pr:r.pr},r.recordedAt);
   if(JSON.stringify(expected)!==JSON.stringify(after))return denied();
   previous=r.revision;latest.set(r.agentId,r);
  }
  const activities=[];
  for(const a of session.agents){
   const r=latest.get(a.agentId);
   if(a.status==='reserved'){if(r||a.revision!==1)return denied();continue;}
   if(!r||r.agentRevision!==a.revision||r.status!==a.status||r.pr!==a.pr||r.recordedAt!==a.observedAt)return denied();
   const activity=projection.activities.find(x=>x.agentId===a.agentId);
   if(!activity)return denied();
   // Revocation does not erase historical receipts, but no current running
   // activity may be presented as confirmed after revocation or expiry.
   const b=bindingFor(a.agentId);
   const status=activity.status==='running'&&(b.revoked||now>=b.expiresAt)?'unconfirmed':activity.status;
   activities.push({...activity,status,receiptRevision:r.revision,agentRevision:r.agentRevision,reportedAt:r.reportedAt,evidence:'persisted-reference-receipt'});
  }
  return {...projection,activities,journalWriteAuthorized:false};
 });}catch{return denied();}
}
