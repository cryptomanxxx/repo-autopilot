import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ArsForumStore,FORUM_LIMITS} from '../worker/src/ars-forum-store.js';
function open(path,clock=()=>1000,options={}){
 const db=new DatabaseSync(path);
 const sql={exec(q,...args){const stmt=db.prepare(q);if(q.startsWith('SELECT'))return {toArray:()=>stmt.all(...args)};stmt.run(...args);}};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
 return {db,store:new ArsForumStore(sql,tx,clock,options)};
}
const draft=(id='one',body='Research idea',area='general')=>({id,body,area});
test('repository scoped messages survive database close and reopen, case aliases share scope',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ars-forum-')),path=join(dir,'forum.db');
 let h=open(path);
 try{
  const a=h.store.append('Owner/Repo',draft());
  const b=h.store.append('owner/other',draft('one','Other idea','track:OPA-W'));
  assert.equal(a.sequence,1);assert.equal(b.sequence,1);
  assert.deepEqual(h.store.append('owner/repo',draft()),a);
  assert.throws(()=>h.store.append('owner/repo',draft('one','Changed')));
  h.db.close();h=null;h=open(path);
  assert.deepEqual(h.store.list('OWNER/REPO').records,[a]);
  assert.deepEqual(h.store.list('owner/other').records,[b]);
  assert.deepEqual(h.store.list('owner/unknown').records,[]);
  assert.equal(a.provenance,'synthetic-human-draft');assert.equal(a.dispatchAuthorized,false);
 }finally{if(h)h.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('bounded append, pagination, clock rollback and no partial writes',()=>{
 let now=1000;const h=open(':memory:',()=>now);
 try{
  for(let i=0;i<FORUM_LIMITS.messagesPerRepository;i++)h.store.append('owner/repo',draft('id-'+i));
  assert.throws(()=>h.store.append('owner/repo',draft('overflow')));
  const first=h.store.list('owner/repo',{limit:50});assert.equal(first.records.length,50);assert.equal(first.nextAfter,50);
  assert.equal(h.store.list('owner/repo',{after:50,limit:50}).records[0].sequence,51);
  assert.equal(h.store.list('owner/repo',{after:256}).nextAfter,null);
  h.store.append('owner/other',draft());now=999;
  assert.throws(()=>h.store.append('owner/other',draft('two')));
  assert.equal(h.store.list('owner/other').records.length,1);
  now=1001;
  h.db.exec("CREATE TRIGGER reject_forum BEFORE INSERT ON ars_forum_reference_v1 BEGIN SELECT RAISE(ABORT,'test failure'); END");
  assert.throws(()=>h.store.append('owner/other',draft('two')));
  assert.equal(h.store.list('owner/other').records.length,1);
 }finally{h.db.close();}
});
test('global repository bound and malformed drafts fail closed',()=>{
 const h=open(':memory:');
 try{
  for(let i=0;i<FORUM_LIMITS.repositories;i++)h.store.append('owner/repo-'+i,draft());
  assert.throws(()=>h.store.append('owner/overflow',draft()));
  assert.equal(h.store.append('owner/repo-0',draft('two')).sequence,2);
  for(const p of [{...draft(),repository:'owner/other'},{...draft(),provenance:'agent'},{...draft(),body:' '},{...draft(),body:'x'.repeat(1001)},{...draft(),area:'unknown'},{...draft(),id:''}])assert.throws(()=>h.store.append('owner/repo-0',p));
  let called=false;assert.throws(()=>h.store.append('owner/repo-0',{...draft(),get body(){called=true;return 'x';}}));assert.equal(called,false);
  assert.throws(()=>h.store.list('owner/repo-0',{limit:51}));
  assert.throws(()=>h.store.list('owner/..'));
  assert.equal(h.store.list('owner/repo-0').records.length,2);
 }finally{h.db.close();}
});

test('owner drafts persist independently of synthetic records and name-based references',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ars-owner-')),path=join(dir,'forum.db');
 let h=open(path);
 try{
  h.store.append('github/123',draft('one','Synthetic'));
  h.db.close();h=null;h=open(path,()=>1000,{ownerDrafts:true});
  assert.deepEqual(h.store.list('github/123').records,[]);
  const a=h.store.append('github/123',draft('one','Owner draft'));
  assert.equal(a.provenance,'owner-saved-draft');assert.equal(a.referenceOnly,false);assert.equal(a.dispatchAuthorized,false);
  h.db.close();h=null;h=open(path,()=>1000,{ownerDrafts:true});
  assert.deepEqual(h.store.list('github/123').records,[a]);assert.deepEqual(h.store.list('github/456').records,[]);
  h.db.close();h=null;h=open(path);
  assert.equal(h.store.list('github/123').records[0].body,'Synthetic');
 }finally{if(h)h.db.close();rmSync(dir,{recursive:true,force:true});}
});

test('legacy owner history migrates without loss; replies are durable, scoped and idempotent',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ars-threads-')),path=join(dir,'forum.db');
 let h;
 try{
  const old=new DatabaseSync(path);
  old.exec("CREATE TABLE ars_forum_owner_v1 (repository TEXT NOT NULL, seq INTEGER NOT NULL, id TEXT NOT NULL, area TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(repository,seq), UNIQUE(repository,id)); INSERT INTO ars_forum_owner_v1 VALUES ('github/123',1,'legacy','general','Existing discussion',1000)");
  old.close();
  h=open(path,()=>1000,{ownerDrafts:true});
  const root=h.store.list('github/123').records[0];assert.equal(root.body,'Existing discussion');assert.equal(root.replyTo,undefined);
  const input={...draft('reply','Reply'),replyTo:1};
  const reply=h.store.append('github/123',input);assert.equal(reply.replyTo,1);
  assert.deepEqual(h.store.append('github/123',input),reply);
  for(const [key,p] of [['github/456',input],['github/123',{...draft('bad','Wrong area','track:Other'),replyTo:1}],['github/123',{...draft('bad'),replyTo:2}],['github/123',{...draft('bad'),replyTo:99}],['github/123',draft('reply','Reply')]])assert.throws(()=>h.store.append(key,p));
  h.db.close();h=null;h=open(path,()=>1000,{ownerDrafts:true});
  assert.deepEqual(h.store.list('github/123').records,[root,reply]);
  assert.deepEqual(h.store.list('github/123',{after:1}).records,[reply]);
 }finally{if(h)h.db.close();rmSync(dir,{recursive:true,force:true});}
});
