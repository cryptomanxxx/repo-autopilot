import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectTerraformPlan} from '../worker/src/oci-plan.js';
const now=Date.UTC(2026,10,28,12);
const source={repository:'owner/repo',stackId:'ocid1.ormstack.oc1.eu-stockholm-1.synthetic',planJobId:'ocid1.ormjob.oc1.eu-stockholm-1.synthetic',operation:'PLAN',lifecycleState:'SUCCEEDED',retrievedAt:now};
const types=['oci_core_default_route_table','oci_core_instance','oci_core_internet_gateway','oci_core_subnet','oci_core_vcn'];
function fixture(){
 const configuration={root_module:{resources:[]}};
 const instance={display_name:'debatt-ai-research-01',shape:'VM.Standard.A1.Flex',shape_config:[{ocpus:2,memory_in_gbs:12}],is_pv_encryption_in_transit_enabled:true,instance_options:[{are_legacy_imds_endpoints_disabled:true}],create_vnic_details:[{assign_public_ip:'false',assign_ipv6ip:false,subnet_id:'synthetic-subnet'}],source_details:[{source_type:'image',source_id:'synthetic-image',boot_volume_size_in_gbs:50,boot_volume_vpus_per_gb:10}]};
 const resource_changes=types.map(type=>{const create=type==='oci_core_instance',after=create?instance:{id:'synthetic-'+type};return {address:type+'.generated_'+type,mode:'managed',type,name:'generated_'+type,provider_name:'registry.terraform.io/oracle/oci',change:{actions:[create?'create':'no-op'],before:create?null:structuredClone(after),after,after_unknown:{}}};});
 const plan={format_version:'1.2',terraform_version:'1.5.7',timestamp:new Date(now-1000).toISOString(),configuration,resource_changes};
 const expected={repository:source.repository,stackId:source.stackId,configuration:structuredClone(configuration),afterByAddress:Object.fromEntries(resource_changes.map(r=>[r.address,structuredClone(r.change.after)]))};
 return {plan,expected};
}
const encode=p=>new TextEncoder().encode(JSON.stringify(p));
const run=(mutate=()=>{},src=source)=>{const {plan,expected}=fixture();mutate(plan,expected);return inspectTerraformPlan(encode(plan),{expected,source:src,now});};
const instance=p=>p.resource_changes[1].change;
test('exact synthetic reviewed snapshot yields non-authorizing match and digest',async()=>{const r=await run();assert.equal(r.state,'structural_match');assert.equal(r.created,1);assert.equal(r.unchanged,4);assert.match(r.planSha256,/^[a-f0-9]{64}$/);assert.equal(r.provisioningAuthorized,false);assert.equal(r.costVerified,false);assert.equal(r.sourceAuthenticated,false);});
test('extra missing or duplicated resource blocks',async()=>{for(const mutate of [p=>p.resource_changes.push(p.resource_changes[0]),p=>p.resource_changes.pop(),p=>p.resource_changes[0]=p.resource_changes[1]])assert.equal((await run(mutate)).state,'blocked');});
test('update replace delete and drift block',async()=>{for(const actions of [['update'],['delete'],['delete','create']])assert.equal((await run(p=>p.resource_changes[0].change.actions=actions)).state,'blocked');assert.equal((await run(p=>p.resource_drift=[{}])).state,'blocked');});
test('wrong shape memory public IP or encryption blocks',async()=>{for(const mutate of [a=>a.shape='VM.Standard.E4.Flex',a=>a.shape_config[0].memory_in_gbs=24,a=>a.create_vnic_details[0].assign_public_ip=true,a=>a.is_pv_encryption_in_transit_enabled=false])assert.equal((await run(p=>mutate(instance(p).after))).reason,'instance_policy');});
test('unknown boot default or any unresolved field blocks despite matching structure',async()=>{const r=await run(p=>{delete instance(p).after.source_details[0].boot_volume_size_in_gbs;instance(p).after_unknown={source_details:[{boot_volume_size_in_gbs:true}]};});assert.equal(r.reason,'unknown_values');assert.equal(r.structureMatched,true);assert.equal((await run(p=>instance(p).after.source_details[0].boot_volume_vpus_per_gb=120)).reason,'boot_volume_policy');});
test('changed network values, image or configuration block',async()=>{assert.equal((await run(p=>p.resource_changes[0].change.after.id='other')).reason,'unexpected_values');assert.equal((await run(p=>instance(p).after.source_details[0].source_id='other')).reason,'snapshot_mismatch');assert.equal((await run(p=>p.configuration.root_module.resources.push({}))).reason,'configuration_mismatch');});
test('source scope stale timestamp unsupported version and outputs block',async()=>{assert.equal((await run(()=>{},{...source,stackId:'other'})).reason,'source_scope');assert.equal((await run(p=>p.timestamp=new Date(now-1800001).toISOString())).reason,'stale_plan');assert.equal((await run(p=>p.terraform_version='1.8.0')).reason,'unsupported_plan');assert.equal((await run(p=>p.output_changes={secret:{}})).reason,'unexpected_outputs');});
test('duplicate JSON keys and malformed oversized input block',async()=>{const {plan,expected}=fixture();const opts={expected,source,now};const text=JSON.stringify(plan).replace('"format_version":"1.2"','"format_version":"1.2","format_version":"1.2"');assert.equal((await inspectTerraformPlan(new TextEncoder().encode(text),opts)).reason,'invalid_plan');assert.equal((await inspectTerraformPlan(new Uint8Array(1048577),opts)).reason,'invalid_bytes');assert.equal((await inspectTerraformPlan(new Uint8Array([255]),opts)).reason,'invalid_plan');});

const computedPolicy={providerVersion:'9.15.0',schemaBlob:'06b4d03447266e17f8118ba995827cea9c3c7291',fields:['time_created','boot_volume_id']};
test('two reviewed computed-only scalar fields can remain deferred without granting authority',async()=>{
 const result=await run((p,e)=>{e.computedPolicy=structuredClone(computedPolicy);instance(p).after_unknown={time_created:true,boot_volume_id:true};});
 assert.equal(result.state,'structural_match');assert.equal(result.deferredComputed,2);assert.equal(result.provisioningAuthorized,false);assert.equal(result.costVerified,false);assert.equal(result.sourceAuthenticated,false);
});
test('computed-only policy requires explicit field, version and schema binding',async()=>{
 for(const policy of [undefined,{...computedPolicy,providerVersion:'latest'},{...computedPolicy,schemaBlob:'wrong'},{...computedPolicy,fields:[]}]){
  assert.equal((await run((p,e)=>{e.computedPolicy=policy;instance(p).after_unknown={time_created:true};})).reason,'unknown_values');
 }
});
test('arbitrary or optional computed fields cannot be allowlisted by caller',async()=>{
 for(const field of ['id','state','public_ip','agent_config','source_details','shape_config','licensing_configs','metadata']){
  assert.equal((await run((p,e)=>{e.computedPolicy={...computedPolicy,fields:[field]};instance(p).after_unknown={[field]:true};})).reason,'unknown_values');
 }
});
test('network unknowns and non-scalar exceptions fail closed',async()=>{
 for(const mutate of [p=>p.resource_changes[0].change.after_unknown={time_created:true},p=>instance(p).after_unknown={time_created:[true]},p=>instance(p).after_unknown=true,p=>instance(p).after_unknown={boot_volume_id:null}]){
  assert.equal((await run((p,e)=>{e.computedPolicy=computedPolicy;mutate(p);})).reason,'unknown_values');
 }
});
test('computed unknown cannot contradict a concrete after value or bypass snapshot',async()=>{
 assert.equal((await run((p,e)=>{e.computedPolicy=computedPolicy;instance(p).after_unknown={boot_volume_id:true};instance(p).after.boot_volume_id='existing';e.afterByAddress[p.resource_changes[1].address].boot_volume_id='existing';})).reason,'unknown_values');
 assert.equal((await run((p,e)=>{e.computedPolicy=computedPolicy;instance(p).after_unknown={time_created:true};instance(p).after.time_created=null;})).reason,'snapshot_mismatch');
});
test('known boot volume policy still required with deferred computed fields',async()=>{
 assert.equal((await run((p,e)=>{e.computedPolicy=computedPolicy;instance(p).after_unknown={time_created:true,source_details:[{boot_volume_size_in_gbs:true}]};})).reason,'unknown_values');
 assert.equal((await run((p,e)=>{e.computedPolicy=computedPolicy;instance(p).after_unknown={time_created:true};instance(p).after.source_details[0].boot_volume_size_in_gbs=200;})).reason,'boot_volume_policy');
});
