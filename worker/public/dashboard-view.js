import {mergeOriginLabel} from './merge-origin.js';
// Dashboard rendering for the Repo Autopilot app.
// It only builds DOM nodes from dashboard data and never fetches anything itself.
export function el(tag,text,className) {const node=document.createElement(tag);node.textContent=text;if(className) node.className=className;return node;}
export function link(text,url) {const node=el('a',text);if(typeof url==='string'&&url.startsWith('https://github.com/')) {node.href=url;node.target='_blank';node.rel='noopener noreferrer';}return node;}
function cell(label,text,className='') {const node=el('span','',`list-cell ${className}`);node.append(el('span',label,'cell-label'),el('span',text));return node;}

export function renderSummary(container,data) {
  container.replaceChildren(el('strong',data.repository),el('span',`Snapshot: ${new Date(data.fetchedAt).toLocaleString()}`),el('span',`${data.pulls.filter(p=>p.state==='open').length} open in recent PRs`));
}

// Merging is offered for open pull requests once Codex has cleared the current code and GitHub reports
// no blocker; the button stays visible but disabled until then, saying why.
export function mergeBlocker(pr) {
  if(pr.codex?.state!=='clear') return 'Waiting for a Codex 👍 on the current code.';
  if(pr.readiness?.state==='not_ready') return `Not ready: ${pr.readiness.reasons.join('; ')}.`;
  return '';
}
// Initial request and explicit retry are separate actions; incomplete history fails closed.
export const CODEX_ACTIONS=[
  {kind:'review',show:state=>['unknown','unverified','requested','running','rejected','clear','findings'].includes(state),label:'Ask Codex to review',asked:'Codex review requested',title:'Comments "@codex review" on the pull request.'},
];
function mergeBar(pr,{onMerge,onCodex,onCI,askedCodex}) {
  const bar=el('div','','merge-bar'),button=el('button','Merge','merge');
  const blocker=mergeBlocker(pr);
  button.type='button';button.disabled=Boolean(blocker);
  if(!blocker) button.classList.add('merge-ready');
  button.onclick=()=>onMerge(pr,button);
  bar.append(button);
  for(const action of CODEX_ACTIONS) {
    if(!onCodex||!action.show(pr.codex?.state)) continue;
    const retry=['requested','running','rejected','clear','findings'].includes(pr.codex?.state);
    const asked=!retry&&askedCodex(action.kind),label=pr.codex?.state==='rejected'?'Retry Codex review':retry?'Request review again':action.label;
    const ask=el('button',asked?action.asked:label,`secondary codex-${action.kind}`);
    ask.type='button';ask.disabled=asked||!pr.headSha||(retry&&!pr.codex?.retryAnchor);ask.title=retry?'Explicitly request another Codex review with your GitHub account.':action.title;
    ask.onclick=()=>onCodex({...action,retry},pr,ask);
    bar.append(ask);
  }
  if(onCI&&!pr.draft&&pr.headSha) {
    const ci=el('button','Run CI','secondary');ci.type='button';
    ci.disabled=pr.ci==='success';
    ci.title='Approve waiting PR workflows or retry failed jobs for this commit.';
    ci.onclick=()=>onCI(pr,ci);
    bar.append(ci);
  }
  bar.append(el('span',blocker||'Codex 👍 on the current code. Squash-merges into the default branch after you confirm.','muted'));
  return bar;
}

// Where a Codex finding stands. It is fixed once its review thread is resolved on GitHub, or once Codex has
// given the current code a 👍 after the finding was reported (it then found nothing left). Reviews can
// overlap, so a finding reported after the 👍 is not covered by it. Changed code is not proof of a fix:
// such a finding waits for Codex to review the change.
export const FINDING_STATES={
  fixed:{icon:'✅',label:'fixed',order:3},
  changed:{icon:'🔄',label:'code changed, waiting for Codex',order:1},
  open:{icon:'⚠',label:'open',order:0},
  unverified:{icon:'❔',label:'status unverified',order:2},
};
export function findingStatus(f,{clearedAt=null}={}) {
  if(f.resolved===true) return {state:'fixed',why:'resolved on GitHub'};
  const cleared=Date.parse(clearedAt),reported=Date.parse(f.at);
  if(cleared&&reported&&reported<=cleared) return {state:'fixed',why:'Codex 👍 on the current code'};
  if(f.outdated===true) return {state:'changed'};
  return {state:f.resolved===false?'open':'unverified'};
}
function findingItem(f,status) {
  const state=FINDING_STATES[status.state];
  const item=el('li','',`finding finding-${f.priority.toLowerCase()} finding-${status.state}`);
  const where=[f.path?`${f.path}${f.line?`:${f.line}`:''}`:'location unknown',f.current?'current code':f.commit?`older commit ${f.commit.slice(0,7)}`:'commit unknown',status.why?`${state.label}: ${status.why}`:state.label].join(' · ');
  const icon=el('span',state.icon,'finding-state');icon.title=state.label;
  item.append(icon,el('span',f.priority,'finding-priority'),link(f.title,f.url),el('span',where,'muted small'));
  return item;
}
// Codex's findings on the pull request: open ones first, fixed ones last with a green check; newest first
// within each group.
export function findingsSection(findings,{clearedAt=null}={}) {
  const items=(findings?.items||[]).map(f=>({f,status:findingStatus(f,{clearedAt})}));
  if(!items.length) return null;
  items.sort((a,b)=>FINDING_STATES[a.status.state].order-FINDING_STATES[b.status.state].order||Date.parse(b.f.at)-Date.parse(a.f.at));
  const section=el('div','','findings');
  const count=state=>items.filter(i=>i.status.state===state).length;
  const counts=[`${count('open')} open`,...['changed','unverified','fixed'].filter(s=>count(s)).map(s=>`${count(s)} ${s==='changed'?'waiting for Codex':s}`)].join(' · ');
  section.append(el('h3',`Codex findings · ${counts}${findings.incomplete?' (list may be incomplete)':''}`));
  const list=el('ul','','finding-list');list.append(...items.map(i=>findingItem(i.f,i.status)));section.append(list);
  return section;
}

// Display source evidence, never turn a short prefix or PR-wide reaction into a full SHA.
export function codexHeadDisplay(pr) {
  const valid=v=>typeof v==='string'&&/^[a-f0-9]{7,40}$/i.test(v);
  const head=valid(pr.headSha)&&pr.headSha.length===40?pr.headSha.toLowerCase():null;
  const evidence=pr.codex||{};
  const commit=valid(evidence.commit)?evidence.commit.toLowerCase():null;
  const result=(state,label)=>({state,label,head,commit});
  if(!head||pr.detailError||pr.progress?.truncated||evidence.state==='incomplete') return result('unknown','Unverified — review evidence incomplete');
  if(['running','requested'].includes(evidence.state)) return result('pending','Awaiting review of latest commit');
  if(evidence.state==='rejected') return result('unknown','Unverified — review request rejected');
  if(commit&&!head.startsWith(commit)) return result('pending','Awaiting review of latest commit — previous evidence is for older code');
  if(evidence.state==='clear'&&commit===head) return result('clear','Latest commit cleared by Codex (exact SHA match)');
  if(evidence.state==='clear'&&commit&&head.startsWith(commit)){
    const r=evidence.prefixResolution;
    if(r?.scope==='pr-commits'&&r.prefix===commit&&r.sha===head)return result('prefix-clear','Latest commit cleared — unique prefix in GitHub PR commits');
    return result('unknown','Reviewed prefix matches latest commit — full SHA unverified');
  }
  if(evidence.state==='findings'&&commit&&head.startsWith(commit)) return result('findings','Codex findings — review is not clear');
  return result('unknown','Unverified — no current commit clearance');
}
export function renderCodexHead(pr) {
  const evidence=codexHeadDisplay(pr);
  const panel=el('section','','codex-head-evidence');
  panel.append(el('h3','Codex Review Status'));
  const line=(label,sha)=>{
    const row=el('p','');
    const value=el('code',sha?(sha.length===40?sha.slice(0,10):sha+' (prefix)'):'Unknown');
    if(sha) value.title=sha;
    row.append(el('strong',label+': '),value);
    return row;
  };
  panel.append(line('Latest commit',evidence.head),line('Codex evidence commit',evidence.commit),
    el('p',evidence.label,'codex-status codex-'+(evidence.state==='prefix-clear'?'clear':evidence.state)));
  if(evidence.state==='prefix-clear')panel.append(line('Resolved PR commit',evidence.head),el('p','Unique within the complete PR commit list; original Codex evidence is abbreviated.','muted small'));
  panel.append(el('p','Observed dashboard evidence only; not independent R10 authorization.','muted small'));
  return panel;
}
export function renderPull(pr,{open=false,onMerge,onCodex,onCI,askedCodex=()=>false,openOnly=false,dashboardUrl=null}={}) {
  const node=el('details','','pr-row');
  node.dataset.number=String(pr.number);node.dataset.state=pr.state;node.dataset.attention=String(pr.state==='open'&&pr.readiness.state!=='ready');node.open=open;
  const summary=el('summary','','pr-summary');
  const progress=pr.progress;
  const waiting=['running','requested'].includes(pr.codex.state);
  const headEvidence=codexHeadDisplay(pr);
  const codexText=pr.codex.state==='clear'?(headEvidence.state==='clear'?'✅ Latest commit clear':headEvidence.state==='prefix-clear'?'✅ PR prefix verified':'❔ SHA unverified'):pr.codex.state==='findings'?'⚠ Findings':pr.codex.state==='rejected'?'❌ Request rejected':waiting?'🔄 Pending':pr.codex.state==='incomplete'?'❔ History incomplete':progress.currentCompleted?'✓ Reviewed · unverified':'❔ Unverified';
  const mergedCi=pr.postMergeCi || {state:'unknown',complete:false,available:false};
  const experiments=pr.postMergeExperiments;
  const runs=experiments?.runs||[];
  const experimentStates=runs.map(r=>r.state);
  const ciText=state=>state==='success'?'✅ Passed':state==='failure'?'❌ Failed':state==='pending'?'🔄 Running':'❔ Unknown';
  const postMergeLabel=evidence=>!evidence?'—':!evidence.available?'❔ Unavailable':evidence.state==='failure'?ciText('failure'):!evidence.complete?'❔ Incomplete':evidence.runs?.length===0?'—':ciText(evidence.state);
  const deployment=pr.postMergeDeployment,runtime=pr.postMergeRuntime;
  const mergedLabel=pr.state==='merged'?(mergedCi.available===false?'❔ Unavailable':mergedCi.state==='failure'?ciText('failure'):mergedCi.complete===false?'❔ Incomplete':ciText(mergedCi.state)):'—';
  const experimentState=experimentStates.includes('failure')?'failure':!experiments?.complete||experimentStates.includes('unknown')?'unknown':experimentStates.includes('pending')?'pending':runs.length?'success':'unknown';
  const experimentLabel=!experiments?'—':!experiments.available?'❔ Unavailable':experimentState==='failure'?ciText(experimentState):!experiments.complete?'❔ Incomplete':runs.length?ciText(experimentState):'—';
  const mainCell=cell('Main CI',mergedLabel,`post-merge-summary ci-${pr.state==='merged'?mergedCi.state:'unknown'}`);
  if(deployment||runtime) {
    mainCell.append(cell('Deployment',postMergeLabel(deployment),`post-merge-sub ci-${deployment?.state||'unknown'}`),cell('Runtime Health',postMergeLabel(runtime),`post-merge-sub ci-${runtime?.state||'unknown'}`));
  }
  // The marker describes the recorded decision, not the PR author or a verified actor identity.
  const origin=pr.state==='merged'&&pr.mergeOriginAvailable===true?pr.mergeOrigin:'unknown';
  const originText=pr.state!=='merged'?'':origin==='autonomous-ai'?'🤖 AI':origin==='human-approved'?'👤 Human':'—';
  const originCell=cell('Merged by',originText,'merge-origin '+(origin==='autonomous-ai'?'origin-ai':origin==='human-approved'?'origin-human':'muted'));
  if(pr.state==='merged')originCell.title=mergeOriginLabel(origin)+' · Recorded merge decision, not verified actor identity.';
  summary.append(cell('PR',`#${pr.number} ${pr.title}`,'pr-title'),cell('Merge',pr.readiness.label,`readiness-${pr.readiness.state}`));
  if(!openOnly)summary.append(originCell);
  summary.append(cell('PR CI',ciText(pr.ci),`ci-${pr.ci}`));
  if(!openOnly)summary.append(mainCell,cell('Experiment',experimentLabel,`ci-${experimentState}`));
  summary.append(cell('Codex',codexText,`codex-${pr.codex.state==='clear'?(headEvidence.state==='prefix-clear'?'clear':headEvidence.state):pr.codex.state}`),cell('Reviews',progress.reviewCount===null?'?':`≥${progress.reviewCount}`),cell('Commits',String(progress.updatesAfterReview??'?')),cell('P1',progress.findings?`${progress.findings.incomplete?'≥':''}${progress.findings.p1}`:'?'),cell('P2',progress.findings?`${progress.findings.incomplete?'≥':''}${progress.findings.p2}`:'?'));
  summary.append(el('span','Details','expand-label'));
  node.append(summary);
  const detail=el('div','','pr-detail');
  if(dashboardUrl){
    const row=el('p','');
    const destination=el('a','Open PR in repository dashboard');
    destination.href=dashboardUrl;
    row.append(destination);detail.append(row);
  }
  if(pr.state==='open'&&!pr.detailError&&onMerge) detail.append(mergeBar(pr,{onMerge,onCodex,onCI,askedCodex}));
  if(pr.state==='merged') {
    detail.append(el('p',`Merge origin: ${mergeOriginLabel(origin)}. ${pr.mergeOriginAvailable===true?'':'Provenance details unavailable or not verified. '}Recorded merge decision, not verified actor identity.`));
    detail.append(el('p',`PR-head CI: ${ciText(pr.ci)} (commit ${pr.headSha.slice(0,10)}). This is historical, pre-merge evidence.`));
    detail.append(el('p',`Post-merge main CI: ${mergedLabel} (merge commit ${mergedCi.sha?.slice(0,10)||'unavailable'}). Checked independently; unknown is not a failure or a pass.`));
    if(deployment||runtime) {
      detail.append(el('p','Debatt-AI: Main CI tracks push tests, build and provider lint. Deployment tracks the Vercel commit status. Runtime Health tracks scheduled invariant and QA observer runs. Latest observed run per workflow on this merge SHA; not a live site health guarantee. A dash means no matching run observed.','muted'));
      for(const [label,evidence] of [['Main CI workflows',mergedCi],['Deployment',deployment],['Runtime Health',runtime]]) {
        detail.append(el('h3',label),el('p',postMergeLabel(evidence)));
        for(const run of evidence?.runs||[]) {
          const row=el('p','');row.append(el('span',ciText(run.state)+' · ',`ci-${run.state}`),link(run.name,run.url));detail.append(row);
        }
      }
    } else if(!experiments) detail.append(el('p','This repository has no configured post-merge classification; Main CI is the combined commit-check status and can include deployment or monitoring.','muted'));
    if(experiments) {
      detail.append(el('h3','Experiment runs'),el('p',runs.length?'Scientific workflows are reported separately from Main CI.':experiments.complete?'No tracked experiment run was found for this merge commit.':`Experiment evidence: ${experimentLabel}.`));
      for(const run of runs) {
        const row=el('p','');
        row.append(el('span',ciText(run.state)+' · ',`ci-${run.state}`),link(run.name,run.url));
        detail.append(row);
      }
    }
  }
  detail.append(renderCodexHead(pr));
  const findings=findingsSection(progress.findings,{clearedAt:pr.codex?.state==='clear'?pr.codex.clearedAt:null});
  if(findings) detail.append(findings);
  const flow=el('ol','','review-flow');
  for(const event of progress.events||[]) {const step=el('li','',`flow-${event.kind}`);step.append(el('strong',event.label),el('span',`${new Date(event.at).toLocaleString()}${event.commit?' · '+event.commit.slice(0,10):''}`,'muted'));flow.append(step);}
  detail.append(el('h3','PR activity'),el('p','Observed GitHub history; code changes do not prove an agent fixed findings. Earlier events may be missing.','muted'),flow);
  for(const reason of pr.readiness.reasons) detail.append(el('p',reason,'muted'));
  detail.append(el('p',`${['running','findings','clear'].includes(pr.codex.state)||progress.currentCompleted?'✅':'❔'} Codex review acknowledged`));
  detail.append(el('p',`${waiting?'🔄':progress.currentCompleted?'✅':'⏳'} Latest code review ${waiting?'pending':progress.currentCompleted?'completed':'not verified'}`));
  detail.append(el('p',pr.codex.label,`codex-status codex-${pr.codex.state}`));
  if(pr.codex.state==='rejected'&&pr.codex.url) detail.append(link('View Codex rejection on GitHub',pr.codex.url));
  detail.append(el('p',`Completed reviews: ${progress.reviewCount===null?'unknown':`at least ${progress.reviewCount}`} · Commits after review: ${progress.updatesAfterReview??'unknown'}`));
  detail.append(el('p',`Historical Codex findings: ${progress.findings?.p1??'?'} P1 · ${progress.findings?.p2??'?'} P2${progress.findings?.incomplete?' (incomplete history)':''} · Unresolved review threads: ${pr.unresolvedThreads??'unverified'}`));
  detail.append(el('p','Commits count commits after review; they do not confirm that findings were fixed.','muted'));
  detail.append(el('p',`Head: ${pr.headSha.slice(0,10)} · Opened: ${new Date(pr.openedAt).toLocaleString()}`));
  detail.append(el('p',pr.mergedAt?`Merged: ${new Date(pr.mergedAt).toLocaleString()}`:`Updated: ${new Date(pr.updatedAt).toLocaleString()}`));
  detail.append(el('p',`${pr.state}${pr.draft?' · draft':''}`));
  if(pr.detailError) detail.append(el('p',`Details unavailable: ${pr.detailError}`,'error'));
  detail.append(link('View PR and review history on GitHub',pr.url));
  node.append(detail);
  return node;
}

// Keeps the rows the viewer has expanded open across refreshes.
export function renderPulls(container,pulls,{onMerge,onCodex,onCI,askedCodex=()=>false,openOnly=false,dashboardUrl=()=>null}={}) {
  const expanded=new Set([...container.querySelectorAll('details[open]')].map(n=>n.dataset.number));
  container.replaceChildren();
  const headings=el('div','','pr-summary list-head');for(const title of (openOnly?['PR','Merge','PR CI','Codex','#Reviews','#Commits','#P1','#P2']:['PR','Merge','Merged by','PR CI','Post-merge','Experiment','Codex','#Reviews','#Commits','#P1','#P2'])) headings.append(el('span',title));headings.setAttribute('aria-hidden','true');container.append(headings);
  for(const pr of pulls) container.append(renderPull(pr,{open:expanded.has(String(pr.number)),onMerge,onCodex,onCI,askedCodex:kind=>askedCodex(kind,pr),openOnly,dashboardUrl:dashboardUrl(pr)}));
  if(!pulls.length) container.append(el('p','No pull requests found.'));
}

export function renderWorkflows(container,workflows) {
  container.replaceChildren(...workflows.map(r=>{
    const node=el('div','','workflow-row');
    node.dataset.category=/deploy|pages/i.test(r.name)?'deployment':/(?:\bci\b|test|build|lint|continuous integration|check)/i.test(r.name)?'ci':'other';
    const title=el('span','','workflow-title');title.append(link(`${r.runNumber?'#'+r.runNumber+' ':''}${r.title||r.name}`,r.url));
    node.append(title,cell('Workflow',r.name),cell('Status',r.current?'Publishing this data':r.conclusion||r.status),cell('Branch',r.branch),cell('Updated',new Date(r.updatedAt).toLocaleString()));
    return node;
  }));
  const head=el('div','','workflow-row list-head');for(const title of ['Run','Workflow','Status','Branch','Updated']) head.append(el('span',title));head.setAttribute('aria-hidden','true');container.prepend(head);
  if(!workflows.length) container.append(el('p','No workflow runs found.'));
}

export function applyFilters({pullFilter,workflowFilter,pulls,workflows}) {
  const choice=pullFilter.value;
  for(const row of pulls.querySelectorAll('.pr-row')) row.hidden=!(choice==='all'||row.dataset.state===choice||choice==='attention'&&row.dataset.attention==='true');
  const workflow=workflowFilter.value;
  for(const row of workflows.querySelectorAll('.workflow-row:not(.list-head)')) row.hidden=workflow!=='all'&&row.dataset.category!==workflow;
}
