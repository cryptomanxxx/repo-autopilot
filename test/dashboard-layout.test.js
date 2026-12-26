import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderPulls,renderPull} from '../worker/public/dashboard-view.js';

const css=readFileSync(new URL('../worker/public/dashboard.css',import.meta.url),'utf8');

test('desktop PR table has eleven shrinkable tracks and no fixed row minimum',()=>{
  const rules=[...css.matchAll(/\.pr-summary\{([^}]+)\}/g)].map(m=>m[1]);
  const desktop=rules.find(rule=>rule.includes('grid-template-columns:minmax(0,3fr)'));
  assert.ok(desktop,'desktop tracks must remain flexible');
  const columns=desktop.match(/grid-template-columns:([^;]+)/)[1];
  assert.equal([...columns.matchAll(/minmax\(0,[\d.]+fr\)/g)].length,11);
  assert.match(desktop,/min-width:0(?:;|$)/);
  assert.ok(!rules.some(rule=>/min-width:\s*[1-9]\d*px/.test(rule)),'fixed minimum creates scrolling');
  assert.match(css,/#pulls\{container-type:inline-size\}/);
  assert.match(css,/@container\(max-width:950px\)\{[\s\S]*?grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/@container\(max-width:950px\)\{[\s\S]*?\.pr-summary \.cell-label\{display:block\}/);
});

test('PR list headings and cell sequence retain P1 and P2 for all repositories',()=>{
  const previous=globalThis.document;
  const make=tag=>({tag,children:[],dataset:{},append(...nodes){this.children.push(...nodes);},
    replaceChildren(...nodes){this.children=nodes;},querySelectorAll(){return [];},setAttribute(){}});
  globalThis.document={createElement:make};
  try {
    const container=make('div');
    renderPulls(container,[{number:1607,title:'Secure MCP gateway',state:'merged',headSha:'a'.repeat(40),
      ci:'success',readiness:{state:'merged',label:'Merged',reasons:[]},codex:{state:'clear'},
      postMergeCi:{state:'success',available:true,complete:true},postMergeDeployment:{state:'success',available:true,complete:true,runs:[{name:'Vercel',state:'success'}]},postMergeRuntime:{state:'failure',available:true,complete:true,runs:[{name:'invariant-check.yml',state:'failure'}]},progress:{reviewCount:1,
        updatesAfterReview:2,findings:{incomplete:false,p1:0,p2:3,items:[]}}}]);
    const [head,row]=container.children;
    assert.deepEqual(head.children.map(n=>n.textContent),['PR','Merge','Merged by','PR CI','Post-merge','Experiment','Codex','#Reviews','#Commits','#P1','#P2']);
    const cells=row.children[0].children;
    assert.equal(cells.length,12,'eleven columns plus Details');
    assert.equal(cells[4].children[1].textContent,'✅ Passed');
    assert.equal(cells[4].children[2].children[0].textContent,'Deployment');
    assert.equal(cells[4].children[2].children[1].textContent,'✅ Passed');
    assert.equal(cells[4].children[3].children[0].textContent,'Runtime Health');
    assert.equal(cells[4].children[3].children[1].textContent,'❌ Failed');
    assert.equal(cells[9].children[0].textContent,'P1');
    assert.equal(cells[10].children[0].textContent,'P2');
    assert.equal(cells[10].children[1].textContent,'3');
    assert.equal(cells[11].textContent,'Details');
  } finally {if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('Merged by displays only recorded merge decisions, with full provenance in Details',()=>{
 const previous=globalThis.document;
 const make=tag=>({tag,children:[],dataset:{},append(...nodes){this.children.push(...nodes);},setAttribute(){}});
 globalThis.document={createElement:make};
 try {
  const base={number:1,title:'Example',state:'merged',headSha:'a'.repeat(40),ci:'success',
   readiness:{state:'merged',label:'Merged',reasons:[]},codex:{state:'clear'},progress:{}};
  const cases=[
   [{mergeOriginAvailable:true,mergeOrigin:'human-approved'},'👤 Human','👤 Human-approved'],
   [{mergeOriginAvailable:true,mergeOrigin:'autonomous-ai'},'🤖 AI','🤖 AI · autonomous'],
   [{mergeOriginAvailable:true,mergeOrigin:'unknown'},'—','? Origin unknown'],
   [{mergeOriginAvailable:false,mergeOrigin:'autonomous-ai'},'—','? Origin unknown'],
   [{},'—','? Origin unknown'],
  ];
  for(const [fields,want,full] of cases){
   const row=renderPull({...base,...fields});
   const cells=row.children[0].children;
   assert.equal(cells[1].children[1].textContent,'Merged');
   assert.equal(cells[2].children[0].textContent,'Merged by');
   assert.equal(cells[2].children[1].textContent,want);
   assert.ok(cells[2].title.includes(full));
   const detail=row.children[1].children.find(n=>n.textContent?.startsWith('Merge origin:'));
   assert.ok(detail.textContent.includes(full));
   assert.match(detail.textContent,/not verified actor identity/);
  }
  for(const state of ['open','closed']){
   const row=renderPull({...base,state,readiness:{state:'not_ready',label:'Not merged',reasons:[]},mergeOriginAvailable:true,mergeOrigin:'autonomous-ai'});
   assert.equal(row.children[0].children[2].children[1].textContent,'');
   assert.ok(!row.children[1].children.some(n=>n.textContent?.startsWith('Merge origin:')));
  }
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('open-only aggregate uses shared CI, Codex and findings columns with scoped details link and no write actions',()=>{
  const previous=globalThis.document;
  const make=tag=>({tag,children:[],dataset:{},append(...nodes){this.children.push(...nodes);},
    replaceChildren(...nodes){this.children=nodes;},querySelectorAll(){return [];},setAttribute(){}});
  globalThis.document={createElement:make};
  try{
    const pr={number:3,title:'Example',state:'open',headSha:'a'.repeat(40),ci:'success',
      readiness:{state:'ready',label:'Ready to merge',reasons:[]},codex:{state:'clear',commit:'a'.repeat(40),label:'Clear'},
      progress:{reviewCount:1,updatesAfterReview:2,findings:{incomplete:false,p1:0,p2:1,items:[]}}};
    const container=make('div');
    renderPulls(container,[pr],{openOnly:true,dashboardUrl:()=>'/?repo=owner%2Fone#pr-3'});
    const [head,row]=container.children;
    assert.deepEqual(head.children.map(n=>n.textContent),['PR','Merge','PR CI','Codex','#Reviews','#Commits','#P1','#P2']);
    const cells=row.children[0].children;
    assert.equal(cells.length,9);
    assert.equal(cells[2].children[1].textContent,'✅ Passed');
    assert.equal(cells[3].children[1].textContent,'✅ Latest commit clear');
    assert.equal(cells[7].children[1].textContent,'1');
    const details=row.children[1];
    assert.equal(details.children[0].children[0].href,'/?repo=owner%2Fone#pr-3');
    assert.ok(!details.children.some(n=>n.className==='merge-bar'));
    assert.match(css,/\.all-repos-table\{container-type:inline-size\}/);
    assert.match(css,/@container\(max-width:950px\)\{\s*\.all-repos-table \.pr-summary\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
