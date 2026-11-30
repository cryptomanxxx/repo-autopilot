import {ArsForumStore} from './ars-forum-store.js';
import {integrationDiagnostic} from './agent-integration-diagnostic.js';
import {createDiagnosticInstance} from './diagnostic-instance.js';
import {crossRequestDiagnostic,inspectCrossRequestDiagnostic,recoverPartialDiagnostic,preparePartialDiagnostic} from './agent-cross-request-diagnostic.js';
import {storageDiagnostic} from './agent-storage-diagnostic.js';
import {readSymphonyReference} from './symphony-journal-bridge.js';
import {CloudScheduler} from './cloud-scheduler.js';
import {cloudStatus} from './cloud-status.js';
import {DurableObject} from 'cloudflare:workers';
import {ChatStoreLogic} from './store.js';
import {handle} from './app.js';

// One SQLite-backed Durable Object holds sessions, conversations and locks for the single owner.
export class ChatStore extends DurableObject {
  #diagnosticInstance=createDiagnosticInstance();
  #integrationBusy=false;
  constructor(ctx,env) {super(ctx,env);this.logic=new ChatStoreLogic(ctx.storage.sql);}
  async createSession(session) {this.logic.createSession(session);await this.scheduleSessionPurge();}
  // Wakes when the next session holding GitHub tokens expires, to remove it.
  async scheduleSessionPurge() {
    const next=this.logic.nextSessionExpiry();
    if(next===null) return;
    const current=await this.ctx.storage.getAlarm();
    if(current===null||current>next) await this.ctx.storage.setAlarm(next);
  }
  async alarm() {this.logic.purgeSessions();await this.scheduleSessionPurge();}
  readSymphonyReference(){return readSymphonyReference(this.ctx.storage.sql);}
  async observationIntegrationDiagnostic(){
    // A durable HTTP lease can expire during asynchronous crypto. Never allow
    // concurrent ownership of the fixed integration namespace in this instance.
    if(this.#integrationBusy)return {state:'blocked',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,checks:{reservationExcluded:false,signedIngestion:false,receiptProjection:false,replayRejected:false,revocationDowngrade:false,cleanup:false}};
    this.#integrationBusy=true;
    try{return await integrationDiagnostic(this.ctx.storage.sql,fn=>this.ctx.storage.transactionSync(fn));}
    finally{this.#integrationBusy=false;}
  }
  observationStorageDiagnostic(){return storageDiagnostic(this.ctx.storage.sql,fn=>this.ctx.storage.transactionSync(fn));}
  #runCrossDiagnostic(operation){
    // Preserve the per-instance busy guard across asynchronous crypto.
    return this.#diagnosticInstance.run(operation);
  }
  inspectCrossRequestDiagnostic(){return this.#runCrossDiagnostic(()=>inspectCrossRequestDiagnostic(this.ctx.storage.sql,fn=>this.ctx.storage.transactionSync(fn)));}
  observationCrossRequestDiagnostic(phase,expectedRunId){return this.#runCrossDiagnostic(()=>crossRequestDiagnostic(this.ctx.storage.sql,fn=>this.ctx.storage.transactionSync(fn),phase,expectedRunId));}
  prepareCrossRequestDiagnostic(){return this.#runCrossDiagnostic(()=>preparePartialDiagnostic(this.ctx.storage.sql,fn=>this.ctx.storage.transactionSync(fn)));}
  recoverCrossRequestDiagnostic(expectedRunId){return this.#runCrossDiagnostic(()=>recoverPartialDiagnostic(this.ctx.storage.sql,fn=>this.ctx.storage.transactionSync(fn),expectedRunId));}
  #ownerForum(hash,owner,repositoryId){
    const session=this.logic.getSession(hash);
    if(!session||session.login.toLowerCase()!==owner)return null;
    if(!Number.isSafeInteger(repositoryId)||repositoryId<1)throw Error('Invalid repository ID');
    const forum=new ArsForumStore(this.ctx.storage.sql,fn=>this.ctx.storage.transactionSync(fn),Date.now,{ownerDrafts:true});
    return {forum,key:'github/'+repositoryId};
  }
  readOwnerForum(hash,owner,repositoryId,page){
    const scoped=this.#ownerForum(hash,owner,repositoryId);
    return scoped?scoped.forum.list(scoped.key,page):null;
  }
  appendOwnerForum(hash,owner,repositoryId,draft){
    const scoped=this.#ownerForum(hash,owner,repositoryId);
    return scoped?scoped.forum.append(scoped.key,draft):null;
  }
  getSession(hash) {return this.logic.getSession(hash);}
  deleteSession(hash) {return this.logic.deleteSession(hash);}
  takeSessionGithub(hash) {return this.logic.takeSessionGithub(hash);}
  acquireLock(name,owner,ms) {return this.logic.acquireLock(name,owner,ms);}
  releaseLock(name,owner) {return this.logic.releaseLock(name,owner);}
  listConversations(repository,options) {return this.logic.listConversations(repository,options);}
  getConversation(id) {return this.logic.getConversation(id);}
  getMessage(conversation,id) {return this.logic.getMessage(conversation,id);}
  getConversationInfo(id) {return this.logic.getConversationInfo(id);}
  saveExchange(exchange) {return this.logic.saveExchange(exchange);}
  setPullRequest(conversation,id,url) {return this.logic.setPullRequest(conversation,id,url);}
  isChatPullRequest(url) {return this.logic.isChatPullRequest(url);}
  claimCodexRequest(kind,repository,number,sha) {return this.logic.claimCodexRequest(kind,repository,number,sha);}
  hasCodexRequest(kind,repository,number,sha) {return this.logic.hasCodexRequest(kind,repository,number,sha);}
  releaseCodexRequest(kind,repository,number,sha) {return this.logic.releaseCodexRequest(kind,repository,number,sha);}
  getCache(key) {return this.logic.getCache(key);}
  invalidate(repository,targets) {return this.logic.invalidate(repository,targets);}
  getVersion(repository) {return this.logic.getVersion(repository);}
  setCache(key,value,ms) {return this.logic.setCache(key,value,ms);}
  startDashboardLoad(repository) {return this.logic.startDashboardLoad(repository);}
  setDashboardCache(key,value,ms,options) {return this.logic.setDashboardCache(key,value,ms,options);}
  registerClient(client) {return this.logic.registerClient(client);}
  getClient(id) {return this.logic.getClient(id);}
  putPending(id,data,ms) {return this.logic.putPending(id,data,ms);}
  takePending(id) {return this.logic.takePending(id);}
  createGrant(grant) {return this.logic.createGrant(grant);}
  getGrant(id) {return this.logic.getGrant(id);}
  replaceGrantGithub(id,previous,github,expires) {return this.logic.replaceGrantGithub(id,previous,github,expires);}
  tryRenewal(id,owner,ms) {return this.logic.tryRenewal(id,owner,ms);}
  touchGrant(id) {return this.logic.touchGrant(id);}
  deleteGrant(id) {return this.logic.deleteGrant(id);}
  listGrants() {return this.logic.listGrants();}
  putToken(token) {return this.logic.putToken(token);}
  getToken(hash,kind) {return this.logic.getToken(hash,kind);}
  takeToken(hash,kind) {return this.logic.takeToken(hash,kind);}
}

// Deliberately unbound: no migration, alarm, writes or public fetch handler.
export class CloudReference extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.scheduler=new CloudScheduler(ctx.storage.sql,fn=>ctx.storage.transactionSync(fn));}
  status(repository,now){try{return cloudStatus(repository,this.scheduler.load(),now);}catch{return {...cloudStatus(repository,null,now),state:'unavailable'};}}
}

export default {fetch:(request,env)=>handle(request,env)};
