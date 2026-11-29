import test from 'node:test';
import assert from 'node:assert/strict';
import {readAgentCIRules} from '../worker/src/agent-ci-rules.js';
const head='a'.repeat(40),base='b'.repeat(40),at='2026-11-29T03:59:00Z',now=Date.parse('2026-11-29T04:00:00Z');
const assignment={repository:'owner/repo',pr:169,base:'main',headSha:head};
const root='/repos/owner/repo',protection=root+'/branches/main/protection',rules=root+'/rules/branches/main';
function fixture(){return {
 [root]:{full_name:assignment.repository,default_branch:'main'},
 [root+'/pulls/169']:{number:169,state:'open',draft:false,head:{sha:head,repo:{full_name:assignment.repository}},base:{sha:base,ref:'main',repo:{full_name:assignment.repository}},updated_at:at},
 [protection]:{required_status_checks:{strict:true,contexts:['CI','lint'],checks:[{context:'CI',app_id:123},{context:'lint',app_id:-1}]}},
 [rules]:[{type:'required_status_checks',ruleset_id:11,ruleset_source:'owner',ruleset_source_type:'Organization',parameters:{strict_required_status_checks_policy:true,required_status_checks:[{context:'CI',integration_id:123},{context:'security',integration_id:456},{context:'docs'}]}}]
};}
async function run(mutate=()=>{},extra={}){
 let calls=0;const counts=new Map();
 const result=await readAgentCIRules({assignment,token:'synthetic-token',clock:()=>now,fetchImpl:async(url,options)=>{
  calls++;const u=new URL(url),path=u.pathname,n=(counts.get(path)||0)+1;counts.set(path,n);
  assert.equal(u.origin,'https://api.github.com');assert.equal(options.method,'GET');assert.equal(options.redirect,'manual');assert.equal(new Headers(options.headers).get('authorization'),'Bearer synthetic-token');
  const data=fixture(),response=mutate(data,path,n)||{};
  return new Response(JSON.stringify(data[path]),{status:response.status||200,headers:response.headers});
 },...extra});
 return {result,calls};
}
test('combines legacy and inherited rules without losing app identity',async()=>{
 const {result:r,calls}=await run();assert.equal(calls,8);assert.equal(r.state,'observed-rules');assert.deepEqual(r.policy.required,[{context:'CI',appId:123,kind:'either'},{context:'docs',appId:null,kind:'either'},{context:'lint',appId:null,kind:'either'},{context:'security',appId:456,kind:'either'}]);assert.match(r.policy.policyDigest,/^[a-f0-9]{64}$/);assert.equal(r.policy.baseSha,base);assert.equal(r.policy.effectiveRulesVerified,false);assert.equal(r.mergeAuthorized,false);
});
test('policy digest is stable but changes when a rule changes',async()=>{
 const a=(await run()).result.policy.policyDigest,b=(await run()).result.policy.policyDigest,c=(await run(d=>{d[rules][0].parameters.required_status_checks[1].integration_id=999;})).result.policy.policyDigest;
 assert.equal(a,b);assert.notEqual(a,c);
});
test('access denial and pagination never mean unprotected',async()=>{
 for(const patch of [()=>({status:403}),()=>({headers:{link:'<https://api.github.com/next>; rel="next"'}})])assert.equal((await run((d,p)=>p===protection||p===rules?patch():null)).result.state,'unavailable');
});
test('policy changes without PR timestamp change invalidate the read',async()=>{
 assert.equal((await run((d,p,n)=>{if(n===2)d[rules][0].parameters.required_status_checks[0].integration_id=999;})).result.reason,'policy-changed-during-read');
});
test('malformed context sources and missing legacy policy fail closed',async()=>{
 for(const patch of [d=>delete d[protection].required_status_checks,d=>delete d[protection].required_status_checks.checks[0].app_id,d=>d[rules][0].parameters.required_status_checks[0].integration_id=0,d=>delete d[rules][0].ruleset_id])assert.equal((await run(patch)).result.state,'unavailable');
});
test('other rule types and conflicting app requirements remain visible',async()=>{
 const {result:r}=await run(d=>{d[rules].push({type:'workflows',ruleset_id:12,ruleset_source:'owner',ruleset_source_type:'Organization'});d[rules][0].parameters.required_status_checks.push({context:'CI',integration_id:999});});
 assert.equal(r.state,'observed-rules');assert.deepEqual(r.policy.otherRuleTypes,['workflows']);assert.deepEqual(r.policy.required.filter(x=>x.context==='CI').map(x=>x.appId),[123,999]);assert.equal(r.policy.effectiveRulesVerified,false);
});
test('scope, base movement, expired reads and missing token fail closed',async()=>{
 assert.equal((await run(d=>{d[root+'/pulls/169'].head.sha=base;})).result.state,'unavailable');
 assert.equal((await run((d,p,n)=>{if(n===2)d[root+'/pulls/169'].base.sha=head;})).result.state,'unavailable');
 let n=0;assert.equal((await run(()=>{},{clock:()=>n++?now+30001:now})).result.state,'unavailable');
 assert.equal((await run(()=>{},{token:''})).calls,0);
});
test('explicit empty status policy does not grant authorization',async()=>{
 const {result:r}=await run(d=>{d[protection].required_status_checks=null;d[rules]=[];});
 assert.equal(r.state,'observed-rules');assert.deepEqual(r.policy.required,[]);assert.equal(r.policy.effectiveRulesVerified,false);assert.equal(r.mergeAuthorized,false);
});

test('redirect responses are not followed or treated as policy evidence',async()=>{
 const {result:r}=await run((d,p)=>p===protection?{status:302,headers:{location:'https://example.invalid/credential-trap'}}:null);
 assert.equal(r.state,'unavailable');assert.equal(r.mergeAuthorized,false);
});

test('classic 404 with active status rules permits observation but never qualifies policy',async()=>{
 const {result:r,calls}=await run((d,p)=>p===protection?{status:404}:null);
 assert.equal(calls,8);assert.equal(r.state,'observed-rules');assert.equal(r.policy.classicProtectionState,'not-found-unverified');assert.equal(r.policy.branchProtectionComplete,false);assert.equal(r.policy.effectiveRulesVerified,false);assert.equal(r.mergeAuthorized,false);
 assert.deepEqual(r.policy.required,[{context:'CI',appId:123,kind:'either'},{context:'docs',appId:null,kind:'either'},{context:'security',appId:456,kind:'either'}]);
});
test('classic 404 with empty rules or missing rules endpoint remains unavailable',async()=>{
 assert.equal((await run((d,p)=>{d[rules]=[];return p===protection?{status:404}:null;})).result.state,'unavailable');
 assert.equal((await run((d,p)=>p===protection||p===rules?{status:404}:null)).result.state,'unavailable');
});
test('classic protection availability changes invalidate observation',async()=>{
 assert.equal((await run((d,p,n)=>p===protection&&n===2?{status:404}:null)).result.reason,'policy-changed-during-read');
});
