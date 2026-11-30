import {ARS_ROLES} from './ars-roles.js';
import {validateAllocation,MAX_PREVIEW_SLOTS} from './ars-allocation.js';
export const ROTATION_ROUNDS=100;
// Equal-duration hypothetical slots. Smooth weighted round robin, repeated
// across a fixed 100-round cycle. No actual tasks, availability or admission.
export function previewRotation(weights,pool){
 const valid=validateAllocation(weights);
 const base={referenceOnly:true,dispatchAuthorized:false,spendAuthorized:false,writeAuthorized:false,mergeAuthorized:false,tokens:null,computeTime:null,cost:null};
 if(!valid||!Number.isInteger(pool)||pool<0||pool>MAX_PREVIEW_SLOTS)return {...base,state:'blocked',reason:'invalid-rotation'};
 const roles=ARS_ROLES.map(r=>({id:r.id,weight:valid[r.id],credit:0,total:0}));
 const eligible=roles.filter(r=>r.weight>0);
 const rounds=[];
 for(let round=0;round<ROTATION_ROUNDS;round++){
  const counts=Object.fromEntries(roles.map(r=>[r.id,0]));
  for(let slot=0;slot<pool;slot++){
   for(const r of eligible)r.credit+=r.weight;
   let winner=eligible[0];
   for(const r of eligible)if(r.credit>winner.credit)winner=r;
   winner.credit-=100;winner.total++;counts[winner.id]++;
  }
  rounds.push(counts);
 }
 return {...base,state:'reference-preview',pool,rounds,roles:roles.map(({id,weight,total})=>({id,weight,total})),totalSlots:pool*ROTATION_ROUNDS};
}
