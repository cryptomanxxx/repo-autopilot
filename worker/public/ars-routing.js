import {qualifyAgentMessage} from './ars-messages.js';

// Recipients are reference role inboxes, not authenticated agent instances.
// All routes carry proposals for review, never tasks or executable commands.
export const ARS_ROUTES=Object.freeze({
 'forum-proposal':Object.freeze(['planning']),
 'plan-proposal':Object.freeze(['implementation','evaluation']),
 'implementation-proposal':Object.freeze(['evaluation']),
 'evaluation-report':Object.freeze(['planning']),
 'plan-feedback':Object.freeze(['planning']),
 'defect-report':Object.freeze(['planning'])
});
const authority=()=>({referenceOnly:true,authenticated:false,deliveryAuthorized:false,dispatchAuthorized:false,writeAuthorized:false,mergeAuthorized:false,spendAuthorized:false});
const blocked=reason=>({...authority(),state:'blocked',reason});
const fields=['role','repository','planSha','taskId'];
// Recipient scope must be supplied separately by the reference controller.
// Exact task/revision matching is deliberately conservative; cross-task
// handoffs require a later reviewed mapping, not sender-selected scope.
export function previewMessageRoute(input,senderContext,recipientContext){
 try{
  const result=qualifyAgentMessage(input,senderContext);
  if(result.state!=='reference-qualified')return blocked(result.reason);
  const m=result.message;
  if(!recipientContext||typeof recipientContext!=='object')return blocked('invalid-recipient-context');
  const d=Object.getOwnPropertyDescriptors(recipientContext);
  if(Reflect.ownKeys(d).length!==fields.length||!fields.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],'value')))return blocked('invalid-recipient-context');
  const target=Object.fromEntries(fields.map(k=>[k,d[k].value]));
  if(!ARS_ROUTES[m.output]?.includes(target.role))return blocked('route-not-allowed');
  if(target.repository!==m.repository||target.planSha!==m.planSha||target.taskId!==m.taskId)return blocked('recipient-scope-mismatch');
  return {...authority(),state:'reference-routed',recipient:Object.freeze(target),message:m};
 }catch{return blocked('invalid-route');}
}
