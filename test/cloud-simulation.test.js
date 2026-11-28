import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,initCloudSimulation,clearCloudSimulation,SIM_INTERVAL} from '../worker/public/cloud-simulation.js';
test('virtual capacity failures then synthetic success',()=>{
 let s=simulate(null,'start');
 for(let i=1;i<=3;i++){
  s=simulate(s,'advance');assert.equal(s.attempts,i);assert.equal(s.phase,'running');assert.equal(s.elapsed,(i-1)*SIM_INTERVAL);
  s=simulate(s,'advance');assert.equal(s.phase,i===3?'succeeded':'waiting');
 }
 assert.equal(simulate(s,'advance'),s);
});
test('stop and duplicate start cannot advance active attempt',()=>{
 const s=simulate(null,'start');assert.equal(simulate(s,'start'),s);
 const r=simulate(s,'advance'),q=simulate(r,'stop');
 assert.equal(q.phase,'stopped');assert.equal(simulate(q,'advance'),q);
 assert.equal(simulate(q,'start').attempts,0);
});
test('UI simulation is scoped and resets on explicit lifecycle clear',()=>{
 const nodes=Object.fromEntries(['start','stop','advance','status'].map(k=>['cloud-sim-'+k,{}]));
 const prev=globalThis.document;globalThis.document={getElementById:id=>nodes[id]};
 let repo='owner/a',active=true;
 try{
  const ui=initCloudSimulation({repository:()=>repo,isActive:()=>active});
  const start=nodes['cloud-sim-start'],advance=nodes['cloud-sim-advance'],stop=nodes['cloud-sim-stop'],status=nodes['cloud-sim-status'];
  assert.equal(start.disabled,false);assert.equal(stop.disabled,true);
  start.onclick();advance.onclick();assert.match(status.textContent,/Attempt 1\/8/);
  repo='owner/b';clearCloudSimulation();assert.match(status.textContent,/idle/);assert.equal(advance.disabled,true);
  start.onclick();stop.onclick();assert.match(status.textContent,/stopped/);
  active=false;clearCloudSimulation();assert.equal(start.disabled,true);start.onclick();assert.match(status.textContent,/idle/);
  active=true;ui.refresh();assert.equal(start.disabled,false);
 }finally{clearCloudSimulation();if(prev===undefined)delete globalThis.document;else globalThis.document=prev;}
});
