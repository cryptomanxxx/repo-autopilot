import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeOriginStats, mergeOriginTrailer, readMergeOrigin} from '../worker/public/merge-origin.js';
const args={repository:'owner/repo',number:7,head:'a'.repeat(40)},sha='b'.repeat(40);
const read=(message,actual=sha)=>readMergeOrigin({...args,mergeSha:sha,commit:{sha:actual,commit:{message}}});
test('exact merge commit and head binding for explicit human and AI modes',()=>{
 for(const mode of ['human-approved','autonomous-ai']){
  const trailer=mergeOriginTrailer({...args,mode});
  assert.equal(read('title\n\n'+trailer),mode);
  assert.equal(read(trailer,'c'.repeat(40)),'unknown');
  assert.equal(read(trailer.replace(args.head,'c'.repeat(40))),'unknown');
  assert.equal(read(trailer.replace('owner/repo#7','owner/repo#8')),'unknown');
  assert.equal(read(trailer+'\n'+trailer),'unknown');
  assert.equal(read(trailer+'\nother text'),'unknown');
 }
 assert.equal(read('🤖 AI author'), 'unknown');
 assert.equal(read('historical merge'), 'unknown');
});
test('sample statistics preserve unknowns and exclude open or unavailable records',()=>{
 assert.deepEqual(mergeOriginStats([{number:1,state:'merged',mergeOrigin:'autonomous-ai',mergeOriginAvailable:true},{number:2,state:'merged',mergeOrigin:'human-approved',mergeOriginAvailable:true},{number:3,state:'merged',mergeOriginAvailable:true},{number:4,state:'open'},{number:5,detailError:'unavailable'},{number:1,state:'merged'}]),{merged:3,ai:1,human:1,unknown:1,unavailable:1});
});

test('merged PRs with unavailable details are still counted as merged and unknown',()=>{
 assert.deepEqual(mergeOriginStats([
  {number:1,state:'merged',detailError:'request failed'},
  {number:2,state:'merged',mergeOriginAvailable:false},
  {number:3,state:'merged',mergeOriginAvailable:true},
  {number:4,state:'merged',mergeOriginAvailable:false,mergeOrigin:'autonomous-ai'},
  {number:5,state:'open',detailError:'unavailable'}
 ]),{merged:4,ai:0,human:0,unknown:4,unavailable:4});
});
