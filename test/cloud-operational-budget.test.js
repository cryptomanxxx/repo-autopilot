import test from 'node:test';
import assert from 'node:assert/strict';
import {CLOUD_RUN_CAPS,reserveCloudReferenceBudget as reserve} from '../worker/src/cloud-operational-budget.js';
const repository='owner/repo',now=1000000;
const vector=n=>Object.fromEntries(Object.keys(CLOUD_RUN_CAPS).map(k=>[k,n]));
function fixture(){
 const common={repository,observedAt:now,validUntil:now+60000};
 return {spent:vector(0),charge:vector(1),evidence:{repository,now,oci:{...common,accountMode:'always_free',paidUpgrade:false,trialCreditsRequired:false,homeRegion:'eu-stockholm-1',region:'eu-stockholm-1',domain:'AD-1',accountWideInventoryComplete:true,exclusiveAllocationVerified:true,shape:'VM.Standard.A1.Flex',ocpus:2,memoryGB:12,bootGB:50,bootVpuPerGB:10,remainingOcpuHours:1500,remainingMemoryGBHours:9000,remainingBlockGB:200,storagePerformanceIncluded:true,networkIncluded:true,agentsIncluded:true,resourceManagerIncluded:true,publicIP:false,paidFallback:false},cloudflare:{...common,plan:'workers_free',sqliteIncluded:true,paidFallback:false,sharedUsageAccounted:true,hardLimitsVerified:true,usage:Object.fromEntries(Object.keys(CLOUD_RUN_CAPS).map(k=>[k,{remaining:100,reserved:10}]))}}};
}
test('reference reservation accumulates without granting authority or mutating inputs',()=>{
 const f=fixture(),r=reserve(f);assert.equal(r.state,'reference_reserved');assert.deepEqual(r.spent,vector(1));assert.deepEqual(f.spent,vector(0));
 for(const k of ['costVerified','sourceAuthenticated','dispatchAuthorized','provisioningAuthorized'])assert.equal(r[k],false);
 assert.deepEqual(reserve({...f,spent:r.spent}).spent,vector(2));
});
test('all dimensions independently block at exhaustion without partial reservation',()=>{
 for(const k of Object.keys(CLOUD_RUN_CAPS)){const f=fixture();f.spent[k]=10;const r=reserve(f);assert.equal(r.state,'blocked');assert.equal(r.spent,null);}
});
test('reference caps cannot be expanded by evidence',()=>{
 for(const k of Object.keys(CLOUD_RUN_CAPS)){const f=fixture();f.evidence.cloudflare.usage[k]={remaining:CLOUD_RUN_CAPS[k]+1,reserved:CLOUD_RUN_CAPS[k]+1};assert.equal(reserve(f).state,'blocked');}
});
test('stale or paid evidence blocks',()=>{
 const f=fixture();f.evidence.now+=60000;assert.equal(reserve(f).state,'blocked');
 const g=fixture();g.evidence.cloudflare.plan='workers_paid';assert.equal(reserve(g).state,'blocked');
});
test('malformed or zero charge vectors block',()=>{
 for(const charge of [null,{},vector(0),vector(-1),vector(0.5),{...vector(1),extra:1}])assert.equal(reserve({...fixture(),charge}).state,'blocked');
 assert.equal(reserve().state,'blocked');
});
