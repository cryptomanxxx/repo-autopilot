import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';

const moduleUrl=new URL('../worker/src/agent-cross-request-diagnostic.js',import.meta.url).href;
const childSource=`
import {DatabaseSync} from 'node:sqlite';
import {crossRequestDiagnostic,inspectCrossRequestDiagnostic,recoverPartialDiagnostic} from ${JSON.stringify(moduleUrl)};
const [path,phase,fault,id]=process.argv.slice(1);
const db=new DatabaseSync(path);
const kill=()=>process.kill(process.pid,'SIGKILL');
const sql={exec(q,...args){
 const rows=db.prepare(q).all(...args);
 if(fault==='during-init'&&q.startsWith('INSERT INTO diagnostic_cross_v1_experiment'))kill();
 if(fault==='during-cleanup'&&q.startsWith('DROP TABLE diagnostic_cross_v1_'))kill();
 return {toArray:()=>rows};
}};
let commits=0;
const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{
 const r=fn();db.exec('COMMIT');commits++;
 if(phase==='record'&&fault==='after-init-'+commits&&commits<=4)kill();
 return r;
}catch(e){db.exec('ROLLBACK');throw e;}};
try{
 const result=phase==='inspect'?inspectCrossRequestDiagnostic(sql,tx):phase==='recover-internal'?await recoverPartialDiagnostic(sql,tx,id):await crossRequestDiagnostic(sql,tx,phase,id);
 if(fault==='after-record'&&result.state==='recorded-reference')kill();
 if(fault==='after-read'&&result.state==='read-reference')kill();
 console.log(JSON.stringify(result));
}finally{db.close();}
`;

function fixture(fn){
 const dir=mkdtempSync(join(tmpdir(),'ra-abrupt-')),path=join(dir,'journal.sqlite');
 const inspect=f=>{const db=new DatabaseSync(path);try{return f(db);}finally{db.close();}};
 try{
  inspect(db=>db.exec("CREATE TABLE symphony_session (snapshot TEXT); INSERT INTO symphony_session VALUES ('keep')"));
  const invoke=(phase,id,fault='none')=>{
   const p=spawnSync(process.execPath,['--input-type=module','-e',childSource,path,phase,fault,...(id===undefined?[]:[id])],{encoding:'utf8',timeout:15000});
   assert.ifError(p.error);
   if(fault!=='none'){assert.equal(p.signal,'SIGKILL',p.stderr);assert.equal(p.status,null);assert.equal(p.stdout,'');return;}
   assert.equal(p.status,0,p.stderr);
   const r=JSON.parse(p.stdout);
   assert.equal(r.synthetic,true);
   for(const k of ['liveVerified','dispatchAuthorized','journalWriteAuthorized'])assert.equal(r[k],false);
   return r;
  };
  fn(invoke,inspect);
  assert.equal(inspect(db=>db.prepare('SELECT snapshot FROM symphony_session').get().snapshot),'keep');
 }finally{rmSync(dir,{recursive:true,force:true});}
}

test('SIGKILL after committed record and read before acknowledgement preserves run identity', {skip:process.platform==='win32'},()=>fixture((invoke,inspect)=>{
 invoke('record',undefined,'after-record');
 const m=invoke('inspect');assert.equal(m.state,'occupied');assert.equal(m.phase,'recorded');assert.match(m.runId,/^[a-f0-9]{32}$/);
 assert.equal(invoke('record').state,'blocked');
 invoke('read',m.runId,'after-read');
 const recovered=invoke('inspect');assert.equal(recovered.runId,m.runId);assert.equal(recovered.phase,'read');
 const r=invoke('read',m.runId);assert.equal(r.state,'read-reference');assert.equal(r.readBack,true);
 const f=invoke('finish',m.runId);assert.equal(f.state,'reference-passed');assert.equal(f.replayRejected,true);assert.equal(f.cleanup,true);
 assert.equal(invoke('inspect').state,'empty');
}));

test('SIGKILL inside initialization and cleanup transactions rolls back isolated changes', {skip:process.platform==='win32'},()=>fixture((invoke,inspect)=>{
 invoke('record',undefined,'during-init');
 assert.equal(invoke('inspect').state,'empty');
 const first=invoke('record');assert.equal(first.state,'recorded-reference');
 assert.equal(invoke('read',first.runId).state,'read-reference');
 const snapshot=()=>inspect(db=>db.prepare("SELECT name FROM sqlite_master WHERE substr(name,1,20)='diagnostic_cross_v1_' ORDER BY name").all());
 const before=snapshot();assert.equal(before.length,5);
 invoke('finish',first.runId,'during-cleanup');
 assert.deepEqual(snapshot(),before);
 const m=invoke('inspect');assert.equal(m.state,'occupied');assert.equal(m.runId,first.runId);assert.equal(m.phase,'read');
 const f=invoke('finish',first.runId);assert.equal(f.state,'reference-passed');assert.equal(f.replayRejected,true);assert.equal(f.cleanup,true);
 assert.equal(invoke('inspect').state,'empty');
}));

test('committed partial initialization is detected and preserved across abrupt process replacement', {skip:process.platform==='win32'},()=>{
 for(const boundary of [1,2,3,4])fixture((invoke,inspect)=>{
  invoke('record',undefined,'after-init-'+boundary);
  const meta=inspect(db=>db.prepare('SELECT run_id,phase FROM diagnostic_cross_v1_experiment WHERE slot=1').get());
  assert.match(meta.run_id,/^[a-f0-9]{32}$/);assert.equal(meta.phase,'recorded');
  const snapshot=()=>inspect(db=>Object.fromEntries(['experiment','symphony_session','symphony_history','symphony_observation_keys','symphony_observation_receipts'].map(t=>[t,db.prepare('SELECT * FROM diagnostic_cross_v1_'+t+' ORDER BY rowid').all()])));
  const before=snapshot();
  assert.equal(before.symphony_session.length,boundary>=2?1:0);
  assert.equal(before.symphony_history.length,Math.min(2,boundary-1));
  assert.equal(before.symphony_observation_keys.length,boundary>=4?1:0);
  assert.equal(before.symphony_observation_receipts.length,0);
  const observation=invoke('inspect');assert.equal(observation.state,'incomplete');
  if(boundary===4){assert.equal(observation.recoveryCandidate,true);assert.equal(observation.runId,meta.run_id);}
  else{assert.equal(observation.recoveryCandidate,undefined);assert.equal(observation.runId,undefined);}
  assert.equal(invoke('record').state,'blocked');
  assert.equal(invoke('read',meta.run_id).state,'blocked');
  assert.equal(invoke('finish',meta.run_id).state,'blocked');
  assert.equal(invoke('inspect').state,'incomplete');
  assert.deepEqual(snapshot(),before);
 });
});

test('only final committed initialization boundary permits explicit internal recovery', {skip:process.platform==='win32'},()=>{
 for(const boundary of [1,2,3,4])fixture((invoke,inspect)=>{
  invoke('record',undefined,'after-init-'+boundary);
  const meta=inspect(db=>db.prepare('SELECT * FROM diagnostic_cross_v1_experiment').get());
  const snapshot=()=>inspect(db=>Object.fromEntries(['experiment','symphony_session','symphony_history','symphony_observation_keys','symphony_observation_receipts'].map(t=>[t,db.prepare('SELECT * FROM diagnostic_cross_v1_'+t+' ORDER BY rowid').all()])));
  const before=snapshot();
  assert.equal(invoke('recover-internal').state,'blocked');
  assert.equal(invoke('recover-internal','bad').state,'blocked');
  const wrong=(meta.run_id[0]==='0'?'1':'0')+meta.run_id.slice(1);
  assert.equal(invoke('recover-internal',wrong).state,'blocked');
  assert.equal(invoke('recover',meta.run_id).state,'blocked');
  assert.deepEqual(snapshot(),before);
  if(boundary!==4){
   assert.equal(invoke('recover-internal',meta.run_id).state,'blocked');
   assert.deepEqual(snapshot(),before);return;
  }
  const recovered=invoke('recover-internal',meta.run_id);
  assert.equal(recovered.state,'recovered-reference');assert.equal(recovered.runId,meta.run_id);
  const after=snapshot();
  assert.deepEqual(after.experiment,before.experiment);
  assert.deepEqual(after.symphony_observation_keys,before.symphony_observation_keys);
  assert.deepEqual(after.symphony_history.slice(0,2),before.symphony_history);
  assert.equal(after.symphony_observation_receipts.length,1);
  assert.equal(invoke('recover-internal',meta.run_id).state,'blocked');
  assert.deepEqual(snapshot(),after);
  assert.equal(invoke('inspect').state,'occupied');
  assert.equal(invoke('read',meta.run_id).readBack,true);
  const f=invoke('finish',meta.run_id);assert.equal(f.state,'reference-passed');assert.equal(f.replayRejected,true);
  assert.equal(invoke('inspect').state,'empty');
 });
});

test('tampered original signature cannot recover a partially initialized experiment', {skip:process.platform==='win32'},()=>fixture((invoke,inspect)=>{
 invoke('record',undefined,'after-init-4');
 const meta=inspect(db=>db.prepare('SELECT * FROM diagnostic_cross_v1_experiment').get());
 const packet=JSON.parse(Buffer.from(meta.wire,'hex').toString('utf8'));
 packet.signature=(packet.signature[0]==='0'?'1':'0')+packet.signature.slice(1);
 const wire=Buffer.from(JSON.stringify(packet)).toString('hex');
 inspect(db=>db.prepare('UPDATE diagnostic_cross_v1_experiment SET wire=?').run(wire));
 const snapshot=()=>inspect(db=>Object.fromEntries(['experiment','symphony_session','symphony_history','symphony_observation_keys','symphony_observation_receipts'].map(t=>[t,db.prepare('SELECT * FROM diagnostic_cross_v1_'+t+' ORDER BY rowid').all()])));
 const before=snapshot();
 assert.equal(invoke('recover-internal',meta.run_id).state,'blocked');
 assert.deepEqual(snapshot(),before);
}));
