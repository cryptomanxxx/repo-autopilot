// Owner-only server status composition. No client evidence or live permit.
import {ociReadPreflight} from './oci-read-preflight.js';
import {qualifyWorkerKey} from './oci-worker-key.js';
export async function inspectOciConnection(env,repository){
 const preflight=ociReadPreflight(env,repository);
 const ociKey=await qualifyWorkerKey(env,repository);
 const matched=ociKey.state==='local_key_match'&&ociKey.keyMatched===true&&ociKey.diagnostic==='matched'&&ociKey.readAuthorized===false&&ociKey.provisioningAuthorized===false;
 const blockers=matched?preflight.blockers.filter(code=>code!=='signing_key_qualification_required'):preflight.blockers;
 return {ociKey,ociConnection:{...preflight,blockers},ociCostEvidence:{state:'required',additionalBudgetSEK:0,actualCost:null,costVerified:false,sourceAuthenticated:false,provisioningAuthorized:false,required:['oci_account_mode','oci_compute_and_storage_headroom','oci_ancillary_costs','cloudflare_plan_and_shared_usage','cloudflare_hard_limits']}};
}
