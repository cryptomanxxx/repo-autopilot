import {createResearchScope} from './research-scope.js';
import {normalizeSymphonyState,SYMPHONY_REVISION} from './symphony-state.js';
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n;};
export function symphonyMetrics(model){
  const value=v=>v===null||v===undefined?'Unknown':String(v);
  return [['Running sessions',value(model?.running)],['Retrying tasks',value(model?.retrying)],['Blocked tasks',value(model?.blocked)],['Total queued tasks','Unknown'],['Failed tasks','Unknown'],['Aggregate session runtime (seconds)',value(model?.totals?.aggregateRuntimeSeconds)],['Input tokens',value(model?.totals?.inputTokens)],['Output tokens',value(model?.totals?.outputTokens)],['Total tokens',value(model?.totals?.totalTokens)],['Remaining account quota','Unknown'],['Actual additional monetary cost','Unknown']];
}
export function renderSymphony(container,model,repository,now=Date.now()){
  container.replaceChildren();
  container.append(el('p','NOT CONNECTED — no live agent status or control.','dare-warning'));
  if(model){
    container.append(el('p','LOCAL SNAPSHOT — source, revision and repository scope unverified. Selected repository: '+repository+'. The file does not establish a connection to this repository.','dare-warning'),
      el('p','Reported generation: '+model.generatedAt+' · Local inspection: '+model.inspectedAt,'small'));
    const age=now-Date.parse(model.generatedAt);
    container.append(el('p',age<0?'Clock mismatch — snapshot age unknown.':age>=180000?'Historical snapshot (at least 3 minutes old).':'Historical snapshot (less than 3 minutes old at this display).','muted small'));
    if(model.state==='unavailable')container.append(el('p','Reported snapshot unavailable: '+model.reason,'dare-warning'));
    else container.append(el('p','Reported rate-limit payload: '+(model.rateLimitPayloadPresent?'present, not interpreted':'absent')+'. This does not verify quota or cost.','small'));
  }
  const grid=el('div',undefined,'research-grid');
  for(const [label,value] of symphonyMetrics(model)){
    const card=el('div',undefined,'research-tile');card.append(el('span',label),el('strong',value));grid.append(card);
  }
  container.append(grid,el('p','Retries include normal continuations. Session runtime is cumulative, not wall-clock elapsed time. Zero running sessions does not confirm a stop.','muted small'));
}
export function symphonySessionPreview(duration,agents){
  if(!['15','30','60','120','240','480'].includes(duration))return 'Invalid configuration. No live execution.';
  if(agents==='auto')return 'Adaptive preview: start with 1 agent, proposed ceiling 3, at most '+Number(duration)*3+' agent-minutes. Actual eligible count unknown; no live execution.';
  if(!['1','2','3','4','5','6','7','8','9','10'].includes(agents))return 'Invalid configuration. No live execution.';
  return 'Proposed maximum: '+Number(duration)*Number(agents)+' agent-minutes. No live execution.';
}
export function symphonyMergePolicyPreview(policy){
  if(policy==='manual')return 'Manual approval: operator approves every merge. Local preview only; no merge authority.';
  if(policy==='autonomous')return 'Autonomous merge (preview): assigned PRs may merge only after green required CI, explicit Codex approval of the current commit, resolved review conversations and all R10 gates. Requires explicit session-scoped authorization and enforced policy. No merge authority or live execution.';
  return 'Invalid merge policy. No merge authority or live execution.';
}
function refreshSessionPreview(){
  $('symphony-session-preview').textContent=symphonySessionPreview($('symphony-duration').value,$('symphony-agents').value);
  $('symphony-merge-preview').textContent=symphonyMergePolicyPreview($('symphony-merge-policy').value);
}
export function resetSymphonySession(){
  $('symphony-duration').value='15';$('symphony-agents').value='1';$('symphony-merge-policy').value='manual';refreshSessionPreview();
}
const scope=createResearchScope();
let selected=()=>'',active=()=>false,model=null,modelTicket=null;
export function clearSymphony(){
  scope.clear();model=null;modelTicket=null;
  resetSymphonySession();
  $('symphony-file').value='';
  $('symphony-ack').checked=false;
  $('symphony-message').textContent='No local snapshot loaded.';
  renderSymphony($('symphony-result'),null,'');
}
export function refreshSymphony(){if(model&&!scope.accepts(modelTicket,selected())){clearSymphony();return;}renderSymphony($('symphony-result'),model,selected());}
export function initSymphony({repository,isActive}){
  selected=repository;active=isActive;
  $('symphony-duration').onchange=refreshSessionPreview;
  $('symphony-agents').onchange=refreshSessionPreview;
  $('symphony-merge-policy').onchange=refreshSessionPreview;
  $('symphony-clear').onclick=clearSymphony;
  $('symphony-file').onchange=async()=>{
    const repo=selected();scope.select(repo);const ticket=scope.capture(),file=$('symphony-file').files?.[0];
    model=null;modelTicket=null;refreshSymphony();$('symphony-message').textContent='No local snapshot loaded.';
    if(!file||!active())return;
    if(!$('symphony-ack').checked){$('symphony-file').value='';$('symphony-message').textContent='Confirm local inspection first.';return;}
    if(file.size<1||file.size>262144){$('symphony-message').textContent='Invalid file size (maximum 256 KiB).';return;}
    try{
      const normalized=normalizeSymphonyState(new Uint8Array(await file.arrayBuffer()),{upstreamRevision:SYMPHONY_REVISION});
      if(!scope.accepts(ticket,selected())||!active())return;
      model=normalized;modelTicket=ticket;refreshSymphony();$('symphony-message').textContent='Local snapshot inspected. No network request or agent action.';
    }catch{
      if(scope.accepts(ticket,selected())&&active())$('symphony-message').textContent='Invalid or unsupported Symphony snapshot.';
    }
  };
  $('symphony-ack').onchange=()=>{if(!$('symphony-ack').checked)clearSymphony();};
  clearSymphony();
}
