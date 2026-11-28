// Offline Node operator utility: validate an OCI API key against its registered fingerprint.
// MD5 is used solely for OCI's public-key identifier, not as a security signature.
import {createPrivateKey,createPublicKey,createHash,sign,verify} from 'node:crypto';
export function qualifySigningKey(pem,fingerprint){
 const blocked={state:'blocked',keyMatched:false,readAuthorized:false,provisioningAuthorized:false};
 if(typeof pem!=='string'||pem.length>16000||!/^-----BEGIN PRIVATE KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PRIVATE KEY-----\s*$/.test(pem)||typeof fingerprint!=='string'||!/^(?:[0-9a-f]{2}:){15}[0-9a-f]{2}$/.test(fingerprint))return blocked;
 try{
  const key=createPrivateKey(pem);
  if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048)return blocked;
  const pub=createPublicKey(key),der=pub.export({type:'spki',format:'der'});
  const actual=createHash('md5').update(der).digest('hex').match(/../g).join(':');
  if(actual!==fingerprint)return blocked;
  const challenge=Buffer.from('repo-autopilot offline OCI key qualification v1');
  if(!verify('sha256',challenge,pub,sign('sha256',challenge,key)))return blocked;
  return {...blocked,state:'local_key_match',keyMatched:true};
 }catch{return blocked;}
}
