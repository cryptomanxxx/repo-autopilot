// Independent, read-only Dashboard mode. Never substitute a cross-repository value
// for the repository picker used by chat, research or any write endpoint.
const $=id=>document.getElementById(id);
let epoch=0;
export const allReposActive=()=>!!$('all-repos')?.checked;
export function clearAllRepos(){
  epoch++;
  if(!$('all-repos'))return;
  $('all-repos').checked=false;
  $('all-repos-view').hidden=true;
  $('single-repo-dashboard').hidden=false;
  $('all-repos-results').replaceChildren();
  $('all-repos-status').textContent='';
  $('all-repos-refresh').disabled=false;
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
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
function anchor(text,url){const a=node('a',text);a.href=url;return a;}
function render(results,truncated){
  const container=$('all-repos-results');
  container.replaceChildren();
  for(const {repository,pulls,complete,error} of results){
    if(complete&&!pulls.length)continue;
    const group=node('section','');group.className='compact-list';
    group.append(node('h3',`${repository} · ${pulls.length}${complete?'':'+'} open`));
    if(!complete){const p=node('p',error);p.className='muted small';group.append(p);}
    for(const pr of pulls){
      const row=node('div','');row.className='all-repos-row';
      const link=anchor(`#${pr.number} ${pr.title}`,`https://github.com/${repository}/pull/${pr.number}`);
      link.target='_blank';link.rel='noopener noreferrer';
      row.append(link,node('span',pr.draft?'Draft':'Open'),anchor('Details in Repo Autopilot',`/?repo=${encodeURIComponent(repository)}#pr-${pr.number}`));
      group.append(row);
    }
    container.append(group);
  }
  const total=results.reduce((n,r)=>n+r.pulls.length,0),complete=results.filter(r=>r.complete).length;
  $('all-repos-status').textContent=`${total} open PRs found · ${complete}/${results.length} repositories completely checked${complete===results.length&&!truncated?'':' · incomplete results; some PRs may be missing'} · ${new Date().toLocaleString()}`;
}
export function initAllRepos({api,onSingle}){
  async function refresh(){
    const token=++epoch,active=()=>token===epoch&&allReposActive();
    $('all-repos-refresh').disabled=true;
    $('all-repos-results').replaceChildren();
    $('all-repos-status').textContent='Loading repository list…';
    try{
      const {repositories,truncated}=await api('/api/repos?coverage=1');
      if(!active())return;
      const results=await collectOpenPulls(api,repositories,{active,onProgress:(done,total)=>{
        if(active())$('all-repos-status').textContent=`Checked ${done} of ${total} repositories…`;
      }});
      if(active())render(results,truncated!==false);
    }catch(error){if(active())$('all-repos-status').textContent=`Could not load all repositories: ${error.message}`;}
    finally{if(active())$('all-repos-refresh').disabled=false;}
  }
  $('all-repos').onchange=()=>{
    if(allReposActive()){
      $('single-repo-dashboard').hidden=true;
      $('all-repos-view').hidden=false;
      refresh();
    }else{clearAllRepos();onSingle();}
  };
  $('all-repos-refresh').onclick=refresh;
}
