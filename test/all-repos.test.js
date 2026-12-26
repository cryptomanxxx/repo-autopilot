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

import {collectPullDetails,DETAIL_BATCH,pullKey,statusCategory} from '../worker/public/all-repos.js';
const task=(repository,number)=>({repository,pr:{...row(number),updatedAt:'2026-12-26T04:20:00Z'}});
function detail(repository,number,readiness='ready',state='open'){
  return {...row(number),state,url:`https://github.com/${repository}/pull/${number}`,headSha:'a'.repeat(40),
    readiness:{state:readiness,label:readiness,reasons:[]},codex:{state:'clear',label:'clear'},
    ci:'success',progress:{reviewCount:1,updatesAfterReview:0}};
}
test('rich statuses are scoped by repository and PR number; manual refresh bypasses cache',async()=>{
  const calls=[];
  const results=await collectPullDetails(async url=>{
    calls.push(url);
    const parsed=new URL(url,'https://example.com'),repo=parsed.searchParams.get('repo');
    assert.equal(parsed.pathname,'/api/dashboard/pulls/3');
    assert.equal(parsed.searchParams.get('fresh'),'1');
    assert.equal(parsed.searchParams.get('updated'),'2026-12-26T04:20:00Z');
    return detail(repo,3,repo==='owner/one'?'ready':'not_ready');
  },[task('owner/one',3),task('owner/two',3)],{fresh:true});
  assert.equal(calls.length,2);
  assert.equal(statusCategory(results.find(r=>r.key===pullKey('owner/one',3)).detail),'ready');
  assert.equal(statusCategory(results.find(r=>r.key===pullKey('owner/two',3)).detail),'attention');
});
test('failed or mismatched detail reads remain unknown, and incomplete evidence never appears ready',async()=>{
  const results=await collectPullDetails(async url=>{
    const repo=new URL(url,'https://example.com').searchParams.get('repo');
    if(repo==='owner/fail')throw new Error('Temporary error');
    if(repo==='owner/wrong')return detail('owner/other',3);
    return {...detail(repo,3),detailError:'Checks incomplete'};
  },[task('owner/fail',3),task('owner/wrong',3),task('owner/partial',3)]);
  for(const {detail:result} of results){
    assert.equal(statusCategory(result),'unknown');
    assert.equal(result.readiness.state,'unknown');
    assert.ok(result.detailError);
  }
  assert.equal(results.find(r=>r.key==='owner/wrong#3').detail.url,'https://github.com/owner/wrong/pull/3');
});
test('PRs closed or merged since list discovery retain their observed state for exclusion',async()=>{
  const result=await collectPullDetails(async()=>detail('owner/one',3,'merged','merged'),[task('owner/one',3)]);
  assert.equal(result[0].detail.state,'merged');
});
test('status enrichment is limited to 30 per batch and three concurrent requests',async()=>{
  let inflight=0,max=0;
  const results=await collectPullDetails(async url=>{
    inflight++;max=Math.max(max,inflight);
    await new Promise(resolve=>setImmediate(resolve));inflight--;
    const parsed=new URL(url,'https://example.com');
    return detail(parsed.searchParams.get('repo'),Number(parsed.pathname.split('/').at(-1)));
  },Array.from({length:DETAIL_BATCH+5},(_,i)=>task('owner/one',i+1)));
  assert.equal(results.length,DETAIL_BATCH);
  assert.equal(max,3);
  assert.equal(new Set(results.map(r=>r.key)).size,DETAIL_BATCH);
});
test('status enrichment stops scheduling and publishing results when view becomes inactive',async()=>{
  let active=true,calls=0;
  const results=await collectPullDetails(async()=>{
    calls++;active=false;return detail('owner/one',1);
  },[task('owner/one',1),task('owner/two',1)],{active:()=>active});
  assert.equal(calls,1);
  assert.deepEqual(results,[]);
});

import {initAllRepos,clearAllRepos} from '../worker/public/all-repos.js';
test('aggregate UI uses rich rows, hides closed PRs, filters by status and returns to selected dashboard',async()=>{
  const previous=globalThis.document;
  const make=tag=>({
    tag,children:[],dataset:{},hidden:false,disabled:false,checked:false,value:'all',
    append(...nodes){this.children.push(...nodes);},
    replaceChildren(...nodes){this.children=nodes;},
    setAttribute(){},
    querySelectorAll(selector){
      const matches=n=>selector==='details[open]'?n.tag==='details'&&n.open:
        selector==='details.pr-row'?n.tag==='details'&&n.className==='pr-row':
        selector==='.all-repos-group'?n.className==='all-repos-group':false;
      const result=[];
      const visit=n=>{for(const child of n.children||[]){if(matches(child))result.push(child);visit(child);}};
      visit(this);return result;
    }
  });
  const ids=['all-repos','all-repos-view','single-repo-dashboard','all-repos-results','all-repos-status','all-repos-refresh','all-repos-more','all-repos-filter','all-repos-summary','all-repos-empty'];
  const elements=Object.fromEntries(ids.map(id=>[id,make('div')]));
  globalThis.document={createElement:make,getElementById:id=>elements[id]};
  try{
    let returned=false;
    const names=['owner/ready','owner/attention','owner/closed','owner/failed'];
    initAllRepos({onSingle:()=>{returned=true;},api:async url=>{
      const parsed=new URL(url,'https://example.com'),repository=parsed.searchParams.get('repo');
      if(parsed.pathname==='/api/repos')return {repositories:repos(...names),truncated:false};
      if(parsed.pathname==='/api/open-pulls'){
        if(repository===names[3])throw new Error('List unavailable');
        return {repository,page:1,pulls:[row(3)],more:false};
      }
      return detail(repository,3,repository===names[0]?'ready':'not_ready',repository===names[2]?'closed':'open');
    }});
    elements['all-repos'].checked=true;elements['all-repos'].onchange();
    // Two phases (discovery and statuses) finish before assertions.
    for(let i=0;i<20&&elements['all-repos-refresh'].disabled;i++)await new Promise(resolve=>setImmediate(resolve));
    assert.equal(elements['all-repos-refresh'].disabled,false);
    const list=elements['all-repos-results'];
    const rows=list.querySelectorAll('details.pr-row');
    assert.equal(rows.length,2);
    assert.deepEqual(rows.map(r=>r.dataset.category),['ready','attention']);
    assert.equal(rows[0].children[1].children[0].children[0].href,'/?repo=owner%2Fready#pr-3');
    assert.match(elements['all-repos-status'].textContent,/1 no longer open/);
    const filter=elements['all-repos-filter'];
    filter.value='ready';filter.onchange();
    assert.equal(rows[0].hidden,false);assert.equal(rows[1].hidden,true);
    const groups=list.querySelectorAll('.all-repos-group');
    assert.equal(groups[1].hidden,true);
    assert.equal(groups[2].dataset.incomplete,'true');assert.equal(groups[2].hidden,false);
    filter.value='unknown';filter.onchange();
    assert.equal(elements['all-repos-empty'].hidden,false);
    elements['all-repos'].checked=false;elements['all-repos'].onchange();
    assert.equal(returned,true);assert.equal(elements['all-repos-view'].hidden,true);
    assert.equal(elements['single-repo-dashboard'].hidden,false);
    assert.equal(list.children.length,0);
  }finally{clearAllRepos();if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
