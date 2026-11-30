# RA-GRAPH-06E1 — Restart & Recovery Qualification

Baseline: PR #196, RA-GRAPH-06D9. Production experiment 3 reported three successful cross-request phases, not a confirmed instance restart.

## Stage A — local process replacement

The new Node test opens an isolated temporary SQLite file in a separate child process for each diagnostic phase. Each child exits before the next starts. Assertions cover preserved run identity, running synthetic agent state (via the existing diagnostic's readback checks), occupied-slot rejection, out-of-order rejection, replay rejection, cleanup and preservation of an unrelated production-named sentinel table. The test removes its temporary directory even on failure. No live dispatch or journal-write authority is granted.

Status: implementation proposed; CI outcome pending. Graceful process exit is not abrupt interruption or a Cloudflare Durable Object restart.

## Subsequent qualification gates

1. Bind read/finish to an explicit expected run ID at the server; reject missing, stale or mismatched IDs without mutation. Update client and tests together.
2. Add owner-only, home-repository inspection of interrupted diagnostic state; return bounded metadata, never keys or wire payload. Define partial-state recovery and explicit run-bound cleanup with transactional isolation and fail-closed behavior.
3. Exercise interruption after durable writes and before acknowledgement, plus partial initialization and duplicate requests. Preserve negative results.
4. Distinguish instance identity from request identity with non-authoritative per-instance markers and recorded deployment revision where available. A changed marker alone is not proof of crash recovery.
5. Qualify production only with explicit operator-controlled experiments using the existing isolated namespace. Do not force restart of the existing production object without explicit approval.

No new cloud resources, network calls, autonomous execution, permissions or production changes in stage A. The reference manifest remains unchanged at its cap. RA-GRAPH-06 and dependent RA-GRAPH-07 remain incomplete.
