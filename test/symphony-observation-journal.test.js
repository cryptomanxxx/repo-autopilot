import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SymphonyJournal} from '../worker/src/symphony-journal.js';
import {SymphonyObservationJournal} from '../worker/src/symphony-observation-journal.js';
import {observationBytes} from '../worker/src/agent-observation-auth.js';
function open(path,clock){
 const db=new DatabaseSync(path);
 const sql={exec(q,...args){const stmt=db.prepare(q);if(q.startsWith('SELECT'))return {toArray:()=>stmt.all(...args)};stmt.run(...args);}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
 return {db,journal:new SymphonyJournal(sql,tx),ingestion:new SymphonyObservationJournal(sql,tx,clock)};
}
async function fixture(h){
 const s=h.journal.start({repository:'owner/repo',sessionId:'session-1',planSha:'a'.repeat(40),milestoneIds:['one'],durationMinutes:15,maxAgents:1,now:1000});
 const a=h.journal.advance({type:'reserve',repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:0,agentId:'agent-1',milestoneId:'one'},2000);
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const spki=Buffer.from(await crypto.subtle.exportKey('spki',keys.publicKey)).toString('hex');
 h.ingestion.register('agent-1',spki,90000);
 const o={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,sessionRevision:a.revision,agentId:'agent-1',agentRevision:1,milestoneId:'one',observedAt:3000,status:'running',pr:42};
 return {o,signature:new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,observationBytes(o)))};
}
test('signed reference observation is recorded once across concurrent requests and restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'symphony-observations-')),path=join(dir,'journal.db');
 let h=open(path,()=>3000);
 try{
  const {o,signature}=await fixture(h);
  const results=await Promise.all([h.ingestion.ingest(o,signature),h.ingestion.ingest(o,signature)]);
  assert.equal(results.filter(r=>r.state==='recorded-reference').length,1);
  assert.equal(h.journal.load().agents[0].pr,42);assert.equal(h.ingestion.receipts().length,1);
  assert.deepEqual(h.journal.history().map(s=>s.revision),[0,1,2]);
  h.db.close();h=null;h=open(path,()=>4000);
  assert.equal((await h.ingestion.ingest(o,signature)).state,'blocked');assert.equal(h.ingestion.receipts().length,1);
 }finally{if(h)h.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('revocation and session changes during asynchronous verification prevent recording',async()=>{
 for(const mode of ['revoke','stop']){
  const h=open(':memory:',()=>3000);
  try{
   const {o,signature}=await fixture(h),pending=h.ingestion.ingest(o,signature);
   if(mode==='revoke')h.ingestion.revoke(o.agentId);
   else h.journal.advance({type:'stop',repository:o.repository,sessionId:o.sessionId,planSha:o.planSha,revision:o.sessionRevision},3000);
   assert.equal((await pending).state,'blocked');assert.equal(h.ingestion.receipts().length,0);
   assert.equal(h.journal.load().agents[0].status,'reserved');
  }finally{h.db.close();}
 }
});
test('receipt failure rolls back both session and history',async()=>{
 const h=open(':memory:',()=>3000);
 try{
  const {o,signature}=await fixture(h),before=h.journal.load();
  h.db.exec("CREATE TRIGGER reject_receipt BEFORE INSERT ON symphony_observation_receipts BEGIN SELECT RAISE(ABORT,'test failure'); END");
  assert.equal((await h.ingestion.ingest(o,signature)).state,'blocked');
  assert.deepEqual(h.journal.load(),before);assert.equal(h.journal.history().length,2);assert.equal(h.ingestion.receipts().length,0);
 }finally{h.db.close();}
});
test('clock expiry during verification and caller mutation cannot change verified data',async()=>{
 let now=3000;const h=open(':memory:',()=>now);
 try{
  const {o,signature}=await fixture(h);const pending=h.ingestion.ingest(o,signature);now=33001;
  assert.equal((await pending).state,'blocked');assert.equal(h.ingestion.receipts().length,0);
  now=4000;const next=h.ingestion.ingest(o,signature);
  o.pr=999;o.status='completed';signature.fill(0);
  const r=await next;assert.equal(r.state,'recorded-reference');assert.equal(r.receipt.pr,42);assert.equal(r.receipt.status,'running');assert.equal(r.liveVerified,false);
 }finally{h.db.close();}
});
