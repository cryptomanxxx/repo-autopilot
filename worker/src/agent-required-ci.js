// Offline assessment of normalized, independently authenticated policy and CI
// evidence. Does not discover policy, authenticate callers or authorize merging.
import {MERGE_EVIDENCE_MAX_AGE_MS} from './agent-merge-policy.js';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const fresh=(v,now)=>time(v)&&time(now)&&v<=now&&now-v<=MERGE_EVIDENCE_MAX_AGE_MS;
const positive=v=>Number.isSafeInteger(v)&&v>0;
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=255;
const scope=['repository','pr','base','headSha'];
const same=(a,b)=>scope.every(k=>a?.[k]===b?.[k]);
const bounded=v=>Array.isArray(v)&&v.length<=100;
export function assessRequiredCI({assignment:a,policy:p,observation:o,now}={}){
 const unavailable=reason=>({state:'unavailable',reason,checks:null,requirements:[],mergeAuthorized:false,liveVerified:false});
 if(!a||typeof a.repository!=='string'||!/^[-\w.]{1,100}\/[-\w.]{1,100}$/.test(a.repository)||!positive(a.pr)||!label(a.base)||!sha(a.headSha))return unavailable('invalid-assignment');
 if(!p||!same(a,p)||!fresh(p.observedAt,now)||p.branchProtectionComplete!==true||p.rulesetsComplete!==true||p.effectiveRulesVerified!==true||!(Object.hasOwn(p,'policyDigest')?digest(p.policyDigest):sha(p.policySha))||!bounded(p.required)||p.required.length===0)return unavailable('required-policy-unverified');
 if(!o||!same(a,o)||!fresh(o.observedAt,now)||o.complete!==true||!bounded(o.checks)||!bounded(o.statuses)||(Object.hasOwn(p,'policyDigest')?o.policyDigest!==p.policyDigest:o.policySha!==p.policySha))return unavailable('ci-evidence-unverified');
 // A required context may be bound to a specific GitHub App. Null explicitly
 // means the provider policy allows any source, not missing source metadata.
 if(p.required.some(r=>!label(r?.context)||!(r.appId===null||positive(r.appId))||!['check','status','either'].includes(r.kind)))return unavailable('invalid-required-context');
 if(new Set(p.required.map(r=>JSON.stringify([r.context,r.appId,r.kind]))).size!==p.required.length)return unavailable('duplicate-required-context');
 if(o.checks.some(c=>!positive(c?.id)||!label(c.name)||!positive(c.appId)||c.headSha!==a.headSha||!label(c.status)||!(c.conclusion===null||label(c.conclusion))||!time(c.updatedAt)||c.updatedAt>o.observedAt)||o.statuses.some(s=>!positive(s?.id)||!label(s.context)||!(s.appId===null||positive(s.appId))||s.headSha!==a.headSha||!label(s.state)||!time(s.updatedAt)||s.updatedAt>o.observedAt))return unavailable('invalid-ci-record');
 if(new Set(o.checks.map(c=>c.id)).size!==o.checks.length||new Set(o.statuses.map(s=>s.id)).size!==o.statuses.length)return unavailable('duplicate-ci-record');
 const requirements=p.required.map(r=>{
  // Do not guess which rerun is authoritative. The normalized input must
  // contain only independently established current records per context/source.
  const checks=o.checks.filter(c=>c.name===r.context),statuses=o.statuses.filter(s=>s.context===r.context);
  const match=c=>r.appId===null||c.appId===r.appId;
  const candidates=[...(r.kind==='status'?[]:checks.filter(match).map(c=>({kind:'check',record:c,passed:c.status==='completed'&&c.conclusion==='success'}))),...(r.kind==='check'?[]:statuses.filter(match).map(s=>({kind:'status',record:s,passed:s.state==='success'})))];
  // GitHub may require both a status and a check of the same name. Conservatively
  // block ambiguous names or multiple sources instead of choosing a green one.
  const state=!candidates.length?'missing':candidates.length!==1||checks.length+statuses.length!==1?'ambiguous':candidates[0].passed?'passed':'not-passed';
  return {context:r.context,appId:r.appId,kind:r.kind,state};
 });
 const allRequired=requirements.every(r=>r.state==='passed');
 // R10 also requires overall CI green, not just required contexts. Strictly
 // require success; skipped/neutral/cancelled or pending do not qualify here.
 const overall=o.checks.length+o.statuses.length>0&&o.checks.every(c=>c.status==='completed'&&c.conclusion==='success')&&o.statuses.every(s=>s.state==='success');
 const passed=allRequired&&overall;
 return {state:passed?'reference-passed':'blocked',reason:null,requirements,checks:{repository:a.repository,pr:a.pr,base:a.base,headSha:a.headSha,observedAt:Math.min(p.observedAt,o.observedAt),complete:true,requiredChecksPassed:allRequired,state:passed?'success':'not-clear'},mergeAuthorized:false,liveVerified:false};
}
