import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertDeploymentFresh} from '../worker/scripts/deployment-freshness.mjs';
const a='a'.repeat(40),b='b'.repeat(40);
const env={GITHUB_SHA:a,GITHUB_REPOSITORY:'owner/repo',DEFAULT_BRANCH:'main',GH_TOKEN:'test-token'};
const response=(sha=a,ref='refs/heads/main',type='commit')=>new Response(JSON.stringify({ref,object:{sha,type}}));
test('fresh deployment requires the tested SHA to equal the live branch head',async()=>{
 assert.equal(await assertDeploymentFresh(env,async(url,options)=>{
  assert.equal(url,'https://api.github.com/repos/owner/repo/git/ref/heads/main');
  assert.equal(options.headers.Authorization,'Bearer test-token');
  assert.equal(options.redirect,'error');
  return response();
 }),a);
 await assert.rejects(assertDeploymentFresh(env,async()=>response(b)),/Stale deployment blocked/);
});
test('freshness guard fails closed on malformed context or unavailable branch identity',async()=>{
 for(const patch of [{GH_TOKEN:''},{GITHUB_SHA:'bad'},{DEFAULT_BRANCH:''},{GITHUB_REPOSITORY:'bad'}])await assert.rejects(assertDeploymentFresh({...env,...patch},async()=>assert.fail('Unexpected request')),/context unavailable/);
 for(const factory of [()=>response('bad'),()=>response(a,'refs/heads/other'),()=>response(a,'refs/heads/main','tag'),()=>new Response('denied',{status:403}),()=>new Response('not json'),()=>{throw Error('network failed');}])await assert.rejects(assertDeploymentFresh(env,async()=>factory()));
});
test('Worker deployment retains serialized concurrency and checks freshness immediately before deploy',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/chat-worker.yml',import.meta.url),'utf8');
 assert.match(workflow,/cancel-in-progress: false/);
 assert.match(workflow,/node worker\/scripts\/deployment-freshness\.mjs\n\s+npx --yes "wrangler@\$WRANGLER_VERSION" deploy/);
 assert.match(workflow,/GH_TOKEN: \$\{\{ github.token \}\}/);
 assert.match(workflow,/ref: \$\{\{ github.sha \}\}/);
});
