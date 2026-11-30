// Offline, isolated SQLite reference. No production binding, transport or authority.
// The owning controller supplies a serialized synchronous rollback transaction and trusted clock.
import {verifyAgentObservation} from './agent-observation-auth.js';
import {symphonyTransition} from './symphony-journal.js';
const time=n=>Number.isSafeInteger(n)&&n>=0;
const blocked=reason=>({state:'blocked',reason,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false});
const parse=row=>row?JSON.parse(row.snapshot):null;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
export class SymphonyObservationJournal{
 constructor(sql,transaction,clock){
  this.sql=sql;this.transaction=transaction;this.clock=clock;
  sql.exec('CREATE TABLE IF NOT EXISTS symphony_observation_keys (agent_id TEXT PRIMARY KEY, snapshot TEXT NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS symphony_observation_receipts (revision INTEGER PRIMARY KEY, snapshot TEXT NOT NULL)');
 }
 session(){return parse(this.sql.exec('SELECT snapshot FROM symphony_session WHERE slot=1').toArray()[0]);}
 binding(agentId){return parse(this.sql.exec('SELECT snapshot FROM symphony_observation_keys WHERE agent_id=?',agentId).toArray()[0]);}
 // Trusted offline setup only. No replacement, agent-controlled registration or private keys.
 register(agentId,spkiHex,expiresAt){
  return this.transaction(()=>{
   const s=this.session(),now=this.clock(),a=s?.agents.find(x=>x.agentId===agentId);
   if(!id(agentId)||typeof spkiHex!=='string'||!/^[a-f0-9]{182}$/.test(spkiHex)||!s||!a||a.status!=='reserved'||s.stopRequested!==false||s.clockFault!==false||!time(now)||now<s.updatedAt||!time(expiresAt)||now>=expiresAt||expiresAt>s.deadline||this.binding(agentId))throw Error('Rejected reference key registration');
   const binding={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,agentId,milestoneId:a.milestoneId,issuedAt:now,expiresAt,revoked:false,spkiHex};
   this.sql.exec('INSERT INTO symphony_observation_keys(agent_id,snapshot) VALUES(?,?)',agentId,JSON.stringify(binding));
  });
 }
 revoke(agentId){
  return this.transaction(()=>{
   const b=this.binding(agentId);
   if(!b)throw Error('Unknown reference key');
   if(!b.revoked)this.sql.exec('UPDATE symphony_observation_keys SET snapshot=? WHERE agent_id=?',JSON.stringify({...b,revoked:true}),agentId);
  });
 }
 async ingest(observation,signature){
  try{
   // Copy untrusted data before any await. The verifier performs exact field validation.
   if(!observation||typeof observation!=='object'||!(signature instanceof Uint8Array)||signature.byteLength!==64)return blocked('invalid-input');
   const d=Object.getOwnPropertyDescriptors(observation);
   if(Reflect.ownKeys(d).some(k=>typeof k!=='string'||!Object.hasOwn(d[k],'value')||typeof d[k].value==='object'&&d[k].value!==null))return blocked('invalid-input');
   const o=Object.freeze(Object.fromEntries(Object.entries(d).map(([k,v])=>[k,v.value])));
   const sig=Uint8Array.from(signature);
   if(!id(o.agentId))return blocked('invalid-input');
   const initial=this.transaction(()=>({session:this.session(),binding:this.binding(o.agentId),now:this.clock()}));
   const b=initial.binding,s=initial.session;
   if(!s||!b||b.revoked!==false||typeof b.spkiHex!=='string'||!/^[a-f0-9]{182}$/.test(b.spkiHex))return blocked('binding-unavailable');
   const key=await crypto.subtle.importKey('spki',Uint8Array.from(b.spkiHex.match(/../g),v=>parseInt(v,16)),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
   const verified=await verifyAgentObservation({session:s,binding:{...b,key},observation:o,signature:sig,now:initial.now});
   if(verified.state!=='signature-verified-reference')return blocked(verified.reason);
   return this.transaction(()=>{
    const current=this.session(),binding=this.binding(o.agentId),now=this.clock();
    // Exact persisted snapshots fence all session/key changes, not merely a caller-supplied receipt.
    if(JSON.stringify(current)!==JSON.stringify(s)||JSON.stringify(binding)!==JSON.stringify(b))return blocked('snapshot-changed');
    if(!time(now)||now<initial.now||now<current.updatedAt||now>=binding.expiresAt||now>=current.deadline||now-o.observedAt>30000)return blocked('verification-expired');
    const next=symphonyTransition(current,verified.event,now);
    const agent=next.agents.find(a=>a.agentId===o.agentId);
    if(next.revision!==current.revision+1||agent?.revision!==o.agentRevision+1||agent.status!==o.status||agent.pr!==o.pr)return blocked('transition-rejected');
    const receipt={repository:current.repository,sessionId:current.sessionId,planSha:current.planSha,agentId:o.agentId,milestoneId:o.milestoneId,revision:next.revision,agentRevision:agent.revision,status:agent.status,pr:agent.pr,reportedAt:o.observedAt,recordedAt:now};
    this.sql.exec('UPDATE symphony_session SET snapshot=? WHERE slot=1',JSON.stringify(next));
    this.sql.exec('INSERT INTO symphony_history(revision,snapshot) VALUES(?,?)',next.revision,JSON.stringify(next));
    this.sql.exec('INSERT INTO symphony_observation_receipts(revision,snapshot) VALUES(?,?)',next.revision,JSON.stringify(receipt));
    return {state:'recorded-reference',receipt,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false};
   });
  }catch{return blocked('reference-ingestion-unavailable');}
 }
 receipts(){return this.sql.exec('SELECT snapshot FROM symphony_observation_receipts ORDER BY revision').toArray().map(parse);}
}
