// Offline read-only integration reference. Trusted receipt storage is a prerequisite;
// matching snapshots are not independent signature verification or live authorization.
import {journalActivity,readSymphonyReference} from './symphony-journal-bridge.js';
import {symphonyTransition} from './symphony-journal.js';
// Conservative reference budgets, not measured Cloudflare capacity.
export const RECEIPT_PROJECTION_LIMITS=Object.freeze({receipts:128,snapshotBytes:524288,totalBytes:8*1024*1024,queries:400});
const time=n=>Number.isSafeInteger(n)&&n>=0;
export function receiptActivity(sql,transaction,plan,now){
 const denied=()=>({state:'unavailable',activities:[],liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false});
 try{return transaction(()=>{
  const limits=RECEIPT_PROJECTION_LIMITS;
  let queries=0,bytes=0;
  const encoder=new TextEncoder();
  const bounded={exec(q,...args){
   if(++queries>limits.queries)throw Error('Projection query budget');
   const rows=sql.exec(q,...args).toArray();
   for(const row of rows)if(typeof row.snapshot==='string'){
    bytes+=encoder.encode(row.snapshot).byteLength;
    if(bytes>limits.totalBytes)throw Error('Projection byte budget');
   }
   return {toArray:()=>rows};
  }};
  const session=readSymphonyReference(bounded),projection=journalActivity(plan,session,now);
  if(projection.state!=='reference')return denied();
  // Never create schema. Limit both the number and size of returned receipts.
  const rows=bounded.exec('SELECT revision, CASE WHEN length(CAST(snapshot AS BLOB))<=4096 THEN snapshot ELSE NULL END AS snapshot FROM symphony_observation_receipts ORDER BY revision LIMIT ?',limits.receipts+1).toArray();
  if(rows.length>limits.receipts)return denied();
  const latest=new Map(),bindings=new Map(),agents=new Map(session.agents.map(a=>[a.agentId,a])),projected=new Map(projection.activities.map(a=>[a.agentId,a]));let previous=0;
  let cachedRevision=null,cachedHistory=null;
  // Bound each lookup; only load adjacent history for receipt transitions.
  const history=revision=>{
   if(revision===cachedRevision)return cachedHistory;
   const row=bounded.exec('SELECT CASE WHEN length(CAST(snapshot AS BLOB))<=? THEN snapshot ELSE NULL END AS snapshot FROM symphony_history WHERE revision=?',limits.snapshotBytes,revision).toArray()[0];
   if(typeof row?.snapshot!=='string')throw Error('Missing history');
   const s=JSON.parse(row.snapshot);
   if(s.revision!==revision||s.repository!==session.repository||s.sessionId!==session.sessionId||s.planSha!==session.planSha)throw Error('History identity mismatch');
   cachedRevision=revision;cachedHistory=s;return s;
  };
  if(JSON.stringify(history(session.revision))!==JSON.stringify(session))return denied();
  const bindingFor=agentId=>{
   if(!bindings.has(agentId)){
    const row=bounded.exec('SELECT CASE WHEN length(CAST(snapshot AS BLOB))<=4096 THEN snapshot ELSE NULL END AS snapshot FROM symphony_observation_keys WHERE agent_id=?',agentId).toArray()[0];
    if(typeof row?.snapshot!=='string')throw Error('Missing binding');
    bindings.set(agentId,JSON.parse(row.snapshot));
   }
   return bindings.get(agentId);
  };
  for(const row of rows){
   if(typeof row.snapshot!=='string')return denied();
   const r=JSON.parse(row.snapshot),a=agents.get(r.agentId),prior=latest.get(r.agentId);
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
   const activity=projected.get(a.agentId);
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
