import test from 'node:test';
import assert from 'node:assert/strict';
import {assessCloudCost} from '../worker/src/cloud-cost.js';
const repository='owner/repo',now=1000000;
function fixture(){
 const common={repository,observedAt:now,validUntil:now+60000};
 return {repository,now,oci:{...common,accountMode:'always_free',paidUpgrade:false,trialCreditsRequired:false,homeRegion:'eu-stockholm-1',region:'eu-stockholm-1',domain:'AD-1',accountWideInventoryComplete:true,exclusiveAllocationVerified:true,shape:'VM.Standard.A1.Flex',ocpus:2,memoryGB:12,bootGB:50,bootVpuPerGB:10,remainingOcpuHours:1500,remainingMemoryGBHours:9000,remainingBlockGB:200,storagePerformanceIncluded:true,networkIncluded:true,agentsIncluded:true,resourceManagerIncluded:true,publicIP:false,paidFallback:false},cloudflare:{...common,plan:'workers_free',sqliteIncluded:true,paidFallback:false,sharedUsageAccounted:true,hardLimitsVerified:true,usage:Object.fromEntries(['workerRequests','doRequests','durationGBSeconds','rowsRead','rowsWritten','storageBytes'].map(k=>[k,{remaining:100,reserved:10}]))}};
}
test('synthetic complete evidence matches reference but never authorizes or verifies actual cost',()=>{
 const s=assessCloudCost(fixture());assert.equal(s.state,'reference_match');assert.deepEqual(s.blockers,[]);
 for(const k of ['costVerified','sourceAuthenticated','provisioningAuthorized'])assert.equal(s[k],false);
 assert.equal(s.actualCost,null);
});
test('absent, expired, future or wrong repository evidence blocks',()=>{
 for(const patch of [{},{repository:'other/repo'},{observedAt:now-300001},{validUntil:now},{observedAt:now+1}]){
  const f=fixture();f.oci=patch;assert.equal(assessCloudCost(f).state,'blocked');
 }
 assert.equal(assessCloudCost().state,'blocked');
});
test('paid, trial-credit dependent, foreign region or unknown inventory blocks',()=>{
 for(const patch of [{paidUpgrade:true},{trialCreditsRequired:true},{accountMode:'free_trial'},{region:'eu-frankfurt-1'},{accountWideInventoryComplete:false},{exclusiveAllocationVerified:false}]){
  const f=fixture();Object.assign(f.oci,patch);assert.equal(assessCloudCost(f).state,'blocked');
 }
});
test('compute, storage and ancillary cost headroom must all be explicit',()=>{
 for(const patch of [{remainingOcpuHours:1487},{remainingMemoryGBHours:8927},{remainingBlockGB:49},{bootVpuPerGB:undefined},{networkIncluded:false},{publicIP:true},{agentsIncluded:undefined}]){
  const f=fixture();Object.assign(f.oci,patch);assert.equal(assessCloudCost(f).state,'blocked');
 }
});
test('Cloudflare shared usage and every reserved dimension must be known',()=>{
 for(const metric of Object.keys(fixture().cloudflare.usage)){
  const f=fixture();f.cloudflare.usage[metric]={remaining:9,reserved:10};assert.equal(assessCloudCost(f).state,'blocked');
  f.cloudflare.usage[metric]={remaining:100,reserved:0};assert.equal(assessCloudCost(f).state,'blocked');
 }
 const f=fixture();f.cloudflare.plan='workers_paid';assert.equal(assessCloudCost(f).state,'blocked');
});

test('missing or malformed evidence returns blocked without throwing',()=>{
 for(const input of [{},{now},{repository,now},{repository,now,oci:null,cloudflare:null},{repository,now,oci:[],cloudflare:42},{oci:{},cloudflare:{}}]){
  const s=assessCloudCost(input);assert.equal(s.state,'blocked');assert.ok(s.blockers.includes('oci_evidence_missing_or_stale'));assert.ok(s.blockers.includes('cloudflare_evidence_missing_or_stale'));assert.equal(s.provisioningAuthorized,false);
 }
});
