import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createCloudRun,cloudTransition,CloudJournal,nextCloudWake} from '../worker/src/cloud-journal.js';
import {INTERVAL,WINDOW} from '../worker/src/cloud-retry.js';
const now=1000,scope='owner/repo',runId='run-one',sha='a'.repeat(64);
const start=()=>createCloudRun({scope,runId,now});
const evidence=(at,extra={})=>({scope,runId,freeVerified:true,noPaidFallback:true,operatorApproved:true,stackPinned:true,inventoryComplete:true,noActiveJob:true,instanceAbsent:true,observedAt:at,validUntil:at+60000,...extra});
const event=(s,type,extra={})=>({scope:s.scope,runId:s.runId,revision:s.revision,type,...extra});
const step=(s,type,extra={},at=now)=>cloudTransition(s,event(s,type,extra),at);
const planIntent=()=>step(start(),'tick',{evidence:evidence(now)});
const pending=(s,job)=>step(s,'ack',{token:s.intent.token,job});
const result=(s,outcome,extra={},at=now)=>step(s,'result',{job:s.job,token:s.intent.token,terminalVerified:true,outcome,...extra},at);
const planReady=()=>result(pending(planIntent(),'plan-one'),'plan_qualified',{planDigest:sha,validatedAt:now});
const applyIntent=()=>step(planReady(),'tick',{evidence:evidence(now,{planJob:'plan-one',planDigest:sha,planQualified:true})});
test('Plan and Apply have distinct persisted intent and exact plan binding',()=>{
 const p=planIntent(),a=applyIntent();
 assert.equal(p.intent.op,'PLAN');assert.equal(a.intent.op,'APPLY');assert.notEqual(p.intent.token,a.intent.token);assert.equal(a.intent.planJob,'plan-one');assert.equal(a.intent.planDigest,sha);assert.equal(a.attempts,1);
 assert.equal(result(pending(a,'apply-one'),'instance_verified').phase,'succeeded');
});
test('unknown or stale evidence blocks and cannot schedule',()=>{
 for(const extra of [{freeVerified:false},{inventoryComplete:false},{noActiveJob:false},{observedAt:0,validUntil:now},{runId:'other'}]){
  const n=step(start(),'tick',{evidence:evidence(now,extra)});assert.equal(n.phase,'blocked');assert.equal(nextCloudWake(n),null);
 }
 const n=step(planReady(),'tick',{evidence:evidence(now,{planJob:'wrong',planDigest:sha,planQualified:true})});assert.equal(n.phase,'blocked');
});
test('duplicate tick cannot create another intent; ambiguous result requires exact reconciliation',()=>{
 const p=planIntent();assert.equal(step(p,'tick',{evidence:evidence(now)}),p);
 const a=step(p,'ambiguous',{token:p.intent.token});assert.equal(nextCloudWake(a),null);assert.equal(step(a,'tick'),a);
 assert.throws(()=>step(a,'reconcile',{token:p.intent.token,job:'job',exactBindingVerified:false}));
 const q=step(a,'reconcile',{token:p.intent.token,job:'job',exactBindingVerified:true});assert.equal(q.phase,'job_pending');assert.equal(q.job,'job');
});
test('only confirmed Apply capacity failure schedules bounded retry',()=>{
 const p=pending(applyIntent(),'apply-one');
 const retry=result(p,'confirmed_host_capacity');assert.equal(retry.phase,'waiting');assert.equal(nextCloudWake(retry),now+INTERVAL);assert.equal(step(retry,'tick',{},now+1),retry);
 assert.equal(result(p,'unknown').phase,'blocked');
 assert.equal(result(pending(planIntent(),'plan-one'),'confirmed_host_capacity').phase,'blocked');
 assert.equal(result(p,'confirmed_host_capacity',{},now+WINDOW-1).phase,'exhausted');
});
test('stop preserves active job and suppresses retry or subsequent Apply',()=>{
 const p=step(pending(planIntent(),'plan-one'),'stop');assert.equal(p.stopRequested,true);assert.equal(result(p,'plan_qualified',{planDigest:sha,validatedAt:now}).phase,'stopped');
 const a=step(pending(applyIntent(),'apply-one'),'stop');assert.equal(result(a,'confirmed_host_capacity').phase,'stopped');assert.equal(result(a,'instance_verified').phase,'succeeded');
 assert.equal(step(planReady(),'stop').phase,'stopped');
});
test('stale revision foreign scope and mismatched terminal result reject',()=>{
 const p=planIntent();assert.throws(()=>cloudTransition(p,event(start(),'tick'),now));assert.throws(()=>cloudTransition(p,{...event(p,'stop'),scope:'other/repo'},now));assert.throws(()=>step(p,'ack',{token:'wrong',job:'one'}));
 const q=pending(p,'one');assert.throws(()=>step(q,'result',{job:'two',token:p.intent.token,terminalVerified:true,outcome:'plan_qualified'}));
});
test('SQLite journal survives logic reconstruction and rejects duplicate start or old revision',()=>{
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...args){const stmt=db.prepare(q);if(q.startsWith('SELECT'))return {toArray:()=>stmt.all(...args)};stmt.run(...args);return {toArray:()=>[]};}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
 try{const j=new CloudJournal(sql,tx);const s=j.start({scope,runId,now});const e=event(s,'tick',{evidence:evidence(now)});const p=j.advance(e,now);const restored=new CloudJournal(sql,tx);assert.deepEqual(restored.load(),p);assert.throws(()=>restored.advance(e,now));assert.throws(()=>restored.start({scope,runId:'other',now}));assert.deepEqual(restored.load(),p);}finally{db.close();}
});
