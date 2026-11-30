// Fixed synthetic agent process for the offline integration experiment only.
import {encodeSignedObservation} from '../../worker/src/agent-observation-transport.js';
const observation={repository:'owner/repo',sessionId:'experiment-1',planSha:'a'.repeat(40),sessionRevision:1,agentId:'agent-1',agentRevision:1,milestoneId:'RA-GRAPH-06',observedAt:3000,status:'running',pr:null};
const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
const publicKey=Buffer.from(await crypto.subtle.exportKey('spki',keys.publicKey)).toString('hex');
const wire=await encodeSignedObservation(observation,keys.privateKey);
process.stdout.write(JSON.stringify({publicKey,wire:Buffer.from(wire).toString('hex')}));
