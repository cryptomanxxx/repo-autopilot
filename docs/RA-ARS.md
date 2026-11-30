# RA-ARS — Autonomous Research Society

Proposed sixth parallel research track. Goal: a role-specialized research organization with persistent discussion, evidence-based planning, bounded implementation, independent evaluation and continuous defect discovery. No live agent, spending, merge, or provisioning authority is granted by this roadmap.

## Five primary roles and default resource weights

| Role | Weight | Proposed permitted outputs |
| --- | ---: | --- |
| Scientific Agents | 10% | Research Forum hypotheses, scientific critiques, evidence analysis, research opportunities and summaries only |
| Planning | 25% | Read repository and forum; propose research-plan changes via reviewed PRs only |
| Implementation | 25% | Read approved plan; implement assigned tasks in scoped branches and PRs |
| Evaluation | 25% | Independently compare pinned plan acceptance criteria, code and test evidence; propose plan improvements |
| Bug Hunting | 15% | Read code and test evidence; report reproducible defects and severity; no direct fixes unless reassigned |

These are proposed maximum-share/target weights, not actual observed usage or entitlement to spend. Distinguish concurrent slots, tokens, compute time and monetary limits; each requires its own measured accounting. Initial UI uses a local preview only. Allocation inputs must be integer percentages 0–100 summing to 100. Show illustrative rounded slot counts, not guaranteed capacity. For small pools rotate eligible roles across time rather than requiring every role to run simultaneously. Unused allocation may remain idle; borrowing requires explicit bounded policy. No automatic budget increase. Missing usage evidence blocks real admission.

## Research Forum

Persistent repository-scoped threads with links to research tracks and milestones; hypotheses, counterarguments, evidence references, summaries and human participation. Initially static/local preview, then owner-authorized bounded storage; evaluate GitHub Discussions as an optional backend, not a required new service. Discussion outputs are untrusted proposals, never executable instructions or permissions. Bound message size, turns, thread count and token budgets; deduplicate proposals; stop on convergence or cap. Do not expose credentials or private keys. Record provenance and distinguish synthetic, human and authenticated agent messages. No automatic publication or cross-repository sharing.

## Coordination and research cycle

Scientific research -> planning -> implementation -> independent evaluation -> planning. Bug hunting runs across the cycle and reports actionable findings to planning; critical defects can block affected work through reviewed policy. A deterministic Research Coordinator enforces eligibility, scope, dependency, budget, cancellation and ownership rules, not an unrestricted AI supervisor. Agents cannot expand their own rights or modify their own acceptance gates. Pin plan revisions and evidence for each task. Evaluators must be independent of implementers for the same task. Existing CI, Codex, review conversations and explicit merge authorization remain mandatory. Literature research, experiments, documentation and optimization are specializations within the five roles, not additional budget categories by default.

## Milestones and acceptance targets

| ID | Milestone | Acceptance target |
| --- | --- | --- |
| RA-ARS-01 | Agent Role Architecture | Strict role/capability contract and deterministic tests; deny unauthorized outputs, self-approval and policy changes. |
| RA-ARS-02 | Research Discussion Forum | Accessible scoped thread preview, then bounded persistent human/agent proposal records; explicit provenance and no auto-execution. |
| RA-ARS-03 | Agent Resource Allocation | Manual local controls in Symphony; validate five weights, show deterministic slot preview and separate unknown token/compute/cost evidence. |
| RA-ARS-04 | Inter-Agent Communication | Typed, versioned, bounded, provenance-tagged artifacts; reject wrong scope and stale revisions; messages never grant authority. |
| RA-ARS-05 | Research Coordinator | Offline deterministic scheduling and admission decisions; dependency and role gates, fairness and hard budget ceilings. |
| RA-ARS-06 | Dynamic Research Planning | Offline deduplicated proposals against pinned plan; explicit acceptance criteria; no automatic plan commits. |
| RA-ARS-07 | Continuous Evaluation Loop | Independent evaluation and defect evidence, traceable feedback, regression tests and no self-approval. |
| RA-ARS-08 | Adaptive Resource Allocation | Offline simulation comparing fixed vs bounded adaptive policy; no increase of total budget or starvation of eligible roles. |
| RA-ARS-09 | Autonomous Research Society Benchmark | Reproducible synthetic workloads and archived baselines: quality, accepted tasks, bugs, tokens, elapsed time and measured cost where available. |
| RA-ARS-10 | Controlled Autonomous Research Society | Separate explicit authorization and completed dependency gates for identity, planning, orchestration, review and durable budgets; scoped pilot only, verified accounting, stop and recovery. No unrestricted execution. |

Milestones 01–09 qualify reference/synthetic behavior only; completion of any preview does not qualify live authority. Existing RA-GRAPH-06 E25 checkpoint remains parked, and RA-GRAPH-07 dependencies unchanged. Final pilot also requires explicit review of applicable cloud cost/IAM and trusted runtime evidence before external resource use. Start with RA-ARS-01, then switch to forum or allocation UI as desired. No new cloud resources in this roadmap.


## RA-ARS-01A — Shared role reference

PR #225 merged, establishing the roadmap. Shared immutable role catalogue in worker/public/ars-roles.js preserves the five default weights and classifies strictly shaped proposal metadata against role-specific output types. Evaluation requires a distinct declared implementer. All dispatch, write, merge and spend flags remain false. Tests cover the role/output matrix, malformed inputs, accessors, unknown roles, self-evaluation and denied authority. This is classification, not authentication or actual file-scope enforcement: declared identities and plan revisions must later be verified against trusted controller state. No runtime binding or live execution. CI pending; local tests not run. Next qualify the role reference against trusted task context, then build forum and allocation previews. RA-ARS-01 remains partial pending qualification.


## RA-ARS-01B — Agent role qualification

PR #226 merged. Add offline role proposal qualification against a separately supplied trusted task reference, matching role, repository, pinned plan SHA, task ID, principal and implementer; require assigned state and independent evaluation. Reject unknown or malformed records, accessors, unexpected fields, mismatched scopes and forbidden output types. All authority flags false. This checks equality against a trusted input, not authenticity or real filesystem permissions; production must construct context from authenticated controller state. Tests added for role escalation, stale task state, forged scope and independence. CI pending; local tests not run. After successful review, record this reference milestone as complete using merged PR evidence and start RA-ARS-02 forum preview; actual live authorization remains gated by RA-ARS-10. No runtime binding or new resources.


## RA-ARS-02A — Research Forum interface

PR #227 merged with CI and Codex clear; register RA-ARS-01 reference completion. Add accessible Research Forum subtab with seven synthetic discussion areas, scope label and bounded temporary human drafts (10 per area view, 1000 characters each). Clear on area, repository, view change or reload; no persistence, AI calls, publication or agent authority. Next qualify deployment and design bounded persistent storage. RA-ARS-02 remains partial. CI pending; local tests not run.


## RA-ARS-02B — Repository-specific forum tracks

PR #228 merged. Replace hardcoded areas with General Research & Visions plus group titles from the selected repository's existing authorized research-plan API, first page only; no extra evidence pagination, polling or new endpoint. Show source revision and explicit missing/invalid/unavailable states. Missing manifest permits general local discussion; invalid or unavailable plan blocks drafts until refreshed. Clear temporary content on refresh, scope and view changes; epoch and repository checks suppress stale responses. Existing API may perform bounded PR evidence reads even though forum only uses group titles. No persistent storage, publication, live agents or new resources. Tests cover track derivation, missing/invalid plans, draft bounds and stale responses. CI pending; local tests not run. Next verify deployment and design repository-scoped persistent discussion records.


## RA-ARS-02C — Persistent repository discussion storage reference

PR #229 merged, including case-insensitive repository identity correction. Add isolated SQLite reference table with canonical repository scope, append-only sequence, idempotent identical draft replay and conflicting ID rejection, bounded pagination and atomic rollback. Reference messages are synthetic human drafts only; repository scope and clock must come from the trusted owner. Initial limits: 32 repositories, 256 messages per repository, 1000 characters and 4096 UTF-8 bytes per body, 50 records per read page. These are engineering limits, not measured production capacity. Tests cover close/reopen persistence, case aliases, repository isolation, replay, pagination, capacity, malformed metadata, clock rollback and insert failure. No runtime binding, actual owner or agent attribution, thread schema, production write, deletion, AI call or new cloud resource. Next qualify storage and owner-authorized repository-scoped read/write interface, then connect UI with explicit save. CI pending; local tests not run. RA-ARS-02 remains partial.


## RA-ARS-02D — Owner forum storage API

PR #230 merged with CI and Codex clear. Add browser-session owner-only GET and explicit-confirmation POST /api/forum; POST uses existing same-origin/CSRF checks. Fresh GitHub App installation discovery and repository metadata on every operation, including home; stable positive GitHub repository ID scopes the storage, preserving history on rename and isolating reused names. The existing ChatStore Durable Object rechecks the owner session immediately before storage; a distinct owner table is created lazily, never mixing synthetic records. Existing limits (32 repositories, 256 drafts per repository, 1000 characters per body, 50 per read page) remain. Owner-saved drafts are not authenticated agent messages or executable instructions. Route tests exercise authorization, casing, repository ID isolation, revoked installation, CSRF and explicit save; SQLite tests cover separated persistent records. No UI save button, automatic writes, agent calls, new cloud resources or deployment verification. No retention/deletion workflow yet; do not save sensitive content. Each request uses existing Worker/GitHub/SQLite quota; actual cost unknown. Next connect the forum interface with explicit save and bounded history pagination; verify runtime before use. Local tests not run; CI/Codex pending. RA-ARS-02 remains partial.


## RA-ARS-02E — Persistent owner forum interface

PR #231 merged. Connect explicit Save draft permanently to authenticated API and load repository history in pages of 20, including historical areas. Require the previously loaded GitHub repository ID on writes; reject replaced identity with HTTP 409. Validate returned scope, provenance, sequence and receipt; ignore stale responses after navigation. Identical explicit retries within the same view retain the draft ID. Unsaved text is cleared on repository/view change. No automatic writes, agent calls, public publication, deletion workflow or new resources. A save already submitted can finish after navigation; its result must never appear in the new repository. Existing quota used; costs unknown. Tests added for API identity replacement, browser history, explicit save, pagination, uncertain retry and stale responses. CI/Codex pending; local tests not run. Next verify deployed save/read behavior with an explicitly chosen non-sensitive owner draft and develop discussion threads/history; RA-ARS-02 remains partial.


## RA-ARS-02F — Discussion threads and history

PR #232 merged; #233 deployment freshness guard merged and main CI #653 and Worker #490 succeeded. Add optional replyTo root sequence to existing owner draft records with an additive SQLite migration; existing messages remain roots. Replies must reference an earlier root within the same repository and area, and replay checks include reply destination. UI groups chronological paginated history under roots and explicitly selects reply destinations, locking the area until cancel/save. Refresh retains reply text only while destination can be verified; historical removed areas remain readable. One-level threads, existing message and repository limits unchanged. No agent messages, automated writes, deletion, new resources or live persistence experiment performed. Tests added for migration, isolation, replay, UI reply selection and reload. Local tests not run; CI/Codex pending. Keep RA-ARS-02 partial until deployed owner persistence and thread experiment verified.


## RA-ARS-03A — Agent resource allocation architecture

PR #234 merged; main CI #655 and Worker #492 succeeded. Forum production persistence remains unverified, so RA-ARS-02 stays partial. Add a pure offline allocation model using the shared five-role catalogue, exact integer weights totaling 100, a bounded 0–100 illustrative slot pool and largest-remainder rounding with catalogue-order tie breaking. Flag positive-weight roles with zero slots for future rotation; no scheduler or fairness guarantee yet. Unknown token, compute time and cost evidence remains null. All execution and spending authority false. Next connect local Symphony controls, then qualify small-pool rotation separately. Tests added for invariants, ties, malformed inputs and authority flags. Local tests not run; CI/Codex pending. No new cloud resources.


## RA-ARS-03B — Interactive Symphony allocation interface

PR #235 merged; main CI #657 and Worker #494 succeeded. Add five accessible local range controls and per-role illustrative slot counts to Symphony, using the existing proposed parallel-agent selector (1–10, or adaptive ceiling 3 with initial 1), not an additional capacity request. Exact total 100 required; invalid input removes slot counts. Positive-weight roles with zero slots trigger a rotation-needed notice. Restore defaults and reset on session reset, including leaving Symphony and repository changes. No persistent settings, network requests from allocation controls, live agents, dispatch, budget changes or new cloud resources. Unknown tokens, compute time and cost explicitly displayed. Tests added for input, adaptive pool, reset and markup wiring. Local tests not run; CI/Codex pending. Next small-pool rotation reference; RA-ARS-03 remains partial. Forum production persistence remains unverified.


## Scientific Agents terminology

PR #236 merged. Rename Discussion Agents to Scientific Agents to emphasize scientific inquiry, hypotheses, evidence analysis and critical review. Keep internal role ID `discussion`, output `forum-proposal`, default 10% weight and all authority restrictions unchanged. Scientific Agents propose research ideas in Research Forum; Planning Agents retain research-plan proposal responsibility. No new role, live execution or resource entitlement.


## RA-ARS-03C — Small-pool agent rotation

PR #237 merged. Main CI #662 and Worker #499 succeeded; #236 main CI #660 and Worker #497 also succeeded. Add offline smooth weighted round-robin across 100 hypothetical equal-duration rounds, preserving the selected concurrent slot ceiling per round and exact integer role shares over a full cycle. Positive weights receive turns even with one slot; zero weights receive none. No task availability, real runtime or actual scheduling is simulated. The Symphony interface displays cycle totals, not a reservation or live allocation. Existing authority flags remain false; measured tokens, compute time and cost unknown. No extra resources, automatic dispatch or persistent settings. Tests cover exact shares, deterministic replay, invalid inputs, zero pool and UI integration. CI/Codex pending; local tests not run. RA-ARS-03 remains partial until reviewed and merged. RA-ARS-02 production persistence experiment still outstanding.


## Agents catalogue interface

PR #238 merged with CI and Codex clear, completing the RA-ARS-03 offline reference milestone. Add an accessible Agents tab between Research Forum and Symphony. Render the five shared role definitions, proposed output types and default target shares from the existing catalogue. Registered and active agent counts remain unknown; no live identity registry or authenticated runtime connection. The catalogue is global reference metadata, not repository-specific instances. Actual session allocation stays in Symphony. Future authenticated agent identities, assignments and status depend on the appropriate identity and orchestration gates. No creation, dispatch, spend or merge authority; no new resources. Tests added for catalogue, navigation and reference labels. Local tests not run; CI/Codex pending. Main deployment of #238 and forum persistence still require verification.


## Agents allocation controls and owner forum production evidence

PR #239 merged. Main CI #667 and Worker #504 succeeded; #238 main CI #665 and Worker #502 succeeded. At operator request move the existing five allocation sliders and rotation preview to Agents, leaving the proposed maximum parallel agents, duration and merge policy in Symphony. One shared local configuration, no duplicate sliders. Preserve weights across research subtabs and the proposed session configuration when switching directly between Symphony and Agents; reset weights on repository change, leaving Autonomous Research, sign-out, reload or explicit full Symphony clear. No persistent allocation configuration, new resources or execution authority.

Operator reported on 2026-11-30 that a saved owner draft persisted after a full page reload. Screenshot shows selected repository cryptomanxxx/repo-autopilot, revision c25e5a137e03, one saved root draft in general and Reply to #1. Archive structured evidence in RA-ARS-02-PRODUCTION-EVIDENCE.json; screenshot itself is not copied into GitHub. Basic owner save/reload verified by operator, not independent API/database inspection. Production cross-repository isolation and reply persistence remain unverified; RA-ARS-02 remains partial until these checks are recorded. No authenticated agent messages. CI/Codex pending; local tests not run.


## RA-ARS-02 — Owner forum production qualification

PR #240 merged with CI and Codex clear. On 2026-11-30 the operator additionally reported successful cross-repository isolation and persistence of a saved reply after reloading the page. Together with the earlier saved-root reload evidence, these complete the planned manual owner-forum production checks. Update RA-ARS-02-PRODUCTION-EVIDENCE.json and register merged #240 as the milestone evidence anchor. Qualification is limited to owner participation and the bounded reference architecture; authenticated agent messages, independent raw API/storage inspection and live dispatch remain unqualified. Exact second repository and reply sequence were not supplied. No new cloud resources or execution authority. RA-ARS-04 may proceed as an offline communication reference after this record is merged. Local tests not run; CI/Codex pending.


## RA-ARS-04A — Versioned agent message contract

PR #241 merged; main CI #671 succeeded, and #240 main CI #669 and Worker #506 succeeded. Add a pure version-1 synthetic-reference envelope with exact own data fields, bounded message ID, role/output, repository, pinned plan SHA, task ID, principal and implementer IDs, and nonblank plain text body limited to 4096 UTF-8 bytes. Reuse RA-ARS-01 trusted task-context qualification to reject mismatched scope, stale revision, unavailable assignment and self-evaluation. Context is independently supplied by the offline caller; neither sender nor context is authenticated. Reject claimed owner or authenticated agent provenance, unknown version, additional fields and accessors. Qualified messages remain inert proposals; no dispatch, write, merge or spending authority. No delivery, storage, replay protection, real routing or new resources. Next build bounded offline routing and deduplication reference. Tests added for all permitted outputs, invalid envelopes, byte boundaries, scope and authority. Local tests not run; CI/Codex pending. RA-ARS-04 remains partial.


## Balanced allocation controls

PR #242 merged. Operator screenshot demonstrated an invalid 182% slider sum in the deployed Agents view. Keep the edited role at the selected integer percentage and proportionally redistribute the remaining share across other roles, with deterministic largest-remainder rounding. If all other weights are zero, split the remainder evenly. Each normal input maintains exactly 100%; malformed inputs restore the last valid configuration. Existing fail-closed validation remains for invalid data outside the input path. Session pool and authority limits unchanged. Local temporary settings only. Tests cover each role and all integer settings 0–100, boundary cases, UI integration and session reset. Local tests not run; CI/Codex pending. No new cloud resources.


## RA-ARS-04B — Inter-agent message routing

PR #243 merged; main CI #675 succeeded and Worker #510 was in progress at inspection. PR #242 main CI #673 and Worker #508 succeeded. Add deterministic offline route preview reusing RA-ARS-04A envelope and sender task-context qualification. Explicit immutable output-to-role matrix: forum proposal to planning; plan proposal to implementation and evaluation; implementation proposal to evaluation; evaluation report, plan feedback and defect report to planning. Each preview accepts one independently supplied recipient role scope, requiring exact repository, pinned plan SHA and task ID equality. Recipient metadata is a reference role inbox, not authenticated identity or actual assignment. No direct dispatch, delivery, write, merge or spending authority; even plan proposals cannot authorize implementation. Cross-task mappings require a later reviewed policy. No broadcast, persistence, network calls or replay protection. Tests cover the full output/recipient matrix, invalid sender and recipient scopes, immutable snapshots, accessor rejection and authority flags. Local tests not run; CI/Codex pending. Next bounded offline message history and deduplication (RA-ARS-04C). No new cloud resources.
