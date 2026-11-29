// Fixed manifest path on the selected repository's default branch. Read only.
export const PLAN_PATH='research-plan.json';
const safePath=s=>typeof s==='string'&&s.length<=160&&/^[\w.-]+(?:\/[\w.-]+)*\.md$/i.test(s)&&!s.split('/').some(p=>p==='.'||p==='..');
const clean=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
export function validateResearchManifest(m){
 if(m?.version!==1||!Array.isArray(m.groups)||m.groups.length<1||m.groups.length>12)throw new Error('Invalid research manifest');
 const seen=new Set(),prs=new Set();
 const groups=m.groups.map(g=>{
  if(!clean(g?.title,120)||!safePath(g.source)||!Array.isArray(g.items)||!g.items.length)throw new Error('Invalid research group');
  return {title:g.title,source:g.source,items:g.items.map(i=>{
   if(!clean(i?.id,100)||!clean(i.label,1200)||seen.has(i.id)||seen.size>=120)throw new Error('Invalid milestone');
   seen.add(i.id);
   if(i.pr!==null&&(!Number.isSafeInteger(i.pr)||i.pr<1))throw new Error('Invalid PR reference');
   if(i.pr!==null)prs.add(i.pr);
   const progressPrs=Object.hasOwn(i,'progressPrs')?i.progressPrs:[];
   if(!Array.isArray(progressPrs)||progressPrs.length>8||progressPrs.some(n=>!Number.isSafeInteger(n)||n<1||n===i.pr)||new Set(progressPrs).size!==progressPrs.length)throw new Error('Invalid progress PR references');
   for(const n of progressPrs)prs.add(n);
   if(prs.size>24)throw new Error('Too many PR references');
   const dependsOn=Object.hasOwn(i,'dependsOn')?i.dependsOn:null;
   if(Object.hasOwn(i,'dependsOn')&&(!Array.isArray(dependsOn)||dependsOn.length>16||dependsOn.some(id=>!clean(id,100))||new Set(dependsOn).size!==dependsOn.length))throw new Error('Invalid milestone dependencies');
   return {id:i.id,label:i.label,pr:i.pr,progressPrs,dependsOn};
  })};
 });
 const byId=new Map(groups.flatMap(g=>g.items.map(i=>[i.id,i])));
 const active=new Set(),done=new Set();
 function visit(id){
  if(active.has(id))throw new Error('Circular milestone dependency');
  if(done.has(id))return;
  active.add(id);
  for(const dep of byId.get(id).dependsOn||[]){
   if(dep===id||!byId.has(dep))throw new Error('Unknown or self milestone dependency');
   visit(dep);
  }
  active.delete(id);done.add(id);
 }
 for(const id of byId.keys())visit(id);
 return groups;
}
// Merge evidence only. A missing declaration is unknown, not an independent task.
// Transitive prerequisites must also have explicit declarations and verified merges.
export function assessResearchDependencies(groups){
 const items=new Map(groups.flatMap(g=>g.items.map(i=>[i.id,i])));
 const memo=new Map();
 function assess(id){
  if(memo.has(id))return memo.get(id);
  const i=items.get(id);
  if(i.dependsOn===null){const r={dependencyState:'unknown',waitingFor:[],unknownDependencies:[id]};memo.set(id,r);return r;}
  const waiting=new Set(),unknown=new Set();
  for(const dep of i.dependsOn){
   const prerequisite=items.get(dep),r=assess(dep);
   if(prerequisite.state!=='merged')waiting.add(dep);
   for(const x of r.waitingFor)waiting.add(x);
   for(const x of r.unknownDependencies)unknown.add(x);
  }
  const r={dependencyState:waiting.size?'waiting':unknown.size?'unknown':'merge-prerequisites-met',waitingFor:[...waiting],unknownDependencies:[...unknown]};
  memo.set(id,r);return r;
 }
 return groups.map(g=>({...g,items:g.items.map(i=>({...i,...assess(i.id)}))}));
}
export async function readResearchPlan(client,repository){
 const {branch,sha}=await client.head();
 let file;
 try{file=await client.api('contents/'+PLAN_PATH+'?ref='+encodeURIComponent(sha));}
 catch(e){if(e?.status===404)return {repository,branch,sha,state:'missing',groups:[]};throw e;}
 let groups;
 try{
  if(file?.type!=='file'||file.encoding!=='base64'||!Number.isSafeInteger(file.size)||file.size<1||file.size>65536||typeof file.content!=='string'||file.content.length>100000)throw new Error('Invalid file');
  const bytes=Uint8Array.from(atob(file.content.replace(/\s/g,'')),c=>c.charCodeAt(0));
  if(bytes.length!==file.size)throw new Error('Size mismatch');
  groups=validateResearchManifest(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
 }catch{return {repository,branch,sha,state:'invalid',groups:[]};}
 const numbers=[...new Set(groups.flatMap(g=>g.items.flatMap(i=>[i.pr,...i.progressPrs])).filter(n=>n!==null))];
 const evidence=new Map();
 // Bounded exact PR reads, independent of dashboard sample; no title-based inference.
 for(let offset=0;offset<numbers.length;offset+=4)await Promise.all(numbers.slice(offset,offset+4).map(async n=>{
  try{
   const p=await client.api('pulls/'+n);
   const scoped=p.number===n&&p.base?.repo?.full_name?.toLowerCase()===repository.toLowerCase()&&p.base.ref===branch;
   evidence.set(n,scoped&&p.merged===true&&p.state==='closed'&&typeof p.merged_at==='string'&&Number.isFinite(Date.parse(p.merged_at))?'merged':scoped&&p.state==='open'?'open':'unverified');
  }catch(e){if(e?.status===401)throw e;evidence.set(n,'unverified');}
 }));
 return {repository,branch,sha,state:'loaded',groups:assessResearchDependencies(groups.map(g=>({...g,items:g.items.map(i=>({...i,progressEvidence:i.progressPrs.map(pr=>({pr,state:evidence.get(pr)||'unverified'})),state:i.pr!==null?evidence.get(i.pr)||'unverified':i.progressPrs.some(n=>['open','merged'].includes(evidence.get(n)))?'partial':i.progressPrs.length?'unverified':'unmapped'}))})))};
}
