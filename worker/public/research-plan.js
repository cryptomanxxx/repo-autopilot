// Read-only curated plan; no agent actions or automatic authorization.
const REPO='cryptomanxxx/repo-autopilot';
const groups=[
 ['RA-CLOUD',[
  ['Local runtime reference qualification',126],['OCI local key qualification reference',135],['Account cost and quota evidence documentation',136],['Operational cost guardrails reference',137],
  ['Durable operational budget',null],['Verified account cost and effective read-only IAM',null],['Trusted read permit',null],['Authenticated OCI observation',null],['Controlled provisioning',null],['Automatic retry activation',null]]],
 ['RA-SYMPHONY',[
  ['Session configuration preview',138],['Deadline and concurrency reference',139],['Adaptive preview and benchmark roadmap',140],
  ['Durable session journal',null],['Adaptive scaling algorithm',null],['Reproducible benchmark schema and evidence archive',null],['Task allocation and isolated workspaces',null],['Token and monetary budget enforcement',null],['Authenticated orchestration and cancellation',null],['Parallel agent execution',null],['Experimental optimization',null]]],
 ['Research Plan', [['Repository-scoped milestone tracking preview',null],['Versioned per-repository milestone manifests',null],['Verified milestone-to-PR acceptance mapping',null],['Automatic refresh after agent merge',null]]]
];
export function researchPlanModel(repository,snapshot){
 if(repository!==REPO)return null;
 const usable=snapshot?.repository===repository&&!snapshot.failed&&!snapshot.invalidated;
 const details=usable&&Array.isArray(snapshot.details)?snapshot.details:[];
 return groups.map(([title,items])=>({title,items:items.map(([label,pr])=>{
  const match=pr===null?null:details.find(p=>p?.number===pr);
  const merged=match?.state==='merged'&&typeof match.mergedAt==='string'&&Number.isFinite(Date.parse(match.mergedAt))&&!match.detailError;
  return {label,pr,state:pr===null?'planned':merged?'merged':match?.state==='open'&&!match.detailError?'open':'unverified'};
 })}));
}
export function renderResearchPlan({repository,snapshot,container,status}){
 container.replaceChildren();
 const model=researchPlanModel(repository,snapshot);
 if(!model){status.textContent='No curated research plan registered for this repository.';return;}
 const items=model.flatMap(g=>g.items);
 status.textContent=items.filter(i=>i.state==='merged').length+' of '+items.length+' milestones have merge evidence in the current dashboard sample. Missing evidence is not a failure or proof of incompletion.';
 const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
 for(const group of model){
  container.append(el('h4',group.title));
  const list=el('ul','');
  for(const item of group.items){
   const row=el('li',({merged:'✓ Merged implementation — ',open:'○ Open PR — ',unverified:'? PR evidence unavailable — ',planned:'○ Planned — '})[item.state]+item.label);
   if(item.state==='merged')row.style.color='#16803c';
   if(item.pr!==null){const a=el('a',' PR #'+item.pr);a.href='https://github.com/'+REPO+'/pull/'+item.pr;a.target='_blank';a.rel='noopener noreferrer';row.append(a);}
   list.append(row);
  }
  container.append(list);
 }
}
