// Offline evidence qualification only. No permit issuer, provider calls or live authority.
// Caller-supplied evidence is not authenticated by this module.
const FRESH=5*60*1000;
const time=n=>Number.isSafeInteger(n)&&n>=0;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const scopeOk=s=>typeof s==='string'&&/^[\w.-]+\/[\w.-]+$/.test(s);
export function assessCloudCost({repository,oci,cloudflare,now}={}){
 const blockers=[];
 const need=(ok,code)=>{if(!ok)blockers.push(code);};
 const fresh=e=>e!==null&&typeof e==='object'&&!Array.isArray(e)&&scopeOk(repository)&&time(now)&&e.repository===repository&&time(e.observedAt)&&e.observedAt<=now&&now-e.observedAt<=FRESH&&time(e.validUntil)&&e.validUntil>now&&e.validUntil-e.observedAt<=FRESH;
 need(scopeOk(repository)&&time(now),'invalid_scope_or_clock');
 need(fresh(oci),'oci_evidence_missing_or_stale');
 need(fresh(cloudflare),'cloudflare_evidence_missing_or_stale');
 need(oci?.accountMode==='always_free'&&oci?.paidUpgrade===false&&oci?.trialCreditsRequired===false,'oci_account_not_qualified');
 need(oci?.homeRegion==='eu-stockholm-1'&&oci?.region==='eu-stockholm-1'&&oci?.domain==='AD-1','oci_region_not_qualified');
 need(oci?.accountWideInventoryComplete===true&&oci?.exclusiveAllocationVerified===true,'oci_inventory_or_allocation_unverified');
 need(oci?.shape==='VM.Standard.A1.Flex'&&oci?.ocpus===2&&oci?.memoryGB===12&&oci?.bootGB===50&&oci?.bootVpuPerGB===10,'oci_configuration_unqualified');
 need(count(oci?.remainingOcpuHours)&&oci.remainingOcpuHours>=1488&&oci.remainingOcpuHours<=1500&&count(oci?.remainingMemoryGBHours)&&oci.remainingMemoryGBHours>=8928&&oci.remainingMemoryGBHours<=9000,'oci_monthly_compute_headroom');
 need(count(oci?.remainingBlockGB)&&oci.remainingBlockGB>=50&&oci.remainingBlockGB<=200,'oci_storage_headroom');
 need(oci?.storagePerformanceIncluded===true&&oci?.networkIncluded===true&&oci?.agentsIncluded===true&&oci?.resourceManagerIncluded===true&&oci?.publicIP===false&&oci?.paidFallback===false,'oci_ancillary_costs_unverified');
 need(cloudflare?.plan==='workers_free'&&cloudflare?.sqliteIncluded===true&&cloudflare?.paidFallback===false,'cloudflare_plan_unqualified');
 // Required usage envelopes must be independently measured, including shared consumption.
 for(const metric of ['workerRequests','doRequests','durationGBSeconds','rowsRead','rowsWritten','storageBytes']){
  const v=cloudflare?.usage?.[metric];
  need(count(v?.remaining)&&count(v?.reserved)&&v.reserved>0&&v.remaining>=v.reserved,'cloudflare_headroom_'+metric);
 }
 need(cloudflare?.sharedUsageAccounted===true&&cloudflare?.hardLimitsVerified===true,'cloudflare_shared_usage_unverified');
 return {state:blockers.length?'blocked':'reference_match',blockers,repository,additionalBudgetSEK:0,actualCost:null,costVerified:false,sourceAuthenticated:false,provisioningAuthorized:false};
}
