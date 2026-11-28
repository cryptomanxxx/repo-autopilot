import test from 'node:test';
import assert from 'node:assert/strict';
import {signStackRead,readOciStack,importOciKey} from '../worker/src/oci-read.js';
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
