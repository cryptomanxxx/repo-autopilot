// A marker identifies one JavaScript ChatStore instance lifetime, not a physical host,
// stable Durable Object ID, deployment version or authenticated agent.
// No persistence, network calls, timestamps or platform identifiers.
export function createDiagnosticInstance(){
 const instanceId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 let busy=false;
 return Object.freeze({
  async run(operation){
   if(busy)return {state:'blocked',synthetic:true,liveVerified:false,dispatchAuthorized:false,journalWriteAuthorized:false,instanceId};
   busy=true;
   try{return {...await operation(),instanceId};}finally{busy=false;}
  }
 });
}
