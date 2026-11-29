import test from 'node:test';
import assert from 'node:assert/strict';
import {projectResearchAgentActivity as project} from '../worker/src/research-agent-activity.js';
const repository='owner/repo',planSha='a'.repeat(40);
const plan={state:'loaded',repository,sha:planSha,groups:[{items:[{id:'one'},{id:'two'}]}]};
const session={repository,planSha,sessionId:'session-1',startedAt:1000,deadline:121000,maxAgents:1};
const observation={repository,planSha,sessionId:'session-1',agentId:'agent-1',milestoneId:'one',revision:1,observedAt:2000,status:'running',pr:42};
const run=(observations=[observation],now=3000,override={})=>project({plan,session,observations,now,...override});
test('reference projection links activity to exact pinned milestone without live authority',()=>{
 const r=run();assert.equal(r.state,'reference');assert.equal(r.activities[0].status,'running');assert.equal(r.activities[0].pr,42);assert.equal(r.liveVerified,false);assert.equal(r.dispatchAuthorized,false);
});
test('wrong repository, session, revision or milestone scope is rejected',()=>{
 for(const patch of [{repository:'other/repo'},{sessionId:'other'},{planSha:'b'.repeat(40)},{milestoneId:'unknown'},{revision:0},{observedAt:4000},{pr:-1}]){
  const r=run([{...observation,...patch}]);assert.equal(r.state,'unavailable');assert.deepEqual(r.activities,[]);
 }
 assert.equal(run([observation],3000,{session:{...session,planSha:'b'.repeat(40)}}).state,'unavailable');
});
test('stale or expired running activity is unconfirmed, not cancelled',()=>{
 assert.equal(run([observation],62000).activities[0].status,'running');
 assert.equal(run([observation],62001).activities[0].status,'unconfirmed');
 assert.equal(run([{...observation,observedAt:120000}],121000).activities[0].status,'unconfirmed');
});
test('replays, reversed timestamps, reassignment and terminal revival fail closed',()=>{
 for(const next of [{...observation},{...observation,revision:2,observedAt:1999},{...observation,revision:2,milestoneId:'two'}])assert.equal(run([observation,next]).state,'unavailable');
 assert.equal(run([{...observation,status:'completed'},{...observation,revision:2}]).state,'unavailable');
});
test('concurrency ceiling applies to current reservations and running agents',()=>{
 const next={...observation,agentId:'agent-2',milestoneId:'two',status:'reserved'};
 assert.equal(run([observation,next]).state,'unavailable');
 const r=run([observation,{...observation,revision:2,status:'completed'},next]);
 assert.equal(r.state,'reference');assert.deepEqual(r.activities.map(a=>a.status),['completed','reserved']);
});
test('empty journal is not proof of no live agents; malformed input stays unavailable',()=>{
 assert.equal(run([]).liveVerified,false);assert.equal(run(null).state,'unavailable');assert.equal(run([observation],NaN).state,'unavailable');
});
