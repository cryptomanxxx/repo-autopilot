import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localCloudConfig} from '../worker/src/cloud-local-config.js';
import {ociReadPreflight} from '../worker/src/oci-read-preflight.js';
const config=JSON.parse(readFileSync(new URL('../worker/wrangler.jsonc',import.meta.url),'utf8').replace(/^\s*\/\/.*$/gm,''));
test('production pins match operator configuration without adding credentials or authority',()=>{
 assert.deepEqual(Object.fromEntries(Object.entries(config.vars).filter(([k])=>k.startsWith('OCI_'))),{
  OCI_READ_REGION:'eu-stockholm-1',OCI_READ_REPOSITORY:'cryptomanxxx/repo-autopilot',OCI_READ_STACK_NAME:'debatt-ai-research-01'});
 const status=ociReadPreflight(config.vars,'cryptomanxxx/repo-autopilot');
 assert.equal(status.readAuthorized,false);assert.equal(status.provisioningAuthorized,false);
 assert.equal(status.blockers.length,9);
 assert.equal(config.durable_objects.bindings.length,1);
});
test('local test configuration does not inherit production OCI pins',()=>{
 assert.equal(Object.keys(localCloudConfig(config).vars).some(k=>k.startsWith('OCI_')),false);
});
