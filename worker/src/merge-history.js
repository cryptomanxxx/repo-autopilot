import {readMergeOrigin} from '../public/merge-origin.js';
import {PublicError,UserError} from './errors.js';

// A single read-only GraphQL query per page; no costly CI/review fan-out.
// GitHub orders this connection by updatedAt, not mergedAt. The client sorts
// the returned sample by actual merge time and explicitly reports coverage.
export const MERGE_PAGE_SIZE=20;
export const validMergeCursor=value=>value===null||typeof value==='string'&&value.length>0&&value.length<=512&&/^[\x21-\x7e]+$/.test(value);
const query=`query MergeHistory($owner:String!,$name:String!,$after:String,$first:Int!){
  repository(owner:$owner,name:$name){
    nameWithOwner
    pullRequests(states:MERGED,orderBy:{field:UPDATED_AT,direction:DESC},first:$first,after:$after){
      pageInfo{hasNextPage endCursor}
      nodes{number title merged mergedAt headRefOid mergeCommit{oid message}}
    }
  }
}`;
export async function mergeHistoryPage({repository,token,after=null,fetchImpl=fetch}){
  if(!validMergeCursor(after))throw new UserError(400,'Invalid merge history cursor.');
  const [owner,name]=repository.split('/');
  const response=await fetchImpl('https://api.github.com/graphql',{
    method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','User-Agent':'repo-autopilot-chat'},
    body:JSON.stringify({query,variables:{owner,name,after,first:MERGE_PAGE_SIZE}}),
    signal:AbortSignal.timeout(15000)
  });
  if(!response.ok)throw new UserError([401,403,429].includes(response.status)?response.status:502,'GitHub merge history is unavailable.');
  const data=await response.json(),repo=data.data?.repository,connection=repo?.pullRequests,info=connection?.pageInfo;
  if(data.errors?.length||repo?.nameWithOwner?.toLowerCase()!==repository.toLowerCase()||
    !Array.isArray(connection?.nodes)||connection.nodes.length>MERGE_PAGE_SIZE||typeof info?.hasNextPage!=='boolean'||
    (info.hasNextPage&&(!validMergeCursor(info.endCursor)||!info.endCursor||info.endCursor===after||!connection.nodes.length)))
    throw new PublicError('Incomplete GitHub merge history response.');
  const pulls=connection.nodes.map(pr=>{
    if(pr?.merged!==true||!Number.isSafeInteger(pr.number)||pr.number<1||typeof pr.title!=='string'||
      typeof pr.mergedAt!=='string'||!Number.isFinite(Date.parse(pr.mergedAt)))
      throw new PublicError('Invalid merged pull request response.');
    const sha=pr.mergeCommit?.oid,message=pr.mergeCommit?.message;
    const available=/^[0-9a-f]{40}$/.test(sha||'')&&typeof message==='string';
    const mergeOrigin=available?readMergeOrigin({repository,number:pr.number,head:pr.headRefOid,mergeSha:sha,commit:{sha,commit:{message}}}):'unknown';
    return {number:pr.number,title:pr.title,mergedAt:pr.mergedAt,mergeOrigin,mergeOriginAvailable:available};
  });
  return {repository,pulls,nextCursor:info.hasNextPage?info.endCursor:null};
}
