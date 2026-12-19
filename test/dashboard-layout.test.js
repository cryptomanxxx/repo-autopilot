import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderPulls} from '../worker/public/dashboard-view.js';

const css=readFileSync(new URL('../worker/public/dashboard.css',import.meta.url),'utf8');

test('desktop PR table has ten shrinkable tracks and no fixed row minimum',()=>{
  const rules=[...css.matchAll(/\.pr-summary\{([^}]+)\}/g)].map(m=>m[1]);
  const desktop=rules.find(rule=>rule.includes('grid-template-columns:minmax(0,3.3fr)'));
  assert.ok(desktop,'desktop tracks must remain flexible');
  const columns=desktop.match(/grid-template-columns:([^;]+)/)[1];
  assert.equal([...columns.matchAll(/minmax\(0,[\d.]+fr\)/g)].length,10);
  assert.match(desktop,/min-width:0(?:;|$)/);
  assert.ok(!rules.some(rule=>/min-width:\s*[1-9]\d*px/.test(rule)),'fixed minimum creates scrolling');
  assert.match(css,/#pulls\{container-type:inline-size\}/);
  assert.match(css,/@container\(max-width:850px\)\{[\s\S]*?grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/@container\(max-width:850px\)\{[\s\S]*?\.pr-summary \.cell-label\{display:block\}/);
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
    assert.deepEqual(head.children.map(n=>n.textContent),['PR','Merge','PR CI','Post-merge','Experiment','Codex','#Reviews','#Commits','#P1','#P2']);
    const cells=row.children[0].children;
    assert.equal(cells.length,11,'ten columns plus Details');
    assert.equal(cells[3].children[1].textContent,'✅ Passed');
    assert.equal(cells[3].children[2].children[0].textContent,'Deployment');
    assert.equal(cells[3].children[2].children[1].textContent,'✅ Passed');
    assert.equal(cells[3].children[3].children[0].textContent,'Runtime Health');
    assert.equal(cells[3].children[3].children[1].textContent,'❌ Failed');
    assert.equal(cells[8].children[0].textContent,'P1');
    assert.equal(cells[9].children[0].textContent,'P2');
    assert.equal(cells[9].children[1].textContent,'3');
    assert.equal(cells[10].textContent,'Details');
  } finally {if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
