import test from 'node:test';
import assert from 'node:assert/strict';
import {researchChanges,HIGHLIGHT_MS} from '../worker/public/research-changes.js';
const item={id:'one',label:'One',pr:null,state:'unmapped',progressEvidence:[],livePulls:[]};
const snap=(items=[item],extra={})=>({repository:'owner/repo',state:'loaded',livePullsState:'loaded',groups:[{items}],...extra});
test('initial snapshot and repository changes do not trigger highlights',()=>{
 assert.deepEqual(researchChanges(null,snap()),[]);
 assert.deepEqual(researchChanges(snap(),snap([{...item,state:'merged'}],{repository:'other/repo'})),[]);
 assert.deepEqual(researchChanges(snap([],{state:'error'}),snap()),[]);
});
test('new open PR changes only its own milestone and does not infer a creation timestamp',()=>{
 const two={...item,id:'two'};
 assert.deepEqual(researchChanges(snap([item,two]),snap([item,{...two,livePulls:[{pr:158,state:'open'}]}])),[{id:'two',kind:'open',label:'Newly observed PR #158'}]);
});
test('verified completion and changed partial evidence are separate signals',()=>{
 assert.deepEqual(researchChanges(snap(),snap([{...item,state:'merged',pr:158}]))[0].kind,'merged');
 assert.deepEqual(researchChanges(snap(),snap([{...item,state:'partial',progressEvidence:[{pr:158,state:'merged'}]}]))[0].kind,'updated');
});
test('unchanged snapshots and reordered PR references do not trigger a pulse',()=>{
 const a={...item,livePulls:[{pr:1,state:'open'},{pr:2,state:'open'}]};
 assert.deepEqual(researchChanges(snap([a]),snap([{...a,livePulls:[...a.livePulls].reverse()}])),[]);
 assert.equal(HIGHLIGHT_MS,15000);
});
test('unavailable live reads do not imply closure or new PRs on recovery',()=>{
 const a={...item,livePulls:[{pr:158,state:'open'}]};
 const offline=snap([item],{livePullsState:'unavailable'});
 assert.deepEqual(researchChanges(snap([a]),offline),[]);
 assert.deepEqual(researchChanges(offline,snap([a])),[]);
});
test('new milestones and changed prerequisites are identified without altering snapshots',()=>{
 const before=snap(),after=snap([{...item,dependencyState:'waiting'},{...item,id:'two'}]);
 const copy=JSON.stringify(after);
 assert.deepEqual(researchChanges(before,after).map(c=>c.kind),['updated','new']);
 assert.equal(JSON.stringify(after),copy);
});

test('individual prerequisite changes trigger updates even with unchanged aggregate state',()=>{
 const a={...item,dependencyState:'waiting',dependsOn:['a','b'],waitingFor:['a','b'],unknownDependencies:['x','y']};
 for(const patch of [{dependsOn:['a','c']},{waitingFor:['b']},{unknownDependencies:['x']}])assert.deepEqual(researchChanges(snap([a]),snap([{...a,...patch}])),[{id:'one',kind:'updated',label:'Evidence updated'}]);
 assert.deepEqual(researchChanges(snap([a]),snap([{...a,dependsOn:['b','a'],waitingFor:['b','a'],unknownDependencies:['y','x']} ])),[]);
 assert.equal(researchChanges(snap([{...item,dependsOn:null}]),snap([{...item,dependsOn:[]}]))[0].kind,'updated');
});
