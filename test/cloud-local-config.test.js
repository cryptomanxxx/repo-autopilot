import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localCloudConfig} from '../worker/src/cloud-local-config.js';
const base=()=>JSON.parse(readFileSync(new URL('../worker/wrangler.jsonc',import.meta.url),'utf8').replace(/^\s*\/\/.*$/gm,''));
test('local config isolates reference namespace without changing production',()=>{
 const b=base(),before=structuredClone(b),c=localCloudConfig(b);
 assert.deepEqual(b,before);assert.equal(c.name,'repo-autopilot-cloud-local');assert.equal(c.workers_dev,false);
 assert.deepEqual(c.durable_objects.bindings,[{name:'CHAT',class_name:'ChatStore'},{name:'CLOUD_REFERENCE',class_name:'CloudReference'}]);
 assert.deepEqual(c.migrations,[{tag:'v1',new_sqlite_classes:['ChatStore','CloudReference']}]);
 assert.equal(b.durable_objects.bindings.length,1);
});
test('local config never copies account, routes, services, credentials or production variables',()=>{
 const c=localCloudConfig({...base(),account_id:'secret',routes:['secret'],services:[{service:'secret'}],vars:{secret:'secret'},ai:{binding:'secret'}});
 assert.doesNotMatch(JSON.stringify(c),/secret/);assert.equal(c.preview_urls,false);assert.equal(c.vars.REPOSITORY,'local/fixture');
});
test('unexpected base migrations or namespace layout fail closed',()=>{
 for(const b of [{...base(),name:'other'},{...base(),migrations:[]},{...base(),durable_objects:{bindings:[]}}])assert.throws(()=>localCloudConfig(b));
});
