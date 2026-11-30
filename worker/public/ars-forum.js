// Synthetic forum preview. No persistence, network, AI calls or agent authority.
export const FORUM_AREAS=Object.freeze([
 ['general','General Research & Visions','What should our next research vision be?'],
 ['identity','Agent Identity & Trust','How can we verify independent agent identities?'],
 ['visualization','Research Visualization & Activity','How should research progress be visualized?'],
 ['planning','Research Intelligence & Planning','Which research hypotheses deserve priority?'],
 ['orchestration','Multi-Agent Orchestration','How should agents coordinate independent tasks?'],
 ['cloud','Cloud Infrastructure & Budgets','How should experiments respect resource limits?'],
 ['society','Autonomous Research Society','How should the five research roles collaborate?']
].map(([id,label,topic])=>Object.freeze({id,label,topic})));
const $=id=>document.getElementById(id);
let repository=()=>'',active=()=>false;
export function clearForum(){
 $('forum-area').value='general';
 $('forum-draft').value='';
 $('forum-local-messages').replaceChildren();
 $('forum-status').textContent='';
 renderForum();
}
export function forumPreview(area){
 const a=FORUM_AREAS.find(x=>x.id===area);
 return a?{area:a.id,topic:a.topic,synthetic:true,dispatchAuthorized:false}:null;
}
function renderForum(){
 const p=forumPreview($('forum-area').value);
 $('forum-topic').textContent=p?.topic||'Select a discussion area.';
 $('forum-scope').textContent=active()&&repository()?'Selected repository: '+repository()+' — local synthetic preview.':'No active forum scope.';
}
export function initForum({selected,isActive}){
 repository=selected;active=isActive;
 const area=$('forum-area');
 area.replaceChildren();
 for(const a of FORUM_AREAS){
  const option=document.createElement('option');option.value=a.id;option.textContent=a.label;area.append(option);
 }
 area.addEventListener('change',()=>{
  $('forum-draft').value='';$('forum-local-messages').replaceChildren();$('forum-status').textContent='';renderForum();
 });
 $('forum-form').addEventListener('submit',event=>{
  event.preventDefault();
  const draft=$('forum-draft'),value=draft.value.trim(),list=$('forum-local-messages');
  if(!active()||!repository()||!forumPreview(area.value)||!value||value.length>1000||list.children.length>=10){
   $('forum-status').textContent='Local preview unavailable or limit reached (10 messages, 1000 characters each).';return;
  }
  const item=document.createElement('li');item.textContent='Human local draft (not published): '+value;list.append(item);
  draft.value='';$('forum-status').textContent='Draft added locally. Nothing was sent or saved.';
 });
 clearForum();
}
export function refreshForum(){renderForum();}
