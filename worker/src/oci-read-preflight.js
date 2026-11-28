// Server-only connection preflight. Does not read credentials or call OCI.
// No client assertion, offline cost assessment or configuration grants live authority.
const id=(v,p)=>typeof v==='string'&&p.test(v);
const stack=/^ocid1\.ormstack\.oc1\.eu-stockholm-1\.[a-z0-9]{1,200}$/;
const tenancy=/^ocid1\.tenancy\.oc1\.\.[a-z0-9]{1,200}$/;
const user=/^ocid1\.user\.oc1\.\.[a-z0-9]{1,200}$/;
const compartment=/^ocid1\.compartment\.oc1\.\.[a-z0-9]{1,200}$/;
const fingerprint=/^(?:[0-9a-f]{2}:){15}[0-9a-f]{2}$/;
export function ociReadPreflight(env,repository){
 const blockers=[];
 const need=(condition,code)=>{if(!condition)blockers.push(code);};
 const scope=typeof repository==='string'&&/^[\w.-]+\/[\w.-]+$/.test(repository);
 need(scope&&env?.OCI_READ_REPOSITORY===repository,'repository_not_pinned');
 need(env?.OCI_READ_REGION==='eu-stockholm-1','region_not_pinned');
 need(id(env?.OCI_READ_STACK_ID,stack),'stack_not_pinned');
 need(id(env?.OCI_READ_TENANCY_ID,tenancy),'tenancy_not_pinned');
 need(id(env?.OCI_READ_USER_ID,user),'identity_not_pinned');
 need(id(env?.OCI_READ_COMPARTMENT_ID,compartment)||id(env?.OCI_READ_TENANCY_ID,tenancy)&&env?.OCI_READ_COMPARTMENT_ID===env.OCI_READ_TENANCY_ID,'compartment_not_pinned');
 need(id(env?.OCI_READ_FINGERPRINT,fingerprint),'fingerprint_not_pinned');
 need(env?.OCI_READ_STACK_NAME==='debatt-ai-research-01','stack_name_not_pinned');
 // No production issuer exists. These blockers cannot be removed by environment flags.
 blockers.push('authenticated_account_evidence_required','read_only_iam_verification_required','signing_key_qualification_required','trusted_read_permit_issuer_required');
 return {state:'blocked',repository:scope?repository:null,region:'eu-stockholm-1',blockers,readAuthorized:false,provisioningAuthorized:false,costVerified:false,actualCost:null};
}
