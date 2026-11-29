// Observed events only; not a durable audit log or live agent telemetry.
const kinds={opened:['PR opened','purple'],changed:['Code changed','blue'],requested:['Codex requested','amber'],running:['Codex reviewing','amber'],reviewed:['Review completed','blue'],clear:['Codex approved','green'],findings:['Codex findings','red'],rejected:['Review rejected','red'],merged:['PR merged','green']};
const stamp=v=>typeof v==='string'?Date.parse(v):NaN;
const validNumber=v=>Number.isSafeInteger(v)&&v>0;
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
export function activityModel(snapshot,repository,now=Date.now()){
 if(!snapshot||!same(snapshot.repository,repository)||!same(snapshot.overview?.repository,repository)||!Array.isArray(snapshot.overview.pulls)||!Array.isArray(snapshot.details))return null;
 const events=new Map(),add=(kind,at,ref,label,sha='',identity='')=>{
  const ms=stamp(at);if(!Number.isFinite(ms)||ms>now)return;
  const key=JSON.stringify([kind,ms,ref,sha,identity]);
  if(!events.has(key))events.set(key,{key,kind,at:new Date(ms).toISOString(),ms,ref,label,sha});
 };
 const listed=new Set(snapshot.overview.pulls.map(p=>p.number).filter(validNumber));
 let incomplete=0;
 for(const n of listed){
  const p=snapshot.details.find(p=>p.number===n);
  if(!p||p.detailError){incomplete++;continue;}
  if(p.progress?.truncated!==false||p.progress?.findings?.incomplete!==false)incomplete++;
  const ref='PR #'+n;
  add('opened',p.openedAt,ref,'PR opened');
  add('merged',p.mergedAt,ref,'PR merged');
  for(const e of p.progress?.events||[]){
   if(!Object.hasOwn(kinds,e.kind)||['opened','merged'].includes(e.kind))continue;
   const sha=typeof e.commit==='string'&&/^[a-f0-9]{7,40}$/i.test(e.commit)?e.commit.slice(0,7):'';
   add(e.kind,e.at,ref,e.kind==='findings'&&typeof e.label==='string'?e.label.slice(0,100):kinds[e.kind][0],sha);
  }
 }
 for(const w of snapshot.overview.workflows||[]){
  if(!validNumber(w.id)||!validNumber(w.runNumber))continue;
  const name=typeof w.name==='string'?w.name.slice(0,100):'Workflow';
  const outcome=w.status==='completed'?w.conclusion:w.status;
  const kind=outcome==='success'?'ci-success':['failure','cancelled','timed_out','action_required','startup_failure','stale'].includes(outcome)?'ci-failure':'ci-other';
  add(kind,w.updatedAt,'Run #'+w.runNumber,name+' · '+(typeof outcome==='string'?outcome.slice(0,40):'unknown'),typeof w.sha==='string'&&/^[a-f0-9]{40}$/i.test(w.sha)?w.sha.slice(0,7):'',String(w.id));
 }
 const all=[...events.values()].sort((a,b)=>b.ms-a.ms||a.key.localeCompare(b.key));
 const age=now-stamp(snapshot.overview.fetchedAt);
 return {events:all.slice(0,200),total:all.length,pulls:listed.size,incomplete,stale:snapshot.failed===true||snapshot.invalidated===true||!Number.isFinite(age)||age<0||age>=180000};
}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const colors={'ci-success':'green','ci-failure':'red','ci-other':'amber'};
export function renderActivity({snapshot,repository,container,status,loading=false,error=false,now=Date.now()}){
 const model=activityModel(snapshot,repository,now);
 container.replaceChildren();
 if(!model){status.textContent=loading?'Loading activity…':error?'Activity unavailable. Refresh to retry.':'No activity sample loaded.';return;}
 status.textContent=(loading?'Refreshing · ':model.stale?'Earlier snapshot · ':'')+model.pulls+' recent PRs · '+model.incomplete+' incomplete PR histories · '+model.events.length+' of '+model.total+' observed events · local time';
 for(const e of model.events){
  const row=el('li',undefined,'activity-row');row.dataset.tone=kinds[e.kind]?.[1]||colors[e.kind]||'blue';
  const when=el('time',new Date(e.ms).toLocaleString(undefined,{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}));when.dateTime=e.at;when.title=e.at;
  const ref=el('span',e.ref,'activity-ref');
  const label=el('span',e.label+(e.sha?' · '+e.sha:''),'activity-label');label.title=label.textContent;
  row.append(when,ref,label);container.append(row);
 }
 if(!model.events.length)container.append(el('li','No observed events in this sample.','muted small'));
}
