import test from 'node:test';
import assert from 'node:assert/strict';
import {forumAreas,forumPreview,initForum,clearForum,refreshForum,saveForum,loadMoreForum,validForumPage} from '../worker/public/ars-forum.js';
const snapshot=(repository,titles)=>({repository,state:'loaded',sha:'a'.repeat(40),groups:titles.map(title=>({title}))});
test('derive only selected repository tracks and reject malformed snapshots',()=>{
 const s=snapshot('owner/repo',['RA-ARS','RA-GRAPH']);
 assert.deepEqual(forumAreas('owner/repo',s).map(a=>a.id),['general','track:RA-ARS','track:RA-GRAPH']);
 assert.equal(forumAreas('other/repo',s),null);
 assert.deepEqual(forumAreas('OWNER/Repo',s),forumAreas('owner/repo',s));
 assert.equal(forumAreas('owner/repo',{...s,repository:null}),null);
 for(const invalid of [{...s,sha:'bad'}, {...s,state:'missing'},snapshot('owner/repo',['same','same']),snapshot('owner/repo',['']),snapshot('owner/repo',Array.from({length:13},(_,i)=>'t'+i))])assert.equal(forumAreas('owner/repo',invalid),null);
});

const record=(repository,repositoryId,sequence,patch={})=>({repository,repositoryId,sequence,id:'id-'+sequence,area:'general',body:'Draft '+sequence,createdAt:1000,provenance:'owner-saved-draft',referenceOnly:false,dispatchAuthorized:false,...patch});
const page=(repository,repositoryId,records=[],nextAfter=null)=>({repository,repositoryId,records,nextAfter,referenceOnly:false,dispatchAuthorized:false});
test('history validation rejects cross-repository, wrong identity, gaps and synthetic records',()=>{
 const p=page('Owner/Repo',123,[record('owner/repo',123,1)]);
 assert.equal(validForumPage(p,'owner/repo',123,0),true);
 assert.equal(validForumPage(p,'owner/other',123,0),false);
 assert.equal(validForumPage(p,'owner/repo',456,0),false);
 for(const patch of [{sequence:2},{repositoryId:456},{repository:'owner/other'},{provenance:'synthetic-human-draft'},{dispatchAuthorized:true},{replyTo:1},{replyTo:0}])assert.equal(validForumPage({...p,records:[{...p.records[0],...patch}]},'owner/repo',123,0),false);
});
test('explicit saves, history pagination, uncertain retry and scope changes',async()=>{
 const node=()=>({value:'',textContent:'',children:[],events:{},append(n){this.children.push(n);},replaceChildren(){this.children=[];},addEventListener(k,v){this.events[k]=v;}});
 const nodes=Object.fromEntries(['forum-area','forum-draft','forum-local-messages','forum-status','forum-topic','forum-scope','forum-form','forum-plan-status','forum-refresh','forum-save','forum-more','forum-history-status','forum-reply-status','forum-cancel-reply'].map(id=>[id,node()]));
 const original=globalThis.document;globalThis.document={getElementById:id=>nodes[id],createElement:node};
 let repo='owner/repo',active=true;
 const requests=[];
 const api=(...args)=>new Promise((resolve,reject)=>requests.push({args,resolve,reject}));
 const settle=async()=>{await Promise.resolve();await Promise.resolve();};
 try{
  initForum({selected:()=>repo,isActive:()=>active,api});
  const first=refreshForum();
  assert.equal(requests[0].args[0],'/api/research-plan?repo=owner%2Frepo');
  requests[0].resolve(snapshot('Owner/Repo',['RA-ARS']));await settle();
  requests[1].resolve(page('Owner/Repo',123,Array.from({length:20},(_,i)=>record(repo,123,i+1)),20));await first;
  assert.equal(nodes['forum-save'].disabled,false);assert.equal(nodes['forum-local-messages'].children.length,20);
  assert.equal(requests.every(r=>r.args[1]===undefined),true);
  const more=loadMoreForum();requests[2].resolve(page(repo,123,[record(repo,123,21)]));await more;
  assert.equal(nodes['forum-local-messages'].children.length,21);
  nodes['forum-draft'].value='<script>test</script>';
  const save=saveForum(),body=requests[3].args[1];
  assert.equal(body.confirmSave,true);assert.equal(body.repositoryId,123);assert.equal(body.repository,repo);
  requests[3].reject(Error('uncertain'));await save;
  assert.match(nodes['forum-status'].textContent,/not confirmed/);
  const retry=saveForum();assert.deepEqual(requests[4].args[1],body);
  requests[4].resolve(record(repo,123,22,body.draft));await settle();
  requests[5].resolve(page(repo,123,Array.from({length:20},(_,i)=>record(repo,123,i+1)),20));await retry;
  assert.match(nodes['forum-status'].textContent,/Saved permanently/);assert.equal(nodes['forum-draft'].value,'');
  nodes['forum-draft'].value='Old repo draft';
  const old=saveForum(),oldDraft=requests[6].args[1].draft;
  repo='owner/other';clearForum();const next=refreshForum();
  requests[7].resolve(snapshot(repo,['OPA-W']));await settle();
  requests[8].resolve(page(repo,456,[record(repo,456,1,{body:'Other history'})]));await next;
  requests[6].resolve(record('owner/repo',123,23,oldDraft));await old;
  assert.equal(nodes['forum-local-messages'].children.length,1);assert.match(nodes['forum-local-messages'].children[0].textContent,/Other history/);
  assert.equal(nodes['forum-status'].textContent,'');assert.equal(requests.length,9);
  nodes['forum-area'].value='track:OPA-W';nodes['forum-draft'].value='Track-specific draft';
  const refresh=refreshForum({force:true});requests[9].resolve({repository:repo,state:'missing'});await settle();
  requests[10].resolve(page(repo,456));await refresh;
  assert.equal(nodes['forum-area'].children.length,1);assert.equal(nodes['forum-save'].disabled,false);
  assert.equal(nodes['forum-draft'].value,'');assert.match(nodes['forum-status'].textContent,/Draft cleared/);
  const restore=refreshForum({force:true});requests[11].resolve(snapshot(repo,['OPA-W']));await settle();requests[12].resolve(page(repo,456));await restore;
  nodes['forum-area'].value='track:OPA-W';nodes['forum-draft'].value='Keep this draft';
  const preserve=refreshForum({force:true});requests[13].resolve(snapshot(repo,['OPA-W']));await settle();requests[14].resolve(page(repo,456));await preserve;
  assert.equal(nodes['forum-area'].value,'track:OPA-W');assert.equal(nodes['forum-draft'].value,'Keep this draft');
  const stale=refreshForum({force:true});active=false;clearForum();requests[15].resolve(snapshot(repo,['STALE']));await stale;
  assert.equal(nodes['forum-save'].disabled,true);assert.equal(nodes['forum-local-messages'].children.length,0);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('explicit thread reply retains root destination and groups replies after reload',async()=>{
 const node=()=>({value:'',textContent:'',children:[],events:{},append(n){this.children.push(n);},replaceChildren(){this.children=[];},addEventListener(k,v){this.events[k]=v;}});
 const nodes=Object.fromEntries(['forum-area','forum-draft','forum-local-messages','forum-status','forum-topic','forum-scope','forum-form','forum-plan-status','forum-refresh','forum-save','forum-more','forum-history-status','forum-reply-status','forum-cancel-reply'].map(id=>[id,node()]));
 const original=globalThis.document;globalThis.document={getElementById:id=>nodes[id],createElement:node};
 const repo='owner/repo',root=record(repo,123,1,{area:'track:RA-ARS'});let saved=null;
 const api=async(path,body)=>{
  if(path.startsWith('/api/research-plan'))return snapshot(repo,['RA-ARS']);
  if(body){assert.equal(body.draft.replyTo,1);assert.equal(body.draft.area,root.area);saved=record(repo,123,2,body.draft);return saved;}
  return page(repo,123,saved?[root,saved]:[root]);
 };
 try{
  initForum({selected:()=>repo,isActive:()=>true,api});await refreshForum();
  const reply=()=>nodes['forum-local-messages'].children[0].children[0].events.click();
  nodes['forum-draft'].value='Unrelated draft';reply();assert.match(nodes['forum-status'].textContent,/Clear or save/);
  nodes['forum-draft'].value='';reply();assert.equal(nodes['forum-area'].value,root.area);assert.equal(nodes['forum-area'].disabled,true);
  nodes['forum-draft'].value='Thread reply';await refreshForum({force:true});assert.match(nodes['forum-reply-status'].textContent,/#1/);
  assert.equal(nodes['forum-draft'].value,'Thread reply');await saveForum();
  assert.equal(saved.replyTo,1);assert.equal(nodes['forum-local-messages'].children.length,1);
  assert.match(nodes['forum-local-messages'].children[0].children[1].children[0].textContent,/Thread reply/);
  clearForum();await refreshForum();assert.equal(nodes['forum-local-messages'].children.length,1);
  assert.match(nodes['forum-local-messages'].children[0].children[1].children[0].textContent,/Thread reply/);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
