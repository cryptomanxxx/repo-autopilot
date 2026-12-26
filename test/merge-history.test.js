import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeHistoryPage,validMergeCursor} from '../worker/src/merge-history.js';
import {mergeOriginTrailer} from '../worker/public/merge-origin.js';
import {collectMergePages,mergeHistoryModel,renderMergeHistory} from '../worker/public/merge-history.js';
const repository='owner/repo',head='a'.repeat(40),sha='b'.repeat(40),at='2026-12-26T09:00:00Z';
const pr=(number=1,mode='autonomous-ai')=>({number,title:'Research <example>',merged:true,mergedAt:at,headRefOid:head,mergeCommit:{oid:sha,message:mergeOriginTrailer({repository,number,head,mode})}});
const response=(nodes=[pr()],hasNextPage=true,endCursor='cursor-1')=>({data:{repository:{nameWithOwner:repository,pullRequests:{nodes,pageInfo:{hasNextPage,endCursor}}}}});
const client=(value,check=()=>{})=>async(url,options)=>{check(url,options);return Response.json(value);};
test('one bounded read query returns only merged PRs and existing provenance, never raw messages',async()=>{
  const data=await mergeHistoryPage({repository,token:'test-token',after:'cursor-0',fetchImpl:client(response([pr(),pr(2,'human-approved')]),(url,options)=>{
    assert.equal(url,'https://api.github.com/graphql');assert.equal(options.method,'POST');
    const {query,variables}=JSON.parse(options.body);assert.match(query,/states:MERGED/);assert.match(query,/mergeCommit\{oid message\}/);
    assert.deepEqual(variables,{owner:'owner',name:'repo',after:'cursor-0',first:20});
  })});
  assert.equal(data.nextCursor,'cursor-1');assert.deepEqual(data.pulls.map(p=>p.mergeOrigin),['autonomous-ai','human-approved']);
  assert.ok(data.pulls.every(p=>p.mergeOriginAvailable===true&&!('message' in p)&&!('mergeCommit' in p)));
});
test('unmarked, mismatched and unavailable commits remain unknown',async()=>{
  const a=pr(),b=pr(2),c=pr(3),d=pr(4);
  a.mergeCommit.message='legacy';b.mergeCommit.message=pr().mergeCommit.message;c.mergeCommit=null;d.headRefOid='c'.repeat(40);
  const result=await mergeHistoryPage({repository,token:'test',fetchImpl:client(response([a,b,c,d],false,null))});
  assert.equal(result.nextCursor,null);assert.deepEqual(result.pulls.map(p=>p.mergeOrigin),Array(4).fill('unknown'));
  assert.deepEqual(result.pulls.map(p=>p.mergeOriginAvailable),[true,true,false,true]);
});
test('partial GraphQL errors, mismatched scope, open PR and stuck cursors fail closed',async()=>{
  for(const payload of [{...response(),errors:[{message:'partial'}]}, {data:{repository:{...response().data.repository,nameWithOwner:'other/repo'}}},response([{...pr(),merged:false}]),response([pr()],true,'same')]){
    await assert.rejects(mergeHistoryPage({repository,token:'test',after:'same',fetchImpl:client(payload)}));
  }
  assert.equal(validMergeCursor('x'.repeat(513)),false);assert.equal(validMergeCursor(''),false);
  await assert.rejects(mergeHistoryPage({repository,token:'test',fetchImpl:async()=>new Response('',{status:401})}),{status:401});
});
const event=(number,mergedAt=at,mergeOrigin='autonomous-ai',mergeOriginAvailable=true)=>({number,title:'Research',mergedAt,mergeOrigin,mergeOriginAvailable});
const repo=(repository)=>({repository,pulls:[],pages:0,cursor:null,error:''});
test('chronological merge sorting, cross-repository identity, filters and conservative counting',()=>{
  const a=repo('owner/a'),b=repo('owner/b');
  a.pulls=[event(1),event(1),event(2,'2026-12-25T09:00:00Z','human-approved')];
  b.pulls=[event(1,'2026-12-26T10:00:00Z','autonomous-ai',false)];
  const r=mergeHistoryModel([a,b]);assert.equal(r.merged,3);assert.equal(r.ai,1);assert.equal(r.human,1);assert.equal(r.unknown,1);
  assert.deepEqual(r.events.map(e=>e.repository+'#'+e.number),['owner/b#1','owner/a#1','owner/a#2']);
  assert.equal(mergeHistoryModel([a,b],{mode:'unknown'}).events.length,1);
  assert.equal(mergeHistoryModel([a,b],{repository:'OWNER/A'}).merged,2);
});
test('pagination retains prior results, rejects cross-repo responses, retries failed pages',async()=>{
  const a=repo('owner/a'),b=repo('owner/b');
  await collectMergePages(async path=>{
    const params=new URL(path,'https://example.test').searchParams;
    return {repository:params.get('repo')==='owner/a'?'owner/a':'other/repo',pulls:[event(1)],nextCursor:'c1'};
  },[a,b]);
  assert.equal(a.pages,1);assert.equal(a.cursor,'c1');assert.equal(b.pages,0);assert.match(b.error,/Unexpected/);
  await collectMergePages(async path=>{
    const params=new URL(path,'https://example.test').searchParams;
    assert.equal(params.get('after'),params.get('repo')==='owner/a'?'c1':null);
    return {repository:params.get('repo'),pulls:[event(2)],nextCursor:null};
  },[a,b]);
  assert.equal(a.pulls.length,2);assert.equal(b.pulls.length,1);assert.equal(b.error,'');assert.equal(a.cursor,null);
});
test('bounded concurrency and batch size; navigating away discards pending pages',async()=>{
  const repos=Array.from({length:25},(_,i)=>repo('owner/r'+i));let inFlight=0,peak=0,calls=0;
  await collectMergePages(async path=>{calls++;peak=Math.max(peak,++inFlight);await new Promise(r=>setImmediate(r));inFlight--;return {repository:new URL(path,'https://example.test').searchParams.get('repo'),pulls:[],nextCursor:null};},repos);
  assert.equal(calls,20);assert.equal(peak,3);
  const target=repo(repository);let active=true;
  await collectMergePages(async()=>{active=false;return {repository,pulls:[event(1)],nextCursor:null};},[target],{isActive:()=>active});
  assert.equal(target.pages,0);assert.deepEqual(target.pulls,[]);
});
test('timeline uses safe text and repo-scoped GitHub links, with unknown evidence label',()=>{
  const original=globalThis.document,make=()=>({children:[],dataset:{},append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;}});
  globalThis.document={createElement:make};
  try{
    const a=repo(repository);a.pulls=[{...event(7,at,'autonomous-ai',false),title:'<script>unsafe</script>'}];
    const container=make(),summary=make();
    renderMergeHistory({repos:[a],container,summary});
    const row=container.children[1],detail=row.children[1],link=detail.children[1];
    assert.equal(link.href,'https://github.com/owner/repo/pull/7');
    assert.equal(link.textContent,'#7 <script>unsafe</script>');assert.match(row.children[2].textContent,/unknown.*unavailable/i);
    assert.match(summary.textContent,/Unknown origin: 1/);
  }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
