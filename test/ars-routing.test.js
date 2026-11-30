import test from 'node:test';
import assert from 'node:assert/strict';
import {ARS_ROLES} from '../worker/public/ars-roles.js';
import {ARS_ROUTES,previewMessageRoute} from '../worker/public/ars-routing.js';
const scope={repository:'owner/repo',planSha:'a'.repeat(40),taskId:'RA-ARS-04'};
const identity={principalId:'agent-a',implementerId:'agent-b'};
const context={...scope,...identity,role:'discussion',state:'assigned'};
const base={...scope,...identity,role:'discussion',version:1,messageId:'msg-1',provenance:'synthetic-reference',output:'forum-proposal',body:'Compare measured evidence.'};
const expected={'forum-proposal':['planning'],'plan-proposal':['implementation','evaluation'],'implementation-proposal':['evaluation'],'evaluation-report':['planning'],'plan-feedback':['planning'],'defect-report':['planning']};
const noAuthority=r=>{
 assert.equal(r.referenceOnly,true);
 for(const key of ['authenticated','deliveryAuthorized','dispatchAuthorized','writeAuthorized','mergeAuthorized','spendAuthorized'])assert.equal(r[key],false);
};
test('all output and recipient role combinations match the explicit immutable route matrix',()=>{
 assert.deepEqual(ARS_ROUTES,expected);
 assert.ok(Object.isFrozen(ARS_ROUTES)&&Object.values(ARS_ROUTES).every(Object.isFrozen));
 for(const role of ARS_ROLES)for(const output of role.outputs)for(const recipient of ARS_ROLES){
  const m={...base,role:role.id,output},target={...scope,role:recipient.id};
  const r=previewMessageRoute(m,{...context,role:role.id},target);
  const allowed=expected[output].includes(recipient.id);
  assert.equal(r.state,allowed?'reference-routed':'blocked',output+' -> '+recipient.id);
  noAuthority(r);
  if(allowed){assert.deepEqual(r.message,m);assert.deepEqual(r.recipient,target);assert.ok(Object.isFrozen(r.message)&&Object.isFrozen(r.recipient));}
  else {assert.equal(r.message,undefined);assert.equal(r.recipient,undefined);}
 }
});
test('recipient is independently scoped to the same repository, task and pinned revision',()=>{
 const target={...scope,role:'planning'};
 for(const patch of [{repository:'other/repo'},{planSha:'b'.repeat(40)},{taskId:'other'},{role:'admin'},{role:'implementation'},{extra:true},{role:123}]){
  const r=previewMessageRoute(base,context,{...target,...patch});
  assert.equal(r.state,'blocked');assert.equal(r.message,undefined);noAuthority(r);
 }
 const r=previewMessageRoute(base,context,target);
 assert.equal(r.state,'reference-routed');
 target.repository='other/repo';assert.equal(r.recipient.repository,scope.repository);
});
test('routing cannot bypass envelope or sender qualification',()=>{
 const target={...scope,role:'planning'};
 for(const patch of [{output:'dispatch'},{output:'plan-proposal'},{provenance:'authenticated-agent'},{version:2},{repository:'other/repo'},{planSha:'b'.repeat(40)}]){
  const r=previewMessageRoute({...base,...patch},context,target);
  assert.equal(r.state,'blocked');noAuthority(r);
 }
 assert.equal(previewMessageRoute(base,{...context,state:'cancelled'},target).state,'blocked');
 const self={...base,role:'evaluation',output:'evaluation-report',implementerId:'agent-a'};
 assert.equal(previewMessageRoute(self,{...context,role:'evaluation',implementerId:'agent-a'},target).state,'blocked');
});
test('malformed recipient data and getters fail closed without reading getters',()=>{
 const target={...scope,role:'planning'};
 let accessed=false;
 for(const t of [null,undefined,{},[],Object.create(target),{...target,[Symbol('extra')]:1},{...target,get role(){accessed=true;return 'planning';}}]){
  const r=previewMessageRoute(base,context,t);assert.equal(r.state,'blocked');noAuthority(r);
 }
 assert.equal(accessed,false);
});
