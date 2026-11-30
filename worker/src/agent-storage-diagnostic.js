// Fixed diagnostic-only tables in the existing SQLite database. Never access live journal tables.
import {SymphonyJournal} from './symphony-journal.js';
import {SymphonyObservationJournal} from './symphony-observation-journal.js';
import {encodeSignedObservation,receiveObservationReference} from './agent-observation-transport.js';
const tables=['symphony_session','symphony_history','symphony_observation_keys','symphony_observation_receipts'];
export async function storageDiagnostic(sql,transaction){
 const result={state:'blocked',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{recorded:false,readBack:false,replayRejected:false,rollback:false,cleanup:false}};
 // Fixed namespace, no dynamic inputs. Fail closed on any unexpected SQL shape.
 const isolated={exec(q,...args){
  if(typeof q!=='string'||! /^(CREATE TABLE IF NOT EXISTS|SELECT|INSERT INTO|UPDATE) /.test(q)||!tables.some(t=>new RegExp('\\b'+t+'\\b').test(q))||/[;]/.test(q))throw Error('Unexpected diagnostic SQL');
  return sql.exec(q.replace(/\bsymphony_(?:session|history|observation_keys|observation_receipts)\b/g,t=>'diagnostic_v1_'+t),...args);
 }};
 let owned=false;
 try{
  // Atomic ownership: do not touch an existing diagnostic namespace, even after a crash.
  transaction(()=>{
   for(const t of tables)if(sql.exec('SELECT name FROM sqlite_master WHERE name=?','diagnostic_v1_'+t).toArray().length)throw Error('Diagnostic namespace occupied');
   new SymphonyJournal(isolated,transaction);new SymphonyObservationJournal(isolated,transaction,()=>3000);
  });
  owned=true;
  const j=new SymphonyJournal(isolated,transaction),receiver=new SymphonyObservationJournal(isolated,transaction,()=>3000);
  const s=j.start({repository:'diagnostic/reference',sessionId:'storage-test',planSha:'a'.repeat(40),milestoneIds:['RA-GRAPH-06'],durationMinutes:15,maxAgents:1,now:1000});
  j.advance({type:'reserve',repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:0,agentId:'test-agent',milestoneId:'RA-GRAPH-06'},2000);
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const spki=Array.from(new Uint8Array(await crypto.subtle.exportKey('spki',keys.publicKey)),x=>x.toString(16).padStart(2,'0')).join('');
  receiver.register('test-agent',spki,90000);
  const o={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,sessionRevision:1,agentId:'test-agent',agentRevision:1,milestoneId:'RA-GRAPH-06',observedAt:3000,status:'running',pr:null};
  const wire=await encodeSignedObservation(o,keys.privateKey);
  result.checks.recorded=(await receiveObservationReference(wire,receiver)).state==='recorded-reference';
  const reopened=new SymphonyJournal(isolated,transaction),reader=new SymphonyObservationJournal(isolated,transaction,()=>3000);
  const before=reopened.load(),history=reopened.history(),receipts=reader.receipts();
  result.checks.readBack=before?.revision===2&&before.agents[0]?.status==='running'&&history.length===3&&receipts.length===1&&receipts[0].revision===2;
  result.checks.replayRejected=result.checks.recorded&&(await receiveObservationReference(wire,reader)).state==='blocked'&&reader.receipts().length===1&&reopened.load()?.revision===2;
  // Inject a synchronous failure after the session/history writes but before receipt insertion.
  const second=await encodeSignedObservation({...o,sessionRevision:2,agentRevision:2,status:'completed'},keys.privateKey);
  let injected=false;
  const failing={exec(q,...args){if(q.startsWith('INSERT INTO symphony_observation_receipts ')){injected=true;throw Error('Synthetic rollback fault');}return isolated.exec(q,...args);}};
  const faultReceiver=new SymphonyObservationJournal(failing,transaction,()=>3000);
  const rejected=await receiveObservationReference(second,faultReceiver);
  result.checks.rollback=injected&&rejected.state==='blocked'&&JSON.stringify(reopened.load())===JSON.stringify(before)&&JSON.stringify(reopened.history())===JSON.stringify(history)&&JSON.stringify(reader.receipts())===JSON.stringify(receipts);
 }catch{/* bounded failure result */}
 finally{
  if(owned)try{transaction(()=>{for(const t of tables)sql.exec('DROP TABLE diagnostic_v1_'+t);});result.checks.cleanup=true;}catch{/* leave namespace occupied; no automatic deletion on retry */}
 }
 if(Object.values(result.checks).every(Boolean))result.state='reference-passed';
 return result;
}
