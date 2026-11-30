// Fixed synthetic runtime diagnostic. No production journal, keys, network or AI calls.
import {createSymphonySession,symphonyTransition} from './symphony-journal.js';
import {encodeSignedObservation,decodeSignedObservation} from './agent-observation-transport.js';
import {verifyAgentObservation} from './agent-observation-auth.js';
export async function observationRuntimeDiagnostic(){
 const result={state:'blocked',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{signature:false,tamperRejected:false,replayRejected:false}};
 try{
  const s=createSymphonySession({repository:'diagnostic/reference',sessionId:'runtime-test',planSha:'a'.repeat(40),milestoneIds:['RA-GRAPH-06'],durationMinutes:15,maxAgents:1,now:1000});
  const session=symphonyTransition(s,{type:'reserve',repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:0,agentId:'test-agent',milestoneId:'RA-GRAPH-06'},2000);
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const observation={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,sessionRevision:1,agentId:'test-agent',agentRevision:1,milestoneId:'RA-GRAPH-06',observedAt:3000,status:'running',pr:null};
  const binding={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,agentId:'test-agent',milestoneId:'RA-GRAPH-06',issuedAt:2000,expiresAt:90000,revoked:false,key:keys.publicKey};
  const decoded=decodeSignedObservation(await encodeSignedObservation(observation,keys.privateKey));
  const args={session,binding,...decoded,now:3000};
  const verified=await verifyAgentObservation(args);
  if(verified.state!=='signature-verified-reference')return result;
  result.checks.signature=true;
  result.checks.tamperRejected=(await verifyAgentObservation({...args,observation:{...decoded.observation,pr:42}})).state==='blocked';
  const next=symphonyTransition(session,verified.event,3000);
  result.checks.replayRejected=(await verifyAgentObservation({...args,session:next})).state==='blocked';
  if(Object.values(result.checks).every(Boolean))result.state='reference-passed';
  return result;
 }catch{return result;}
}
