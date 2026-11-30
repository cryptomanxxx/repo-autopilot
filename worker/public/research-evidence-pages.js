// Read-only browser accumulation. Never mix revisions, repositories or page order.
const refs=groups=>{const items=groups.flatMap(g=>g.items);return [...new Set([...items.map(i=>i.pr),...items.flatMap(i=>i.progressPrs)].filter(n=>n!==null))];};
const structure=groups=>JSON.stringify(groups.map(g=>[g.title,g.source,g.items.map(i=>[i.id,i.label,i.pr,i.progressPrs,i.dependsOn])]));
export function accumulateEvidence(previous,page){
 if(page?.state!=='loaded'||!Array.isArray(page.groups)||!page.evidencePage)throw Error('Evidence page unavailable');
 const p=page.evidencePage,numbers=refs(page.groups),limit=p.readLimit,offset=previous?previous.evidencePage.nextOffset:0;
 if(!Number.isSafeInteger(limit)||limit<1||limit>36||numbers.length>120||offset===null||p.offset!==offset||!Array.isArray(p.entries)||!(/^[a-f0-9]{40}$/.test(page.sha)))throw Error('Invalid evidence page');
 if(previous&&(previous.repository!==page.repository||previous.branch!==page.branch||previous.sha!==page.sha||previous.evidencePage.readLimit!==limit||structure(previous.groups)!==structure(page.groups)))throw Error('Evidence revision mismatch');
 const expected=numbers.slice(offset,offset+limit);
 const next=offset+expected.length<numbers.length?offset+expected.length:null;
 if(p.nextOffset!==next||p.entries.length!==expected.length||p.entries.some((e,i)=>e?.pr!==expected[i]||!['merged','open','unverified'].includes(e.state)))throw Error('Invalid evidence entries');
 const entries=[...(previous?.evidencePage.entries||[]),...p.entries];
 if(entries.length!==offset+expected.length||new Set(entries.map(e=>e.pr)).size!==entries.length)throw Error('Overlapping evidence pages');
 const evidence=new Map(entries.map(e=>[e.pr,e.state]));
 const groups=page.groups.map(g=>({...g,items:g.items.map(i=>({...i,progressEvidence:i.progressPrs.map(pr=>({pr,state:evidence.get(pr)||'unverified'})),state:i.pr!==null?evidence.get(i.pr)||'unverified':i.progressPrs.some(n=>['open','merged'].includes(evidence.get(n)))?'partial':i.progressPrs.length?'unverified':'unmapped'}))}));
 // Recompute dependency state using all accumulated observations, never per-page derived state.
 const byId=new Map(groups.flatMap(g=>g.items.map(i=>[i.id,i]))),memo=new Map(),active=new Set();
 function assess(id){
  if(memo.has(id))return memo.get(id);
  const i=byId.get(id);if(!i||active.has(id))throw Error('Invalid dependency graph');
  active.add(id);
  const waiting=new Set(),unknown=new Set();
  if(i.dependsOn===null)unknown.add(id);
  else for(const dep of i.dependsOn){const d=assess(dep);if(byId.get(dep).state!=='merged')waiting.add(dep);for(const n of d.waitingFor)waiting.add(n);for(const n of d.unknownDependencies)unknown.add(n);}
  active.delete(id);
  const result={dependencyState:waiting.size?'waiting':unknown.size?'unknown':'merge-prerequisites-met',waitingFor:[...waiting],unknownDependencies:[...unknown]};memo.set(id,result);return result;
 }
 return {...page,evidencePage:{offset:0,readLimit:limit,nextOffset:next,entries},evidenceCoverage:{total:numbers.length,attempted:entries.length,limited:next!==null},groups:groups.map(g=>({...g,items:g.items.map(i=>({...i,...assess(i.id)}))}))};
}

// One sequential traversal per refresh: at most five pages / 120 distinct refs.
// A stopped or failed traversal never retries itself.
export async function collectEvidencePages({previous=null,shouldContinue,readPage,onPage}){
 let snapshot=previous;
 for(let pages=0;pages<5;pages++){
  if(!shouldContinue()||(snapshot&&snapshot.evidencePage?.nextOffset==null))return snapshot;
  const page=await readPage(snapshot);
  if(!shouldContinue()||page===null)return snapshot;
  if(page.state!=='loaded'){
   if(snapshot)throw Error('Evidence continuation unavailable');
   onPage(page);return page;
  }
  snapshot=accumulateEvidence(snapshot,page);
  onPage(snapshot);
  if(snapshot.evidencePage.nextOffset===null)return snapshot;
 }
 throw Error('Evidence page limit exceeded');
}
export function evidenceCoverageLabel(snapshot){
 const c=snapshot?.evidenceCoverage;
 if(!c||!Number.isSafeInteger(c.total)||!Number.isSafeInteger(c.attempted)||c.total<0||c.total>120||c.attempted<0||c.attempted>c.total)return '';
 const percent=c.total?Math.floor(100*c.attempted/c.total):100;
 const entries=snapshot.evidencePage?.entries;
 const unknown=Array.isArray(entries)&&entries.length===c.attempted?entries.filter(e=>e.state==='unverified').length:null;
 return 'Evidence coverage: '+c.attempted+'/'+c.total+' ('+percent+'%) attempted'+(unknown===null?'':' · '+unknown+' attempted references unverified');
}
