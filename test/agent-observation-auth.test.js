import test from 'node:test';
import assert from 'node:assert/strict';
import {createSymphonySession,symphonyTransition} from '../worker/src/symphony-journal.js';
import {observationBytes,verifyAgentObservation} from '../worker/src/agent-observation-auth.js';
async function fixture(){
 const initial=createSymphonySession({repository:'owner/repo',sessionId:'session-1',planSha:'a'.repeat(40),milestoneIds:['one'],durationMinutes:15,maxAgents:1,now:1000});
 const s=symphonyTransition(initial,{type:'reserve',repository:initial.repository,sessionId:initial.sessionId,planSha:initial.planSha,revision:0,agentId:'agent-1',milestoneId:'one'},2000);
 const o={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,sessionRevision:s.revision,agentId:'agent-1',agentRevision:1,milestoneId:'one',observedAt:2500,status:'running',pr:42};
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const b={repository:o.repository,sessionId:o.sessionId,planSha:o.planSha,agentId:o.agentId,milestoneId:o.milestoneId,issuedAt:2000,expiresAt:90000,revoked:false,key:keys.publicKey};
 const sign=async v=>new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,observationBytes(v)));
 return {session:s,binding:b,observation:o,signature:await sign(o),now:3000,sign};
}
test('real cryptographic verification produces only a reference event',async()=>{
 const f=await fixture(),r=await verifyAgentObservation(f);
 assert.equal(r.state,'signature-verified-reference');assert.equal(r.event.pr,42);
 assert.equal(r.liveVerified,false);assert.equal(r.journalWriteAuthorized,false);assert.equal(r.dispatchAuthorized,false);
 assert.equal(f.session.agents[0].status,'reserved');
});
test('tampering, wrong key and extra fields fail closed',async()=>{
 const f=await fixture(),other=await fixture();
 for(const patch of [{observation:{...f.observation,pr:43}},{binding:{...f.binding,key:other.binding.key}},{observation:{...f.observation,liveVerified:true}},{signature:new Uint8Array(64)}])assert.equal((await verifyAgentObservation({...f,...patch})).state,'blocked');
});
test('valid signature cannot cross assignment or session scope',async()=>{
 const f=await fixture();
 for(const patch of [{agentId:'agent-2'},{milestoneId:'other'},{sessionId:'other'},{repository:'other/repo'},{planSha:'b'.repeat(40)},{agentRevision:2}]){
  const observation={...f.observation,...patch};assert.equal((await verifyAgentObservation({...f,observation,signature:await f.sign(observation)})).state,'blocked');
 }
});
test('expired, revoked, stopped and stale observations are rejected',async()=>{
 const f=await fixture();
 for(const patch of [{now:32501},{now:90000},{binding:{...f.binding,revoked:true}},{session:{...f.session,stopRequested:true}},{session:{...f.session,clockFault:true}},{now:2499}])assert.equal((await verifyAgentObservation({...f,...patch})).state,'blocked');
});
test('replay after journal revision advance and terminal observation is blocked',async()=>{
 const f=await fixture(),r=await verifyAgentObservation(f);
 const next=symphonyTransition(f.session,r.event,f.now);
 assert.equal((await verifyAgentObservation({...f,session:next})).state,'blocked');
 const terminal={...f.session,agents:[{...f.session.agents[0],status:'completed'}]};
 assert.equal((await verifyAgentObservation({...f,session:terminal})).state,'blocked');
});

test('mutation during asynchronous signature verification cannot change the authenticated event',async()=>{
 const f=await fixture();
 const pending=verifyAgentObservation(f);
 f.observation.status='completed';f.observation.pr=999;f.observation.observedAt=2999;
 const result=await pending;
 assert.equal(result.state,'signature-verified-reference');
 assert.equal(result.event.status,'running');assert.equal(result.event.pr,42);assert.equal(result.reportedAt,2500);
});
test('observation accessors and unexpected nonenumerable fields fail closed',async()=>{
 const f=await fixture();let reads=0;
 const observation={...f.observation};Object.defineProperty(observation,'pr',{get(){reads++;return 42;},enumerable:true});
 assert.equal((await verifyAgentObservation({...f,observation})).state,'blocked');assert.equal(reads,0);
 const extra={...f.observation};Object.defineProperty(extra,'extra',{value:true});
 assert.equal((await verifyAgentObservation({...f,observation:extra})).state,'blocked');
});
