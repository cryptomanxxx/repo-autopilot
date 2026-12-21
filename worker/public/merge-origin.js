// Explicit merge-decision provenance, not proof of the physical actor or cryptographic identity.
const SHA=/^[0-9a-f]{40}$/;
const REPO=/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/;
const PREFIX='Repo-Autopilot-Merge-Origin-v1: ';
const MODES=new Set(['human-approved','autonomous-ai']);
export function mergeOriginTrailer({repository,number,head,mode}){
  if(typeof repository!=='string'||!REPO.test(repository)||!Number.isSafeInteger(number)||number<1||!SHA.test(head||'')||!MODES.has(mode))throw new TypeError('Invalid merge origin');
  return PREFIX+mode+' '+repository.toLowerCase()+'#'+number+' '+head;
}
export function readMergeOrigin({repository,number,head,mergeSha,commit}){
  if(!SHA.test(mergeSha||'')||commit?.sha!==mergeSha||typeof commit?.commit?.message!=='string')return 'unknown';
  const lines=commit.commit.message.trimEnd().split(/\r?\n/);
  const markers=lines.filter(line=>line.startsWith(PREFIX));
  if(markers.length!==1||lines.at(-1)!==markers[0])return 'unknown';
  try{for(const mode of MODES)if(markers[0]===mergeOriginTrailer({repository,number,head,mode}))return mode;}catch{}
  return 'unknown';
}
export function mergeOriginLabel(mode){
  return mode==='autonomous-ai'?'🤖 AI · autonomous':mode==='human-approved'?'👤 Human-approved':'? Origin unknown';
}
export function mergeOriginStats(rows){
  const result={ai:0,human:0,unknown:0,merged:0,unavailable:0};
  const seen=new Set();
  for(const row of rows||[]){
    if(!Number.isSafeInteger(row?.number)||seen.has(row.number))continue;
    seen.add(row.number);
    if(row.detailError||!row.state||(row.state==='merged'&&row.mergeOriginAvailable!==true))result.unavailable++;
    if(row.state!=='merged')continue;
    result.merged++;
    if(row.mergeOriginAvailable===true&&row.mergeOrigin==='autonomous-ai')result.ai++;
    else if(row.mergeOriginAvailable===true&&row.mergeOrigin==='human-approved')result.human++;
    else result.unknown++;
  }
  return result;
}
