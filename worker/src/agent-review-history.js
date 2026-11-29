// Read-only reference: reconcile inline threads with independently read REST
// reviews, issue comments, inline comments and reactions. No agent authority.
import {repositoryName} from '../../src/github.js';
import {codexStatus} from '../../src/codex.js';
import {githubClient} from './github.js';
import {readAgentReviewThreads} from './agent-review-thread-evidence.js';
import {MERGE_EVIDENCE_MAX_AGE_MS} from './agent-merge-policy.js';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const bot=c=>c.user?.login==='chatgpt-codex-connector[bot]';
const sameRepo=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const bad=reason=>({state:'unavailable',reason,observation:null,mergeAuthorized:false,resolveAuthorized:false,liveVerified:false});
const safeId=v=>Number.isSafeInteger(v)&&v>0;
const date=v=>typeof v==='string'?Date.parse(v):NaN;
const validDate=(v,start)=>time(date(v))&&date(v)<=start;
const marker=/codex-code-review-finding|(?:badge\/|\[)P[0-3](?:-|\])/i;
// Only a narrowly recognized machine-only summary is exempt. Unknown layouts
// or extra prose (including within a row) remain potential findings.
function validatedSummary(body,start){
 const lines=body.trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(lines.shift()!=='<!-- codex-pull-request-review-summary -->'||!lines.length)return false;
 return lines.every(line=>{
  const m=/^\| Code Review \| `[a-f0-9]{7,40}` \| (?:Completed|Running|Queued|In progress) \| <time datetime="([^"]+)">time<\/time> \|$/.exec(line);
  // Established connector layout, as recorded in test/codex.test.js.
  // Validate every field, including the request column; no arbitrary prose.
  const connector=/^\| 📝 \*\*Code Review\*\* \| ✅ \*\*Completed\*\* <relative-time datetime="([^"]+)">time<\/relative-time> \| `[a-f0-9]{7,40}` \| Manual request \|$/.exec(line);
  const match=m||connector;
  return !!match&&validDate(match[1],start);
 });
}
export async function readAgentReviewHistory({assignment,token,fetchImpl=fetch,clock=Date.now}={}){
 try{
  if(!assignment||repositoryName(assignment.repository)!==assignment.repository||!Number.isSafeInteger(assignment.pr)||assignment.pr<1||!sha(assignment.headSha)||typeof assignment.base!=='string'||!assignment.base||typeof token!=='string'||!token.trim())return bad('invalid-scope');
  const a={...assignment},start=clock();
  if(!time(start))return bad('invalid-clock');
  const client=githubClient({repository:a.repository,token,fetchImpl});
  const read=async()=>{
   const [meta,p,reviews,comments,inline,reactions,commits]=await Promise.all([
    client.api(''),client.api('pulls/'+a.pr),
    client.api('pulls/'+a.pr+'/reviews?per_page=100'),
    client.api('issues/'+a.pr+'/comments?per_page=100'),
    client.api('pulls/'+a.pr+'/comments?per_page=100'),
    client.api('issues/'+a.pr+'/reactions?per_page=100'),
    client.api('pulls/'+a.pr+'/commits?per_page=100')
   ]);
   if(!sameRepo(meta?.full_name,a.repository)||meta.default_branch!==a.base||p?.number!==a.pr||p.state!=='open'||p.draft!==false||p.head?.sha!==a.headSha||p.base?.ref!==a.base||!sameRepo(p.base?.repo?.full_name,a.repository)||!sameRepo(p.head?.repo?.full_name,a.repository)||!validDate(p.updated_at,start))throw Error('scope');
   for(const list of [reviews,comments,inline,reactions]){
    if(!Array.isArray(list)||list.length>=100||list.some(c=>!safeId(c?.id)||typeof c.user?.login!=='string'||!c.user.login)||new Set(list.map(c=>c.id)).size!==list.length)throw Error('history');
   }
   if(!Array.isArray(commits)||commits.length>=100||commits.some(c=>!sha(c?.sha)||!validDate(c.commit?.committer?.date,start))||new Set(commits.map(c=>c.sha)).size!==commits.length||!commits.some(c=>c.sha===a.headSha))throw Error('commits');
   for(const c of reviews)if(typeof c.body!=='string'&&c.body!==null||!validDate(c.submitted_at,start)||!sha(c.commit_id)||typeof c.state!=='string')throw Error('review');
   for(const c of [...comments,...inline])if(typeof c.body!=='string'||!validDate(c.created_at,start)||!validDate(c.updated_at,start)||date(c.updated_at)<date(c.created_at))throw Error('comment');
   for(const c of reactions)if(!validDate(c.created_at,start)||typeof c.content!=='string')throw Error('reaction');
   // Compare entire relevant REST payloads, including edited review bodies, not
   // just counts. Never return raw comment bodies or token to the caller.
   return {updatedAt:p.updated_at,reviews,comments,inline,reactions,commits};
  };
  const first=await read();
  const threads=await readAgentReviewThreads({assignment:a,token,fetchImpl,clock});
  if(threads.state!=='observed-inline'||threads.observation?.inlineComplete!==true)return bad('inline-unavailable');
  const last=await read(),end=clock();
  if(!time(end)||end<start||end-start>MERGE_EVIDENCE_MAX_AGE_MS||threads.observation.observedAt<start||threads.observation.observedAt>end)return bad('observation-window-expired');
  if(JSON.stringify(first)!==JSON.stringify(last))return bad('history-changed-during-read');
  const o=threads.observation;
  // Match every REST inline comment to GraphQL, not merely findings with a P badge.
  // Precision-unsafe REST IDs are rejected above rather than rounded.
  const graphIds=new Set(o.threads.flatMap(t=>[t.findingId,...t.replies.map(r=>r.replyId)]));
  if(graphIds.size!==last.inline.length||last.inline.some(c=>!graphIds.has(String(c.id))))return bad('inline-history-mismatch');
  for(const t of o.threads){
   const root=last.inline.find(c=>String(c.id)===t.findingId);
   if(!root||root.in_reply_to_id!=null||date(root.created_at)!==t.rootCreatedAt||date(root.updated_at)!==t.rootUpdatedAt||t.rootUpdatedAt>start||bot(root)!==o.findings.some(f=>f.findingId===t.findingId))return bad('inline-root-mismatch');
   for(const r of t.replies){
    const c=last.inline.find(c=>String(c.id)===r.replyId);
    if(!c||!safeId(c.in_reply_to_id)||String(c.in_reply_to_id)!==t.findingId||!safeId(c.user.id)||String(c.user.id)!==r.actorId||date(c.created_at)!==r.createdAt||date(c.updated_at)!==r.updatedAt||r.updatedAt>start)return bad('inline-reply-mismatch');
   }
  }
  for(const f of o.findings){
   const c=last.inline.find(c=>String(c.id)===f.findingId);
   if(c?.original_commit_id!==f.commit||f.updatedAt>start)return bad('inline-finding-mismatch');
  }
  const nonInline=[];
  // Top-level findings are intentionally blocking: no inline thread can prove
  // their remediation. Unrecognized substantive bot text is also blocking.
  for(const r of last.reviews.filter(bot)){
   const body=r.body||'';
   if(r.state==='CHANGES_REQUESTED'||r.state==='DISMISSED'||marker.test(body)||body.trim()&&!/^Automated review suggestions\.?$/i.test(body.trim()))nonInline.push({kind:'review',id:String(r.id),commit:r.commit_id});
  }
  for(const c of last.comments.filter(bot)){
   const body=c.body;
   if(marker.test(body)||!validatedSummary(body,start))nonInline.push({kind:'issue-comment',id:String(c.id),commit:null});
  }
  const codex=codexStatus(a.headSha,{...last,headAt:last.commits.find(c=>c.sha===a.headSha).commit.committer.date});
  const clearedAt=date(codex.clearedAt);
  const positive=nonInline.length===0&&codex.state==='clear'&&codex.commit===a.headSha&&codex.label==='Codex: 👍 no findings reported'&&time(clearedAt)&&clearedAt<=start;
  // No claim of historical completeness: deleted/edited-away history and
  // controller-issued remediation receipts are not established by this read.
  return {state:'observed-history',reason:null,observation:{...o,observedAt:start,complete:false,visibleHistoryComplete:true,nonInlineFindings:nonInline,positiveReview:positive?'thumbs-up':null,reviewHeadSha:positive?a.headSha:null,clearedAt:positive?clearedAt:null},mergeAuthorized:false,resolveAuthorized:false,liveVerified:false};
 }catch{return bad('review-history-unavailable');}
}
