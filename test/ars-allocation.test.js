import test from 'node:test';
import assert from 'node:assert/strict';
import {ARS_ALLOCATION_DEFAULTS as defaults,validateAllocation,previewAllocation,rebalanceAllocation,MAX_PREVIEW_SLOTS} from '../worker/public/ars-allocation.js';
test('five exact default weights and deterministic slot rounding',()=>{
 assert.deepEqual(defaults,{discussion:10,planning:25,implementation:25,evaluation:25,'bug-hunting':15});
 assert.deepEqual(previewAllocation(defaults,20).roles.map(r=>r.slots),[2,5,5,5,3]);
 assert.deepEqual(previewAllocation(defaults,1).roles.map(r=>r.slots),[0,1,0,0,0]);
 assert.equal(previewAllocation(defaults,1).rotationRequired,true);
 assert.equal(previewAllocation(defaults,20).rotationRequired,false);
});
test('all supported slot counts preserve totals and bounds without granting authority',()=>{
 const alternatives=[defaults,{discussion:100,planning:0,implementation:0,evaluation:0,'bug-hunting':0},{discussion:20,planning:20,implementation:20,evaluation:20,'bug-hunting':20},{discussion:1,planning:2,implementation:3,evaluation:4,'bug-hunting':90}];
 for(const weights of alternatives)for(let n=0;n<=MAX_PREVIEW_SLOTS;n++){
  const p=previewAllocation(weights,n);
  assert.equal(p.state,'reference-preview');assert.equal(p.roles.reduce((a,r)=>a+r.slots,0),n);
  assert.deepEqual(p,previewAllocation(weights,n));
  for(const r of p.roles){assert.ok(r.slots>=Math.floor(r.weight*n/100));assert.ok(r.slots<=Math.ceil(r.weight*n/100));if(!r.weight)assert.equal(r.slots,0);}
  for(const key of ['dispatchAuthorized','spendAuthorized','writeAuthorized','mergeAuthorized'])assert.equal(p[key],false);
  for(const key of ['tokens','computeTime','cost'])assert.equal(p[key],null);
 }
});
test('malformed weights and slot counts fail closed without invoking accessors',()=>{
 let called=false;
 const bad=[null,[],{...defaults,other:0},{...defaults,discussion:11},{...defaults,discussion:'10'},{...defaults,discussion:-1,planning:36},{...defaults,discussion:10.5,planning:24.5},{...defaults,[Symbol('extra')]:0},{...defaults,get discussion(){called=true;return 10;}}];
 for(const w of bad){assert.equal(validateAllocation(w),null);assert.equal(previewAllocation(w,10).state,'blocked');}
 assert.equal(called,false);
 for(const slots of [-1,101,1.5,'10',NaN,Infinity,null])assert.equal(previewAllocation(defaults,slots).state,'blocked');
 const input={...defaults};const v=validateAllocation(input);input.discussion=0;assert.equal(v.discussion,10);assert.ok(Object.isFrozen(v));
});

test('rebalance keeps edited role exact and all five integer weights summing to 100',()=>{
 const scenarios=[defaults,{discussion:100,planning:0,implementation:0,evaluation:0,'bug-hunting':0},{discussion:0,planning:1,implementation:1,evaluation:1,'bug-hunting':97}];
 for(const start of scenarios)for(const role of Object.keys(defaults))for(let v=0;v<=100;v++){
  const result=rebalanceAllocation(start,role,v);
  assert.equal(result[role],v);
  assert.ok(validateAllocation(result));
  assert.deepEqual(result,rebalanceAllocation(start,role,v));
 }
 assert.deepEqual(rebalanceAllocation(defaults,'discussion',40),{discussion:40,planning:17,implementation:17,evaluation:16,'bug-hunting':10});
 const max=rebalanceAllocation(defaults,'discussion',100);
 assert.deepEqual(rebalanceAllocation(max,'discussion',0),{discussion:0,planning:25,implementation:25,evaluation:25,'bug-hunting':25});
 for(const v of [-1,101,NaN,'20',1.5,null])assert.equal(rebalanceAllocation(defaults,'discussion',v),null);
 assert.equal(rebalanceAllocation(defaults,'unknown',20),null);
 assert.equal(rebalanceAllocation({},'discussion',20),null);
});
