import test from 'node:test';
import assert from 'node:assert/strict';
import {readAgentReviewHistory} from '../worker/src/agent-review-history.js';
const head='a'.repeat(40),old='b'.repeat(40),at='2026-11-29T03:59:00Z',now=Date.parse('2026-11-29T04:00:00Z');
const assignment={repository:'owner/repo',pr:167,base:'main',headSha:head,sessionId:'session',sessionRevision:2,agentId:'agent',agentRevision:3,taskId:'task',milestoneId:'RA-SYMPHONY-12',policySha:'c'.repeat(40),planSha:'d'.repeat(40)};
function fixture(){
 const root={id:123,user:{login:'chatgpt-codex-connector[bot]',id:12},body:'[P2] Fix',created_at:at,updated_at:at,original_commit_id:old};
 const reply={id:456,user:{login:'owner',id:34},body:'Fixed',created_at:at,updated_at:at,in_reply_to_id:123,original_commit_id:old};
 const summary={id:789,user:root.user,body:'<!-- codex-pull-request-review-summary -->\n| Code Review | `'+head+'` | Completed | <time datetime="2026-11-29T03:59:30Z">time</time> |',created_at:at,updated_at:'2026-11-29T03:59:30Z'};
 const graph={data:{repository:{nameWithOwner:assignment.repository,defaultBranchRef:{name:'main'},pullRequest:{number:167,state:'OPEN',isDraft:false,headRefOid:head,baseRefName:'main',headRepository:{nameWithOwner:assignment.repository},updatedAt:at,reviewThreads:{pageInfo:{hasNextPage:false},nodes:[{id:'thread',isResolved:true,comments:{pageInfo:{hasNextPage:false},nodes:[{fullDatabaseId:'123',createdAt:at,updatedAt:at,author:{login:'chatgpt-codex-connector',databaseId:12},originalCommit:{oid:old},replyTo:null},{fullDatabaseId:'456',createdAt:at,updatedAt:at,author:{login:'owner',databaseId:34},originalCommit:{oid:old},replyTo:{fullDatabaseId:'123'}}]}}]}}}}};
 return {'/graphql':graph,'/repos/owner/repo':{full_name:assignment.repository,default_branch:'main'},'/repos/owner/repo/pulls/167':{number:167,state:'open',draft:false,head:{sha:head,repo:{full_name:assignment.repository}},base:{ref:'main',repo:{full_name:assignment.repository}},updated_at:at},'/repos/owner/repo/pulls/167/reviews':[],'/repos/owner/repo/issues/167/comments':[summary],'/repos/owner/repo/pulls/167/comments':[root,reply],'/repos/owner/repo/issues/167/reactions':[{id:111,user:root.user,content:'+1',created_at:'2026-11-29T03:59:31Z'}],'/repos/owner/repo/pulls/167/commits':[{sha:head,commit:{committer:{date:at}}}]};
}
async function run(mutate=()=>{},extra={}){
 const calls=new Map();
 const result=await readAgentReviewHistory({assignment,token:'synthetic-token',clock:()=>now,fetchImpl:async(url,options)=>{
  const path=new URL(url).pathname,n=(calls.get(path)||0)+1;calls.set(path,n);
  assert.equal(new Headers(options.headers).get('authorization'),'Bearer synthetic-token');
  assert.equal(options.method,path==='/graphql'?'POST':'GET');
  const data=fixture();mutate(data,path,n);
  return new Response(JSON.stringify(data[path]),{status:200});
 },...extra});
 return {result,calls:[...calls.values()].reduce((a,b)=>a+b,0)};
}
test('reconciles visible REST and GraphQL history without authorizing merge',async()=>{
 const {result:r,calls}=await run();assert.equal(calls,16);assert.equal(r.state,'observed-history');assert.equal(r.observation.visibleHistoryComplete,true);assert.equal(r.observation.complete,false);assert.equal(r.observation.positiveReview,'thumbs-up');assert.equal(r.observation.findings.length,1);assert.deepEqual(r.observation.nonInlineFindings,[]);assert.equal(r.mergeAuthorized,false);
});
test('non-inline findings remain explicitly visible and block complete lifecycle evidence',async()=>{
 const {result:r}=await run(d=>{d['/repos/owner/repo/pulls/167/reviews'].push({id:222,user:{login:'chatgpt-codex-connector[bot]'},body:'[P3] Fix',submitted_at:at,commit_id:old,state:'COMMENTED'});d['/repos/owner/repo/issues/167/comments'].push({id:333,user:{login:'chatgpt-codex-connector[bot]'},body:'[P1] Fix',created_at:at,updated_at:at});});
 assert.equal(r.state,'observed-history');assert.deepEqual(r.observation.nonInlineFindings.map(x=>x.kind),['review','issue-comment']);assert.equal(r.observation.complete,false);
});
test('abbreviated approval and missing reaction cannot establish exact positive review',async()=>{
 for(const patch of [d=>{d['/repos/owner/repo/issues/167/comments'][0].body=d['/repos/owner/repo/issues/167/comments'][0].body.replace(head,head.slice(0,7));},d=>{d['/repos/owner/repo/issues/167/reactions']=[];}])assert.equal((await run(patch)).result.observation.positiveReview,null);
});
test('REST changes, incomplete pages and future timestamps fail closed',async()=>{
 assert.equal((await run((d,p,n)=>{if(n===2)d['/repos/owner/repo/issues/167/comments'][0].body+=' edited';})).result.state,'unavailable');
 assert.equal((await run(d=>{d['/repos/owner/repo/issues/167/reactions']=Array.from({length:100},(_,i)=>({id:i+1,user:{login:'human'},content:'+1',created_at:at}));})).result.state,'unavailable');
 assert.equal((await run(d=>{d['/repos/owner/repo/issues/167/comments'][0].updated_at='2026-11-29T05:00:00Z';})).result.state,'unavailable');
});
test('missing inline IDs, different authors or original commits cannot reconcile',async()=>{
 for(const patch of [d=>d['/repos/owner/repo/pulls/167/comments'].pop(),d=>d['/repos/owner/repo/pulls/167/comments'][1].user.id=99,d=>d['/repos/owner/repo/pulls/167/comments'][0].original_commit_id=head])assert.equal((await run(patch)).result.state,'unavailable');
});
test('scope mismatch and time budget block evidence',async()=>{
 assert.equal((await run(d=>d['/repos/owner/repo/pulls/167'].head.sha=old)).result.state,'unavailable');
 let i=0;assert.equal((await run(()=>{},{clock:()=>++i===4?now+30001:now})).result.state,'unavailable');
 assert.equal((await run(()=>{},{token:''})).calls,0);
});

test('summary marker does not exempt unrecognized substantive content',async()=>{
 for(const patch of [
  b=>b+'\nThe implementation silently drops records.',
  b=>b.replace('Completed','Completed but drops records'),
  b=>b.replace('>time</time>','>Potential defect</time>'),
  b=>b+'\n<!-- extra finding -->',
  b=>b.replace('2026-11-29T03:59:30Z','2026-11-29T05:00:00Z')
 ]){
  const {result:r}=await run(d=>{const c=d['/repos/owner/repo/issues/167/comments'][0];c.body=patch(c.body);});
  assert.equal(r.state,'observed-history');assert.deepEqual(r.observation.nonInlineFindings,[{kind:'issue-comment',id:'789',commit:null}]);assert.equal(r.observation.positiveReview,null);assert.equal(r.observation.complete,false);
 }
});

function connectorSummary(commit=head){
 return '<!-- codex-pull-request-review-summary -->\n| 📝 **Code Review** | ✅ **Completed** <relative-time datetime="2026-11-29T03:59:30Z">time</relative-time> | `'+commit+'` | Manual request |';
}
test('established connector summary supports full-head clearance but not abbreviated SHA',async()=>{
 for(const commit of [head,head.slice(0,7)]){
  const {result:r}=await run(d=>{d['/repos/owner/repo/issues/167/comments'][0].body=connectorSummary(commit);});
  assert.equal(r.state,'observed-history');assert.deepEqual(r.observation.nonInlineFindings,[]);
  assert.equal(r.observation.positiveReview,commit===head?'thumbs-up':null);
  assert.equal(r.observation.complete,false);
 }
});
test('established connector layout rejects added prose in every field and outside the row',async()=>{
 for(const patch of [
  b=>b+'\nThe code loses records.',
  b=>b.replace('**Code Review**','**Code Review: defect**'),
  b=>b.replace('**Completed**','**Completed with defect**'),
  b=>b.replace('>time</relative-time>','>Potential defect</relative-time>'),
  b=>b.replace('Manual request','Manual request: fix this defect'),
  b=>b.replace('Manual request |','Manual request | extra finding |'),
  b=>b.replace('2026-11-29T03:59:30Z','2026-11-29T05:00:00Z')
 ]){
  const {result:r}=await run(d=>{d['/repos/owner/repo/issues/167/comments'][0].body=patch(connectorSummary());});
  assert.equal(r.state,'observed-history');assert.deepEqual(r.observation.nonInlineFindings,[{kind:'issue-comment',id:'789',commit:null}]);assert.equal(r.observation.positiveReview,null);
 }
});
