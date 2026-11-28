import {inspectOciConnection} from '../src/oci-connection-status.js';
import {qualifyWorkerKey} from '../src/oci-worker-key.js';
// Local test Worker only. Never imported by production index.js.
import {DurableObject} from 'cloudflare:workers';
import {CloudScheduler} from '../src/cloud-scheduler.js';
import {CloudJournal} from '../src/cloud-journal.js';
import {cloudStatus} from '../src/cloud-status.js';
export {CloudReference} from '../src/index.js';
const scope='local/fixture',runId='synthetic-run',now=1000;
export class RuntimeFixture extends DurableObject {
 constructor(ctx,env){super(ctx,env);const tx=fn=>ctx.storage.transactionSync(fn);this.scheduler=new CloudScheduler(ctx.storage.sql,tx);this.journal=new CloudJournal(ctx.storage.sql,tx);}
 seed(){
  this.journal.start({scope,runId,now});
  this.scheduler.adopt();
  const evidence={scope,runId,freeVerified:true,noPaidFallback:true,operatorApproved:true,stackPinned:true,inventoryComplete:true,noActiveJob:true,instanceAbsent:true,observedAt:now,validUntil:now+60000};
  this.scheduler.advance({scope,runId,revision:0,type:'wake',evidence},now);
  return this.inspect();
 }
 recover(){
  const s=this.scheduler.load();
  const n=this.scheduler.advance({scope,runId,revision:s.run.revision,type:'wake'},now);
  return {action:n.action,...this.inspect()};
 }
 inspect(){return cloudStatus(scope,this.scheduler.load(),now);}
 stale(){
  try{this.scheduler.advance({scope,runId,revision:0,type:'stop'},now);return false;}catch{return true;}
 }
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.hostname!=='127.0.0.1')return new Response('Not found',{status:404});
 const stub=env.FIXTURE.get(env.FIXTURE.idFromName('fixture'));
 const ref=env.CLOUD_REFERENCE.get(env.CLOUD_REFERENCE.idFromName(scope));
 if(request.method==='GET'&&url.pathname==='/key-check'){
  const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const der=new Uint8Array(await crypto.subtle.exportKey('pkcs8',pair.privateKey));
  const pem='-----BEGIN PRIVATE KEY-----\n'+btoa(String.fromCharCode(...der))+'\n-----END PRIVATE KEY-----';
  const spki=await crypto.subtle.exportKey('spki',pair.publicKey);
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('MD5',spki)),x=>x.toString(16).padStart(2,'0')).join(':');
  const pins={OCI_READ_REPOSITORY:scope,OCI_READ_REGION:'eu-stockholm-1',OCI_READ_STACK_ID:'ocid1.ormstack.oc1.eu-stockholm-1.synthetic',OCI_READ_TENANCY_ID:'ocid1.tenancy.oc1..synthetic',OCI_READ_USER_ID:'ocid1.user.oc1..synthetic',OCI_READ_COMPARTMENT_ID:'ocid1.tenancy.oc1..synthetic',OCI_READ_FINGERPRINT:fingerprint,OCI_READ_STACK_NAME:'debatt-ai-research-01',OCI_READ_PRIVATE_KEY:pem};
  const variants=[pem+'\nOCI_API_KEY\n',pem.replace(/\n/g,'\r\n')+'\r\nOCI_API_KEY',pem.replace(/\n/g,'\\n')+'\\nOCI_API_KEY', '\uFEFF '+pem.replace(/\n/g,'\r\n')+' \n',pem.replace(/\n/g,'\\n'),pem.replace(/\n/g,''),pem.replace(/\n/g,' \t\n\n'),pem.replace(/\n/g,'\\r\\n')];
  const normalized=await Promise.all(variants.map(value=>qualifyWorkerKey({...pins,OCI_READ_PRIVATE_KEY:value},scope)));
  const rejected=await Promise.all([pem+'\nOCI_API_KEY\nOCI_API_KEY',pem+'\nOCI_API_KEY\nextra',pem+'OCI_API_KEY',pem+'\noci_api_key',pem+'\nOCI_API_KEY_EXTRA',pem+pem,pem.replace('END PRIVATE KEY','END PUBLIC KEY'),pem.replace('BEGIN PRIVATE KEY','BEGIN ENCRYPTED PRIVATE KEY'),pem+'extra',pem.replace('\n','\n!'),pem.slice(0,-1),' '.repeat(16001)].map(value=>qualifyWorkerKey({...pins,OCI_READ_PRIVATE_KEY:value},scope)));
  return Response.json({connection:await inspectOciConnection(pins,scope),rotatedConnection:await inspectOciConnection({...pins,OCI_READ_PRIVATE_KEY:undefined},scope),normalized,rejected,match:await qualifyWorkerKey(pins,scope),mismatch:await qualifyWorkerKey({...pins,OCI_READ_FINGERPRINT:(fingerprint[0]==='0'?'1':'0')+fingerprint.slice(1)},scope),foreign:await qualifyWorkerKey(pins,'other/repo'),missing:await qualifyWorkerKey({...pins,OCI_READ_PRIVATE_KEY:undefined},scope),format:await qualifyWorkerKey({...pins,OCI_READ_PRIVATE_KEY:'invalid'},scope),invalidDer:await qualifyWorkerKey({...pins,OCI_READ_PRIVATE_KEY:'-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----'},scope)});
 }
 if(request.method==='GET'&&url.pathname==='/idle')return Response.json(await ref.status(scope,now));
 if(request.method==='GET'&&url.pathname==='/inspect')return Response.json(await stub.inspect());
 if(request.method==='POST'&&url.pathname==='/seed')return Response.json(await stub.seed());
 if(request.method==='POST'&&url.pathname==='/recover')return Response.json(await stub.recover());
 if(request.method==='POST'&&url.pathname==='/stale')return Response.json(await stub.stale());
 return new Response('Not found',{status:404});
}};
