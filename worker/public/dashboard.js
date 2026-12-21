import {mergeOriginStats} from './merge-origin.js';
import {renderSummary,renderPulls,renderWorkflows,applyFilters,mergeBlocker,el,link} from './dashboard-view.js?v=merge-origin-column-v3';

import {renderResearch,researchModel} from './research-view.js?v=research-99';
import {initCapacity,updateCapacityObservation,clearCapacityScenario} from './capacity-view.js?v=scope-113';

import {renderResearchPlan,resetResearchPlanView} from './research-plan.js?v=merged-discovery';

import {collectEvidencePages,evidenceCoverageLabel} from './research-evidence-pages.js?v=2';
import {renderActivity} from './activity-stream.js?v=1';
let activityChecking=false;
let planSnapshot=null,planPending=null,planEpoch=0,planLoading=false,planVersion=null,planLastLoad=0,planPageError='';
let researchSnapshot=null,researchEpoch=0,researchLoading=false,researchError=false;
const $=id=>document.getElementById(id);
const REFRESH_MS=180000,VERSION_MS=15000;
// "Show more" raises these in steps, up to the server's maximum.
const PULLS={step:6,max:30},RUNS={step:15,max:60};
let pullLimit=PULLS.step,runLimit=RUNS.step;
let api=null,repository=()=>'',data=null,loading=false,lastLoad=0,pendingPull=null,pinned=null,version=null,merging=false,retried=null,reloadAfter=false,notice='',noticeFrom=0,loads=0;
const askedCodex=new Set();
const status=text=>{$('dashboard-status').replaceChildren(text);};
const filters=()=>applyFilters({pullFilter:$('pr-filter'),workflowFilter:$('workflow-filter'),pulls:$('pulls'),workflows:$('workflows')});

// Shown when one pull request's details cannot be loaded; the rest of the dashboard still renders.
function unavailable(pr,error) {
  return {...pr,draft:false,headSha:'',openedAt:pr.updatedAt,mergedAt:null,ci:'unknown',checksComplete:false,unresolvedThreads:null,
    readiness:{state:'unknown',label:'Details unavailable',reasons:[]},codex:{state:'unknown',label:'Codex: details unavailable'},
    progress:{reviewCount:null,updatesAfterReview:null,currentCompleted:false},detailError:error.message};
}

function updateAge() {
  if(!$('research-view').hidden) showResearch({ageOnly:true});
  if(!data) return;
  const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(data.fetchedAt))/60000));
  $('data-age').textContent=`Live GitHub data · loaded ${minutes} minute${minutes===1?'':'s'} ago · ${version===null?'refreshes every 3 minutes while this tab is open':'updates when GitHub reports a change'}`;
}

function openPending() {
  if(pendingPull===null||!data) return;
  const number=pendingPull;pendingPull=null;
  const row=$('pulls').querySelector(`details[data-number="${number}"]`);
  if(row) {
    retried=null;
    $('pr-filter').value='all';filters();
    row.open=true;row.scrollIntoView({block:'start'});
  } else if(retried!==number) {
    // A pull request opened moments ago may be missing from earlier data: load fresh data once.
    retried=number;pendingPull=number;
    setTimeout(()=>loadDashboard({fresh:true}),0);
  } else if(pinned!==number) {
    // An older pull request, opened by a link: it is loaded by itself and shown after the recent ones.
    pinned=number;pendingPull=number;
    setTimeout(()=>loadDashboard(),0);
  } else {
    retried=null;pinned=null;
    status(el('span',`PR #${number} could not be loaded. `));
    $('dashboard-status').append(link('Open it on GitHub',`https://github.com/${data.repository}/pull/${number}`));
  }
}

export async function loadDashboard({fresh=false,research=false}={}) {
  if(loading||!api||($('dashboard-view').hidden&&!mergeStatsVisible()&&(!research||$('research-view').hidden))) return;
  const epoch=researchEpoch;
  loading=true;researchLoading=true;researchError=false;
  $('research-refresh').disabled=true;
  if(!$('research-view').hidden) showResearch();
  showMergeStatistics({load:false});
  $('refresh').disabled=true;
  const load=++loads;
  // Every request of one load uses the repository selected when it started.
  const target=repository(),query=`repo=${encodeURIComponent(target)}`;
  if(!data) status('Loading live GitHub data…');
  try {
    // The version is read first, so a change reported while loading triggers one more load.
    const seen=(await api(`/api/dashboard/version?${query}`)).version;
    const limits=`${pullLimit>PULLS.step?`&pulls=${pullLimit}`:''}${runLimit>RUNS.step?`&runs=${runLimit}`:''}`;
    const overview=await api(`/api/dashboard?${query}${limits}${fresh?'&fresh=1':''}`);
    // Each pull request is loaded by its own request so every Worker call stays within its GitHub budget.
    const pulls=await Promise.all(overview.pulls.map(pr=>api(`/api/dashboard/pulls/${pr.number}?${query}&updated=${encodeURIComponent(pr.updatedAt)}${fresh?'&fresh=1':''}`).catch(error=>unavailable(pr,error))));
    // A linked pull request older than the overview stays shown below it; one that cannot be read is dropped.
    const extra=pinned&&!overview.pulls.some(pr=>pr.number===pinned)?await api(`/api/dashboard/pulls/${pinned}?${query}${fresh?'&fresh=1':''}`).catch(()=>null):null;
    if(extra) pulls.push(extra);
    if(target!==repository()||epoch!==researchEpoch) return;
    if(typeof overview.repository!=='string'||overview.repository.toLowerCase()!==target.toLowerCase())throw new Error('Dashboard repository mismatch.');
    researchSnapshot={repository:target,overview,details:extra?pulls.slice(0,-1):pulls,failed:false,invalidated:false};
    if(!$('research-view').hidden) showResearch();
    showMergeStatistics({load:false});
    version=seen>0?seen:version;
    data={...overview,pulls,warnings:[...overview.warnings,...pulls.flatMap(pr=>pr.warnings||[])]};
    // The summary counts the recent pull requests only, not a linked older one shown below them.
    renderSummary($('summary'),extra?{...data,pulls:pulls.slice(0,-1)}:data);
    renderPulls($('pulls'),data.pulls,{onMerge:mergePull,onCodex:askCodex,onCI:runCI,askedCodex:(kind,pr)=>pr.codexReviewAsked===true||askedCodex.has(`${kind}:${target}#${pr.number}@${pr.headSha}`)});
    renderWorkflows($('workflows'),data.workflows);
    // More can exist only when a list came back full.
    $('more-pulls').hidden=overview.pulls.length<pullLimit||pullLimit>=PULLS.max;
    $('more-runs').hidden=data.workflows.length<runLimit||runLimit>=RUNS.max;
    filters();
    $('scope').textContent=[data.scope,...data.warnings].join(' ');
    // A merge outcome stays until a load started after the merge shows its result.
    status(notice);if(load>=noticeFrom) notice='';
    updateAge();openPending();
  } catch(error) {
    if(target===repository()&&epoch===researchEpoch) {
      researchError=true;
      if(researchSnapshot) researchSnapshot={...researchSnapshot,failed:true};
      status(data?`Refresh failed; showing earlier data. ${error.message}`:error.message);
      if(!$('research-view').hidden) showResearch();
      showMergeStatistics({load:false});
    }
  } finally {
    // Connected apps do not depend on GitHub, so they load even when the dashboard data fails, and the
    // owner can always revoke one.
    loadConnections();
    loading=false;researchLoading=false;lastLoad=Date.now();$('refresh').disabled=false;$('research-refresh').disabled=false;
    if(!$('research-view').hidden) showResearch();
    showMergeStatistics({load:false});
    // The repository changed while loading, or a merge finished during it: load again.
    if(target!==repository()||reloadAfter||epoch!==researchEpoch) {reloadAfter=false;lastLoad=0;loadDashboard();}
  }
}

// Squash-merges after confirmation. The server checks everything again and merges only the head shown
// here, and only if the unverified items it finds are the ones confirmed in this dialog.
async function mergePull(pr,button) {
  if(merging||mergeBlocker(pr)) return;
  const confirmed=pr.readiness.state==='ready'?[]:pr.readiness.reasons;
  const unverified=confirmed.length?`\n\nNot everything is verified:\n- ${confirmed.join('\n- ')}`:'';
  if(!confirm(`Merge PR #${pr.number} "${pr.title}" into the default branch?${unverified}`)) return;
  const target=repository();
  merging=true;button.disabled=true;status(`Merging PR #${pr.number}…`);
  let outcome;
  try {
    await api('/api/merge',{repository:target,number:pr.number,sha:pr.headSha,confirmed},60000);
    outcome=`PR #${pr.number} merged.`;
  } catch(error) {outcome=error.message;}
  finally {
    merging=false;
    // The data shown is stale now: a load already running or a hidden tab reloads it later, the next
    // time the tab is shown. The outcome is shown now and again once that reload completes.
    invalidateResearch();lastLoad=0;reloadAfter=loading;
    if(target===repository()) {status(outcome);notice=outcome;noticeFrom=loads+1;}
    loadDashboard();
  }
}

// Explicit owner action; no new workflow dispatch or automatic approval.
async function runCI(pr,button) {
  const target=repository();
  if(!confirm(`Approve waiting PR workflows or retry failed jobs for PR #${pr.number} at ${pr.headSha.slice(0,10)}? Review the changes before approving.`)) return;
  button.disabled=true;status(`Requesting CI for PR #${pr.number}…`);
  let outcome;
  try {
    const {outcomes}=await api('/api/run-ci',{repository:target,number:pr.number,sha:pr.headSha},120000);
    const accepted=outcomes.filter(r=>r.accepted).length,refused=outcomes.filter(r=>!r.accepted);
    outcome=outcomes.length?`GitHub accepted ${accepted} CI requests; ${refused.length} refused. ${refused.length?'Check Actions write permission or approve on GitHub.':'Check live CI status before merging.'}`:'No eligible waiting or failed runs found. Open the PR on GitHub if approval is still required.';
  } catch(error) {outcome=error.message;}
  finally {
    button.disabled=false;invalidateResearch();lastLoad=0;reloadAfter=loading;
    if(target===repository()) {status(outcome);notice=outcome;noticeFrom=loads+1;loadDashboard({fresh:true});}
  }
}

// Asks Codex to review the head shown; retries require explicit confirmation.
async function askCodex(action,pr,button) {
  const target=repository();
  if(action.retry&&!confirm(`Request another Codex review for PR #${pr.number}? This may duplicate a running review.`)) return;
  button.disabled=true;status(`Asking Codex to review PR #${pr.number}…`);
  try {
    const {already}=await api(`/api/codex-${action.kind}`,{repository:target,number:pr.number,sha:pr.headSha,retry:action.retry===true,retryAnchor:action.retry?pr.codex.retryAnchor:undefined});
    invalidateResearch();
    askedCodex.add(`${action.kind}:${target}#${pr.number}@${pr.headSha}`);
    button.textContent=action.asked;

    if(target===repository()) status(already?`Codex was already asked to review PR #${pr.number} at this commit.`:`Asked Codex to review PR #${pr.number}. Its result appears here when done.`);
  } catch(error) {
    button.disabled=false;
    if(target===repository()) status(error.message);
  }
}

// Apps connected through the Claude/ChatGPT connector, with a button to revoke each. Reading them needs
// no GitHub request.
async function loadConnections() {
  let data;
  try {data=await api('/api/connections');} catch {return;}
  $('mcp-url').textContent=data.endpoint;
  const list=$('connections');list.replaceChildren();
  if(!data.connections.length) {list.append(el('p','No apps connected yet.','muted connection-empty'));return;}
  for(const c of data.connections) {
    const row=el('div','','connection-row');
    const revoke=el('button','Revoke','secondary');revoke.type='button';
    revoke.onclick=async()=>{
      if(!confirm(`Revoke ${c.name}? It loses access to Repo Autopilot at once.`)) return;
      revoke.disabled=true;
      try {await api('/api/connections/revoke',{id:c.id});status(`${c.name} was revoked.`);} catch(error) {status(error.message);revoke.disabled=false;return;}
      loadConnections();
    };
    row.append(el('strong',c.name),el('span',c.redirectHost?`returns to ${c.redirectHost}`:'','muted small'),el('span',`connected ${new Date(c.created).toLocaleDateString()} · last used ${new Date(c.used).toLocaleString()}`,'muted small'),revoke);
    list.append(row);
  }
}

// Webhook events move the repository's version on; checking it costs no GitHub request.
async function checkVersion() {
  if(loading||!data||$('dashboard-view').hidden||document.hidden) return;
  const target=repository(),epoch=researchEpoch;
  try {
    const {version:current}=await api(`/api/dashboard/version?repo=${encodeURIComponent(target)}`);
    if(target===repository()&&epoch===researchEpoch&&current>0&&current!==version) {invalidateResearch();loadDashboard();}
  } catch {}
}

// Called when another repository is selected: forget the old data and load the new one if visible.
export function setRepository() {
  clearResearch();
  data=null;version=null;pendingPull=null;pinned=null;retried=null;notice='';pullLimit=PULLS.step;runLimit=RUNS.step;
  $('more-pulls').hidden=true;$('more-runs').hidden=true;
  for(const id of ['summary','pulls','workflows']) $(id).replaceChildren();
  $('scope').textContent='';$('data-age').textContent='';status('');
  showMergeStatistics({load:false});
  loadDashboard();
}

export function startDashboard(request,{isVisible,selected}) {
  api=request;repository=selected;
  initCapacity();
  setInterval(()=>{if(isVisible()) checkVersion();if(planVisible()&&!document.hidden)checkPlanVersion();if(activityVisible()&&!document.hidden)checkActivityVersion();},VERSION_MS);
  for(const id of ['pr-filter','workflow-filter']) $(id).addEventListener('change',filters);
  $('refresh').onclick=()=>loadDashboard({fresh:true});
  $('research-refresh').onclick=()=>loadDashboard({fresh:true,research:true});
  $('research-plan-refresh').onclick=()=>loadResearchPlan();
  $('research-plan-more').onclick=()=>loadResearchPlan({more:true});
  $('activity-refresh').onclick=()=>loadDashboard({fresh:true,research:true});
  $('merge-stats-refresh').onclick=()=>loadDashboard({fresh:true});
  $('research-period').onchange=()=>showResearch();
  $('copy-mcp').onclick=async()=>{try {await navigator.clipboard.writeText($('mcp-url').textContent);status('Connector address copied.');} catch {status('Select the address and copy it.');}};
  // A load already running finishes first; the larger list is loaded right after it.
  const more=(id,raise)=>{$(id).onclick=()=>{raise();$(id).hidden=true;if(loading) reloadAfter=true;else loadDashboard();};};
  more('more-pulls',()=>{pullLimit=Math.min(PULLS.max,pullLimit+PULLS.step);});
  more('more-runs',()=>{runLimit=Math.min(RUNS.max,runLimit+RUNS.step);});
  setInterval(()=>{
    updateAge();
    if(isVisible()&&!document.hidden&&Date.now()-lastLoad>=REFRESH_MS) loadDashboard();
  },30000);
  document.addEventListener('visibilitychange',()=>{if(isVisible()&&!document.hidden&&Date.now()-lastLoad>=60000) loadDashboard();});
}

// Called when the dashboard tab is shown; loads data the first time and when it is older than a minute.
export function showDashboard() {
  if(!data||Date.now()-lastLoad>=60000) loadDashboard();
  else openPending();
}

// A message for the dashboard's status line that stays through the next load.
export function dashboardNotice(text) {notice=text;noticeFrom=0;status(text);}

export function showPull(number) {
  pendingPull=number;
  if(data&&!loading) openPending();
}

// Independent main tab: reuse the dashboard sample, without entering research or starting polling.
function mergeStatsVisible(){return !$('merge-stats-view').hidden;}
export function showMergeStatistics({load=true}={}) {
  if(!mergeStatsVisible())return;
  const target=$('merge-stats-results');
  $('merge-stats-refresh').disabled=loading;
  if(researchSnapshot?.repository?.toLowerCase()===repository().toLowerCase()){
    const totals=mergeOriginStats(researchSnapshot.details);
    target.replaceChildren(el('p',`Merged: ${totals.merged} · 🤖 AI: ${totals.ai} · 👤 Human-approved: ${totals.human} · Unknown origin: ${totals.unknown}`),el('p',`Sample: ${researchSnapshot.details.length} PRs; ${totals.unavailable} unavailable details. Loaded ${researchSnapshot.overview.fetchedAt}.`,'muted small'));
    if(researchSnapshot.invalidated||researchSnapshot.failed)target.append(el('p','Earlier snapshot — refresh recommended.','muted small'));
  }else{
    target.textContent=loading?'Loading sample…':researchError?'Sample unavailable; refresh to retry.':'No sample loaded.';
    if(load&&!loading&&!researchError&&repository())loadDashboard();
  }
}

// Research views share the bounded dashboard sample. Activity requests it on entry if absent.
export function showResearch({ageOnly=false}={}) {
  let capacityModel=null;
  try {capacityModel=researchModel(researchSnapshot,repository(),Number($('research-period').value),Date.now());} catch {}
  updateCapacityObservation(capacityModel);
  if(activityVisible()){
    drawActivity();
    if(!ageOnly&&!loading&&!researchSnapshot&&!researchError&&repository())loadDashboard({research:true});
  }
  if(ageOnly&&researchSnapshot) {
    // Update staleness without replacing an expanded table or moving keyboard focus.
    const age=Date.now()-Date.parse(researchSnapshot.overview.fetchedAt);
    if(age>=REFRESH_MS&&!$('research-status').textContent.startsWith('Earlier snapshot')&&!loading)
      $('research-status').textContent='Earlier snapshot — refresh recommended. '+$('research-status').textContent;
    return;
  }
  if(planVisible()&&!planSnapshot&&!planLoading)loadResearchPlan();
  drawPlan();
  renderResearch({snapshot:researchSnapshot,repository:repository(),days:Number($('research-period').value),now:Date.now(),container:$('research-results'),status:$('research-status'),loading:researchLoading});
  if(researchError&&!researchSnapshot&&!researchLoading) $('research-status').textContent='Dashboard sample could not be loaded. Try again.';
  $('research-refresh').disabled=loading;
}
function invalidateResearch() {
  if(researchSnapshot) researchSnapshot={...researchSnapshot,invalidated:true};
  if(!$('research-view').hidden) showResearch();
  showMergeStatistics({load:false});
}
export function clearResearch() {
  clearCapacityScenario();
  researchEpoch++;researchSnapshot=null;researchError=false;
  $('activity-refresh').disabled=false;
  planPageError='';planPending=null;planEpoch++;planSnapshot=null;planVersion=null;planLoading=false;planLastLoad=0;
  updateCapacityObservation(null);
  $('activity-results').replaceChildren();$('activity-status').textContent='';
  $('research-results').replaceChildren();$('research-status').textContent='';$('merge-stats-results').replaceChildren();$('merge-stats-refresh').disabled=false;
  resetResearchPlanView($('research-plan-results'));$('research-plan-results').replaceChildren();$('research-plan-status').textContent='';
  $('research-plan-page-message').textContent='';$('research-plan-more').hidden=true;
}

function planVisible(){return !$('research-view').hidden&&!$('research-panel-plan').hidden;}
function drawPlan(){
 renderResearchPlan({repository:repository(),snapshot:planSnapshot,container:$('research-plan-results'),status:$('research-plan-status'),intermediate:planLoading});
 $('research-plan-refresh').disabled=planLoading;
 const more=$('research-plan-more');
 more.hidden=planSnapshot?.state!=='loaded'||planSnapshot.evidencePage?.nextOffset==null;
 more.disabled=planLoading;
 $('research-plan-page-message').textContent=planPageError||(planLoading?'Loading research evidence… '+evidenceCoverageLabel(planPending):'');
 more.textContent=planLoading?'Loading evidence…':'Load more evidence';
}
async function loadResearchPlan({more=false}={}){
 if(!api||!planVisible()||document.hidden||planLoading||!repository())return;
 const target=repository(),epoch=planEpoch,previous=more?planSnapshot:null;
 if(more&&(previous?.state!=='loaded'||previous.evidencePage?.nextOffset==null))return;
 const current=()=>epoch===planEpoch&&target===repository();
 const visible=()=>current()&&planVisible()&&!document.hidden;
 const query='repo='+encodeURIComponent(target),started=more?planLastLoad:Date.now();
 planPageError='';planLoading=true;
 planPending=previous;
 if(!more&&planSnapshot?.state!=='loaded')planSnapshot={repository:target,state:'loading'};
 drawPlan();
 try{
  const before=await api('/api/dashboard/version?'+query);
  if(!visible())return;
  if(more&&(before.version!==planVersion||Date.now()-started>=REFRESH_MS))throw Error('Evidence expired');
  planVersion=before.version;
  await collectEvidencePages({
   previous,
   shouldContinue:()=>visible()&&Date.now()-started<REFRESH_MS,
   readPage:async snapshot=>{
    if(snapshot){
     const version=await api('/api/dashboard/version?'+query);
     if(!visible()||Date.now()-started>=REFRESH_MS)return null;
     if(version.version!==before.version)throw Error('Evidence revision changed');
    }
    const suffix=snapshot?'&offset='+snapshot.evidencePage.nextOffset+'&sha='+encodeURIComponent(snapshot.sha):'';
    const result=await api('/api/research-plan?'+query+suffix,undefined,120000);
    if(!visible()||Date.now()-started>=REFRESH_MS)return null;
    if(result.repository!==target)throw Error('Repository mismatch');
    return result;
   },
   onPage:snapshot=>{if(visible()){planPending=snapshot;drawPlan();}}
  });
 }catch{if(current()){planPending=null;planSnapshot={repository:target,state:'error'};planPageError='Evidence page could not be verified. Refresh the plan.';}}
 finally{if(current()){
  if(planPending)planSnapshot=planPending;
  else if(planSnapshot?.state==='loading')planSnapshot=null;
  planPending=null;
  planLoading=false;planLastLoad=started;drawPlan();
 }}
}
let planVersionChecking=false;
async function checkPlanVersion(){
 if(planLoading||planVersionChecking||!repository())return;
 const target=repository(),epoch=planEpoch;planVersionChecking=true;
 try{
  const v=await api('/api/dashboard/version?repo='+encodeURIComponent(target));
  if(epoch===planEpoch&&target===repository()&&planVisible()&&(v.version!==planVersion||Date.now()-planLastLoad>=REFRESH_MS))await loadResearchPlan();
 }catch{}finally{planVersionChecking=false;}
}

function activityVisible(){return !$('research-view').hidden&&!$('research-panel-activity').hidden;}
function drawActivity(){
 renderActivity({snapshot:researchSnapshot,repository:repository(),container:$('activity-results'),status:$('activity-status'),loading:researchLoading,error:researchError});
 $('activity-refresh').disabled=loading||researchLoading;
}
async function checkActivityVersion(){
 if(!api||loading||activityChecking||!repository())return;
 const target=repository(),epoch=researchEpoch;activityChecking=true;
 try{
  const {version:current}=await api('/api/dashboard/version?repo='+encodeURIComponent(target));
  if(epoch!==researchEpoch||target!==repository()||!activityVisible()||document.hidden)return;
  if((!researchSnapshot||researchSnapshot.invalidated)&&Date.now()-lastLoad>=VERSION_MS||current>0&&current!==version||Date.now()-lastLoad>=REFRESH_MS)await loadDashboard({research:true});
 }catch{if(epoch===researchEpoch&&target===repository()&&activityVisible()&&Date.now()-lastLoad>=REFRESH_MS)await loadDashboard({research:true});}
 finally{activityChecking=false;}
}
