import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {SymphonyJournal} from '../worker/src/symphony-journal.js';
import {SymphonyObservationJournal} from '../worker/src/symphony-observation-journal.js';
import {encodeSignedObservation,receiveObservationReference} from '../worker/src/agent-observation-transport.js';
import {receiptActivity} from '../worker/src/symphony-receipt-projection.js';
test('reference projection requires matching persisted receipt after signed ingestion',async()=>{
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...args){return {toArray:()=>db.prepare(q).all(...args)};}};
 // Execute writes eagerly, just as Durable Object SQL does.
 const adapter={exec(q,...args){const rows=sql.exec(q,...args).toArray();return {toArray:()=>rows};}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 const plan={state:'loaded',repository:'owner/repo',sha:'a'.repeat(40),groups:[{items:[{id:'RA-GRAPH-06'}]}]};
 const project=()=>receiptActivity(adapter,tx,plan,3000);
 try{
  assert.equal(project().state,'unavailable');
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table'").get().n,0);
  const j=new SymphonyJournal(adapter,tx),receiver=new SymphonyObservationJournal(adapter,tx,()=>3000);
  const s=j.start({repository:plan.repository,sessionId:'run',planSha:plan.sha,milestoneIds:['RA-GRAPH-06'],durationMinutes:15,maxAgents:1,now:1000});
  j.advance({type:'reserve',repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:0,agentId:'agent',milestoneId:'RA-GRAPH-06'},2000);
  assert.deepEqual(project().activities,[]);
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const spki=Buffer.from(await crypto.subtle.exportKey('spki',keys.publicKey)).toString('hex');
  receiver.register('agent',spki,90000);
  const o={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,sessionRevision:1,agentId:'agent',agentRevision:1,milestoneId:'RA-GRAPH-06',observedAt:3000,status:'running',pr:null};
  const wire=await encodeSignedObservation(o,keys.privateKey);
  assert.equal((await receiveObservationReference(wire,receiver)).state,'recorded-reference');
  const before=JSON.stringify(j.history()),r=project();
  assert.equal(r.state,'reference');assert.equal(r.activities.length,1);
  assert.equal(r.activities[0].receiptRevision,2);assert.equal(r.activities[0].milestoneId,'RA-GRAPH-06');
  for(const k of ['liveVerified','dispatchAuthorized','journalWriteAuthorized'])assert.equal(r[k],false);
  assert.equal((await receiveObservationReference(wire,receiver)).state,'blocked');
  assert.deepEqual(project(),r);assert.equal(JSON.stringify(j.history()),before);
  const receipt=receiver.receipts()[0];
  db.prepare('UPDATE symphony_observation_receipts SET snapshot=?').run(JSON.stringify({...receipt,milestoneId:'wrong'}));
  assert.equal(project().state,'unavailable');
  db.prepare('DELETE FROM symphony_observation_receipts').run();
  assert.equal(project().state,'unavailable');
 }finally{db.close();}
});
