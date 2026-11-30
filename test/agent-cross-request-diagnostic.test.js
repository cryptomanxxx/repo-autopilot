import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {crossRequestDiagnostic,inspectCrossRequestDiagnostic} from '../worker/src/agent-cross-request-diagnostic.js';
test('separate invocations preserve a signed observation, reject replay and clean only diagnostic tables',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec("CREATE TABLE symphony_session (snapshot TEXT); INSERT INTO symphony_session VALUES ('keep')");
  const invoke=(phase,expectedRunId)=>crossRequestDiagnostic({exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows};}},fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}},phase,expectedRunId);
  assert.equal((await invoke('read')).state,'blocked');
  const first=await invoke('record');assert.equal(first.state,'recorded-reference');
  assert.equal((await invoke('record')).state,'blocked');
  assert.equal((await invoke('finish')).state,'blocked');
  const snapshot=()=>JSON.stringify(db.prepare("SELECT run_id,wire,phase FROM diagnostic_cross_v1_experiment").all());
  const before=snapshot();
  for(const id of [undefined,null,'bad','0'.repeat(32),first.runId.toUpperCase()]){
   if(id===first.runId)continue;
   assert.equal((await invoke('read',id)).state,'blocked');
   assert.equal((await invoke('finish',id)).state,'blocked');
   assert.equal(snapshot(),before);
  }
  assert.equal((await invoke('finish',first.runId)).state,'blocked');
  const second=await invoke('read',first.runId);assert.equal(second.state,'read-reference');assert.equal(second.runId,first.runId);
  const afterRead=snapshot();
  assert.equal((await invoke('finish','0'.repeat(32))).state,'blocked');assert.equal(snapshot(),afterRead);
  const third=await invoke('finish',first.runId);assert.equal(third.state,'reference-passed');assert.equal(third.runId,first.runId);assert.equal(third.replayRejected,true);assert.equal(third.cleanup,true);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'diagnostic_cross_v1_%'").get().n,0);
  assert.equal(db.prepare('SELECT snapshot FROM symphony_session').get().snapshot,'keep');
  assert.equal((await invoke('finish',first.runId)).state,'blocked');
  const next=await invoke('record');assert.equal(next.state,'recorded-reference');assert.notEqual(next.runId,first.runId);
  assert.equal((await invoke('read',first.runId)).state,'blocked');
  assert.equal((await invoke('read',next.runId)).state,'read-reference');
  assert.equal((await invoke('finish',first.runId)).state,'blocked');
  assert.equal((await invoke('finish',next.runId)).state,'reference-passed');
 }finally{db.close();}
});

test('inspection exposes only bounded metadata, never mutates diagnostic storage',async()=>{
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows};}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 const inspect=()=>inspectCrossRequestDiagnostic(sql,tx);
 try{
  assert.equal(inspect().state,'empty');
  db.exec('CREATE TABLE diagnostic_cross_v1_experiment (slot INTEGER,run_id TEXT,wire TEXT,phase TEXT)');
  assert.equal(inspect().state,'incomplete');
  db.exec('DROP TABLE diagnostic_cross_v1_experiment');
  const first=await crossRequestDiagnostic(sql,tx,'record');assert.equal(first.state,'recorded-reference');
  const before=db.prepare('SELECT * FROM diagnostic_cross_v1_experiment').all();
  const observed=inspect();assert.equal(observed.state,'occupied');assert.equal(observed.runId,first.runId);assert.equal(observed.phase,'recorded');
  assert.deepEqual(Object.keys(observed).sort(),['state','runId','phase','synthetic','liveVerified','dispatchAuthorized','journalWriteAuthorized'].sort());
  assert.deepEqual(db.prepare('SELECT * FROM diagnostic_cross_v1_experiment').all(),before);
  assert.equal((await crossRequestDiagnostic(sql,tx,'read',observed.runId)).state,'read-reference');assert.equal(inspect().phase,'read');
  assert.equal((await crossRequestDiagnostic(sql,tx,'finish',observed.runId)).state,'reference-passed');assert.equal(inspect().state,'empty');
 }finally{db.close();}
});
