import test from 'node:test';
import assert from 'node:assert/strict';
import {readAgentGitHubEvidence} from '../worker/src/agent-github-evidence.js';
const head='a'.repeat(40),repository='owner/repo',now=Date.parse('2026-11-29T02:00:00Z');
const assignment={repository,pr:162,headSha:head,base:'main'};
function fixture({mutate=()=>{},prefix=false,fail=false}={}){
 const requests=[];let pulls=0;
 const fetchImpl=async(url,options)=>{
  requests.push({url,method:options.method||'GET'});
  assert.equal(new Headers(options.headers).get('authorization'),'Bearer synthetic-token');
  const path=new URL(url).pathname;
  let value;
  const pr={number:162,state:'open',draft:false,head:{sha:head,repo:{full_name:repository}},base:{ref:'main',repo:{full_name:repository}},updated_at:'2026-11-29T01:59:55Z',created_at:'2026-11-29T01:00:00Z',mergeable:true,mergeable_state:'clean'};
  if(path==='/graphql')value={data:{repository:{pullRequest:{headRefOid:head,mergeStateStatus:'CLEAN',reviewDecision:null,reviewThreads:{pageInfo:{hasNextPage:false},nodes:[]}}}}};
  else if(path==='/repos/owner/repo')value={full_name:repository,default_branch:'main'};
  else if(path.endsWith('/pulls/162')){pulls++;value=pr;}
  else if(path.endsWith('/reviews')||path.endsWith('/pulls/162/comments'))value=[];
  else if(path.endsWith('/issues/162/comments'))value=[{user:{login:'chatgpt-codex-connector[bot]'},body:'<!-- codex-pull-request-review-summary -->\n| Code Review | `'+(prefix?head.slice(0,7):head)+'` | Completed | <time datetime="2026-11-29T01:59:50Z">time</time> |',updated_at:'2026-11-29T01:59:50Z'}];
  else if(path.endsWith('/reactions'))value=[{user:{login:'chatgpt-codex-connector[bot]'},content:'+1',created_at:'2026-11-29T01:59:51Z'}];
  else if(path.endsWith('/check-runs'))value={total_count:1,check_runs:[{name:'CI',status:'completed',conclusion:'success'}]};
  else if(path.endsWith('/status'))value={statuses:[]};
  else if(path.endsWith('/commits'))value=[{sha:head,commit:{committer:{date:'2026-11-29T01:59:00Z'}}}];
  else throw Error('Unexpected request '+path);
  if(fail&&path.endsWith('/reviews'))return new Response('{}',{status:403});
  mutate(value,path,pulls);
  return new Response(JSON.stringify(value),{status:200});
 };
 return {requests,fetchImpl};
}
async function run(f,extra={}){return readAgentGitHubEvidence({assignment,token:'synthetic-token',clock:()=>now,fetchImpl:f.fetchImpl,...extra});}
test('reads authenticated exact-head evidence without granting authority or inferring missing gates',async()=>{
 const f=fixture(),r=await run(f);
 assert.equal(r.state,'observed');assert.equal(r.checks.state,'success');assert.equal(r.review.positiveReview,'thumbs-up');assert.equal(r.readiness.state,'ready');
 assert.equal(r.pull.scopeVerified,false);assert.equal(r.checks.requiredChecksPassed,false);assert.equal(r.review.allActionableRepliesVerified,false);assert.equal(r.mergeAuthorized,false);
 assert.equal(f.requests.length,13);
 assert.ok(f.requests.every(x=>x.method==='GET'||x.method==='POST'&&x.url.endsWith('/graphql')));
});
test('abbreviated review SHA is not elevated to exact-head approval',async()=>{
 const r=await run(fixture({prefix:true}));assert.equal(r.state,'observed');assert.equal(r.review.positiveReview,null);
});
test('head change, base change or updated PR during reads discards the observation',async()=>{
 for(const patch of [p=>p.head.sha='b'.repeat(40),p=>p.base.ref='other',p=>p.updated_at='2026-11-29T02:00:00Z']){
  const r=await run(fixture({mutate:(v,path,n)=>{if(path.endsWith('/pulls/162')&&n===3)patch(v);}}));assert.equal(r.state,'unavailable');
 }
});
test('truncated or inaccessible evidence fails closed',async()=>{
 assert.equal((await run(fixture({fail:true}))).state,'unavailable');
 assert.equal((await run(fixture({mutate:(v,path)=>{if(path==='/graphql')v.data.repository.pullRequest.reviewThreads.pageInfo.hasNextPage=true;}}))).state,'unavailable');
});
test('clock rollback and long observation windows are rejected',async()=>{
 for(const end of [now-1,now+30001]){let n=0;assert.equal((await run(fixture(),{clock:()=>n++?end:now})).state,'unavailable');}
});
test('invalid input never requests GitHub',async()=>{
 const f=fixture();assert.equal((await run(f,{token:''})).state,'unavailable');assert.equal(f.requests.length,0);
});
