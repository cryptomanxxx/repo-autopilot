import test from 'node:test';
import assert from 'node:assert/strict';
import {forumAreas,forumPreview,initForum,clearForum,refreshForum} from '../worker/public/ars-forum.js';
const snapshot=(repository,titles)=>({repository,state:'loaded',sha:'a'.repeat(40),groups:titles.map(title=>({title}))});
test('derive only selected repository tracks and reject malformed snapshots',()=>{
 const s=snapshot('owner/repo',['RA-ARS','RA-GRAPH']);
 assert.deepEqual(forumAreas('owner/repo',s).map(a=>a.id),['general','track:RA-ARS','track:RA-GRAPH']);
 assert.equal(forumAreas('other/repo',s),null);
 assert.deepEqual(forumAreas('OWNER/Repo',s),forumAreas('owner/repo',s));
 assert.equal(forumAreas('owner/repo',{...s,repository:null}),null);
 for(const invalid of [{...s,sha:'bad'}, {...s,state:'missing'},snapshot('owner/repo',['same','same']),snapshot('owner/repo',['']),snapshot('owner/repo',Array.from({length:13},(_,i)=>'t'+i))])assert.equal(forumAreas('owner/repo',invalid),null);
});
test('local drafts, missing plans, failure, refresh and stale repository responses',async()=>{
 const node=()=>({value:'',textContent:'',children:[],events:{},append(n){this.children.push(n);},replaceChildren(){this.children=[];},addEventListener(k,v){this.events[k]=v;}});
 const nodes=Object.fromEntries(['forum-area','forum-draft','forum-local-messages','forum-status','forum-topic','forum-scope','forum-form','forum-plan-status','forum-refresh'].map(id=>[id,node()]));
 const original=globalThis.document;globalThis.document={getElementById:id=>nodes[id],createElement:node};
 let repo='owner/repo',active=true;
 const requests=[];
 const api=(...args)=>new Promise(resolve=>requests.push({args,resolve}));
 try{
  initForum({selected:()=>repo,isActive:()=>active,api});
  const submit=()=>nodes['forum-form'].events.submit({preventDefault(){}});
  const first=refreshForum();
  assert.equal(requests[0].args[0],'/api/research-plan?repo=owner%2Frepo');
  requests[0].resolve(snapshot('Owner/Repo',['RA-ARS','RA-GRAPH']));await first;
  assert.equal(nodes['forum-area'].children.length,3);
  assert.match(nodes['forum-scope'].textContent,/owner\/repo/);
  assert.deepEqual(forumPreview('track:RA-ARS'),{area:'track:RA-ARS',topic:'Research discussion: RA-ARS',synthetic:true,dispatchAuthorized:false});
  repo='OWNER/REPO';await refreshForum();assert.equal(requests.length,1);
  nodes['forum-draft'].value='<script>test</script>';submit();
  assert.equal(nodes['forum-local-messages'].children[0].textContent,'Human local draft (not published): <script>test</script>');
  for(let i=0;i<12;i++){nodes['forum-draft'].value='draft';submit();}
  assert.equal(nodes['forum-local-messages'].children.length,10);
  nodes['forum-area'].value='track:RA-ARS';nodes['forum-area'].events.change();
  assert.equal(nodes['forum-local-messages'].children.length,0);
  assert.match(nodes['forum-topic'].textContent,/RA-ARS/);
  nodes['forum-draft'].value='x'.repeat(1001);submit();assert.equal(nodes['forum-local-messages'].children.length,0);
  const old=refreshForum({force:true});repo='other/repo';clearForum();const next=refreshForum();
  requests[2].resolve(snapshot(repo,['OPA-W']));await next;
  requests[1].resolve(snapshot('owner/repo',['RA-ARS']));await old;
  assert.deepEqual(nodes['forum-area'].children.map(n=>n.value),['general','track:OPA-W']);
  assert.match(nodes['forum-scope'].textContent,/other\/repo/);
  const missing=refreshForum({force:true});requests[3].resolve({repository:'Other/Repo',state:'missing'});await missing;
  assert.deepEqual(nodes['forum-area'].children.map(n=>n.value),['general']);
  nodes['forum-draft'].value='valid';submit();assert.equal(nodes['forum-local-messages'].children.length,1);
  const invalid=refreshForum({force:true});requests[4].resolve({repository:repo,state:'invalid'});await invalid;
  nodes['forum-draft'].value='blocked';submit();assert.equal(nodes['forum-local-messages'].children.length,0);
  assert.match(nodes['forum-plan-status'].textContent,/unavailable/);
  const hidden=refreshForum({force:true});active=false;clearForum();requests[5].resolve(snapshot(repo,['STALE']));await hidden;
  assert.deepEqual(nodes['forum-area'].children.map(n=>n.value),['general']);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
