import test from 'node:test';
import assert from 'node:assert/strict';
import {ARS_ROLES} from '../worker/public/ars-roles.js';
import {qualifyAgentMessage,MAX_MESSAGE_BYTES} from '../worker/public/ars-messages.js';
const context={role:'discussion',repository:'owner/repo',planSha:'a'.repeat(40),taskId:'RA-ARS-04',principalId:'agent-a',implementerId:'agent-b',state:'assigned'};
const {state,...scope}=context;
const base={...scope,version:1,messageId:'msg-1',provenance:'synthetic-reference',output:'forum-proposal',body:'Hypothesis: compare reference measurements.'};
const checkDenied=r=>{assert.equal(r.referenceOnly,true);for(const k of ['authenticated','dispatchAuthorized','writeAuthorized','mergeAuthorized','spendAuthorized'])assert.equal(r[k],false);};
test('all six allowed output types qualify only as synthetic proposals',()=>{
 for(const role of ARS_ROLES)for(const output of role.outputs){
  const m={...base,role:role.id,output},r=qualifyAgentMessage(m,{...context,role:role.id});
  assert.equal(r.state,'reference-qualified');assert.deepEqual(r.message,m);assert.ok(Object.isFrozen(r.message));checkDenied(r);
  m.body='changed';assert.notEqual(r.message.body,m.body);
 }
});
test('wrong scope, revision, identity, assignment and forbidden output fail closed',()=>{
 for(const patch of [{repository:'other/repo'},{planSha:'b'.repeat(40)},{taskId:'other'},{principalId:'agent-c'},{implementerId:null},{role:'planning'},{state:'cancelled'}]){
  const r=qualifyAgentMessage(base,{...context,...patch});assert.equal(r.state,'blocked');assert.equal(r.message,undefined);checkDenied(r);
 }
 for(const patch of [{output:'merge'},{output:'dispatch'},{output:'policy-change'},{output:'plan-proposal'},{version:2},{provenance:'authenticated-agent'},{provenance:'owner-saved-draft'},{messageId:''},{repository:'../repo'}]){
  const r=qualifyAgentMessage({...base,...patch},context);assert.equal(r.state,'blocked');checkDenied(r);
 }
 const self={...base,role:'evaluation',output:'evaluation-report',implementerId:'agent-a'};
 assert.equal(qualifyAgentMessage(self,{...context,role:'evaluation',implementerId:'agent-a'}).state,'blocked');
});
test('strict own data fields and UTF-8 byte limit',()=>{
 let called=false;
 const bad=[null,[],{},Object.create(base),{...base,extra:true},{...base,[Symbol('extra')]:1},{...base,get body(){called=true;return 'x';}},{...base,body:'  '},{...base,body:'x'.repeat(MAX_MESSAGE_BYTES+1)},{...base,body:'å'.repeat(2049)},{...base,body:123}];
 for(const m of bad)assert.equal(qualifyAgentMessage(m,context).state,'blocked');
 assert.equal(called,false);
 for(const body of ['x'.repeat(MAX_MESSAGE_BYTES),'å'.repeat(2048)])assert.equal(qualifyAgentMessage({...base,body},context).state,'reference-qualified');
});
