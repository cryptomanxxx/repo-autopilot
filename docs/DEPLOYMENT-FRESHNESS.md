# Deployment freshness guard

## Incident (2026-11-30)

Worker run #483 for PR #231 initially failed a timing-sensitive test. After PR #232 was merged and Worker run #488 succeeded, rerunning #483 completed successfully later. The owner observed the old local forum UI. This is consistent with an older deployment overwriting the newer one. The deploy job for #488 was rerun and completed successfully at 21:11 UTC; live browser behavior has not yet been reverified.

## Guard

Keep the existing serialized deploy concurrency group and checkout of the exact tested SHA. Immediately before Wrangler deploy, query GitHub's branch ref using the existing read-only workflow token. Require the exact tested SHA; missing context, API failure, malformed response or a different SHA blocks publication. No additional cloud resources or permissions. Do not retry an obsolete deploy to make a historic run green; use the current main revision.

## Limits

This is a preflight, not an atomic GitHub/Cloudflare transaction. A new push can occur after the check; serialized guarded deployments prevent an older guarded run from publishing after a newer guarded run. Old workflow revisions do not contain the guard and must not be rerun for deployment. A new push that touches only paths excluded by the Worker workflow can cause a guarded deployment to be rejected; dispatch the current main workflow if needed. No claim of live verification or elimination of legacy rerun risks.

Tests exercise matching and stale heads, unavailable API, malformed context/response and workflow wiring. Local tests not run; CI and Codex pending.
