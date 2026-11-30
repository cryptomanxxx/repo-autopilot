import {ARS_ROLES} from './ars-roles.js';
const descriptions=Object.freeze({
 discussion:'Formulate hypotheses, critique scientific ideas and analyze evidence. Propose research in Research Forum.',
 planning:'Read research evidence and propose changes to the research plan.',
 implementation:'Implement assigned, approved research tasks in scoped branches.',
 evaluation:'Independently assess implementation against pinned acceptance criteria. No self-evaluation.',
 'bug-hunting':'Identify and report reproducible defects; no direct fixes unless reassigned.'
});
export function agentCatalogue(){
 return {referenceOnly:true,liveConnected:false,dispatchAuthorized:false,writeAuthorized:false,mergeAuthorized:false,spendAuthorized:false,registeredAgents:null,activeAgents:null,roles:ARS_ROLES.map(r=>({id:r.id,label:r.label,defaultWeight:r.weight,description:descriptions[r.id],proposedOutputs:[...r.outputs]}))};
}
export function renderAgents(container){
 const el=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=value;if(cls)n.className=cls;return n;};
 container.replaceChildren();
 const model=agentCatalogue();
 const grid=el('div','','research-grid');
 for(const role of model.roles){
  const card=el('div','','research-tile');
  card.append(el('strong',role.label),el('p',role.description),el('p','Default target share: '+role.defaultWeight+'%','small'),el('p','Proposed outputs: '+role.proposedOutputs.join(', '),'muted small'));
  grid.append(card);
 }
 container.append(grid);
}
