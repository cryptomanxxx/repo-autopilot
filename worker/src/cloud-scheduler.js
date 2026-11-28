// Offline scheduler reference. No OCI transport, actual alarm or production binding.
// One transaction per wake; persisted poll reservation precedes any future observation.
import {CloudJournal,cloudTransition,nextCloudWake} from './cloud-journal.js';
export const POLL_INTERVAL=60000;
export const MAX_POLLS=120;
const terminal=new Set(['succeeded','stopped','blocked','exhausted']);
const time=n=>Number.isSafeInteger(n)&&n>=0;
const reject=()=>{throw new Error('Rejected scheduler transition');};
function bound(s,e){return e?.scope===s.scope&&e.runId===s.runId&&e.revision===s.revision;}
function observable(s){return ['intent','reconcile_required','job_pending'].includes(s.phase);}
function initial(s){return {scope:s.scope,runId:s.runId,polls:0,nextPollAt:null,reservation:null};}
function valid(s,m){return m?.scope===s.scope&&m.runId===s.runId&&Number.isInteger(m.polls)&&m.polls>=0&&m.polls<=MAX_POLLS;}
export function schedulerWake(s,m,now){
 if(!s||!valid(s,m)||!time(now)||now<s.updatedAt||terminal.has(s.phase))return null;
 if(!observable(s))return m.polls>=MAX_POLLS?null:nextCloudWake(s);
 if(m.reservation)return m.reservation.at+30000;
 if(m.polls>=MAX_POLLS||now>=s.expiresAt)return null;
 return Math.min(m.nextPollAt??now,s.expiresAt);
}
// A persisted intent encountered on recovery is uncertain, not a fresh submission.
export function schedulerStep(s,m,event,now){
 if(!valid(s,m)||!bound(s,event)||!time(now)||now<s.updatedAt)reject();
 if(event.type==='wake'){
  const due=schedulerWake(s,m,now);
  if(due===null||now<due)return {run:s,monitor:m,action:'NONE'};
  if(!observable(s)){
   if(m.polls>=MAX_POLLS&&now<s.expiresAt)return {run:s,monitor:m,action:'NONE'};
   const run=cloudTransition(s,{...event,type:'tick'},now);
   return {run,monitor:{...m,nextPollAt:null,reservation:null},action:run.phase==='intent'?'SIMULATED_INTENT_RECORDED':'NONE'};
  }
  if(m.reservation)return {run:s,monitor:{...m,reservation:null,nextPollAt:now+POLL_INTERVAL},action:'NONE'};
  if(now>=s.expiresAt)return {run:s,monitor:m,action:'NONE'};
  const run=s.phase==='intent'?cloudTransition(s,{...event,type:'ambiguous',token:s.intent.token},now):s;
  const reservation={number:m.polls+1,revision:run.revision,token:run.intent.token,job:run.job,at:now};
  return {run,monitor:{...m,polls:m.polls+1,nextPollAt:null,reservation},action:'SIMULATED_OBSERVATION_RESERVED'};
 }
 if(event.type==='observation'){
  const p=m.reservation;
  if(!p||event.number!==p.number||event.token!==p.token||event.job!==p.job||s.revision!==p.revision||now<p.at||now-p.at>=30000)reject();
  let run=s;
  if(event.observation==='pending'||event.observation==='not_found'){
   // No absence-based resubmission. Missing job remains unresolved.
   if(event.observation==='pending'&&s.phase!=='job_pending'||event.observation==='not_found'&&s.phase!=='reconcile_required')reject();
  }else if(event.observation==='bound'){
   if(s.phase!=='reconcile_required')reject();
   run=cloudTransition(s,{...event,type:'reconcile',job:event.boundJob,exactBindingVerified:event.exactBindingVerified},now);
  }else if(event.observation==='terminal'){
   run=cloudTransition(s,{...event,type:'result'},now);
  }else reject();
  return {run,monitor:{...m,reservation:null,nextPollAt:observable(run)?now+POLL_INTERVAL:null},action:'NONE'};
 }
 if(event.type==='abandon_observation'){
  if(!m.reservation||event.number!==m.reservation.number||event.token!==m.reservation.token||now<m.reservation.at+30000)reject();
  return {run:s,monitor:{...m,reservation:null,nextPollAt:now+POLL_INTERVAL},action:'NONE'};
 }
 if(event.type==='stop'){
  const run=cloudTransition(s,event,now);
  // An outstanding observation is fenced by the new revision. Do not lose the active job.
  return {run,monitor:{...m,reservation:null,nextPollAt:observable(run)?now+POLL_INTERVAL:null},action:'NONE'};
 }
 return reject();
}
// Own isolated storage slot, not the existing chat DO. Synchronous injected transaction.
export class CloudScheduler{
 constructor(sql,transaction){
  this.sql=sql;this.transaction=transaction;
  this.journal=new CloudJournal(sql,transaction);
  sql.exec('CREATE TABLE IF NOT EXISTS cloud_monitor (slot INTEGER PRIMARY KEY CHECK(slot=1), snapshot TEXT NOT NULL)');
 }
 load(){
  const run=this.journal.load();
  const row=this.sql.exec('SELECT snapshot FROM cloud_monitor WHERE slot=1').toArray()[0];
  const monitor=row?JSON.parse(row.snapshot):null;
  if(!run&&!monitor)return null;
  if(!run||!valid(run,monitor))reject();
  return {run,monitor};
 }
 // Existing journal can be adopted explicitly; no implicit recovery or production scheduling.
 adopt(){
  return this.transaction(()=>{
   const run=this.journal.load();
   if(!run||this.sql.exec('SELECT snapshot FROM cloud_monitor WHERE slot=1').toArray().length)reject();
   const monitor=initial(run);
   this.sql.exec('INSERT INTO cloud_monitor(slot,snapshot) VALUES(1,?)',JSON.stringify(monitor));
   return {run,monitor};
  });
 }
 advance(event,now){
  return this.transaction(()=>{
   const current=this.load();if(!current)reject();
   const next=schedulerStep(current.run,current.monitor,event,now);
   this.sql.exec('UPDATE cloud_run SET snapshot=? WHERE slot=1',JSON.stringify(next.run));
   this.sql.exec('UPDATE cloud_monitor SET snapshot=? WHERE slot=1',JSON.stringify(next.monitor));
   return next;
  });
 }
}
