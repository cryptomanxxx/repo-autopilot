// One bounded synthetic experiment slot; no production journal access.
import {SymphonyJournal,createSymphonySession,symphonyTransition} from './symphony-journal.js';
import {SymphonyObservationJournal} from './symphony-observation-journal.js';
import {encodeSignedObservation,decodeSignedObservation,receiveObservationReference} from './agent-observation-transport.js';
const tables=['symphony_session','symphony_history','symphony_observation_keys','symphony_observation_receipts'];
const prefix='diagnostic_cross_v1_',meta=prefix+'experiment';
const names=[meta,...tables.map(t=>prefix+t)];
const base=()=>({state:'blocked',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false});
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
export async function crossRequestDiagnostic(sql,tx,phase,expectedRunId){
 return runDiagnostic(sql,tx,phase,expectedRunId,false);
}
// Recovery has a separate owner-authorized route. Caller must serialize the slot.
export async function recoverPartialDiagnostic(sql,tx,expectedRunId){
 return runDiagnostic(sql,tx,'recover',expectedRunId,true);
}
// Separate controlled setup; never accepts a caller-selected packet or identity.
export async function preparePartialDiagnostic(sql,tx){
 return runDiagnostic(sql,tx,'record',undefined,false,true);
}
async function runDiagnostic(sql,tx,phase,expectedRunId,allowRecovery,prepareOnly=false){
 const result=base();
 if(phase==='record'?expectedRunId!==undefined:!(['read','finish'].includes(phase)||allowRecovery&&phase==='recover')||typeof expectedRunId!=='string'||! /^[a-f0-9]{32}$/.test(expectedRunId))return result;
 const exists=t=>sql.exec('SELECT name FROM sqlite_master WHERE name=?',t).toArray().length===1;
 const isolated={exec(q,...args){
  if(typeof q!=='string'||! /^(CREATE TABLE IF NOT EXISTS|SELECT|INSERT INTO|UPDATE) /.test(q)||!tables.some(t=>new RegExp('\\b'+t+'\\b').test(q))||q.includes(';'))throw Error('Unexpected SQL');
  return sql.exec(q.replace(/\bsymphony_(?:session|history|observation_keys|observation_receipts)\b/g,t=>prefix+t),...args);
 }};
 const readMeta=()=>{if(!names.every(exists))throw Error('Incomplete namespace');const row=sql.exec('SELECT run_id,wire,phase FROM '+meta+' WHERE slot=1').toArray()[0];if(!row||! /^[a-f0-9]{32}$/.test(row.run_id)||! /^(?:[a-f0-9]{2}){1,4096}$/.test(row.wire)||!['recorded','read'].includes(row.phase))throw Error('Invalid experiment');return row;};
 try{
  if(phase==='record'){
   // Generate keys and packet before reserving storage. No private key persists.
   const runId=hex(crypto.getRandomValues(new Uint8Array(16)));
   const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
   const spki=hex(new Uint8Array(await crypto.subtle.exportKey('spki',keys.publicKey)));
   const o={repository:'diagnostic/reference',sessionId:runId,planSha:'a'.repeat(40),sessionRevision:1,agentId:'test-agent',agentRevision:1,milestoneId:'RA-GRAPH-06',observedAt:3000,status:'running',pr:null};
   const wire=await encodeSignedObservation(o,keys.privateKey);
   tx(()=>{
    if(names.some(exists))throw Error('Occupied namespace');
    sql.exec('CREATE TABLE '+meta+' (slot INTEGER PRIMARY KEY CHECK(slot=1),run_id TEXT NOT NULL,wire TEXT NOT NULL,phase TEXT NOT NULL)');
    new SymphonyJournal(isolated,tx);new SymphonyObservationJournal(isolated,tx,()=>3000);
    sql.exec('INSERT INTO '+meta+'(slot,run_id,wire,phase) VALUES(1,?,?,?)',runId,hex(wire),'recorded');
   });
   const j=new SymphonyJournal(isolated,tx),receiver=new SymphonyObservationJournal(isolated,tx,()=>3000);
   const s=j.start({repository:o.repository,sessionId:runId,planSha:o.planSha,milestoneIds:[o.milestoneId],durationMinutes:15,maxAgents:1,now:1000});
   j.advance({type:'reserve',repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:0,agentId:o.agentId,milestoneId:o.milestoneId},2000);
   receiver.register(o.agentId,spki,90000);
   // Deliberately stop at the recoverable committed boundary, not a process crash.
   if(prepareOnly)return {...result,state:'partial-prepared',runId};
   if((await receiveObservationReference(wire,receiver)).state!=='recorded-reference')return result;
   return {...result,state:'recorded-reference',runId};
  }
  if(allowRecovery&&phase==='recover'){
   // Only the last committed initialization boundary is recoverable with the original key.
   const prepared=tx(()=>{
    const m=readMeta();
    if(m.run_id!==expectedRunId||m.phase!=='recorded')throw Error('Wrong recovery slot');
    const rows=t=>sql.exec('SELECT * FROM '+prefix+t+' LIMIT 4').toArray();
    const sessions=rows('symphony_session'),history=rows('symphony_history'),keys=rows('symphony_observation_keys'),receipts=rows('symphony_observation_receipts');
    const s=createSymphonySession({repository:'diagnostic/reference',sessionId:m.run_id,planSha:'a'.repeat(40),milestoneIds:['RA-GRAPH-06'],durationMinutes:15,maxAgents:1,now:1000});
    const reserved=symphonyTransition(s,{type:'reserve',repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,revision:0,agentId:'test-agent',milestoneId:'RA-GRAPH-06'},2000);
    if(sessions.length!==1||sessions[0].slot!==1||sessions[0].snapshot!==JSON.stringify(reserved)||history.length!==2||keys.length!==1||receipts.length!==0)throw Error('Not recoverable');
    for(const expected of [s,reserved])if(!history.some(h=>h.revision===expected.revision&&h.snapshot===JSON.stringify(expected)))throw Error('History mismatch');
    const key=keys[0],binding=JSON.parse(key.snapshot);
    const expectedBinding={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,agentId:'test-agent',milestoneId:'RA-GRAPH-06',issuedAt:3000,expiresAt:90000,revoked:false,spkiHex:binding.spkiHex};
    if(key.agent_id!=='test-agent'||typeof binding.spkiHex!=='string'||! /^[a-f0-9]{182}$/.test(binding.spkiHex)||key.snapshot!==JSON.stringify(expectedBinding))throw Error('Binding mismatch');
    const wire=Uint8Array.from(m.wire.match(/../g),v=>parseInt(v,16));
    const {observation}=decodeSignedObservation(wire);
    const expected={repository:s.repository,sessionId:s.sessionId,planSha:s.planSha,sessionRevision:1,agentId:'test-agent',agentRevision:1,milestoneId:'RA-GRAPH-06',observedAt:3000,status:'running',pr:null};
    if(JSON.stringify(observation)!==JSON.stringify(expected))throw Error('Observation mismatch');
    return {m,wire};
   });
   // The existing ingestion verifies the original signature and commits session/history/receipt atomically.
   const fencedTx=fn=>tx(()=>{
    if(JSON.stringify(readMeta())!==JSON.stringify(prepared.m))throw Error('Changed recovery slot');
    return fn();
   });
   const receiver=new SymphonyObservationJournal(isolated,fencedTx,()=>3000);
   if((await receiveObservationReference(prepared.wire,receiver)).state!=='recorded-reference')return result;
   return {...result,state:'recovered-reference',runId:expectedRunId};
  }
  if(!['read','finish'].includes(phase))return result;
  const m=readMeta();
  if(m.run_id!==expectedRunId)return result;
  const j=new SymphonyJournal(isolated,tx),receiver=new SymphonyObservationJournal(isolated,tx,()=>3000);
  const s=j.load(),receipts=receiver.receipts(),history=j.history();
  const valid=s?.sessionId===m.run_id&&s.revision===2&&s.agents.length===1&&s.agents[0].status==='running'&&receipts.length===1&&receipts[0].sessionId===m.run_id&&receipts[0].revision===2&&history.length===3;
  if(!valid)return result;
  if(phase==='read'){
   tx(()=>{if(JSON.stringify(readMeta())!==JSON.stringify(m))throw Error('Changed experiment');sql.exec('UPDATE '+meta+" SET phase='read' WHERE slot=1");});
   return {...result,state:'read-reference',runId:m.run_id,readBack:true};
  }
  if(m.phase!=='read')return result;
  const wire=Uint8Array.from(m.wire.match(/../g),v=>parseInt(v,16));
  const replay=await receiveObservationReference(wire,receiver);
  if(replay.state!=='blocked'||JSON.stringify(j.load())!==JSON.stringify(s)||JSON.stringify(receiver.receipts())!==JSON.stringify(receipts)||JSON.stringify(j.history())!==JSON.stringify(history))return result;
  tx(()=>{if(JSON.stringify(readMeta())!==JSON.stringify(m))throw Error('Changed experiment');for(const t of names)sql.exec('DROP TABLE '+t);});
  return {...result,state:'reference-passed',runId:m.run_id,replayRejected:true,cleanup:true};
 }catch{return result;}
}

// Read-only bounded inspection. Never instantiate journals (constructors issue DDL).
export function inspectCrossRequestDiagnostic(sql,tx){
 const result=base();
 try{return tx(()=>{
  const present=names.filter(t=>sql.exec('SELECT name FROM sqlite_master WHERE type=? AND name=?','table',t).toArray().length===1);
  if(!present.length)return {...result,state:'empty'};
  if(present.length!==names.length)return {...result,state:'incomplete'};
  const rows=sql.exec('SELECT run_id,phase,length(wire) AS wire_length FROM '+meta+' LIMIT 2').toArray();
  const m=rows[0];
  if(rows.length!==1||!m||typeof m.run_id!=='string'||! /^[a-f0-9]{32}$/.test(m.run_id)||!['recorded','read'].includes(m.phase)||!Number.isSafeInteger(m.wire_length)||m.wire_length<2||m.wire_length>8192||m.wire_length%2)return {...result,state:'incomplete'};
  // Detect committed partial initialization without constructing journals or exposing snapshots.
  // Limit each read to the maximum expected rows plus one; no unbounded history scan.
  const counts=[['symphony_session',1],['symphony_history',3],['symphony_observation_keys',1],['symphony_observation_receipts',1]];
  const actual=counts.map(([table,expected])=>sql.exec('SELECT 1 FROM '+prefix+table+' LIMIT '+(expected+1)).toArray().length);
  // Candidate metadata only; recovery still requires exact history and signature verification.
  if(m.phase==='recorded'&&actual.join(',')==='1,2,1,0')return {...result,state:'incomplete',runId:m.run_id,recoveryCandidate:true};
  if(actual.some((n,i)=>n!==counts[i][1]))return {...result,state:'incomplete'};
  // Cardinality and metadata are not evidence that journal contents are valid. Read must revalidate them.
  return {...result,state:'occupied',runId:m.run_id,phase:m.phase};
 });}catch{return result;}
}
