// Fixed synthetic fixture, no production journal reads/writes or external calls.
import {SymphonyJournal} from './symphony-journal.js';
import {SymphonyObservationJournal} from './symphony-observation-journal.js';
import {encodeSignedObservation,receiveObservationReference} from './agent-observation-transport.js';
import {receiptActivity} from './symphony-receipt-projection.js';
const tables=['symphony_session','symphony_history','symphony_observation_keys','symphony_observation_receipts'];
const prefix='diagnostic_integration_v1_';
export async function integrationDiagnostic(sql,tx){
 const result={state:'blocked',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{reservationExcluded:false,signedIngestion:false,receiptProjection:false,replayRejected:false,revocationDowngrade:false,cleanup:false}};
 const isolated={exec(q,...args){
  // The read-only bridge's catalogue lookup binds the table name as a parameter.
  if(q==="SELECT name FROM sqlite_master WHERE type='table' AND name='symphony_session'"&&args.length===0)
   return sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name=?",prefix+'symphony_session');
  if(typeof q!=='string'||! /^(CREATE TABLE IF NOT EXISTS|SELECT|INSERT INTO|UPDATE) /.test(q)||!tables.some(t=>new RegExp('\\b'+t+'\\b').test(q))||q.includes(';'))throw Error('Unexpected diagnostic SQL');
  return sql.exec(q.replace(/\bsymphony_(?:session|history|observation_keys|observation_receipts)\b/g,t=>prefix+t),...args);
 }};
 let owned=false;
 try{
  tx(()=>{
   for(const t of tables)if(sql.exec('SELECT name FROM sqlite_master WHERE name=?',prefix+t).toArray().length)throw Error('Namespace occupied');
   new SymphonyJournal(isolated,tx);new SymphonyObservationJournal(isolated,tx,()=>3000);
  });
  owned=true;
  const j=new SymphonyJournal(isolated,tx),receiver=new SymphonyObservationJournal(isolated,tx,()=>3000);
  const plan={state:'loaded',repository:'diagnostic/reference',sha:'a'.repeat(40),groups:[{items:[{id:'RA-GRAPH-06'}]}]};
  const s=j.start({repository:plan.repository,sessionId:'integration-test',planSha:plan.sha,milestoneIds:['RA-GRAPH-06'],durationMinutes:15,maxAgents:1,now:1000});
  j.advance({type:'reserve',repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:0,agentId:'test-agent',milestoneId:'RA-GRAPH-06'},2000);
  const project=()=>receiptActivity(isolated,tx,plan,3000);
  const reserved=project();
  result.checks.reservationExcluded=reserved.state==='reference'&&reserved.activities.length===0;
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const spki=Array.from(new Uint8Array(await crypto.subtle.exportKey('spki',keys.publicKey)),x=>x.toString(16).padStart(2,'0')).join('');
  receiver.register('test-agent',spki,90000);
  const o={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,sessionRevision:1,agentId:'test-agent',agentRevision:1,milestoneId:'RA-GRAPH-06',observedAt:3000,status:'running',pr:null};
  const wire=await encodeSignedObservation(o,keys.privateKey);
  result.checks.signedIngestion=(await receiveObservationReference(wire,receiver)).state==='recorded-reference';
  const p=project(),a=p.activities[0];
  result.checks.receiptProjection=p.state==='reference'&&p.activities.length===1&&a.agentId===o.agentId&&a.milestoneId===o.milestoneId&&a.status==='running'&&a.receiptRevision===2&&a.agentRevision===2&&a.evidence==='persisted-reference-receipt'&&p.liveVerified===false&&p.dispatchAuthorized===false&&p.journalWriteAuthorized===false;
  result.checks.replayRejected=result.checks.signedIngestion&&(await receiveObservationReference(wire,receiver)).state==='blocked'&&JSON.stringify(project())===JSON.stringify(p)&&receiver.receipts().length===1;
  receiver.revoke(o.agentId);
  const revoked=project();
  result.checks.revocationDowngrade=result.checks.receiptProjection&&revoked.state==='reference'&&revoked.activities.length===1&&revoked.activities[0].status==='unconfirmed'&&revoked.activities[0].receiptRevision===2;
 }catch{/* bounded failure */}
 finally{if(owned)try{tx(()=>{for(const t of tables)sql.exec('DROP TABLE '+prefix+t);});result.checks.cleanup=true;}catch{/* occupied namespace remains blocked */}}
 if(Object.values(result.checks).every(Boolean))result.state='reference-passed';
 return result;
}
