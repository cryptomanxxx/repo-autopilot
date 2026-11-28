// Pure reference policy. No network, scheduler, credentials or production authority.
export const INTERVAL=30*60*1000;
export const MAX_ATTEMPTS=8;
export const WINDOW=24*60*60*1000;
const validTime=n=>Number.isSafeInteger(n)&&n>=0;
export function beginRetry({scope,now,attempts=MAX_ATTEMPTS}={}){
 if(typeof scope!=='string'||!/^([\w.-]+)\/([\w.-]+)$/.test(scope)||!validTime(now)||!Number.isSafeInteger(now+WINDOW)||!Number.isInteger(attempts)||attempts<1||attempts>MAX_ATTEMPTS)throw new Error('Invalid simulation scope');
 return {scope,state:'waiting',attempts:0,maxAttempts:attempts,nextAt:now,expiresAt:now+WINDOW,job:null};
}
// Evidence must be produced by a future authenticated server adapter, never browser inputs.
export function nextRetry(s,e,now){
 if(!validTime(now)||!s||!e||e.scope!==s.scope)return 'BLOCK';
 if(s.state!=='waiting')return 'BLOCK';
 if(now>=s.expiresAt||s.attempts>=s.maxAttempts)return 'EXHAUSTED';
 if(now<s.nextAt)return 'WAIT';
 if(e.freeVerified!==true||e.noPaidFallback!==true||e.operatorApproved!==true||e.stackPinned!==true||e.noActiveJob!==true||e.instanceAbsent!==true||!validTime(e.validUntil)||now>=e.validUntil)return 'BLOCK';
 return 'SIMULATE_PLAN';
}
export function recordAttempt(s,{job,now}){
 if(s.state!=='waiting'||s.attempts>=s.maxAttempts||!validTime(now)||now<s.nextAt||now>=s.expiresAt||typeof job!=='string'||!job||job.length>200)throw new Error('Invalid attempt');
 return {...s,state:'in_flight',attempts:s.attempts+1,job,nextAt:null};
}
export function finishAttempt(s,{job,outcome,now}){
 if(!['in_flight','stop_requested'].includes(s.state)||job!==s.job||!validTime(now))throw new Error('Unbound result');
 const retry=s.state==='in_flight'&&outcome==='confirmed_host_capacity'&&s.attempts<s.maxAttempts&&now+INTERVAL<s.expiresAt;
 return {...s,state:outcome==='instance_verified'?'succeeded':retry?'waiting':outcome==='confirmed_host_capacity'?(s.state==='stop_requested'?'stopped':'exhausted'):'blocked',nextAt:retry?now+INTERVAL:null,job:null};
}
export function stopRetry(s){return {...s,state:s.state==='in_flight'?'stop_requested':s.state==='waiting'?'stopped':s.state,nextAt:null};}
