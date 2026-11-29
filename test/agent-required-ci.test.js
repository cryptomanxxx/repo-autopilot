import test from 'node:test';
import assert from 'node:assert/strict';
import {assessRequiredCI} from '../worker/src/agent-required-ci.js';
const head='a'.repeat(40),policySha='b'.repeat(40),now=100000;
function fixture(){
 const assignment={repository:'owner/repo',pr:168,base:'main',headSha:head};
 return {assignment,now,policy:{...assignment,policySha,observedAt:now-1000,branchProtectionComplete:true,rulesetsComplete:true,effectiveRulesVerified:true,required:[{context:'CI',appId:123,kind:'check'},{context:'lint',appId:null,kind:'status'}]},observation:{...assignment,policySha,observedAt:now,complete:true,checks:[{id:1,name:'CI',appId:123,headSha:head,status:'completed',conclusion:'success',updatedAt:now-2000}],statuses:[{id:2,context:'lint',appId:null,headSha:head,state:'success',updatedAt:now-2000}]}};
}
test('all required identities and overall CI must pass on exact head',()=>{
 const r=assessRequiredCI(fixture());assert.equal(r.state,'reference-passed');assert.equal(r.checks.requiredChecksPassed,true);assert.equal(r.checks.state,'success');assert.equal(r.checks.observedAt,now-1000);assert.equal(r.mergeAuthorized,false);assert.equal(r.liveVerified,false);
});
test('green unrelated checks cannot substitute for missing required contexts',()=>{
 const x=fixture();x.observation.checks[0].name='other';const r=assessRequiredCI(x);assert.equal(r.state,'blocked');assert.equal(r.requirements[0].state,'missing');
});
test('wrong app or record kind cannot satisfy required identity',()=>{
 for(const patch of [{appId:999},{name:'ci'}]){const x=fixture();Object.assign(x.observation.checks[0],patch);assert.equal(assessRequiredCI(x).requirements[0].state,'missing');}
 const x=fixture();x.policy.required[0].kind='status';assert.equal(assessRequiredCI(x).requirements[0].state,'missing');
});
test('pending, failed, skipped, neutral and cancelled checks block',()=>{
 for(const conclusion of ['failure','skipped','neutral','cancelled',null]){const x=fixture();x.observation.checks[0].conclusion=conclusion;assert.equal(assessRequiredCI(x).state,'blocked');}
 const x=fixture();x.observation.checks[0].status='in_progress';assert.equal(assessRequiredCI(x).state,'blocked');
});
test('duplicate sources and check/status collisions are ambiguous',()=>{
 const x=fixture();x.observation.checks.push({...x.observation.checks[0],id:3});assert.equal(assessRequiredCI(x).requirements[0].state,'ambiguous');
 const y=fixture();y.observation.statuses.push({...y.observation.statuses[0],id:3,context:'CI'});assert.equal(assessRequiredCI(y).requirements[0].state,'ambiguous');
});
test('incomplete or stale policy and mismatched observations are unavailable',()=>{
 for(const patch of [{branchProtectionComplete:false},{rulesetsComplete:false},{effectiveRulesVerified:false},{required:[]},{observedAt:now-30001},{observedAt:now+1},{base:'other'}]){const x=fixture();Object.assign(x.policy,patch);assert.equal(assessRequiredCI(x).state,'unavailable');}
 for(const patch of [{complete:false},{policySha:head},{headSha:policySha},{observedAt:now-30001}]){const x=fixture();Object.assign(x.observation,patch);assert.equal(assessRequiredCI(x).state,'unavailable');}
});
test('wrong head, unknown app identity, future timestamp and duplicate records fail closed',()=>{
 for(const patch of [{headSha:policySha},{appId:null},{updatedAt:now+1}]){const x=fixture();Object.assign(x.observation.checks[0],patch);assert.equal(assessRequiredCI(x).state,'unavailable');}
 const x=fixture();x.observation.checks.push(x.observation.checks[0]);assert.equal(assessRequiredCI(x).state,'unavailable');
});
test('non-required failing check still blocks overall CI',()=>{
 const x=fixture();x.observation.checks.push({...x.observation.checks[0],id:3,name:'optional',conclusion:'failure'});const r=assessRequiredCI(x);assert.equal(r.checks.requiredChecksPassed,true);assert.equal(r.checks.state,'not-clear');assert.equal(r.state,'blocked');
});
