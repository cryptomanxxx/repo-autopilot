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
  $('ars-weight-discussion').value='40';$('ars-weight-discussion').oninput();
  assert.deepEqual(ARS_ROLES.map(r=>Number($('ars-weight-'+r.id).value)),[40,17,17,16,10]);
  assert.match($('ars-allocation-total').textContent,/100%/);
  assert.equal(renderAllocation().state,'reference-preview');
  $('symphony-agents').value='auto';
  const adaptive=renderAllocation();assert.equal(adaptive.totalSlots,3);assert.equal(adaptive.rotationRequired,true);
  assert.match($('ars-allocation-rotation').textContent,/Scientific Agents 120 · Planning Agents 51 · Implementation Agents 51 · Evaluation Agents 48 · Bug Hunting Agents 30/);
  assert.match($('ars-allocation-rotation').textContent,/No live scheduling/);
  assert.match($('ars-allocation-pool').textContent,/adaptive proposed ceiling/);
  $('ars-weight-discussion').value='100';$('ars-weight-discussion').oninput();
  assert.deepEqual(ARS_ROLES.map(r=>Number($('ars-weight-'+r.id).value)),[100,0,0,0,0]);
  $('ars-weight-discussion').value='0';$('ars-weight-discussion').oninput();
  assert.deepEqual(ARS_ROLES.map(r=>Number($('ars-weight-'+r.id).value)),[0,25,25,25,25]);
  $('ars-weight-discussion').value='invalid';$('ars-weight-discussion').oninput();
  assert.equal($('ars-weight-discussion').value,'0');
  // Defensive validation still blocks a corrupted DOM outside the normal input path.
  $('ars-weight-discussion').value='1';
  assert.equal(renderAllocation().state,'blocked');
  assert.equal($('ars-allocation-rotation').textContent,'Rotation preview blocked.');
  $('ars-allocation-reset').onclick();
  for(const r of ARS_ROLES)assert.equal($('ars-weight-'+r.id).value,String(r.weight));
  assert.match($('ars-allocation-rotation').textContent,/Scientific Agents 30 · Planning Agents 75 · Implementation Agents 75 · Evaluation Agents 75 · Bug Hunting Agents 45/);
  $('symphony-agents').value='unknown';assert.equal(resetAllocation().state,'blocked');
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
test('Agents contains all labelled sliders and shares the Symphony pool',()=>{
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 const view=readFileSync(new URL('../worker/public/symphony-view.js',import.meta.url),'utf8');
 const agents=html.split('<section id="research-panel-agents"')[1].split('</section>')[0];
 const symphony=html.split('<section id="research-panel-symphony"')[1].split('</section>')[0];
 assert.ok(!symphony.includes('ars-allocation-title'));
 for(const r of ARS_ROLES){
  assert.ok(agents.includes('for="ars-weight-'+r.id+'"'));
  assert.ok(agents.includes('id="ars-weight-'+r.id+'" type="range" min="0" max="100" step="1"'));
 }
 assert.match(view,/if\(!preserveAllocation\)resetAllocation\(\)/);
 assert.match(view,/symphony-agents'\)\.onchange=refreshSessionPreview/);
});
