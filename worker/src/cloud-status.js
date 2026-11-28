// Read-only projection. Never returns raw journal, job identifiers, tokens or plan digests.
import {MAX_POLLS,schedulerWake} from './cloud-scheduler.js';
import {MAX_ATTEMPTS} from './cloud-retry.js';
const phases=new Set(['waiting','plan_ready','intent','reconcile_required','job_pending','succeeded','stopped','blocked','exhausted']);
const time=v=>Number.isSafeInteger(v)&&v>=0;
export function cloudStatus(repository,snapshot,now){
 const base={repository,region:'eu-stockholm-1',mode:'offline_reference',liveAuthorized:false,costVerified:false,actualCost:null,additionalBudgetSEK:0,observedAt:now};
 const unavailable=state=>({...base,state,attempts:null,maxAttempts:null,polls:null,maxPolls:MAX_POLLS,nextWakeAt:null,stopRequested:null});
 if(!time(now))throw new Error('Invalid clock');
 if(snapshot===null)return unavailable('idle');
 const s=snapshot?.run,m=snapshot?.monitor;
 if(!s||!m||s.scope!==repository||m.scope!==repository||m.runId!==s.runId||s.version!==1||!phases.has(s.phase)||!Number.isInteger(s.attempts)||!Number.isInteger(s.maxAttempts)||s.maxAttempts<1||s.maxAttempts>MAX_ATTEMPTS||s.attempts<0||s.attempts>s.maxAttempts||!Number.isInteger(m.polls)||m.polls<0||m.polls>MAX_POLLS||typeof s.stopRequested!=='boolean'||!time(s.updatedAt)||s.updatedAt>now||!time(s.expiresAt)||!(s.nextAt===null||time(s.nextAt))||!(m.nextPollAt===null||time(m.nextPollAt))||m.reservation!==null&&!time(m.reservation?.at))return unavailable('unavailable');
 const wake=schedulerWake(s,m,now);
 return {...base,state:s.phase,attempts:s.attempts,maxAttempts:s.maxAttempts,polls:m.polls,maxPolls:MAX_POLLS,nextWakeAt:time(wake)?wake:null,stopRequested:s.stopRequested};
}
// Optional namespace must be configured separately after cost qualification.
export async function readCloudStatus(env,repository,now){
 if(!env.CLOUD_REFERENCE)return {...cloudStatus(repository,null,now),state:'not_configured'};
 try{
  const stub=env.CLOUD_REFERENCE.get(env.CLOUD_REFERENCE.idFromName(repository.toLowerCase()));
  return await stub.status(repository,now);
 }catch{return {...cloudStatus(repository,null,now),state:'unavailable'};}
}
