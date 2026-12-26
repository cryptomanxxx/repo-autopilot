import {mergeOriginLabel} from './merge-origin.js';

const $=id=>document.getElementById(id);
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
const validRepo=r=>typeof r==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(r)&&!['.','..'].includes(r.split('/')[1]);
const origin=p=>p.mergeOriginAvailable===true&&['autonomous-ai','human-approved'].includes(p.mergeOrigin)?p.mergeOrigin:'unknown';
const key=(repo,n)=>repo.toLowerCase()+'#'+n;
const PAGE_LIMIT=10,BATCH_LIMIT=20;
let epoch=0,view=null,request=null,busy=false,choice='all',progress='';
const active=()=>!$('merge-history-view').hidden||!$('merge-stats-view').hidden;
const prefixes=['merge-history','merge-stats'];

export function mergeHistoryModel(repos,{repository='all',mode='all'}={}){
  const events=new Map();
  for(const repo of repos){
    if(!validRepo(repo.repository)||(repository!=='all'&&!same(repo.repository,repository)))continue;
    for(const p of repo.pulls){
      if(!Number.isSafeInteger(p.number)||p.number<1||typeof p.title!=='string'||typeof p.mergedAt!=='string'||!Number.isFinite(Date.parse(p.mergedAt)))continue;
      events.set(key(repo.repository,p.number),{...p,repository:repo.repository,mode:origin(p)});
    }
  }
  const all=[...events.values()].sort((a,b)=>Date.parse(b.mergedAt)-Date.parse(a.mergedAt)||key(a.repository,a.number).localeCompare(key(b.repository,b.number)));
  return {events:all.filter(p=>mode==='all'||p.mode===mode),merged:all.length,ai:all.filter(p=>p.mode==='autonomous-ai').length,human:all.filter(p=>p.mode==='human-approved').length,unknown:all.filter(p=>p.mode==='unknown').length,unavailable:all.filter(p=>p.mergeOriginAvailable!==true).length};
}

export async function collectMergePages(api,repos,{isActive=()=>true,onProgress=()=>{}}={}){
  const tasks=repos.slice(0,BATCH_LIMIT);
  let next=0,done=0;
  async function worker(){
    while(isActive()&&next<tasks.length){
      const repo=tasks[next++],after=repo.cursor;
      try{
        const page=await api('/api/merge-history?repo='+encodeURIComponent(repo.repository)+(after?'&after='+encodeURIComponent(after):''));
        if(!isActive())return;
        if(!validRepo(page?.repository)||!same(page.repository,repo.repository)||!Array.isArray(page.pulls)||page.pulls.length>20||
          !(page.nextCursor===null||typeof page.nextCursor==='string'&&page.nextCursor.length>0&&page.nextCursor.length<=512&&page.nextCursor!==after)||
          page.pulls.some(p=>!Number.isSafeInteger(p?.number)||p.number<1||typeof p.title!=='string'||typeof p.mergedAt!=='string'||!Number.isFinite(Date.parse(p.mergedAt))))
          throw new Error('Unexpected merge history page.');
        repo.pulls.push(...page.pulls);repo.cursor=page.nextCursor;repo.pages++;repo.error='';
      }catch(error){if(!isActive())return;repo.error=error.message||'Repository unavailable.';}
      onProgress(++done,tasks.length);
    }
  }
  await Promise.all(Array.from({length:Math.min(3,tasks.length)},worker));
}
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function selectedRepos(){
  return view?.repos.filter(r=>choice==='all'||same(r.repository,choice))||[];
}
function pending(repos){
  // First reach unscanned repositories, then fetch the next pages of those
  // with the fewest pages loaded. A failure remains retryable on demand.
  return repos.filter(r=>r.pages<PAGE_LIMIT&&(r.pages===0||r.cursor!==null)).sort((a,b)=>a.pages-b.pages||Number(Boolean(a.error))-Number(Boolean(b.error)));
}
const summaryText=model=>`Merged: ${model.merged} · 🤖 AI: ${model.ai} · 👤 Human-approved: ${model.human} · Unknown origin: ${model.unknown}`;
export function renderMergeHistory({repos,repository='all',mode='all',container,summary,model=mergeHistoryModel(repos,{repository,mode})}){
  summary.textContent=summaryText(model);
  container.replaceChildren();
  let day='';
  for(const event of model.events){
    const date=new Date(event.mergedAt),localDay=date.toLocaleDateString();
    if(day!==localDay){day=localDay;container.append(node('li',day,'merge-history-day'));}
    const row=node('li',undefined,'activity-row merge-history-row');
    row.dataset.tone=event.mode==='autonomous-ai'?'purple':event.mode==='human-approved'?'blue':'amber';
    const when=node('time',date.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit'}));when.dateTime=event.mergedAt;when.title=event.mergedAt;
    const detail=node('div',undefined,'merge-history-detail');
    const repo=node('span',event.repository,'muted small');
    const pr=node('a','#'+event.number+' '+event.title,'activity-ref');
    pr.href='https://github.com/'+event.repository+'/pull/'+event.number;pr.target='_blank';pr.rel='noopener noreferrer';
    detail.append(repo,pr);
    const badge=node('span',mergeOriginLabel(event.mode)+(event.mergeOriginAvailable!==true?' · evidence unavailable':''),'merge-history-origin');
    row.append(when,detail,badge);container.append(row);
  }
  if(!model.events.length)container.append(node('li','No matching merges in the loaded pages.','muted small'));
  return model;
}
// One in-memory snapshot, selection and pagination cursor set for both main tabs.
// Origin filtering only changes visible history rows, never overall counts.
function draw(){
  if(!active())return;
  for(const prefix of prefixes){
    $(prefix+'-refresh').disabled=busy;
    $(prefix+'-more').disabled=busy;
    $(prefix+'-repo').value=choice;
    if(!view){$(prefix+'-status').textContent=progress;$(prefix+'-more').hidden=true;}
  }
  if(!view)return;
  const repos=selectedRepos(),mode=$('merge-history-origin').value,model=mergeHistoryModel(repos,{mode});
  const totals=summaryText(model);
  $('merge-stats-results').textContent=totals;
  $('merge-history-summary').textContent=totals;
  if(!$('merge-history-view').hidden)renderMergeHistory({repos,mode,model,container:$('merge-history-results'),summary:$('merge-history-summary')});
  const scanned=repos.filter(r=>r.pages>0).length,complete=repos.filter(r=>r.pages>0&&r.cursor===null&&!r.error).length;
  const capped=repos.filter(r=>r.pages>=PAGE_LIMIT&&r.cursor!==null).length,errors=repos.filter(r=>r.error);
  const coverage=`${scanned}/${repos.length} repositories loaded · ${complete} reached end · ${model.unavailable} unavailable origin records`+
    (view.truncated?' · repository list incomplete':'')+(capped?` · ${capped} reached page limit`:'')+(errors.length?` · ${errors.length} failed (retry with Load more)`:'')+' · local time · refreshed '+new Date(view.startedAt).toLocaleString();
  for(const prefix of prefixes){
    $(prefix+'-status').textContent=(busy?progress+' · ':'')+(prefix==='merge-history'?model.events.length+' shown · ':model.merged+' loaded · ')+coverage;
    $(prefix+'-errors').replaceChildren(...errors.map(r=>node('li',r.repository+': '+r.error)));
    $(prefix+'-more').hidden=!pending(repos).length;
  }
}
function setProgress(text){
  progress=text;
  // Do not repeatedly rebuild the timeline during network requests.
  for(const prefix of prefixes)$(prefix+'-status').textContent=text;
}
export function clearMergeHistory(){
  epoch++;view=null;busy=false;choice='all';progress='';
  $('merge-history-results').replaceChildren();$('merge-history-summary').textContent='';$('merge-stats-results').textContent='';
  $('merge-history-origin').value='all';
  for(const prefix of prefixes){
    $(prefix+'-status').textContent='';$(prefix+'-errors').replaceChildren();
    const opt=node('option','All repositories');opt.value='all';
    $(prefix+'-repo').replaceChildren(opt);$(prefix+'-repo').value='all';
    $(prefix+'-more').hidden=true;$(prefix+'-more').disabled=false;$(prefix+'-refresh').disabled=false;
  }
}
async function loadBatch(){
  if(!view||busy||!active())return;
  const current=view,token=epoch,isActive=()=>active()&&token===epoch&&view===current;
  busy=true;progress='Loading merge pages…';draw();
  try{
    await collectMergePages(request,pending(selectedRepos()),{isActive,onProgress:(done,total)=>{
      if(isActive())setProgress(`Loading merge pages: ${done}/${total} repositories…`);
    }});
  }finally{if(isActive()){busy=false;progress='';draw();}}
}
export async function showMergeHistory(){
  if(!active()||!request)return;
  if(view||busy){draw();return;}
  const token=++epoch,isActive=()=>active()&&token===epoch;
  busy=true;progress='Loading repository list…';draw();
  try{
    const result=await request('/api/repos?coverage=1');
    if(!Array.isArray(result?.repositories))throw new Error('Repository list unavailable.');
    if(!isActive())return;
    const names=[...new Map(result.repositories.filter(r=>validRepo(r?.fullName)).map(r=>[r.fullName.toLowerCase(),r.fullName])).values()];
    view={startedAt:Date.now(),repos:names.map(repository=>({repository,pulls:[],cursor:null,pages:0,error:''})),truncated:result.truncated!==false};
    for(const prefix of prefixes)for(const name of names){const opt=node('option',name);opt.value=name;$(prefix+'-repo').append(opt);}
    busy=false;await loadBatch();
  }catch(error){if(isActive())setProgress('Merge history unavailable: '+error.message);}
  finally{if(isActive()){busy=false;draw();}}
}
export function initMergeHistory(api){
  request=api;
  for(const prefix of prefixes){
    $(prefix+'-refresh').onclick=()=>{clearMergeHistory();return showMergeHistory();};
    $(prefix+'-more').onclick=loadBatch;
    $(prefix+'-repo').onchange=()=>{choice=$(prefix+'-repo').value;draw();};
  }
  $('merge-history-origin').onchange=draw;
}
