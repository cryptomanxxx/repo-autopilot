import test from 'node:test';
import assert from 'node:assert/strict';
import {beginRetry,nextRetry,recordAttempt,finishAttempt,stopRetry,INTERVAL,WINDOW} from '../worker/src/cloud-retry.js';
const scope='owner/repo',now=1000;
const start=()=>beginRetry({scope,now});
const evidence={scope,freeVerified:true,noPaidFallback:true,operatorApproved:true,stackPinned:true,noActiveJob:true,instanceAbsent:true,validUntil:now+WINDOW};
test('missing or expired evidence blocks',()=>{for(const key of Object.keys(evidence)){const e={...evidence};delete e[key];assert.equal(nextRetry(start(),e,now),'BLOCK');}assert.equal(nextRetry(start(),{...evidence,validUntil:now},now),'BLOCK');});
test('only simulation permitted',()=>assert.equal(nextRetry(start(),evidence,now),'SIMULATE_PLAN'));
test('one in-flight attempt, exact job binding',()=>{const s=recordAttempt(start(),{job:'one',now});assert.equal(nextRetry(s,evidence,now),'BLOCK');assert.throws(()=>recordAttempt(s,{job:'two',now}));assert.throws(()=>finishAttempt(s,{job:'two',outcome:'instance_verified',now}));});
test('capacity retry delayed, unknown outcome blocked',()=>{const s=recordAttempt(start(),{job:'one',now});const n=finishAttempt(s,{job:'one',outcome:'confirmed_host_capacity',now});assert.equal(n.nextAt,now+INTERVAL);assert.equal(nextRetry(n,evidence,now),'WAIT');assert.equal(finishAttempt(s,{job:'one',outcome:'unknown',now}).state,'blocked');});
test('success and stop prevent retries',()=>{const s=recordAttempt(start(),{job:'one',now});assert.equal(finishAttempt(s,{job:'one',outcome:'instance_verified',now}).state,'succeeded');assert.equal(stopRetry(s).state,'stop_requested');assert.equal(nextRetry(stopRetry(start()),evidence,now),'BLOCK');});
test('bounded attempts and time',()=>{const s=recordAttempt(beginRetry({scope,now,attempts:1}),{job:'one',now});assert.equal(finishAttempt(s,{job:'one',outcome:'confirmed_host_capacity',now}).state,'exhausted');assert.equal(nextRetry(start(),evidence,now+WINDOW),'EXHAUSTED');assert.throws(()=>beginRetry({scope,now,attempts:9}));});

test('stopped in-flight job accepts bound terminal results without retry',()=>{
 const s=stopRetry(recordAttempt(start(),{job:'one',now}));
 assert.equal(s.job,'one');assert.equal(nextRetry(s,evidence,now),'BLOCK');
 assert.throws(()=>finishAttempt(s,{job:'two',outcome:'instance_verified',now}));
 for(const [outcome,state] of [['instance_verified','succeeded'],['confirmed_host_capacity','stopped'],['unknown','blocked']]){
  const n=finishAttempt(s,{job:'one',outcome,now});assert.equal(n.state,state);assert.equal(n.job,null);assert.equal(n.nextAt,null);assert.equal(n.attempts,1);assert.equal(nextRetry(n,evidence,now+INTERVAL),'BLOCK');
  assert.throws(()=>finishAttempt(n,{job:'one',outcome,now}));
 }
});
