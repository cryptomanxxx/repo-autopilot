import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RESEARCH_SECTIONS,researchSection,nextResearchSection,initResearchTabs} from '../worker/public/research-tabs.js';
test('exact eleven navigation sections and safe fallback',()=>{
 assert.deepEqual(RESEARCH_SECTIONS,['overview','plan','activity','forum','agents','symphony','dare','codex','evidence','safety','cloud']);
 assert.equal(researchSection('unknown'),'overview');assert.equal(researchSection(null),'overview');
});
test('keyboard navigation wraps and supports Home and End',()=>{
 assert.equal(nextResearchSection('overview','ArrowLeft'),'cloud');
 assert.equal(nextResearchSection('cloud','ArrowRight'),'overview');
 assert.equal(nextResearchSection('dare','Home'),'overview');
 assert.equal(nextResearchSection('dare','End'),'cloud');
 assert.equal(nextResearchSection('codex','Enter'),null);
 assert.equal(nextResearchSection('forum','ArrowRight'),'agents');assert.equal(nextResearchSection('agents','ArrowRight'),'symphony');
});
test('subtab selection updates visibility, accessibility and focus without actions',()=>{
 const nodes=new Map();
 for(const n of RESEARCH_SECTIONS){
  const button={attrs:{},events:{},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,v){this.events[k]=v;},focus(){this.focused=true;}};
  nodes.set('research-tab-'+n,button);nodes.set('research-panel-'+n,{hidden:true});
 }
 const original=globalThis.document;globalThis.document={getElementById:id=>nodes.get(id)};
 try{
  const changes=[],tabs=initResearchTabs({onChange:(...a)=>changes.push(a)});
  assert.equal(tabs.current(),'overview');
  nodes.get('research-tab-codex').events.click();
  assert.equal(tabs.current(),'codex');assert.equal(nodes.get('research-panel-overview').hidden,true);
  assert.equal(nodes.get('research-panel-codex').hidden,false);assert.equal(nodes.get('research-tab-codex').attrs['aria-selected'],'true');
  let prevented=false;nodes.get('research-tab-codex').events.keydown({key:'ArrowRight',preventDefault(){prevented=true;}});
  assert.equal(prevented,true);assert.equal(tabs.current(),'evidence');assert.equal(nodes.get('research-tab-evidence').focused,true);
  assert.equal([...nodes.values()].filter(n=>n.tabIndex===0).length,1);assert.equal(changes.length,2);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
test('markup has unique ids, correct panel ownership and disabled Symphony controls',()=>{
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 for(const n of RESEARCH_SECTIONS){assert.ok(html.includes('aria-controls="research-panel-'+n+'"'));assert.ok(html.includes('aria-labelledby="research-tab-'+n+'"'));}
 const symphony=html.split('<section id="research-panel-symphony"')[1].split('</section>')[0];
 for(const label of ['START','PAUSE','STOP ALL AGENTS'])assert.ok(symphony.includes('<button type="button" disabled>'+label+'</button>'));
 for(const [panel,id] of [['overview','research-results'],['dare','dare-file'],['codex','capacity-plan']]){
  const body=html.split('<section id="research-panel-'+panel+'"')[1].split('<section id="research-panel-')[0];assert.ok(body.includes('id="'+id+'"'));
 }
});

test('cloud controls remain disabled',()=>{const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');const panel=html.split('<section id="research-panel-cloud"')[1].split('</section>')[0];for(const label of ['START AUTOMATIC RETRY','STOP'])assert.ok(panel.includes('<button type="button" disabled>'+label+'</button>'));});

test('cloud region selector is illustrative and cannot authorize alternate regions',()=>{
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 const panel=html.split('<section id="research-panel-cloud"')[1].split('</section>')[0];
 const region=panel.match(/<select id="cloud-region" disabled>([\s\S]*?)<\/select>/);
 const domain=panel.match(/<select id="cloud-domain" disabled>([\s\S]*?)<\/select>/);
 assert.ok(region);assert.ok(domain);
 assert.ok(panel.includes('for="cloud-region"'));assert.ok(panel.includes('for="cloud-domain"'));
 assert.ok(region[1].includes('<option value="eu-stockholm-1" selected>'));
 for(const name of ['eu-frankfurt-1','eu-amsterdam-1','eu-paris-1','uk-london-1'])assert.ok(region[1].includes('<option value="'+name+'" disabled>'));
 assert.equal((region[1].match(/<option\b/g)||[]).length,5);
 assert.equal((region[1].match(/ disabled>/g)||[]).length,4);
 assert.equal((domain[1].match(/<option\b/g)||[]).length,1);
 assert.ok(domain[1].includes('<option value="AD-1" selected>'));
 assert.ok(panel.includes('no region is authorized for live installation'));
 assert.ok(panel.includes('not account discovery'));assert.ok(panel.includes('No automatic fallback'));
});

test('Merge Statistics is a top-level sibling of Autonomous Research, not a research subtab',()=>{
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 const mainTabs=html.split('<div id="tabs"')[1].split('</div>')[0];
 assert.deepEqual([...mainTabs.matchAll(/id="tab-([^"]+)"/g)].map(m=>m[1]),['dashboard','chat','merge-stats','merge-history','research']);
 assert.match(mainTabs,/id="tab-merge-stats" aria-controls="merge-stats-view"/);
 const research=html.split('<section id="research-view"')[1];
 assert.doesNotMatch(research,/id="(?:research-(?:tab|panel)-merge-stats|merge-stats-results|merge-stats-refresh)"/);
 const panel=html.split('<section id="merge-stats-view"')[1].split('</section>')[0];
 assert.match(panel,/role="tabpanel" aria-labelledby="tab-merge-stats" hidden/);
 assert.match(panel,/id="merge-stats-refresh"/);assert.match(panel,/id="merge-stats-results"/);
 assert.equal(researchSection('merge-stats'),'overview');
 assert.match(mainTabs,/id="tab-merge-history" aria-controls="merge-history-view"/);
 const mergeHistory=html.split('<section id="merge-history-view"')[1].split('</section>')[0];
 assert.match(mergeHistory,/role="tabpanel" aria-labelledby="tab-merge-history" hidden/);
 assert.match(mergeHistory,/id="merge-history-repo"/);assert.match(mergeHistory,/id="merge-history-origin"/);
 assert.doesNotMatch(research,/id="merge-history-results"/);
});

test('standalone Merge Statistics loads, refreshes and switches repository while Research is hidden',async()=>{
 const {startDashboard,showMergeStatistics,loadDashboard,setRepository}=await import('../worker/public/dashboard.js');
 const nodes=new Map();
 const make=()=>({children:[],dataset:{},hidden:false,disabled:false,value:'all',textContent:'',
   replaceChildren(...children){this.children=children;this.textContent='';},
   append(...children){this.children.push(...children);},prepend(...children){this.children.unshift(...children);},
   querySelectorAll(){return [];},querySelector(){return null;},setAttribute(){},addEventListener(){}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
 const previous={document:globalThis.document,Option:globalThis.Option,setInterval:globalThis.setInterval};
 globalThis.document={getElementById:get,createElement:make,addEventListener(){}};
 globalThis.Option=function(text,value){this.text=text;this.value=value;};
 globalThis.setInterval=()=>0;
 let repo='owner/alpha',fail=false,release,hold=false;const calls=[];
 const whenIdle=async()=>{for(let i=0;i<100&&get('merge-stats-refresh').disabled;i++)await new Promise(r=>setImmediate(r));assert.equal(get('merge-stats-refresh').disabled,false);};
 const totals=()=>get('merge-stats-results').children[0]?.textContent;
 try {
  get('research-view').hidden=true;get('dashboard-view').hidden=true;get('merge-stats-view').hidden=false;
  startDashboard(async path=>{
   calls.push(path);
   if(path==='/api/connections')return {connections:[]};
   const target=new URL(path,'https://example.test').searchParams.get('repo');
   if(path.startsWith('/api/dashboard/version'))return {version:1};
   if(path.startsWith('/api/dashboard?')){
    if(hold){hold=false;await new Promise(r=>{release=r;});}
    if(fail)throw Error('offline');
    return {repository:target,pulls:[{number:1,updatedAt:'2026-01-01T00:00:00Z'}],workflows:[],warnings:[],fetchedAt:new Date().toISOString()};
   }
   if(path.startsWith('/api/dashboard/pulls/1?'))return {number:1,state:'merged',headSha:'a'.repeat(40),title:'Example',ci:'success',readiness:{state:'merged',label:'Merged',reasons:[]},codex:{state:'clear'},progress:{reviewCount:1},mergeOriginAvailable:true,mergeOrigin:target==='owner/alpha'?'autonomous-ai':'human-approved'};
   throw Error('Unexpected request '+path);
  },{isVisible:()=>false,selected:()=>repo});
  showMergeStatistics();await whenIdle();
  assert.match(totals(),/Merged: 1 · 🤖 AI: 1 · 👤 Human-approved: 0/);
  assert.ok(calls.some(p=>p.startsWith('/api/dashboard?repo=owner%2Falpha')));
  assert.ok(!calls.some(p=>p.includes('research')));
  const before=calls.length;showMergeStatistics();assert.equal(calls.length,before,'reuses the existing sample');
  await get('merge-stats-refresh').onclick();
  assert.ok(calls.some(p=>p.includes('fresh=1')));
  fail=true;await get('merge-stats-refresh').onclick();
  assert.match(get('merge-stats-results').children.at(-1).textContent,/Earlier snapshot/);
  fail=false;hold=true;const oldLoad=loadDashboard({fresh:true});
  for(let i=0;i<100&&!release;i++)await new Promise(r=>setImmediate(r));
  assert.ok(release);
  repo='owner/beta';setRepository();
  assert.equal(get('merge-stats-results').children.length,0);
  assert.equal(get('merge-stats-refresh').disabled,true);
  release();await oldLoad;await whenIdle();
  assert.match(totals(),/Merged: 1 · 🤖 AI: 0 · 👤 Human-approved: 1/);
  assert.ok(calls.some(p=>p.startsWith('/api/dashboard?repo=owner%2Fbeta')));
  assert.equal(get('summary').children[0].textContent,'owner/beta');
  get('merge-stats-view').hidden=true;
  const count=calls.length;showMergeStatistics();await loadDashboard();assert.equal(calls.length,count);
 } finally {
  for(const [key,value] of Object.entries(previous))if(value===undefined)delete globalThis[key];else globalThis[key]=value;
 }
});
