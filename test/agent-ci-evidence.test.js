import test from 'node:test';
import assert from 'node:assert/strict';
import {readAgentCI} from '../worker/src/agent-ci-evidence.js';
import {assessRequiredCI} from '../worker/src/agent-required-ci.js';
const head='a'.repeat(40),base='b'.repeat(40),at='2026-11-29T03:59:00Z',now=Date.parse('2026-11-29T04:00:00Z');
const assignment={repository:'owner/repo',pr:170,base:'main',headSha:head};
const root='/repos/owner/repo',rules=root+'/rules/branches/main',checks=root+'/commits/'+head+'/check-runs',status=root+'/commits/'+head+'/status';
function fixture(){return {
 [root]:{full_name:assignment.repository,default_branch:'main'},
 [root+'/pulls/170']:{number:170,state:'open',draft:false,head:{sha:head,repo:{full_name:assignment.repository}},base:{sha:base,ref:'main',repo:{full_name:assignment.repository}},updated_at:at},
 [root+'/branches/main/protection']:{required_status_checks:{strict:true,contexts:['CI','lint'],checks:[{context:'CI',app_id:123},{context:'lint',app_id:-1}]}},
 [rules]:[],
 [checks]:{total_count:1,check_runs:[{id:1,name:'CI',app:{id:123},head_sha:head,status:'completed',conclusion:'success',started_at:at,completed_at:at}]},
 [status]:{sha:head,total_count:1,statuses:[{id:2,context:'lint',state:'success',created_at:at,updated_at:at}]}
};}
async function run(mutate=()=>{},extra={}){
 let calls=0;const counts=new Map();
 const result=await readAgentCI({assignment,token:'synthetic-token',clock:()=>now,fetchImpl:async(url,options)=>{
  calls++;const u=new URL(url),p=u.pathname,n=(counts.get(p)||0)+1;counts.set(p,n);
  assert.equal(u.origin,'https://api.github.com');assert.equal(options.method,'GET');assert.equal(options.redirect,'manual');assert.equal(new Headers(options.headers).get('authorization'),'Bearer synthetic-token');
  if(p===checks)assert.equal(u.searchParams.get('filter'),'all');
  const data=fixture(),response=mutate(data,p,n)||{};
  return new Response(JSON.stringify(data[p]),{status:response.status||200,headers:response.headers});
 },...extra});
 return {result,calls};
}
test('integrates policy digest and exact-head CI without promoting unqualified rules',async()=>{
 const {result:r,calls}=await run();assert.equal(calls,20);assert.equal(r.state,'observed-ci');assert.equal(r.observation.policyDigest,r.policy.policyDigest);assert.equal(r.observation.checks[0].appId,123);assert.equal(r.observation.statuses[0].appId,null);assert.equal(r.assessment.reason,'required-policy-unverified');assert.equal(r.mergeAuthorized,false);
 // Only a hypothetical independently qualified policy can pass the pure engine.
 const policy={...r.policy,effectiveRulesVerified:true};
 const assessed=assessRequiredCI({assignment,policy,observation:r.observation,now});
 assert.equal(assessed.state,'reference-passed');assert.equal(assessed.mergeAuthorized,false);
 assert.equal(assessRequiredCI({assignment,policy,observation:{...r.observation,policyDigest:'c'.repeat(64)},now}).state,'unavailable');
});
test('policy changes between both rule observations invalidate CI',async()=>{
 const {result:r}=await run((d,p,n)=>{if(n>=3)d[root+'/branches/main/protection'].required_status_checks.checks[0].app_id=999;});
 assert.equal(r.reason,'rules-changed');
});
test('changing check results invalidate the integrated observation',async()=>{
 assert.equal((await run((d,p,n)=>{if(n===2)d[checks].check_runs[0].conclusion='failure';})).result.reason,'ci-changed');
});
test('wrong head, incomplete lists and pagination fail closed',async()=>{
 for(const patch of [d=>{d[checks].check_runs[0].head_sha=base;},d=>{d[status].sha=base;},d=>{d[checks].total_count=2;},d=>{d[status].total_count=2;}])assert.equal((await run(patch)).result.state,'unavailable');
 assert.equal((await run((d,p)=>p===checks?{headers:{link:'<https://api.github.com/next>; rel="next"'}}:null)).result.state,'unavailable');
});
test('rerun collisions are retained and cannot be selected as green',async()=>{
 const {result:r}=await run(d=>{d[checks].check_runs.push({...d[checks].check_runs[0],id:3,conclusion:'failure'});d[checks].total_count=2;});
 assert.equal(r.observation.checks.length,2);
 const assessed=assessRequiredCI({assignment,policy:{...r.policy,effectiveRulesVerified:true},observation:r.observation,now});
 assert.equal(assessed.requirements[0].state,'ambiguous');assert.equal(assessed.state,'blocked');
});
test('future and missing timestamps, access denial and missing token block',async()=>{
 for(const patch of [d=>{d[checks].check_runs[0].completed_at='2026-11-29T05:00:00Z';},d=>{d[checks].check_runs[0].started_at=null;},d=>{d[status].statuses[0].updated_at=null;}])assert.equal((await run(patch)).result.state,'unavailable');
 assert.equal((await run((d,p)=>p===status?{status:403}:null)).result.state,'unavailable');
 assert.equal((await run(()=>{},{token:''})).calls,0);
});

test('manual redirect from exact-head check endpoint blocks evidence',async()=>{
 const {result:r}=await run((d,p)=>p===checks?{status:302,headers:{location:'https://example.invalid/credential-trap'}}:null);
 assert.equal(r.state,'unavailable');assert.equal(r.mergeAuthorized,false);
});

test('ruleset-only observation reaches exact-head CI but keeps classic protection unverified',async()=>{
 const {result:r,calls}=await run((d,p)=>{
  d[rules]=[{type:'required_status_checks',ruleset_id:11,ruleset_source:'owner/repo',ruleset_source_type:'Repository',parameters:{strict_required_status_checks_policy:true,required_status_checks:[{context:'CI',integration_id:123}]}}];
  return p===root+'/branches/main/protection'?{status:404}:null;
 });
 assert.equal(calls,20);assert.equal(r.state,'observed-ci');assert.equal(r.policy.branchProtectionComplete,false);assert.equal(r.policy.effectiveRulesVerified,false);assert.equal(r.observation.checks[0].appId,123);assert.equal(r.assessment.reason,'required-policy-unverified');assert.equal(r.mergeAuthorized,false);
 assert.equal(assessRequiredCI({assignment,policy:{...r.policy,effectiveRulesVerified:true},observation:r.observation,now}).state,'unavailable');
});
