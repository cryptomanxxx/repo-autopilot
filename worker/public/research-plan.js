// Repository-specific read-only projection; no agent actions.
export function researchPlanModel(repository,snapshot){
 if(snapshot?.repository!==repository||snapshot.state!=='loaded'||!Array.isArray(snapshot.groups))return null;
 return snapshot.groups;
}
export function renderResearchPlan({repository,snapshot,container,status}){
 container.replaceChildren();
 const model=researchPlanModel(repository,snapshot);
 if(!model){status.textContent=snapshot?.repository===repository?({missing:'No research-plan.json on the default branch.',invalid:'Invalid research plan manifest.',error:'Research plan unavailable. Refresh to retry.',loading:'Loading research plan…'})[snapshot.state]||'Research plan unavailable.':'Load the selected repository research plan.';return;}
 const items=model.flatMap(g=>g.items);
 status.textContent=items.filter(i=>i.state==='merged').length+' of '+items.length+' milestones have verified merge evidence. Unmapped is not proof of incompletion. Revision: '+snapshot.sha.slice(0,12);
 const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
 const base='https://github.com/'+repository;
 for(const group of model){
  container.append(el('h4',group.title));
  const source=el('a','Source roadmap');source.href=base+'/blob/'+snapshot.sha+'/'+group.source.split('/').map(encodeURIComponent).join('/');source.target='_blank';source.rel='noopener noreferrer';container.append(source);
  const list=el('ul','');
  for(const item of group.items){
   const row=el('li',({merged:'✓ Merged implementation — ',open:'○ Open PR — ',unverified:'? PR evidence unavailable — ',unmapped:'○ No PR mapping — '})[item.state]+item.label);
   if(item.state==='merged')row.style.color='#16803c';
   if(item.pr!==null){const a=el('a',' PR #'+item.pr);a.href=base+'/pull/'+item.pr;a.target='_blank';a.rel='noopener noreferrer';row.append(a);}
   list.append(row);
  }
  container.append(list);
 }
}
