// Operator-triggered read-only diagnostic, not an authorization receipt.
import {readAgentCI} from './agent-ci-evidence.js';
import {repositoryName} from '../../src/github.js';
import {UserError} from './errors.js';
export async function probeAgentCI({repository,number,token,fetchImpl=fetch,clock=Date.now}={}){
 if(repositoryName(repository)!==repository||!Number.isSafeInteger(number)||number<1||number>999999999||typeof token!=='string'||!token)throw new UserError(400,'Invalid probe scope.');
 const root='https://api.github.com/repos/'+repository;
 const requests=[],pending=new Set();
 const controller=new AbortController();
 const deadline=AbortSignal.timeout(30000);
 // Avoid AbortSignal.any: deployed runtime support can differ from Node CI.
 // Compose signals using the standard controller/event interface.
 const combined=signals=>{
  const c=new AbortController();
  const abort=()=>c.abort();
  for(const signal of signals){
   if(signal.aborted)abort();
   else signal.addEventListener('abort',abort,{once:true});
  }
  return {signal:c.signal,dispose:()=>{for(const signal of signals)signal.removeEventListener('abort',abort);}};
 };
 // Restrict transport to the selected repository, GET, and the known token.
 // Never forward the token, arbitrary URLs, bodies or response headers in diagnostics.
 const transport=(url,options)=>{
  const task=(async()=>{
  if(controller.signal.aborted||deadline.aborted||typeof url!=='string'||!url.startsWith(root+'/')&&url!==root||options?.method!=='GET'||new Headers(options.headers).get('authorization')!=='Bearer '+token||requests.length>=22)throw Error('probe-boundary');
  const suffix=url.slice(root.length);
  const resource=suffix===''?'repository':/^\/pulls\/\d+$/.test(suffix)?'pull':/^\/branches\/[^/]+\/protection$/.test(suffix)?'branch-protection':/^\/rules\/branches\/[^/]+\?per_page=100$/.test(suffix)?'effective-rules':/^\/commits\/[a-f0-9]{40}\/check-runs\?filter=all&per_page=100$/.test(suffix)?'check-runs':/^\/commits\/[a-f0-9]{40}\/status\?per_page=100$/.test(suffix)?'commit-status':null;
  if(!resource)throw Error('probe-resource');
  const entry={resource,status:null,paginated:false};requests.push(entry);
  let joined;
  try{
   joined=combined([controller.signal,deadline,...(options.signal?[options.signal]:[])]);
   const response=await fetchImpl(url,{...options,redirect:'manual',signal:joined.signal});
   entry.status=response.status;entry.paginated=Boolean(response.headers.get('link'));
   // Include body consumption in the tracked operation, not just headers.
   const bytes=response.body===null?null:await response.arrayBuffer();
   return new Response(bytes,{status:response.status,headers:response.headers});
  }catch(error){
   entry.error=joined?.signal.aborted?'aborted':error?.name==='TypeError'?'transport-type-error':error?.name==='TimeoutError'?'timeout':'transport-failure';
   throw error;
  }finally{joined?.dispose();entry.settled=true;}
  })();
  pending.add(task);
  task.then(()=>pending.delete(task),()=>pending.delete(task));
  return task;
 };
 const get=async path=>{
  const r=await transport(root+path,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'repo-autopilot-ci-probe'},signal:AbortSignal.timeout(10000)});
  if(!r.ok||r.headers.get('link'))throw Error('probe-unavailable');
  return r.json();
 };
 const drain=async()=>{
  controller.abort();
  await Promise.allSettled([...pending]);
 };
 const observedAt=clock();
 const base={repository,number,observedAt,mergeAuthorized:false,liveVerified:false,effectiveRulesVerified:false};
 const observe=async()=>{
 try{
  const [meta,p]=await Promise.all([get(''),get('/pulls/'+number)]);
  if(meta?.full_name?.toLowerCase()!==repository.toLowerCase()||typeof meta.default_branch!=='string'||!meta.default_branch||p?.number!==number||p.state!=='open'||p.draft!==false||p.base?.ref!==meta.default_branch||p.base?.repo?.full_name?.toLowerCase()!==repository.toLowerCase()||p.head?.repo?.full_name?.toLowerCase()!==repository.toLowerCase()||!/^[a-f0-9]{40}$/.test(p.head?.sha||''))return {...base,state:'blocked',reason:'open-same-repository-default-branch-pr-required'};
  const assignment={repository,pr:number,base:meta.default_branch,headSha:p.head.sha};
  const r=await readAgentCI({assignment,token,fetchImpl:transport,clock});
  if(requests.some(x=>x.status===401))return {...base,state:'blocked',reason:'github-sign-in-expired'};
  if(r.state!=='observed-ci')return {...base,headSha:assignment.headSha,state:'blocked',reason:r.reason};
  return {...base,headSha:assignment.headSha,state:'observed',reason:r.assessment.reason,policyDigest:r.policy.policyDigest,classicProtectionState:r.policy.classicProtectionState,branchProtectionComplete:r.policy.branchProtectionComplete,requiredCount:r.policy.required.length,requiredChecks:r.policy.required.map(c=>({context:c.context,appId:c.appId,matchingChecks:r.observation.checks.filter(x=>x.name===c.context&&(c.appId===null||x.appId===c.appId)).length,matchingSuccessfulChecks:r.observation.checks.filter(x=>x.name===c.context&&(c.appId===null||x.appId===c.appId)&&x.status==='completed'&&x.conclusion==='success').length})),checkCount:r.observation.checks.length,statusCount:r.observation.statuses.length,otherRuleTypes:r.policy.otherRuleTypes,assessment:r.assessment.state};
 }catch{return {...base,state:'blocked',reason:'probe-unavailable'};}
 };
 let result;
 try{result=await observe();}finally{await drain();}
 if(requests.some(x=>x.status===401))result={...base,state:'blocked',reason:'github-sign-in-expired'};
 return {...result,requests:requests.map(x=>({...x}))};
}
