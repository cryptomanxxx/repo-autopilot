import {repositoryName} from '../../src/github.js';
import {MERGE_EVIDENCE_MAX_AGE_MS} from './agent-merge-policy.js';
// Read-only reference. A trusted controller must authenticate the assignment,
// token and clock independently. GitHub actor identity is not agent identity.
const query=`query($owner:String!,$name:String!,$number:Int!){
 repository(owner:$owner,name:$name){
 nameWithOwner defaultBranchRef{name}
 pullRequest(number:$number){number state isDraft headRefOid baseRefName headRepository{nameWithOwner} updatedAt
 reviewThreads(first:100){pageInfo{hasNextPage} nodes{id isResolved
 comments(first:100){pageInfo{hasNextPage} nodes{fullDatabaseId createdAt updatedAt author{login ... on User{databaseId} ... on Bot{databaseId}} originalCommit{oid} replyTo{fullDatabaseId}}}}}
 }}}
`;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const id=v=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v);
const sameRepo=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const complete=c=>c?.pageInfo?.hasNextPage===false&&Array.isArray(c.nodes)&&c.nodes.length<=100;
const unavailable=reason=>({state:'unavailable',reason,observation:null,resolveAuthorized:false,mergeAuthorized:false,liveVerified:false});
const keys=['repository','pr','headSha','sessionId','sessionRevision','agentId','agentRevision','taskId','milestoneId','policySha','planSha'];
export async function readAgentReviewThreads({assignment:a,token,fetchImpl=fetch,clock=Date.now}={}){
 try{
  if(!a||repositoryName(a.repository)!==a.repository||!Number.isSafeInteger(a.pr)||a.pr<1||!sha(a.headSha)||!sha(a.policySha)||!sha(a.planSha)||typeof a.base!=='string'||!a.base||a.base.length>255||typeof token!=='string'||!token.trim()||!['sessionId','agentId','taskId','milestoneId'].every(k=>typeof a[k]==='string'&&a[k].length>0&&a[k].length<=100)||!time(a.sessionRevision)||!Number.isSafeInteger(a.agentRevision)||a.agentRevision<1)return unavailable('invalid-scope');
  const scope=Object.fromEntries(keys.map(k=>[k,a[k]])),base=a.base;
  const start=clock();if(!time(start))return unavailable('invalid-clock');
  const [owner,name]=scope.repository.split('/');
  const read=async()=>{
   const response=await fetchImpl('https://api.github.com/graphql',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','User-Agent':'repo-autopilot-review-evidence'},body:JSON.stringify({query,variables:{owner,name,number:scope.pr}}),signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error('read-failed');
   const data=await response.json(),r=data.data?.repository,p=r?.pullRequest;
   if(data.errors?.length||!sameRepo(r?.nameWithOwner,scope.repository)||r.defaultBranchRef?.name!==base||p?.number!==scope.pr||p.state!=='OPEN'||p.isDraft!==false||p.headRefOid!==scope.headSha||p.baseRefName!==base||!sameRepo(p.headRepository?.nameWithOwner,scope.repository)||!time(Date.parse(p.updatedAt))||!complete(p.reviewThreads))throw Error('scope-or-history');
   const ids=new Set(),threads=[],findings=[];let count=0;
   for(const t of p.reviewThreads.nodes){
    if(typeof t?.id!=='string'||!t.id||typeof t.isResolved!=='boolean'||!complete(t.comments)||!t.comments.nodes.length)throw Error('thread-incomplete');
    const [root,...replies]=t.comments.nodes;
    for(const c of t.comments.nodes){
     if(!id(c?.fullDatabaseId)||ids.has(c.fullDatabaseId)||!time(Date.parse(c.createdAt))||!time(Date.parse(c.updatedAt))||Date.parse(c.updatedAt)<Date.parse(c.createdAt)||typeof c.author?.login!=='string'||!c.author.login)throw Error('comment-identity');
     ids.add(c.fullDatabaseId);if(++count>500)throw Error('comment-limit');
    }
    if(root.replyTo!==null||replies.some(c=>c.replyTo?.fullDatabaseId!==root.fullDatabaseId))throw Error('reply-parent');
    // GraphQL Bot.login omits the REST [bot] suffix; retain both exact spellings.
    if(['chatgpt-codex-connector','chatgpt-codex-connector[bot]'].includes(root.author.login)){
     if(!sha(root.originalCommit?.oid))throw Error('finding-commit');
     findings.push({findingId:root.fullDatabaseId,commit:root.originalCommit.oid,createdAt:Date.parse(root.createdAt),updatedAt:Date.parse(root.updatedAt)});
    }
    threads.push({findingId:root.fullDatabaseId,threadId:t.id,resolved:t.isResolved,rootCreatedAt:Date.parse(root.createdAt),rootUpdatedAt:Date.parse(root.updatedAt),replies:replies.map(c=>{
     const n=c.author.databaseId;
     if(!Number.isSafeInteger(n)||n<1)throw Error('actor-id');
     return {replyId:c.fullDatabaseId,actorId:String(n),createdAt:Date.parse(c.createdAt),updatedAt:Date.parse(c.updatedAt)};
    })});
   }
   if(new Set(threads.map(t=>t.threadId)).size!==threads.length)throw Error('duplicate-thread');
   threads.sort((a,b)=>a.findingId.localeCompare(b.findingId));findings.sort((a,b)=>a.findingId.localeCompare(b.findingId));
   return {updatedAt:p.updatedAt,threads,findings};
  };
  const first=await read(),last=await read(),end=clock();
  if(!time(end)||end<start||end-start>MERGE_EVIDENCE_MAX_AGE_MS)return unavailable('observation-window-expired');
  if(JSON.stringify(first)!==JSON.stringify(last))return unavailable('review-changed-during-read');
  if(Date.parse(last.updatedAt)>end||last.findings.some(f=>f.createdAt>start)||last.threads.some(t=>t.rootCreatedAt>start||t.rootUpdatedAt>start||t.replies.some(r=>r.createdAt>start||r.updatedAt>start)))return unavailable('future-or-changing-comment');
  // Inline threads only. Top-level review/issue findings and current-head
  // positive Codex clearance are not covered, so never claim complete lifecycle evidence.
  return {state:'observed-inline',reason:null,observation:{...scope,observedAt:start,complete:false,inlineComplete:true,findings:last.findings,threads:last.threads,positiveReview:null,reviewHeadSha:null,clearedAt:null},resolveAuthorized:false,mergeAuthorized:false,liveVerified:false};
 }catch{return unavailable('review-evidence-unavailable');}
}
