// Offline structural and value inspection; never an Apply authorization.
// Expected snapshots are independently reviewed server-side inputs, not derived from candidate JSON.
const types=['oci_core_default_route_table','oci_core_instance','oci_core_internet_gateway','oci_core_subnet','oci_core_vcn'];
const instanceAddress='oci_core_instance.generated_oci_core_instance';
const addresses=types.map(t=>t+'.generated_'+t);
const provider='registry.terraform.io/oracle/oci';
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const own=(o,k)=>Object.hasOwn(o,k);
function equal(a,b,depth=0){
 if(depth>40)return false;
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i],depth+1));
 return record(a)&&record(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>own(b,k)&&equal(a[k],b[k],depth+1));
}
function hasUnknown(v,depth=0){
 if(depth>40)return true;
 if(v===false)return false;
 if(Array.isArray(v))return v.some(x=>hasUnknown(x,depth+1));
 if(record(v))return Object.values(v).some(x=>hasUnknown(x,depth+1));
 return true;
}
// Source-reviewed computed-only scalar attributes in OCI v9.15.0.
// No implicit ID exception, nested wildcard or caller-supplied arbitrary allowlist.
const reviewedSchema='06b4d03447266e17f8118ba995827cea9c3c7291';
const computedOnly=new Set(['time_created','boot_volume_id']);
function classifyUnknown(changes,expected){
 let deferred=0;
 for(const [address,ch] of changes){
  const mask=ch.after_unknown;
  if(!own(ch,'after_unknown')||!record(mask))return null;
  for(const [field,value] of Object.entries(mask)){
   if(!hasUnknown(value))continue;
   if(address!==instanceAddress||value!==true||!computedOnly.has(field)||expected.computedPolicy?.providerVersion!=='9.15.0'||expected.computedPolicy?.schemaBlob!==reviewedSchema||!Array.isArray(expected.computedPolicy?.fields)||!expected.computedPolicy.fields.includes(field)||own(ch.after,field)&&ch.after[field]!==null)return null;
   deferred++;
  }
 }
 return deferred;
}
const one=v=>Array.isArray(v)&&v.length===1&&record(v[0])?v[0]:null;
// JSON.parse alone silently accepts duplicate keys. Reject them before inspecting.
function parseUnique(bytes){
 const s=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 let i=0;
 const ws=()=>{while(i<s.length&&/[ \t\r\n]/.test(s[i]))i++;};
 function str(){
  const start=i++;while(i<s.length){const c=s[i++];if(c==='\\')i++;else if(c==='"')return JSON.parse(s.slice(start,i));}
  throw Error('string');
 }
 function val(depth){
  if(depth>40)throw Error('depth');ws();
  if(s[i]==='{'){i++;ws();const keys=new Set();if(s[i]==='}'){i++;return;}
   while(true){ws();if(s[i]!=='"')throw Error('key');const k=str();if(keys.has(k))throw Error('duplicate');keys.add(k);ws();if(s[i++]!==':')throw Error('colon');val(depth+1);ws();const c=s[i++];if(c==='}')return;if(c!==',')throw Error('comma');}}
  if(s[i]==='['){i++;ws();if(s[i]===']'){i++;return;}while(true){val(depth+1);ws();const c=s[i++];if(c===']')return;if(c!==',')throw Error('comma');}}
  if(s[i]==='"'){str();return;}
  const start=i;while(i<s.length&&!/[\s,}\]]/.test(s[i]))i++;if(i===start)throw Error('value');JSON.parse(s.slice(start,i));
 }
 val(0);ws();if(i!==s.length)throw Error('trailing');return JSON.parse(s);
}
function blocked(reason,structureMatched=false){return {state:'blocked',reason,structureMatched,provisioningAuthorized:false,costVerified:false};}
export async function inspectTerraformPlan(bytes,{expected,source,now}={}){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>1048576)return blocked('invalid_bytes');
 // Copy before asynchronous hashing to avoid mutable candidate bytes.
 const input=bytes.slice();
 try{
  if(!record(expected)||!record(source)||!Number.isSafeInteger(now)||!Number.isSafeInteger(source.retrievedAt)||source.retrievedAt>now||now-source.retrievedAt>300000||typeof expected.repository!=='string'||!/^([\w.-]+)\/([\w.-]+)$/.test(expected.repository)||source.repository!==expected.repository||typeof expected.stackId!=='string'||!/^ocid1\.ormstack\.oc1\.eu-stockholm-1\.[a-z0-9]+$/.test(expected.stackId)||source.stackId!==expected.stackId||typeof source.planJobId!=='string'||!/^ocid1\.ormjob\.oc1\.eu-stockholm-1\.[a-z0-9]+$/.test(source.planJobId)||source.operation!=='PLAN'||source.lifecycleState!=='SUCCEEDED')return blocked('source_scope');
  const plan=parseUnique(input);
  if(!record(plan)||plan.format_version!=='1.2'||plan.terraform_version!=='1.5.7'||plan.errored===true||plan.applyable===false||plan.complete===false)return blocked('unsupported_plan');
  const generated=Date.parse(plan.timestamp);
  if(typeof plan.timestamp!=='string'||!Number.isFinite(generated)||generated>source.retrievedAt||now-generated>1800000)return blocked('stale_plan');
  for(const k of ['resource_drift','deferred_changes','action_invocations'])if(own(plan,k)&&(!Array.isArray(plan[k])||plan[k].length))return blocked('unexpected_operations');
  if(own(plan,'output_changes')&&(!record(plan.output_changes)||Object.keys(plan.output_changes).length))return blocked('unexpected_outputs');
  if(own(plan,'checks')&&(!Array.isArray(plan.checks)||plan.checks.length))return blocked('unverified_checks');
  const changes=plan.resource_changes;
  if(!Array.isArray(changes)||changes.length!==5)return blocked('resource_count');
  const byAddress=new Map();
  for(const row of changes){
   if(!record(row)||!addresses.includes(row.address)||byAddress.has(row.address)||row.mode!=='managed'||row.type!==row.address.split('.')[0]||row.name!=='generated_'+row.type||row.provider_name!==provider||own(row,'previous_address')||own(row,'deposed')||own(row,'module_address')||own(row,'index')||!record(row.change))return blocked('resource_identity');
   const c=row.change,create=row.address===instanceAddress;
   if(!equal(c.actions,[create?'create':'no-op'])||own(c,'importing')||own(c,'generated_config')||own(c,'replace_paths')&&(!Array.isArray(c.replace_paths)||c.replace_paths.length))return blocked('unexpected_operations');
   if(!record(c.after)||create&&c.before!==null||!create&&(!record(c.before)||!equal(c.before,c.after)))return blocked('unexpected_values');
   byAddress.set(row.address,c);
  }
  const c=byAddress.get(instanceAddress),a=c.after;
  const shape=one(a.shape_config),vnic=one(a.create_vnic_details),src=one(a.source_details),opts=one(a.instance_options);
  if(a.display_name!=='debatt-ai-research-01'||a.shape!=='VM.Standard.A1.Flex'||shape?.ocpus!==2||shape?.memory_in_gbs!==12||a.is_pv_encryption_in_transit_enabled!==true||opts?.are_legacy_imds_endpoints_disabled!==true||!vnic||!['false',false].includes(vnic.assign_public_ip)||vnic.assign_ipv6ip!==false||src?.source_type!=='image')return blocked('instance_policy',true);
  // Computed-only exceptions require explicit reviewed policy; all other unknowns block.
  const deferredComputed=classifyUnknown(byAddress,expected);
  if(deferredComputed===null)return blocked('unknown_values',true);
  if(src.boot_volume_size_in_gbs!==50||src.boot_volume_vpus_per_gb!==10)return blocked('boot_volume_policy',true);
  if(!record(expected.afterByAddress)||Object.keys(expected.afterByAddress).length!==5||addresses.some(addr=>!own(expected.afterByAddress,addr)||!equal(byAddress.get(addr).after,expected.afterByAddress[addr])))return blocked('snapshot_mismatch',true);
  // A full independently reviewed configuration snapshot is also required, not just planned values.
  if(!record(expected.configuration)||!equal(plan.configuration,expected.configuration))return blocked('configuration_mismatch',true);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',input));
  return {state:'structural_match',structureMatched:true,repository:source.repository,planSha256:Array.from(digest,x=>x.toString(16).padStart(2,'0')).join(''),created:1,unchanged:4,deferredComputed,provisioningAuthorized:false,costVerified:false,sourceAuthenticated:false};
 }catch{return blocked('invalid_plan');}
}
