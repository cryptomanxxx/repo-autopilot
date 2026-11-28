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
   const preflight=value.ociConnection;
   const pending=preflight?.state==='blocked'&&preflight.readAuthorized===false&&preflight.provisioningAuthorized===false&&preflight.costVerified===false&&preflight.repository===value.repository&&Array.isArray(preflight.blockers)&&preflight.blockers.every(x=>typeof x==='string'&&/^[a-z_]{1,80}$/.test(x))?preflight.blockers.length:null;
   const key=value.ociKey;
   const diagnostics={scope_not_qualified:'scope not qualified',secret_missing:'secret missing',pem_format_invalid:'PEM format invalid',private_import_failed:'private key import failed',rsa_size_unsupported:'RSA size unsupported',public_der_failed:'public key derivation failed',fingerprint_digest_failed:'fingerprint calculation failed',fingerprint_mismatch:'fingerprint mismatch',public_import_failed:'public key import failed',signature_failed:'signature verification failed'};
   const diagnostic=key?.state==='blocked'&&key.keyMatched===false&&key.readAuthorized===false&&key.provisioningAuthorized===false&&Object.hasOwn(diagnostics,key.diagnostic)?diagnostics[key.diagnostic]:'diagnostic unavailable';
   const matched=key?.state==='local_key_match'&&key.keyMatched===true&&key.readAuthorized===false&&key.provisioningAuthorized===false;
   output.textContent='Server reference: '+value.state+count+' · OCI read: blocked'+(pending===null?' (preflight unavailable)':' ('+pending+' outstanding checks)')+' · API signing key: '+(matched?'local fingerprint match':'not qualified ('+diagnostic+')')+' · Cost and quota evidence required (OCI and Cloudflare) · Live installation disabled; actual cost unknown.';
  }catch{if(current())output.textContent='Server reference unavailable. Live installation disabled.';}
  finally{if(current())button.disabled=false;}
 };
 clear();
}
