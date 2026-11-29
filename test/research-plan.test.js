import test from 'node:test';
import assert from 'node:assert/strict';
import {researchPlanModel} from '../worker/public/research-plan.js';
const repository='cryptomanxxx/repo-autopilot';
const snapshot={repository,details:[{number:140,state:'merged',mergedAt:'2026-11-29T00:00:00Z'},{number:139,state:'open',ci:'success'}]};
const items=s=>researchPlanModel(repository,s).flatMap(g=>g.items);
test('only mapped merged PR with timestamp earns a check',()=>{const m=items(snapshot);assert.equal(m.find(i=>i.pr===140).state,'merged');assert.equal(m.find(i=>i.pr===139).state,'open');assert.equal(m.find(i=>i.pr===138).state,'unverified');assert.ok(m.filter(i=>i.pr===null).every(i=>i.state==='planned'));});
test('foreign, failed and invalidated snapshots cannot earn checks',()=>{assert.equal(researchPlanModel('other/repo',snapshot),null);for(const patch of [{repository:'other/repo'},{failed:true},{invalidated:true}])assert.ok(items({...snapshot,...patch}).every(i=>i.state!=='merged'));});
test('missing timestamp or detail failure never earns a check',()=>{for(const patch of [{mergedAt:null},{detailError:'unavailable'},{state:'closed'}])assert.equal(items({...snapshot,details:[{...snapshot.details[0],...patch}]}).find(i=>i.pr===140).state,'unverified');});
