// Fixed manifest path on the selected repository's default branch. Read only.
export const PLAN_PATH='research-plan.json';
export const MAX_MANIFEST_PR_REFERENCES=120;
export const DEFAULT_PLAN_READ_LIMIT=24;
export const HOME_PLAN_READ_LIMIT=36;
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
   if(!Array.isArray(progressPrs)||progressPrs.length>MAX_MANIFEST_PR_REFERENCES||progressPrs.some(n=>!Number.isSafeInteger(n)||n<1||n===i.pr)||new Set(progressPrs).size!==progressPrs.length)throw new Error('Invalid progress PR references');
   for(const n of progressPrs)prs.add(n);
   if(prs.size>MAX_MANIFEST_PR_REFERENCES)throw new Error('Too many PR references');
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
export async function readResearchPlan(client,repository,{readLimit=DEFAULT_PLAN_READ_LIMIT,offset=0,expectedSha=null}={}){
 if(!Number.isSafeInteger(readLimit)||readLimit<1||readLimit>HOME_PLAN_READ_LIMIT)throw new Error('Invalid evidence read budget');
 if(!Number.isSafeInteger(offset)||offset<0||offset>=MAX_MANIFEST_PR_REFERENCES||offset%readLimit!==0||offset>0&&expectedSha===null||expectedSha!==null&&!/^[a-f0-9]{40}$/.test(expectedSha))throw new Error('Invalid evidence page');
 const {branch,sha}=await client.head();
 if(expectedSha!==null&&sha!==expectedSha)return {repository,branch,sha,state:'revision-changed',groups:[]};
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
 const items=groups.flatMap(g=>g.items);
 // Completion mappings take priority; preserve every reference in the manifest.
 const numbers=[...new Set([...items.map(i=>i.pr),...items.flatMap(i=>i.progressPrs)].filter(n=>n!==null))];
 if(offset>0&&offset>=numbers.length)return {repository,branch,sha,state:'invalid-page',groups:[]};
 const selected=numbers.slice(offset,offset+readLimit);
 const evidence=new Map();
 // Bounded exact PR reads, independent of dashboard sample; no title-based inference.
 for(let offset=0;offset<selected.length;offset+=4)await Promise.all(selected.slice(offset,offset+4).map(async n=>{
  try{
   const p=await client.api('pulls/'+n);
   const scoped=p.number===n&&p.base?.repo?.full_name?.toLowerCase()===repository.toLowerCase()&&p.base.ref===branch;
   evidence.set(n,scoped&&p.merged===true&&p.state==='closed'&&typeof p.merged_at==='string'&&Number.isFinite(Date.parse(p.merged_at))?'merged':scoped&&p.state==='open'?'open':'unverified');
  }catch(e){if(e?.status===401)throw e;evidence.set(n,'unverified');}
 }));
 return {repository,branch,sha,state:'loaded',evidencePage:{offset,readLimit,nextOffset:offset+selected.length<numbers.length?offset+selected.length:null,entries:selected.map(pr=>({pr,state:evidence.get(pr)||'unverified'}))},evidenceCoverage:{total:numbers.length,attempted:selected.length,limited:selected.length<numbers.length},groups:assessResearchDependencies(groups.map(g=>({...g,items:g.items.map(i=>({...i,progressEvidence:i.progressPrs.map(pr=>({pr,state:evidence.get(pr)||'unverified'})),state:i.pr!==null?evidence.get(i.pr)||'unverified':i.progressPrs.some(n=>['open','merged'].includes(evidence.get(n)))?'partial':i.progressPrs.length?'unverified':'unmapped'}))})))};
}

// PR authors explicitly declare a milestone on its own line. This is a provisional
// association, not authenticated assignment or acceptance evidence.
export function attachOpenResearchPulls(plan,pulls,closedPulls=[]){
 if(plan.state!=='loaded'||!Array.isArray(pulls)||!Array.isArray(closedPulls))return {...plan,livePullsState:'unavailable'};
 const items=plan.groups.flatMap(g=>g.items),known=new Set(items.map(i=>i.id));
 const mapped=new Set(items.flatMap(i=>[i.pr,...(i.progressPrs||[])]));
 const byId=new Map(),seen=new Set();let unmatched=0;
 const sameRepo=name=>typeof name==='string'&&name.toLowerCase()===plan.repository.toLowerCase();
 for(const p of [...closedPulls.slice(0,30),...pulls.slice(0,30)].sort((a,b)=>(b?.number||0)-(a?.number||0))){
  const merged=p?.state==='closed'&&typeof p.merged_at==='string'&&Number.isFinite(Date.parse(p.merged_at));
  if(!Number.isSafeInteger(p?.number)||p.number<1||seen.has(p.number)||(!merged&&p.state!=='open')||
    !sameRepo(p.base?.repo?.full_name)||p.base.ref!==plan.branch)continue;
  seen.add(p.number);
  // Fork PR declarations are not used to associate work with research goals.
  if(!sameRepo(p.head?.repo?.full_name)){unmatched++;continue;}
  if(mapped.has(p.number))continue;
  const lines=typeof p.body==='string'&&p.body.length<=65536?p.body.split(/\r?\n/).filter(l=>l.startsWith('Research-Milestone:')):[];
  const id=lines.length===1?lines[0].slice('Research-Milestone:'.length).trim():null;
  if(!known.has(id)){unmatched++;continue;}
  const list=byId.get(id)||[];
  if(list.length>=8){unmatched++;continue;}
  list.push({pr:p.number,state:merged?'merged':'open'});byId.set(id,list);
 }
 return {...plan,livePullsState:'loaded',livePullsLimited:pulls.length>=30||closedPulls.length>=30||[...byId.values()].some(list=>list.length>=8),unmatchedOpenPulls:unmatched,
  groups:plan.groups.map(g=>({...g,items:g.items.map(i=>({...i,livePulls:byId.get(i.id)||[]}))}))};
}
export async function readResearchPlanWithOpenPulls(client,repository,options){
 const plan=await readResearchPlan(client,repository,options);
 if(plan.state!=='loaded')return plan;
 try{
  const pulls=await client.api('pulls?state=open&base='+encodeURIComponent(plan.branch)+'&per_page=30&sort=updated&direction=desc');
  try{
   const closed=await client.api('pulls?state=closed&base='+encodeURIComponent(plan.branch)+'&per_page=30&sort=updated&direction=desc');
   if(!Array.isArray(closed))throw Error('Invalid closed PR sample');
   return {...attachOpenResearchPulls(plan,pulls,closed),mergedDiscoveryState:'loaded'};
  }catch(e){if(e?.status===401)throw e;return {...attachOpenResearchPulls(plan,pulls),mergedDiscoveryState:'unavailable'};}
 }catch(e){if(e?.status===401)throw e;return {...plan,livePullsState:'unavailable'};}
}
