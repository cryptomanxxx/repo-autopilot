import test from 'node:test';
import assert from 'node:assert/strict';
import {openPullPage} from '../worker/src/open-pulls.js';
import {collectOpenPulls} from '../worker/public/all-repos.js';

const row=n=>({number:n,title:`PR ${n}`,state:'open',draft:false});
const repos=(...names)=>names.map(fullName=>({fullName}));
test('open-only API uses pages independent of recent dashboard sample',async()=>{
  const calls=[];
  const data=await openPullPage({api:async path=>{calls.push(path);return Array.from({length:100},(_,i)=>row(i+1));}},'owner/one',2);
  assert.deepEqual(calls,['pulls?state=open&sort=created&direction=asc&per_page=100&page=2']);
  assert.equal(data.pulls.length,100);
  assert.equal(data.more,true);
  assert.equal(data.repository,'owner/one');
  assert.equal((await openPullPage({api:async()=>[]},'owner/one',3)).more,false);
  await assert.rejects(openPullPage({api:async()=>[{...row(1),state:'closed'}]},'owner/one',1));
});
test('all repositories, deduplicated pages, same PR numbers in different repos and partial failures',async()=>{
  const result=await collectOpenPulls(async url=>{
    const params=new URL(url,'https://example.com').searchParams,repository=params.get('repo'),page=Number(params.get('page'));
    if(repository==='owner/fail')throw new Error('Unavailable');
    return {repository,page,pulls:page===1?[row(1)]:[row(1),row(2)],more:repository==='owner/one'&&page===1};
  },repos('owner/one','OWNER/ONE','owner/two','owner/fail'));
  assert.equal(result.length,3);
  assert.equal(result[0].pulls.length,2);
  assert.equal(result[1].pulls.length,1);
  assert.equal(result[2].complete,false);
  assert.equal(result[2].error,'Unavailable');
});
test('pagination, upper bound and incomplete status',async()=>{
  let calls=0;
  const [result]=await collectOpenPulls(async url=>{
    calls++;
    const page=Number(new URL(url,'https://example.com').searchParams.get('page'));
    return {repository:'owner/one',page,pulls:[row(1),row(page+1)],more:true};
  },repos('owner/one'));
  assert.equal(calls,10);
  assert.equal(result.pulls.length,11);
  assert.equal(result.complete,false);
});
test('cancelled collection does not fetch another page or publish stale results',async()=>{
  let active=true,calls=0;
  const result=await collectOpenPulls(async()=>{calls++;active=false;return {repository:'owner/one',page:1,pulls:[row(1)],more:true};},repos('owner/one'),{active:()=>active});
  assert.equal(calls,1);
  assert.deepEqual(result,[]);
});
test('repository mismatch is never accepted',async()=>{
  const [result]=await collectOpenPulls(async()=>({repository:'owner/other',page:1,pulls:[row(1)],more:false}),repos('owner/one'));
  assert.equal(result.complete,false);
  assert.deepEqual(result.pulls,[]);
});
