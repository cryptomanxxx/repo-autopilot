import test from 'node:test';
import assert from 'node:assert/strict';
import {FORUM_AREAS,forumPreview,initForum,clearForum,refreshForum} from '../worker/public/ars-forum.js';
test('seven synthetic discussion areas, no dispatch authority',()=>{
 assert.equal(FORUM_AREAS.length,7);
 assert.equal(new Set(FORUM_AREAS.map(a=>a.id)).size,7);
 for(const a of FORUM_AREAS)assert.deepEqual(forumPreview(a.id),{area:a.id,topic:a.topic,synthetic:true,dispatchAuthorized:false});
 assert.equal(forumPreview('unknown'),null);
});
test('local drafts are text, bounded and cleared on scope reset',()=>{
 const node=()=>({value:'',textContent:'',children:[],events:{},append(n){this.children.push(n);},replaceChildren(){this.children=[];},addEventListener(k,v){this.events[k]=v;}});
 const nodes=Object.fromEntries(['forum-area','forum-draft','forum-local-messages','forum-status','forum-topic','forum-scope','forum-form'].map(id=>[id,node()]));
 const original=globalThis.document;globalThis.document={getElementById:id=>nodes[id],createElement:node};
 let repo='owner/repo',active=true;
 try{
  initForum({selected:()=>repo,isActive:()=>active});
  const submit=()=>nodes['forum-form'].events.submit({preventDefault(){}});
  assert.equal(nodes['forum-area'].children.length,7);
  assert.match(nodes['forum-scope'].textContent,/owner\/repo/);
  nodes['forum-draft'].value='<script>test</script>';submit();
  assert.equal(nodes['forum-local-messages'].children[0].textContent,'Human local draft (not published): <script>test</script>');
  for(let i=0;i<12;i++){nodes['forum-draft'].value='draft';submit();}
  assert.equal(nodes['forum-local-messages'].children.length,10);
  nodes['forum-area'].value='society';nodes['forum-area'].events.change();
  assert.equal(nodes['forum-local-messages'].children.length,0);
  assert.match(nodes['forum-topic'].textContent,/five research roles/);
  nodes['forum-draft'].value='x'.repeat(1001);submit();assert.equal(nodes['forum-local-messages'].children.length,0);
  nodes['forum-draft'].value='valid';active=false;submit();assert.equal(nodes['forum-local-messages'].children.length,0);
  repo='other/repo';clearForum();active=true;refreshForum();
  assert.match(nodes['forum-scope'].textContent,/other\/repo/);assert.equal(nodes['forum-draft'].value,'');
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
