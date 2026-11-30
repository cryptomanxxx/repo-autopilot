// Client-local observation differences, never inferred PR creation or merge times.
const refs=(i,key)=>(i[key]||[]).map(p=>[p.pr,p.state]).sort((a,b)=>a[0]-b[0]);
const normalized=v=>Array.isArray(v)?[...new Set(v)].sort():null;
const signature=i=>JSON.stringify([i.state,i.pr,i.dependencyState,i.label,refs(i,'progressEvidence'),normalized(i.dependsOn),normalized(i.waitingFor),normalized(i.unknownDependencies)]);
export const HIGHLIGHT_MS=15000;
export function researchChanges(previous,current){
 if(previous?.state!=='loaded'||current?.state!=='loaded'||previous.repository!==current.repository)return [];
 const old=new Map(previous.groups.flatMap(g=>g.items.map(i=>[i.id,i])));
 const compareLive=previous.livePullsState==='loaded'&&current.livePullsState==='loaded';
 const changes=[];
 for(const g of current.groups)for(const i of g.items){
  const before=old.get(i.id);
  if(!before){changes.push({id:i.id,kind:'new',label:'New milestone'});continue;}
  const priorOpen=new Set([...(before.livePulls||[]).filter(p=>p.state==='open'),...(before.progressEvidence||[]).filter(p=>p.state==='open')].map(p=>p.pr));
  if(before.state==='open')priorOpen.add(before.pr);
  const added=[...(compareLive?(i.livePulls||[]).filter(p=>p.state==='open'):[]),...(i.progressEvidence||[]).filter(p=>p.state==='open'),...(i.state==='open'?[{pr:i.pr}]:[])].find(p=>!priorOpen.has(p.pr));
  const newlyMerged=[...(i.progressEvidence||[]),...(compareLive?i.livePulls||[]:[])].find(p=>p.state==='merged'&&priorOpen.has(p.pr));
  if(newlyMerged){changes.push({id:i.id,kind:'merged',label:'Merge observed for PR #'+newlyMerged.pr});continue;}
  if(added){changes.push({id:i.id,kind:'open',label:'Newly observed PR #'+added.pr});continue;}
  if(i.state==='merged'&&before.state!=='merged'){changes.push({id:i.id,kind:'merged',label:'Merge evidence verified'});continue;}
  if(signature(i)!==signature(before)||compareLive&&JSON.stringify(refs(i,'livePulls'))!==JSON.stringify(refs(before,'livePulls'))){
   changes.push({id:i.id,kind:'updated',label:'Evidence updated'});
  }
 }
 return changes;
}
