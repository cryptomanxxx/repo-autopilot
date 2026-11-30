import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {crossRequestDiagnostic} from '../worker/src/agent-cross-request-diagnostic.js';
test('separate invocations preserve a signed observation, reject replay and clean only diagnostic tables',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec("CREATE TABLE symphony_session (snapshot TEXT); INSERT INTO symphony_session VALUES ('keep')");
  const invoke=phase=>crossRequestDiagnostic({exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows};}},fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}},phase);
  assert.equal((await invoke('read')).state,'blocked');
  const first=await invoke('record');assert.equal(first.state,'recorded-reference');
  assert.equal((await invoke('record')).state,'blocked');
  assert.equal((await invoke('finish')).state,'blocked');
  const second=await invoke('read');assert.equal(second.state,'read-reference');assert.equal(second.runId,first.runId);
  const third=await invoke('finish');assert.equal(third.state,'reference-passed');assert.equal(third.runId,first.runId);assert.equal(third.replayRejected,true);assert.equal(third.cleanup,true);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'diagnostic_cross_v1_%'").get().n,0);
  assert.equal(db.prepare('SELECT snapshot FROM symphony_session').get().snapshot,'keep');
  assert.equal((await invoke('finish')).state,'blocked');
 }finally{db.close();}
});
