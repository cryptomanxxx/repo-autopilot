// Offline signature verification reference. No endpoint, credentials, dispatch or journal writes.
import {symphonyTransition} from './symphony-journal.js';
const fields=['repository','sessionId','planSha','sessionRevision','agentId','agentRevision','milestoneId','observedAt','status','pr'];
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const repo=v=>typeof v==='string'&&/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(v);
const blocked=reason=>({state:'blocked',reason,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false});
export function observationBytes(o){
 if(!o||Object.keys(o).length!==fields.length||!fields.every(k=>Object.hasOwn(o,k))||!repo(o.repository)||!id(o.sessionId)||!sha(o.planSha)||!time(o.sessionRevision)||!id(o.agentId)||!time(o.agentRevision)||o.agentRevision<1||typeof o.milestoneId!=='string'||!o.milestoneId.trim()||o.milestoneId.length>100||!time(o.observedAt)||!['running','completed','failed','cancelled'].includes(o.status)||!(o.pr===null||Number.isSafeInteger(o.pr)&&o.pr>0))throw Error('Invalid observation');
 return new TextEncoder().encode(JSON.stringify(['repo-autopilot/symphony-observation/v1',...fields.map(k=>o[k])]));
}
// Binding comes from a separately trusted controller, never from the reporting agent.
// A separate non-extractable verification key per assignment is required in production.
export async function verifyAgentObservation({session:s,binding:b,observation:input,signature,now}={}){
 try{
  // Copy own data fields exactly once, rejecting accessors and unexpected keys.
  if(!input||typeof input!=='object')return blocked('invalid-observation');
  const descriptors=Object.getOwnPropertyDescriptors(input);
  if(Reflect.ownKeys(descriptors).length!==fields.length||!fields.every(k=>Object.hasOwn(descriptors,k)&&Object.hasOwn(descriptors[k],'value')))return blocked('invalid-observation');
  const o=Object.freeze(Object.fromEntries(fields.map(k=>[k,descriptors[k].value])));
  const bytes=observationBytes(o);
  if(!time(now)||o.observedAt>now||now-o.observedAt>30000)return blocked('observation-stale');
  if(!s||s.version!==1||!time(s.updatedAt)||!time(s.startedAt)||!time(s.deadline)||s.startedAt>s.updatedAt||s.updatedAt>now||s.clockFault!==false||s.revision!==o.sessionRevision||s.revision>=2048||s.repository!==o.repository||s.sessionId!==o.sessionId||s.planSha!==o.planSha)return blocked('session-mismatch');
  if(!b||b.revoked!==false||!time(b.issuedAt)||!time(b.expiresAt)||b.issuedAt<s.startedAt||b.issuedAt>o.observedAt||now>=b.expiresAt||b.expiresAt>s.deadline||!['repository','sessionId','planSha','agentId','milestoneId'].every(k=>b[k]===o[k]))return blocked('binding-mismatch');
  if(s.stopRequested!==false||now>=s.deadline)return blocked('session-stopped');
  if(!Array.isArray(s.agents)||s.agents.length>1000||!Array.isArray(s.milestoneIds)||!s.milestoneIds.includes(o.milestoneId))return blocked('assignment-mismatch');
  const matches=s.agents.filter(a=>a?.agentId===o.agentId),a=matches[0];
  if(matches.length!==1||!['reserved','running'].includes(a.status)||a.milestoneId!==o.milestoneId||a.revision!==o.agentRevision||!time(a.observedAt)||a.observedAt>s.updatedAt||o.observedAt<a.observedAt||(a.pr!==null&&a.pr!==o.pr))return blocked('assignment-mismatch');
  if(!(signature instanceof Uint8Array)||signature.byteLength!==64||b.key?.type!=='public'||b.key?.algorithm?.name!=='ECDSA'||b.key.algorithm.namedCurve!=='P-256'||!b.key.usages.includes('verify'))return blocked('signature-invalid');
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},b.key,signature,bytes))return blocked('signature-invalid');
  const event={type:'observe',repository:o.repository,sessionId:o.sessionId,planSha:o.planSha,revision:o.sessionRevision,agentId:o.agentId,agentRevision:o.agentRevision,milestoneId:o.milestoneId,status:o.status,pr:o.pr};
  const next=symphonyTransition(s,event,now);
  if(next.revision!==s.revision+1)return blocked('transition-rejected');
  // Caller must recheck the binding and atomically compare both revisions before any future write.
  return {state:'signature-verified-reference',event,reportedAt:o.observedAt,verifiedAt:now,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false};
 }catch{return blocked('invalid-observation');}
}
