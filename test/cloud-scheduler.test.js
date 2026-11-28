import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createCloudRun,CloudJournal} from '../worker/src/cloud-journal.js';
import {CloudScheduler,schedulerStep,schedulerWake,MAX_POLLS,POLL_INTERVAL} from '../worker/src/cloud-scheduler.js';
const now=1000,scope='owner/repo',runId='run-one',job='ocid1.ormjob.oc1.eu-stockholm-1.synthetic';
const start=()=>({run:createCloudRun({scope,runId,now}),monitor:{scope,runId,polls:0,nextPollAt:null,reservation:null}});
const evidence={scope,runId,freeVerified:true,noPaidFallback:true,operatorApproved:true,stackPinned:true,inventoryComplete:true,noActiveJob:true,instanceAbsent:true,observedAt:now,validUntil:now+60000};
const step=(s,type,extra={},at=now)=>schedulerStep(s.run,s.monitor,{scope,runId,revision:s.run.revision,type,...extra},at);
const intent=()=>step(start(),'wake',{evidence});
const reserved=()=>step(intent(),'wake');
const observation=(s,extra,at=now)=>step(s,'observation',{number:s.monitor.reservation.number,token:s.monitor.reservation.token,job:s.monitor.reservation.job,...extra},at);
test('first wake persists intent, recovered intent only reserves reconciliation',()=>{
 const i=intent();assert.equal(i.action,'SIMULATED_INTENT_RECORDED');assert.equal(i.run.phase,'intent');
 const p=step(i,'wake');assert.equal(p.run.phase,'reconcile_required');assert.equal(p.action,'SIMULATED_OBSERVATION_RESERVED');assert.equal(p.monitor.polls,1);
 assert.equal(step(p,'wake').action,'NONE');
});
test('unknown job never authorizes resubmission',()=>{
 const p=reserved(),n=observation(p,{observation:'not_found'});
 assert.equal(n.run.phase,'reconcile_required');assert.equal(schedulerWake(n.run,n.monitor,now),now+POLL_INTERVAL);assert.equal(step(n,'wake',{},now+1).action,'NONE');
});
test('exact observation binding and terminal Plan result',()=>{
 const p=reserved();
 assert.throws(()=>observation(p,{observation:'bound',boundJob:job,exactBindingVerified:false}));
 const q=observation(p,{observation:'bound',boundJob:job,exactBindingVerified:true});
 assert.equal(q.run.phase,'job_pending');assert.equal(q.run.job,job);
 const a=step(q,'wake',{},now+POLL_INTERVAL);
 const n=observation(a,{observation:'terminal',terminalVerified:true,outcome:'plan_qualified',planDigest:'a'.repeat(64),validatedAt:now+POLL_INTERVAL},now+POLL_INTERVAL);
 assert.equal(n.run.phase,'plan_ready');assert.equal(n.monitor.reservation,null);
});
test('expired reservation recovers without repeating submission or accepting late response',()=>{
 const p=reserved(),n=step(p,'wake',{},now+30000);
 assert.equal(n.action,'NONE');assert.equal(n.run.phase,'reconcile_required');assert.equal(n.monitor.polls,1);assert.equal(n.monitor.reservation,null);
 assert.throws(()=>observation(p,{observation:'not_found'},now+30000));
 assert.throws(()=>step(n,'observation',{number:1,token:p.monitor.reservation.token,job:null,observation:'not_found'},now+30000));
});
test('stop fences observation but preserves unresolved intent',()=>{
 const p=reserved(),n=step(p,'stop');
 assert.equal(n.run.stopRequested,true);assert.equal(n.run.phase,'reconcile_required');assert.equal(n.monitor.reservation,null);
 assert.throws(()=>schedulerStep(n.run,n.monitor,{scope,runId,revision:p.run.revision,type:'observation'},now));
 const q=step(n,'wake',{},now+POLL_INTERVAL);assert.equal(q.action,'SIMULATED_OBSERVATION_RESERVED');assert.equal(q.run.stopRequested,true);
});
test('poll cap and run deadline suspend automatic wakes without claiming stopped',()=>{
 const p=reserved(),n=observation(p,{observation:'not_found'});
 assert.equal(schedulerWake(n.run,{...n.monitor,polls:MAX_POLLS},now),null);
 assert.equal(schedulerWake(n.run,n.monitor,n.run.expiresAt),null);
 assert.equal(n.run.phase,'reconcile_required');
 assert.equal(schedulerWake(start().run,{...start().monitor,polls:MAX_POLLS},now),null);
});
test('SQLite persists reservation and both revisions together',()=>{
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...args){const s=db.prepare(q);if(q.startsWith('SELECT'))return {toArray:()=>s.all(...args)};s.run(...args);return {toArray:()=>[]};}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
 try{
  const j=new CloudJournal(sql,tx);j.start({scope,runId,now});
  const scheduler=new CloudScheduler(sql,tx);scheduler.adopt();assert.throws(()=>scheduler.adopt());
  const i=scheduler.advance({scope,runId,revision:0,type:'wake',evidence},now);
  const p=scheduler.advance({scope,runId,revision:i.run.revision,type:'wake'},now);
  const restored=new CloudScheduler(sql,tx);assert.deepEqual(restored.load(),{run:p.run,monitor:p.monitor});
  assert.throws(()=>restored.advance({scope,runId,revision:0,type:'stop'},now));
 }finally{db.close();}
});

test('Plan-to-Apply retains observation cooldown through intent recording and repeated wakes',()=>{
 const p=reserved();
 const q=observation(p,{observation:'bound',boundJob:job,exactBindingVerified:true});
 const a=step(q,'wake',{},now+POLL_INTERVAL);
 const completed=now+POLL_INTERVAL+1000,planDigest='a'.repeat(64);
 const n=observation(a,{observation:'terminal',terminalVerified:true,outcome:'plan_qualified',planDigest,validatedAt:completed},completed);
 assert.equal(n.run.phase,'plan_ready');
 assert.equal(n.monitor.nextPollAt,completed+POLL_INTERVAL);
 const apply=step(n,'wake',{evidence:{...evidence,observedAt:completed,validUntil:completed+120000,planJob:job,planDigest,planQualified:true}},completed);
 assert.equal(apply.action,'SIMULATED_INTENT_RECORDED');
 assert.equal(apply.run.intent.op,'APPLY');
 assert.equal(apply.monitor.nextPollAt,completed+POLL_INTERVAL);
 assert.equal(schedulerWake(apply.run,apply.monitor,completed),completed+POLL_INTERVAL);
 for(const at of [completed,completed+POLL_INTERVAL-1]){
  const early=step(apply,'wake',{},at);
  assert.equal(early.action,'NONE');assert.equal(early.monitor.polls,2);assert.equal(early.monitor.reservation,null);
 }
 const due=step(apply,'wake',{},completed+POLL_INTERVAL);
 assert.equal(due.action,'SIMULATED_OBSERVATION_RESERVED');assert.equal(due.monitor.polls,3);
 assert.equal(due.run.phase,'reconcile_required');
});
