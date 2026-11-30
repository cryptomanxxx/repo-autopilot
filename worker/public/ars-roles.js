// Shared offline reference for future forum and allocation previews.
// A matching role is not authentication, execution permission or merge authority.
const role=(id,label,weight,outputs)=>Object.freeze({id,label,weight,outputs:Object.freeze(outputs)});
export const ARS_ROLES=Object.freeze([
 role('discussion','Scientific Agents',10,['forum-proposal']),
 role('planning','Planning Agents',25,['plan-proposal']),
 role('implementation','Implementation Agents',25,['implementation-proposal']),
 role('evaluation','Evaluation Agents',25,['evaluation-report','plan-feedback']),
 role('bug-hunting','Bug Hunting Agents',15,['defect-report'])
]);
export const ARS_DEFAULT_WEIGHTS=Object.freeze(Object.fromEntries(ARS_ROLES.map(r=>[r.id,r.weight])));
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
const repo=v=>typeof v==='string'&&/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const fields=['role','output','repository','planSha','taskId','principalId','implementerId'];
// Only classify proposed output metadata. Actual identities, path scopes,
// acceptance criteria and authorization must be verified by a future controller.
export function classifyRoleProposal(input){
 const result=(state,reason)=>({state,reason,referenceOnly:true,dispatchAuthorized:false,writeAuthorized:false,mergeAuthorized:false,spendAuthorized:false});
 try{
  if(!input||typeof input!=='object')return result('blocked','invalid-input');
  const d=Object.getOwnPropertyDescriptors(input);
  if(Reflect.ownKeys(d).length!==fields.length||!fields.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],'value')))return result('blocked','invalid-input');
  const o=Object.fromEntries(fields.map(k=>[k,d[k].value]));
  if(!repo(o.repository)||!sha(o.planSha)||!id(o.taskId)||!id(o.principalId)||!(o.implementerId===null||id(o.implementerId)))return result('blocked','invalid-scope');
  const r=ARS_ROLES.find(x=>x.id===o.role);
  if(!r||!r.outputs.includes(o.output))return result('blocked','role-output-mismatch');
  if(r.id==='evaluation'&&(o.implementerId===null||o.implementerId===o.principalId))return result('blocked','independence-required');
  return result('reference-eligible','role-output-match');
 }catch{return result('blocked','invalid-input');}
}

// Offline task-context qualification. Context must originate from the trusted
// controller, never from a proposal. This does not authenticate that controller.
const contextFields=['role','repository','planSha','taskId','principalId','implementerId','state'];
const ownRecord=(input,keys)=>{
 if(!input||typeof input!=='object')throw Error('Invalid record');
 const d=Object.getOwnPropertyDescriptors(input);
 if(Reflect.ownKeys(d).length!==keys.length||!keys.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],'value')))throw Error('Invalid record');
 return Object.fromEntries(keys.map(k=>[k,d[k].value]));
};
export function qualifyRoleProposal(input,trustedContext){
 const blocked=reason=>({state:'blocked',reason,referenceOnly:true,dispatchAuthorized:false,writeAuthorized:false,mergeAuthorized:false,spendAuthorized:false});
 try{
  const proposal=ownRecord(input,fields),context=ownRecord(trustedContext,contextFields);
  const classification=classifyRoleProposal(proposal);
  if(classification.state!=='reference-eligible')return classification;
  if(context.state!=='assigned')return blocked('task-unavailable');
  if(!contextFields.filter(k=>k!=='state').every(k=>context[k]===proposal[k]))return blocked('trusted-context-mismatch');
  return {...classification,reason:'trusted-context-match'};
 }catch{return blocked('invalid-context');}
}
