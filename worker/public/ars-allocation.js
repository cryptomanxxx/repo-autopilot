// Offline slot-share reference; never grants admission, spend or dispatch authority.
import {ARS_ROLES,ARS_DEFAULT_WEIGHTS} from './ars-roles.js';
const ids=ARS_ROLES.map(r=>r.id);
export const MAX_PREVIEW_SLOTS=100;
export const ARS_ALLOCATION_DEFAULTS=ARS_DEFAULT_WEIGHTS;
const authority=()=>({referenceOnly:true,dispatchAuthorized:false,spendAuthorized:false,writeAuthorized:false,mergeAuthorized:false});
export function validateAllocation(input){
 try{
  if(!input||typeof input!=='object')return null;
  const d=Object.getOwnPropertyDescriptors(input);
  if(Reflect.ownKeys(d).length!==ids.length||!ids.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],'value')))return null;
  const values=ids.map(k=>d[k].value);
  if(values.some(v=>!Number.isInteger(v)||v<0||v>100)||values.reduce((a,b)=>a+b,0)!==100)return null;
  return Object.freeze(Object.fromEntries(ids.map((k,i)=>[k,values[i]])));
 }catch{return null;}
}
// Largest remainder with deterministic catalogue-order tie breaking.
// Illustrative slots only: this is not a fairness scheduler or a resource reservation.
export function previewAllocation(weights,slots){
 const valid=validateAllocation(weights);
 const base={...authority(),tokens:null,computeTime:null,cost:null};
 if(!valid||!Number.isInteger(slots)||slots<0||slots>MAX_PREVIEW_SLOTS)return {...base,state:'blocked',reason:'invalid-allocation'};
 const rows=ids.map((id,i)=>({id,i,weight:valid[id],slots:Math.floor(valid[id]*slots/100),remainder:valid[id]*slots%100}));
 const remaining=slots-rows.reduce((n,r)=>n+r.slots,0);
 const ranked=rows.filter(r=>r.remainder>0).sort((a,b)=>b.remainder-a.remainder||a.i-b.i);
 for(let i=0;i<remaining;i++)ranked[i].slots++;
 return {...base,state:'reference-preview',totalSlots:slots,roles:rows.map(({id,weight,slots})=>({id,weight,slots})),rotationRequired:rows.some(r=>r.weight>0&&r.slots===0)};
}

// Keep the edited role exact; redistribute remaining points proportionally.
// If every other role was zero, distribute remaining points evenly.
export function rebalanceAllocation(weights,role,value){
 const valid=validateAllocation(weights);
 if(!valid||!ids.includes(role)||!Number.isInteger(value)||value<0||value>100)return null;
 const others=ids.filter(id=>id!==role),remaining=100-value;
 const sum=others.reduce((n,id)=>n+valid[id],0);
 const denominator=sum||others.length;
 const rows=others.map((id,i)=>{
  const numerator=remaining*(sum?valid[id]:1);
  return {id,i,weight:Math.floor(numerator/denominator),remainder:numerator%denominator};
 });
 const missing=remaining-rows.reduce((n,r)=>n+r.weight,0);
 const ranked=[...rows].sort((a,b)=>b.remainder-a.remainder||a.i-b.i);
 for(let i=0;i<missing;i++)ranked[i].weight++;
 return validateAllocation(Object.fromEntries(ids.map(id=>[id,id===role?value:rows.find(r=>r.id===id).weight])));
}
