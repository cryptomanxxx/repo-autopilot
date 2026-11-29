// Operator-triggered read-only diagnostic, not an authorization receipt.
import {readAgentCI} from './agent-ci-evidence.js';
import {repositoryName} from '../../src/github.js';
import {UserError} from './errors.js';
export async function probeAgentCI({repository,number,token,fetchImpl=fetch,clock=Date.now}={}){
 if(repositoryName(repository)!==repository||!Number.isSafeInteger(number)||number<1||number>999999999||typeof token!=='string'||!token)throw new UserError(400,'Invalid probe scope.');
 const root='https://api.github.com/repos/'+repository;
 const requests=[];
 const deadline=AbortSignal.timeout(30000);
 // Restrict transport to the selected repository, GET, and the known token.
 // Never forward the token, arbitrary URLs, bodies or response headers in diagnostics.
 const transport=async(url,options)=>{
  if(typeof url!=='string'||!url.startsWith(root+'/')&&url!==root||options?.method!=='GET'||new Headers(options.headers).get('authorization')!=='Bearer '+token||requests.length>=22)throw Error('probe-boundary');
  const suffix=url.slice(root.length);
  const resource=suffix===''?'repository':/^\/pulls\/\d+$/.test(suffix)?'pull':/^\/branches\/[^/]+\/protection$/.test(suffix)?'branch-protection':/^\/rules\/branches\/[^/]+\?per_page=100$/.test(suffix)?'effective-rules':/^\/commits\/[a-f0-9]{40}\/check-runs\?filter=all&per_page=100$/.test(suffix)?'check-runs':/^\/commits\/[a-f0-9]{40}\/status\?per_page=100$/.test(suffix)?'commit-status':null;
  if(!resource)throw Error('probe-resource');
  const entry={resource,status:null,paginated:false};requests.push(entry);
  const response=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.any([deadline,...(options.signal?[options.signal]:[])])});
  entry.status=response.status;entry.paginated=Boolean(response.headers.get('link'));
  return response;
 };
 const get=async path=>{
  const r=await transport(root+path,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'repo-autopilot-ci-probe'},signal:AbortSignal.timeout(10000)});
  if(!r.ok||r.headers.get('link'))throw Error('probe-unavailable');
  return r.json();
 };
 const observedAt=clock();
 const base={repository,number,observedAt,mergeAuthorized:false,liveVerified:false,effectiveRulesVerified:false};
 try{
  const [meta,p]=await Promise.all([get(''),get('/pulls/'+number)]);
  if(meta?.full_name?.toLowerCase()!==repository.toLowerCase()||typeof meta.default_branch!=='string'||!meta.default_branch||p?.number!==number||p.state!=='open'||p.draft!==false||p.base?.ref!==meta.default_branch||p.base?.repo?.full_name?.toLowerCase()!==repository.toLowerCase()||p.head?.repo?.full_name?.toLowerCase()!==repository.toLowerCase()||!/^[a-f0-9]{40}$/.test(p.head?.sha||''))return {...base,requests:requests.map(x=>({...x})),state:'blocked',reason:'open-same-repository-default-branch-pr-required'};
  const assignment={repository,pr:number,base:meta.default_branch,headSha:p.head.sha};
  const r=await readAgentCI({assignment,token,fetchImpl:transport,clock});
  if(requests.some(x=>x.status===401))return {...base,state:'blocked',reason:'github-sign-in-expired'};
  if(r.state!=='observed-ci')return {...base,requests:requests.map(x=>({...x})),headSha:assignment.headSha,state:'blocked',reason:r.reason};
  return {...base,requests:requests.map(x=>({...x})),headSha:assignment.headSha,state:'observed',reason:r.assessment.reason,policyDigest:r.policy.policyDigest,requiredCount:r.policy.required.length,checkCount:r.observation.checks.length,statusCount:r.observation.statuses.length,otherRuleTypes:r.policy.otherRuleTypes,assessment:r.assessment.state};
 }catch{return {...base,state:'blocked',reason:requests.some(x=>x.status===401)?'github-sign-in-expired':'probe-unavailable'};}
}
