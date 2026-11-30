// Repository-scoped local forum preview. Only reads the existing research-plan API.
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
let repository=()=>'',active=()=>false,readPlan=null,areas=[general],epoch=0,loadedRepo=null,busy=false;
function clearDrafts(){
 $('forum-draft').value='';$('forum-local-messages').replaceChildren();$('forum-status').textContent='';
}
function setAreas(next){
 areas=next;const area=$('forum-area');area.replaceChildren();
 for(const a of areas){const option=document.createElement('option');option.value=a.id;option.textContent=a.label;area.append(option);}
 area.value='general';clearDrafts();renderForum();
}
export function clearForum(){
 epoch++;busy=false;loadedRepo=null;setAreas([general]);
 $('forum-plan-status').textContent='Research tracks not loaded.';
 $('forum-refresh').disabled=false;
}
export function forumPreview(area){
 const a=areas.find(x=>x.id===area);
 return a?{area:a.id,topic:a.topic,synthetic:true,dispatchAuthorized:false}:null;
}
function renderForum(){
 const p=forumPreview($('forum-area').value);
 $('forum-topic').textContent=p?.topic||'Select a discussion area.';
 $('forum-scope').textContent=active()&&repository()?'Selected repository: '+repository()+' — local synthetic preview.':'No active forum scope.';
}
export function initForum({selected,isActive,api}){
 repository=selected;active=isActive;readPlan=api;
 const area=$('forum-area');
 area.addEventListener('change',()=>{clearDrafts();renderForum();});
 $('forum-refresh').addEventListener('click',()=>refreshForum({force:true}));
 $('forum-form').addEventListener('submit',event=>{
  event.preventDefault();
  const draft=$('forum-draft'),value=draft.value.trim(),list=$('forum-local-messages');
  if(!active()||!repository()||!sameRepo(loadedRepo,repository())||busy||!forumPreview(area.value)||!value||value.length>1000||list.children.length>=10){
   $('forum-status').textContent='Local preview unavailable or limit reached (10 messages, 1000 characters each).';return;
  }
  const item=document.createElement('li');item.textContent='Human local draft (not published): '+value;list.append(item);
  draft.value='';$('forum-status').textContent='Draft added locally. Nothing was sent or saved.';
 });
 clearForum();
}
export async function refreshForum({force=false}={}){
 renderForum();
 const target=repository();
 if(!active()||!target||!readPlan||busy||(!force&&sameRepo(loadedRepo,target)))return;
 const ticket=++epoch;busy=true;loadedRepo=null;setAreas([general]);
 $('forum-refresh').disabled=true;$('forum-plan-status').textContent='Loading repository research tracks…';
 const current=()=>ticket===epoch&&active()&&sameRepo(repository(),target);
 try{
  const snapshot=await readPlan('/api/research-plan?repo='+encodeURIComponent(target),undefined,120000);
  if(!current())return;
  if(!sameRepo(snapshot?.repository,target))throw Error('Repository mismatch');
  const next=forumAreas(target,snapshot);
  if(next){
   setAreas(next);$('forum-plan-status').textContent='Research tracks from selected repository · revision '+snapshot.sha.slice(0,12)+'.';
  }else if(snapshot.state==='missing'){
   $('forum-plan-status').textContent='No research-plan.json on the default branch. General discussion only.';
  }else throw Error('Research plan unavailable');
  loadedRepo=target;
 }catch{
  if(current())$('forum-plan-status').textContent='Research tracks unavailable. Refresh to retry. Local drafts disabled until loaded.';
 }finally{
  if(ticket===epoch){busy=false;$('forum-refresh').disabled=false;}
 }
}
