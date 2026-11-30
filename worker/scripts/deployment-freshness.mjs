// Fail closed before publishing a tested Worker revision. No Cloudflare access.
import {pathToFileURL} from 'node:url';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
export async function assertDeploymentFresh(env,fetchImpl=fetch){
 const {GITHUB_SHA:tested,GITHUB_REPOSITORY:repository,DEFAULT_BRANCH:branch,GH_TOKEN:token}=env;
 if(!sha(tested)||typeof repository!=='string'||!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)||typeof branch!=='string'||!branch||!token)throw Error('Deployment freshness context unavailable');
 const endpoint='https://api.github.com/repos/'+repository+'/git/ref/heads/'+branch.split('/').map(encodeURIComponent).join('/');
 const response=await fetchImpl(endpoint,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'repo-autopilot-deployment-guard','Cache-Control':'no-cache'},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Default branch head lookup failed (HTTP '+response.status+')');
 const ref=await response.json();
 if(ref?.ref!=='refs/heads/'+branch||ref.object?.type!=='commit'||!sha(ref.object.sha))throw Error('Invalid default branch head response');
 if(ref.object.sha!==tested)throw Error('Stale deployment blocked: tested '+tested+'; current '+ref.object.sha);
 return tested;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const commit=await assertDeploymentFresh(process.env);console.log('Deployment freshness verified: '+commit);}
 catch(error){console.error('::error::Deployment freshness check failed; publication blocked. '+(error instanceof Error?error.message:'Unknown error'));process.exitCode=1;}
}
