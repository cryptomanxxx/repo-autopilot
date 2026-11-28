// Unconnected server-only adapter. No production permit issuer or route.
const HOST='resourcemanager.eu-stockholm-1.oraclecloud.com';
const stackPattern=/^ocid1\.ormstack\.oc1\.eu-stockholm-1\.[a-z0-9]{1,200}$/;
const tenancyPattern=/^ocid1\.tenancy\.oc1\.\.[a-z0-9]{1,200}$/;
const userPattern=/^ocid1\.user\.oc1\.\.[a-z0-9]{1,200}$/;
const fingerprintPattern=/^(?:[0-9a-f]{2}:){15}[0-9a-f]{2}$/;
const encoder=new TextEncoder();
const safeTime=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
export async function signStackRead({stackId,tenancyId,userId,fingerprint,key,now}){
 if(!stackPattern.test(stackId)||!tenancyPattern.test(tenancyId)||!userPattern.test(userId)||!fingerprintPattern.test(fingerprint)||!safeTime(now))throw new Error('Invalid OCI signing configuration');
 if(key?.type!=='private'||key.algorithm?.name!=='RSASSA-PKCS1-v1_5'||key.algorithm.hash?.name!=='SHA-256'||key.algorithm.modulusLength<2048||!key.usages?.includes('sign'))throw new Error('Invalid signing key');
 const path='/20180917/stacks/'+stackId;
 const date=new Date(now).toUTCString();
 const canonical='(request-target): get '+path+'\nhost: '+HOST+'\ndate: '+date;
 const bytes=new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(canonical)));
 const signature=btoa(String.fromCharCode(...bytes));
 const authorization='Signature version="1",keyId="'+tenancyId+'/'+userId+'/'+fingerprint+'",algorithm="rsa-sha256",headers="(request-target) host date",signature="'+signature+'"';
 return {url:'https://'+HOST+path,headers:{date,authorization,accept:'application/json'}};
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
