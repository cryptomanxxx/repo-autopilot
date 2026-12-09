import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeBlocker,CODEX_ACTIONS,findingStatus,renderPull,codexHeadDisplay,renderCodexHead} from '../worker/public/dashboard-view.js';

test('the dashboard offers merging only after a Codex 👍 and with no known blocker',()=>{
  const pr={codex:{state:'clear'},readiness:{state:'unknown',reasons:['GitHub merge eligibility is not confirmed']}};
  assert.equal(mergeBlocker(pr),'','unverified items are confirmed in the dialog, not blocking');
  assert.equal(mergeBlocker({...pr,readiness:{state:'ready',reasons:[]}}),'');
  for(const state of ['findings','running','requested','rejected','unverified','unknown']) assert.match(mergeBlocker({...pr,codex:{state}}),/Codex 👍/);
  assert.match(mergeBlocker({...pr,readiness:{state:'not_ready',reasons:['CI failed']}}),/Not ready: CI failed/);
});

test('the dashboard offers initial review or explicit review retry, never a fix action',()=>{
  const offered=state=>CODEX_ACTIONS.filter(a=>a.show(state)).map(a=>a.kind);
  for(const state of ['unknown','unverified','clear','running','requested','rejected','findings']) assert.deepEqual(offered(state),['review']);
  assert.deepEqual(offered('incomplete'),[],'incomplete history remains blocked');
  assert.ok(CODEX_ACTIONS.every(a=>a.kind==='review'),'no action asks Codex to fix findings');
});

test('a Codex finding is fixed when its thread is resolved or a later Codex 👍 cleared the code, never just because code changed',()=>{
  const at='2026-10-15T01:00:00Z',later='2026-10-15T02:00:00Z',earlier='2026-10-15T00:00:00Z';
  const state=(f,clearedAt)=>findingStatus({at,...f},{clearedAt}).state;
  assert.equal(state({resolved:true,outdated:false}),'fixed');
  assert.equal(findingStatus({resolved:true}).why,'resolved on GitHub');
  assert.equal(state({resolved:false,outdated:false},later),'fixed','a Codex 👍 after the finding clears it');
  assert.match(findingStatus({at,resolved:null},{clearedAt:later}).why,/Codex 👍/);
  assert.equal(state({resolved:false,outdated:false},earlier),'open','a 👍 from before the finding was reported does not cover it');
  assert.equal(state({resolved:false,outdated:true},earlier),'changed');
  assert.equal(findingStatus({resolved:false},{clearedAt:later}).state,'open','a finding without a time is not cleared');
  assert.equal(state({resolved:false,outdated:true}),'changed','changed code waits for Codex');
  assert.equal(state({resolved:false,outdated:false}),'open');
  assert.equal(state({resolved:null,outdated:null}),'unverified');
});

test('connector summaries keep unknown findings and unknown commits apart from known ones',async()=>{
  const {pullSummary}=await import('../worker/src/tools.js');
  const base={number:1,title:'T',readiness:{state:'unknown',label:'Details unavailable',reasons:[]},codex:{state:'unknown',label:'Codex: details unavailable'}};
  const failed=pullSummary({...base,progress:{reviewCount:null},detailError:'GitHub request failed (502).'});
  assert.deepEqual([failed.findingsAvailable,failed.findingCounts],[false,null],'a failed load is not "no findings"');
  const unknown=pullSummary({...base,progress:{findings:{items:[{priority:'P2',title:'F',at:'2026-10-16T00:00:00Z',commit:null,current:false,resolved:null}]}}});
  assert.equal(unknown.findings[0].commit,null);
});

test('connector summaries say when CI could not be read and when the activity may be incomplete',async()=>{
  const {pullSummary}=await import('../worker/src/tools.js');
  const s=pullSummary({number:1,title:'T',ci:'unknown',detailError:'GitHub request failed (502).',readiness:{label:'x',reasons:[]},codex:{},progress:{truncated:true,events:[]},warnings:['Review history is limited to 100 entries.']});
  assert.deepEqual([s.activityIncomplete,s.warnings.length,s.ciAvailable],[true,1,false]);
  // A failure after the checks were read (here the merge verification) does not make "no checks" unreadable.
  const later=pullSummary({number:1,title:'T',ci:'unknown',detailError:'GitHub request failed (503).',readiness:{label:'x',reasons:[]},codex:{},progress:{findings:{items:[]},events:[]}});
  assert.equal(later.ciAvailable,true);
  // CI read from a capped list of checks is not final, and an empty but capped findings list is not "none".
  const capped=pullSummary({number:1,title:'T',ci:'success',checksComplete:false,readiness:{label:'x',reasons:[]},codex:{},progress:{findings:{incomplete:true,items:[]},events:[]}});
  assert.deepEqual([capped.ciAvailable,capped.ciComplete,capped.findingsIncomplete],[true,false,true]);
});

test('the pull request list says when older pull requests may be missing',async()=>{
  const {connectorTools}=await import('../worker/src/tools.js');
  const pulls=[1,2].map(n=>({number:n,title:`P${n}`,url:'',state:'closed',updatedAt:''}));
  const dashboardData=async({number})=>number?null:{pulls};
  const tools=connectorTools({store:{},config:{},readRepos:null,resolveRepository:async()=>'o/r',dashboardData,pullLimit:2});
  const result=await tools.find(t=>t.name==='list_pull_requests').run({},{token:'t',grantId:'g'});
  assert.equal(result.structuredContent.mayHaveMore,true);
  assert.match(result.content[0].text,/Older pull requests are not listed and may include open ones/);
});

test('an internal failure while listing pull requests reaches the generic handler',async()=>{
  const {connectorTools}=await import('../worker/src/tools.js');
  const pulls=[{number:1,title:'P1',url:'',state:'open',updatedAt:''}];
  const dashboardData=async({number})=>{if(number) throw new Error('storage detail xyz');return {pulls};};
  const tools=connectorTools({store:{},config:{},readRepos:null,resolveRepository:async()=>'o/r',dashboardData,pullLimit:6});
  await assert.rejects(tools.find(t=>t.name==='list_pull_requests').run({},{token:'t',grantId:'g'}),/storage detail xyz/,'not turned into a row with the raw message');
});

test('the card inlines the official MCP Apps client, and nothing from other sites',async()=>{
  const {EXT_APPS_VERSION,EXT_APPS_SCRIPT}=await import('../worker/src/vendor/ext-apps.js');
  const {cardHtml}=await import('../worker/src/card.js');
  assert.equal(EXT_APPS_VERSION,'1.7.5');
  const scope={};
  new Function('globalThis',EXT_APPS_SCRIPT)(scope);
  assert.equal(typeof scope.McpApps.App,'function','the bundle exposes App');
  const html=cardHtml('https://autopilot.example');
  assert.ok(html.includes(EXT_APPS_SCRIPT),'the client is inlined');
  assert.doesNotMatch(html,/<script[^>]+src=/);
  assert.ok(html.includes('Load details')&&html.includes("name:'pull_request_status'"),'an unloaded pull request loads its details through the host');
});

test('only Claude connections get Claude\'s sandbox origin for the card',async()=>{
  const {isClaude,claudeDomain,cardContents}=await import('../worker/src/card.js');
  assert.equal(await claudeDomain('https://example.com/mcp'),'c3d80a4ed901ee05b21755a88273b4a4.claudemcpcontent.com','the example from Claude\'s documentation');
  assert.equal(isClaude({redirectUris:['https://claude.ai/api/mcp/auth_callback']}),true);
  assert.equal(isClaude({redirectUris:['https://claude.com/api/mcp/auth_callback']}),true);
  assert.equal(isClaude({redirectUris:['https://chatgpt.com/connector_platform_oauth_redirect']}),false);
  assert.equal(isClaude({redirectUris:['https://notclaude.ai/cb','not a url']}),false);
  assert.equal(cardContents('https://x.dev').contents[0]._meta.ui.domain,undefined,'other hosts choose their own');
});

test('the card scripts still run when a bundler wraps their functions in __name',async()=>{
  const {cardScript,cardHtml}=await import('../worker/src/card.js');
  const vm=await import('node:vm');
  // What wrangler's esbuild (keepNames) makes of a nested function: a call to its own helper, which the card lacks.
  const bundled=new Function('out',"const report=__name(()=>out.push('ran'),'report');report();");
  const out=[];
  const source=/^<script>([\s\S]*)<\/script>$/.exec(cardScript(bundled,'out'))[1];
  vm.runInNewContext(source,{out});
  assert.deepEqual(out,['ran']);
  // The card's own script carries the helper.
  const scripts=[...cardHtml('https://x.example').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  assert.equal(scripts.filter(s=>s.startsWith('var __name=')).length,1);
});

test('a long finding text is cut with a marker, and open pull requests report more only when there are',async()=>{
  const {findingText,FINDING_TEXT_CUT}=await import('../src/progress.js');
  const long=findingText(`**![P2 Badge](x) Title**\n\n${'a'.repeat(2500)}`);
  assert.ok(long.endsWith(FINDING_TEXT_CUT)&&long.length===2000+FINDING_TEXT_CUT.length);
  assert.equal(findingText('**![P2 Badge](x) Title**\n\nShort.'),'Short.');
  const glob='**<sub><sub>![P2 Badge](x)</sub></sub>  Skip `*.js` files**\n\nThe glob misses them.';
  assert.equal(findingText(glob),'The glob misses them.','a headline with asterisks is still removed');
  const {findingTitle}=await import('../src/progress.js');
  assert.equal(findingTitle(glob),'Skip `*.js` files');
  assert.equal(findingText('**![P2 Badge](x) Title**\n\nReplace `<!-- old -->` with a heading.\n\n<!-- codex-code-review-finding:v1 -->'),'Replace `<!-- old -->` with a heading.','quoted HTML comments stay; Codex markers go');
  const {createGitHub}=await import('../src/github.js');
  const pulls=n=>Array.from({length:n},(_,i)=>({number:i+1,title:`PR ${i+1}`,html_url:`https://github.com/o/r/pull/${i+1}`,draft:false,updated_at:'2026-10-17T00:00:00Z'}));
  const asked=[];
  const client=count=>createGitHub({fetchImpl:async url=>{asked.push(url);return Response.json(pulls(count));}});
  const exact=await client(30).openPulls('o/r');
  assert.deepEqual([exact.pulls.length,exact.mayHaveMore],[30,false]);
  const more=await client(31).openPulls('o/r');
  assert.deepEqual([more.pulls.length,more.mayHaveMore],[30,true]);
  assert.match(asked[0],/per_page=31/);
});

test('a pull request behind its base is something to fix, not to wait on', async () => {
  const {nextStep}=await import('../worker/src/tools.js');
  assert.equal(nextStep({readiness:{state:'not_ready',reasons:['GitHub merge requirements: behind']}}),'fix');
  assert.equal(nextStep({readiness:{state:'not_ready',reasons:['Waiting for Codex']}}),'wait');
});

test('rendered rejected PR exposes enabled retry and keeps merge blocked',()=>{
  const previous=globalThis.document;
  const make=tag=>({tag,children:[],dataset:{},classList:{add(){}},append(...nodes){this.children.push(...nodes);}});
  globalThis.document={createElement:make};
  try {
    const head='a'.repeat(40),anchor=123456;
    const pr={number:281,title:'Archive Bot',state:'open',headSha:head,ci:'unknown',
      readiness:{state:'not_ready',label:'Not ready',reasons:['Codex rejected']},
      codex:{state:'rejected',label:'Codex rejected',retryAnchor:anchor},
      progress:{reviewCount:0,updatesAfterReview:null,currentCompleted:false,events:[]},
      url:'https://github.com/owner/repo/pull/281'};
    let clicked;
    const root=renderPull(pr,{onMerge(){},onCodex(action,item){clicked={action,item};},onCI(){}});
    const walk=n=>[n,...n.children.flatMap(walk)];
    const nodes=walk(root);
    const retry=nodes.find(n=>n.tag==='button'&&n.textContent==='Retry Codex review');
    assert.ok(retry);
    assert.equal(retry.disabled,false);
    assert.equal(nodes.find(n=>n.tag==='button'&&n.textContent==='Merge').disabled,true);
    assert.ok(nodes.some(n=>n.textContent==='❌ Request rejected'));
    retry.onclick();
    assert.equal(clicked.action.retry,true);
    assert.equal(clicked.item.codex.retryAnchor,anchor);
  } finally {if(previous===undefined) delete globalThis.document;else globalThis.document=previous;}
});

test('merged PR renders green Main CI and red experiment in different cells',()=>{
 const previous=globalThis.document;
 globalThis.document={createElement:tag=>({tag,children:[],dataset:{},append(...nodes){this.children.push(...nodes);}})};
 try {
  const url='https://github.com/cryptomanxxx/debatt-ai-open-astronomy-lab/actions/runs/48387758019';
  const root=renderPull({number:40,title:'FITS 006',state:'merged',headSha:'a'.repeat(40),ci:'success',
   readiness:{state:'merged',label:'Merged',reasons:[]},codex:{state:'clear',label:'Clear'},progress:{},
   postMergeCi:{state:'success',sha:'b'.repeat(40),available:true,complete:true},
   postMergeExperiments:{available:true,complete:true,runs:[{name:'One-image FITS pilot',state:'failure',url}]}});
  const status=label=>root.children[0].children.find(c=>c.children[0]?.textContent===label);
  assert.equal(status('Main CI').children[1].textContent,'✅ Passed');
  assert.match(status('Main CI').className,/ci-success/);
  assert.equal(status('Experiment').children[1].textContent,'❌ Failed');
  assert.match(status('Experiment').className,/ci-failure/);
  const walk=n=>[n,...n.children.flatMap(walk)];
  assert.ok(walk(root).some(n=>n.tag==='a'&&n.href===url&&n.textContent==='One-image FITS pilot'));
 } finally {if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('Codex current-head display distinguishes exact SHA, prefix, stale and incomplete evidence',()=>{
 const head='abcdef0123456789abcdef0123456789abcdef01';
 const pr={headSha:head,codex:{state:'clear',commit:head},progress:{truncated:false}};
 assert.equal(codexHeadDisplay(pr).state,'clear');
 assert.equal(codexHeadDisplay({...pr,codex:{state:'clear',commit:head.slice(0,7)}}).state,'unknown');
 assert.equal(codexHeadDisplay({...pr,codex:{state:'clear',commit:'b'.repeat(40)}}).state,'pending');
 for(const state of ['running','requested'])assert.equal(codexHeadDisplay({...pr,codex:{state,commit:head}}).state,'pending');
 assert.equal(codexHeadDisplay({...pr,codex:{state:'findings',commit:head}}).state,'findings');
 assert.equal(codexHeadDisplay({...pr,codex:{state:'clear'}}).state,'unknown');
 assert.equal(codexHeadDisplay({...pr,progress:{truncated:true}}).state,'unknown');
 assert.equal(codexHeadDisplay({...pr,detailError:'Unavailable'}).state,'unknown');
});
test('Codex panel shows original prefix instead of inventing full reviewed SHA',()=>{
 const previous=globalThis.document;
 globalThis.document={createElement:tag=>({tag,children:[],append(...nodes){this.children.push(...nodes);}})};
 try{
  const head='a'.repeat(40);
  const panel=renderCodexHead({headSha:head,codex:{state:'clear',commit:'aaaaaaa'}});
  const walk=n=>[n,...n.children.flatMap(walk)];
  const nodes=walk(panel);
  assert.ok(nodes.some(n=>n.textContent==='aaaaaaa (prefix)'));
  assert.ok(nodes.some(n=>n.textContent.includes('full SHA unverified')));
  assert.ok(!nodes.some(n=>n.className==='codex-status codex-clear'));
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('verified PR-scoped prefix is distinct from full SHA and stale resolution',()=>{
 const head='a'.repeat(40),prefix='aaaaaaa',resolution={scope:'pr-commits',prefix,sha:head};
 const pr={headSha:head,codex:{state:'clear',commit:prefix,prefixResolution:resolution}};
 assert.equal(codexHeadDisplay(pr).state,'prefix-clear');
 for(const patch of [{sha:'b'.repeat(40)},{prefix:'aaaaaaab'},{scope:'repository'}])assert.equal(codexHeadDisplay({...pr,codex:{...pr.codex,prefixResolution:{...resolution,...patch}}}).state,'unknown');
 assert.equal(codexHeadDisplay({...pr,progress:{truncated:true}}).state,'unknown');
});
