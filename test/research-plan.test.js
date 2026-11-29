import test from 'node:test';
import assert from 'node:assert/strict';
import {researchPlanModel} from '../worker/public/research-plan.js';
import {validateResearchManifest,readResearchPlan} from '../worker/src/research-plan.js';
const repository='owner/repo',sha='a'.repeat(40);
const manifest={version:1,groups:[{title:'Track',source:'docs/plan.md',items:[{id:'one',label:'Reference implementation',pr:100},{id:'two',label:'Future work',pr:null}]}]};
function client(pull,body=manifest){const bytes=new TextEncoder().encode(JSON.stringify(body));return {head:async()=>({branch:'main',sha}),api:async path=>path.startsWith('contents/')?{type:'file',encoding:'base64',size:bytes.length,content:btoa(String.fromCharCode(...bytes))}:pull};}
const merged={number:100,base:{ref:'main',repo:{full_name:repository}},merged:true,state:'closed',merged_at:'2026-11-29T00:00:00Z'};
test('exact historical merged PR on selected default branch is verified',async()=>{const r=await readResearchPlan(client(merged),repository);assert.equal(r.groups[0].items[0].state,'merged');assert.equal(r.groups[0].items[1].state,'unmapped');assert.equal(researchPlanModel('other/repo',r),null);});
test('wrong branch, repository and unmerged PR cannot earn a check',async()=>{for(const patch of [{base:{ref:'other',repo:{full_name:repository}}},{base:{ref:'main',repo:{full_name:'other/repo'}}},{merged:false},{merged_at:null}])assert.equal((await readResearchPlan(client({...merged,...patch}),repository)).groups[0].items[0].state,'unverified');});
test('manifest rejects duplicate IDs and unsafe source path',()=>{assert.throws(()=>validateResearchManifest({version:1,groups:[{...manifest.groups[0],source:'../secret.md'}]}));assert.throws(()=>validateResearchManifest({version:1,groups:[{...manifest.groups[0],items:[manifest.groups[0].items[0],manifest.groups[0].items[0]]}]}));});
test('missing manifest is explicit',async()=>{const c=client(merged);c.api=async()=>{throw Object.assign(new Error('missing'),{status:404});};assert.equal((await readResearchPlan(c,repository)).state,'missing');});
