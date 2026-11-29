import {createGitHub,repositoryName} from '../../src/github.js';
import {githubClient} from './github.js';
import {MERGE_EVIDENCE_MAX_AGE_MS} from './agent-merge-policy.js';
// Server-side reference only. The caller must supply a trusted, authorized token,
// assignment and clock. No endpoint, credentials persistence, or write calls.
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const sameRepo=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const validPull=(p,a)=>p?.number===a.pr&&p.state==='open'&&p.draft===false&&p.head?.sha===a.headSha&&p.base?.ref===a.base&&sameRepo(p.base?.repo?.full_name,a.repository)&&sameRepo(p.head?.repo?.full_name,a.repository);
const unavailable=reason=>({state:'unavailable',reason,pull:null,checks:null,review:null,readiness:null,mergeAuthorized:false,liveVerified:false});
export async function readAgentGitHubEvidence({assignment:a,token,fetchImpl=fetch,clock=Date.now}={}){
 try{
  if(!a||repositoryName(a.repository)!==a.repository||!Number.isSafeInteger(a.pr)||a.pr<1||!sha(a.headSha)||typeof a.base!=='string'||!a.base||a.base.length>255||typeof token!=='string'||!token.trim())return unavailable('invalid-scope-or-token');
  const start=clock();
  if(!time(start))return unavailable('invalid-clock');
  const raw=githubClient({repository:a.repository,token,fetchImpl});
  const status=createGitHub({token,fetchImpl,userAgent:'repo-autopilot-agent-evidence'});
  const [metadata,first]=await Promise.all([raw.api(''),status.pull(a.repository,a.pr)]);
  if(!sameRepo(metadata?.full_name,a.repository)||metadata.default_branch!==a.base||!validPull(first,a))return unavailable('pull-scope-changed');
  const {item,warnings,changed}=await status.pullDetails(a.repository,first);
  const [last,latestMetadata]=await Promise.all([status.pull(a.repository,a.pr),raw.api('')]);
  const end=clock();
  if(!time(end)||end<start||end-start>MERGE_EVIDENCE_MAX_AGE_MS)return unavailable('observation-window-expired');
  if(changed||!validPull(last,a)||!sameRepo(latestMetadata?.full_name,a.repository)||latestMetadata.default_branch!==a.base||item?.number!==a.pr||item.headSha!==a.headSha||item.baseRef!==a.base||item.state!=='open'||item.draft!==false||last.updated_at!==first.updated_at||item.updatedAt!==last.updated_at||last.mergeable!==true||last.mergeable_state!=='clean')return unavailable('pull-changed-or-unconfirmed');
  if(item.detailError||warnings.length||item.progress?.truncated!==false||item.progress?.findings?.incomplete!==false||item.checksComplete!==true||!Array.isArray(item.progress?.findings?.items)||!Number.isSafeInteger(item.unresolvedThreads)||item.unresolvedThreads<0)return unavailable('incomplete-evidence');
  const evidence={repository:a.repository,pr:a.pr,base:a.base,headSha:a.headSha,observedAt:start};
  const findings=item.progress.findings.items;
  // Existing dashboard accepts commit prefixes and a clear no-findings message.
  // R10 requires stronger explicit positive evidence: exact full SHA and a
  // bot thumbs-up correlated by the existing parser. Do not promote generic clearance.
  const positive=item.codex?.state==='clear'&&item.codex.commit===a.headSha&&item.codex.label==='Codex: 👍 no findings reported'&&Number.isFinite(Date.parse(item.codex.clearedAt))&&Date.parse(item.codex.clearedAt)<=end;
  const ready=item.readiness?.state==='ready'&&item.unresolvedThreads===0;
  // Dashboard does not independently prove task scope, required check identities,
  // or that each finding was corrected and replied to by the assigned agent.
  // Keep these false until independently authenticated evidence is integrated.
  return {state:'observed',reason:null,pull:{...evidence,headRepository:a.repository,defaultBranch:a.base,state:'open',draft:false,scopeVerified:false},checks:{...evidence,state:item.ci,complete:true,requiredChecksPassed:false},review:{...evidence,positiveReview:positive?'thumbs-up':null,findingsComplete:true,openFindings:findings.filter(f=>f.resolved===false).length,unverifiedFindings:findings.length,waitingFindings:0,allActionableRepliesVerified:false,allConversationsResolved:item.unresolvedThreads===0},readiness:{...evidence,state:ready?'ready':'not-ready',branchProtectionSatisfied:ready,requiredReviewsSatisfied:ready},mergeAuthorized:false,liveVerified:false};
 }catch{return unavailable('github-evidence-unavailable');}
}
