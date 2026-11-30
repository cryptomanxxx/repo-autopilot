import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {SymphonyJournal} from '../worker/src/symphony-journal.js';
import {SymphonyObservationJournal} from '../worker/src/symphony-observation-journal.js';
import {receiveObservationReference} from '../worker/src/agent-observation-transport.js';
import {readSymphonyReference,journalActivity} from '../worker/src/symphony-journal-bridge.js';
import {agentActivityModel} from '../worker/public/research-agent-view.js';
const run=promisify(execFile);
test('controlled synthetic child process signs a report that reaches the journal and graph model',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const sql={exec(q,...args){const stmt=db.prepare(q);if(q.startsWith('SELECT'))return {toArray:()=>stmt.all(...args)};stmt.run(...args);}};
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
  const journal=new SymphonyJournal(sql,tx),receiver=new SymphonyObservationJournal(sql,tx,()=>3000);
  const plan={repository:'owner/repo',sha:'a'.repeat(40),state:'loaded',groups:[{title:'RA-GRAPH',items:[{id:'RA-GRAPH-06',state:'partial',pr:null}]}]};
  const initial=journal.start({repository:plan.repository,sessionId:'experiment-1',planSha:plan.sha,milestoneIds:['RA-GRAPH-06'],durationMinutes:15,maxAgents:1,now:1000});
  journal.advance({type:'reserve',repository:initial.repository,sessionId:initial.sessionId,planSha:initial.planSha,revision:0,agentId:'agent-1',milestoneId:'RA-GRAPH-06'},2000);
  // Fixed executable and script; no shell, user inputs, inherited credentials or network calls.
  const {stdout}=await run(process.execPath,[fileURLToPath(new URL('./fixtures/symphony-observation-child.mjs',import.meta.url))],{env:{},timeout:10000,maxBuffer:16384});
  const envelope=JSON.parse(stdout);
  assert.match(envelope.publicKey,/^[a-f0-9]{182}$/);assert.match(envelope.wire,/^(?:[a-f0-9]{2}){1,4096}$/);
  // Trust derives only from the fixed local test child; not a production enrollment protocol.
  receiver.register('agent-1',envelope.publicKey,90000);
  const wire=Buffer.from(envelope.wire,'hex');
  assert.equal((await receiveObservationReference(wire,receiver)).state,'recorded-reference');
  assert.equal((await receiveObservationReference(wire,receiver)).state,'blocked');
  assert.equal(receiver.receipts().length,1);
  const activity=journalActivity(plan,readSymphonyReference(sql),3000);
  assert.equal(activity.state,'reference');assert.equal(activity.liveVerified,false);
  const model=agentActivityModel({...plan,agentActivity:activity});
  assert.equal(model.byMilestone.get('RA-GRAPH-06')[0].status,'running');
  assert.match(model.label,/live agents not verified/);
  assert.equal(plan.groups[0].items[0].state,'partial');
  const stale=journalActivity(plan,readSymphonyReference(sql),64000);
  assert.equal(agentActivityModel({...plan,agentActivity:stale}).byMilestone.get('RA-GRAPH-06')[0].status,'unconfirmed');
  assert.equal(journalActivity({...plan,sha:'b'.repeat(40)},readSymphonyReference(sql),3000).state,'unavailable');
 }finally{db.close();}
});
