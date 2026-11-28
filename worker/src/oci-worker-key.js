// Server-local cryptographic check. No network, logging, export of private key or authority.
import {importOciKey} from './oci-read.js';
import {ociReadPreflight} from './oci-read-preflight.js';
const permanent=['authenticated_account_evidence_required','read_only_iam_verification_required','signing_key_qualification_required','trusted_read_permit_issuer_required'];
// Derive the public SPKI from PKCS8 using only the public RSA modulus/exponent.
// WebCrypto private import stays nonextractable; parse DER with bounded lengths.
function publicDer(pem){
 const bytes=Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));
 function tlv(b,p,tag){if(b[p++]!==tag)throw Error('DER');let n=b[p++];if(n>=128){const k=n&127;if(k<1||k>3||p+k>b.length)throw Error('DER');n=0;for(let i=0;i<k;i++)n=n*256+b[p++];}if(!Number.isInteger(n)||p+n>b.length)throw Error('DER');return {start:p,end:p+n,body:b.slice(p,p+n)};}
 const seq=tlv(bytes,0,48),ver=tlv(seq.body,0,2),alg=tlv(seq.body,ver.end,48),oct=tlv(seq.body,alg.end,4);
 const rsa=tlv(oct.body,0,48),rv=tlv(rsa.body,0,2),n=tlv(rsa.body,rv.end,2),e=tlv(rsa.body,n.end,2);
 const cat=(...a)=>Uint8Array.from(a.flatMap(x=>Array.from(x)));
 function enc(tag,b){const len=b.length;return cat([tag],len<128?[len]:len<256?[129,len]:[130,len>>8,len&255],b);}
 const pub=enc(48,rsa.body.slice(rv.end,e.end));
 return enc(48,cat([48,13,6,9,42,134,72,134,247,13,1,1,1,5,0],enc(3,cat([0],pub))));
}
export async function qualifyWorkerKey(env,repository){
 const preflight=ociReadPreflight(env,repository);
 const result={state:'blocked',keyMatched:false,readAuthorized:false,provisioningAuthorized:false};
 const fail=diagnostic=>({...result,diagnostic});
 if(preflight.blockers.some(x=>!permanent.includes(x)))return fail('scope_not_qualified');
 const pem=env.OCI_READ_PRIVATE_KEY;
 if(typeof pem!=='string'||pem.length===0)return fail('secret_missing');
 if(pem.length>16000||!/^-----BEGIN PRIVATE KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PRIVATE KEY-----\s*$/.test(pem))return fail('pem_format_invalid');
 let stage='private_import_failed';
 try{
  const key=await importOciKey(pem);
  if(key.algorithm.modulusLength<2048||key.algorithm.modulusLength>4096)return fail('rsa_size_unsupported');
  stage='public_der_failed';
  const der=publicDer(pem);
  stage='fingerprint_digest_failed';
  // MD5 is an OCI public-key identifier, never a security signature.
  const fp=Array.from(new Uint8Array(await crypto.subtle.digest('MD5',der)),x=>x.toString(16).padStart(2,'0')).join(':');
  if(fp!==env.OCI_READ_FINGERPRINT)return fail('fingerprint_mismatch');
  stage='public_import_failed';
  const pub=await crypto.subtle.importKey('spki',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  const challenge=new TextEncoder().encode('repo-autopilot offline OCI key qualification v1');
  stage='signature_failed';
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,challenge);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pub,signature,challenge))return fail(stage);
  return {...result,state:'local_key_match',keyMatched:true,diagnostic:'matched'};
 }catch{return fail(stage);}
}
