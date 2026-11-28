// Unconnected server-only adapter. No production permit issuer or route.
const HOST='resourcemanager.eu-stockholm-1.oraclecloud.com';
const stackPattern=/^ocid1\.ormstack\.oc1\.eu-stockholm-1\.[a-z0-9]{1,200}$/;
const tenancyPattern=/^ocid1\.tenancy\.oc1\.\.[a-z0-9]{1,200}$/;
const userPattern=/^ocid1\.user\.oc1\.\.[a-z0-9]{1,200}$/;
const fingerprintPattern=/^(?:[0-9a-f]{2}:){15}[0-9a-f]{2}$/;
const encoder=new TextEncoder();
const safeTime=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
async function signRead({stackId,tenancyId,userId,fingerprint,key,now},host,path){
 if(!stackPattern.test(stackId)||!tenancyPattern.test(tenancyId)||!userPattern.test(userId)||!fingerprintPattern.test(fingerprint)||!safeTime(now))throw new Error('Invalid OCI signing configuration');
 if(key?.type!=='private'||key.algorithm?.name!=='RSASSA-PKCS1-v1_5'||key.algorithm.hash?.name!=='SHA-256'||key.algorithm.modulusLength<2048||!key.usages?.includes('sign'))throw new Error('Invalid signing key');
 const date=new Date(now).toUTCString();
 const canonical='(request-target): get '+path+'\nhost: '+host+'\ndate: '+date;
 const bytes=new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(canonical)));
 const signature=btoa(String.fromCharCode(...bytes));
 const authorization='Signature version="1",keyId="'+tenancyId+'/'+userId+'/'+fingerprint+'",algorithm="rsa-sha256",headers="(request-target) host date",signature="'+signature+'"';
 return {url:'https://'+host+path,headers:{date,authorization,accept:'application/json'}};
}
export async function signStackRead(config){
 if(typeof config?.stackId!=='string'||!stackPattern.test(config.stackId))throw new Error('Invalid stack');
 return signRead(config,HOST,'/20180917/stacks/'+config.stackId);
}
export async function importOciKey(pem){
 if(typeof pem!=='string'||pem.length>16000||!/^-----BEGIN PRIVATE KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PRIVATE KEY-----\s*$/.test(pem))throw new Error('Expected PKCS8 PEM');
 try{
  const raw=Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));
  return await crypto.subtle.importKey('pkcs8',raw,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 }catch{throw new Error('Invalid PKCS8 key');}
}
function permitted(p,config,now){
 return p?.operatorApproved===true&&p?.includedCapacityVerified===true&&p?.noPaidFallback===true&&p.repository===config.repository&&p.stackId===config.stackId&&safeTime(p.expiresAt)&&p.expiresAt>now&&p.expiresAt-now<=300000;
}
async function boundedJson(response){
 if(!response.body)throw new Error('Missing response');
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>65536)throw new Error('Response too large');chunks.push(value);}
  const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
// Only an injected transport is accepted. No implicit live fetch.
export async function readOciStack({config,permit,key,fetchImpl,clock=Date.now}={}){
 const now=clock();
 if(!config||typeof config.repository!=='string'||!/^([\w.-]+)\/([\w.-]+)$/.test(config.repository)||!safeTime(now)||!permitted(permit,config,now)||typeof fetchImpl!=='function')return {state:'blocked'};
 try{
  const request=await signStackRead({...config,key,now});
  const current=clock();if(!safeTime(current)||current<now||!permitted(permit,config,current))return {state:'blocked'};
  const signal=AbortSignal.timeout(10000);
  const response=await fetchImpl(request.url,{method:'GET',headers:request.headers,redirect:'error',signal,cache:'no-store'});
  if(response.status!==200){await response.body?.cancel();return {state:'unavailable'};}
  const data=await boundedJson(response);
  if(data?.id!==config.stackId||data?.displayName!==config.expectedName||!['ACTIVE','CREATING','DELETING','DELETED','FAILED'].includes(data.lifecycleState))return {state:'unverified'};
  return {state:'observed',lifecycleState:data.lifecycleState,repository:config.repository,observedAt:clock(),costVerified:false,provisioningAuthorized:false};
 }catch{return {state:'unavailable'};}
}

const COMPUTE_HOST='iaas.eu-stockholm-1.oraclecloud.com';
const compartmentPattern=/^ocid1\.compartment\.oc1\.\.[a-z0-9]{1,200}$/;
const jobPattern=/^ocid1\.ormjob\.oc1\.eu-stockholm-1\.[a-z0-9]{1,200}$/;
const instancePattern=/^ocid1\.instance\.oc1\.eu-stockholm-1\.[a-z0-9]{1,200}$/;
const activeJobs=new Set(['ACCEPTED','IN_PROGRESS','CANCELING']);
const terminalJobs=new Set(['SUCCEEDED','FAILED','CANCELED']);
const instanceStates=new Set(['MOVING','PROVISIONING','RUNNING','STARTING','STOPPING','STOPPED','CREATING_IMAGE','TERMINATING','TERMINATED']);
const isId=(value,pattern)=>typeof value==='string'&&pattern.test(value);
const MAX_PAGES=4,MAX_ROWS=200;
function inventoryPermit(permit,config,now){
 return permitted(permit,config,now)&&permit.compartmentId===config.compartmentId;
}
async function scanList({host,path,query,config,permit,key,fetchImpl,clock,started,inspect}){
 let page=null,count=0,blocking=0;
 const seenPages=new Set(),seenIds=new Set();
 for(let i=0;i<MAX_PAGES;i++){
  const now=clock();
  if(!safeTime(now)||now<started||now-started>=60000||!inventoryPermit(permit,config,now))throw new Error('Expired inventory scope');
  const target=path+'?'+query+'&limit=50'+(page===null?'':'&page='+encodeURIComponent(page));
  const request=await signRead({...config,key,now},host,target);
  const current=clock();
  if(!safeTime(current)||current<now||current-started>=60000||!inventoryPermit(permit,config,current))throw new Error('Expired inventory scope');
  const response=await fetchImpl(request.url,{method:'GET',headers:request.headers,redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
  if(response.status!==200){await response.body?.cancel();throw new Error('Unavailable inventory');}
  const data=await boundedJson(response);
  if(!Array.isArray(data)||data.length>50)throw new Error('Invalid list page');
  for(const row of data){
   const blocks=inspect(row);
   if(seenIds.has(row.id))throw new Error('Duplicate inventory row');
   seenIds.add(row.id);count++;if(count>MAX_ROWS)throw new Error('Inventory bound exceeded');
   if(blocks)blocking++;
  }
  page=response.headers.get('opc-next-page');
  if(page===null)return {count,blocking};
  if(!page||page.length>2048||!/^[!-~]+$/.test(page)||seenPages.has(page))throw new Error('Invalid pagination');
  seenPages.add(page);
 }
 throw new Error('Incomplete inventory');
}
// Conservative compartment-wide instance check: even unrelated nonterminated instances block.
// No claim of account-wide absence, atomic snapshot, actual quota or dispatch authority.
export async function readOciInventory({config,permit,key,fetchImpl,clock=Date.now}={}){
 const started=clock();
 if(!config||typeof config.repository!=='string'||!/^([\w.-]+)\/([\w.-]+)$/.test(config.repository)||!isId(config.stackId,stackPattern)||!(isId(config.compartmentId,compartmentPattern)||isId(config.compartmentId,tenancyPattern)&&config.compartmentId===config.tenancyId)||!safeTime(started)||!inventoryPermit(permit,config,started)||typeof fetchImpl!=='function')return {state:'blocked'};
 try{
  const args={config,permit,key,fetchImpl,clock,started};
  const jobs=await scanList({...args,host:HOST,path:'/20180917/jobs',query:'stackId='+encodeURIComponent(config.stackId),inspect:row=>{
   if(!isId(row?.id,jobPattern)||row.stackId!==config.stackId||row.compartmentId!==config.compartmentId||!activeJobs.has(row.lifecycleState)&&!terminalJobs.has(row.lifecycleState))throw new Error('Unbound job');
   return activeJobs.has(row.lifecycleState);
  }});
  const instances=await scanList({...args,host:COMPUTE_HOST,path:'/20160918/instances',query:'compartmentId='+encodeURIComponent(config.compartmentId),inspect:row=>{
   if(!isId(row?.id,instancePattern)||row.compartmentId!==config.compartmentId||!instanceStates.has(row.lifecycleState))throw new Error('Unbound instance');
   return row.lifecycleState!=='TERMINATED';
  }});
  const observedAt=clock();
  if(!safeTime(observedAt)||observedAt<started||observedAt-started>=60000||!inventoryPermit(permit,config,observedAt))return {state:'blocked'};
  return {state:'observed',repository:config.repository,startedAt:started,observedAt,jobCount:jobs.count,activeJobs:jobs.blocking,instanceCount:instances.count,nonterminatedInstances:instances.blocking,noActiveJobObserved:jobs.blocking===0,noNonterminatedInstanceObserved:instances.blocking===0,scope:'stack-and-compartment',costVerified:false,provisioningAuthorized:false};
 }catch{return {state:'unavailable'};}
}
