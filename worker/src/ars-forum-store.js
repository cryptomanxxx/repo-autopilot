// Isolated SQLite reference only. Caller supplies trusted repository scope,
// clock and synchronous serialized rollback transaction. No production binding.
export const FORUM_LIMITS=Object.freeze({repositories:32,messagesPerRepository:256,bodyBytes:4096});
const repositoryKey=v=>{
 if(typeof v!=='string'||!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(v)||v.split('/').some(s=>s==='.'||s==='..'))throw Error('Invalid repository');
 return v.toLowerCase();
};
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
const area=v=>typeof v==='string'&&(v==='general'||v.startsWith('track:')&&v.slice(6).trim().length>0&&v.length<=126)&&!/[\u0000-\u001f\u007f]/.test(v);
const timestamp=v=>Number.isSafeInteger(v)&&v>=0;
const fields=['id','area','body'];
function draft(input){
 if(!input||typeof input!=='object')throw Error('Invalid draft');
 const d=Object.getOwnPropertyDescriptors(input);
 if(Reflect.ownKeys(d).length!==fields.length||!fields.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],'value')))throw Error('Invalid draft');
 const o=Object.fromEntries(fields.map(k=>[k,d[k].value]));
 if(!token(o.id)||!area(o.area)||typeof o.body!=='string'||!o.body.trim()||o.body.length>1000||new TextEncoder().encode(o.body).length>FORUM_LIMITS.bodyBytes)throw Error('Invalid draft');
 return o;
}
export class ArsForumStore{
 constructor(sql,transaction,clock){
  this.sql=sql;this.transaction=transaction;this.clock=clock;
  sql.exec('CREATE TABLE IF NOT EXISTS ars_forum_reference_v1 (repository TEXT NOT NULL, seq INTEGER NOT NULL, id TEXT NOT NULL, area TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(repository,seq), UNIQUE(repository,id))');
 }
 // Trusted scope is separate from the untrusted draft. Only synthetic human
 // drafts are represented; no claims about real authors or authenticated agents.
 append(repository,input){
  const key=repositoryKey(repository),d=draft(input);
  return this.transaction(()=>{
   const existing=this.sql.exec('SELECT seq,id,area,body,created_at FROM ars_forum_reference_v1 WHERE repository=? AND id=?',key,d.id).toArray()[0];
   if(existing){
    if(existing.area!==d.area||existing.body!==d.body)throw Error('Conflicting draft ID');
    return this.record(key,existing);
   }
   const head=this.sql.exec('SELECT seq,created_at FROM ars_forum_reference_v1 WHERE repository=? ORDER BY seq DESC LIMIT 1',key).toArray()[0];
   if(!head){
    const count=this.sql.exec('SELECT COUNT(DISTINCT repository) AS n FROM ars_forum_reference_v1').toArray()[0].n;
    if(count>=FORUM_LIMITS.repositories)throw Error('Repository limit reached');
   }
   const now=this.clock(),seq=(head?.seq??0)+1;
   if(!timestamp(now)||head&&now<head.created_at||!Number.isSafeInteger(seq)||seq<1||seq>FORUM_LIMITS.messagesPerRepository)throw Error('Forum limit or clock fault');
   this.sql.exec('INSERT INTO ars_forum_reference_v1(repository,seq,id,area,body,created_at) VALUES(?,?,?,?,?,?)',key,seq,d.id,d.area,d.body,now);
   return this.record(key,{seq,id:d.id,area:d.area,body:d.body,created_at:now});
  });
 }
 record(repository,row){
  return {repository,sequence:row.seq,id:row.id,area:row.area,body:row.body,createdAt:row.created_at,provenance:'synthetic-human-draft',referenceOnly:true,dispatchAuthorized:false};
 }
 list(repository,{after=0,limit=20}={}){
  const key=repositoryKey(repository);
  if(!Number.isSafeInteger(after)||after<0||after>FORUM_LIMITS.messagesPerRepository||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('Invalid page');
  return this.transaction(()=>{
   const rows=this.sql.exec('SELECT seq,id,area,body,created_at FROM ars_forum_reference_v1 WHERE repository=? AND seq>? ORDER BY seq LIMIT ?',key,after,limit+1).toArray();
   const records=rows.slice(0,limit).map(r=>this.record(key,r));
   return {repository:key,records,nextAfter:rows.length>limit?records.at(-1).sequence:null,referenceOnly:true,dispatchAuthorized:false};
  });
 }
}
