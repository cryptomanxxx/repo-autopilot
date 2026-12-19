import test from 'node:test';
import assert from 'node:assert/strict';
import {repositoryName,ciState,createGitHub,resolveCodexPrefix} from '../src/github.js';

test('astronomy #40: a failed science run does not turn Main CI red',async()=>{
 const repo='cryptomanxxx/debatt-ai-open-astronomy-lab';
 const sha='47d39061ceeb99a377f75349539ede08bf3f41c3';
 const pr={number:40,state:'closed',merged_at:'2026-12-09T19:35:45Z',merge_commit_sha:sha,head:{sha:'c'.repeat(40)},base:{ref:'main'}};
 const run=(path,conclusion,extra={})=>({id:48387758019,name:'Workflow',path,head_sha:sha,event:'push',head_branch:'main',repository:{full_name:repo},status:'completed',conclusion,...extra});
 const main=(conclusion='success',extra={})=>run('.github/workflows/ci.yml',conclusion,{id:48387758038,...extra});
 const fits=run('.github/workflows/fits-006.yml','failure');
 const lookalike=run('.github/workflows/other.yml','failure',{name:'CI'});
 for(const [which,listed,total,expected,wantExperiment='failure'] of [
   ['actual',[main(),fits,lookalike],3,'success'],
   ['CI also fails',[main('failure'),fits],2,'failure'],
   ['missing CI',[fits,lookalike],2,'unknown'],
   ['truncated',[main(),fits],101,'unknown'],
   ['pending',[main(null,{status:'in_progress'}),fits],2,'pending'],
   ['skipped',[main('skipped'),fits],2,'unknown'],
   ['wrong SHA',[main('success',{head_sha:'a'.repeat(40)}),fits],2,'unknown'],
   ['wrong branch',[main('success',{head_branch:'preview'}),fits],2,'unknown'],
   ['wrong repository',[main('success',{repository:{full_name:'other/repo'}}),fits],2,'unknown'],
   ['PR-only',[main('success',{event:'pull_request'}),fits],2,'unknown'],
   ['experiment on another SHA',[main(),{...fits,head_sha:'a'.repeat(40)}],2,'success',undefined],
   ['denied',null,0,'unknown',undefined],
 ]){
   const fetchImpl=async url=>{
     const parsed=new URL(url);
     if(parsed.pathname.endsWith('/actions/runs')){
       assert.equal(parsed.searchParams.get('head_sha'),sha);
       assert.equal(parsed.searchParams.get('branch'),'main');
       assert.equal(parsed.searchParams.get('event'),'push');
       return listed?{ok:true,json:async()=>({total_count:total,workflow_runs:listed})}:{ok:false,status:403};
     }
     if(url.includes('/check-runs')) {
       assert.ok(url.includes(pr.head.sha),'PR-head checks remain independent');
       return {ok:true,json:async()=>({check_runs:[{status:'completed',conclusion:'success'}]})};
     }
     return {ok:true,json:async()=>url.includes('/status?')?{statuses:[]}:[]};
   };
   const {item}=await createGitHub({fetchImpl}).pullDetails(repo,pr);
   assert.equal(item.ci,'success',which);
   assert.equal(item.postMergeCi.state,expected,which);
   assert.equal(item.postMergeCi.sha,sha,which);
   assert.equal(item.postMergeCi.available,Boolean(listed),which);
   if(which==='experiment on another SHA'||which==='denied') assert.deepEqual(item.postMergeExperiments.runs,[],which);
   else assert.deepEqual(item.postMergeExperiments.runs.map(r=>[r.state,r.url]),[[wantExperiment,`https://github.com/${repo}/actions/runs/48387758019`]],which);
 }
});
test('repository paths cannot escape the GitHub repo endpoint',()=>{assert.equal(repositoryName('octocat/Hello-World'),'octocat/Hello-World');for(const bad of ['a/../secrets','https://evil.example/a/b','a/b?x=y','a/..','a/b/c']) assert.throws(()=>repositoryName(bad));});
test('missing, failed, unfinished and successful checks remain distinct',()=>{assert.equal(ciState([],[]),'unknown');assert.equal(ciState([{status:'in_progress'}],[]),'pending');assert.equal(ciState([{status:'completed',conclusion:'success'}],[{state:'failure'}]),'failure');assert.equal(ciState([{status:'completed',conclusion:'success'}],[]),'success');assert.equal(ciState([{status:'completed',conclusion:null}],[]),'pending');});
test('API failures never become a successful snapshot',async()=>{const api=createGitHub({fetchImpl:async()=>({ok:false,status:403})});await assert.rejects(api.snapshot('a/b'),/access denied/);});
test('snapshot ties checks to head SHA and retains Codex feedback',async()=>{const paths=[];const api=createGitHub({fetchImpl:async(url)=>{paths.push(url);let data={};if(url.endsWith('/repos/a/b')) data={full_name:'a/b',html_url:'https://github.com/a/b'};else if(url.includes('/pulls?')) data=[{number:1,title:'PR',html_url:'https://github.com/a/b/pull/1',state:'closed',head:{sha:'abc'}}];else if(url.includes('/actions/runs')) data={workflow_runs:[]};else if(url.includes('/check-runs')) data={check_runs:[{status:'completed',conclusion:'success'}]};else if(url.includes('/status?')) data={statuses:[]};else if(url.includes('/issues/')) data=[{user:{login:'chatgpt-codex-connector[bot]'},body:'Fix this',html_url:'https://github.com/a/b/pull/1'}];else data=[];return {ok:true,json:async()=>data};}});const result=await api.snapshot('a/b');assert.equal(result.autonomy,false);assert.equal(result.pulls[0].ci,'success');assert.equal(result.pulls[0].codexComments[0].body,'Fix this');assert.ok(paths.some(p=>p.includes('/commits/abc/check-runs')));});

test('completed stale checks are terminal failures, including alongside pending checks',()=>{const stale={status:'completed',conclusion:'stale'};assert.equal(ciState([stale],[]),'failure');assert.equal(ciState([stale,{status:'in_progress'}],[]),'failure');});

test('repository input accepts full GitHub URLs and surrounding whitespace',()=>{
  for(const value of ['a/b','  a/b  ','https://github.com/a/b','https://github.com/a/b/','https://github.com/a/b.git','https://github.com/a/b?tab=readme#readme']) assert.equal(repositoryName(value),'a/b');
  for(const value of [null,'','https://github.com/a/./b','https://github.com/a/../b','https://github.com/a/%2e%2e','https://github.com@evil.example/a/b','https://evil.example/a/b','https://github.com/a/b/pull/1','https://github.com/a/.','https://github.com/a/..','https://github.com/a/b%2fc']) assert.throws(()=>repositoryName(value));
});

test('authenticated merge verification cannot approve a changed head or truncated threads',async()=>{
 for(const variant of ['clean','changed','truncated','error']) {
  const head='abcdef1234567890';
  const pr={number:1,state:'open',head:{sha:head},mergeable:true};
  const fetchImpl=async(url,options)=>{
   let data=[];
   if(url.endsWith('/graphql')) {
    assert.equal(options.method,'POST');
    data=variant==='error'?{errors:[{message:'denied'}]}:{data:{repository:{pullRequest:{headRefOid:variant==='changed'?'bbbbbbb':head,mergeStateStatus:'CLEAN',reviewDecision:null,reviewThreads:{pageInfo:{hasNextPage:variant==='truncated'},nodes:[]}}}}};
   } else if(url.endsWith('/repos/a/b')) data={full_name:'a/b'};
   else if(url.includes('/pulls?')) data=[pr];
   else if(url.endsWith('/pulls/1')) data=pr;
   else if(url.includes('/actions/runs')) data={workflow_runs:[]};
   else if(url.includes('/check-runs')) data={check_runs:[{status:'completed',conclusion:'success'}]};
   else if(url.includes('/status?')) data={statuses:[]};
   else if(url.includes('/issues/1/comments')) data=[{user:{login:'chatgpt-codex-connector[bot]'},created_at:'2026-10-10T12:00:00Z',body:'Codex Review: Didn\'t find any major issues. Breezy!\n**Reviewed commit:** `abcdef1234567890`'}];
   return {ok:true,json:async()=>data};
  };
  const result=await createGitHub({token:'test-token',fetchImpl}).snapshot('a/b');
  assert.equal(result.pulls[0].readiness.state,variant==='clean'?'ready':'unknown');
 }
});

test('dashboard refresh signal cannot substitute for real CI',()=>{
 const signal={name:'repo-autopilot-review-refresh-signal',status:'completed',conclusion:'success'};
 assert.equal(ciState([signal],[]),'unknown');
 assert.equal(ciState([signal,{name:'test',status:'in_progress'}],[]),'pending');
 assert.equal(ciState([signal,{name:'test',status:'completed',conclusion:'failure'}],[]),'failure');
 assert.equal(ciState([signal,{name:'test',status:'completed',conclusion:'success'}],[]),'success');
});

test('a snapshot without access to workflow runs still lists pull requests, with a warning',async()=>{
  const api=createGitHub({userAgent:'test-agent',fetchImpl:async(url,options)=>{
    assert.equal(options.headers['User-Agent'],'test-agent');
    if(url.includes('/actions/runs')) return {ok:false,status:403,json:async()=>({})};
    return {ok:true,json:async()=>url.includes('/pulls?')?[]:{full_name:'a/b',html_url:'https://github.com/a/b'}};
  }});
  const data=await api.snapshot('a/b');
  assert.deepEqual(data.workflows,[]);assert.match(data.warnings[0],/GitHub Actions runs are unavailable: GitHub access denied/);
  const browser=createGitHub({fetchImpl:async(url,options)=>{assert.equal(options.headers['User-Agent'],undefined,'browsers keep their own User-Agent');return {ok:true,json:async()=>url.includes('/actions/runs')?{workflow_runs:[]}:url.includes('/pulls?')?[]:{full_name:'a/b'}};}});
  await browser.snapshot('a/b');
});

test('Codex findings show whether their review thread was resolved on GitHub',async()=>{
 const head='abcdef1234567890',pr={number:1,state:'open',head:{sha:head},mergeable:true};
 const finding=(id,title)=>({id,user:{login:'chatgpt-codex-connector[bot]'},body:`**<sub><sub>![P2 Badge](https://img.shields.io/badge/P2-yellow)</sub></sub>  ${title}**`,original_commit_id:head,created_at:'2026-10-10T12:00:00Z',html_url:`https://github.com/a/b/pull/1#discussion_r${id}`});
 const fetchImpl=async url=>{
  let data=[];
  if(url.endsWith('/graphql')) data={data:{repository:{pullRequest:{headRefOid:head,mergeStateStatus:'BLOCKED',reviewDecision:null,reviewThreads:{pageInfo:{hasNextPage:false},nodes:[{isResolved:true,isOutdated:true,comments:{nodes:[{fullDatabaseId:'11'}]}},{isResolved:false,isOutdated:false,comments:{nodes:[{fullDatabaseId:'12'}]}},{isResolved:false,isOutdated:true,comments:{nodes:[{fullDatabaseId:'14'}]}}]}}}}};
  else if(url.endsWith('/pulls/1')) data=pr;
  else if(url.includes('/pulls/1/comments')) data=[finding(11,'Fixed already'),finding(12,'Still open'),finding(13,'Not a thread yet'),finding(14,'Code changed since')];
  else if(url.includes('/check-runs')) data={check_runs:[]};
  else if(url.includes('/status?')) data={statuses:[]};
  return {ok:true,json:async()=>data};
 };
 const {item}=await createGitHub({token:'test-token',fetchImpl}).pullDetails('a/b',pr);
 assert.deepEqual(item.progress.findings.items.map(f=>[f.title,f.resolved,f.outdated]),[['Fixed already',true,true],['Still open',false,false],['Not a thread yet',null,null],['Code changed since',false,true]]);
});


test('merged PR keeps historical head CI separate from post-merge main CI',async()=>{
  const head='a'.repeat(40),merged='b'.repeat(40);
  const pr={number:14,title:'Reviewed PR',state:'closed',merged_at:'2026-11-01T01:00:00Z',merge_commit_sha:merged,head:{sha:head},base:{ref:'main'}};
  const paths=[];
  const fetchImpl=async url=>{
    paths.push(url);
    let data=[];
    if(url.includes('/pulls/14/reviews')||url.includes('/pulls/14/commits')) data=[];
    else if(url.endsWith(`/commits/${head}/check-runs?per_page=100`)) data={check_runs:[{name:'PR contracts',status:'completed',conclusion:'success'}],total_count:1};
    else if(url.endsWith(`/commits/${head}/status?per_page=100`)) data={statuses:[]};
    else if(url.endsWith(`/commits/${merged}/check-runs?per_page=100`)) data={check_runs:[{name:'Main contracts',status:'completed',conclusion:'failure'}],total_count:1};
    else if(url.endsWith(`/commits/${merged}/status?per_page=100`)) data={statuses:[]};
    else if(url.includes('/reactions')) data=[];
    return {ok:true,json:async()=>data};
  };
  const {item}=await createGitHub({fetchImpl}).pullDetails('a/b',pr);
  assert.equal(item.ci,'success','PR head passed before merge');
  assert.deepEqual(item.postMergeCi,{state:'failure',sha:merged,complete:true,available:true});
  assert.equal(item.readiness.state,'merged','main CI cannot change historical merge status');
  assert.ok(paths.some(p=>p.includes(`/commits/${head}/check-runs`)));
  assert.ok(paths.some(p=>p.includes(`/commits/${merged}/check-runs`)));
});

test('post-merge checks are fail closed when absent, incomplete, or unavailable',async()=>{
  const head='c'.repeat(40),merged='d'.repeat(40);
  const pr={number:15,title:'Merged PR',state:'closed',merged_at:'2026-11-01T01:00:00Z',merge_commit_sha:merged,head:{sha:head}};
  for(const mode of ['missing','truncated','denied']) {
    const fetchImpl=async url=>{
      if(mode==='denied'&&url.includes(`/commits/${merged}/check-runs`)) return {ok:false,status:403};
      let data=[];
      if(url.includes('/check-runs')) data={check_runs:mode==='truncated'&&url.includes(merged)?Array.from({length:100},()=>({status:'completed',conclusion:'success'})):[],total_count:mode==='truncated'&&url.includes(merged)?101:0};
      else if(url.includes('/status?')) data={statuses:[]};
      return {ok:true,json:async()=>data};
    };
    const {item}=await createGitHub({fetchImpl}).pullDetails('a/b',pr);
    assert.notEqual(item.postMergeCi.state,'success',`${mode} must never be treated as verified green`);
    if(mode==='truncated') assert.equal(item.postMergeCi.complete,false);
    if(mode==='denied') assert.equal(item.postMergeCi.available,false);
    if(mode==='missing') assert.equal(item.postMergeCi.state,'unknown');
  }
});

test('open PR has no post-merge CI even if head checks succeed',async()=>{
  const head='e'.repeat(40);
  const pr={number:16,title:'Still open',state:'open',head:{sha:head},mergeable:true};
  const fetchImpl=async url=>{
    let data=[];
    if(url.includes('/check-runs')) data={check_runs:[{status:'completed',conclusion:'success'}],total_count:1};
    else if(url.includes('/status?')) data={statuses:[]};
    else if(url.endsWith('/pulls/16')) data=pr;
    return {ok:true,json:async()=>data};
  };
  const {item}=await createGitHub({fetchImpl}).pullDetails('a/b',pr);
  assert.equal(item.ci,'success');
  assert.deepEqual(item.postMergeCi,{state:'unknown',sha:null,complete:false,available:false});
});

test('Codex prefix resolution requires one exact head in a complete PR commit list',()=>{
 const head='abcdef0'+'a'.repeat(33),other='abcdef0'+'b'.repeat(33),unrelated='c'.repeat(40);
 const codex={state:'clear',commit:'abcdef0'};
 assert.deepEqual(resolveCodexPrefix(head,codex,[{sha:head},{sha:unrelated}]),{scope:'pr-commits',prefix:'abcdef0',sha:head});
 for(const commits of [[],[{sha:other}],[{sha:head},{sha:other}],[{sha:head},{sha:head}],[{sha:head},{sha:'bad'}],Array.from({length:100},(_,i)=>({sha:i===0?head:i.toString(16).padStart(40,'0')}))])assert.equal(resolveCodexPrefix(head,codex,commits),null);
 assert.equal(resolveCodexPrefix(head,{...codex,state:'running'},[{sha:head}]),null);
});
test('authenticated PR details preserve source prefix and attach scoped resolution, invalidated on head change',async()=>{
 const head='abcdef0'+'a'.repeat(33),pr={number:1,state:'open',head:{sha:head},mergeable:true};
 for(const changed of [false,true]){
  const fetchImpl=async url=>{
   let data=[];
   if(url.includes('/issues/1/comments'))data=[{user:{login:'chatgpt-codex-connector[bot]'},created_at:'2026-10-10T12:00:00Z',body:"Codex Review: Didn't find any major issues.\n**Reviewed commit:** `abcdef0`"}];
   else if(url.includes('/pulls/1/commits'))data=[{sha:head,commit:{committer:{date:'2026-10-10T11:00:00Z'}}}];
   else if(url.includes('/check-runs'))data={check_runs:[]};
   else if(url.includes('/status?'))data={statuses:[]};
   else if(url.endsWith('/pulls/1'))data=changed?{...pr,head:{sha:'b'.repeat(40)}}:pr;
   return {ok:true,json:async()=>data};
  };
  const {item}=await createGitHub({token:'test-token',fetchImpl}).pullDetails('a/b',pr);
  if(changed)assert.equal(item.codex.prefixResolution,undefined);
  else {assert.equal(item.codex.commit,'abcdef0');assert.equal(item.codex.prefixResolution.sha,head);}
 }
});

test('Debatt-AI separates exact-merge push CI, Vercel deployment and latest scheduled runtime evidence',async()=>{
  const repo='cryptomanxxx/debatt-ai',sha='b'.repeat(40),head='a'.repeat(40);
  const pr={number:1606,state:'closed',merged_at:'2026-12-19T15:55:21Z',merge_commit_sha:sha,head:{sha:head},base:{ref:'main'}};
  const run=(path,event,conclusion,id,extra={})=>({path:'.github/workflows/'+path,event,conclusion,status:'completed',id,run_number:id,head_sha:sha,head_branch:'main',repository:{full_name:repo},...extra});
  const runs=[run('tests.yml','push','success',10),run('next-build.yml','push','success',11),
    run('invariant-check.yml','schedule','success',12),run('invariant-check.yml','schedule','failure',13),
    run('tests.yml','schedule','failure',14),run('next-build.yml','push','failure',15,{head_sha:head}),
    run('qa-observer.yml','workflow_dispatch','failure',16),run('other.yml','push','failure',17),
    run('tests.yml','push','failure',18,{repository:{full_name:'a/b'}})];
  for(const mode of ['normal','deployment-failed','actions-denied','deployment-denied','truncated','missing','runtime-recovers','code-failed']){
    const observed=mode==='missing'?[]:mode==='truncated'?runs.filter(r=>r.path.includes('tests.yml')):mode==='runtime-recovers'?[...runs,run('invariant-check.yml','schedule','success',19)]:mode==='code-failed'?[...runs,run('tests.yml','push','failure',20)]:runs;
    let calls=0;
    const fetchImpl=async url=>{
      let data=[];
      if(url.includes('/actions/runs?')) {
        calls++;
        assert.ok(url.includes('head_sha='+sha+'&branch=main'));
        if(mode==='actions-denied') return {ok:false,status:403};
        data={workflow_runs:observed,total_count:mode==='truncated'?1000:observed.length};
      } else if(url.includes('/commits/'+sha+'/status?')){
        calls++;
        if(mode==='deployment-denied') return {ok:false,status:403};
        const statuses=mode==='missing'?[]:[{context:'Vercel',state:mode==='deployment-failed'?'failure':'success'},{context:'unrelated',state:'failure'}];
        data={sha,total_count:statuses.length,statuses};
      } else if(url.includes('/check-runs')) data={check_runs:[{status:'completed',conclusion:'success'}]};
      else if(url.includes('/status?')) data={statuses:[]};
      return {ok:true,json:async()=>data};
    };
    const {item}=await createGitHub({fetchImpl}).pullDetails(repo,pr);
    assert.equal(calls,2,'bounded independent post-merge reads');
    assert.equal(item.ci,'success');assert.equal(item.readiness.state,'merged');
    assert.equal(item.postMergeCi.scope,'debatt-ai-workflows-v1');
    assert.equal(item.postMergeCi.state,['actions-denied','missing','truncated'].includes(mode)?'unknown':mode==='code-failed'?'failure':'success',mode);
    assert.equal(item.postMergeDeployment.state,['deployment-denied','missing'].includes(mode)?'unknown':mode==='deployment-failed'?'failure':'success',mode);
    assert.equal(item.postMergeRuntime.state,['actions-denied','missing','truncated'].includes(mode)?'unknown':mode==='runtime-recovers'?'success':'failure',mode);
    if(mode==='normal') assert.deepEqual(item.postMergeRuntime.runs.map(r=>r.url),['https://github.com/'+repo+'/actions/runs/13']);
  }
});
