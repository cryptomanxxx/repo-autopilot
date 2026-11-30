import test from 'node:test';
import assert from 'node:assert/strict';
import {previewRotation,ROTATION_ROUNDS} from '../worker/public/ars-rotation.js';
import {ARS_ALLOCATION_DEFAULTS as defaults} from '../worker/public/ars-allocation.js';
test('weighted rotation gives each positive role its exact share over a full hypothetical cycle',()=>{
 const scenarios=[defaults,{discussion:1,planning:2,implementation:3,evaluation:4,'bug-hunting':90},{discussion:100,planning:0,implementation:0,evaluation:0,'bug-hunting':0},{discussion:20,planning:20,implementation:20,evaluation:20,'bug-hunting':20}];
 for(const weights of scenarios)for(const pool of [0,1,2,3,4,5,10,100]){
  const p=previewRotation(weights,pool);
  assert.equal(p.state,'reference-preview');assert.equal(p.rounds.length,ROTATION_ROUNDS);
  assert.equal(p.totalSlots,100*pool);
  for(const round of p.rounds){assert.equal(Object.values(round).reduce((a,b)=>a+b,0),pool);for(const n of Object.values(round))assert.ok(Number.isInteger(n)&&n>=0);}
  for(const r of p.roles){assert.equal(r.total,weights[r.id]*pool);assert.equal(r.total,p.rounds.reduce((n,x)=>n+x[r.id],0));}
  assert.deepEqual(p,previewRotation(weights,pool));
  for(const k of ['dispatchAuthorized','spendAuthorized','writeAuthorized','mergeAuthorized'])assert.equal(p[k],false);
  for(const k of ['tokens','computeTime','cost'])assert.equal(p[k],null);
 }
});
test('one slot rotates all five default roles, including Scientific Agents',()=>{
 const p=previewRotation(defaults,1);
 for(const r of p.roles)assert.ok(p.rounds.slice(0,20).some(round=>round[r.id]>0));
 assert.deepEqual(p.roles.map(r=>r.total),[10,25,25,25,15]);
});
test('invalid inputs never yield a schedule',()=>{
 for(const pool of [-1,101,NaN,'1',null,1.5])assert.equal(previewRotation(defaults,pool).state,'blocked');
 const p=previewRotation({...defaults,discussion:0},1);
 assert.equal(p.state,'blocked');assert.equal(p.rounds,undefined);assert.equal(p.dispatchAuthorized,false);
});
