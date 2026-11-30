import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ARS_ROLES} from '../worker/public/ars-roles.js';
import {allocationPool,initAllocation,renderAllocation,resetAllocation} from '../worker/public/ars-allocation-view.js';
test('allocation preview follows proposed Symphony pool and never invents capacity',()=>{
 assert.equal(allocationPool('auto'),3);
 for(let i=1;i<=10;i++)assert.equal(allocationPool(String(i)),i);
 for(const v of ['',null,undefined,3,'0','11','01','1.5'])assert.equal(allocationPool(v),null);
});
test('local sliders validate weights, react to pool changes and reset',()=>{
 const nodes=new Map();
 const original=globalThis.document;
 globalThis.document={getElementById:id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:''});return nodes.get(id);}};
 const $=globalThis.document.getElementById;
 try{
  $('symphony-agents').value='10';
  const p=initAllocation();
  assert.equal(p.totalSlots,10);
  assert.equal(p.dispatchAuthorized,false);
  assert.equal($('ars-allocation-total').textContent,'Total weight: 100% (required: 100%).');
  $('ars-weight-discussion').value='11';$('ars-weight-discussion').oninput();
  assert.match($('ars-allocation-status').textContent,/blocked/);
  for(const r of ARS_ROLES)assert.equal($('ars-slots-'+r.id).textContent,'—');
  assert.equal($('ars-allocation-rotation').textContent,'Rotation preview blocked.');
  $('ars-weight-planning').value='24';$('ars-weight-planning').oninput();
  assert.equal(renderAllocation().state,'reference-preview');
  $('symphony-agents').value='auto';
  const adaptive=renderAllocation();assert.equal(adaptive.totalSlots,3);assert.equal(adaptive.rotationRequired,true);
  assert.match($('ars-allocation-rotation').textContent,/Scientific Agents 33 · Planning Agents 72 · Implementation Agents 75 · Evaluation Agents 75 · Bug Hunting Agents 45/);
  assert.match($('ars-allocation-rotation').textContent,/No live scheduling/);
  assert.match($('ars-allocation-pool').textContent,/adaptive proposed ceiling/);
  $('ars-allocation-reset').onclick();
  for(const r of ARS_ROLES)assert.equal($('ars-weight-'+r.id).value,String(r.weight));
  assert.match($('ars-allocation-rotation').textContent,/Scientific Agents 30 · Planning Agents 75 · Implementation Agents 75 · Evaluation Agents 75 · Bug Hunting Agents 45/);
  $('symphony-agents').value='unknown';assert.equal(resetAllocation().state,'blocked');
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
test('Symphony contains all labelled sliders and resets local allocation on session reset',()=>{
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 const view=readFileSync(new URL('../worker/public/symphony-view.js',import.meta.url),'utf8');
 for(const r of ARS_ROLES){
  assert.ok(html.includes('for="ars-weight-'+r.id+'"'));
  assert.ok(html.includes('id="ars-weight-'+r.id+'" type="range" min="0" max="100" step="1"'));
 }
 assert.match(view,/export function resetSymphonySession\(\)\{[\s\S]*?resetAllocation\(\);/);
 assert.match(view,/symphony-agents'\)\.onchange=refreshSessionPreview/);
});
