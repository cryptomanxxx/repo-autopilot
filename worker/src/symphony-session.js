// Isolated server-side reference model. No live dispatch or remote cancellation.
const DURATIONS=Object.freeze([15,30,60,120,240,480]);
const clock=n=>Number.isSafeInteger(n)&&n>=0;
const identifier=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(s);
const repositoryName=s=>typeof s==='string'&&/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(s);
const outcome=(state,reason=null)=>({state,reason,dispatchAuthorized:false,costVerified:false});
export class SymphonySessionReference {
 #now; #last; #deadline; #limit; #repository; #session; #active=new Set(); #seen=new Set(); #stopped=false;
 constructor({repository,sessionId,durationMinutes,maxAgents,clockNow}={}){
  if(!repositoryName(repository)||!identifier(sessionId)||!DURATIONS.includes(durationMinutes)||!Number.isInteger(maxAgents)||maxAgents<1||maxAgents>10||typeof clockNow!=='function')throw new TypeError('Invalid session configuration');
  const start=clockNow(),deadline=start+durationMinutes*60000;
  if(!clock(start)||!clock(deadline))throw new TypeError('Invalid clock');
  this.#now=clockNow;this.#last=start;this.#deadline=deadline;this.#limit=maxAgents;this.#repository=repository;this.#session=sessionId;
 }
 #checkClock(){
  let now;try{now=this.#now();}catch{this.#stopped=true;return false;}
  if(!clock(now)||now<this.#last){this.#stopped=true;return false;}
  this.#last=now;return true;
 }
 #scope(repository,sessionId){return repository===this.#repository&&sessionId===this.#session;}
 reserve({repository,sessionId,agentId}={}){
  if(!this.#scope(repository,sessionId)||!identifier(agentId))return outcome('blocked','scope_or_agent');
  if(!this.#checkClock())return outcome('blocked','clock');
  if(this.#stopped||this.#last>=this.#deadline)return outcome('blocked','session_closed');
  if(this.#seen.has(agentId))return outcome('blocked','duplicate_agent');
  if(this.#active.size>=this.#limit)return outcome('blocked','concurrency_limit');
  if(this.#seen.size>=1000)return outcome('blocked','reservation_limit');
  this.#seen.add(agentId);this.#active.add(agentId);return outcome('reference_reserved');
 }
 // A simulated terminal observation frees a slot; a production observation must be authenticated.
 complete({repository,sessionId,agentId}={}){
  if(!this.#scope(repository,sessionId)||!this.#active.has(agentId))return outcome('blocked','unknown_reservation');
  this.#active.delete(agentId);return outcome('reference_completed');
 }
 stop({repository,sessionId}={}){
  if(!this.#scope(repository,sessionId))return outcome('blocked','scope');
  this.#stopped=true;return outcome('reference_stop_requested');
 }
 status(){
  this.#checkClock();
  const closed=this.#stopped||this.#last>=this.#deadline;
  return {...outcome(closed?(this.#active.size?'draining':'closed'):'open'),deadline:this.#deadline,maxAgents:this.#limit,active:this.#active.size,remainingMs:closed?0:this.#deadline-this.#last};
 }
}
