// Read-only reference. A trusted controller must authenticate the assignment,
// credential and clock. No policy mutation, bypass or permission grants.
import {repositoryName} from '../../src/github.js';
import {MERGE_EVIDENCE_MAX_AGE_MS} from './agent-merge-policy.js';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const pos=v=>Number.isSafeInteger(v)&&v>0;
const time=v=>Number.isSafeInteger(v)&&v>=0;
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=255;
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const bad=reason=>({state:'unavailable',reason,policy:null,mergeAuthorized:false,liveVerified:false});
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
export async function readAgentCIRules({assignment,token,fetchImpl=fetch,clock=Date.now}={}){
 try{
  if(!assignment||repositoryName(assignment.repository)!==assignment.repository||!pos(assignment.pr)||!label(assignment.base)||!sha(assignment.headSha)||typeof token!=='string'||!token.trim())return bad('invalid-scope');
  const a={...assignment},start=clock();
  if(!time(start))return bad('invalid-clock');
  const root='https://api.github.com/repos/'+a.repository;
  const branch=encodeURIComponent(a.base);
  const get=async path=>{
   const r=await fetchImpl(root+path,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'repo-autopilot-ci-rules'},redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(r.headers.get('link'))throw Error('inaccessible-or-paginated');
   // A classic protection 404 is ambiguous. Permit observation only,
   // never mark classic protection complete or authorize a merge.
   if(path==='/branches/'+branch+'/protection'&&r.status===404)return {classicUnavailable:true};
   if(!r.ok)throw Error('inaccessible-or-paginated');
   return r.json();
  };
  const read=async()=>{
   const [meta,p,protection,rules]=await Promise.all([get(''),get('/pulls/'+a.pr),get('/branches/'+branch+'/protection'),get('/rules/branches/'+branch+'?per_page=100')]);
   if(!same(meta?.full_name,a.repository)||meta.default_branch!==a.base||p?.number!==a.pr||p.state!=='open'||p.draft!==false||p.head?.sha!==a.headSha||p.base?.ref!==a.base||!same(p.base?.repo?.full_name,a.repository)||!same(p.head?.repo?.full_name,a.repository)||!sha(p.base?.sha)||!time(Date.parse(p.updated_at))||Date.parse(p.updated_at)>start)throw Error('scope');
   if(!protection||typeof protection!=='object'||Array.isArray(protection)||!Array.isArray(rules)||rules.length>=100)throw Error('rules');
   const required=[];
   const add=(context,appId)=>{
    if(!label(context)||!(appId===null||pos(appId)))throw Error('context');
    required.push({context,appId,kind:'either'});
   };
   const classicUnavailable=protection.classicUnavailable===true;
   const legacy=classicUnavailable?null:protection.required_status_checks;
   // A missing object is not proof of an explicitly absent status-check rule.
   if(legacy!==null){
    if(!legacy||typeof legacy.strict!=='boolean'||!Array.isArray(legacy.contexts)||!Array.isArray(legacy.checks)||legacy.contexts.length>100||legacy.checks.length>100)throw Error('legacy');
    for(const c of legacy.checks){if(!c||!Object.hasOwn(c,'app_id'))throw Error('source');add(c.context,c.app_id===-1?null:c.app_id);}
    for(const context of legacy.contexts){
     if(!label(context))throw Error('context');
     if(!legacy.checks.some(c=>c.context===context))add(context,null);
    }
   }
   for(const rule of rules){
    if(!label(rule?.type)||!pos(rule.ruleset_id)||!label(rule.ruleset_source)||!['Repository','Organization','Enterprise'].includes(rule.ruleset_source_type))throw Error('rule-identity');
    if(rule.type==='required_status_checks'){
     const p=rule.parameters;
     if(!p||typeof p.strict_required_status_checks_policy!=='boolean'||!Array.isArray(p.required_status_checks)||!p.required_status_checks.length||p.required_status_checks.length>100)throw Error('status-rule');
     for(const c of p.required_status_checks){
      if(!c||typeof c!=='object')throw Error('check');
      add(c.context,Object.hasOwn(c,'integration_id')?c.integration_id:null);
     }
    }
   }
   const normalized=[...new Map(required.map(r=>[JSON.stringify(r),r])).values()].sort((a,b)=>a.context.localeCompare(b.context)||((a.appId??0)-(b.appId??0)));
   if(normalized.length>100)throw Error('context-limit');
   // Only continue with meaningful active status-rule observations. A 404
   // plus an empty ruleset is not evidence that the branch is unprotected.
   if(classicUnavailable&&!normalized.length)throw Error('classic-and-rules-unavailable');
   // Other rule types (e.g. required workflows or deployments) remain outside
   // the status-check model; they must never be treated as proven satisfied.
   const otherRuleTypes=[...new Set(rules.filter(r=>r.type!=='required_status_checks').map(r=>r.type))].sort();
   return {baseSha:p.base.sha,updatedAt:p.updated_at,classicUnavailable,protection:sorted(protection),rules:sorted(rules),required:normalized,otherRuleTypes};
  };
  const first=await read(),last=await read(),end=clock();
  if(!time(end)||end<start||end-start>MERGE_EVIDENCE_MAX_AGE_MS)return bad('observation-window-expired');
  if(JSON.stringify(first)!==JSON.stringify(last))return bad('policy-changed-during-read');
  // Return a separate digest, not a Git commit SHA. Do not truncate a SHA-256
  // digest to fit the earlier hypothetical policySha field.
  const bytes=new TextEncoder().encode(JSON.stringify({repository:a.repository,base:a.base,protection:last.protection,rules:last.rules}));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return {state:'observed-rules',reason:null,policy:{repository:a.repository,pr:a.pr,base:a.base,headSha:a.headSha,baseSha:last.baseSha,observedAt:start,policyDigest:digest,required:last.required,otherRuleTypes:last.otherRuleTypes,classicProtectionState:last.classicUnavailable?'not-found-unverified':'observed',branchProtectionComplete:!last.classicUnavailable,rulesetsComplete:true,effectiveRulesVerified:false},mergeAuthorized:false,liveVerified:false};
 }catch{return bad('ci-rules-unavailable');}
}
