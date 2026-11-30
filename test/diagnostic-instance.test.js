import test from 'node:test';
import assert from 'node:assert/strict';
import {createDiagnosticInstance} from '../worker/src/diagnostic-instance.js';
test('marker remains stable across operations but differs for a new instance',async()=>{
 const first=createDiagnosticInstance(),second=createDiagnosticInstance();
 const result={state:'recorded-reference',runId:'a'.repeat(32),synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false};
 const a=await first.run(()=>result);
 assert.match(a.instanceId,/^[a-f0-9]{32}$/);
 assert.deepEqual(a,{...result,instanceId:a.instanceId});
 assert.equal(result.instanceId,undefined);
 assert.equal((await first.run(()=>({...result,instanceId:'spoofed'}))).instanceId,a.instanceId);
 assert.notEqual((await second.run(()=>result)).instanceId,a.instanceId);
});
test('instance guard spans asynchronous operation, releases on rejection and keeps marker',async()=>{
 const instance=createDiagnosticInstance();
 let release,calls=0;
 const pending=instance.run(()=>new Promise(r=>{release=r;}));
 const blocked=await instance.run(()=>{calls++;});
 assert.equal(calls,0);
 assert.deepEqual(blocked,{state:'blocked',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,instanceId:blocked.instanceId});
 release({state:'empty'});
 assert.equal((await pending).instanceId,blocked.instanceId);
 await assert.rejects(instance.run(()=>{throw Error('test failure');}),/test failure/);
 assert.equal((await instance.run(()=>({state:'empty'}))).instanceId,blocked.instanceId);
});
