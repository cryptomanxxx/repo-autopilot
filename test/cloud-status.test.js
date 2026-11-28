import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudStatus,readCloudStatus} from '../worker/src/cloud-status.js';
import {createCloudRun} from '../worker/src/cloud-journal.js';
import {initCloudStatus,clearCloudStatus} from '../worker/public/cloud-status-view.js';
const repository='owner/repo',now=1000;
const fixture=()=>({run:{...createCloudRun({scope:repository,runId:'private-token',now}),job:'private-job',plan:{digest:'private-digest'}},monitor:{scope:repository,runId:'private-token',polls:0,nextPollAt:null,reservation:null}});
test('status projection is scoped and excludes internal identifiers',()=>{
 const s=cloudStatus(repository,fixture(),now);
 assert.equal(s.state,'waiting');assert.equal(s.attempts,0);assert.equal(s.nextWakeAt,now);
 assert.equal(s.liveAuthorized,false);assert.equal(s.costVerified,false);assert.equal(s.actualCost,null);
 assert.doesNotMatch(JSON.stringify(s),/private-/);
 assert.equal(cloudStatus('other/repo',fixture(),now).state,'unavailable');
 const bad=fixture();bad.run.attempts=9;assert.equal(cloudStatus(repository,bad,now).state,'unavailable');
});
test('unbound namespace is explicit and binding error is sanitized',async()=>{
 assert.equal((await readCloudStatus({},repository,now)).state,'not_configured');
 const broken={CLOUD_REFERENCE:{idFromName(){throw Error('private-error');}}};
 assert.equal((await readCloudStatus(broken,repository,now)).state,'unavailable');
});
test('optional read uses canonical repository slot only',async()=>{
 const env={CLOUD_REFERENCE:{idFromName(name){assert.equal(name,'owner/repo');return name;},get(id){assert.equal(id,'owner/repo');return {status(repo,at){assert.equal(repo,repository);assert.equal(at,now);return cloudStatus(repo,null,at);}};}}};
 assert.equal((await readCloudStatus(env,repository,now)).state,'idle');
});
test('manual browser status ignores earlier repository response',async()=>{
 const button={},output={},prev=globalThis.document;globalThis.document={getElementById:id=>id==='cloud-status-refresh'?button:output};
 let scope=repository,resolve;
 try{
  initCloudStatus({api:path=>{assert.equal(path,'/api/cloud/status?repo=owner%2Frepo');return new Promise(r=>resolve=r);},repository:()=>scope,isActive:()=>true});
  const pending=button.onclick();scope='other/repo';clearCloudStatus();
  resolve(cloudStatus(repository,fixture(),now));await pending;
  assert.match(output.textContent,/not loaded/);assert.equal(button.disabled,false);
 }finally{clearCloudStatus();if(prev===undefined)delete globalThis.document;else globalThis.document=prev;}
});
