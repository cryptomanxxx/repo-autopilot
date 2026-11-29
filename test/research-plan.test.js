import test from 'node:test';
import assert from 'node:assert/strict';
import {researchPlanModel,renderResearchPlan} from '../worker/public/research-plan.js';
import {validateResearchManifest,readResearchPlan} from '../worker/src/research-plan.js';
const repository='owner/repo',sha='a'.repeat(40);
const manifest={version:1,groups:[{title:'Track',source:'docs/plan.md',items:[{id:'one',label:'Reference implementation',pr:100},{id:'two',label:'Future work',pr:null}]}]};
function client(pull,body=manifest){const bytes=new TextEncoder().encode(JSON.stringify(body));return {head:async()=>({branch:'main',sha}),api:async path=>path.startsWith('contents/')?{type:'file',encoding:'base64',size:bytes.length,content:btoa(String.fromCharCode(...bytes))}:pull};}
const merged={number:100,base:{ref:'main',repo:{full_name:repository}},merged:true,state:'closed',merged_at:'2026-11-29T00:00:00Z'};
test('exact historical merged PR on selected default branch is verified',async()=>{const r=await readResearchPlan(client(merged),repository);assert.equal(r.groups[0].items[0].state,'merged');assert.equal(r.groups[0].items[1].state,'unmapped');assert.equal(researchPlanModel('other/repo',r),null);});
test('wrong branch, repository and unmerged PR cannot earn a check',async()=>{for(const patch of [{base:{ref:'other',repo:{full_name:repository}}},{base:{ref:'main',repo:{full_name:'other/repo'}}},{merged:false},{merged_at:null}])assert.equal((await readResearchPlan(client({...merged,...patch}),repository)).groups[0].items[0].state,'unverified');});
test('manifest rejects duplicate IDs and unsafe source path',()=>{assert.throws(()=>validateResearchManifest({version:1,groups:[{...manifest.groups[0],source:'../secret.md'}]}));assert.throws(()=>validateResearchManifest({version:1,groups:[{...manifest.groups[0],items:[manifest.groups[0].items[0],manifest.groups[0].items[0]]}]}));});
test('missing manifest is explicit',async()=>{const c=client(merged);c.api=async()=>{throw Object.assign(new Error('missing'),{status:404});};assert.equal((await readResearchPlan(c,repository)).state,'missing');});

function fakeNode(tag){
 return {tag,children:[],dataset:{},attrs:{},textContent:'',append(...nodes){this.children.push(...nodes);},prepend(node){this.children.unshift(node);},replaceChildren(...nodes){this.children=nodes;},setAttribute(k,v){this.attrs[k]=v;}};
}
function descendants(node){return [node,...node.children.flatMap(descendants)];}
test('graph renders every milestone, exposes evidence and preserves list alternative',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const snapshot=await readResearchPlan(client(merged),repository),container=fakeNode('div'),status=fakeNode('p');
  renderResearchPlan({repository,snapshot,container,status});
  const nodes=descendants(container).filter(n=>n.className==='rp-node');
  assert.equal(nodes.length,2);assert.equal(nodes[0].dataset.state,'merged');assert.equal(nodes[1].dataset.state,'unmapped');
  nodes[0].onclick();assert.equal(nodes[0].attrs['aria-pressed'],'true');
  assert.ok(descendants(container).some(n=>n.href==='https://github.com/owner/repo/pull/100'));
  descendants(container).find(n=>n.tag==='button'&&n.textContent==='List').onclick();
  assert.equal(descendants(container).filter(n=>n.tag==='li').length,2);
  renderResearchPlan({repository:'other/repo',snapshot,container,status});
  assert.equal(container.children.length,0);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
test('refreshed evidence updates graph status; identical snapshot preserves DOM',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const snapshot=await readResearchPlan(client(merged),repository),container=fakeNode('div'),status=fakeNode('p');
  renderResearchPlan({repository,snapshot,container,status});const first=container.children[0];
  renderResearchPlan({repository,snapshot,container,status});assert.equal(container.children[0],first);
  const updated=await readResearchPlan(client({...merged,merged:false}),repository);
  renderResearchPlan({repository,snapshot:updated,container,status});
  assert.equal(descendants(container).filter(n=>n.className==='rp-node')[0].dataset.state,'unverified');
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
