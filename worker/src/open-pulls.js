import {PublicError} from './errors.js';

// A dedicated open-only page, not the dashboard's bounded recent mixed-state sample.
// One GitHub request per Worker call. The browser requests further pages as needed.
export async function openPullPage(client,repository,page){
  const rows=await client.api(`pulls?state=open&sort=created&direction=asc&per_page=100&page=${page}`);
  if(!Array.isArray(rows)||rows.length>100||rows.some(p=>p?.state!=='open'||!Number.isSafeInteger(p.number)||p.number<1||typeof p.title!=='string'))throw new PublicError('Invalid open pull request response.');
  return {repository,page,pulls:rows.map(p=>({number:p.number,title:p.title,draft:p.draft===true,updatedAt:p.updated_at})),more:rows.length===100};
}
