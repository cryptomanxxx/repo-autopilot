import test from 'node:test';
import assert from 'node:assert/strict';
import {ARS_ROLES,ARS_DEFAULT_WEIGHTS,classifyRoleProposal,qualifyRoleProposal} from '../worker/public/ars-roles.js';
const base={repository:'owner/repo',planSha:'a'.repeat(40),taskId:'RA-ARS-01',principalId:'agent-a',implementerId:'agent-b'};
const outputs=['forum-proposal','plan-proposal','implementation-proposal','evaluation-report','plan-feedback','defect-report','merge','dispatch','policy-change','spend','direct-write','self-approval'];
test('five immutable roles preserve operator default resource weights',()=>{
 assert.deepEqual(ARS_DEFAULT_WEIGHTS,{discussion:10,planning:25,implementation:25,evaluation:25,'bug-hunting':15});
 assert.equal(Object.values(ARS_DEFAULT_WEIGHTS).reduce((a,b)=>a+b,0),100);
 assert.ok(Object.isFrozen(ARS_ROLES)&&Object.isFrozen(ARS_DEFAULT_WEIGHTS));
 assert.ok(ARS_ROLES.every(r=>Object.isFrozen(r)&&Object.isFrozen(r.outputs)));
});
test('all role/output combinations fail closed except their reference proposal types',()=>{
 const allowed={discussion:['forum-proposal'],planning:['plan-proposal'],implementation:['implementation-proposal'],evaluation:['evaluation-report','plan-feedback'],'bug-hunting':['defect-report']};
 for(const [role,permitted] of Object.entries(allowed))for(const output of outputs){
  const r=classifyRoleProposal({...base,role,output});
  assert.equal(r.state,permitted.includes(output)?'reference-eligible':'blocked',role+' '+output);
  assert.equal(r.referenceOnly,true);
  for(const key of ['dispatchAuthorized','writeAuthorized','mergeAuthorized','spendAuthorized'])assert.equal(r[key],false);
 }
});
test('evaluation requires distinct declared implementer; unknown roles and malformed metadata rejected',()=>{
 const e={...base,role:'evaluation',output:'evaluation-report'};
 for(const patch of [{implementerId:null},{implementerId:'agent-a'},{role:'admin'},{repository:'invalid'},{planSha:'bad'},{taskId:''},{principalId:123},{output:'policy-change'},{extra:true}]){
  assert.equal(classifyRoleProposal({...e,...patch}).state,'blocked');
 }
 assert.equal(classifyRoleProposal(e).state,'reference-eligible');
 const {role,...missing}=e;assert.equal(classifyRoleProposal(missing).state,'blocked');
 let accessed=false;const getter={...e,get role(){accessed=true;return 'evaluation';}};
 assert.equal(classifyRoleProposal(getter).state,'blocked');assert.equal(accessed,false);
 assert.equal(classifyRoleProposal({...e,[Symbol('extra')]:1}).state,'blocked');
});

test('trusted task context fences all declared scope and role fields',()=>{
 const proposal={...base,role:'evaluation',output:'evaluation-report'};
 const {output,...scope}=proposal,context={...scope,state:'assigned'};
 const ok=qualifyRoleProposal(proposal,context);
 assert.equal(ok.state,'reference-eligible');assert.equal(ok.reason,'trusted-context-match');
 for(const patch of [{role:'planning'},{repository:'other/repo'},{planSha:'b'.repeat(40)},{taskId:'other'},{principalId:'agent-c'},{implementerId:'agent-c'},{state:'cancelled'},{state:'completed'},{state:'pending'},{extra:true}]){
  const r=qualifyRoleProposal(proposal,{...context,...patch});assert.equal(r.state,'blocked',JSON.stringify(patch));
 }
 for(const patch of [{principalId:'agent-b',implementerId:'agent-c'},{implementerId:'agent-c'},{role:'planning',output:'plan-proposal'},{output:'merge'},{output:'policy-change'}])assert.equal(qualifyRoleProposal({...proposal,...patch},context).state,'blocked');
 const self={...proposal,implementerId:proposal.principalId};
 assert.equal(qualifyRoleProposal(self,{...context,implementerId:proposal.principalId}).state,'blocked');
 for(const ctx of [null,undefined,{},Object.create(context),{...context,[Symbol('extra')]:1}]){
  assert.equal(qualifyRoleProposal(proposal,ctx).state,'blocked');
 }
 let accessed=false;
 assert.equal(qualifyRoleProposal(proposal,{...context,get role(){accessed=true;return 'evaluation';}}).state,'blocked');assert.equal(accessed,false);
 for(const role of ARS_ROLES)for(const output of role.outputs){
  const p={...base,role:role.id,output}, {output:ignored,...s}=p;
  const r=qualifyRoleProposal(p,{...s,state:'assigned'});
  assert.equal(r.state,'reference-eligible');
  for(const key of ['dispatchAuthorized','writeAuthorized','mergeAuthorized','spendAuthorized'])assert.equal(r[key],false);
 }
});
