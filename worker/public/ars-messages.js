import {qualifyRoleProposal} from './ars-roles.js';
export const ARS_MESSAGE_VERSION=1;
export const MAX_MESSAGE_BYTES=4096;
const fields=['version','messageId','provenance','role','output','repository','planSha','taskId','principalId','implementerId','body'];
const proposalFields=['role','output','repository','planSha','taskId','principalId','implementerId'];
const authority=()=>({referenceOnly:true,authenticated:false,dispatchAuthorized:false,writeAuthorized:false,mergeAuthorized:false,spendAuthorized:false});
const blocked=reason=>({...authority(),state:'blocked',reason});
// Only synthetic reference artifacts. The independently supplied task context
// is a fixture, not authenticated identity or permission to deliver a message.
export function qualifyAgentMessage(input,trustedContext){
 try{
  if(!input||typeof input!=='object')return blocked('invalid-envelope');
  const d=Object.getOwnPropertyDescriptors(input);
  if(Reflect.ownKeys(d).length!==fields.length||!fields.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],'value')))return blocked('invalid-envelope');
  const m=Object.fromEntries(fields.map(k=>[k,d[k].value]));
  if(m.version!==ARS_MESSAGE_VERSION||m.provenance!=='synthetic-reference')return blocked('unsupported-version-or-provenance');
  if(typeof m.messageId!=='string'||! /^[A-Za-z0-9_-]{1,80}$/.test(m.messageId))return blocked('invalid-message-id');
  if(typeof m.body!=='string'||m.body.length>MAX_MESSAGE_BYTES||!m.body.trim()||new TextEncoder().encode(m.body).length>MAX_MESSAGE_BYTES)return blocked('invalid-body');
  if(typeof m.repository!=='string'||! /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(m.repository)||m.repository.split('/').some(s=>s==='.'||s==='..'))return blocked('invalid-repository');
  const proposal=Object.fromEntries(proposalFields.map(k=>[k,m[k]]));
  const result=qualifyRoleProposal(proposal,trustedContext);
  if(result.state!=='reference-eligible')return blocked(result.reason);
  return {...authority(),state:'reference-qualified',message:Object.freeze(m)};
 }catch{return blocked('invalid-envelope');}
}
