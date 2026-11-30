import {initAllocation,resetAllocation,renderAllocation} from './ars-allocation-view.js?v=balanced-allocation';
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
  renderAllocation();
}
export function resetSymphonySession({preserveAllocation=false}={}){
  $('symphony-duration').value='15';$('symphony-agents').value='1';$('symphony-merge-policy').value='manual';refreshSessionPreview();if(!preserveAllocation)resetAllocation();
}
const scope=createResearchScope();
let selected=()=>'',active=()=>false,model=null,modelTicket=null;
let probeEpoch=0,probeBusy=false,runtimeBusy=false,storageBusy=false,integrationBusy=false,crossBusy=false,crossRun=null,crossStage=0,crossResults=[],crossRecovered=false,crossCandidate=null,crossEmptyRepo=null,crossPreparedRun=null;
const integrationChecks=['reservationExcluded','signedIngestion','receiptProjection','replayRejected','revocationDowngrade','cleanup'];
function integrationButtons(){
  $('symphony-integration-confirm').disabled=integrationBusy;
  $('symphony-integration-run').disabled=integrationBusy||!$('symphony-integration-confirm').checked;
}
const crossPhases=['record','read','finish'];
// Optional for rolling deployment compatibility; missing markers never establish continuity.
function instanceEvidence(r){
  if(r.instanceId===undefined)return {};
  if(typeof r.instanceId!=='string'||! /^[a-f0-9]{32}$/.test(r.instanceId))throw Error('Invalid instance marker');
  return {instanceId:r.instanceId};
}
function renderCrossInstances(){
  const target=$('symphony-cross-instance'),latest=crossResults.at(-1);
  if(!latest){target.textContent='No instance evidence in this view.';return;}
  if(!latest.instanceId){target.textContent='Instance marker unavailable in latest response; no continuity inference.';return;}
  const previous=crossResults.at(-2);
  const related=latest.runId?crossResults.slice(0,-1).filter(x=>x.runId===latest.runId&&x.instanceId):[];
  const changed=related.some(x=>x.instanceId!==latest.instanceId);
  let summary='Latest JavaScript instance: '+latest.instanceId+'. ';
  if(changed)summary+='Different instance markers observed for this run ID. ';
  else if(previous?.instanceId===latest.instanceId&&previous.runId===latest.runId&&latest.runId)summary+='Same instance marker in consecutive responses for this run ID. ';
  else summary+='No instance change established for this response. ';
  target.textContent=summary+'Self-reported lifetime markers; physical restart and cause not verified.';
}
function crossButtons(){
  $('symphony-cross-inspect').disabled=crossBusy;
  for(const [i,p] of crossPhases.entries())$('symphony-cross-'+p).disabled=crossBusy||i!==crossStage;
  const setup=$('symphony-cross-setup-confirm'),canPrepare=crossStage===0&&crossEmptyRepo!==null&&crossEmptyRepo===selected();
  $('symphony-cross-setup').hidden=!canPrepare;
  setup.disabled=crossBusy||!canPrepare;
  if(!canPrepare)setup.checked=false;
  $('symphony-cross-prepare').disabled=crossBusy||!canPrepare||!setup.checked;
  const confirm=$('symphony-cross-confirm');
  $('symphony-cross-recovery').hidden=!crossCandidate;
  $('symphony-cross-candidate').textContent=crossCandidate?'Recovery candidate: '+crossCandidate+' — structural metadata only; signature not yet verified.':'';
  confirm.disabled=crossBusy||!crossCandidate;
  if(!crossCandidate)confirm.checked=false;
  $('symphony-cross-recover').disabled=crossBusy||!crossCandidate||!confirm.checked;
}
function crossClearSetup(){crossEmptyRepo=null;$('symphony-cross-setup-confirm').checked=false;}
function crossClearCandidate(){crossCandidate=null;$('symphony-cross-confirm').checked=false;}
export function clearSymphonyProbe(){
  $('symphony-integration-confirm').checked=false;integrationButtons();$('symphony-integration-status').textContent='';$('symphony-integration-result').textContent='';$('symphony-integration-result').hidden=true;
  crossRun=null;crossStage=0;crossResults=[];renderCrossInstances();crossRecovered=false;crossPreparedRun=null;crossClearSetup();crossClearCandidate();crossButtons();$('symphony-cross-status').textContent='';$('symphony-cross-result').textContent='';$('symphony-cross-result').hidden=true;
  $('symphony-storage-status').textContent='';$('symphony-storage-result').textContent='';$('symphony-storage-result').hidden=true;
  $('symphony-runtime-status').textContent='';$('symphony-runtime-result').textContent='';$('symphony-runtime-result').hidden=true;
  probeEpoch++;$('symphony-probe-pr').value='';$('symphony-probe-result').textContent='';$('symphony-probe-result').hidden=true;$('symphony-probe-status').textContent='';
}
export function clearSymphony(){
  clearSymphonyProbe();
  scope.clear();model=null;modelTicket=null;
  resetSymphonySession();
  $('symphony-file').value='';
  $('symphony-ack').checked=false;
  $('symphony-message').textContent='No local snapshot loaded.';
  renderSymphony($('symphony-result'),null,'');
}
export function refreshSymphony(){if(model&&!scope.accepts(modelTicket,selected())){clearSymphony();return;}renderSymphony($('symphony-result'),model,selected());}
export function initSymphony({repository,isActive,api,home=()=>'',isProbeActive=isActive}){
  selected=repository;active=isActive;
  $('symphony-probe-run').onclick=async()=>{
    if(probeBusy||!isProbeActive()||!api)return;
    const repo=selected(),raw=$('symphony-probe-pr').value;
    if(repo!==home()||! /^[1-9]\d{0,8}$/.test(raw)){$('symphony-probe-status').textContent='Select the home repository and enter a valid open PR number.';return;}
    const epoch=probeEpoch;probeBusy=true;$('symphony-probe-run').disabled=true;$('symphony-probe-result').hidden=true;$('symphony-probe-result').textContent='';$('symphony-probe-status').textContent='Reading GitHub evidence…';
    try{
      const result=await api('/api/symphony/ci-probe',{repository:repo,number:Number(raw)},45000);
      if(epoch!==probeEpoch||repo!==selected()||!isProbeActive())return;
      $('symphony-probe-status').textContent=result.state==='observed'?'Evidence observed — policy qualification still required.':'Diagnostic blocked — '+result.reason;
      $('symphony-probe-result').textContent=JSON.stringify(result,null,2);$('symphony-probe-result').hidden=false;
    }catch{if(epoch===probeEpoch&&repo===selected()&&isProbeActive())$('symphony-probe-status').textContent='Diagnostic unavailable. Check your sign-in and retry manually.';}
    finally{probeBusy=false;$('symphony-probe-run').disabled=false;}
  };
  $('symphony-runtime-run').onclick=async()=>{
    if(runtimeBusy||!isProbeActive()||!api)return;
    const repo=selected();
    if(!repo||repo!==home()){$('symphony-runtime-status').textContent='Select the home repository.';return;}
    const epoch=probeEpoch,button=$('symphony-runtime-run'),resultNode=$('symphony-runtime-result'),message=$('symphony-runtime-status');
    const current=()=>epoch===probeEpoch&&repo===selected()&&isProbeActive();
    runtimeBusy=true;button.disabled=true;resultNode.hidden=true;resultNode.textContent='';message.textContent='Running synthetic cryptographic diagnostic…';
    try{
      const r=await api('/api/symphony/observation-diagnostic',{repository:repo},45000);
      if(!current())return;
      const names=['signature','tamperRejected','replayRejected'];
      if(!r||!['reference-passed','blocked'].includes(r.state)||r.synthetic!==true||r.liveVerified!==false||r.dispatchAuthorized!==false||r.journalWriteAuthorized!==false||!names.every(k=>typeof r.checks?.[k]==='boolean')||(r.state==='reference-passed')!==names.every(k=>r.checks[k]))throw Error('Invalid diagnostic result');
      const safe={state:r.state,synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:Object.fromEntries(names.map(k=>[k,r.checks[k]]))};
      message.textContent=r.state==='reference-passed'?'Synthetic crypto checks passed — live agents and production journal not verified.':'Synthetic diagnostic blocked — inspect checks.';
      resultNode.textContent=JSON.stringify(safe,null,2);resultNode.hidden=false;
    }catch{if(current())message.textContent='Diagnostic unavailable or invalid. Retry manually.';}
    finally{runtimeBusy=false;button.disabled=false;}
  };
  $('symphony-storage-run').onclick=async()=>{
    if(storageBusy||!isProbeActive()||!api)return;
    const repo=selected();
    if(!repo||repo!==home()){$('symphony-storage-status').textContent='Select the home repository.';return;}
    const epoch=probeEpoch,button=$('symphony-storage-run'),resultNode=$('symphony-storage-result'),message=$('symphony-storage-status');
    const current=()=>epoch===probeEpoch&&repo===selected()&&isProbeActive();
    storageBusy=true;button.disabled=true;resultNode.hidden=true;resultNode.textContent='';message.textContent='Running isolated synthetic SQLite diagnostic…';
    try{
      const r=await api('/api/symphony/storage-diagnostic',{repository:repo},45000);
      if(!current())return;
      const names=['recorded','readBack','replayRejected','rollback','cleanup'];
      if(!r||!['reference-passed','blocked'].includes(r.state)||r.synthetic!==true||r.liveVerified!==false||r.dispatchAuthorized!==false||r.journalWriteAuthorized!==false||!names.every(k=>typeof r.checks?.[k]==='boolean')||(r.state==='reference-passed')!==names.every(k=>r.checks[k]))throw Error('Invalid diagnostic result');
      const safe={state:r.state,synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:Object.fromEntries(names.map(k=>[k,r.checks[k]]))};
      const count=names.filter(k=>safe.checks[k]).length;
      message.textContent=count+'/5 synthetic storage checks passed — '+(r.state==='reference-passed'?'live agents and production journal not verified.':'diagnostic blocked; inspect checks.')+(!safe.checks.cleanup?' Cleanup not confirmed; do not retry until diagnostic storage is inspected.':'');
      resultNode.textContent=JSON.stringify(safe,null,2);resultNode.hidden=false;
    }catch{if(current())message.textContent='Diagnostic unavailable or invalid. Cleanup not confirmed; inspect diagnostic storage before retrying.';}
    finally{storageBusy=false;button.disabled=false;}
  };
  $('symphony-integration-confirm').onchange=integrationButtons;
  $('symphony-integration-run').onclick=async()=>{
    const confirm=$('symphony-integration-confirm'),message=$('symphony-integration-status'),result=$('symphony-integration-result');
    if(integrationBusy||!confirm.checked||!isProbeActive()||!api)return;
    const repo=selected();
    if(!repo||repo!==home()){confirm.checked=false;integrationButtons();message.textContent='Select the home repository.';return;}
    const epoch=probeEpoch,current=()=>epoch===probeEpoch&&repo===selected()&&isProbeActive();
    integrationBusy=true;confirm.checked=false;integrationButtons();result.hidden=true;result.textContent='';message.textContent='Running isolated synthetic observation integration diagnostic…';
    try{
      const r=await api('/api/symphony/integration-diagnostic',{repository:repo,confirmSyntheticIntegration:true},45000);
      if(!current())return;
      if(!r||!['reference-passed','blocked'].includes(r.state)||r.synthetic!==true||r.liveVerified!==false||r.dispatchAuthorized!==false||r.journalWriteAuthorized!==false||!integrationChecks.every(k=>typeof r.checks?.[k]==='boolean')||(r.state==='reference-passed')!==integrationChecks.every(k=>r.checks[k]))throw Error('Invalid diagnostic result');
      const safe={state:r.state,synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:Object.fromEntries(integrationChecks.map(k=>[k,r.checks[k]]))};
      const count=integrationChecks.filter(k=>safe.checks[k]).length;
      message.textContent=count+'/6 synthetic integration checks passed — '+(r.state==='reference-passed'?'live agents and production journal not verified.':'diagnostic blocked; inspect checks.')+(!safe.checks.cleanup?' Cleanup not confirmed; stop and investigate the integration namespace before retrying.':'');
      result.textContent=JSON.stringify(safe,null,2);result.hidden=false;
    }catch{if(current())message.textContent='Diagnostic unavailable or invalid. Cleanup not confirmed; stop and investigate the integration namespace before retrying.';}
    finally{integrationBusy=false;integrationButtons();}
  };
  $('symphony-cross-inspect').onclick=async()=>{
    if(crossBusy||!isProbeActive()||!api)return;
    const repo=selected(),message=$('symphony-cross-status'),result=$('symphony-cross-result');
    if(!repo||repo!==home()){message.textContent='Select the home repository.';return;}
    const epoch=probeEpoch,current=()=>epoch===probeEpoch&&repo===selected()&&isProbeActive();
    crossBusy=true;crossStage=3;crossRun=null;crossRecovered=false;crossClearSetup();crossClearCandidate();crossButtons();
    message.textContent='Inspecting isolated diagnostic storage…';
    try{
      const r=await api('/api/symphony/cross-request-inspect',{repository:repo},45000);
      if(!current())return;
      if(!r||!['empty','occupied','incomplete','blocked'].includes(r.state)||r.synthetic!==true||r.liveVerified!==false||r.dispatchAuthorized!==false||r.journalWriteAuthorized!==false)throw Error('Invalid inspection');
      if(r.state==='occupied'&&(typeof r.runId!=='string'||! /^[a-f0-9]{32}$/.test(r.runId)||!['recorded','read'].includes(r.phase)))throw Error('Invalid metadata');
      if(r.recoveryCandidate!==undefined&&(r.recoveryCandidate!==true||r.state!=='incomplete'||typeof r.runId!=='string'||! /^[a-f0-9]{32}$/.test(r.runId)))throw Error('Invalid recovery metadata');
      if(crossPreparedRun!==null&&(r.recoveryCandidate!==true||r.runId!==crossPreparedRun))throw Error('Prepared experiment not confirmed; clear scope and inspect manually');
      const safe={state:r.state,synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,...instanceEvidence(r)};
      if(r.recoveryCandidate===true){
        crossPreparedRun=null;crossCandidate=r.runId;safe.runId=r.runId;safe.recoveryCandidate=true;
        message.textContent='Partial experiment candidate found. Confirm recovery explicitly; no signature validity established yet.';
      }else if(r.state==='occupied'){
        safe.runId=r.runId;safe.phase=r.phase;crossRun=r.runId;crossRecovered=true;crossStage=1;
        message.textContent='Stored experiment found. Manually read and revalidate it before finish. Metadata alone does not establish recovery.';
      }else if(r.state==='empty'){
        crossStage=0;crossEmptyRepo=repo;message.textContent='No isolated diagnostic experiment found. You may manually start a new one.';
      }else message.textContent='Inspection '+r.state+'. Stop: no automatic recovery or deletion.';
      // Retain already displayed evidence; an inspection is not a successful diagnostic phase.
      crossResults.push({phase:'inspect',...safe,...(r.state==='occupied'?{storedPhase:r.phase,phase:'inspect'}:{})});
      result.textContent=JSON.stringify(crossResults,null,2);result.hidden=false;renderCrossInstances();
    }catch{if(current())message.textContent='Inspection unavailable or invalid. Stop: retry inspection manually.';}
    finally{crossBusy=false;crossButtons();}
  };
  $('symphony-cross-setup-confirm').onchange=crossButtons;
  $('symphony-cross-prepare').onclick=async()=>{
    if(crossBusy||crossStage!==0||crossEmptyRepo===null||crossEmptyRepo!==selected()||!$('symphony-cross-setup-confirm').checked||!isProbeActive()||!api)return;
    const repo=selected(),message=$('symphony-cross-status'),result=$('symphony-cross-result');
    if(!repo||repo!==home()){crossClearSetup();crossButtons();message.textContent='Select the home repository.';return;}
    const epoch=probeEpoch,current=()=>epoch===probeEpoch&&repo===selected()&&isProbeActive();
    crossBusy=true;crossClearSetup();crossClearCandidate();crossStage=3;crossRun=null;crossPreparedRun=null;crossRecovered=false;crossButtons();
    message.textContent='Preparing isolated synthetic partial experiment…';
    try{
      const r=await api('/api/symphony/cross-request-prepare',{repository:repo,confirmPartialSetup:true},45000);
      if(!current())return;
      if(!r||r.state!=='partial-prepared'||typeof r.runId!=='string'||! /^[a-f0-9]{32}$/.test(r.runId)||r.synthetic!==true||r.liveVerified!==false||r.dispatchAuthorized!==false||r.journalWriteAuthorized!==false)throw Error('Invalid preparation');
      const marker=instanceEvidence(r);
      crossPreparedRun=r.runId;
      crossResults.push({phase:'prepare',state:r.state,runId:r.runId,synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,...marker});
      result.textContent=JSON.stringify(crossResults,null,2);result.hidden=false;renderCrossInstances();
      message.textContent='Partial synthetic experiment prepared deliberately. Save evidence, then inspect stored experiment manually. No actual process interruption.';
    }catch{if(current())message.textContent='Preparation blocked, unavailable or invalid. Inspect before any retry; isolated storage may remain.';}
    finally{crossBusy=false;crossButtons();}
  };
  $('symphony-cross-confirm').onchange=crossButtons;
  $('symphony-cross-recover').onclick=async()=>{
    if(crossBusy||!crossCandidate||!$('symphony-cross-confirm').checked||!isProbeActive()||!api)return;
    const repo=selected(),message=$('symphony-cross-status'),result=$('symphony-cross-result');
    if(!repo||repo!==home()){crossClearCandidate();crossButtons();message.textContent='Select the home repository.';return;}
    const epoch=probeEpoch,expectedRun=crossCandidate,current=()=>epoch===probeEpoch&&repo===selected()&&isProbeActive();
    crossBusy=true;crossClearCandidate();crossRun=null;crossStage=3;crossButtons();
    message.textContent='Verifying original signed observation and recovering isolated state…';
    try{
      const r=await api('/api/symphony/cross-request-recover',{repository:repo,expectedRunId:expectedRun,confirmRecovery:true},45000);
      if(!current())return;
      if(!r||r.state!=='recovered-reference'||r.runId!==expectedRun||r.synthetic!==true||r.liveVerified!==false||r.dispatchAuthorized!==false||r.journalWriteAuthorized!==false)throw Error('Recovery not verified');
      const marker=instanceEvidence(r);
      crossRun=expectedRun;crossRecovered=true;crossStage=1;
      crossResults.push({phase:'recover',state:r.state,runId:expectedRun,synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,...marker});
      result.textContent=JSON.stringify(crossResults,null,2);result.hidden=false;renderCrossInstances();
      message.textContent='Original signed synthetic observation recovered. Manually read and revalidate before finish. No live agent or restart verified.';
    }catch{if(current())message.textContent='Recovery blocked, unavailable or invalid. Inspect again before any retry; no automatic cleanup.';}
    finally{crossBusy=false;crossButtons();}
  };
  for(const [i,phase] of crossPhases.entries())$('symphony-cross-'+phase).onclick=async()=>{
    if(crossBusy||crossStage!==i||!isProbeActive()||!api)return;
    const repo=selected(),message=$('symphony-cross-status'),result=$('symphony-cross-result');
    if(!repo||repo!==home()){message.textContent='Select the home repository.';return;}
    const epoch=probeEpoch,expectedRun=crossRun;
    const current=()=>epoch===probeEpoch&&repo===selected()&&isProbeActive();
    crossBusy=true;crossClearSetup();crossButtons();message.textContent='Running phase '+(i+1)+' of 3…';
    try{
      const r=await api('/api/symphony/cross-request-diagnostic',{repository:repo,phase,...(i===0?{}:{expectedRunId:expectedRun})},45000);
      if(!current())return;
      if(!r||r.synthetic!==true||r.liveVerified!==false||r.dispatchAuthorized!==false||r.journalWriteAuthorized!==false)throw Error('Invalid diagnostic result');
      if(r.state==='blocked')throw Error('Blocked diagnostic');
      const states=['recorded-reference','read-reference','reference-passed'];
      if(r.state!==states[i]||typeof r.runId!=='string'||! /^[a-f0-9]{32}$/.test(r.runId)||(i>0&&r.runId!==expectedRun)||(i===1&&r.readBack!==true)||(i===2&&(r.replayRejected!==true||r.cleanup!==true)))throw Error('Invalid phase result');
      const safe={phase,state:r.state,runId:r.runId,synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,...instanceEvidence(r)};
      if(i===1)safe.readBack=true;
      if(i===2){safe.replayRejected=true;safe.cleanup=true;}
      crossRun=r.runId;crossResults.push(safe);crossStage=i+1;
      result.textContent=JSON.stringify(crossResults,null,2);result.hidden=false;renderCrossInstances();
      message.textContent=i===2?(crossRecovered?'Recovered synthetic experiment: readback and replay protection passed; isolated cleanup reported. Original record response and actual Durable Object restart not verified in this view.':'3/3 phases passed — cross-request synthetic persistence observed; live agents and actual Durable Object restart not verified.'):'Phase '+(i+1)+' passed. Continue manually; isolated diagnostic data remains stored.';
    }catch{if(current()){crossStage=3;message.textContent='Phase blocked, unavailable or invalid. Stop: diagnostic storage may remain. Inspect before retrying.';}}
    finally{crossBusy=false;crossButtons();}
  };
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
  initAllocation();clearSymphony();
}
