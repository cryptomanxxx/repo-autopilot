# RA-GRAPH-06E24 — Persistent agent identity and trust lifecycle

Status: proposed reference contract; not deployed, not an authorization mechanism. Experiment 8 establishes an operator-observed synthetic integration result, not live identity verification.

## Existing boundary

The current v1 observation protocol binds repository, session ID, plan SHA, session revision, agent ID, agent revision and milestone ID into the signed message. The isolated journal registers one assignment public key, rejects replacement, supports revocation and fences asynchronous verification by comparing persisted session and binding snapshots. It does not establish a durable principal across assignments. Existing v1 signatures, receipts and experiments remain unchanged.

## Proposed separation

| Entity | Scope | Persistent fields (proposed) |
| --- | --- | --- |
| Agent principal | Home repository | Random controller-generated 128-bit principal ID, creation time, lifecycle state, monotonic identity revision |
| Identity key | Principal and generation | Canonical P-256 public SPKI, SHA-256 fingerprint, generation, validity window, revocation time, lifecycle state |
| Assignment | One session and milestone | Principal ID, identity revision, distinct assignment ID, existing session agent ID, repository, plan SHA, session ID, milestone ID, assignment key fingerprint, validity window |
| Enrollment challenge | One proposed enrollment or rotation | Random 256-bit nonce, domain, exact principal and key fingerprint, expected revision, purpose, issue/expiry time, consumed flag |

Identity is not an entitlement to dispatch, spend, write the production journal, merge or access credentials. Assignment keys must differ from identity keys and from other assignments. Private keys never enter the controller registry, logs, receipts, GitHub or browser. A principal ID is not a process ID or proof that a process is alive.

## Lifecycle

- Trusted controller proposes enrollment only after explicit operator approval. Challenge is single-use, short-lived (proposed maximum 60 seconds), bound to exact purpose, repository, principal, public key fingerprint and expected revision. Validate actual imported P-256 key, not merely SPKI text shape. Verify proof of possession using a domain-separated canonical encoding. Challenge creation alone creates no active identity.
- Enrollment commits only after signature verification and atomic recheck of challenge, revision, clock and policy. Consume challenge and activate principal/key in the same transaction. Reject duplicate principal or previously used key fingerprint.
- Assignment requires an active non-expired principal and key, separate operator-authorized session and milestone reservation, and proof of possession of a fresh assignment key. Bind assignment to identity generation and exact session/plan scope. No implicit reuse of existing v1 agent IDs.
- Rotation requires controller approval, proof of possession of old and proposed new identity keys and a purpose-bound challenge. Atomically increment generation and identity revision, retire the old key and invalidate its outstanding assignment authorizations; no overlapping authority. New assignments require fresh authorization. Historical evidence remains immutable.
- Revocation is terminal for the revoked principal in the first reference implementation; no resurrection or silent replacement. Atomically invalidate effective authorization for every associated assignment by checking the principal revision/state at use time. Retain tombstones and fingerprints. Re-enrollment after loss/compromise uses a new principal with explicit operator approval and no inherited authorization.
- Expiry or clock rollback blocks fresh authorization. Recovery after process interruption reloads public registry and revisions; it does not recreate private keys, reissue permissions or infer liveness. Missing/inconsistent storage is unavailable, not an empty trusted registry.

## Transaction and resource model

Use an isolated SQLite reference namespace initially. Trusted owner supplies serialized synchronous rollback transaction and trusted clock. Read before asynchronous crypto, then compare exact persisted state and challenge at commit; reject concurrent rotation, revocation, consumption or expiry. All effective authorization checks must fence principal, key, assignment and session revisions in the same transaction as any future protected write. A prior verification result is not reusable authorization.

Proposed reference limits: 128 principals, 16 key generations per principal, 128 pending challenges overall, 4 KiB canonical record limit; no automatic deletion of revocation tombstones to make room. Fail closed on capacity exhaustion. These are engineering starting points, not measured Cloudflare capacity. No background work, external network call or new cloud resource.

## Qualification sequence

1. Pure identity lifecycle reference with strict field validation and deterministic transition tests.
2. Isolated persistent registry and atomic compare-and-set, bounded queries and restart/readback tests.
3. Domain-separated challenge proof of possession, replay, expiry, rotation and revocation tests including concurrent mutation during verification.
4. Assignment binding and observation protocol versioning; retain v1 compatibility without granting v1 messages new authority.
5. Adversarial and resource qualification, then an isolated owner-only diagnostic and operator-observed experiment.
6. Only after explicit review of trust, runtime custody, authorization, quota and recovery boundaries may a separate production integration be considered.

Acceptance: no live authority flags, no private key persistence, no cross-repository or cross-assignment authorization, no resurrection, no partial write on failure, no stale proof acceptance, no automatic dispatch or merge. RA-GRAPH-06 stays partial and RA-GRAPH-07 remains dependent.
