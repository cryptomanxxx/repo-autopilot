import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {inspectOciConnection} from '../worker/src/oci-connection-status.js';
const repository='local/fixture';
const env={OCI_READ_REPOSITORY:repository,OCI_READ_REGION:'eu-stockholm-1',OCI_READ_STACK_ID:'ocid1.ormstack.oc1.eu-stockholm-1.synthetic',OCI_READ_TENANCY_ID:'ocid1.tenancy.oc1..synthetic',OCI_READ_USER_ID:'ocid1.user.oc1..synthetic',OCI_READ_COMPARTMENT_ID:'ocid1.tenancy.oc1..synthetic',OCI_READ_STACK_NAME:'debatt-ai-research-01',OCI_READ_FINGERPRINT:'00:'.repeat(15)+'00'};
test('missing key and asserted authority never remove blockers',async()=>{
 const status=await inspectOciConnection({...env,keyMatched:true,costVerified:true,readAuthorized:true},repository);
 assert.equal(status.ociConnection.blockers.length,4);
 assert.equal(status.ociKey.diagnostic,'secret_missing');
 assert.equal(status.ociConnection.readAuthorized,false);
 assert.equal(status.ociCostEvidence.costVerified,false);
 assert.equal(status.ociCostEvidence.actualCost,null);
});
test('foreign repository remains blocked',async()=>{
 const status=await inspectOciConnection(env,'other/repo');
 assert.ok(status.ociConnection.blockers.includes('repository_not_pinned'));
 assert.equal(status.ociKey.diagnostic,'scope_not_qualified');
 assert.equal(status.ociConnection.provisioningAuthorized,false);
});
