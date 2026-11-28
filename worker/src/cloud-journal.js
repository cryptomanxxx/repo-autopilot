// Offline durable journal reference. No transport, alarm binding, or production authority.
import {INTERVAL,MAX_ATTEMPTS,WINDOW} from './cloud-retry.js';
const validTime=n=>Number.isSafeInteger(n)&&n>=0;
const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const jobId=v=>typeof v==='string'&&/^ocid1\.ormjob\.oc1\.eu-stockholm-1\.[a-z0-9]{1,200}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const scopeOk=v=>typeof v==='string'&&/^[\w.-]+\/[\w.-]+$/.test(v);
const terminal=new Set(['succeeded','stopped','blocked','exhausted']);
const fail=()=>{throw new Error('Rejected journal transition');};
export function createCloudRun({scope,runId,now,maxAttempts=MAX_ATTEMPTS}){
 if(!scopeOk(scope)||!token(runId)||!validTime(now)||!validTime(now+WINDOW)||!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>MAX_ATTEMPTS)fail();
 return {version:1,scope,runId,revision:0,phase:'waiting',attempts:0,maxAttempts,createdAt:now,updatedAt:now,expiresAt:now+WINDOW,nextAt:now,stopRequested:false,intent:null,plan:null,job:null};
}
function ready(s,e,now){
 return e?.scope===s.scope&&e.runId===s.runId&&e.freeVerified===true&&e.noPaidFallback===true&&e.operatorApproved===true&&e.stackPinned===true&&e.inventoryComplete===true&&e.noActiveJob===true&&e.instanceAbsent===true&&validTime(e.observedAt)&&e.observedAt<=now&&now-e.observedAt<=60000&&validTime(e.validUntil)&&now<e.validUntil;
}
export function cloudTransition(s,event,now){
 if(!s||!event||event.scope!==s.scope||event.runId!==s.runId||event.revision!==s.revision||!validTime(now)||now<s.updatedAt||terminal.has(s.phase))fail();
 const n={...s,revision:s.revision+1,updatedAt:now};
 const close=phase=>({...n,phase,nextAt:null,intent:null,plan:null,job:null});
 if(event.type==='stop'){
  if(s.phase==='waiting'||s.phase==='plan_ready')return {...close('stopped'),stopRequested:true};
  return {...n,stopRequested:true,nextAt:null};
 }
 if(event.type==='tick'){
  if(!['waiting','plan_ready'].includes(s.phase))return s; // never resubmit ambiguous intent
  if(s.stopRequested)return close('stopped');
  if(now>=s.expiresAt||s.phase==='waiting'&&s.attempts>=s.maxAttempts)return close('exhausted');
  if(s.nextAt!==null&&now<s.nextAt)return s;
  if(!ready(s,event.evidence,now))return close('blocked');
  const op=s.phase==='waiting'?'PLAN':'APPLY';
  if(op==='APPLY'&&(!s.plan||now-s.plan.validatedAt>300000||event.evidence.planJob!==s.plan.job||event.evidence.planDigest!==s.plan.digest||event.evidence.planQualified!==true))return close('blocked');
  const attempt=op==='PLAN'?s.attempts+1:s.attempts;
  return {...n,phase:'intent',attempts:attempt,nextAt:null,intent:{op,token:s.runId+'-'+attempt+'-'+op,planJob:op==='APPLY'?s.plan.job:null,planDigest:op==='APPLY'?s.plan.digest:null},job:null};
 }
 // An acknowledgement binds the exact persisted intent. It is not a permission to submit.
 if(event.type==='ack'){
  if(s.phase!=='intent'||event.token!==s.intent?.token||!jobId(event.job)||event.job===s.plan?.job)fail();
  return {...n,phase:'job_pending',job:event.job};
 }
 if(event.type==='ambiguous'){
  if(s.phase!=='intent'||event.token!==s.intent?.token)fail();
  return {...n,phase:'reconcile_required',nextAt:null};
 }
 if(event.type==='reconcile'){
  if(s.phase!=='reconcile_required'||event.token!==s.intent?.token||event.exactBindingVerified!==true||!jobId(event.job)||event.job===s.plan?.job)fail();
  return {...n,phase:'job_pending',job:event.job};
 }
 if(event.type==='result'){
  if(s.phase!=='job_pending'||event.job!==s.job||event.token!==s.intent?.token||event.terminalVerified!==true)fail();
  if(s.intent.op==='PLAN'){
   if(event.outcome!=='plan_qualified')return close('blocked');
   if(s.stopRequested)return close('stopped');
   if(!digest(event.planDigest)||!validTime(event.validatedAt)||event.validatedAt>now||now-event.validatedAt>300000)return close('blocked');
   if(now>=s.expiresAt)return close('exhausted');
   return {...n,phase:'plan_ready',plan:{job:s.job,digest:event.planDigest,validatedAt:event.validatedAt},job:null,intent:null,nextAt:now};
  }
  if(event.outcome==='instance_verified')return close('succeeded');
  if(event.outcome!=='confirmed_host_capacity')return close('blocked');
  if(s.stopRequested)return close('stopped');
  if(s.attempts>=s.maxAttempts||now+INTERVAL>=s.expiresAt)return close('exhausted');
  return {...close('waiting'),nextAt:now+INTERVAL};
 }
 return fail();
}
// Storage contract: synchronous SQLite transaction supplied by the owning isolated DO.
// No external side effects inside transaction; stale revisions reject, including duplicate alarms.
export class CloudJournal{
 constructor(sql,transaction){
  this.sql=sql;this.transaction=transaction;
  sql.exec('CREATE TABLE IF NOT EXISTS cloud_run (slot INTEGER PRIMARY KEY CHECK(slot=1), snapshot TEXT NOT NULL)');
 }
 load(){const row=this.sql.exec('SELECT snapshot FROM cloud_run WHERE slot=1').toArray()[0];return row?JSON.parse(row.snapshot):null;}
 start(config){return this.transaction(()=>{if(this.load()!==null)fail();const s=createCloudRun(config);this.sql.exec('INSERT INTO cloud_run(slot,snapshot) VALUES(1,?)',JSON.stringify(s));return s;});}
 advance(event,now){return this.transaction(()=>{const s=this.load();if(!s)fail();const n=cloudTransition(s,event,now);if(n!==s)this.sql.exec('UPDATE cloud_run SET snapshot=? WHERE slot=1',JSON.stringify(n));return n;});}
}
// Advisory wake-up only; no alarm is installed and no dispatch occurs.
export function nextCloudWake(s){return s&&!s.stopRequested&&['waiting','plan_ready'].includes(s.phase)?Math.min(s.nextAt,s.expiresAt):null;}
