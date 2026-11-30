// Owner-only forum UI. No automatic writes, agent calls or publication.
const general=Object.freeze({id:'general',label:'General Research & Visions',topic:'What should our next research vision be?'});
const sameRepo=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length>0&&b.length>0&&a.toLowerCase()===b.toLowerCase();
export function forumAreas(repository,snapshot){
 if(!sameRepo(snapshot?.repository,repository)||snapshot.state!=='loaded'||typeof snapshot.sha!=='string'||!/^[a-f0-9]{40}$/.test(snapshot.sha)||!Array.isArray(snapshot.groups)||snapshot.groups.length<1||snapshot.groups.length>12)return null;
 const titles=new Set(),areas=[general];
 for(const g of snapshot.groups){
  if(typeof g?.title!=='string'||!g.title.trim()||g.title.length>120||titles.has(g.title))return null;
  titles.add(g.title);
  areas.push({id:'track:'+g.title,label:g.title,topic:'Research discussion: '+g.title});
 }
 return areas;
}
const $=id=>document.getElementById(id);
let repository=()=>'',active=()=>false,api=null,areas=[general],epoch=0,loadedRepo=null,busy=false,repositoryId=null,records=[],nextAfter=null,pending=null,replyTo=null;
const validId=n=>Number.isSafeInteger(n)&&n>0;
const scoped=(r,target,id)=>sameRepo(r?.repository,target)&&validId(r.repositoryId)&&(id===null||r.repositoryId===id);
export function validForumPage(page,target,id,after){
 if(!scoped(page,target,id)||page.dispatchAuthorized!==false||page.referenceOnly!==false||!Array.isArray(page.records)||page.records.length>20)return false;
 let seq=after;
 for(const r of page.records){
  if(!scoped(r,target,page.repositoryId)||r.sequence!==seq+1||r.sequence>256||r.provenance!=='owner-saved-draft'||r.referenceOnly!==false||r.dispatchAuthorized!==false||typeof r.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(r.id)||typeof r.area!=='string'||r.area.length>126||typeof r.body!=='string'||!r.body.trim()||r.body.length>1000||!Number.isSafeInteger(r.createdAt)||r.createdAt<0)return false;
  if(Object.hasOwn(r,'replyTo')&&(!Number.isSafeInteger(r.replyTo)||r.replyTo<1||r.replyTo>=r.sequence))return false;
  seq=r.sequence;
 }
 return page.nextAfter===null||page.records.length===20&&page.nextAfter===seq&&seq<256;
}
function rootFor(sequence){
 return records.find(r=>r.sequence===sequence&&r.replyTo===undefined);
}
function cancelReply(){
 replyTo=null;$('forum-reply-status').textContent='New discussion thread';
 $('forum-cancel-reply').hidden=true;
}
function chooseReply(root){
 if(busy||!active()||!sameRepo(loadedRepo,repository())||rootFor(root.sequence)!==root||!forumPreview(root.area))return;
 // Never silently redirect existing unsaved text.
 if($('forum-draft').value.trim()){$('forum-status').textContent='Clear or save your current draft before choosing a reply.';return;}
 replyTo=root.sequence;pending=null;$('forum-area').value=root.area;
 $('forum-reply-status').textContent='Reply to thread #'+root.sequence;
 $('forum-cancel-reply').hidden=false;renderForum();controls();
}
function controls(){
 const ready=active()&&sameRepo(loadedRepo,repository())&&validId(repositoryId);
 $('forum-save').disabled=!ready||busy||!forumPreview($('forum-area').value);
 $('forum-draft').disabled=!ready||busy;
 $('forum-area').disabled=busy||replyTo!==null;
 $('forum-cancel-reply').disabled=busy;
 $('forum-more').hidden=nextAfter===null;
 $('forum-more').disabled=!ready||busy;
 $('forum-refresh').disabled=busy;
}
function renderHistory(){
 const list=$('forum-local-messages');list.replaceChildren();
 // Chronological pages are preserved; replies are grouped beneath their loaded roots.
 for(const r of records.filter(r=>r.replyTo===undefined)){
  const item=document.createElement('li');
  item.textContent='Owner thread · '+r.area+' · #'+r.sequence+' — '+r.body;
  if(forumPreview(r.area)){
   const button=document.createElement('button');button.type='button';button.textContent='Reply to #'+r.sequence;
   button.addEventListener('click',()=>chooseReply(r));item.append(button);
  }
  const replies=document.createElement('ol');
  for(const reply of records.filter(x=>x.replyTo===r.sequence)){
   const entry=document.createElement('li');entry.textContent='Owner reply · #'+reply.sequence+' — '+reply.body;replies.append(entry);
  }
  if(replies.children.length)item.append(replies);
  list.append(item);
 }
 $('forum-history-status').textContent=repositoryId===null?'History not loaded.':records.length+' saved drafts loaded'+(nextAfter!==null?' — more available.':'.');
}
function setAreas(next,selected='general'){
 areas=next;const area=$('forum-area');area.replaceChildren();
 for(const a of areas){const option=document.createElement('option');option.value=a.id;option.textContent=a.label;area.append(option);}
 area.value=next.some(a=>a.id===selected)?selected:'general';renderForum();
}
export function clearForum(){
 epoch++;busy=false;loadedRepo=null;repositoryId=null;records=[];nextAfter=null;pending=null;
 $('forum-draft').value='';$('forum-status').textContent='';cancelReply();
 setAreas([general]);renderHistory();$('forum-plan-status').textContent='Research tracks not loaded.';controls();
}
export function forumPreview(area){
 const a=areas.find(x=>x.id===area);
 return a?{area:a.id,topic:a.topic,synthetic:true,dispatchAuthorized:false}:null;
}
function renderForum(){
 const p=forumPreview($('forum-area').value);
 $('forum-topic').textContent=p?.topic||'Select a discussion area.';
 $('forum-scope').textContent=active()&&repository()?'Selected repository: '+repository()+' — private owner forum.':'No active forum scope.';
}
function current(ticket,target){return ticket===epoch&&active()&&sameRepo(repository(),target);}
async function readPage(target,after,id){
 const page=await api('/api/forum?repo='+encodeURIComponent(target)+'&after='+after+'&limit=20',undefined,120000);
 if(!validForumPage(page,target,id,after))throw Error('Invalid forum history');
 return page;
}
export async function loadMoreForum(){
 if(busy||!active()||!sameRepo(loadedRepo,repository())||!validId(repositoryId)||nextAfter===null)return;
 const target=repository(),ticket=epoch,id=repositoryId,after=nextAfter;busy=true;controls();
 try{
  const page=await readPage(target,after,id);
  if(!current(ticket,target))return;
  records=[...records,...page.records];nextAfter=page.nextAfter;renderHistory();
 }catch{if(current(ticket,target))$('forum-status').textContent='History page unavailable. Refresh to verify repository identity.';}
 finally{if(ticket===epoch){busy=false;controls();}}
}
export async function saveForum(){
 const target=repository(),area=$('forum-area').value,value=$('forum-draft').value.trim();
 if(busy||!active()||!sameRepo(loadedRepo,target)||!validId(repositoryId)||!forumPreview(area)||!value||value.length>1000)return;
 const ticket=epoch,id=repositoryId;
 // Retain the same id for an identical explicit retry after an uncertain response.
 if(replyTo!==null&&rootFor(replyTo)?.area!==area)return;
 if(!pending||pending.area!==area||pending.body!==value||(pending.replyTo??null)!==replyTo)pending={id:crypto.randomUUID(),area,body:value,...(replyTo!==null?{replyTo}:{})};
 const draft={...pending};
 busy=true;controls();$('forum-status').textContent='Saving to private forum…';
 try{
  const saved=await api('/api/forum',{repository:target,repositoryId:id,confirmSave:true,draft},120000);
  if(!current(ticket,target))return;
  if(!scoped(saved,target,id)||saved.id!==draft.id||saved.area!==draft.area||saved.body!==draft.body||(saved.replyTo??null)!==(draft.replyTo??null)||saved.provenance!=='owner-saved-draft'||saved.referenceOnly!==false||saved.dispatchAuthorized!==false||!Number.isSafeInteger(saved.sequence)||saved.sequence<1||saved.sequence>256)throw Error('Invalid save receipt');
  pending=null;$('forum-draft').value='';cancelReply();
  $('forum-status').textContent='Saved permanently · #'+saved.sequence+'.';
  // Reload first page rather than splicing a receipt into an incomplete history.
  try{
   const page=await readPage(target,0,id);
   if(!current(ticket,target))return;
   records=page.records;nextAfter=page.nextAfter;renderHistory();
  }catch{if(current(ticket,target))$('forum-status').textContent='Saved permanently; history refresh failed. Reload history.';}
 }catch{if(current(ticket,target))$('forum-status').textContent='Save not confirmed. Retry unchanged draft or reload history to check; do not assume it failed.';}
 finally{if(ticket===epoch){busy=false;controls();}}
}
export function initForum({selected,isActive,api:request}){
 repository=selected;active=isActive;api=request;
 $('forum-area').addEventListener('change',()=>{renderForum();controls();});
 $('forum-cancel-reply').addEventListener('click',()=>{if(busy)return;if($('forum-draft').value.trim()){$('forum-status').textContent='Clear your reply text before cancelling its destination.';return;}cancelReply();pending=null;controls();});
 $('forum-refresh').addEventListener('click',()=>refreshForum({force:true}));
 $('forum-more').addEventListener('click',()=>loadMoreForum());
 $('forum-form').addEventListener('submit',event=>{event.preventDefault();return saveForum();});
 clearForum();
}
export async function refreshForum({force=false}={}){
 renderForum();
 const target=repository();
 if(!active()||!target||!api||busy||(!force&&sameRepo(loadedRepo,target)))return;
 const selected=$('forum-area').value,priorId=repositoryId,priorPending=pending,priorReply=replyTo;
 cancelReply();
 const ticket=++epoch;busy=true;loadedRepo=null;repositoryId=null;records=[];nextAfter=null;pending=null;
 setAreas([general]);renderHistory();controls();$('forum-plan-status').textContent='Loading repository research tracks…';
 try{
  const snapshot=await api('/api/research-plan?repo='+encodeURIComponent(target),undefined,120000);
  if(!current(ticket,target))return;
  if(!sameRepo(snapshot?.repository,target))throw Error('Repository mismatch');
  const next=forumAreas(target,snapshot);
  if(next){
   setAreas(next,selected);$('forum-plan-status').textContent='Research tracks from selected repository · revision '+snapshot.sha.slice(0,12)+'.';
  }else if(snapshot.state==='missing'){
   $('forum-plan-status').textContent='No research-plan.json on the default branch. General discussion only.';
  }else throw Error('Research plan unavailable');
  const page=await readPage(target,0,null);
  if(!current(ticket,target))return;
  repositoryId=page.repositoryId;records=page.records;nextAfter=page.nextAfter;loadedRepo=target;renderHistory();
  if($('forum-area').value!==selected||priorId!==null&&priorId!==repositoryId||priorReply!==null&&rootFor(priorReply)?.area!==selected){
   $('forum-draft').value='';$('forum-status').textContent='Draft cleared because its discussion area or repository identity changed.';
  }else if(priorId===repositoryId){pending=priorPending;if(priorReply!==null){replyTo=priorReply;$('forum-reply-status').textContent='Reply to thread #'+replyTo;$('forum-cancel-reply').hidden=false;}}
 }catch{if(current(ticket,target)){ $('forum-draft').value='';pending=null;$('forum-status').textContent='Unsaved text cleared because its destination could not be verified.';$('forum-plan-status').textContent='Research tracks or history unavailable. Refresh to retry. Saving disabled.';}}
 finally{if(ticket===epoch){busy=false;controls();}}
}
