import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {researchPlanModel,renderResearchPlan,filterResearchGroups,researchBoardColumns} from '../worker/public/research-plan.js';
import {validateResearchManifest,readResearchPlan,assessResearchDependencies,HOME_PLAN_READ_LIMIT,DEFAULT_PLAN_READ_LIMIT,MAX_MANIFEST_PR_REFERENCES} from '../worker/src/research-plan.js';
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

test('network uses bounded zoom and lays out every milestone without overlapping nodes',async()=>{
 const {networkLayout,clampNetworkZoom}=await import('../worker/public/research-network.js');
 const groups=Array.from({length:6},(_,g)=>({title:'Track '+g,items:Array.from({length:20},(_,i)=>({id:g+'-'+i}))}));
 const layout=networkLayout(groups);
 assert.equal(layout.nodes.length,127);assert.equal(layout.edges.length,126);
 for(const n of layout.nodes){assert.ok(n.x>=0&&n.y>=0&&n.x+n.width<=layout.width&&n.y+n.height<=layout.height);}
 for(let i=0;i<layout.nodes.length;i++)for(let j=i+1;j<layout.nodes.length;j++){
  const a=layout.nodes[i],b=layout.nodes[j];
  assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
 }
 assert.equal(clampNetworkZoom(0),.5);assert.equal(clampNetworkZoom(5),1.75);assert.equal(clampNetworkZoom(NaN),1);
});
test('network navigation exposes all evidence nodes and zoom controls',async()=>{
 const original=globalThis.document;
 function node(tag){const n=fakeNode(tag);n.style={};n.scrollLeft=0;n.scrollTop=0;n.classList={add(c){n.className=(n.className||'')+' '+c;}};return n;}
 globalThis.document={createElement:node,createElementNS:(_ns,tag)=>node(tag)};
 try{
  const snapshot=await readResearchPlan(client(merged),repository),container=node('div'),status=node('p');
  renderResearchPlan({repository,snapshot,container,status});
  descendants(container).find(n=>n.tag==='button'&&n.textContent==='Network').onclick();
  const nodes=descendants(container).filter(n=>n.className?.includes('rp-network-position')&&n.className?.includes('rp-node-card'));
  assert.equal(nodes.length,2);nodes[0].children.find(n=>n.tag==='button').onclick();
  assert.ok(descendants(container).some(n=>n.href==='https://github.com/owner/repo/pull/100'));
  descendants(container).find(n=>n.attrs['aria-label']==='Zoom in').onclick();
  assert.ok(descendants(container).some(n=>n.textContent==='125%'));
  descendants(container).find(n=>n.textContent==='Reset view').onclick();
  assert.ok(descendants(container).some(n=>n.textContent==='100%'));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('research filters combine track, evidence status and case-insensitive ID, text or PR search without mutation',()=>{
 const groups=[{title:'Track A',items:[{id:'A-1',label:'Optical memory',pr:100,state:'merged'},{id:'A-2',label:'Pending test',pr:null,state:'unmapped'}]},{title:'Track B',items:[{id:'B-1',label:'Optical memory',pr:200,state:'open'}]}];
 const before=JSON.stringify(groups);
 const ids=opts=>filterResearchGroups(groups,opts).flatMap(g=>g.items.map(i=>i.id));
 assert.deepEqual(ids({query:' OPTICAL '}),['A-1','B-1']);
 assert.deepEqual(ids({query:'pr #100',track:'Track A',state:'merged'}),['A-1']);
 assert.deepEqual(ids({query:'memory',state:'open'}),['B-1']);
 assert.deepEqual(ids({query:'a-2'}),['A-2']);
 assert.deepEqual(ids({track:'Track B',state:'merged'}),[]);
 assert.deepEqual(ids({query:'no match'}),[]);
 assert.equal(JSON.stringify(groups),before);
});
test('filters update graph and list, clear hidden selection, and reset across repositories',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const snapshot=await readResearchPlan(client(merged),repository),container=fakeNode('div'),status=fakeNode('p');
  renderResearchPlan({repository,snapshot,container,status});
  descendants(container).find(n=>n.className==='rp-node').onclick();
  const search=descendants(container).find(n=>n.type==='search');
  search.value='Future';search.oninput();
  assert.equal(descendants(container).filter(n=>n.className==='rp-node').length,1);
  assert.ok(!descendants(container).some(n=>n.href==='https://github.com/owner/repo/pull/100'));
  descendants(container).find(n=>n.textContent==='List'&&n.tag==='button').onclick();
  assert.equal(descendants(container).filter(n=>n.tag==='li').length,1);
  search.value='none';search.oninput();
  assert.ok(descendants(container).some(n=>n.textContent.startsWith('No milestones match')));
  descendants(container).find(n=>n.textContent==='Clear filters'&&n.tag==='button').onclick();
  assert.equal(descendants(container).filter(n=>n.tag==='li').length,2);
  search.value='Future';search.oninput();
  renderResearchPlan({repository:'other/repo',snapshot:{...snapshot,repository:'other/repo'},container,status});
  assert.equal(descendants(container).find(n=>n.type==='search').value,'');
  assert.equal(descendants(container).filter(n=>n.className==='rp-node').length,2);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('board assigns each visible milestone exactly once by evidence status',()=>{
 const groups=[{title:'Track A',items:['merged','open','unverified','unmapped','unexpected'].map((state,i)=>({id:String(i),state,pr:null}))}];
 const before=JSON.stringify(groups);
 const columns=researchBoardColumns(groups);
 assert.deepEqual(columns.map(c=>c.state),['unmapped','partial','open','unverified','merged']);
 assert.deepEqual(columns.map(c=>c.items.map(e=>e.item.id)),[['3'],[],['1'],['2','4'],['0']]);
 assert.equal(JSON.stringify(groups),before);
 assert.equal(researchBoardColumns(filterResearchGroups(groups,{state:'merged'})).flatMap(c=>c.items).length,1);
});
test('board shares filters and evidence inspector, with empty columns and refresh updates',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const snapshot=await readResearchPlan(client(merged),repository),container=fakeNode('div'),status=fakeNode('p');
  renderResearchPlan({repository,snapshot,container,status});
  descendants(container).find(n=>n.tag==='button'&&n.textContent==='Board').onclick();
  const columns=()=>descendants(container).filter(n=>n.className==='rp-board-column');
  const cards=()=>descendants(container).filter(n=>n.className==='rp-node rp-board-card');
  assert.equal(columns().length,5);assert.equal(cards().length,2);
  assert.equal(columns().filter(n=>descendants(n).some(e=>e.textContent==='No matching milestones')).length,3);
  cards().find(n=>n.dataset.state==='merged').onclick();
  assert.ok(descendants(container).some(n=>n.href==='https://github.com/owner/repo/pull/100'));
  const search=descendants(container).find(n=>n.type==='search');search.value='Future';search.oninput();
  assert.equal(cards().length,1);assert.equal(cards()[0].dataset.state,'unmapped');
  assert.ok(!descendants(container).some(n=>n.href==='https://github.com/owner/repo/pull/100'));
  descendants(container).find(n=>n.tag==='button'&&n.textContent==='Clear filters').onclick();
  const updated=await readResearchPlan(client({...merged,merged:false}),repository);
  renderResearchPlan({repository,snapshot:updated,container,status});
  assert.equal(cards().length,2);assert.ok(cards().some(n=>n.dataset.state==='unverified'));
  assert.ok(!cards().some(n=>n.dataset.state==='merged'));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

function dependencyManifest(a,b){
 return {version:1,groups:[{title:'A',source:'a.md',items:[{id:'one',label:'First',pr:100,...a}]},{title:'B',source:'b.md',items:[{id:'two',label:'Second',pr:null,...b}]}]};
}
test('dependency schema rejects unknown, self, duplicate, malformed and circular references across tracks',()=>{
 for(const [a,b] of [[{dependsOn:['missing']},{}],[{dependsOn:['one']},{}],[{dependsOn:['two','two']},{}],[{dependsOn:null},{}],[{dependsOn:'two'},{}],[{dependsOn:['two']},{dependsOn:['one']}]]){
  assert.throws(()=>validateResearchManifest(dependencyManifest(a,b)));
 }
 assert.equal(validateResearchManifest(dependencyManifest({},{}))[0].items[0].dependsOn,null);
});
test('dependency assessment distinguishes undeclared, waiting and verified merge prerequisites',async()=>{
 const get=async(a,b,p=merged)=>(await readResearchPlan(client(p,dependencyManifest(a,b)),repository)).groups[1].items[0];
 assert.equal((await get({},{})).dependencyState,'unknown');
 assert.equal((await get({},{dependsOn:['one']})).dependencyState,'unknown');
 assert.equal((await get({dependsOn:[]},{dependsOn:['one']})).dependencyState,'merge-prerequisites-met');
 const waiting=await get({dependsOn:[]},{dependsOn:['one']},{...merged,merged:false});
 assert.equal(waiting.dependencyState,'waiting');assert.deepEqual(waiting.waitingFor,['one']);
});
test('merged intermediate cannot conceal missing transitive merge evidence',()=>{
 const groups=[{title:'Track',items:[{id:'a',dependsOn:[],state:'unmapped'},{id:'b',dependsOn:['a'],state:'merged'},{id:'c',dependsOn:['b'],state:'unmapped'}]}];
 const result=assessResearchDependencies(groups)[0].items[2];
 assert.equal(result.dependencyState,'waiting');assert.deepEqual(result.waitingFor,['a']);
});
test('dependency inspector retains prerequisite evidence when filtered out of the visible track',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const snapshot=await readResearchPlan(client(merged,dependencyManifest({dependsOn:[]},{dependsOn:['one']})),repository),container=fakeNode('div'),status=fakeNode('p');
  renderResearchPlan({repository,snapshot,container,status});
  const search=descendants(container).find(n=>n.type==='search');search.value='Second';search.oninput();
  descendants(container).find(n=>n.className==='rp-node').onclick();
  assert.ok(descendants(container).some(n=>n.textContent==='Declared merge prerequisites met'));
  assert.ok(descendants(container).some(n=>n.textContent==='one — ✓ Merged implementation'));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('network dependency overlay uses only declared directed links and counts filtered endpoints',async()=>{
 const {networkDependencyEdges,networkLayout,dependencyRoute}=await import('../worker/public/research-network.js');
 const groups=[{title:'A',items:[{id:'one',state:'merged',dependsOn:[]},{id:'two',state:'unmapped',dependsOn:['one']}]},{title:'B',items:[{id:'three',state:'unmapped',dependsOn:['two']},{id:'four',state:'unmapped',dependsOn:null}]}];
 assert.deepEqual(networkDependencyEdges(groups),{edges:[{from:'one',to:'two',state:'merged'},{from:'two',to:'three',state:'pending'}],hidden:0});
 assert.deepEqual(networkDependencyEdges([groups[1]],groups),{edges:[],hidden:1});
 assert.deepEqual(networkDependencyEdges([{...groups[0],items:[groups[0].items[0]]}],groups),{edges:[],hidden:1});
 const layout=networkLayout(groups),positions=new Map(layout.nodes.filter(n=>n.kind==='milestone').map(n=>[n.id,n]));
 const r=dependencyRoute(positions.get('one'),positions.get('two'));
 assert.equal(r.tx,positions.get('two').x+108);assert.equal(r.ty,positions.get('two').y);assert.ok(r.d.endsWith('V'+r.ty));
});
test('network renders and toggles prerequisite arrows and reports hidden links after filtering',async()=>{
 const original=globalThis.document;
 function node(tag){const n=fakeNode(tag);n.style={};n.scrollLeft=0;n.scrollTop=0;n.getAttribute=k=>n.attrs[k];n.classList={add(c){n.className=(n.className||'')+' '+c;}};return n;}
 globalThis.document={createElement:node,createElementNS:(_ns,tag)=>node(tag)};
 try{
  const snapshot=await readResearchPlan(client(merged,dependencyManifest({dependsOn:[]},{dependsOn:['one']})),repository),container=node('div'),status=node('p');
  renderResearchPlan({repository,snapshot,container,status});
  descendants(container).find(n=>n.tag==='button'&&n.textContent==='Network').onclick();
  const edge=descendants(container).find(n=>n.attrs.class==='rp-dependency-edge');
  assert.equal(edge.attrs['data-from'],'one');assert.equal(edge.attrs['data-to'],'two');assert.equal(edge.attrs['data-state'],'merged');
  const toggle=descendants(container).find(n=>n.textContent==='Hide dependencies');
  toggle.onclick();assert.equal(descendants(container).find(n=>n.attrs.class==='rp-dependency-overlay').attrs.display,'none');
  toggle.onclick();assert.equal(toggle.attrs['aria-pressed'],'true');
  const search=descendants(container).find(n=>n.type==='search');search.value='Second';search.oninput();
  assert.ok(!descendants(container).some(n=>n.attrs.class==='rp-dependency-edge'));
  assert.ok(descendants(container).some(n=>n.textContent.includes('1 additional links touch hidden milestones')));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('graph and network show separate direct PR links below mapped milestone buttons',async()=>{
 const original=globalThis.document;
 function node(tag){const n=fakeNode(tag);n.style={};n.scrollLeft=0;n.scrollTop=0;n.getAttribute=k=>n.attrs[k];n.classList={add(c){n.className=(n.className||'')+' '+c;}};return n;}
 globalThis.document={createElement:node,createElementNS:(_ns,tag)=>node(tag)};
 try{
  const snapshot=await readResearchPlan(client(merged),repository),container=node('div'),status=node('p');
  renderResearchPlan({repository,snapshot,container,status});
  for(const mode of ['Graph','Network']){
   descendants(container).find(n=>n.tag==='button'&&n.textContent===mode).onclick();
   const cards=descendants(container).filter(n=>n.className?.split(' ').includes('rp-node-card'));
   assert.equal(cards.length,2);
   const mapped=cards.find(n=>n.dataset.state==='merged'),unmapped=cards.find(n=>n.dataset.state==='unmapped');
   assert.equal(mapped.children[0].tag,'button');
   const a=mapped.children[1];assert.equal(a.tag,'a');assert.equal(a.textContent,'PR #100');assert.equal(a.href,'https://github.com/owner/repo/pull/100');assert.equal(a.target,'_blank');assert.equal(a.rel,'noopener noreferrer');
   assert.equal(unmapped.children[1].textContent,'No PR assigned');assert.ok(!descendants(unmapped).some(n=>n.tag==='a'));
   mapped.children[0].onclick();assert.equal(mapped.children[0].attrs['aria-pressed'],'true');
   assert.ok(descendants(container).some(n=>n.textContent==='View PR #100'));
  }
  renderResearchPlan({repository,snapshot:await readResearchPlan(client({...merged,merged:false}),repository),container,status});
  assert.ok(descendants(container).some(n=>n.className==='rp-node-pr'&&n.href==='https://github.com/owner/repo/pull/100'));
  assert.ok(!descendants(container).some(n=>n.className?.split(' ').includes('rp-node-card')&&n.dataset.state==='merged'));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('partial progress is independently verified and never satisfies a dependency',async()=>{
 const body=dependencyManifest({pr:null,progressPrs:[100,101],dependsOn:[]},{dependsOn:['one']});
 const c=client(merged,body),original=c.api;
 c.api=async path=>path==='pulls/101'?{...merged,number:101,state:'open',merged:false}:original(path);
 const result=await readResearchPlan(c,repository),first=result.groups[0].items[0],second=result.groups[1].items[0];
 assert.equal(first.state,'partial');assert.deepEqual(first.progressEvidence,[{pr:100,state:'merged'},{pr:101,state:'open'}]);
 assert.equal(second.dependencyState,'waiting');assert.deepEqual(second.waitingFor,['one']);
 assert.equal(filterResearchGroups(result.groups,{query:'PR #101'})[0].items[0].id,'one');
});
test('unverified progress is not partial evidence and completion mapping remains independent',async()=>{
 const body=dependencyManifest({pr:null,progressPrs:[101]},{});
 assert.equal((await readResearchPlan(client(merged,body),repository)).groups[0].items[0].state,'unverified');
 const completed=dependencyManifest({progressPrs:[101]},{});
 assert.equal((await readResearchPlan(client(merged,completed),repository)).groups[0].items[0].state,'merged');
});
test('progress references are bounded and cannot duplicate completion or each other',()=>{
 for(const progressPrs of [[100],[101,101],null,['101'],Array.from({length:MAX_MANIFEST_PR_REFERENCES+1},(_,i)=>101+i)])assert.throws(()=>validateResearchManifest(dependencyManifest({progressPrs},{})));
 const body={version:1,groups:[{title:'A',source:'a.md',items:Array.from({length:Math.floor(MAX_MANIFEST_PR_REFERENCES/7)+1},(_,i)=>({id:String(i),label:'Work',pr:null,progressPrs:Array.from({length:7},(_,j)=>i*7+j+1)}))}]};
 assert.throws(()=>validateResearchManifest(body),/Too many PR references/);
});
test('partial cards show all mapped progress links without a completion check',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const snapshot=await readResearchPlan(client(merged,dependencyManifest({pr:null,progressPrs:[100,101]},{})),repository),container=fakeNode('div'),status=fakeNode('p');
  renderResearchPlan({repository,snapshot,container,status});
  const card=descendants(container).find(n=>n.className==='rp-node-card'&&n.dataset.state==='partial');
  assert.ok(card);assert.deepEqual(card.children.slice(1).map(n=>n.textContent),['PR #101 · Unverified','PR #100 · Merged']);
  card.children[0].onclick();assert.ok(descendants(container).some(n=>n.textContent==='Progress PR #100 — Merged'));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('live PR declarations are exact, scoped, deduplicated and never completion evidence',async()=>{
 const {attachOpenResearchPulls}=await import('../worker/src/research-plan.js');
 const plan=await readResearchPlan(client(merged),repository);
 const p={number:155,state:'open',base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:repository}},body:'Research-Milestone: two'};
 const r=attachOpenResearchPulls(plan,[p,p,{...p,number:156,body:'Research-Milestone: two\\nResearch-Milestone: one'.replace('\\n','\n')},{...p,number:157,head:{repo:{full_name:'fork/repo'}}},{...p,number:100},{...p,number:158,body:'Research-Milestone: missing'}]);
 assert.deepEqual(r.groups[0].items[1].livePulls,[{pr:155,state:'open'}]);
 assert.equal(r.groups[0].items[1].state,'unmapped');assert.equal(r.unmatchedOpenPulls,3);
 assert.equal(plan.groups[0].items[1].livePulls,undefined);
 assert.equal(filterResearchGroups(r.groups,{query:'PR #155'})[0].items[0].id,'two');
});
test('bounded open PR discovery is independent of registered evidence and fails visibly',async()=>{
 const {readResearchPlanWithOpenPulls}=await import('../worker/src/research-plan.js');
 const c=client(merged),api=c.api;
 c.api=async path=>path.startsWith('pulls?')?[]:api(path);
 assert.equal((await readResearchPlanWithOpenPulls(c,repository)).livePullsState,'loaded');
 c.api=async path=>{if(path.startsWith('pulls?'))throw new Error('offline');return api(path);};
 const r=await readResearchPlanWithOpenPulls(c,repository);
 assert.equal(r.livePullsState,'unavailable');assert.equal(r.groups[0].items[0].state,'merged');
});
test('live PR graph links have a separate status and disappear when no longer open',async()=>{
 const {attachOpenResearchPulls}=await import('../worker/src/research-plan.js');
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const plan=await readResearchPlan(client(merged),repository),container=fakeNode('div'),status=fakeNode('p');
  const p={number:155,state:'open',base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:repository}},body:'Research-Milestone: two'};
  renderResearchPlan({repository,snapshot:attachOpenResearchPulls(plan,[p]),container,status});
  const card=descendants(container).find(n=>n.className==='rp-node-card'&&n.dataset.live==='true');
  assert.equal(card.dataset.state,'unmapped');assert.ok(descendants(card).some(n=>n.textContent==='PR #155 · Open (declared)'));
  renderResearchPlan({repository,snapshot:attachOpenResearchPulls(plan,[]),container,status});
  assert.ok(!descendants(container).some(n=>n.dataset.live==='true'));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('live PR discovery accepts canonical casing differences but rejects unrelated head repositories',async()=>{
 const {attachOpenResearchPulls}=await import('../worker/src/research-plan.js');
 const plan=await readResearchPlan(client(merged),repository.toUpperCase());
 const p={number:155,state:'open',base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:'Owner/Repo'}},body:'Research-Milestone: two'};
 const r=attachOpenResearchPulls(plan,[p,{...p,number:156,head:{repo:{full_name:'Owner/Other'}}},{...p,number:157,base:{...p.base,repo:{full_name:'Other/Repo'}}}]);
 assert.deepEqual(r.groups[0].items[1].livePulls,[{pr:155,state:'open'}]);
 assert.equal(r.unmatchedOpenPulls,1);
});
test('live discovery filters by encoded default branch before the bounded list read',async()=>{
 const {readResearchPlanWithOpenPulls}=await import('../worker/src/research-plan.js');
 const c=client(merged),api=c.api,requests=[];
 c.head=async()=>({branch:'release/main+stable',sha});
 c.api=async path=>{if(path.startsWith('pulls?')){requests.push(path);return [];}return api(path);};
 const r=await readResearchPlanWithOpenPulls(c,repository);
 assert.equal(r.livePullsState,'loaded');
 assert.deepEqual(requests,['pulls?state=open&base=release%2Fmain%2Bstable&per_page=30&sort=updated&direction=desc','pulls?state=closed&base=release%2Fmain%2Bstable&per_page=30&sort=updated&direction=desc']);
});

test('graph highlights only observed changes, keeps latest summary and resets on session clear',async()=>{
 const {resetResearchPlanView}=await import('../worker/public/research-plan.js');
 const {attachOpenResearchPulls}=await import('../worker/src/research-plan.js');
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 const container=fakeNode('div'),status=fakeNode('p');
 try{
  const plan=await readResearchPlan(client(merged),repository);
  const p={number:158,state:'open',base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:repository}},body:'Research-Milestone: two'};
  renderResearchPlan({repository,snapshot:attachOpenResearchPulls(plan,[]),container,status});
  assert.ok(!descendants(container).some(n=>n.dataset.change));
  const next=attachOpenResearchPulls(plan,[p]);
  renderResearchPlan({repository,snapshot:next,container,status});
  const changed=descendants(container).filter(n=>n.dataset.change);
  assert.equal(changed.length,1);assert.equal(changed[0].dataset.change,'open');
  assert.ok(descendants(changed[0]).some(n=>n.textContent==='NEW PR'));
  assert.ok(descendants(container).some(n=>n.textContent.includes('Newly observed PR #158')));
  descendants(container).find(n=>n.textContent==='Highlight latest changes').onclick();
  assert.equal(descendants(container).filter(n=>n.dataset.change).length,1);
  resetResearchPlanView(container);
  renderResearchPlan({repository,snapshot:next,container,status});
  assert.ok(!descendants(container).some(n=>n.dataset.change));
 }finally{resetResearchPlanView(container);if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('replaying latest highlights preserves existing network viewport, zoom, pan and selection',async()=>{
 const {resetResearchPlanView}=await import('../worker/public/research-plan.js');
 const {attachOpenResearchPulls}=await import('../worker/src/research-plan.js');
 const original=globalThis.document;
 function node(tag){const n=fakeNode(tag);n.style={};n.scrollLeft=0;n.scrollTop=0;n.getAttribute=k=>n.attrs[k];n.classList={add(c){n.className=(n.className||'')+' '+c;}};return n;}
 globalThis.document={createElement:node,createElementNS:(_ns,tag)=>node(tag)};
 const container=node('div'),status=node('p');
 try{
  const plan=await readResearchPlan(client(merged),repository);
  const p={number:158,state:'open',base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:repository}},body:'Research-Milestone: two'};
  renderResearchPlan({repository,snapshot:attachOpenResearchPulls(plan,[]),container,status});
  renderResearchPlan({repository,snapshot:attachOpenResearchPulls(plan,[p]),container,status});
  descendants(container).find(n=>n.tag==='button'&&n.textContent==='Network').onclick();
  const viewport=descendants(container).find(n=>n.className==='rp-network-viewport');
  const card=descendants(container).find(n=>n.dataset.change==='open');
  const selected=card.children[0];selected.onclick();
  descendants(container).find(n=>n.attrs['aria-label']==='Zoom in').onclick();
  viewport.scrollLeft=123;viewport.scrollTop=45;
  descendants(container).find(n=>n.textContent==='Highlight latest changes').onclick();
  assert.equal(descendants(container).find(n=>n.className==='rp-network-viewport'),viewport);
  assert.equal(viewport.scrollLeft,123);assert.equal(viewport.scrollTop,45);
  assert.ok(descendants(container).some(n=>n.textContent==='125%'));
  assert.equal(descendants(container).find(n=>n.dataset.change==='open'),card);
  assert.equal(selected.attrs['aria-pressed'],'true');
  assert.equal(descendants(card).filter(n=>n.textContent==='NEW PR').length,1);
 }finally{resetResearchPlanView(container);if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('actual repository manifest is valid and fully traversable within bounded evidence pages',async()=>{
 const {accumulateEvidence}=await import('../worker/public/research-evidence-pages.js');
 const body=JSON.parse(readFileSync(new URL('../research-plan.json',import.meta.url),'utf8'));
 const groups=validateResearchManifest(body),numbers=new Set(groups.flatMap(g=>g.items.flatMap(i=>[i.pr,...i.progressPrs])).filter(n=>n!==null));
 assert.ok(numbers.size<=MAX_MANIFEST_PR_REFERENCES);
 for(const readLimit of [HOME_PLAN_READ_LIMIT,DEFAULT_PLAN_READ_LIMIT]){
  const c=client(merged,body),original=c.api,reads=[];
  c.api=async path=>{if(path.startsWith('pulls/')){const n=Number(path.slice(6));reads.push(n);return {...merged,number:n};}return original(path);};
  let result=null,offset=0,pages=0;
  do{
   const before=reads.length;
   const page=await readResearchPlan(c,repository,{readLimit,offset,expectedSha:offset?sha:null});
   assert.equal(page.state,'loaded');
   assert.ok(reads.length-before<=readLimit,'per-request evidence budget exceeded');
   assert.equal(page.evidencePage.entries.length,reads.length-before);
   result=accumulateEvidence(result,page);
   offset=result.evidencePage.nextOffset;
   assert.ok(++pages<=Math.max(1,Math.ceil(numbers.size/readLimit)),'pagination failed to terminate');
  }while(offset!==null);
  assert.deepEqual(new Set(reads),numbers);assert.equal(reads.length,numbers.size);
  assert.deepEqual(result.evidenceCoverage,{total:numbers.size,attempted:numbers.size,limited:false});
  assert.equal(result.evidencePage.entries.length,numbers.size);
  for(const g of result.groups)for(const i of g.items){
   if(i.pr!==null)assert.equal(i.state,'merged');
   else if(i.progressPrs.length)assert.equal(i.state,'partial');
   else assert.equal(i.state,'unmapped');
   assert.deepEqual(i.progressEvidence,i.progressPrs.map(pr=>({pr,state:'merged'})));
  }
 }
});
test('larger valid manifests keep all references while bounded reads leave unsampled evidence unverified',async()=>{
 const body={version:1,groups:[{title:'Track',source:'a.md',items:Array.from({length:30},(_,i)=>({id:String(i),label:'Work',pr:i+1,progressPrs:[101+i]}))}]};
 const c=client(merged,body),original=c.api,reads=[];
 c.api=async path=>{if(path.startsWith('pulls/')){const n=Number(path.slice(6));reads.push(n);return {...merged,number:n};}return original(path);};
 const result=await readResearchPlan(c,repository);
 assert.equal(result.state,'loaded');assert.equal(reads.length,DEFAULT_PLAN_READ_LIMIT);assert.deepEqual(result.evidenceCoverage,{total:60,attempted:24,limited:true});
 assert.equal(result.groups[0].items.length,30);
 assert.equal(result.groups[0].items[24].state,'unverified');
 assert.deepEqual(result.groups[0].items[0].progressEvidence,[{pr:101,state:'unverified'}]);
 assert.deepEqual(reads,Array.from({length:24},(_,i)=>i+1));
});
test('evidence budget is bounded independently of manifest validity',async()=>{
 for(const readLimit of [0,37,Infinity,1.5])await assert.rejects(readResearchPlan(client(merged),repository,{readLimit}),/Invalid evidence read budget/);
});
test('research view explicitly labels partial evidence coverage',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const snapshot=await readResearchPlan(client(merged),repository);snapshot.evidenceCoverage={total:30,attempted:24,limited:true};
  const container=fakeNode('div'),status=fakeNode('p');renderResearchPlan({repository,snapshot,container,status});
  assert.match(status.textContent,/24 of 30 PR references checked; remaining references are unverified/);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('revision-bound evidence pages cover distinct references within existing budget',async()=>{
 const body={version:1,groups:[{title:'Track',source:'a.md',items:Array.from({length:40},(_,i)=>({id:String(i),label:'Work',pr:i+1}))}]};
 const c=client(merged,body),original=c.api,reads=[];
 c.api=async path=>{if(path.startsWith('pulls/')){const n=Number(path.slice(6));reads.push(n);return {...merged,number:n};}return original(path);};
 const first=await readResearchPlan(c,repository,{readLimit:36});
 assert.equal(first.evidencePage.nextOffset,36);assert.equal(reads.length,36);
 const second=await readResearchPlan(c,repository,{readLimit:36,offset:36,expectedSha:sha});
 assert.equal(second.evidencePage.nextOffset,null);assert.equal(second.evidencePage.entries.length,4);
 assert.equal(second.groups[0].items[0].state,'unverified');
 assert.deepEqual(reads,Array.from({length:40},(_,i)=>i+1));
});
test('page continuation rejects stale revision before reading manifest or PRs',async()=>{
 const c=client(merged);c.api=async()=>{throw Error('must not read');};
 assert.equal((await readResearchPlan(c,repository,{offset:24,expectedSha:'b'.repeat(40)})).state,'revision-changed');
 for(const options of [{offset:24},{offset:1,expectedSha:sha},{offset:120,expectedSha:sha},{offset:-24,expectedSha:sha}])await assert.rejects(readResearchPlan(c,repository,options),/Invalid evidence page/);
});
test('out-of-range continuation does not read arbitrary PRs',async()=>{
 const c=client(merged);
 assert.equal((await readResearchPlan(c,repository,{offset:24,expectedSha:sha})).state,'invalid-page');
});

test('browser accumulation retains first-page merges and recomputes cross-page dependencies',async()=>{
 const {accumulateEvidence}=await import('../worker/public/research-evidence-pages.js');
 const body={version:1,groups:[{title:'Track',source:'a.md',items:Array.from({length:40},(_,i)=>({id:String(i),label:'Work',pr:i+1,dependsOn:i===0?['39']:[]}))}]};
 const c=client(merged,body),api=c.api;c.api=async path=>path.startsWith('pulls/')?{...merged,number:Number(path.slice(6))}:api(path);
 const first=accumulateEvidence(null,await readResearchPlan(c,repository,{readLimit:36}));
 assert.equal(first.groups[0].items[0].dependencyState,'waiting');
 const page=await readResearchPlan(c,repository,{readLimit:36,offset:36,expectedSha:sha});
 const all=accumulateEvidence(first,page);
 assert.equal(all.groups[0].items[0].state,'merged');assert.equal(all.groups[0].items[39].state,'merged');
 assert.equal(all.groups[0].items[0].dependencyState,'merge-prerequisites-met');
 assert.deepEqual(all.evidenceCoverage,{total:40,attempted:40,limited:false});
 for(const patch of [{sha:'b'.repeat(40)},{repository:'other/repo'},{branch:'other'},{evidencePage:{...page.evidencePage,offset:0}},{evidencePage:{...page.evidencePage,entries:page.evidencePage.entries.slice(1)}}])assert.throws(()=>accumulateEvidence(first,{...page,...patch}));
 assert.throws(()=>accumulateEvidence(all,page));
});

test('automatic traversal is sequential, bounded and exposes final attempted coverage',async()=>{
 const {collectEvidencePages,evidenceCoverageLabel}=await import('../worker/public/research-evidence-pages.js');
 const body={version:1,groups:[{title:'Track',source:'a.md',items:Array.from({length:120},(_,i)=>({id:String(i),label:'Work',pr:i+1}))}]};
 const c=client(merged,body),api=c.api;c.api=async path=>path.startsWith('pulls/')?{...merged,number:Number(path.slice(6)),merged:Number(path.slice(6))!==120}:api(path);
 const seen=[],offsets=[];
 const readPage=async prev=>{const offset=prev?.evidencePage.nextOffset||0;offsets.push(offset);return readResearchPlan(c,repository,{readLimit:24,offset,expectedSha:offset?sha:null});};
 const result=await collectEvidencePages({shouldContinue:()=>true,readPage,onPage:s=>seen.push(s.evidenceCoverage.attempted)});
 assert.deepEqual(offsets,[0,24,48,72,96]);assert.deepEqual(seen,[24,48,72,96,120]);
 assert.match(evidenceCoverageLabel(result),/120\/120 \(100%\) attempted · 1 attempted references unverified/);
 offsets.length=0;seen.length=0;
 await collectEvidencePages({shouldContinue:()=>seen.length<1,readPage,onPage:s=>seen.push(s.evidenceCoverage.attempted)});
 assert.deepEqual(offsets,[0]);
});
test('automatic traversal stops on changed revision without publishing mixed evidence',async()=>{
 const {collectEvidencePages}=await import('../worker/public/research-evidence-pages.js');
 const body={version:1,groups:[{title:'Track',source:'a.md',items:Array.from({length:40},(_,i)=>({id:String(i),label:'Work',pr:i+1}))}]};
 const c=client(merged,body),seen=[];
 await assert.rejects(collectEvidencePages({shouldContinue:()=>true,readPage:async prev=>prev?{state:'revision-changed'}:readResearchPlan(c,repository),onPage:s=>seen.push(s.evidenceCoverage.attempted)}));
 assert.deepEqual(seen,[24]);
});
test('complete research coverage remains visible in the rendered status',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const snapshot=await readResearchPlan(client(merged),repository),container=fakeNode('div'),status=fakeNode('p');
  renderResearchPlan({repository,snapshot,container,status});
  assert.match(status.textContent,/Evidence coverage: 1\/1 \(100%\) attempted/);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('refresh preserves previous graph baseline until accumulated result is committed',async()=>{
 const {attachOpenResearchPulls}=await import('../worker/src/research-plan.js');
 const {accumulateEvidence}=await import('../worker/public/research-evidence-pages.js');
 const {resetResearchPlanView}=await import('../worker/public/research-plan.js');
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 const container=fakeNode('div'),status=fakeNode('p');
 try{
  const body={version:1,groups:[{title:'Track',source:'a.md',items:Array.from({length:40},(_,i)=>({id:String(i),label:'Work',pr:i===1?null:i+1}))}]};
  const c=client(merged,body),api=c.api;c.api=async path=>path.startsWith('pulls/')?{...merged,number:Number(path.slice(6))}:api(path);
  const first=await readResearchPlan(c,repository,{readLimit:36});
  const second=await readResearchPlan(c,repository,{readLimit:36,offset:36,expectedSha:sha});
  const all=attachOpenResearchPulls(accumulateEvidence(accumulateEvidence(null,first),second),[]);
  const render=(snapshot,intermediate=false)=>renderResearchPlan({repository,snapshot,container,status,intermediate});
  render(all);const nodes=container.children;
  render({repository,state:'loading'},true);render(first,true);
  assert.equal(container.children,nodes);
  render({...all});assert.equal(descendants(container).filter(n=>n.dataset.change).length,0);
  render({repository,state:'loading'},true);
  const p={number:181,state:'open',base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:repository}},body:'Research-Milestone: 1'};
  render(attachOpenResearchPulls(all,[p]));
  assert.ok(descendants(container).some(n=>n.dataset.change==='open'));
  assert.equal(descendants(container).filter(n=>n.dataset.change).length,1);
 }finally{resetResearchPlanView(container);if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

 test('agent reference visualization validates scope and never changes milestone evidence',async()=>{
 const {agentActivityModel}=await import('../worker/public/research-agent-view.js');
 const snapshot=await readResearchPlan(client(merged),repository);
 const a={repository,planSha:sha,state:'reference',sessionId:'session-1',sessionRevision:2,observedAt:3000,liveVerified:false,dispatchAuthorized:false,activities:[{agentId:'agent-1',milestoneId:'two',status:'running',pr:42,observedAt:2000}]};
 snapshot.agentActivity=a;
 assert.equal(agentActivityModel(snapshot).byMilestone.get('two')[0].agentId,'agent-1');
 for(const patch of [{repository:'other/repo'},{planSha:'b'.repeat(40)},{liveVerified:true},{dispatchAuthorized:true},{activities:[...a.activities,...a.activities]},{activities:[{...a.activities[0],milestoneId:'unknown'}]}])assert.equal(agentActivityModel({...snapshot,agentActivity:{...a,...patch}}).byMilestone.size,0);
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const container=fakeNode('div'),status=fakeNode('p');renderResearchPlan({repository,snapshot,container,status});
  const nodes=descendants(container).filter(n=>n.className==='rp-node');assert.equal(nodes[1].dataset.state,'unmapped');nodes[1].onclick();
  assert.ok(descendants(container).some(n=>n.textContent.includes('agent-1 · running at observation (reference only)')));
  assert.ok(descendants(container).some(n=>n.href==='https://github.com/'+repository+'/pull/42'));
  assert.ok(descendants(container).some(n=>n.textContent.includes('live agents not verified')));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
 });

 test('long progress history stays searchable and accessible without completing milestone',async()=>{
 const nums=Array.from({length:17},(_,i)=>101+i);
 const body=dependencyManifest({pr:null,progressPrs:nums,dependsOn:[]},{dependsOn:['one']});
 const c=client(merged,body),api=c.api;c.api=async path=>path.startsWith('pulls/')?{...merged,number:Number(path.slice(6))}:api(path);
 const snapshot=await readResearchPlan(c,repository);
 const item=snapshot.groups[0].items[0];assert.equal(item.state,'partial');assert.equal(item.progressEvidence.length,17);
 assert.equal(snapshot.groups[1].items[0].dependencyState,'waiting');
 assert.equal(filterResearchGroups(snapshot.groups,{query:'PR #101'})[0].items[0].id,'one');
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const container=fakeNode('div'),status=fakeNode('p');renderResearchPlan({repository,snapshot,container,status});
  const card=descendants(container).find(n=>n.className==='rp-node-card'&&n.dataset.state==='partial');
  assert.equal(descendants(card).filter(n=>n.className==='rp-node-pr rp-progress-pr').length,3);
  assert.ok(descendants(card).some(n=>n.href==='https://github.com/'+repository+'/pull/117'));
  const history=()=>descendants(card).filter(n=>n.className==='rp-node-pr rp-progress-pr').map(n=>n.textContent);
  const expected=nums.slice().reverse().map(n=>'PR #'+n+' · Merged');
  assert.deepEqual(history(),expected.slice(0,3));
  const toggle=descendants(card).find(n=>n.textContent==='View all 17 progress PRs');
  toggle.onclick();assert.equal(toggle.attrs['aria-expanded'],'true');assert.deepEqual(history(),expected);
  toggle.onclick();assert.equal(toggle.attrs['aria-expanded'],'false');assert.deepEqual(history(),expected.slice(0,3));
  descendants(card).find(n=>n.className==='rp-node').onclick();
  assert.deepEqual(descendants(container).filter(n=>n.textContent.startsWith('Progress PR #')).map(n=>n.textContent),nums.slice().reverse().map(n=>'Progress PR #'+n+' — Merged'));
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
 });

test('open declarations and mapped evidence share descending order before and after expansion',async()=>{
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const nums=[101,102,103,104,105];
  const body=dependencyManifest({pr:null,progressPrs:nums,dependsOn:[]},{dependsOn:['one']});
  const c=client(merged,body),api=c.api;c.api=async path=>path.startsWith('pulls/')?{...merged,number:Number(path.slice(6))}:api(path);
  const snapshot=await readResearchPlan(c,repository);
  const {attachOpenResearchPulls}=await import('../worker/src/research-plan.js');
  const p={number:106,state:'open',base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:repository}},body:'Research-Milestone: one'};
  const container=fakeNode('div'),status=fakeNode('p');
  renderResearchPlan({repository,snapshot:attachOpenResearchPulls(snapshot,[p]),container,status});
  const card=descendants(container).find(n=>n.className==='rp-node-card'&&n.dataset.live==='true');
  const links=()=>descendants(card).filter(n=>n.tag==='a').map(n=>n.textContent);
  assert.deepEqual(links(),['PR #106 · Open (declared)','PR #105 · Merged','PR #104 · Merged']);
  descendants(card).find(n=>n.textContent==='View all 6 PRs').onclick();
  assert.deepEqual(links(),['PR #106 · Open (declared)',...nums.slice().reverse().map(n=>'PR #'+n+' · Merged')]);
  assert.equal(card.dataset.state,'partial');
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test('recent merged declarations bridge open-to-registered transition without satisfying prerequisites',async()=>{
 const {attachOpenResearchPulls,readResearchPlanWithOpenPulls}=await import('../worker/src/research-plan.js');
 const {researchChanges}=await import('../worker/public/research-changes.js');
 const original=globalThis.document;globalThis.document={createElement:fakeNode};
 try{
  const body=dependencyManifest({pr:null,dependsOn:[]},{dependsOn:['one']});
  const p={number:202,state:'open',base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:repository}},body:'Research-Milestone: one'};
  const closed={...p,state:'closed',merged_at:'2026-11-30T15:40:00Z'};
  const c=client(merged,body),api=c.api;
  c.api=async path=>path.startsWith('pulls?state=open')?[]:path.startsWith('pulls?state=closed')?[closed,{...closed,number:203,merged_at:null},{...closed,number:204,head:{repo:{full_name:'fork/repo'}}},{...closed,number:205,body:'Research-Milestone: missing'}]:api(path);
  const plan=await readResearchPlanWithOpenPulls(c,repository);
  assert.equal(plan.mergedDiscoveryState,'loaded');
  const item=plan.groups[0].items[0];assert.deepEqual(item.livePulls,[{pr:202,state:'merged'}]);assert.equal(item.state,'unmapped');assert.equal(plan.groups[1].items[0].dependencyState,'waiting');
  const previous=attachOpenResearchPulls(plan,[p]);
  assert.equal(researchChanges(previous,plan)[0].kind,'merged');
  const container=fakeNode('div'),status=fakeNode('p');renderResearchPlan({repository,snapshot:plan,container,status});
  assert.ok(descendants(container).some(n=>n.textContent==='PR #202 · Merged (declared)'));
  const registered=await readResearchPlan(client(merged,dependencyManifest({pr:null,progressPrs:[202],dependsOn:[]},{dependsOn:['one']})),repository);
  assert.deepEqual(attachOpenResearchPulls(registered,[],[closed]).groups[0].items[0].livePulls,[]);
  c.api=async path=>{if(path.startsWith('pulls?state=closed'))throw Error('offline');return path.startsWith('pulls?state=open')?[p]:api(path);};
  const degraded=await readResearchPlanWithOpenPulls(c,repository);assert.equal(degraded.mergedDiscoveryState,'unavailable');assert.deepEqual(degraded.groups[0].items[0].livePulls,[{pr:202,state:'open'}]);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
