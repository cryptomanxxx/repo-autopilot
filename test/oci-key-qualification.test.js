import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {qualifySigningKey} from '../worker/scripts/oci-key-qualification.mjs';
function fixture(bits=2048){
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:bits});
 return {pem:privateKey.export({type:'pkcs8',format:'pem'}),fingerprint:createHash('md5').update(publicKey.export({type:'spki',format:'der'})).digest('hex').match(/../g).join(':')};
}
test('local key matches registered public fingerprint without granting authority',()=>{
 const {pem,fingerprint}=fixture(),s=qualifySigningKey(pem,fingerprint);
 assert.deepEqual(s,{state:'local_key_match',keyMatched:true,readAuthorized:false,provisioningAuthorized:false});
 assert.ok(!JSON.stringify(s).includes(fingerprint));
});
test('wrong fingerprint and invalid input fail closed',()=>{
 const {pem}=fixture();
 for(const [key,fp] of [[pem,'00:'.repeat(15)+'00'],[null,null],['invalid','00:'.repeat(15)+'00']])assert.equal(qualifySigningKey(key,fp).state,'blocked');
});
test('weak RSA key rejected even with matching fingerprint',()=>{
 const {pem,fingerprint}=fixture(1024);assert.equal(qualifySigningKey(pem,fingerprint).state,'blocked');
});
