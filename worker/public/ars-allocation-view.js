import {previewRotation} from './ars-rotation.js';
import {ARS_ROLES} from './ars-roles.js';
import {ARS_ALLOCATION_DEFAULTS,previewAllocation,rebalanceAllocation} from './ars-allocation.js';
const $=id=>document.getElementById(id);
const integer=value=>typeof value==='string'&&/^(0|[1-9][0-9]{0,2})$/.test(value)?Number(value):NaN;
// The pool is the existing proposed session ceiling, not an additional capacity request.
export function allocationPool(value){
 return value==='auto'?3:/^[1-9]$|^10$/.test(value)&&typeof value==='string'?Number(value):null;
}
export function renderAllocation(){
 const weights=Object.fromEntries(ARS_ROLES.map(r=>[r.id,integer($('ars-weight-'+r.id).value)]));
 const pool=allocationPool($('symphony-agents').value);
 const preview=previewAllocation(weights,pool);
 const total=Object.values(weights).reduce((a,b)=>a+b,0);
 $('ars-allocation-total').textContent=Number.isFinite(total)?'Total weight: '+total+'% (required: 100%).':'Invalid weight input.';
 $('ars-allocation-pool').textContent=pool===null?'Invalid proposed pool.':'Illustrative pool: '+pool+' slots'+($('symphony-agents').value==='auto'?' (adaptive proposed ceiling; starts at 1).':'.');
 for(const role of ARS_ROLES){
  const row=preview.roles?.find(r=>r.id===role.id);
  $('ars-slots-'+role.id).textContent=row?String(row.slots)+' illustrative slots':'—';
  $('ars-percent-'+role.id).textContent=Number.isFinite(weights[role.id])?weights[role.id]+'%':'—';
 }
 $('ars-allocation-status').textContent=preview.state==='blocked'?'Invalid allocation — preview blocked.':preview.rotationRequired?'Some positive-weight roles receive zero simultaneous slots; see the 100-round rotation preview below.':'Valid illustrative allocation. No live execution.';
 const rotation=previewRotation(weights,pool);
 $('ars-allocation-rotation').textContent=rotation.state==='blocked'?'Rotation preview blocked.':'100 equal-duration hypothetical rounds: '+ARS_ROLES.map(role=>role.label+' '+rotation.roles.find(r=>r.id===role.id).total).join(' · ')+' slot-turns in total by role. No live scheduling.';
 return preview;
}
let currentWeights=ARS_ALLOCATION_DEFAULTS;
function applyWeights(weights){
 currentWeights=weights;
 for(const role of ARS_ROLES)$('ars-weight-'+role.id).value=String(weights[role.id]);
 return renderAllocation();
}
export function resetAllocation(){
 return applyWeights(ARS_ALLOCATION_DEFAULTS);
}
export function initAllocation(){
 for(const role of ARS_ROLES)$('ars-weight-'+role.id).oninput=()=>{
  const next=rebalanceAllocation(currentWeights,role.id,integer($('ars-weight-'+role.id).value));
  return applyWeights(next||currentWeights);
 };
 $('ars-allocation-reset').onclick=resetAllocation;
 return resetAllocation();
}
