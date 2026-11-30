// Offline wire protocol. No network listener, agent launcher or production binding.
import {observationBytes} from './agent-observation-auth.js';
export const OBSERVATION_MAX_BYTES=4096;
const encoder=new TextEncoder();
const fields=['repository','sessionId','planSha','sessionRevision','agentId','agentRevision','milestoneId','observedAt','status','pr'];
const denied=()=>({state:'blocked',liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false});
function snapshot(input){
 if(!input||typeof input!=='object')throw Error('Invalid observation');
 const d=Object.getOwnPropertyDescriptors(input);
 if(Reflect.ownKeys(d).length!==fields.length||!fields.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],'value')))throw Error('Invalid observation');
 const o=Object.freeze(Object.fromEntries(fields.map(k=>[k,d[k].value])));
 observationBytes(o);return o;
}
function encode(o,signature){
 return JSON.stringify({version:1,observation:o,signature:Array.from(signature,x=>x.toString(16).padStart(2,'0')).join('')});
}
// The owning process supplies the assignment's private key. Never serialize it.
export async function encodeSignedObservation(input,key){
 const o=snapshot(input);
 if(key?.type!=='private'||key.algorithm?.name!=='ECDSA'||key.algorithm.namedCurve!=='P-256'||key.extractable!==false||!key.usages.includes('sign'))throw Error('Invalid signing key');
 const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,observationBytes(o)));
 if(signature.length!==64)throw Error('Invalid signature');
 const wire=encoder.encode(encode(o,signature));
 if(wire.length>OBSERVATION_MAX_BYTES)throw Error('Observation too large');
 return wire;
}
export function decodeSignedObservation(wire){
 if(!(wire instanceof Uint8Array)||wire.byteLength===0||wire.byteLength>OBSERVATION_MAX_BYTES)throw Error('Invalid envelope size');
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Uint8Array.from(wire));
 const e=JSON.parse(text);
 if(!e||e.version!==1||typeof e.signature!=='string'||!/^[a-f0-9]{128}$/.test(e.signature))throw Error('Invalid envelope');
 const observation=snapshot(e.observation),signature=Uint8Array.from(e.signature.match(/../g),v=>parseInt(v,16));
 // Require the single canonical encoding: rejects duplicate JSON keys, extra fields,
 // alternative numeric encodings, escaped aliases, whitespace and trailing data.
 if(text!==encode(observation,signature))throw Error('Noncanonical envelope');
 return {observation,signature};
}
// Only a trusted in-process caller may supply the owning reference journal.
// No caller-supplied identity, key registration, routing or generic commands.
export async function receiveObservationReference(wire,journal){
 try{
  const {observation,signature}=decodeSignedObservation(wire);
  const r=await journal.ingest(observation,signature);
  if(r?.state!=='recorded-reference'||r.liveVerified!==false||r.dispatchAuthorized!==false||r.journalWriteAuthorized!==false)return denied();
  const x=r.receipt;
  if(!x||!['repository','sessionId','planSha','agentId','milestoneId','status','pr'].every(k=>x[k]===observation[k])||x.revision!==observation.sessionRevision+1||x.agentRevision!==observation.agentRevision+1||x.reportedAt!==observation.observedAt||!Number.isSafeInteger(x.recordedAt)||x.recordedAt<x.reportedAt)return denied();
  return {state:'recorded-reference',revision:x.revision,agentRevision:x.agentRevision,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false};
 }catch{return denied();}
}
