import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {integrationDiagnostic} from '../worker/src/agent-integration-diagnostic.js';
const prefix='diagnostic_integration_v1_';
test('integration diagnostic validates full reference chain and cleans only its own namespace',async()=>{
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows};}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 try{
  db.exec("CREATE TABLE symphony_session (snapshot TEXT); INSERT INTO symphony_session VALUES ('keep')");
  const names=()=>db.prepare('SELECT name FROM sqlite_master WHERE type=? ORDER BY name').all('table').map(r=>r.name);
  const before=names();
  const r=await integrationDiagnostic(sql,tx);
  assert.deepEqual(r,{state:'reference-passed',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{reservationExcluded:true,signedIngestion:true,receiptProjection:true,replayRejected:true,revocationDowngrade:true,cleanup:true}});
  assert.deepEqual(names(),before);
  assert.equal(db.prepare('SELECT snapshot FROM symphony_session').get().snapshot,'keep');
  db.exec("CREATE TABLE "+prefix+"symphony_history (snapshot TEXT); INSERT INTO "+prefix+"symphony_history VALUES ('occupied')");
  const occupied=names();
  const blocked=await integrationDiagnostic(sql,tx);
  assert.equal(blocked.state,'blocked');assert.ok(Object.values(blocked.checks).every(v=>v===false));
  assert.deepEqual(names(),occupied);
  assert.equal(db.prepare('SELECT snapshot FROM '+prefix+'symphony_history').get().snapshot,'occupied');
 }finally{db.close();}
});
