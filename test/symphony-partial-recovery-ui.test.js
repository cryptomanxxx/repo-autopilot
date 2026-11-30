import test from 'node:test';
import assert from 'node:assert/strict';
import {initSymphony,clearSymphonyProbe} from '../worker/public/symphony-view.js';

test('partial recovery UI requires inspected candidate, confirmation and matching response',async()=>{
 const nodes=new Map();
 const make=()=>({textContent:'',hidden:false,disabled:false,checked:false,value:'',append(){},replaceChildren(){}});
 const node=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
 const old=globalThis.document;
 globalThis.document={getElementById:node,createElement:make};
 const n=id=>node('symphony-cross-'+id),id='a'.repeat(32);
 const flags={synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false};
 const candidate={state:'incomplete',runId:id,recoveryCandidate:true,...flags};
 const calls=[];let reply=candidate,repo='owner/repo';
 const api=async(path,body)=>{calls.push({path,body});return await reply;};
 try{
  initSymphony({repository:()=>repo,home:()=> 'owner/repo',isActive:()=>true,api});
  assert.equal(n('recovery').hidden,true);
  await n('recover').onclick();assert.equal(calls.length,0);
  await n('inspect').onclick();
  assert.equal(n('recovery').hidden,false);assert.match(n('candidate').textContent,new RegExp(id));
  assert.equal(n('recover').disabled,true);assert.equal(n('read').disabled,true);
  await n('recover').onclick();assert.equal(calls.length,1);
  n('confirm').checked=true;n('confirm').onchange();assert.equal(n('recover').disabled,false);
  reply={state:'recovered-reference',runId:'b'.repeat(32),...flags};
  await n('recover').onclick();assert.equal(n('read').disabled,true);assert.equal(n('recovery').hidden,true);assert.equal(n('confirm').checked,false);
  reply=candidate;await n('inspect').onclick();assert.equal(n('confirm').checked,false);
  n('confirm').checked=true;n('confirm').onchange();
  let resolve;reply=new Promise(r=>{resolve=r;});
  const pending=n('recover').onclick();
  assert.equal(n('inspect').disabled,true);assert.equal(n('recover').disabled,true);
  await n('recover').onclick();
  clearSymphonyProbe();resolve({state:'recovered-reference',runId:id,...flags});await pending;
  assert.equal(n('result').hidden,true);assert.equal(n('read').disabled,true);
  reply=candidate;await n('inspect').onclick();n('confirm').checked=true;n('confirm').onchange();
  reply={state:'recovered-reference',runId:id,...flags};await n('recover').onclick();
  assert.deepEqual(calls.at(-1),{path:'/api/symphony/cross-request-recover',body:{repository:'owner/repo',expectedRunId:id,confirmRecovery:true}});
  assert.equal(n('read').disabled,false);assert.equal(n('finish').disabled,true);
  assert.equal(JSON.parse(n('result').textContent).at(-1).phase,'recover');
  reply={state:'read-reference',runId:id,readBack:true,...flags};await n('read').onclick();assert.equal(n('finish').disabled,false);
  reply={state:'reference-passed',runId:id,replayRejected:true,cleanup:true,...flags};await n('finish').onclick();
  assert.match(n('status').textContent,/Recovered synthetic experiment/);
  reply={...candidate,state:'occupied',phase:'recorded'};await n('inspect').onclick();assert.equal(n('recovery').hidden,true);assert.equal(n('read').disabled,true);
  repo='other/repo';await n('inspect').onclick();assert.equal(n('recovery').hidden,true);
 }finally{clearSymphonyProbe();if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});

test('controlled partial setup requires fresh empty inspection and explicit confirmation',async()=>{
 const nodes=new Map();
 const make=()=>({textContent:'',hidden:false,disabled:false,checked:false,value:'',append(){},replaceChildren(){}});
 const node=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
 const old=globalThis.document;globalThis.document={getElementById:node,createElement:make};
 const n=id=>node('symphony-cross-'+id),id='a'.repeat(32);
 const flags={synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false};
 const empty={state:'empty',...flags},prepared={state:'partial-prepared',runId:id,...flags},candidate={state:'incomplete',runId:id,recoveryCandidate:true,...flags};
 const calls=[];let reply=empty,repo='owner/repo';
 const api=async(path,body)=>{calls.push({path,body});return await reply;};
 try{
  initSymphony({repository:()=>repo,home:()=> 'owner/repo',isActive:()=>true,api});
  assert.equal(n('setup').hidden,true);await n('prepare').onclick();assert.equal(calls.length,0);
  await n('inspect').onclick();assert.equal(n('setup').hidden,false);assert.equal(n('prepare').disabled,true);
  await n('prepare').onclick();assert.equal(calls.length,1);
  n('setup-confirm').checked=true;n('setup-confirm').onchange();assert.equal(n('prepare').disabled,false);
  let resolve;reply=new Promise(r=>{resolve=r;});
  const pending=n('prepare').onclick();
  assert.equal(n('inspect').disabled,true);assert.equal(n('record').disabled,true);assert.equal(n('prepare').disabled,true);
  await n('prepare').onclick();assert.equal(calls.length,2);
  assert.deepEqual(calls.at(-1),{path:'/api/symphony/cross-request-prepare',body:{repository:'owner/repo',confirmPartialSetup:true}});
  resolve(prepared);await pending;
  assert.equal(n('setup-confirm').checked,false);assert.equal(n('recovery').hidden,true);assert.equal(n('read').disabled,true);
  assert.equal(JSON.parse(n('result').textContent).at(-1).phase,'prepare');
  reply={...candidate,runId:'b'.repeat(32)};await n('inspect').onclick();assert.equal(n('recovery').hidden,true);
  reply=candidate;await n('inspect').onclick();assert.equal(n('recovery').hidden,false);assert.equal(n('recover').disabled,true);
  n('confirm').checked=true;n('confirm').onchange();reply={state:'recovered-reference',runId:id,...flags};await n('recover').onclick();
  assert.equal(n('read').disabled,false);
  reply={state:'read-reference',runId:id,readBack:true,...flags};await n('read').onclick();
  reply={state:'reference-passed',runId:id,replayRejected:true,cleanup:true,...flags};await n('finish').onclick();
  reply=empty;await n('inspect').onclick();assert.equal(n('setup-confirm').checked,false);
  n('setup-confirm').checked=true;n('setup-confirm').onchange();
  reply=new Promise(r=>{resolve=r;});const late=n('prepare').onclick();
  clearSymphonyProbe();resolve(prepared);await late;assert.equal(n('result').hidden,true);assert.equal(n('setup').hidden,true);
  reply=empty;await n('inspect').onclick();n('setup-confirm').checked=true;n('setup-confirm').onchange();
  repo='other/repo';const count=calls.length;await n('prepare').onclick();assert.equal(calls.length,count);
 }finally{clearSymphonyProbe();if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});

test('instance evidence is correlated by run and never infers a physical restart',async()=>{
 const nodes=new Map();
 const make=()=>({textContent:'',hidden:false,disabled:false,checked:false,value:'',append(){},replaceChildren(){}});
 const node=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
 const old=globalThis.document;globalThis.document={getElementById:node,createElement:make};
 const n=id=>node('symphony-cross-'+id),id='a'.repeat(32),a='1'.repeat(32),b='2'.repeat(32);
 const flags={synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false};
 let reply={state:'empty',instanceId:a,...flags};
 try{
  initSymphony({repository:()=> 'owner/repo',home:()=> 'owner/repo',isActive:()=>true,api:async()=>reply});
  assert.match(n('instance').textContent,/No instance evidence/);
  await n('inspect').onclick();
  assert.match(n('instance').textContent,new RegExp(a));
  assert.equal(JSON.parse(n('result').textContent).at(-1).instanceId,a);
  n('setup-confirm').checked=true;n('setup-confirm').onchange();
  reply={state:'partial-prepared',runId:id,instanceId:a,...flags};await n('prepare').onclick();
  reply={state:'incomplete',runId:id,recoveryCandidate:true,instanceId:a,...flags};await n('inspect').onclick();
  assert.match(n('instance').textContent,/Same instance marker/);
  n('confirm').checked=true;n('confirm').onchange();
  reply={state:'recovered-reference',runId:id,instanceId:b,...flags};await n('recover').onclick();
  assert.match(n('instance').textContent,/Different instance markers observed for this run ID/);
  assert.match(n('instance').textContent,/physical restart and cause not verified/);
  assert.equal(JSON.parse(n('result').textContent).at(-1).instanceId,b);
  reply={state:'read-reference',runId:id,readBack:true,instanceId:'invalid',...flags};await n('read').onclick();
  assert.equal(n('finish').disabled,true);
  assert.equal(JSON.parse(n('result').textContent).at(-1).phase,'recover');
  reply={state:'occupied',runId:id,phase:'recorded',...flags};await n('inspect').onclick();
  assert.match(n('instance').textContent,/unavailable.*no continuity inference/);
  reply={state:'read-reference',runId:id,readBack:true,instanceId:b,...flags};await n('read').onclick();
  reply={state:'reference-passed',runId:id,replayRejected:true,cleanup:true,instanceId:b,...flags};await n('finish').onclick();
  reply={state:'empty',instanceId:a,...flags};await n('inspect').onclick();
  assert.doesNotMatch(n('instance').textContent,/Different instance markers observed for this run ID/);
  clearSymphonyProbe();assert.match(n('instance').textContent,/No instance evidence/);
 }finally{clearSymphonyProbe();if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});
