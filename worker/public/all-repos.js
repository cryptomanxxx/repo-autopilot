import {renderPulls} from './dashboard-view.js?v=all-open-status-v2';
// Independent, read-only Dashboard mode. Never substitute a cross-repository value
// for the repository picker used by chat, research or any write endpoint.
const $=id=>document.getElementById(id);
let epoch=0,view=null;
export const DETAIL_BATCH=30;
export const allReposActive=()=>!!$('all-repos')?.checked;
export function clearAllRepos(){
  epoch++;view=null;
  if(!$('all-repos'))return;
  $('all-repos').checked=false;
  $('all-repos-view').hidden=true;
  $('single-repo-dashboard').hidden=false;
  $('all-repos-results').replaceChildren();
  $('all-repos-status').textContent='';
  $('all-repos-refresh').disabled=false;
  $('all-repos-more').hidden=true;
  $('all-repos-empty').hidden=true;
  $('all-repos-filter').value='all';
  $('all-repos-summary').replaceChildren();
}
export async function collectOpenPulls(api,repositories,{active=()=>true,onProgress=()=>{}}={}){
  const unique=new Map();
  for(const r of repositories)if(!unique.has(r.fullName.toLowerCase()))unique.set(r.fullName.toLowerCase(),r.fullName);
  const names=[...unique.values()];
  const results=new Array(names.length);
  let next=0,done=0;
  async function worker(){
    while(active()&&next<names.length){
      const index=next++,repository=names[index],pulls=new Map();
      let complete=false,error='';
      try{
        for(let page=1;page<=10&&active();page++){
          const result=await api(`/api/open-pulls?repo=${encodeURIComponent(repository)}&page=${page}`);
          if(result.repository?.toLowerCase()!==repository.toLowerCase()||result.page!==page||!Array.isArray(result.pulls)||typeof result.more!=='boolean')throw new Error('Unexpected repository page.');
          for(const pr of result.pulls)pulls.set(pr.number,pr);
          if(!result.more){complete=true;break;}
        }
        if(!complete)error='More pages may exist; page limit reached.';
      }catch(e){error=e.message||'Repository unavailable.';}
      if(!active())return;
      results[index]={repository,pulls:[...pulls.values()],complete,error};
      onProgress(++done,names.length);
    }
  }
  await Promise.all(Array.from({length:Math.min(3,names.length)},worker));
  return results.filter(Boolean);
}
// PR numbers are unique only inside one repository. Validate returned identity
// before attaching any CI or review evidence to a listed PR.
export const pullKey=(repository,number)=>`${repository.toLowerCase()}#${number}`;
const pullUrl=(repository,number)=>`https://github.com/${repository}/pull/${number}`;
const dashboardUrl=(repository,number)=>`/?repo=${encodeURIComponent(repository)}#pr-${number}`;
function unavailable(repository,pr,message){
  return {...pr,state:'open',url:pullUrl(repository,pr.number),headSha:'',openedAt:pr.updatedAt,mergedAt:null,
    ci:'unknown',readiness:{state:'unknown',label:message?'Status unavailable':'Status not loaded',reasons:[]},
    codex:{state:'unknown',label:'Codex: details unavailable'},progress:{reviewCount:null,updatesAfterReview:null,currentCompleted:false},
    detailError:message||'Load status details to check CI, Codex and merge readiness.'};
}
export function statusCategory(pr){
  if(pr.detailError)return 'unknown';
  if(pr.readiness?.state==='ready')return 'ready';
  if(pr.readiness?.state==='not_ready')return 'attention';
  return 'unknown';
}
export async function collectPullDetails(api,tasks,{active=()=>true,onProgress=()=>{},fresh=false}={}){
  const batch=tasks.slice(0,DETAIL_BATCH),results=[];
  let next=0;
  async function worker(){
    while(active()&&next<batch.length){
      const {repository,pr}=batch[next++],key=pullKey(repository,pr.number);
      let detail;
      try{
        detail=await api(`/api/dashboard/pulls/${pr.number}?repo=${encodeURIComponent(repository)}&updated=${encodeURIComponent(pr.updatedAt||'')}${fresh?'&fresh=1':''}`);
        if(detail?.number!==pr.number||detail.url?.toLowerCase()!==pullUrl(repository,pr.number).toLowerCase()||
          !['open','closed','merged'].includes(detail.state)||!detail.readiness||!Array.isArray(detail.readiness.reasons)||!detail.codex||
          !detail.progress||typeof detail.headSha!=='string')throw new Error('Unexpected PR details.');
        // Incomplete evidence must not be presented as ready even if other reads succeeded.
        if(detail.detailError&&detail.readiness.state==='ready')detail={...detail,readiness:{state:'unknown',label:'Cannot verify merge readiness',reasons:['Incomplete PR details.']}};
      }catch(error){detail=unavailable(repository,pr,error.message||'PR detail request failed.');}
      if(!active())return;
      results.push({key,detail});
      onProgress(results.length,batch.length);
    }
  }
  await Promise.all(Array.from({length:Math.min(3,batch.length)},worker));
  return results;
}
function node(tag,text,className){const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;}
function render(current){
  const container=$('all-repos-results');
  // Keep expansion keyed by repository and PR number, not by a bare PR number.
  const expanded=new Set([...container.querySelectorAll('details[open]')].map(n=>n.dataset.key));
  container.replaceChildren();
  let total=0,ready=0,attention=0,unknown=0,changed=0,failed=0;
  for(const {repository,pulls,complete,error} of current.results){
    const rows=[];
    for(const pr of pulls){
      const key=pullKey(repository,pr.number),loaded=current.details.get(key);
      if(loaded&&loaded.state!=='open'){changed++;continue;}
      const detail=loaded||unavailable(repository,pr,'');
      if(loaded?.detailError)failed++;
      total++;const category=statusCategory(detail);
      if(category==='ready')ready++;else if(category==='attention')attention++;else unknown++;
      rows.push(detail);
    }
    if(complete&&!rows.length)continue;
    const group=node('section','','all-repos-group');
    group.dataset.incomplete=String(!complete);
    group.append(node('h3',`${repository} · ${rows.length}${complete?'':'+'} open`));
    if(!complete)group.append(node('p',error,'muted small'));
    if(rows.length){
      const table=node('div','','compact-list all-repos-table');
      renderPulls(table,rows,{openOnly:true,dashboardUrl:pr=>dashboardUrl(repository,pr.number)});
      for(const row of table.querySelectorAll('details.pr-row')){
        const pr=rows.find(p=>String(p.number)===row.dataset.number);
        row.dataset.key=pullKey(repository,pr.number);
        row.dataset.category=statusCategory(pr);
        row.open=expanded.has(row.dataset.key);
      }
      group.append(table);
    }
    container.append(group);
  }
  const complete=current.results.filter(r=>r.complete).length;
  $('all-repos-summary').replaceChildren(node('strong',`${total} open PRs`),node('span',`${ready} ready to merge`,'ci-success'),node('span',`${attention} need attention`,'readiness-not_ready'),node('span',`${unknown} unverified / not loaded`,'muted'));
  $('all-repos-status').textContent=`${complete}/${current.results.length} repositories completely checked${complete===current.results.length&&!current.truncated?'':' · incomplete list; some PRs may be missing'} · ${current.details.size}/${current.tasks.length} PR statuses requested${failed?` · ${failed} unavailable/incomplete`:''}${changed?` · ${changed} no longer open during scan`:''} · ${new Date(current.scannedAt).toLocaleString()}`;
  $('all-repos-more').hidden=current.details.size>=current.tasks.length;
  applyFilter();
}
function applyFilter(){
  const choice=$('all-repos-filter').value;
  for(const group of $('all-repos-results').querySelectorAll('.all-repos-group')){
    const rows=[...group.querySelectorAll('details.pr-row')];
    for(const row of rows)row.hidden=choice!=='all'&&row.dataset.category!==choice;
    // Keep scan failures visible, even if the group has no rows matching a filter.
    group.hidden=rows.length>0&&rows.every(row=>row.hidden)&&group.dataset.incomplete!=='true';
  }
  const shown=[...$('all-repos-results').querySelectorAll('details.pr-row')].filter(row=>!row.hidden).length;
  $('all-repos-empty').hidden=shown!==0;
  $('all-repos-empty').textContent=choice==='all'?'No open pull requests found in the returned list.':'No pull requests match this filter.';
}
export function initAllRepos({api,onSingle}){
  async function loadBatch(current,active,fresh){
    const pending=current.tasks.filter(t=>!current.details.has(pullKey(t.repository,t.pr.number)));
    const batch=await collectPullDetails(api,pending,{active,fresh,onProgress:(done,total)=>{
      if(active())$('all-repos-status').textContent=`Loading PR status details: ${current.details.size+done}/${current.tasks.length} (batch ${done}/${total})…`;
    }});
    if(!active())return;
    for(const entry of batch)current.details.set(entry.key,entry.detail);
    render(current);
  }
  async function refresh({fresh=false}={}){
    const token=++epoch,active=()=>token===epoch&&allReposActive();
    view=null;
    $('all-repos-refresh').disabled=true;
    $('all-repos-more').disabled=true;
    $('all-repos-more').hidden=true;
    $('all-repos-empty').hidden=true;
    $('all-repos-summary').replaceChildren();
    $('all-repos-results').replaceChildren();
    $('all-repos-status').textContent='Loading repository list…';
    try{
      const {repositories,truncated}=await api('/api/repos?coverage=1');
      if(!active())return;
      const results=await collectOpenPulls(api,repositories,{active,onProgress:(done,total)=>{
        if(active())$('all-repos-status').textContent=`Checked ${done} of ${total} repositories…`;
      }});
      if(!active())return;
      const tasks=results.flatMap(r=>r.pulls.map(pr=>({repository:r.repository,pr})));
      view={results,truncated:truncated!==false,tasks,details:new Map(),scannedAt:Date.now()};
      render(view);
      await loadBatch(view,active,fresh);
    }catch(error){if(active())$('all-repos-status').textContent=`Could not load all repositories: ${error.message}`;}
    finally{if(active()){$('all-repos-refresh').disabled=false;$('all-repos-more').disabled=false;}}
  }
  $('all-repos').onchange=()=>{
    if(allReposActive()){
      $('single-repo-dashboard').hidden=true;
      $('all-repos-view').hidden=false;
      refresh();
    }else{clearAllRepos();onSingle();}
  };
  $('all-repos-filter').onchange=applyFilter;
  $('all-repos-refresh').onclick=()=>refresh({fresh:true});
  $('all-repos-more').onclick=async()=>{
    if(!view||$('all-repos-more').disabled)return;
    const token=epoch,current=view,active=()=>token===epoch&&allReposActive()&&view===current;
    $('all-repos-more').disabled=true;$('all-repos-refresh').disabled=true;
    try{await loadBatch(current,active,true);}
    finally{if(active()){$('all-repos-more').disabled=false;$('all-repos-refresh').disabled=false;}}
  };
}
