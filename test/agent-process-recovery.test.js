import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';

const moduleUrl=new URL('../worker/src/agent-cross-request-diagnostic.js',import.meta.url).href;
const childSource=`
import {DatabaseSync} from 'node:sqlite';
import {crossRequestDiagnostic} from ${JSON.stringify(moduleUrl)};
const [path,phase,expectedRunId]=process.argv.slice(1);
const db=new DatabaseSync(path);
try {
 const result=await crossRequestDiagnostic({
  exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows};}
 },fn=>{
  db.exec('BEGIN IMMEDIATE');
  try{const r=fn();db.exec('COMMIT');return r;}
  catch(e){db.exec('ROLLBACK');throw e;}
 },phase,expectedRunId);
 console.log(JSON.stringify(result));
} finally {db.close();}
`;

test('synthetic diagnostic recovers durable state across independent Node processes',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ra-recovery-'));
 const path=join(dir,'journal.sqlite');
 const inspect=fn=>{const db=new DatabaseSync(path);try{return fn(db);}finally{db.close();}};
 const invoke=(phase,expectedRunId)=>{
  const child=spawnSync(process.execPath,['--input-type=module','-e',childSource,path,phase,...(expectedRunId===undefined?[]:[expectedRunId])],{encoding:'utf8',timeout:15000});
  assert.ifError(child.error);
  assert.equal(child.status,0,child.stderr);
  const result=JSON.parse(child.stdout);
  for(const key of ['liveVerified','dispatchAuthorized','journalWriteAuthorized'])assert.equal(result[key],false);
  assert.equal(result.synthetic,true);
  return result;
 };
 try{
  inspect(db=>db.exec("CREATE TABLE symphony_session (snapshot TEXT); INSERT INTO symphony_session VALUES ('keep')"));
  assert.equal(invoke('read').state,'blocked');
  const first=invoke('record');
  assert.equal(first.state,'recorded-reference');
  assert.match(first.runId,/^[a-f0-9]{32}$/);
  assert.equal(invoke('record').state,'blocked');
  assert.equal(invoke('finish').state,'blocked');
  assert.equal(invoke('read','0'.repeat(32)).state,'blocked');
  const second=invoke('read',first.runId);
  assert.equal(second.state,'read-reference');
  assert.equal(second.runId,first.runId);
  assert.equal(second.readBack,true);
  assert.equal(invoke('finish','0'.repeat(32)).state,'blocked');
  const third=invoke('finish',first.runId);
  assert.equal(third.state,'reference-passed');
  assert.equal(third.runId,first.runId);
  assert.equal(third.replayRejected,true);
  assert.equal(third.cleanup,true);
  assert.equal(invoke('finish').state,'blocked');
  inspect(db=>{
   assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE substr(name,1,20)='diagnostic_cross_v1_'").get().n,0);
   assert.equal(db.prepare('SELECT snapshot FROM symphony_session').get().snapshot,'keep');
  });
 }finally{rmSync(dir,{recursive:true,force:true});}
});
