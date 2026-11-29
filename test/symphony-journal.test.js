import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SymphonyJournal,createSymphonySession,symphonyTransition,symphonyJournalStatus} from '../worker/src/symphony-journal.js';
const config={repository:'owner/repo',sessionId:'session-1',planSha:'a'.repeat(40),milestoneIds:['one','two'],durationMinutes:15,maxAgents:1,now:1000};
const event=(s,type,extra={})=>({repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:s.revision,type,...extra});
const reserve=(s,extra={})=>event(s,'reserve',{agentId:'agent-1',milestoneId:'one',...extra});
const observe=(s,extra={})=>event(s,'observe',{agentId:'agent-1',milestoneId:'one',agentRevision:1,status:'completed',pr:42,...extra});
function open(path){
 const db=new DatabaseSync(path);
 const sql={exec(query,...args){const stmt=db.prepare(query);if(query.startsWith('SELECT'))return {toArray:()=>stmt.all(...args)};stmt.run(...args);}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
 return {db,journal:new SymphonyJournal(sql,tx)};
}
test('real SQLite file retains session and history across close and reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'symphony-'));const path=join(dir,'journal.db');
 let handle;
 try{
  handle=open(path);const s=handle.journal.start(config);const a=handle.journal.advance(reserve(s),2000);
  handle.db.close();handle=null;
  handle=open(path);assert.deepEqual(handle.journal.load(),a);
  assert.throws(()=>handle.journal.start(config));
  assert.throws(()=>handle.journal.advance(reserve(s),3000));
  const b=handle.journal.advance(observe(a),3000);
  assert.equal(symphonyJournalStatus(b).active,0);
  assert.deepEqual(handle.journal.history().map(x=>x.revision),[0,1,2]);
 }finally{if(handle)handle.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('atomic transaction rolls back snapshot when history write fails',()=>{
 const {db,journal}=open(':memory:');
 try{
  const s=journal.start(config);
  db.exec("CREATE TRIGGER reject_history BEFORE INSERT ON symphony_history BEGIN SELECT RAISE(ABORT,'test failure'); END");
  assert.throws(()=>journal.advance(reserve(s),2000));
  assert.deepEqual(journal.load(),s);assert.equal(journal.history().length,1);
 }finally{db.close();}
});
test('scope, deadline, concurrency, duplicate IDs and stale revisions are fenced',()=>{
 const s=createSymphonySession(config),a=symphonyTransition(s,reserve(s),2000);
 for(const e of [reserve(a,{agentId:'agent-2',milestoneId:'two'}),reserve(a),reserve(s),event(a,'stop',{repository:'other/repo'}),observe(a,{agentRevision:2})])assert.throws(()=>symphonyTransition(a,e,3000));
 const expired=symphonyTransition(s,reserve(s),s.deadline);assert.equal(expired.updatedAt,s.deadline);assert.equal(expired.agents.length,0);assert.equal(symphonyJournalStatus(expired).state,'closed');
 const b=symphonyTransition(a,observe(a),3000);
 assert.throws(()=>symphonyTransition(b,reserve(b),4000));
 assert.throws(()=>symphonyTransition(b,observe(b,{agentRevision:2}),4000));
 assert.equal(symphonyJournalStatus(b).dispatchAuthorized,false);
});
test('stop drains existing reservation, permits simulated terminal observation but not new work',()=>{
 const s=createSymphonySession(config),a=symphonyTransition(s,reserve(s),2000),b=symphonyTransition(a,event(a,'stop'),3000);
 assert.equal(symphonyJournalStatus(b).state,'draining');
 assert.throws(()=>symphonyTransition(b,reserve(b,{agentId:'agent-2'}),4000));
 const c=symphonyTransition(b,observe(b),4000);assert.equal(symphonyJournalStatus(c).state,'closed');
});
test('clock rollback persists a permanent fault, without pretending cancellation',()=>{
 const s=createSymphonySession(config),a=symphonyTransition(s,reserve(s),2000),b=symphonyTransition(a,event(a,'tick'),1999);
 assert.equal(b.clockFault,true);assert.equal(b.updatedAt,2000);assert.equal(symphonyJournalStatus(b).state,'draining');
 assert.throws(()=>symphonyTransition(b,observe(b),4000));
 assert.equal(symphonyJournalStatus(b).liveVerified,false);
});
test('invalid configurations and simultaneous same-milestone reservations fail closed',()=>{
 for(const patch of [{maxAgents:'auto'},{planSha:'invalid'},{milestoneIds:['one','one']},{durationMinutes:1}])assert.throws(()=>createSymphonySession({...config,...patch}));
 const s=createSymphonySession({...config,maxAgents:2}),a=symphonyTransition(s,reserve(s),2000);
 assert.throws(()=>symphonyTransition(a,reserve(a,{agentId:'agent-2'}),3000));
 assert.throws(()=>symphonyTransition(a,reserve(a,{agentId:'agent-2',milestoneId:'missing'}),3000));
});

test('expired reservation persists closure across restart and prevents admission after clock rollback',()=>{
 const dir=mkdtempSync(join(tmpdir(),'symphony-expiry-'));const path=join(dir,'journal.db');
 let handle;
 try{
  handle=open(path);const s=handle.journal.start(config);
  const closed=handle.journal.advance(reserve(s),s.deadline);
  assert.equal(closed.updatedAt,s.deadline);assert.equal(closed.stopRequested,true);assert.equal(closed.agents.length,0);
  assert.equal(symphonyJournalStatus(closed).state,'closed');
  handle.db.close();handle=null;handle=open(path);
  assert.deepEqual(handle.journal.load(),closed);assert.deepEqual(handle.journal.history().map(x=>x.revision),[0,1]);
  const fault=handle.journal.advance(reserve(closed),s.deadline-1);
  assert.equal(fault.clockFault,true);assert.equal(fault.agents.length,0);assert.equal(fault.updatedAt,s.deadline);
  assert.throws(()=>handle.journal.advance(reserve(fault),s.deadline+1));
 }finally{if(handle)handle.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('late running observation commits closure but preserves reservation for reconciliation',()=>{
 const s=createSymphonySession(config),a=symphonyTransition(s,reserve(s),2000);
 const b=symphonyTransition(a,observe(a,{status:'running'}),s.deadline);
 assert.equal(b.updatedAt,s.deadline);assert.deepEqual(b.agents,a.agents);assert.equal(symphonyJournalStatus(b).state,'draining');
 const c=symphonyTransition(b,observe(b),s.deadline+1);
 assert.equal(symphonyJournalStatus(c).state,'closed');
});
