// Offline, single-slot reference budget. No dispatch or provider authority.
import {assessCloudCost} from './cloud-cost.js';
export const CLOUD_RUN_CAPS=Object.freeze({workerRequests:500,doRequests:500,durationGBSeconds:300,rowsRead:10000,rowsWritten:5000,storageBytes:1000000});
const keys=Object.keys(CLOUD_RUN_CAPS);
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const vector=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)&&integer(v[k]));
const result=(state,reason,spent=null)=>({state,reason,spent,costVerified:false,sourceAuthenticated:false,dispatchAuthorized:false,provisioningAuthorized:false});
export function reserveCloudReferenceBudget({evidence,spent,charge}={}){
 if(!evidence||typeof evidence!=='object'||Array.isArray(evidence))return result('blocked','missing_evidence');
 if(assessCloudCost(evidence).state!=='reference_match')return result('blocked','cost_evidence');
 if(!vector(spent)||!vector(charge)||!keys.some(k=>charge[k]>0))return result('blocked','invalid_budget_vector');
 const next={};
 for(const k of keys){
  const envelope=evidence.cloudflare.usage[k];
  if(envelope.reserved>CLOUD_RUN_CAPS[k]||spent[k]>envelope.reserved||charge[k]>envelope.reserved-spent[k])return result('blocked','budget_'+k);
  next[k]=spent[k]+charge[k];
 }
 return result('reference_reserved',null,next);
}
