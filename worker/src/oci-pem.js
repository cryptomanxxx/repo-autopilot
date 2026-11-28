// Server-only, bounded normalization of a single unencrypted PKCS8 PEM.
// Never recover missing delimiters, guess missing bytes, or log key material.
export function normalizeOciPem(value){
 if(typeof value!=='string'||value.length>16000)throw Error('Expected PKCS8 PEM');
 const text=value.replace(/\\r\\n|\\n|\\r/g,'\n').replace(/^[ \t\r\n]*\uFEFF/,'').trim();
 // OCI's optional exact trailing marker is not part of the cryptographic key.
 const envelope=text.replace(/(-----END PRIVATE KEY-----)[ \t]*\r?\n[ \t]*OCI_API_KEY$/,'$1');
 const match=/^-----BEGIN PRIVATE KEY-----([A-Za-z0-9+/= \t\r\n]+)-----END PRIVATE KEY-----$/.exec(envelope);
 if(!match)throw Error('Expected PKCS8 PEM');
 const body=match[1].replace(/[ \t\r\n]/g,'');
 if(!body||body.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(body))throw Error('Expected PKCS8 PEM');
 let raw;
 try{raw=atob(body);}catch{throw Error('Expected PKCS8 PEM');}
 if(btoa(raw)!==body)throw Error('Expected PKCS8 PEM');
 return '-----BEGIN PRIVATE KEY-----\n'+body.match(/.{1,64}/g).join('\n')+'\n-----END PRIVATE KEY-----';
}
