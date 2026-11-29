import test from 'node:test';
import assert from 'node:assert/strict';
import {readAgentReviewThreads} from '../worker/src/agent-review-thread-evidence.js';
const head='a'.repeat(40),old='b'.repeat(40),now=Date.parse('2026-11-29T04:00:00Z');
const assignment={repository:'owner/repo',pr:165,headSha:head,base:'main',sessionId:'session',sessionRevision:2,agentId:'agent',agentRevision:3,taskId:'task',milestoneId:'RA-SYMPHONY-12',policySha:'c'.repeat(40),planSha:'d'.repeat(40)};
function fixture(){
 const at='2026-11-29T03:59:00Z',root={fullDatabaseId:'9007199254740993',createdAt:at,updatedAt:at,author:{login:'chatgpt-codex-connector',databaseId:12},originalCommit:{oid:old},replyTo:null};
 const reply={fullDatabaseId:'9007199254740994',createdAt:at,updatedAt:at,author:{login:'owner',databaseId:34},originalCommit:{oid:old},replyTo:{fullDatabaseId:root.fullDatabaseId}};
 return {data:{repository:{nameWithOwner:assignment.repository,defaultBranchRef:{name:'main'},pullRequest:{number:165,state:'OPEN',isDraft:false,headRefOid:head,baseRefName:'main',headRepository:{nameWithOwner:assignment.repository},updatedAt:at,reviewThreads:{pageInfo:{hasNextPage:false},nodes:[{id:'thread',isResolved:true,comments:{pageInfo:{hasNextPage:false},nodes:[root,reply]}}]}}}}};
}
async function run(mutate=()=>{},extra={}){
 let calls=0;
 const result=await readAgentReviewThreads({assignment,token:'synthetic-token',clock:()=>now,fetchImpl:async(url,options)=>{
  assert.equal(url,'https://api.github.com/graphql');assert.equal(options.method,'POST');assert.equal(options.headers.Authorization,'Bearer synthetic-token');
  const body=JSON.parse(options.body);assert.deepEqual(body.variables,{owner:'owner',name:'repo',number:165});assert.match(body.query,/^query/);assert.doesNotMatch(body.query,/mutation/);
  const value=fixture();mutate(value.data.repository.pullRequest,++calls,value);
  return new Response(JSON.stringify(value),{status:200});
 },...extra});
 return {result,calls};
}
test('reads exact full comment IDs and actor IDs without claiming full lifecycle evidence',async()=>{
 const {result:r,calls}=await run();assert.equal(calls,2);assert.equal(r.state,'observed-inline');assert.equal(r.observation.findings[0].findingId,'9007199254740993');assert.equal(r.observation.threads[0].replies[0].actorId,'34');assert.equal(r.observation.inlineComplete,true);assert.equal(r.observation.complete,false);assert.equal(r.observation.positiveReview,null);assert.equal(r.mergeAuthorized,false);
});
test('rejects truncated threads or replies',async()=>{
 for(const patch of [p=>p.reviewThreads.pageInfo.hasNextPage=true,p=>p.reviewThreads.nodes[0].comments.pageInfo.hasNextPage=true])assert.equal((await run(patch)).result.state,'unavailable');
});
test('rejects head, repository and resolution changes during reads',async()=>{
 for(const patch of [p=>p.headRefOid=old,p=>p.headRepository.nameWithOwner='fork/repo',p=>p.reviewThreads.nodes[0].isResolved=false])assert.equal((await run((p,n)=>{if(n===2)patch(p);})).result.state,'unavailable');
});
test('rejects ambiguous comment IDs, unknown authors and wrong reply parent',async()=>{
 for(const patch of [c=>c[1].fullDatabaseId=c[0].fullDatabaseId,c=>c[1].author=null,c=>c[1].replyTo.fullDatabaseId='999',c=>c[1].author.databaseId=0])assert.equal((await run(p=>patch(p.reviewThreads.nodes[0].comments.nodes))).result.state,'unavailable');
});
test('rejects future timestamps, incomplete GraphQL and clock rollback',async()=>{
 assert.equal((await run(p=>p.reviewThreads.nodes[0].comments.nodes[1].updatedAt='2026-11-29T05:00:00Z')).result.state,'unavailable');
 assert.equal((await run((p,n,v)=>v.errors=[{message:'partial'}])).result.state,'unavailable');
 let n=0;assert.equal((await run(()=>{},{clock:()=>n++?now-1:now})).result.state,'unavailable');
});
test('missing token makes no request and human threads remain visible',async()=>{
 assert.equal((await run(()=>{},{token:''})).calls,0);
 const {result:r}=await run(p=>p.reviewThreads.nodes[0].comments.nodes[0].author.login='human');assert.equal(r.state,'observed-inline');assert.equal(r.observation.findings.length,0);assert.equal(r.observation.threads.length,1);
});

test('both exact Codex login spellings preserve unresolved findings',async()=>{
 for(const login of ['chatgpt-codex-connector','chatgpt-codex-connector[bot]']){
  const {result:r}=await run(p=>{const t=p.reviewThreads.nodes[0];t.isResolved=false;t.comments.nodes[0].author.login=login;});
  assert.equal(r.state,'observed-inline');assert.equal(r.observation.findings.length,1);assert.equal(r.observation.findings[0].findingId,'9007199254740993');assert.equal(r.observation.threads[0].resolved,false);
 }
 const {result:r}=await run(p=>p.reviewThreads.nodes[0].comments.nodes[0].author.login='chatgpt-codex-connector-other');assert.equal(r.observation.findings.length,0);
});

test('root edits between reads invalidate the projection even without PR timestamp change',async()=>{
 for(const login of ['chatgpt-codex-connector','human']){
  const {result:r}=await run((p,n)=>{const root=p.reviewThreads.nodes[0].comments.nodes[0];root.author.login=login;if(n===2)root.updatedAt='2026-11-29T03:59:30Z';});
  assert.equal(r.state,'unavailable');assert.equal(r.reason,'review-changed-during-read');
 }
});
test('future root timestamps are rejected for Codex and human threads',async()=>{
 for(const login of ['chatgpt-codex-connector','human']){
  const {result:r}=await run(p=>{const root=p.reviewThreads.nodes[0].comments.nodes[0];root.author.login=login;root.updatedAt='2026-11-29T04:00:01Z';});
  assert.equal(r.state,'unavailable');assert.equal(r.reason,'future-or-changing-comment');
 }
});
