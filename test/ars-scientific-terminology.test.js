import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ARS_ROLES,ARS_DEFAULT_WEIGHTS} from '../worker/public/ars-roles.js';
test('Scientific Agents replaces the visible discussion role without changing its contract',()=>{
 const role=ARS_ROLES.find(r=>r.id==='discussion');
 assert.equal(ARS_ROLES.length,5);
 assert.equal(role.label,'Scientific Agents');
 assert.equal(ARS_DEFAULT_WEIGHTS.discussion,10);
 assert.deepEqual(role.outputs,['forum-proposal']);
 const html=readFileSync(new URL('../worker/public/index.html',import.meta.url),'utf8');
 assert.match(html,/Scientific Agents/);
 assert.doesNotMatch(html,/Discussion Agents/);
});
