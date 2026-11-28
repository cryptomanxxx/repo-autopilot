import test from 'node:test';
import assert from 'node:assert/strict';
import {ociReadPreflight} from '../worker/src/oci-read-preflight.js';
const repository='owner/repo';
const fixture=()=>({OCI_READ_REPOSITORY:repository,OCI_READ_REGION:'eu-stockholm-1',OCI_READ_STACK_ID:'ocid1.ormstack.oc1.eu-stockholm-1.syntheticstack',OCI_READ_TENANCY_ID:'ocid1.tenancy.oc1..synthetictenancy',OCI_READ_USER_ID:'ocid1.user.oc1..syntheticuser',OCI_READ_COMPARTMENT_ID:'ocid1.compartment.oc1..syntheticcompartment',OCI_READ_FINGERPRINT:Array(16).fill('ab').join(':'),OCI_READ_STACK_NAME:'debatt-ai-research-01'});
test('missing configuration returns sanitized blocked state',()=>{
 const s=ociReadPreflight(undefined,repository);assert.equal(s.state,'blocked');assert.equal(s.blockers.length,12);assert.equal(s.readAuthorized,false);assert.equal(s.costVerified,false);assert.equal(s.provisioningAuthorized,false);
});
test('fully pinned configuration and arbitrary authorization flags cannot enable live reads',()=>{
 const env={...fixture(),OCI_READ_AUTHORIZED:'true',OCI_READ_COST_VERIFIED:'true',OCI_READ_PRIVATE_KEY:'private-key'};
 const s=ociReadPreflight(env,repository);assert.equal(s.blockers.length,4);assert.equal(s.readAuthorized,false);assert.equal(s.provisioningAuthorized,false);assert.doesNotMatch(JSON.stringify(s),/synthetic|private-key|ab:ab/);
});
test('wrong region, repository, root tenancy and stack fail closed',()=>{
 const env={...fixture(),OCI_READ_REGION:'eu-frankfurt-1',OCI_READ_COMPARTMENT_ID:'ocid1.tenancy.oc1..other',OCI_READ_STACK_ID:'ocid1.ormstack.oc1.eu-frankfurt-1.synthetic'};
 const s=ociReadPreflight(env,'other/repo');
 for(const k of ['repository_not_pinned','region_not_pinned','stack_not_pinned','compartment_not_pinned'])assert.ok(s.blockers.includes(k));
});
test('root compartment must exactly equal pinned tenancy',()=>{
 const env=fixture();env.OCI_READ_COMPARTMENT_ID=env.OCI_READ_TENANCY_ID;
 assert.equal(ociReadPreflight(env,repository).blockers.length,4);
});
test('preflight never accesses private signing key',()=>{
 const env=fixture();Object.defineProperty(env,'OCI_READ_PRIVATE_KEY',{get(){throw Error('must not access');}});
 assert.equal(ociReadPreflight(env,repository).state,'blocked');
});
