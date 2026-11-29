import {mountResearchNetwork} from './research-network.js?v=144';
// Repository-specific read-only projection; no agent actions.
export function researchPlanModel(repository,snapshot){
 if(snapshot?.repository!==repository||snapshot.state!=='loaded'||!Array.isArray(snapshot.groups))return null;
 return snapshot.groups;
}
const STATES={merged:'✓ Merged implementation',open:'○ Open PR',unverified:'? PR evidence unavailable',unmapped:'○ No PR mapping'};
const stateLabel=i=>STATES[i.state]||'Unknown evidence';
export function researchGraphLayout(groups){
 // Separate track cards keep every milestone reachable on small screens.
 return groups.map(g=>({title:g.title,items:g.items.map((item,index)=>({id:item.id,column:index%3,row:Math.floor(index/3)}))}));
}
const views=new WeakMap();
export function renderResearchPlan({repository,snapshot,container,status}){
 let view=views.get(container);
 if(!view||view.repository!==repository){view={repository,mode:'graph',selected:null,snapshot:null};views.set(container,view);}
 if(view.snapshot===snapshot&&snapshot?.state==='loaded')return;
 view.snapshot=snapshot;
 container.replaceChildren();
 const model=researchPlanModel(repository,snapshot);
 if(!model){view.selected=null;status.textContent=snapshot?.repository===repository?({missing:'No research-plan.json on the default branch.',invalid:'Invalid research plan manifest.',error:'Research plan unavailable. Refresh to retry.',loading:'Loading research plan…'})[snapshot.state]||'Research plan unavailable.':'Load the selected repository research plan.';return;}
 const items=model.flatMap(g=>g.items);
 const merged=items.filter(i=>i.state==='merged').length;
 status.textContent=merged+' of '+items.length+' milestones have verified merge evidence. Unmapped is not proof of incompletion. Revision: '+snapshot.sha.slice(0,12);
 const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
 const base='https://github.com/'+repository;
 const link=(text,href)=>{const a=el('a',text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;};
 const source=g=>link('Source roadmap',base+'/blob/'+snapshot.sha+'/'+g.source.split('/').map(encodeURIComponent).join('/'));
 const button=(label,fn)=>{const b=el('button',label,'secondary');b.type='button';b.onclick=fn;return b;};
 const panel=el('div',undefined,'rp-content');
 const controls=el('div',undefined,'rp-controls');
 const graphButton=button('Graph',()=>switchMode('graph')),networkButton=button('Network',()=>switchMode('network')),listButton=button('List',()=>switchMode('list'));
 controls.append(graphButton,networkButton,listButton);
 const overview=el('div',undefined,'rp-overview');
 for(const [label,value] of [['Research tracks',model.length],['Milestones',items.length],['Verified merges',merged]]){
  const tile=el('div',undefined,'research-tile');tile.append(el('span',label),el('strong',String(value)));overview.append(tile);
 }
 container.append(overview,controls,panel);
 function switchMode(mode){view.mode=mode;renderMode();}
 function renderMode(){
  graphButton.setAttribute('aria-pressed',String(view.mode==='graph'));networkButton.setAttribute('aria-pressed',String(view.mode==='network'));listButton.setAttribute('aria-pressed',String(view.mode==='list'));
  panel.replaceChildren();
  if(view.mode==='list'){
   for(const g of model){
    const section=el('section',undefined,'rp-track');section.append(el('h4',g.title),source(g));
    const list=el('ul');
    for(const i of g.items){const row=el('li',stateLabel(i)+' — '+i.label);row.dataset.state=i.state;if(i.pr!==null)row.append(link(' PR #'+i.pr,base+'/pull/'+i.pr));list.append(row);}
    section.append(list);panel.append(section);
   }
   return;
  }
  panel.append(el('p','Select a milestone to inspect its evidence. Connections show track membership, not research dependencies.','muted small'));
  const detail=el('section',undefined,'rp-detail');detail.setAttribute('aria-label','Selected milestone');
  const buttons=new Map();
  function showDetail(id){
   const group=model.find(g=>g.items.some(i=>i.id===id)),item=group?.items.find(i=>i.id===id);
   view.selected=item?.id||null;
   for(const [key,b] of buttons)b.setAttribute('aria-pressed',String(key===view.selected));
   detail.replaceChildren();
   if(!item){detail.append(el('p','Select a research node to view its full description.','muted'));return;}
   detail.append(el('h4',item.id),el('p',group.title,'muted small'),el('p',stateLabel(item),'rp-status'),el('p',item.label),source(group));
   detail.dataset.state=item.state;
   if(item.pr!==null)detail.append(link('View PR #'+item.pr,base+'/pull/'+item.pr));
  }
  function makeNode(i){
   const b=button(i.id,()=>showDetail(i.id));b.className='rp-node';b.dataset.state=i.state;
   b.setAttribute('aria-label',i.id+' — '+stateLabel(i));b.setAttribute('aria-pressed','false');
   b.prepend(el('span',i.state==='merged'?'✓':i.state==='unverified'?'?':'○','rp-symbol'));buttons.set(i.id,b);return b;
  }
  if(view.mode==='network'){
   mountResearchNetwork({host:panel,groups:model,repository,makeNode,el,button});
   panel.append(detail);showDetail(view.selected);return;
  }
  const root=el('div',repository,'rp-root');panel.append(root);
  const grid=el('div',undefined,'rp-tracks');panel.append(grid);
  for(const g of model){
   const section=el('section',undefined,'rp-track');
   const count=g.items.filter(i=>i.state==='merged').length;
   section.append(el('h4',g.title),el('p',count+' / '+g.items.length+' verified merges','muted small'));
   const nodes=el('div',undefined,'rp-nodes');
   for(const i of g.items)nodes.append(makeNode(i));
   section.append(nodes);grid.append(section);
  }
  panel.append(detail);showDetail(view.selected);
 }
 renderMode();
}
