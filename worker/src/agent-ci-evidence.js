// Read-only reference. Policy qualification remains independent of API access.
// No route, credentials acquisition, mutation, or merge authorization.
import {readAgentCIRules} from './agent-ci-rules.js';
import {assessRequiredCI} from './agent-required-ci.js';
import {MERGE_EVIDENCE_MAX_AGE_MS} from './agent-merge-policy.js';
import {repositoryName} from '../../src/github.js';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const pos=v=>Number.isSafeInteger(v)&&v>0;
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=255;
const stamp=v=>typeof v==='string'?Date.parse(v):NaN;
const bad=reason=>({state:'unavailable',reason,policy:null,observation:null,assessment:null,mergeAuthorized:false,liveVerified:false});
export async function readAgentCI({assignment,token,fetchImpl=fetch,clock=Date.now}={}){
 try{
  if(!assignment||repositoryName(assignment.repository)!==assignment.repository||!pos(assignment.pr)||!label(assignment.base)||!sha(assignment.headSha)||typeof token!=='string'||!token.trim())return bad('invalid-scope');
  const a={...assignment},start=clock();
  if(!time(start))return bad('invalid-clock');
  const scope={repository:a.repository,pr:a.pr,base:a.base,headSha:a.headSha};
  const get=async path=>{
   const r=await fetchImpl('https://api.github.com/repos/'+a.repository+'/commits/'+a.headSha+path,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'repo-autopilot-ci-evidence'},redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(!r.ok||r.headers.get('link'))throw Error('inaccessible-or-paginated');
   return r.json();
  };
  const read=async()=>{
   const [c,s]=await Promise.all([get('/check-runs?filter=all&per_page=100'),get('/status?per_page=100')]);
   if(!Array.isArray(c?.check_runs)||c.check_runs.length>=100||c.total_count!==c.check_runs.length||s?.sha!==a.headSha||!Array.isArray(s.statuses)||s.statuses.length>=100||s.total_count!==s.statuses.length)throw Error('incomplete');
   const validTime=v=>time(v)&&v<=start;
   const checks=c.check_runs.map(x=>{
    if(!pos(x.id)||!label(x.name)||!pos(x.app?.id)||x.head_sha!==a.headSha||!label(x.status)||!(x.conclusion===null||label(x.conclusion)))throw Error('check-identity');
    // GitHub check runs expose start/completion times, not an update timestamp.
    // Pending runs without a start time are not qualified as complete evidence.
    const began=stamp(x.started_at),ended=x.completed_at===null?null:stamp(x.completed_at);
    if(!validTime(began)||(ended!==null&&(!validTime(ended)||ended<began))||(x.status==='completed'&&ended===null))throw Error('check-time');
    return {id:x.id,name:x.name,appId:x.app.id,headSha:x.head_sha,status:x.status,conclusion:x.conclusion,updatedAt:ended??began};
   }).sort((a,b)=>a.id-b.id);
   // Combined status is scoped by its returned SHA. Do not infer an App ID
   // from creator.login or a user ID, which is not an integration identity.
   const statuses=s.statuses.map(x=>{
    const created=stamp(x.created_at),updated=stamp(x.updated_at);
    if(!pos(x.id)||!label(x.context)||!label(x.state)||!validTime(created)||!validTime(updated)||updated<created)throw Error('status-identity');
    return {id:x.id,context:x.context,appId:null,headSha:s.sha,state:x.state,updatedAt:updated};
   }).sort((a,b)=>a.id-b.id);
   if(new Set(checks.map(x=>x.id)).size!==checks.length||new Set(statuses.map(x=>x.id)).size!==statuses.length)throw Error('duplicate-id');
   // No selection of a winning rerun: filter=all intentionally retains
   // ambiguous historical runs. The assessment blocks such collisions.
   return {checks,statuses};
  };
  const first=await readAgentCIRules({assignment:a,token,fetchImpl,clock});
  if(first.state!=='observed-rules')return bad('rules-unavailable');
  const c1=await read(),c2=await read();
  const last=await readAgentCIRules({assignment:a,token,fetchImpl,clock});
  if(last.state!=='observed-rules')return bad('rules-unavailable');
  const end=clock();
  if(!time(end)||end<start||end-start>MERGE_EVIDENCE_MAX_AGE_MS||first.policy.observedAt<start||last.policy.observedAt<first.policy.observedAt||last.policy.observedAt>end)return bad('observation-window-expired');
  const stable=({observedAt,...p})=>p;
  if(JSON.stringify(stable(first.policy))!==JSON.stringify(stable(last.policy)))return bad('rules-changed');
  if(JSON.stringify(c1)!==JSON.stringify(c2))return bad('ci-changed');
  const policy={...first.policy,observedAt:start};
  const observation={...scope,observedAt:start,policyDigest:policy.policyDigest,complete:true,...c2};
  // This real comparison intentionally retains the upstream qualification
  // fence. A matching digest does not establish effective-rule completeness.
  const assessment=assessRequiredCI({assignment:a,policy,observation,now:end});
  return {state:'observed-ci',reason:null,policy,observation,assessment,mergeAuthorized:false,liveVerified:false};
 }catch{return bad('ci-evidence-unavailable');}
}
