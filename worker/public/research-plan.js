import {agentActivityModel,agentObservationLabel} from './research-agent-view.js?v=1';
import {evidenceCoverageLabel} from './research-evidence-pages.js?v=2';
import {mountResearchNetwork} from './research-network.js?v=unified-history';
import {researchChanges,HIGHLIGHT_MS} from './research-changes.js?v=merged-discovery';
// Repository-specific read-only projection; no agent actions.
export function researchPlanModel(repository,snapshot){
 if(snapshot?.repository!==repository||snapshot.state!=='loaded'||!Array.isArray(snapshot.groups))return null;
 return snapshot.groups;
}
const STATES={merged:'✓ Merged implementation',open:'○ Open PR',unverified:'? PR evidence unavailable',unmapped:'○ No PR assigned',partial:'◐ Partial implementation evidence'};
const stateLabel=i=>i.state==='unmapped'&&i.dependencyState==='waiting'?'Awaiting prerequisites':STATES[i.state]||'Unknown evidence';
const progressRefs=i=>[...(i.progressEvidence||[])].sort((a,b)=>b.pr-a.pr);
const liveRefs=i=>[...(i.livePulls||[])].sort((a,b)=>b.pr-a.pr);
// Keep large cards compact; the milestone inspector retains every historical link.
const historyRefs=i=>[...progressRefs(i).map(p=>({...p,kind:'progress'})),...liveRefs(i).map(p=>({...p,kind:'live'})),...(Number.isSafeInteger(i.pr)&&i.pr>0?[{pr:i.pr,state:i.state,kind:'completion'}]:[])].sort((a,b)=>b.pr-a.pr);
const compactProgress=i=>historyRefs(i).length>4?historyRefs(i).slice(0,3):historyRefs(i);
const declaredLabel=p=>p.state==='merged'?'Merged (declared)':'Open (declared)';
const evidenceLabel=p=>({merged:'Merged',open:'Open',unverified:'Unverified'})[p.state]||'Unverified';
const dependencyLabel=i=>({unknown:'Prerequisites not fully declared',waiting:'Waiting for prerequisite merge evidence','merge-prerequisites-met':'Declared merge prerequisites met'})[i.dependencyState]||'Prerequisites not assessed';
export function researchGraphLayout(groups){
 // Separate track cards keep every milestone reachable on small screens.
 return groups.map(g=>({title:g.title,items:g.items.map((item,index)=>({id:item.id,column:index%3,row:Math.floor(index/3)}))}));
}
export function filterResearchGroups(groups,{query='',track='',state=''}={}){
 const q=query.trim().toLowerCase();
 return groups.filter(g=>!track||g.title===track).map(g=>({...g,items:g.items.filter(i=>{
  if(state&&i.state!==state)return false;
  return !q||[g.title,i.id,i.label,i.pr===null?'':'PR #'+i.pr,i.pr===null?'':String(i.pr),...[...progressRefs(i),...liveRefs(i)].flatMap(p=>['PR #'+p.pr,String(p.pr)])].some(v=>String(v).toLowerCase().includes(q));
 })})).filter(g=>g.items.length);
}
export function researchBoardColumns(groups){
 const columns=['unmapped','partial','open','unverified','merged'].map(state=>({state,items:[]}));
 for(const g of groups)for(const item of g.items){
  const column=columns.find(c=>c.state===item.state)||columns.find(c=>c.state==='unverified');
  column.items.push({item,track:g.title});
 }
 return columns;
}
const views=new WeakMap();
export function resetResearchPlanView(container){const old=views.get(container);old?.clearHighlights?.();views.delete(container);}
export function renderResearchPlan({repository,snapshot,container,status,intermediate=false}){
 let view=views.get(container);
 if(!view||view.repository!==repository){view?.clearHighlights?.();view={repository,mode:'graph',selected:null,snapshot:null,query:'',track:'',state:'',expandedProgress:new Set(),latest:[],until:0,timer:null,clearHighlights:null};views.set(container,view);}
 // Loading feedback is rendered separately; preserve the last committed graph.
 if(intermediate&&view.snapshot?.state==='loaded')return;
 if(view.snapshot===snapshot&&snapshot?.state==='loaded')return;
 const changes=researchChanges(view.snapshot,snapshot);
 view.clearHighlights?.();
 if(snapshot?.state!=='loaded'){view.latest=[];view.until=0;}
 else if(changes.length){view.latest=changes;view.until=Date.now()+HIGHLIGHT_MS;}
 // Keep the latest observed batch across identical refreshes; never replay automatically.
 view.snapshot=snapshot;
 container.replaceChildren();
 const model=researchPlanModel(repository,snapshot);
 if(!model){view.selected=null;if(!snapshot||snapshot.repository!==repository){view.query='';view.track='';view.state='';view.mode='graph';}status.textContent=snapshot?.repository===repository?({missing:'No research-plan.json on the default branch.',invalid:'Invalid research plan manifest.',error:'Research plan unavailable. Refresh to retry.',loading:'Loading research plan…'})[snapshot.state]||'Research plan unavailable.':'Load the selected repository research plan.';return;}
 const items=model.flatMap(g=>g.items);
 const agentModel=agentActivityModel(snapshot);
 const agentRefs=i=>agentModel.byMilestone.get(i.id)||[];
 const merged=items.filter(i=>i.state==='merged').length;
 status.textContent=merged+' of '+items.length+' milestones have verified merge evidence. Unmapped is not proof of incompletion. Revision: '+snapshot.sha.slice(0,12);
 const coverage=evidenceCoverageLabel(snapshot);
 if(coverage)status.textContent+=' · '+coverage;
 if(snapshot.evidenceCoverage?.limited===true)status.textContent+=' · Evidence read limit: '+snapshot.evidenceCoverage.attempted+' of '+snapshot.evidenceCoverage.total+' PR references checked; remaining references are unverified.';
 const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
 const base='https://github.com/'+repository;
 const link=(text,href)=>{const a=el('a',text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;};
 const source=g=>link('Source roadmap',base+'/blob/'+snapshot.sha+'/'+g.source.split('/').map(encodeURIComponent).join('/'));
 const button=(label,fn)=>{const b=el('button',label,'secondary');b.type='button';b.onclick=fn;return b;};
 const panel=el('div',undefined,'rp-content');
 const controls=el('div',undefined,'rp-controls');
 const graphButton=button('Graph',()=>switchMode('graph')),networkButton=button('Network',()=>switchMode('network')),listButton=button('List',()=>switchMode('list')),boardButton=button('Board',()=>switchMode('board'));
 controls.append(graphButton,networkButton,boardButton,listButton);
 const overview=el('div',undefined,'rp-overview');
 for(const [label,value] of [['Research tracks',model.length],['Milestones',items.length],['Verified merges',merged]]){
  const tile=el('div',undefined,'research-tile');tile.append(el('span',label),el('strong',String(value)));overview.append(tile);
 }
 if(snapshot.livePullsState){
  const count=items.reduce((sum,i)=>sum+liveRefs(i).length,0);
  container.append(el('p',snapshot.livePullsState==='loaded'?'Live PR declarations: '+count+' linked; '+snapshot.unmatchedOpenPulls+' unmatched in sampled PRs'+(snapshot.livePullsLimited?' (sample limit reached).':'.')+' Provisional links are not completion evidence.'+(snapshot.mergedDiscoveryState==='unavailable'?' Recent merged PR discovery unavailable.':' Recent discovery is bounded; permanent history requires manifest registration.'):'Live PR discovery unavailable. Registered evidence is shown separately.','muted small'));
 }
 container.append(el('p',agentModel.label,'muted small'));
 const updates=el('p',undefined,'rp-update-summary');updates.setAttribute('role','status');
 const highlight=button('Highlight latest changes',()=>{
  if(!view.latest.length)return;
  view.until=Date.now()+HIGHLIGHT_MS;
  clearMarks();
  for(const [id,node] of highlightNodes)applyMark(node,id);
  updateSummary();
 });
 container.append(updates,highlight);
 const marked=[],highlightNodes=new Map();
 function mark(node,i){highlightNodes.set(i.id,node);applyMark(node,i.id);}
 function applyMark(node,id){
  const change=view.latest.find(c=>c.id===id);
  if(!change||Date.now()>=view.until)return;
  node.dataset.change=change.kind;
  const badge=el('span',change.kind==='open'?'NEW PR':change.kind==='merged'?'MERGED':change.kind==='new'?'NEW':'UPDATED','rp-change-label');
  badge.setAttribute('title',change.label);
  node.append(badge);marked.push({node,badge});
 }
 function clearMarks(){
  if(view.timer!==null){clearTimeout(view.timer);view.timer=null;}
  for(const {node,badge} of marked.splice(0)){
   delete node.dataset.change;
   if(typeof badge.remove==='function')badge.remove();
   else if(Array.isArray(node.children))node.children=node.children.filter(c=>c!==badge);
  }
 }
 view.clearHighlights=clearMarks;
 function updateSummary(){
  const count=view.latest.length;
  updates.textContent=count?'Latest observed changes: '+count+' milestone'+(count===1?'':'s')+' — '+view.latest.map(c=>c.id+' ('+c.label+')').join('; '):'No changes detected since opening this plan.';
  highlight.disabled=!count;
  const remaining=view.until-Date.now();
  if(remaining>0&&marked.length){
   view.timer=setTimeout(clearMarks,remaining);
   view.timer?.unref?.();
  }
 }
 const filters=el('div',undefined,'rp-filters');
 const search=el('input');search.type='search';search.placeholder='ID, description or PR number';search.maxLength=200;search.value=view.query;
 const track=el('select'),state=el('select');
 function option(select,label,value){const o=el('option',label);o.value=value;select.append(o);}
 option(track,'All tracks','');
 for(const title of new Set(model.map(g=>g.title)))option(track,title,title);
 if(!model.some(g=>g.title===view.track))view.track='';
 track.value=view.track;
 option(state,'All statuses','');
 for(const [key,label] of Object.entries(STATES))option(state,label,key);
 state.value=view.state;
 function field(label,control){const wrapper=el('label');wrapper.append(el('span',label),control);filters.append(wrapper);}
 field('Search milestones',search);field('Research track',track);field('Evidence status',state);
 const matches=el('p',undefined,'muted small');matches.setAttribute('role','status');
 search.oninput=()=>{view.query=search.value.slice(0,200);renderMode();};
 track.onchange=()=>{view.track=track.value;renderMode();};
 state.onchange=()=>{view.state=state.value;renderMode();};
 filters.append(button('Clear filters',()=>{view.query='';view.track='';view.state='';search.value='';track.value='';state.value='';renderMode();}));
 container.append(overview,controls,filters,matches,panel);
 function switchMode(mode){view.mode=mode;renderMode();}
 function renderMode(){
  clearMarks();highlightNodes.clear();
  graphButton.setAttribute('aria-pressed',String(view.mode==='graph'));networkButton.setAttribute('aria-pressed',String(view.mode==='network'));listButton.setAttribute('aria-pressed',String(view.mode==='list'));boardButton.setAttribute('aria-pressed',String(view.mode==='board'));
  panel.replaceChildren();
  const visible=filterResearchGroups(model,view);
  const count=visible.reduce((sum,g)=>sum+g.items.length,0);
  matches.textContent='Showing '+count+' of '+items.length+' milestones';
  if(!visible.some(g=>g.items.some(i=>i.id===view.selected)))view.selected=null;
  if(!count){panel.append(el('p','No milestones match these filters. Clear filters to see the full plan.','muted'));updateSummary();return;}
  if(view.mode==='list'){
   for(const g of visible){
    const section=el('section',undefined,'rp-track');section.append(el('h4',g.title),source(g));
    const list=el('ul');
    for(const i of g.items){const row=el('li',stateLabel(i)+' — '+i.label);row.dataset.state=i.state;for(const p of historyRefs(i))row.append(link(p.kind==='completion'?' PR #'+p.pr:p.kind==='live'?' Live PR #'+p.pr+' · '+declaredLabel(p):' Progress PR #'+p.pr+' ('+evidenceLabel(p)+')',base+'/pull/'+p.pr));if(agentRefs(i).length)row.append(el('span',' · '+agentRefs(i).length+' reference agent observations'));mark(row,i);list.append(row);}
    section.append(list);panel.append(section);
   }
   updateSummary();return;
  }
  panel.append(el('p',view.mode==='board'?'Read-only evidence status, not a workflow queue or scientific acceptance decision. Select a milestone to inspect its evidence.':view.mode==='network'?'Select a milestone to inspect its evidence. Dashed arrows show explicit prerequisites; solid lines show membership.':'Select a milestone to inspect its evidence. Connections show track membership, not research dependencies.','muted small'));
  const detail=el('section',undefined,'rp-detail');detail.setAttribute('aria-label','Selected milestone');
  const buttons=new Map();
  function showDetail(id){
   const group=visible.find(g=>g.items.some(i=>i.id===id)),item=group?.items.find(i=>i.id===id);
   view.selected=item?.id||null;
   for(const [key,b] of buttons)b.setAttribute('aria-pressed',String(key===view.selected));
   detail.replaceChildren();
   if(!item){detail.append(el('p','Select a research node to view its full description.','muted'));return;}
   detail.append(el('h4',item.id),el('p',group.title,'muted small'),el('p',stateLabel(item),'rp-status'),el('p',item.label),source(group));
   detail.dataset.state=item.state;
   detail.append(el('h4','Research prerequisites'),el('p',dependencyLabel(item)),el('p','Merge prerequisites do not establish scientific acceptance, task independence or authorization.','muted small'));
   if(Array.isArray(item.dependsOn)){
    const deps=el('ul');
    for(const id of item.dependsOn){
     const prior=items.find(i=>i.id===id);
     deps.append(el('li',id+' — '+(prior?stateLabel(prior):'Unknown evidence')));
    }
    if(item.dependsOn.length)detail.append(deps);else detail.append(el('p','No declared prerequisites.'));
   }
   if(item.waitingFor?.length)detail.append(el('p','Waiting for: '+item.waitingFor.join(', ')));
   if(item.unknownDependencies?.length)detail.append(el('p','Undeclared prerequisites: '+item.unknownDependencies.join(', ')));
   detail.append(el('h4','Agent activity'),el('p',agentModel.label,'muted small'));
   if(!agentRefs(item).length)detail.append(el('p','No reference observations for this milestone. Live activity unknown.','muted small'));
   for(const a of agentRefs(item)){
    const entry=el('p',agentObservationLabel(a),'small');
    if(a.pr!==null)entry.append(link(' · Reported PR #'+a.pr,base+'/pull/'+a.pr));
    detail.append(entry);
   }
   if(historyRefs(item).length){
    detail.append(el('h4','PR evidence'),el('p','Progress PRs do not satisfy milestone completion or dependency gates. Live declarations are not verified assignments.','muted small'));
    for(const p of historyRefs(item))detail.append(link(p.kind==='completion'?'View PR #'+p.pr:p.kind==='live'?'Live PR #'+p.pr+' — '+declaredLabel(p):'Progress PR #'+p.pr+' — '+evidenceLabel(p),base+'/pull/'+p.pr));
   }
  }
  function makeNode(i){
   const b=button(i.id,()=>showDetail(i.id));b.className='rp-node';b.dataset.state=i.state;b.dataset.dependency=i.dependencyState||'unknown';
   b.setAttribute('aria-label',i.id+' — '+stateLabel(i)+' — '+dependencyLabel(i));b.setAttribute('aria-pressed','false');
   b.prepend(el('span',i.state==='merged'?'✓':i.state==='unverified'?'?':i.state==='partial'?'◐':'○','rp-symbol'));if(i.dependencyState==='waiting')b.append(el('span','Prerequisite pending','rp-dependency-note'));if(agentRefs(i).length)b.append(el('span',agentRefs(i).length+' reference agent observations','rp-dependency-note'));buttons.set(i.id,b);return b;
  }
  function wrapNode(i){
   const card=el('div',undefined,'rp-node-card');card.dataset.state=i.state;card.dataset.live=String(liveRefs(i).some(p=>p.state==='open'));
   card.append(makeNode(i));
   const all=historyRefs(i),shown=compactProgress(i);
   const progressLink=p=>{
    if(p.kind==='completion'){const a=link('PR #'+p.pr,base+'/pull/'+p.pr);a.className='rp-node-pr';a.setAttribute('aria-label','Open PR #'+p.pr+' for '+i.id+' on GitHub (new tab)');return a;}
    if(p.kind==='live'){const a=link('PR #'+p.pr+' · '+declaredLabel(p),base+'/pull/'+p.pr);a.className=p.state==='merged'?'rp-node-pr rp-progress-pr':'rp-node-pr rp-live-pr';return a;}
    const a=link('PR #'+p.pr+' · '+evidenceLabel(p),base+'/pull/'+p.pr);a.className='rp-node-pr rp-progress-pr';
    a.setAttribute('aria-label','Open progress PR #'+p.pr+' for '+i.id+' ('+evidenceLabel(p)+')');return a;
   };
   if(shown.length<all.length){
    const history=el('div',undefined,'rp-progress-history');
    const allLabel='View all '+all.length+(all.every(p=>p.kind==='progress')?' progress PRs':' PRs');
    const more=button(allLabel,()=>{
     const expanded=!view.expandedProgress.has(i.id);
     if(expanded)view.expandedProgress.add(i.id);else view.expandedProgress.delete(i.id);
     history.replaceChildren(...(expanded?all:shown).map(progressLink));
     history.dataset.expanded=String(expanded);
     more.setAttribute('aria-expanded',String(expanded));
     more.textContent=expanded?'Show latest 3 PRs':allLabel;
    });
    more.className='rp-node-pr rp-progress-toggle';more.setAttribute('aria-expanded','false');
    const expanded=view.expandedProgress.has(i.id);
    history.append(...(expanded?all:shown).map(progressLink));history.dataset.expanded=String(expanded);
    more.setAttribute('aria-expanded',String(expanded));if(expanded)more.textContent='Show latest 3 PRs';
    card.append(more,history);
   }else for(const p of shown)card.append(progressLink(p));
   if(i.pr===null&&!progressRefs(i).length&&!liveRefs(i).length)card.append(el('span',i.dependencyState==='waiting'?'Awaiting prerequisites':'No PR assigned','rp-node-no-pr'));
   mark(card,i);return card;
  }
  if(view.mode==='board'){
   const board=el('div',undefined,'rp-board');
   for(const column of researchBoardColumns(visible)){
    const section=el('section',undefined,'rp-board-column');section.dataset.state=column.state;
    const heading=el('h4',STATES[column.state]+' ('+column.items.length+')');
    section.append(heading);
    if(!column.items.length)section.append(el('p','No matching milestones','muted small'));
    for(const entry of column.items){
     const card=makeNode(entry.item);card.className+=' rp-board-card';
     card.append(el('span',entry.track,'rp-board-track'));
     for(const p of compactProgress(entry.item))card.append(el('span',p.kind==='completion'?'PR #'+p.pr:p.kind==='live'?'Live PR #'+p.pr+' · '+declaredLabel(p):'Progress PR #'+p.pr+' · '+evidenceLabel(p),'rp-board-track'));
     if(compactProgress(entry.item).length<historyRefs(entry.item).length)card.append(el('span','Select to view all '+historyRefs(entry.item).length+' PRs','rp-board-track'));
     card.dataset.live=String(liveRefs(entry.item).some(p=>p.state==='open'));mark(card,entry.item);section.append(card);
    }
    board.append(section);
   }
   panel.append(board,detail);showDetail(view.selected);updateSummary();return;
  }
  if(view.mode==='network'){
   mountResearchNetwork({host:panel,groups:visible,allGroups:model,repository,makeNode:wrapNode,el,button});
   panel.append(detail);showDetail(view.selected);updateSummary();return;
  }
  const root=el('div',repository,'rp-root');panel.append(root);
  const grid=el('div',undefined,'rp-tracks');panel.append(grid);
  for(const g of visible){
   const section=el('section',undefined,'rp-track');
   const count=g.items.filter(i=>i.state==='merged').length;
   section.append(el('h4',g.title),el('p',count+' / '+g.items.length+' verified merges','muted small'));
   const nodes=el('div',undefined,'rp-nodes');
   for(const i of g.items)nodes.append(wrapNode(i));
   section.append(nodes);grid.append(section);
  }
  panel.append(detail);showDetail(view.selected);updateSummary();
 }
 renderMode();
}
