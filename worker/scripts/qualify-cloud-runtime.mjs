import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const dir=await mkdtemp(join(tmpdir(),'ra-cloud-runtime-'));
const config=resolve('worker/wrangler.cloud-runtime.json');
const port=18743,origin='http://127.0.0.1:'+port;
let child=null,created=false;
const env={...process.env};
for(const key of Object.keys(env))if(/^(CLOUDFLARE_|CF_API_|OCI_|WRANGLER_)/.test(key))delete env[key];
env.WRANGLER_SEND_METRICS='false';
async function request(path,method='GET'){
 const r=await fetch(origin+path,{method,signal:AbortSignal.timeout(3000)});
 assert.equal(r.status,200);return r.json();
}
async function start(){
 child=spawn('npx',['--yes','wrangler@4.149.0','dev','--local','--ip','127.0.0.1','--port',String(port),'--config',config,'--persist-to',dir],{env,stdio:'inherit',detached:true});
 let error;child.on('error',e=>{error=e;});
 for(let i=0;i<120;i++){
  if(error)throw error;
  if(child.exitCode!==null)throw Error('Local runtime exited');
  try{const idle=await request('/idle');assert.equal(idle.state,'idle');assert.equal(idle.liveAuthorized,false);return;}catch(e){if(i===119)throw e;}
  await delay(500);
 }
}
async function stop(){
 if(!child)return;
 const p=child;child=null;
 if(p.exitCode!==null||p.signalCode!==null)return;
 const exited=new Promise(r=>p.once('exit',r));
 try{process.kill(-p.pid,'SIGTERM');}catch(e){if(e.code!=='ESRCH')throw e;}
 await Promise.race([exited,delay(5000,undefined,{ref:false})]);
 // Kill remaining descendants even if the npx parent already exited.
 try{process.kill(-p.pid,'SIGKILL');}catch(e){if(e.code!=='ESRCH')throw e;}
 await exited;
}
try{
 await writeFile(config,JSON.stringify({name:'repo-autopilot-cloud-runtime-fixture',main:'scripts/cloud-runtime-fixture.js',compatibility_date:'2025-09-01',workers_dev:false,preview_urls:false,durable_objects:{bindings:[{name:'FIXTURE',class_name:'RuntimeFixture'},{name:'CLOUD_REFERENCE',class_name:'CloudReference'}]},migrations:[{tag:'v1',new_sqlite_classes:['RuntimeFixture','CloudReference']}]}),{flag:'wx'});
 created=true;
 await start();
 const keys=await request('/key-check');
 assert.deepEqual(keys.match,{state:'local_key_match',keyMatched:true,readAuthorized:false,provisioningAuthorized:false,diagnostic:'matched'});
 for(const [result,diagnostic] of [[keys.mismatch,'fingerprint_mismatch'],[keys.foreign,'scope_not_qualified'],[keys.missing,'secret_missing'],[keys.format,'pem_format_invalid'],[keys.invalidDer,'private_import_failed']])assert.deepEqual(result,{state:'blocked',keyMatched:false,readAuthorized:false,provisioningAuthorized:false,diagnostic});
 assert.equal(keys.normalized.length,8);for(const result of keys.normalized)assert.deepEqual(result,keys.match);
 assert.equal(keys.rejected.length,12);for(const result of keys.rejected)assert.deepEqual(result,{state:'blocked',keyMatched:false,readAuthorized:false,provisioningAuthorized:false,diagnostic:'pem_format_invalid'});
 assert.deepEqual(keys.connection.ociConnection.blockers,['authenticated_account_evidence_required','read_only_iam_verification_required','trusted_read_permit_issuer_required']);
 assert.equal(keys.connection.ociConnection.readAuthorized,false);
 assert.equal(keys.connection.ociConnection.provisioningAuthorized,false);
 assert.equal(keys.connection.ociCostEvidence.costVerified,false);
 assert.equal(keys.connection.ociCostEvidence.additionalBudgetSEK,0);
 assert.equal(keys.rotatedConnection.ociConnection.blockers.length,4);
 const seed=await request('/seed','POST');assert.equal(seed.state,'intent');assert.equal(seed.attempts,1);assert.equal(seed.polls,0);
 await stop();await start();
 const restored=await request('/inspect');assert.equal(restored.state,'intent');assert.equal(restored.attempts,1);
 const recovered=await request('/recover','POST');assert.equal(recovered.action,'SIMULATED_OBSERVATION_RESERVED');assert.equal(recovered.state,'reconcile_required');assert.equal(recovered.polls,1);
 assert.equal(await request('/stale','POST'),true);
 await stop();await start();
 const final=await request('/inspect');assert.equal(final.state,'reconcile_required');assert.equal(final.attempts,1);assert.equal(final.polls,1);assert.equal(final.liveAuthorized,false);assert.equal(final.costVerified,false);
 const duplicate=await request('/recover','POST');assert.equal(duplicate.action,'NONE');assert.equal(duplicate.polls,1);
 console.log('Local runtime qualification passed: RPC, SQLite persistence, restart reconciliation, revision fencing.');
}finally{await stop();if(created)await rm(config,{force:true});await rm(dir,{recursive:true,force:true});}
