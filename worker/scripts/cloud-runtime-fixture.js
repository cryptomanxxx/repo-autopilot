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
 if(request.method==='GET'&&url.pathname==='/idle')return Response.json(await ref.status(scope,now));
 if(request.method==='GET'&&url.pathname==='/inspect')return Response.json(await stub.inspect());
 if(request.method==='POST'&&url.pathname==='/seed')return Response.json(await stub.seed());
 if(request.method==='POST'&&url.pathname==='/recover')return Response.json(await stub.recover());
 if(request.method==='POST'&&url.pathname==='/stale')return Response.json(await stub.stale());
 return new Response('Not found',{status:404});
}};
