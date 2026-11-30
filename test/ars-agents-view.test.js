import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {agentCatalogue,renderAgents} from '../worker/public/ars-agents-view.js';
import {ARS_ROLES} from '../worker/public/ars-roles.js';
test('agent catalogue reflects shared role definitions, not actual agent identities',()=>{
 const model=agentCatalogue();
 assert.equal(model.roles.length,5);
 assert.equal(model.roles[0].label,'Scientific Agents');
 assert.equal(model.registeredAgents,null);assert.equal(model.activeAgents,null);
 assert.equal(model.referenceOnly,true);assert.equal(model.liveConnected,false);
 for(const key of ['dispatchAuthorized','writeAuthorized','mergeAuthorized','spendAuthorized'])assert.equal(model[key],false);
 for(const [i,r] of model.roles.entries()){
  assert.equal(r.id,ARS_ROLES[i].id);assert.equal(r.defaultWeight,ARS_ROLES[i].weight);
  assert.deepEqual(r.proposedOutputs,ARS_ROLES[i].outputs);
 }
 model.roles[0].proposedOutputs.push('invalid');
 assert.deepEqual(agentCatalogue().roles[0].proposedOutputs,['forum-proposal']);
});
test('render catalogue uses text content and replaces prior view',()=>{
 const node=()=>({children:[],textContent:'',append(...n){this.children.push(...n);},replaceChildren(){this.children=[];}});
 const original=globalThis.document;globalThis.document={createElement:node};
 try{const container=node();renderAgents(container);renderAgents(container);
 assert.equal(container.children.length,1);assert.equal(container.children[0].children.length,5);
 assert.equal(container.children[0].children[0].children[0].textContent,'Scientific Agents');
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
test('Agents panel explicitly separates reference definitions and unknown live status',()=>{
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 const panel=html.split('<section id="research-panel-agents"')[1].split('</section>')[0];
 assert.match(panel,/REFERENCE ONLY/);assert.match(panel,/Registered agents<\/span><strong>Unknown/);
 assert.match(panel,/Active agents<\/span><strong>Unknown/);
 assert.match(panel,/id="ars-agent-catalogue"/);
 assert.match(panel,/id="ars-allocation-reset"/);
 assert.equal((panel.match(/<button\b/g)||[]).length,1);
});
