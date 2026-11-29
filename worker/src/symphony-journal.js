// Offline reference; storage and clock supplied by a trusted owning process.
// No live authority, remote calls, automatic cancellation or dispatch.
const durations=[15,30,60,120,240,480];
const time=n=>Number.isSafeInteger(n)&&n>=0;
const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(s);
const repo=s=>typeof s==='string'&&/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(s);
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const fail=()=>{throw new Error('Rejected Symphony journal transition');};
const terminal=new Set(['completed','failed','cancelled']);
const active=a=>!terminal.has(a.status);
export function createSymphonySession({repository,sessionId,planSha,milestoneIds,durationMinutes,maxAgents,now}={}){
 if(!repo(repository)||!id(sessionId)||!sha(planSha)||!durations.includes(durationMinutes)||
 !Number.isInteger(maxAgents)||maxAgents<1||maxAgents>10||!time(now)||!time(now+durationMinutes*60000)||
 !Array.isArray(milestoneIds)||milestoneIds.length<1||milestoneIds.length>120||
 milestoneIds.some(s=>typeof s!=='string'||!s.trim()||s.length>100)||new Set(milestoneIds).size!==milestoneIds.length)fail();
 return {version:1,repository,sessionId,planSha,milestoneIds:[...milestoneIds],revision:0,startedAt:now,updatedAt:now,deadline:now+durationMinutes*60000,maxAgents,stopRequested:false,clockFault:false,agents:[]};
}
export function symphonyJournalStatus(s){
 const count=s.agents.filter(active).length,closed=s.stopRequested||s.clockFault||s.updatedAt>=s.deadline;
 return {state:closed?(count?'draining':'closed'):'open',active:count,revision:s.revision,deadline:s.deadline,dispatchAuthorized:false,liveVerified:false,costVerified:false};
}
export function symphonyTransition(s,e,now){
 if(!s||s.revision>=2048||!e||e.repository!==s.repository||e.sessionId!==s.sessionId||e.planSha!==s.planSha||e.revision!==s.revision||!['tick','stop','reserve','observe'].includes(e.type))fail();
 if(!time(now)||now<s.updatedAt){
  // Persist the fault without lowering the last trusted timestamp.
  return s.clockFault?s:{...s,revision:s.revision+1,clockFault:true,stopRequested:true};
 }
 const n={...s,revision:s.revision+1,updatedAt:now};
 if(e.type==='tick')return now===s.updatedAt?s:n;
 if(e.type==='stop')return {...n,stopRequested:true};
 if(s.clockFault)fail();
 // A rejected late admission must still commit the trusted deadline observation.
 // Return a closed/draining snapshot with no new reservation; throwing would roll it back.
 if((e.type==='reserve'||e.type==='observe'&&e.status==='running')&&now>=s.deadline){
  return {...n,stopRequested:true};
 }
 if(e.type==='reserve'){
  if(s.revision>=1000||s.stopRequested||!id(e.agentId)||!s.milestoneIds.includes(e.milestoneId)||
   s.agents.some(a=>a.agentId===e.agentId)||s.agents.filter(active).length>=s.maxAgents||s.agents.length>=1000)fail();
  // Do not allow simultaneous reference reservations for the same milestone.
  if(s.agents.some(a=>active(a)&&a.milestoneId===e.milestoneId))fail();
  return {...n,agents:[...s.agents,{agentId:e.agentId,milestoneId:e.milestoneId,status:'reserved',pr:null,observedAt:now,revision:1}]};
 }
 // Simulated observations only. Production requires independent authentication.
 const a=s.agents.find(a=>a.agentId===e.agentId);
 if(!a||!active(a)||e.milestoneId!==a.milestoneId||e.agentRevision!==a.revision||
  !['running','completed','failed','cancelled'].includes(e.status)||
  !(e.pr===null||Number.isSafeInteger(e.pr)&&e.pr>0)||
  (a.pr!==null&&e.pr!==a.pr)|| (e.status==='running'&&(s.stopRequested||now>=s.deadline)))fail();
 return {...n,agents:s.agents.map(x=>x===a?{...a,status:e.status,pr:e.pr,observedAt:now,revision:a.revision+1}:x)};
}
// One isolated journal slot per owning storage instance; no replacement/reset API.
// Synchronous transaction must provide atomic rollback and serialized writers.
export class SymphonyJournal{
 constructor(sql,transaction){
  this.sql=sql;this.transaction=transaction;
  sql.exec('CREATE TABLE IF NOT EXISTS symphony_session (slot INTEGER PRIMARY KEY CHECK(slot=1), snapshot TEXT NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS symphony_history (revision INTEGER PRIMARY KEY, snapshot TEXT NOT NULL)');
 }
 load(){const row=this.sql.exec('SELECT snapshot FROM symphony_session WHERE slot=1').toArray()[0];return row?JSON.parse(row.snapshot):null;}
 start(config){return this.transaction(()=>{
  if(this.load())fail();const s=createSymphonySession(config);
  this.sql.exec('INSERT INTO symphony_session(slot,snapshot) VALUES(1,?)',JSON.stringify(s));
  this.sql.exec('INSERT INTO symphony_history(revision,snapshot) VALUES(?,?)',s.revision,JSON.stringify(s));return s;
 });}
 advance(event,now){return this.transaction(()=>{
  const s=this.load();if(!s||s.revision>=2048)fail();const n=symphonyTransition(s,event,now);
  if(n!==s){this.sql.exec('UPDATE symphony_session SET snapshot=? WHERE slot=1',JSON.stringify(n));
  this.sql.exec('INSERT INTO symphony_history(revision,snapshot) VALUES(?,?)',n.revision,JSON.stringify(n));}return n;
 });}
 history(){return this.sql.exec('SELECT snapshot FROM symphony_history ORDER BY revision').toArray().map(r=>JSON.parse(r.snapshot));}
}
