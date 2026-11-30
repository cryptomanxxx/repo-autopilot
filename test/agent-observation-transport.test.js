import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {SymphonyJournal} from '../worker/src/symphony-journal.js';
import {SymphonyObservationJournal} from '../worker/src/symphony-observation-journal.js';
import {encodeSignedObservation,decodeSignedObservation,receiveObservationReference,OBSERVATION_MAX_BYTES} from '../worker/src/agent-observation-transport.js';
const enc=new TextEncoder(),dec=new TextDecoder();
async function fixture(){
 const db=new DatabaseSync(':memory:');
 try{
 const sql={exec(q,...args){const stmt=db.prepare(q);if(q.startsWith('SELECT'))return {toArray:()=>stmt.all(...args)};stmt.run(...args);}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 const journal=new SymphonyJournal(sql,tx),receiver=new SymphonyObservationJournal(sql,tx,()=>3000);
 const s=journal.start({repository:'owner/repo',sessionId:'session-1',planSha:'a'.repeat(40),milestoneIds:['one'],durationMinutes:15,maxAgents:1,now:1000});
 const a=journal.advance({type:'reserve',repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:0,agentId:'agent-1',milestoneId:'one'},2000);
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 receiver.register('agent-1',Buffer.from(await crypto.subtle.exportKey('spki',keys.publicKey)).toString('hex'),90000);
 const observation={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,sessionRevision:a.revision,agentId:'agent-1',agentRevision:1,milestoneId:'one',observedAt:3000,status:'running',pr:42};
 return {db,journal,receiver,observation,keys,wire:await encodeSignedObservation(observation,keys.privateKey)};
 }catch(e){db.close();throw e;}
}
test('canonical wire round trip reaches real signature verification and SQLite receipt once',async()=>{
 const f=await fixture();try{
 assert.deepEqual(decodeSignedObservation(f.wire).observation,f.observation);
 const r=await receiveObservationReference(f.wire,f.receiver);
 assert.deepEqual(r,{state:'recorded-reference',revision:2,agentRevision:2,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false});
 assert.equal((await receiveObservationReference(f.wire,f.receiver)).state,'blocked');
 assert.equal(f.receiver.receipts().length,1);assert.equal(f.journal.load().agents[0].pr,42);
 }finally{f.db.close();}
});
test('malformed, oversized, duplicate-key and noncanonical envelopes never reach ingestion',async()=>{
 const f=await fixture();try{
 const text=dec.decode(f.wire);let calls=0;
 const journal={ingest(){calls++;throw Error('must not reach journal');}};
 for(const wire of [new Uint8Array(OBSERVATION_MAX_BYTES+1),new Uint8Array([255]),enc.encode(text+' '),enc.encode(text.replace('"version":1','"version":1,"version":1')),enc.encode(text.replace('"pr":42','"pr":4.2e1')),enc.encode(text.replace('"pr":42','"pr":42,"extra":true')),enc.encode(text.replace('"version":1','"version":2'))]){
 assert.equal((await receiveObservationReference(wire,journal)).state,'blocked');
 }
 assert.equal(calls,0);
 }finally{f.db.close();}
});
test('tampered signed data, wrong key and revoked assignment are denied without recording',async()=>{
 const f=await fixture();try{
 const tampered=enc.encode(dec.decode(f.wire).replace('"pr":42','"pr":43'));
 assert.equal((await receiveObservationReference(tampered,f.receiver)).state,'blocked');
 const wrong=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 assert.equal((await receiveObservationReference(await encodeSignedObservation(f.observation,wrong.privateKey),f.receiver)).state,'blocked');
 f.receiver.revoke('agent-1');assert.equal((await receiveObservationReference(f.wire,f.receiver)).state,'blocked');
 assert.equal(f.receiver.receipts().length,0);
 }finally{f.db.close();}
});
test('sender snapshots input before signing and refuses extractable keys',async()=>{
 const f=await fixture();try{
 const pending=encodeSignedObservation(f.observation,f.keys.privateKey);
 f.observation.pr=999;f.observation.status='completed';
 const wire=await pending;assert.equal(decodeSignedObservation(wire).observation.pr,42);
 assert.equal((await receiveObservationReference(wire,f.receiver)).state,'recorded-reference');
 const extractable=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 await assert.rejects(encodeSignedObservation(f.observation,extractable.privateKey));
 }finally{f.db.close();}
});
