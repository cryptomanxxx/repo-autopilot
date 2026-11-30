import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {storageDiagnostic} from '../worker/src/agent-storage-diagnostic.js';
function setup(){
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows};}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 return {db,sql,tx};
}
test('isolated signed storage diagnostic records, rereads, rejects replay, rolls back and cleans up',async()=>{
 const {db,sql,tx}=setup();try{
 db.exec('CREATE TABLE symphony_session (snapshot TEXT); INSERT INTO symphony_session VALUES (\'untouched\')');
 const expected={state:'reference-passed',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{recorded:true,readBack:true,replayRejected:true,rollback:true,cleanup:true}};
 assert.deepEqual(await storageDiagnostic(sql,tx),expected);
 assert.deepEqual(await storageDiagnostic(sql,tx),expected);
 assert.equal(db.prepare('SELECT snapshot FROM symphony_session').get().snapshot,'untouched');
 assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name LIKE 'diagnostic_v1_%'").get().n,0);
 }finally{db.close();}
});
test('occupied diagnostic namespace fails closed without deleting data',async()=>{
 const {db,sql,tx}=setup();try{
 db.exec("CREATE TABLE diagnostic_v1_symphony_session (snapshot TEXT); INSERT INTO diagnostic_v1_symphony_session VALUES ('keep')");
 const r=await storageDiagnostic(sql,tx);assert.equal(r.state,'blocked');assert.equal(r.checks.cleanup,false);
 assert.equal(db.prepare('SELECT snapshot FROM diagnostic_v1_symphony_session').get().snapshot,'keep');
 }finally{db.close();}
});

test('rollback fault occurs after actual second session and history writes',async()=>{
 const {db,sql,tx}=setup();try{
 const executed=[];const tracked={exec(q,...args){const result=sql.exec(q,...args);executed.push(q);return result;}};
 const r=await storageDiagnostic(tracked,tx);
 assert.equal(r.checks.rollback,true);
 // Reservation, first observation, and the second observation before rollback.
 assert.equal(executed.filter(q=>q.startsWith('UPDATE diagnostic_v1_symphony_session ')).length,3);
 assert.equal(executed.filter(q=>q.startsWith('INSERT INTO diagnostic_v1_symphony_history(')).length,4);
 assert.equal(executed.filter(q=>q.startsWith('INSERT INTO diagnostic_v1_symphony_observation_receipts(')).length,1);
 }finally{db.close();}
});
