// Manual read only; no polling or browser-provided authority.
let clear=()=>{};
export function clearCloudStatus(){clear();}
export function initCloudStatus({api,repository,isActive}){
 const button=document.getElementById('cloud-status-refresh'),output=document.getElementById('cloud-server-status');
 let generation=0;
 clear=()=>{generation++;button.disabled=!isActive()||!repository();output.textContent='Server status not loaded. Live installation disabled.';};
 button.onclick=async()=>{
  if(!isActive()||!repository()||button.disabled)return;
  const scope=repository(),id=++generation;
  button.disabled=true;output.textContent='Reading server reference status…';
  const current=()=>id===generation&&isActive()&&repository()===scope;
  try{
   const value=await api('/api/cloud/status?repo='+encodeURIComponent(scope));
   if(!current())return;
   if(value?.repository?.toLowerCase()!==scope.toLowerCase()||value.mode!=='offline_reference'||value.liveAuthorized!==false||value.costVerified!==false||!['not_configured','unavailable','idle','waiting','plan_ready','intent','reconcile_required','job_pending','succeeded','stopped','blocked','exhausted'].includes(value.state))throw Error('Invalid status');
   const count=Number.isInteger(value.attempts)&&Number.isInteger(value.maxAttempts)?' · Attempts '+value.attempts+'/'+value.maxAttempts:'';
   output.textContent='Server reference: '+value.state+count+' · Live installation disabled; actual cost unknown.';
  }catch{if(current())output.textContent='Server reference unavailable. Live installation disabled.';}
  finally{if(current())button.disabled=false;}
 };
 clear();
}
