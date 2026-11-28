import test from 'node:test';
import assert from 'node:assert/strict';
import {signStackRead,readOciStack,importOciKey,readOciInventory} from '../worker/src/oci-read.js';
const now=Date.UTC(2026,10,28);
const config={repository:'owner/repo',stackId:'ocid1.ormstack.oc1.eu-stockholm-1.synthetic',tenancyId:'ocid1.tenancy.oc1..synthetic',userId:'ocid1.user.oc1..synthetic',fingerprint:Array(16).fill('ab').join(':'),expectedName:'test-stack'};
const permit={repository:config.repository,stackId:config.stackId,operatorApproved:true,includedCapacityVerified:true,noPaidFallback:true,expiresAt:now+60000};
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const key=keys.privateKey;
const clock=()=>now;
test('signature verifies over exact GET target, host and date',async()=>{
 const {url,headers}=await signStackRead({...config,key,now});const u=new URL(url);
 assert.equal(u.host,'resourcemanager.eu-stockholm-1.oraclecloud.com');
 const sig=headers.authorization.match(/signature="([^"]+)"/)[1];
 assert.equal(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',keys.publicKey,Uint8Array.from(atob(sig),c=>c.charCodeAt(0)),new TextEncoder().encode('(request-target): get '+u.pathname+'\nhost: '+u.host+'\ndate: '+headers.date)),true);
});
test('PKCS8 import is nonextractable',async()=>{const bytes=new Uint8Array(await crypto.subtle.exportKey('pkcs8',key));const k=await importOciKey('-----BEGIN PRIVATE KEY-----\n'+btoa(String.fromCharCode(...bytes))+'\n-----END PRIVATE KEY-----');assert.equal(k.extractable,false);});
test('missing or mismatched permit makes no requests',async()=>{for(const p of [null,{...permit,repository:'other/repo'},{...permit,expiresAt:now},{...permit,noPaidFallback:false}])assert.equal((await readOciStack({config,permit:p,key,clock,fetchImpl:()=>assert.fail('unexpected request')})).state,'blocked');});
test('one scoped GET and sanitized projection',async()=>{let calls=0;const out=await readOciStack({config,permit,key,clock,fetchImpl:(url,opts)=>{calls++;assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.ok(url.endsWith(config.stackId));return Response.json({id:config.stackId,displayName:config.expectedName,lifecycleState:'ACTIVE',variables:{secret:'do not return'}});}});assert.equal(calls,1);assert.deepEqual(out,{state:'observed',lifecycleState:'ACTIVE',repository:config.repository,observedAt:now,costVerified:false,provisioningAuthorized:false});});
test('invalid target, mismatched response and oversized body fail closed',async()=>{
 assert.equal((await readOciStack({config:{...config,stackId:'https://evil.test'},permit:{...permit,stackId:'https://evil.test'},key,clock,fetchImpl:()=>assert.fail('unexpected request')})).state,'unavailable');
 for(const [response,state] of [[Response.json({id:'other'}),'unverified'],[new Response('x'.repeat(65537)),'unavailable'],[new Response('denied',{status:403}),'unavailable']])assert.equal((await readOciStack({config,permit,key,clock,fetchImpl:()=>response})).state,state);
});

const invConfig={...config,compartmentId:config.tenancyId};
const invPermit={...permit,compartmentId:invConfig.compartmentId};
const job={id:'ocid1.ormjob.oc1.eu-stockholm-1.synthetic',stackId:config.stackId,compartmentId:invConfig.compartmentId,lifecycleState:'FAILED'};
const instance={id:'ocid1.instance.oc1.eu-stockholm-1.synthetic',compartmentId:invConfig.compartmentId,lifecycleState:'STOPPED'};
const inventory=(fetchImpl,overrides={})=>readOciInventory({config:invConfig,permit:invPermit,key,clock,fetchImpl,...overrides});
test('inventory signs exact query and follows empty pages with next token',async()=>{
 let calls=0;
 const out=await inventory(async(url,opts)=>{
  calls++;const u=new URL(url);
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  const sig=opts.headers.authorization.match(/signature="([^"]+)"/)[1];
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',keys.publicKey,Uint8Array.from(atob(sig),c=>c.charCodeAt(0)),new TextEncoder().encode('(request-target): get '+u.pathname+u.search+'\nhost: '+u.host+'\ndate: '+opts.headers.date)));
  if(calls===1){assert.equal(u.pathname,'/20180917/jobs');assert.equal(u.searchParams.get('stackId'),config.stackId);return Response.json([],{headers:{'opc-next-page':'a+/='}});}
  if(calls===2){assert.equal(u.searchParams.get('page'),'a+/=');return Response.json([job]);}
  assert.equal(u.host,'iaas.eu-stockholm-1.oraclecloud.com');assert.equal(u.searchParams.get('compartmentId'),invConfig.compartmentId);return Response.json([]);
 });
 assert.equal(calls,3);assert.equal(out.state,'observed');assert.equal(out.noActiveJobObserved,true);assert.equal(out.noNonterminatedInstanceObserved,true);assert.equal(out.provisioningAuthorized,false);
});
test('canceling jobs and stopped instances block absence observations',async()=>{
 const out=await inventory(url=>Response.json(url.includes('/jobs?')?[{...job,lifecycleState:'CANCELING'}]:[instance]));
 assert.equal(out.activeJobs,1);assert.equal(out.nonterminatedInstances,1);assert.equal(out.noActiveJobObserved,false);assert.equal(out.noNonterminatedInstanceObserved,false);
});
test('terminated instances do not count as nonterminated',async()=>{
 const out=await inventory(url=>Response.json(url.includes('/jobs?')?[]:[{...instance,lifecycleState:'TERMINATED'}]));
 assert.equal(out.state,'observed');assert.equal(out.instanceCount,1);assert.equal(out.noNonterminatedInstanceObserved,true);
});
test('unknown state, foreign scope and duplicate IDs fail closed',async()=>{
 for(const rows of [[{...job,lifecycleState:'NEW_STATE'}],[{...job,stackId:'foreign'}],[job,job]])assert.equal((await inventory(()=>Response.json(rows))).state,'unavailable');
});
test('pagination bounds and repeated token never report absence',async()=>{
 let n=0;assert.equal((await inventory(()=>Response.json([],{headers:{'opc-next-page':String(++n)}}))).state,'unavailable');assert.equal(n,4);
 n=0;assert.equal((await inventory(()=>{n++;return Response.json([],{headers:{'opc-next-page':'same'}});})).state,'unavailable');assert.equal(n,2);
});
test('wrong compartment permit blocks before transport and expiry during scan blocks',async()=>{
 assert.equal((await inventory(()=>assert.fail('unexpected request'),{permit:{...invPermit,compartmentId:'other'}})).state,'blocked');
 let time=now,calls=0;const out=await inventory(()=>{calls++;time=now+60000;return Response.json([]);},{clock:()=>time});
 assert.equal(out.state,'unavailable');assert.equal(calls,1);
});
test('failed second list cannot publish partial absence',async()=>{
 const out=await inventory(url=>url.includes('/jobs?')?Response.json([]):new Response('denied',{status:403}));
 assert.deepEqual(out,{state:'unavailable'});
});
