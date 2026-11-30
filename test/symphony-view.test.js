import test from 'node:test';
import assert from 'node:assert/strict';
import {symphonyMetrics,initSymphony,clearSymphony,symphonySessionPreview,symphonyMergePolicyPreview,resetSymphonySession,clearSymphonyProbe} from '../worker/public/symphony-view.js';
import {ARS_ROLES} from '../worker/public/ars-roles.js';
import {readFileSync} from 'node:fs';
test('unconnected and unavailable metrics remain unknown',()=>{for(const m of [null,{state:'unavailable'}])assert.ok(symphonyMetrics(m).every(([,v])=>v==='Unknown'));});
test('historical zero and numeric usage distinct from unknown',()=>{const v=Object.fromEntries(symphonyMetrics({running:0,retrying:1,blocked:2,totals:{inputTokens:10,outputTokens:4,totalTokens:14,aggregateRuntimeSeconds:2.5}}));assert.equal(v['Running sessions'],'0');assert.equal(v['Total tokens'],'14');assert.equal(v['Aggregate session runtime (seconds)'],'2.5');assert.equal(v['Remaining account quota'],'Unknown');assert.equal(v['Total queued tasks'],'Unknown');});
test('markup preserves disabled agent controls and local-only input',()=>{const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');for(const id of ['symphony-ack','symphony-file','symphony-clear','symphony-result','symphony-message','symphony-duration','symphony-agents','symphony-session-preview','symphony-merge-policy','symphony-merge-preview','symphony-probe-pr','symphony-probe-run','symphony-probe-status','symphony-probe-result','symphony-runtime-run','symphony-runtime-status','symphony-runtime-result','symphony-storage-run','symphony-storage-status','symphony-storage-result','symphony-integration-confirm','symphony-integration-run','symphony-integration-status','symphony-integration-result','symphony-cross-setup','symphony-cross-setup-confirm','symphony-cross-prepare','symphony-cross-recovery','symphony-cross-candidate','symphony-cross-confirm','symphony-cross-recover','symphony-cross-inspect','symphony-cross-record','symphony-cross-read','symphony-cross-finish','symphony-cross-status','symphony-cross-instance','symphony-cross-result'])assert.equal(html.split('id="'+id+'"').length,2);for(const label of ['START','PAUSE','STOP ALL AGENTS'])assert.ok(html.includes('<button type="button" disabled>'+label+'</button>'));});
function mockDOM(){
 const nodes=new Map();
 function node(){return {children:[],textContent:'',value:'',checked:false,files:[],append(...items){this.children.push(...items);},replaceChildren(){this.children=[];}};}
 for(const id of ['symphony-ack','symphony-file','symphony-clear','symphony-result','symphony-message','symphony-duration','symphony-agents','symphony-session-preview','symphony-merge-policy','symphony-merge-preview','symphony-probe-pr','symphony-probe-run','symphony-probe-status','symphony-probe-result','symphony-runtime-run','symphony-runtime-status','symphony-runtime-result','symphony-storage-run','symphony-storage-status','symphony-storage-result','symphony-integration-confirm','symphony-integration-run','symphony-integration-status','symphony-integration-result','symphony-cross-setup','symphony-cross-setup-confirm','symphony-cross-prepare','symphony-cross-recovery','symphony-cross-candidate','symphony-cross-confirm','symphony-cross-recover','symphony-cross-inspect','symphony-cross-record','symphony-cross-read','symphony-cross-finish','symphony-cross-status','symphony-cross-instance','symphony-cross-result'])nodes.set(id,node());
 for(const role of ARS_ROLES)for(const prefix of ['ars-weight-','ars-percent-','ars-slots-'])nodes.set(prefix+role.id,node());
 for(const id of ['ars-allocation-total','ars-allocation-pool','ars-allocation-status','ars-allocation-reset','ars-allocation-rotation'])nodes.set(id,node());
 return {nodes,document:{getElementById:id=>nodes.get(id),createElement:()=>node()}};
}
const bytes=()=>new TextEncoder().encode(JSON.stringify({generated_at:'2026-01-01T00:00:00Z',counts:{running:0,retrying:0,blocked:0},running:[],retrying:[],blocked:[],codex_totals:{input_tokens:0,output_tokens:0,total_tokens:0,seconds_running:0},rate_limits:null}));
test('local inspection requires acknowledgement and clears on request',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{initSymphony({repository:()=> 'owner/repo',isActive:()=>true});let reads=0;nodes.get('symphony-file').files=[{size:bytes().length,arrayBuffer:async()=>{reads++;return bytes().buffer;}}];await nodes.get('symphony-file').onchange();assert.equal(reads,0);nodes.get('symphony-ack').checked=true;await nodes.get('symphony-file').onchange();assert.equal(reads,1);assert.match(nodes.get('symphony-message').textContent,/inspected/);clearSymphony();assert.equal(nodes.get('symphony-ack').checked,false);assert.equal(nodes.get('symphony-message').textContent,'No local snapshot loaded.');}finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
test('late read after clear cannot repopulate status',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{initSymphony({repository:()=> 'owner/repo',isActive:()=>true});nodes.get('symphony-ack').checked=true;let release;nodes.get('symphony-file').files=[{size:bytes().length,arrayBuffer:()=>new Promise(resolve=>{release=resolve;})}];const pending=nodes.get('symphony-file').onchange();clearSymphony();release(bytes().buffer);await pending;assert.equal(nodes.get('symphony-message').textContent,'No local snapshot loaded.');}finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('session preview validates discrete options without granting execution',()=>{assert.match(symphonySessionPreview('60','3'),/180 agent-minutes/);assert.match(symphonySessionPreview('480','10'),/4800 agent-minutes/);for(const [d,a] of [['0','1'],['15','11'],['15','1.5'],[15,'1']])assert.match(symphonySessionPreview(d,a),/Invalid/);});
test('session dropdown changes are local and clear resets conservative defaults',()=>{const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;try{initSymphony({repository:()=> 'owner/repo',isActive:()=>true});nodes.get('symphony-duration').value='30';nodes.get('symphony-agents').value='4';nodes.get('symphony-agents').onchange();assert.match(nodes.get('symphony-session-preview').textContent,/120 agent-minutes/);clearSymphony();assert.equal(nodes.get('symphony-duration').value,'15');assert.equal(nodes.get('symphony-agents').value,'1');assert.match(nodes.get('symphony-session-preview').textContent,/15 agent-minutes/);}finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}});

test('adaptive preview is explicit, bounded and never claims live scaling',()=>{
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 assert.ok(html.includes('<option value="auto">Automatic (Adaptive)</option>'));
 assert.match(symphonySessionPreview('30','auto'),/start with 1 agent, proposed ceiling 3, at most 90 agent-minutes/);
 assert.match(symphonySessionPreview('480','auto'),/1440 agent-minutes/);
 assert.match(symphonySessionPreview('0','auto'),/Invalid/);
 assert.match(symphonySessionPreview('30','auto'),/no live execution/);
});
test('adaptive selection is ephemeral and resets to manual one agent',()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{initSymphony({repository:()=> 'owner/repo',isActive:()=>true});nodes.get('symphony-agents').value='auto';nodes.get('symphony-agents').onchange();assert.match(nodes.get('symphony-session-preview').textContent,/Adaptive preview/);clearSymphony();assert.equal(nodes.get('symphony-agents').value,'1');}finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('merge policy preview has strict choices and denies authority',()=>{
 assert.match(symphonyMergePolicyPreview('manual'),/operator approves every merge/);
 assert.match(symphonyMergePolicyPreview('autonomous'),/green required CI/);
 assert.match(symphonyMergePolicyPreview('autonomous'),/current commit/);
 assert.match(symphonyMergePolicyPreview('autonomous'),/No merge authority/);
 for(const value of [undefined,null,true,'auto','AUTONOMOUS',''])assert.match(symphonyMergePolicyPreview(value),/Invalid merge policy/);
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 assert.ok(html.includes('<option value="manual" selected>Manual approval</option><option value="autonomous">Autonomous merge</option>'));
});
test('merge policy preference is local and reset on session reset or clear',()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{initSymphony({repository:()=> 'owner/repo',isActive:()=>true});const select=nodes.get('symphony-merge-policy'),preview=nodes.get('symphony-merge-preview');
 assert.equal(select.value,'manual');select.value='autonomous';select.onchange();assert.match(preview.textContent,/Autonomous merge/);
 resetSymphonySession();assert.equal(select.value,'manual');assert.match(preview.textContent,/Manual approval/);
 select.value='autonomous';select.onchange();clearSymphony();assert.equal(select.value,'manual');assert.match(preview.textContent,/Manual approval/);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('manual diagnostic accepts numeric PR input and calls the scoped API exactly once',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{
  const calls=[];let repo='owner/repo';
  initSymphony({repository:()=>repo,home:()=> 'owner/repo',isActive:()=>true,api:async(...args)=>{calls.push(args);return {state:'observed',mergeAuthorized:false};}});
  const input=nodes.get('symphony-probe-pr'),button=nodes.get('symphony-probe-run');
  for(const value of ['','0','-1','1.5','01','1e2','1000000000','abc']){
   input.value=value;await button.onclick();
  }
  assert.equal(calls.length,0);
  repo='owner/other';input.value='171';await button.onclick();assert.equal(calls.length,0);
  repo='owner/repo';await button.onclick();
  assert.deepEqual(calls,[['/api/symphony/ci-probe',{repository:'owner/repo',number:171},45000]]);
  assert.match(nodes.get('symphony-probe-status').textContent,/qualification still required/);
  assert.equal(nodes.get('symphony-probe-result').hidden,false);
  assert.equal(button.disabled,false);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
test('manual diagnostic suppresses concurrent clicks and discards late results after clear',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{
  let release,calls=0;
  initSymphony({repository:()=> 'owner/repo',home:()=> 'owner/repo',isActive:()=>true,api:()=>{calls++;return new Promise(resolve=>{release=resolve;});}});
  nodes.get('symphony-probe-pr').value='171';const button=nodes.get('symphony-probe-run');
  const pending=button.onclick();assert.equal(button.disabled,true);await button.onclick();assert.equal(calls,1);
  clearSymphonyProbe();release({state:'observed',mergeAuthorized:false});await pending;
  assert.equal(nodes.get('symphony-probe-result').hidden,true);assert.equal(nodes.get('symphony-probe-result').textContent,'');assert.equal(button.disabled,false);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('runtime diagnostic is manual, home-scoped, bounded and rejects concurrent or stale results',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{
  let repo='other/repo',active=true,release;const calls=[];
  initSymphony({repository:()=>repo,home:()=> 'owner/repo',isActive:()=>active,api:(...args)=>{calls.push(args);return new Promise(resolve=>{release=resolve;});}});
  const button=nodes.get('symphony-runtime-run'),result=nodes.get('symphony-runtime-result'),status=nodes.get('symphony-runtime-status');
  const response={state:'reference-passed',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{signature:true,tamperRejected:true,replayRejected:true}};
  await button.onclick();assert.equal(calls.length,0);repo='owner/repo';active=false;await button.onclick();assert.equal(calls.length,0);active=true;
  const pending=button.onclick();await button.onclick();assert.deepEqual(calls,[['/api/symphony/observation-diagnostic',{repository:'owner/repo'},45000]]);
  release(response);await pending;assert.equal(result.hidden,false);assert.deepEqual(JSON.parse(result.textContent),response);assert.match(status.textContent,/live agents and production journal not verified/);
  const stale=button.onclick();clearSymphonyProbe();release(response);await stale;assert.equal(result.hidden,true);assert.equal(result.textContent,'');
  const invalid=button.onclick();release({...response,liveVerified:true});await invalid;assert.equal(result.hidden,true);assert.match(status.textContent,/invalid/);
  const inconsistent=button.onclick();release({...response,checks:{...response.checks,signature:false}});await inconsistent;assert.equal(result.hidden,true);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('storage diagnostic is manual and home-scoped, validates five checks and clears stale results',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{
  let repo='other/repo',active=true,release;const calls=[];
  initSymphony({repository:()=>repo,home:()=> 'owner/repo',isActive:()=>active,api:(...args)=>{calls.push(args);return new Promise(resolve=>{release=resolve;});}});
  const button=nodes.get('symphony-storage-run'),result=nodes.get('symphony-storage-result'),status=nodes.get('symphony-storage-status');
  const response={state:'reference-passed',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{recorded:true,readBack:true,replayRejected:true,rollback:true,cleanup:true}};
  assert.equal(calls.length,0);await button.onclick();assert.equal(calls.length,0);repo='owner/repo';active=false;await button.onclick();assert.equal(calls.length,0);active=true;
  const pending=button.onclick();await button.onclick();assert.deepEqual(calls,[['/api/symphony/storage-diagnostic',{repository:'owner/repo'},45000]]);
  release(response);await pending;assert.equal(result.hidden,false);assert.deepEqual(JSON.parse(result.textContent),response);assert.match(status.textContent,/5\/5 synthetic storage checks passed/);
  const blocked=button.onclick();release({...response,state:'blocked',checks:{...response.checks,cleanup:false}});await blocked;assert.equal(result.hidden,false);assert.match(status.textContent,/4\/5/);assert.match(status.textContent,/Cleanup not confirmed/);
  const stale=button.onclick();clearSymphonyProbe();release(response);await stale;assert.equal(result.hidden,true);assert.equal(result.textContent,'');
  const invalid=button.onclick();release({...response,journalWriteAuthorized:true});await invalid;assert.equal(result.hidden,true);assert.match(status.textContent,/invalid/);
  const inconsistent=button.onclick();release({...response,checks:{...response.checks,rollback:false}});await inconsistent;assert.equal(result.hidden,true);
  assert.equal(button.disabled,false);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('cross-request diagnostic requires three manual ordered phases and correlates the run ID',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{
  let repo='other/repo',active=true,release;const calls=[];
  initSymphony({repository:()=>repo,home:()=> 'owner/repo',isActive:()=>active,api:(...args)=>{calls.push(args);return new Promise(resolve=>{release=resolve;});}});
  const record=nodes.get('symphony-cross-record'),read=nodes.get('symphony-cross-read'),finish=nodes.get('symphony-cross-finish'),result=nodes.get('symphony-cross-result'),status=nodes.get('symphony-cross-status');
  const base={runId:'a'.repeat(32),synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false};
  assert.equal(read.disabled,true);assert.equal(finish.disabled,true);await record.onclick();await read.onclick();assert.equal(calls.length,0);
  repo='owner/repo';active=false;await record.onclick();assert.equal(calls.length,0);active=true;
  const first=record.onclick();await record.onclick();await finish.onclick();assert.equal(calls.length,1);release({...base,state:'recorded-reference'});await first;
  assert.equal(read.disabled,false);assert.equal(record.disabled,true);
  const second=read.onclick();release({...base,state:'read-reference',readBack:true});await second;
  assert.equal(finish.disabled,false);
  const third=finish.onclick();release({...base,state:'reference-passed',replayRejected:true,cleanup:true});await third;
  assert.equal(calls.length,3);assert.deepEqual(calls.map(c=>c[1]),[{repository:'owner/repo',phase:'record'},{repository:'owner/repo',phase:'read',expectedRunId:base.runId},{repository:'owner/repo',phase:'finish',expectedRunId:base.runId}]);assert.ok(calls.every(c=>c[0]==='/api/symphony/cross-request-diagnostic'&&c[1].repository==='owner/repo'));
  assert.equal(JSON.parse(result.textContent).length,3);assert.match(status.textContent,/3\/3 phases passed/);assert.equal(record.disabled,true);
  clearSymphonyProbe();const stale=record.onclick();clearSymphonyProbe();release({...base,state:'recorded-reference'});await stale;assert.equal(result.hidden,true);
  const newRun=record.onclick();release({...base,state:'recorded-reference'});await newRun;
  const mismatch=read.onclick();release({...base,runId:'b'.repeat(32),state:'read-reference',readBack:true});await mismatch;
  assert.equal(finish.disabled,true);assert.match(status.textContent,/Stop/);assert.equal(JSON.parse(result.textContent).length,1);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('inspection resumes only by manual revalidation and never invents original record evidence',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{
  let release,repo='owner/repo';const calls=[];
  initSymphony({repository:()=>repo,home:()=> 'owner/repo',isActive:()=>true,api:(...args)=>{calls.push(args);return new Promise(resolve=>{release=resolve;});}});
  const inspect=nodes.get('symphony-cross-inspect'),record=nodes.get('symphony-cross-record'),read=nodes.get('symphony-cross-read'),finish=nodes.get('symphony-cross-finish'),status=nodes.get('symphony-cross-status'),result=nodes.get('symphony-cross-result');
  const base={synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false},runId='a'.repeat(32);
  repo='other/repo';await inspect.onclick();assert.equal(calls.length,0);repo='owner/repo';
  const p=inspect.onclick();await inspect.onclick();await record.onclick();assert.equal(calls.length,1);
  release({...base,state:'occupied',runId,phase:'read',wire:'never display'});await p;
  assert.equal(record.disabled,true);assert.equal(read.disabled,false);assert.equal(finish.disabled,true);
  assert.equal(JSON.parse(result.textContent)[0].storedPhase,'read');assert.ok(!result.textContent.includes('never display'));
  const r=read.onclick();assert.deepEqual(calls[1][1],{repository:'owner/repo',phase:'read',expectedRunId:runId});release({...base,state:'read-reference',runId,readBack:true});await r;
  const f=finish.onclick();assert.deepEqual(calls[2][1],{repository:'owner/repo',phase:'finish',expectedRunId:runId});release({...base,state:'reference-passed',runId,replayRejected:true,cleanup:true});await f;
  assert.match(status.textContent,/Recovered synthetic experiment/);assert.ok(!status.textContent.includes('3/3'));
  assert.deepEqual(JSON.parse(result.textContent).map(x=>x.phase),['inspect','read','finish']);
  const q=inspect.onclick();release({...base,state:'incomplete'});await q;assert.equal(record.disabled,true);assert.equal(read.disabled,true);assert.equal(finish.disabled,true);
  const e=inspect.onclick();release({...base,state:'empty'});await e;assert.equal(record.disabled,false);
  const stale=inspect.onclick();clearSymphonyProbe();release({...base,state:'occupied',runId,phase:'recorded'});await stale;assert.equal(result.hidden,true);assert.equal(read.disabled,true);
  const invalid=inspect.onclick();release({...base,state:'occupied',runId:'bad',phase:'recorded'});await invalid;assert.equal(record.disabled,true);assert.equal(read.disabled,true);assert.equal(finish.disabled,true);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('integration diagnostic requires fresh confirmation, validates six checks and discards stale evidence',async()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{
  let repo='owner/repo',active=true,release;const calls=[];
  initSymphony({repository:()=>repo,home:()=> 'owner/repo',isActive:()=>active,api:(...args)=>{calls.push(args);return new Promise(resolve=>{release=resolve;});}});
  const confirm=nodes.get('symphony-integration-confirm'),button=nodes.get('symphony-integration-run'),result=nodes.get('symphony-integration-result'),status=nodes.get('symphony-integration-status');
  const response={state:'reference-passed',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{reservationExcluded:true,signedIngestion:true,receiptProjection:true,replayRejected:true,revocationDowngrade:true,cleanup:true}};
  const check=()=>{confirm.checked=true;confirm.onchange();};
  assert.equal(button.disabled,true);await button.onclick();assert.equal(calls.length,0);
  repo='other/repo';check();await button.onclick();assert.equal(calls.length,0);assert.equal(confirm.checked,false);
  repo='owner/repo';active=false;check();await button.onclick();assert.equal(calls.length,0);active=true;
  const first=button.onclick();await button.onclick();assert.deepEqual(calls,[['/api/symphony/integration-diagnostic',{repository:'owner/repo',confirmSyntheticIntegration:true},45000]]);
  assert.equal(confirm.disabled,true);assert.equal(confirm.checked,false);assert.equal(button.disabled,true);
  release({...response,privateKey:'not displayed',checks:{...response.checks,extra:'not displayed'}});await first;
  assert.deepEqual(JSON.parse(result.textContent),response);assert.equal(result.hidden,false);assert.match(status.textContent,/6\/6 synthetic integration checks passed/);assert.equal(button.disabled,true);
  await button.onclick();assert.equal(calls.length,1);
  check();const blocked=button.onclick();release({...response,state:'blocked',checks:{...response.checks,cleanup:false}});await blocked;assert.match(status.textContent,/Cleanup not confirmed/);
  check();const stale=button.onclick();clearSymphonyProbe();release(response);await stale;assert.equal(result.hidden,true);assert.equal(result.textContent,'');assert.equal(button.disabled,true);
  for(const bad of [{...response,liveVerified:true},{...response,checks:{...response.checks,cleanup:false}},{...response,state:'blocked'},{...response,checks:{...response.checks,receiptProjection:'true'}}]){
   check();const pending=button.onclick();release(bad);await pending;assert.equal(result.hidden,true);assert.match(status.textContent,/invalid/);
  }
  check();const switched=button.onclick();repo='other/repo';release(response);await switched;assert.equal(result.hidden,true);assert.equal(button.disabled,true);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('integrated allocation follows session pool and resets with session lifecycle',()=>{
 const original=globalThis.document,{nodes,document}=mockDOM();globalThis.document=document;
 try{
  initSymphony({repository:()=> 'owner/repo',isActive:()=>true});
  assert.match(nodes.get('ars-allocation-pool').textContent,/1 slots/);
  nodes.get('symphony-agents').value='10';nodes.get('symphony-agents').onchange();
  assert.match(nodes.get('ars-allocation-pool').textContent,/10 slots/);
  nodes.get('ars-weight-discussion').value='11';nodes.get('ars-weight-discussion').oninput();
  assert.match(nodes.get('ars-allocation-status').textContent,/blocked/);
  resetSymphonySession({preserveAllocation:true});
  assert.equal(nodes.get('ars-weight-discussion').value,'11');
  assert.match(nodes.get('ars-allocation-status').textContent,/blocked/);
  resetSymphonySession();
  assert.equal(nodes.get('ars-weight-discussion').value,'10');
  assert.match(nodes.get('ars-allocation-total').textContent,/100%/);
  assert.match(nodes.get('ars-allocation-pool').textContent,/1 slots/);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
