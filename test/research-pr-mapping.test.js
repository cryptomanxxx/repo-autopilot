import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeResearchPrMapping as propose} from '../worker/src/research-pr-mapping.js';
import {MAX_MANIFEST_PR_REFERENCES} from '../worker/src/research-plan.js';
const repository='owner/repo',planSha='a'.repeat(40),headSha='b'.repeat(40);
const plan={repository,sha:planSha,branch:'main'};
const session={repository,planSha,sessionId:'session-1',revision:2,updatedAt:2000,deadline:901000,stopRequested:false,clockFault:false,milestoneIds:['one','two'],agents:[{agentId:'agent-1',milestoneId:'one',revision:1,status:'reserved',pr:null}]};
const assignment={repository,planSha,sessionId:'session-1',sessionRevision:2,agentId:'agent-1',agentRevision:1,milestoneId:'one',headRef:'symphony/session-1/agent-1',headSha};
const pull={number:154,state:'open',merged:false,base:{repo:{full_name:repository},ref:'main'},head:{repo:{full_name:repository},ref:assignment.headRef,sha:headSha}};
const manifest={version:1,extension:'preserve',groups:[{title:'Track',source:'docs/plan.md',items:[{id:'one',label:'First',pr:null,dependsOn:[],extra:'preserve'},{id:'two',label:'Second',pr:100,progressPrs:[101]}]}]};
const run=extra=>propose({plan,session,assignment,pull,manifest,now:3000,...extra});
test('proposes only partial mapping with pinned revisions without mutating input',()=>{
 const before=JSON.stringify(manifest),r=run();
 assert.equal(r.state,'proposal');assert.equal(r.expectedPlanSha,planSha);assert.equal(r.expectedHeadSha,headSha);
 assert.equal(r.writeAuthorized,false);assert.equal(r.dispatchAuthorized,false);
 assert.equal(r.manifest.groups[0].items[0].pr,null);
 assert.deepEqual(r.manifest.groups[0].items[0].progressPrs,[154]);
 assert.equal(r.manifest.groups[0].items[0].extra,'preserve');assert.equal(r.manifest.extension,'preserve');
 assert.deepEqual(r.manifest.groups[0].items[1],manifest.groups[0].items[1]);assert.equal(JSON.stringify(manifest),before);
});
test('wrong scope, stale revisions, expired or stopped sessions fail closed',()=>{
 for(const patch of [{repository:'other/repo'},{sessionId:'other'},{sessionRevision:1},{planSha:headSha},{agentRevision:2},{milestoneId:'two'}])assert.equal(run({assignment:{...assignment,...patch}}).state,'blocked');
 for(const patch of [{stopRequested:true},{clockFault:true}])assert.equal(run({session:{...session,...patch}}).state,'blocked');
 assert.equal(run({now:session.deadline}).state,'blocked');assert.equal(run({now:1999}).state,'blocked');
});
test('wrong fork, branch, head SHA or terminal PR cannot be associated',()=>{
 for(const patch of [{state:'closed'},{number:0},{head:{...pull.head,sha:planSha}},{head:{...pull.head,repo:{full_name:'fork/repo'}}},{base:{...pull.base,ref:'other'}}])assert.equal(run({pull:{...pull,...patch}}).state,'blocked');
});
test('terminal agent and conflicting existing reservation cannot map PR',()=>{
 for(const patch of [{status:'completed'},{pr:155}])assert.equal(run({session:{...session,agents:[{...session.agents[0],...patch}]}}).state,'blocked');
 assert.equal(run({session:{...session,agents:[...session.agents,{agentId:'other',pr:154}]}}).state,'blocked');
});
function withItems(a,b={}){return {...manifest,groups:[{...manifest.groups[0],items:[{...manifest.groups[0].items[0],...a},{...manifest.groups[0].items[1],...b}]}]};}
test('duplicate mapping is idempotent and cross-milestone conflict is rejected',()=>{
 assert.equal(run({manifest:withItems({progressPrs:[154]})}).state,'already_mapped');
 assert.equal(run({manifest:withItems({},{progressPrs:[154]})}).reason,'pr_conflict');
 assert.equal(run({manifest:withItems({pr:155})}).state,'blocked');
});
test('manifest capacity and malformed references remain bounded',()=>{
 const long=Array.from({length:MAX_MANIFEST_PR_REFERENCES-2},(_,i)=>200+i);
 assert.equal(run({manifest:withItems({progressPrs:long.slice(0,-1)})}).state,'proposal');
 assert.equal(run({manifest:withItems({progressPrs:long})}).reason,'manifest_limit');
 assert.equal(run({manifest:withItems({progressPrs:[1,1]})}).reason,'manifest_invalid');
});
