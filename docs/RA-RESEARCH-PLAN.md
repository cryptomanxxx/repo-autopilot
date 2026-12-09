# RA-RESEARCH-PLAN — repository milestone tracking

Initial Research Plan subtab shows a curated selection of RA-CLOUD and RA-SYMPHONY milestones and future plan-tracking work for Repo Autopilot only. No plan is invented for other repositories. A check indicates a mapped PR with merged state and valid merge timestamp in the existing repository-scoped dashboard sample; it does not establish scientific validation, runtime availability or acceptance of a broader milestone. Open green CI is not completion. Missing, invalidated, or failed evidence remains unknown. Manual refresh reuses the bounded dashboard loader; old PRs can fall outside the sample. No new polling, live agent action or authorization. The current mapping is static, not exhaustive, and does not discover new milestones automatically.

Next: versioned per-repository manifests with stable milestone IDs, acceptance criteria, PR references and validation state; independently fetch exact mapped PRs with bounded authenticated reads, preserve historical evidence, then refresh on verified merge events including agent merges. Distinguish implementation merged from validated research results. Require explicit evidence mapping rather than title matching or agent self-certification. Three synthetic tests added; local tests not run. RA-SYMPHONY-03 durable session journal remains pending.

## Dynamic manifest and exact evidence

Each repository owns a version 1 research-plan.json at its default branch root. Read the manifest at a pinned head through the signed-in GitHub App token, validate group/source/unique milestone IDs, and check up to 24 exact PR references independently of the recent dashboard sample. A check requires merged=true, closed state, merge timestamp and matching base repository/default branch. This does not verify acceptance criteria, scientific results or ancestry after a revert. Unmapped milestones are explicit. The initial manifest is curated, not a complete extraction of every research document. Visible plan checks the existing webhook version counter every 15 seconds and reloads on change; no guaranteed immediate update if webhook delivery is absent. Manual refresh remains available. No agent dispatch. Local tests not run.

## RA-GRAPH-01 — responsive research map

Graph is the default view, with a retained List alternative. Repository root, research tracks and clickable milestone nodes are generated from the same authenticated manifest and verified PR evidence. The graph is a grouped membership map, not a dependency DAG. Green means verified merge; blue means open PR (not active agent); dashed amber means unavailable evidence; gray means unmapped. Text and symbols distinguish states without color. A selected node exposes its full manifest label and source roadmap / PR links. Summary counts measure merge evidence, not scientific completion. Responsive CSS and native buttons support touch and keyboard use. No new backend calls, dependencies, inference, agent actions or polling. Later: dependency schema and validation, zoom/pan, filters, board and authenticated agent activity. Two synthetic UI tests added; local tests not run.

## RA-GRAPH-02 — interactive network navigation

Adds Network alongside default Graph and List. Deterministic non-overlapping repository/track/milestone positions and SVG membership edges; native scroll/swipe panning and keyboard scroll, bounded 50–175% button zoom and reset. Shared evidence inspector and status colors. No invented research dependencies, new API requests, external libraries or agent execution. Viewport resets when the network is rebuilt; pinch zoom and freeform drag are not implemented. Two synthetic layout/UI tests added; local tests not run. Next: search/filter, board, explicit dependency schema and evidence mapping.

## RA-GRAPH-03 — research search and filtering

Local case-insensitive substring search across milestone IDs, labels, track names and PR numbers, combined with exact track and evidence-state filters in Graph, Network and List. Empty groups are hidden and no-match state is explicit. Summary counts remain repository-wide; a separate visible count reports filtered milestones. Filters persist across view changes and same-repository evidence refresh, reset on repository scope clear/change, and hidden selections are cleared. Network layout is rebuilt on filter changes, resetting its viewport. No additional GitHub calls, dependencies or agent actions. Two synthetic regression tests added; local tests not run. Next: Board and explicit research dependency schema.

## RA-GRAPH-04 — Research Board

Adds a responsive read-only Board alongside Graph (default), Network and List. Four evidence columns (unmapped, open PR, unavailable evidence, verified merged implementation) contain each filtered milestone exactly once, with track and PR labels, visible counts, explicit empty columns and shared evidence inspector. Unknown states are grouped under unavailable evidence, never verified merged. Existing local filters and snapshot refresh drive all views. No drag-and-drop state mutation, workflow dispatch, extra API requests or scientific acceptance inference. Two synthetic regression tests added; local tests not run. Next: explicit research dependency schema and validation.

## RA-GRAPH roadmap and merge evidence

The dashboard distinguishes Open Astronomy Lab's post-merge CI workflow from its tracked queue and FITS experiment workflows. Each run must be an exact merge-SHA push to `main` in that repository. Missing or partial workflow evidence cannot produce a green CI badge. The Experiment column preserves failures separately, with links in PR details. This is display evidence, not merge authorization or a scientific result, and it does not change repository workflows or other repositories' CI aggregation.

| Milestone | Scope | Historical PR evidence |
|---|---|---|
| RA-GRAPH-01 | Responsive map and evidence inspector | [#143](https://github.com/cryptomanxxx/repo-autopilot/pull/143) |
| RA-GRAPH-02 | Network visualization and navigation | [#144](https://github.com/cryptomanxxx/repo-autopilot/pull/144) |
| RA-GRAPH-03 | Local search and filters | [#145](https://github.com/cryptomanxxx/repo-autopilot/pull/145) |
| RA-GRAPH-04 | Read-only evidence board | [#146](https://github.com/cryptomanxxx/repo-autopilot/pull/146) |
| RA-GRAPH-05 | Explicit dependency schema, unknown/self/cycle checks and read-only dependency visualization | Unmapped; planned |
| RA-GRAPH-06 | Authenticated agent-to-milestone activity evidence | Unmapped; planned |
| RA-GRAPH-07 | Dependency-aware candidate selection subject to authorization and budget gates | Unmapped; planned |

PRs 143–146 were independently checked as merged with successful CI and clear Codex review. The mappings record delivered implementation only, not verified production behavior. Planned phases do not authorize agent execution or cloud spending. No dependency edges have been invented. Existing manifest milestones remain unchanged; local tests not run for this documentation/manifest increment.

## RA-GRAPH-05A — explicit dependency contract and merge prerequisite assessment

Version 1 accepts optional `dependsOn` arrays (maximum 16 distinct milestone IDs per item). Omission means unknown prerequisites; an explicit empty array declares none. Unknown IDs, self edges, duplicates, malformed arrays and cycles invalidate the whole manifest before PR reads. Cross-track references are allowed only within the same manifest. A bounded transitive traversal assesses all declared prerequisites: waiting if any prerequisite lacks a verified merge, unknown if any declaration is absent, otherwise merge-prerequisites-met. A merged intermediate cannot conceal a missing transitive prerequisite. The item’s own merge state remains independent. These are merge-evidence assessments, not scientific readiness, parallel execution safety or authorization. The RA-GRAPH sequence is explicitly declared as a proposed conservative implementation order; other tracks remain undeclared. The node inspector shows prerequisites even when filtered out, and waiting nodes carry a text marker. Network edges still show membership; dependency edge rendering and candidate scheduling remain separate increments. No extra API reads, agent dispatch or cloud resources. Four regression tests added; local tests not run.

## RA-GRAPH-05B — dependency network overlay

Network now displays explicit directed prerequisite-to-dependent arrows separately from solid membership links. Cyan dashed arrows identify a prerequisite with verified merge evidence; amber dashed arrows identify missing verified merge evidence (not scientific readiness). Filtering renders only links with both endpoints visible, counts links touching exactly one hidden endpoint, and retains full prerequisite information in the node inspector. The overlay can be hidden and shown. Deterministic gutter routing is bounded and keeps nodes in their existing positions; dense links can share segments or cross. No inference of undeclared dependencies, additional GitHub calls, scheduling, authorization or agent dispatch. Two synthetic regression tests added; local tests not run. Next: review and register the completed dependency visualization milestone, then map further explicit prerequisites and design read-only candidate planning.

## RA-GRAPH-05C — milestone node PR links

Graph and Network display direct repository-scoped PR links beneath each mapped milestone ID, with a separate native selection button and explicit unmapped placeholder. Larger network card geometry preserves link space and node separation. Improved light text and green check contrast in dark mode. A mapped link does not imply a verified merge; state remains independently derived. RA-GRAPH-05 is mapped to merged PR #150 (dependency visualization), building on merged PR #149 (dependency contract and assessment); manifest v1 retains one PR per milestone. Existing Board and List modes are preserved. No new API calls or agent actions. Regression coverage added and existing network test adapted; local and production browser tests not run.

## RA-GRAPH-06A — Symphony activity projection reference

An isolated server-side reference projects journal-shaped observations into agent ID, milestone ID, optional PR number, observation time and status. Exact repository, session and pinned manifest revision binding, known milestone IDs, monotonic per-agent revisions/times, immutable assignment, terminal fencing and a bounded current reservation ceiling are checked. Stale nonterminal observations (over 60 seconds) and nonterminal observations at or beyond the session deadline become unconfirmed, never silently completed/cancelled. The 60-second threshold is a proposed design value, not measured provider behavior. The caller must independently authenticate journal observations and session authority: the reference performs no authentication itself and always returns liveVerified=false and dispatchAuthorized=false. The supplied PR number is an unverified association, not merge evidence. No durable journal, production route, browser activity overlay, polling, inference or dispatch exists in this increment. An empty reference journal is not proof of no active agents. Six synthetic tests added; local tests not run. RA-GRAPH-06 remains unmapped until authenticated activity integration is available. Next: durable journal and authenticated read/reconciliation, then scoped UI activity overlay with expiry and explicit unavailable state.

## Multi-PR milestone progress evidence

Manifest v1 optionally accepts `progressPrs` (up to eight distinct positive integer PR references per milestone, excluding the existing `pr` completion reference). The existing global cap of 24 distinct PR reads includes both kinds. Existing manifests remain valid. Exact PR scope checks apply to both kinds. Without a completion mapping, verified open or merged progress PRs yield partial evidence; solely unverified references yield unverified status. Progress never satisfies dependency gates or establishes milestone completion, even if all progress PRs merge. A completion mapping continues to determine its own evidence state. Graph/Network show separate clickable progress links and explicit PR assignment or prerequisite placeholders; Board adds a partial evidence column, List and inspector include progress evidence, and search includes progress PR numbers. Network card height expands for multiple links. Registered historical PRs #149 (RA-GRAPH-05), #152 (RA-GRAPH-06), #153 (RA-SYMPHONY-4) as partial evidence; #150 remains the existing completion mapping for RA-GRAPH-05. Registration is explicit through the default-branch manifest, not automatic inference, reservation or agent activity. A merged reference does not prove scientific acceptance. Four additional synthetic tests; local and production browser tests not run. Exact PR read count rises with distinct registered references but stays within the existing cap. No agent dispatch or new infrastructure.

## Automatic Research PR Mapping — offline proposal reference

The reference proposes a progressPrs addition only for an existing reserved/running agent, exact repository/session/plan and agent revisions, unexpired unstopped session, and an open same-repository PR targeting the selected default branch with the exact task-controller-supplied symphony/ branch and head SHA. Existing references and extension fields are preserved; conflicts across milestones, duplicate agent associations, invalid manifests and existing capacity limits reject proposals. Repeated same-milestone mappings are idempotent. Completion references are never assigned automatically. The proposed branch prefix is a design convention, not authentication. All inputs are caller-supplied; a trusted host must independently bind manifest bytes to the pinned SHA, authenticate the journal and assignment, verify PR metadata and enforce revision fences at commit time. No production caller, write capability, journal binding, API reads or agent dispatch. Six synthetic tests added; local tests not run. Next: authenticated reconciliation and transactional PR binding, then reviewed manifest update flow with conflict handling and cost gates.

## RA-RESEARCH-PLAN-4 — live PR tracking, phase A

Open same-repository PR authors can declare one exact existing milestone on a standalone `Research-Milestone: RA-RESEARCH-PLAN-4` line in the PR body. The authenticated plan endpoint adds a bounded single read of up to 30 recently updated open PRs targeting the default branch; up to eight provisional links per milestone. Forks, unknown or ambiguous declarations and already registered references do not produce new links. The declaration is not authenticated task assignment, merge evidence or authority. Purple open links and outlines appear in Graph/Network; Board, List, inspector and search expose the association. The existing 15-second webhook-version check is reused, with a three-minute fallback while visible; no additional timer. Actual latency depends on webhook delivery, browser scheduling and GitHub availability. Closed PRs disappear from this provisional view; historical evidence still requires explicit manifest registration. PR #155 is registered as progress on new milestone RA-RESEARCH-PLAN-4; PR #156's declaration will be discoverable only once this feature and milestone are deployed, and while it is open. No automatic writing, CI/Codex color projection or authenticated assignment yet. Three regression tests added; local/browser tests not run. One additional GitHub list read per plan refresh; no new infrastructure or agent execution.

### Live PR tracking — production acceptance probe

Register merged PR #156 as historical progress on RA-RESEARCH-PLAN-4. This follow-up PR declares `Research-Milestone: RA-RESEARCH-PLAN-4` in its body to exercise the deployed read-only discovery path. Acceptance: with the graph visible on deployed revision 4ec24fd, the new open PR appears on the existing milestone with a purple provisional link without manual refresh, subject to webhook delivery, the 15-second version check and three-minute fallback. Existing merged #155 remains visible and the milestone does not gain completion evidence. Record actual observed results separately; this PR does not claim successful production acceptance. No extra API reads, timers, agent dispatch or infrastructure changes.

## RA-GRAPH-08 — animated change detection

Operator screenshot showed open PR #157 on RA-RESEARCH-PLAN-4 with a purple link in deployed revision 4ec24fd. This confirms live discovery and rendering, not exact webhook latency or whether a manual refresh occurred. Register merged #157 as historical progress. Client-local snapshot comparison detects newly observed PRs, verified completion changes, new milestones and other evidence changes, independent of filters. No initial-load animation; no cross-repository or signed-out history. Live discovery failures do not imply closure or newly created PRs on recovery. Purple new-PR, green completion and amber generic update signals use three gentle 1.5-second pulses, with static labels/outlines for up to 15 seconds and reduced-motion support. Latest observed batch remains in a textual summary and can be highlighted again manually; replay does not clear filters or navigate. Graph, Network, Board and List share the highlight behavior. Re-rendering within the highlight window may restart the CSS pulse, but the original expiry remains bounded. No extra network requests, persistent client storage or agent activity. Seven tests added; local and production browser tests not run. CI/Codex lifecycle colors remain future work.

### PR #158 review corrections

The change signature now includes order-normalized direct prerequisites, waiting prerequisites and undeclared prerequisites; null remains distinct from an explicitly empty declaration. Manual highlight replay updates existing visible nodes in place rather than rebuilding the view, preserving Network zoom, pan and selection. Two regression tests added. Automatic full snapshot refresh can still rebuild the network. CI and renewed Codex verification pending.

## RA-GRAPH-09 — Activity Stream

Adds ninth Autonomous Research subtab with compact single-line color-coded events, newest source timestamp first, local time, PR/run reference and short commit. Uses the existing repository-scoped recent dashboard sample (default six PRs and 15 workflow runs, expandable through Dashboard); deduplicates observable PR activity and shows at most 200 events. Workflow rows describe the latest observed run state at GitHub's updatedAt, not a complete transition history. Reuses existing 15-second version polling only while Activity Stream is visible and a three-minute fallback, with existing cached dashboard reads; manual refresh remains available. No persistent event journal, SSE, new timer, live agent telemetry or invented correction/reply/resolve events. Incomplete histories and earlier snapshots explicitly labeled. No new backend endpoint or autonomous action. Five synthetic tests plus navigation updates; local/browser tests not run. Future authenticated agent lifecycle events and durable history are separate work. The new milestone remains incomplete until broader activity coverage and production acceptance.

## Manifest capacity regression — bounded evidence separate from schema

Operator screenshot on deployment c22df7f showed Invalid research plan manifest. Main contained 26 distinct PR references, exceeding the original 24-reference schema cap. Preserve all references: schema capacity now 120 distinct PR numbers (existing item, byte and per-milestone limits retained), separate from evidence reads. Home repository requests may read 36 distinct PRs because no installation discovery is needed; other repositories retain the previous 24-read budget to allow access lookup. Exact completion mappings are prioritized ahead of progress mappings. Unsampled references are explicitly unverified, never merged or omitted; the UI labels partial read coverage. No extra timers, new infrastructure or paid fallback. The real checked-in manifest is now tested in CI for validation and fit within the home read budget, preventing the same silent regression; future pagination is required before exceeding that budget on this repository. Historical #164 and #165 are recorded as partial evidence; resulting 28 references fit. Existing 24 cap statements above describe historical implementation. Four regression tests added, local and production browser tests not yet run.

## RA-GRAPH-09 — Codex current-head evidence visibility

Operator feedback on PR #175: the activity timeline made it hard to distinguish latest-head clearance from earlier review evidence. Add a prominent read-only Codex Review Status panel before the activity timeline showing current head and original Codex evidence commit. Exact full SHA clearance is green; a matching abbreviated source SHA is explicitly labeled a prefix and full SHA unverified, never expanded from a PR-wide reaction or synthesized activity event. Older evidence, pending review, findings, missing or incomplete evidence remain distinct. The compact Codex column also distinguishes exact clearance from unverified SHA. Existing manual merge policy and backend readiness are unchanged; this display is not independent R10 evidence. Two regression tests added, local and browser tests not run. No additional requests, costs or manifest PR references; structured mapping deferred pending pagination.

## RA-RESEARCH-PLAN-4 — Paginated research evidence foundation

Introduce explicit bounded evidence pages on the existing authenticated research-plan endpoint using offset and expected default-branch revision (sha). Completion references remain prioritized, each page independently reads at most 36 home / 24 external exact PRs, and continuation rejects revision drift before reading the manifest. Page metadata identifies the attempted references and next offset; unsampled references remain unverified. No automatic page loading or accumulation in the browser yet, no extra polling, no raised read limits or manifest references. Existing manifest-fit CI guard is retained until the consumer can traverse and combine pages safely. Three synthetic tests added; local tests not run. Next increment: explicit user-controlled continuation, scoped accumulation, dependency recomputation, refresh invalidation and registration of deferred historical PRs only after end-to-end coverage. No new infrastructure or permissions.

## RA-GRAPH-09 — GitHub PR-scoped Codex prefix resolution

Use the already authenticated GitHub PR commits API response to resolve a seven-to-39-character Codex clearance prefix only when the list is below its 100-entry cap, contains valid distinct full SHAs, includes the current head, and exactly one SHA matches the prefix and equals the current head. Keep original source prefix separate from resolved SHA. Existing head recheck discards resolution on concurrent change. The dashboard distinguishes green exact-source SHA from green unique PR-scoped prefix, pending and unverified evidence. This proves uniqueness only within the returned complete PR commit list, not the whole repository object database or independent positive review attribution under R10. No extra GitHub reads, polling, permission, manifest references or merge policy changes. Three regression tests added; local/browser tests not run.

## RA-RESEARCH-PLAN-4 — Manual paginated evidence accumulation

Add Load more evidence to the research plan, one explicit continuation at a time. Browser verifies exact repository/default branch/revision, manifest structure, ordered disjoint references and expected page size, then recomputes all milestone and transitive dependency states from accumulated observations. Failed, changed or expired evidence resets rather than mixing revisions. Existing version polling and three-minute refresh reset accumulation; no automatic continuation or new timer. Previously checked references are historical observations within one bounded refresh window, not atomic live evidence or authorization. Existing 36/24 read limits and manifest-fit guard retained for this increment. One regression test covers cross-page accumulation and rejection of mismatches. Local/browser tests not run. Next increment: update real manifest traversal CI guard to require all pages within budget and register deferred PRs, after this consumer is reviewed.

## RA-RESEARCH-PLAN-4 — Paginated capacity acceptance and deferred registrations

After merged backend #177 and browser accumulation #179, replace the single-page manifest-fit CI guard with a full traversal guard exercising actual manifest data, server reader and browser accumulator at both existing budgets (36 home, 24 external). Assert each page stays within budget, traversal terminates within the expected page count, every distinct reference is read exactly once, cumulative coverage is complete, and every milestone and progress mapping retains correct synthetic state. The schema cap remains 120 and per-milestone cap remains eight. Register six verified merged PRs as partial progress only: RA-SYMPHONY-14 #174/#175 (ruleset-aware diagnostics and experiment archive), RA-GRAPH-09 #176/#178 (Codex visibility and scoped prefix resolution), RA-RESEARCH-PLAN-4 #177/#179 (pagination backend and frontend). Preserve all 36 existing references; new total 42, expected pages 36+6 home and 24+18 external. No completion milestone promoted. No runtime budget increase, automatic continuation, infrastructure or permissions. Synthetic CI traversal is not a production acceptance test; local/browser tests not run. After merge and deployment, manually load page two and verify 42/42 coverage and six mapped merged progress references. Existing refresh invalidation still applies.

## RA-RESEARCH-PLAN-4 — Production observation and automatic evidence coverage

Operator screenshots on revision 2e6bce60fb40 show 36 of 42 attempted references before manual continuation; afterward the continuation button and limited-coverage warning disappear and four graph milestones report evidence updates (RA-GRAPH-05/06/08/09). This supports successful UI continuation, not verification of every individual PR response. Add persistent attempted/total percentage and attempted-but-unverified count, plus loading feedback. Each existing visible refresh now traverses sequentially at most five pages, up to 120 distinct references, preserving 36/24 per-request budgets, stopping on hidden view, scope change, revision mismatch, failure or three-minute window expiry. No parallel page loading, new polling timer, automatic retry within traversal or new infrastructure. Existing periodic refresh remains; additional reads per refresh are expected and bounded, not a guarantee of zero quota impact. Manual continuation remains available for an interrupted partial snapshot. Three regression tests added; local/browser tests not run. No completion or R10 authority inferred from coverage.

### PR #181 Codex P2 correction

Separate pending evidence accumulation from the committed graph snapshot. During refresh preserve the last loaded graph and change baseline, show progress independently, and publish the accumulated result once at the end of traversal (including explicitly partial interrupted results). Do not compare intermediate pages with previous complete observations. On failure discard pending data; session/repository clear resets both. Regression covers unchanged refresh and newly observed open PR after intermediate loading. Local tests not run.

## RA-GRAPH-06A — Owner-authenticated read-only Symphony journal bridge

Add a read-only bridge to the existing owner-authenticated research-plan route, home repository only, on the final evidence page. Read existing SQLite session slot through the existing ChatStore RPC (no new namespace, migration, schema creation, journal writes or alarms). Validate repository and pinned plan SHA, assigned milestones, revision, clock, bounded unique agent observations and active reservation scope. Project only sanitized reference activity, never live verification or dispatch authorization. Missing journal is explicitly no-reference-session, not zero live agents; malformed or unavailable journal fails closed. Stop/clock fault marks active observations unconfirmed. The existing journal remains offline and no production writer is activated; next increment is graph rendering and independently authenticated observation ingestion after separate qualification. One extra DO RPC per complete plan refresh, no extra GitHub reads, new resources or permissions. Regression tests added; local tests not run. RA-GRAPH-06 remains partial and RA-GRAPH-07 remains dependent.

## RA-GRAPH-06B — Reference agent activity visualization

Render the owner-scoped journal bridge result in the existing research plan, with exact repository/plan revision validation, bounded unique agent records, neutral historical labels, per-milestone observation count in graph/network/board/list, and agent ID, reported PR, status at observation and timestamp in the inspector. No live agent count, status promotion, dependency satisfaction or dispatch authority. Missing session and unavailable evidence explicitly distinguished. No additional polling, requests or resources. Register merged #182 as partial progress; RA-GRAPH-06 remains incomplete until independently authenticated actual agent observations and production acceptance. Regression added; local/browser tests not run.

## RA-GRAPH-06C1 — Signed agent observation verification reference

Verify ECDSA P-256/SHA-256 signatures over a domain-separated fixed-order observation tuple. Require independently supplied assignment-specific public-key binding, exact repository/session/plan/milestone/agent and both journal revisions, 30-second report freshness, bounded validity and non-revoked binding, active session/reservation, immutable assigned PR and valid reference transition. Reject unknown fields and return only a reference event, never permission to write or dispatch. A valid signature authenticates possession of the bound private key, not the truth of process activity. Production key issuance, revocation, trusted clock, atomic revision-and-binding compare/write, durable replay protection, terminal reconciliation after expiry, authenticated transport and actual process qualification remain pending. No endpoint, credential provisioning, new resources or execution. Five synthetic tests exercise real Web Crypto signatures; local tests not run. Register verified merged #183 as partial progress; no completion promoted.

### PR #184 Codex P2 correction

Capture a frozen independent observation from exact own data properties before validation and asynchronous signature verification. Reject accessors and unexpected own fields, including nonenumerable/symbol fields. Serialization, assignment checks, returned event and reported timestamp use the same validated primitive snapshot. Two regression tests cover concurrent mutation and accessor/hidden-field rejection. Local tests not run. Future production ingestion must still atomically recheck trusted session and key binding; no authority or live activation added.

## RA-GRAPH-06C2 — Durable signed observation ingestion reference

Add an isolated SQLite reference using the existing Symphony session/history schema, with immutable assignment public-key registration and irreversible revocation by a trusted offline caller. Verify signatures outside the synchronous transaction; atomically reread and compare exact persisted session and binding snapshots, recheck clock/freshness/deadline, then update session, history and sanitized receipt in one rollback transaction. Concurrent submissions or replay after restart cannot record the same revision twice. No production caller, endpoint, credential provisioning, dispatch, migration or new resource. Four tests cover concurrent/restarted replay, revocation/stop races, receipt rollback, expiry and input mutation. Local tests not run. Trusted production key issuance, monotonic clock qualification, terminal reconciliation after expiry, authenticated transport and real process evidence remain pending. Register verified merged #184 as partial progress; RA-GRAPH-06 remains incomplete.

## RA-GRAPH-06C3 — Signed observation wire transport reference

Add a bounded canonical UTF-8 JSON envelope (4096 bytes) carrying the existing signed observation tuple and fixed 64-byte ECDSA signature as lowercase hex. Sender snapshots data before signing with a non-extractable assignment key; receiver rejects malformed UTF-8, unknown fields, duplicate keys and noncanonical encodings before invoking the existing isolated journal. Durable signature, scope, revocation and revision checks remain authoritative. Return only a minimal scoped reference acknowledgment; no private key, raw receipt, command or live authorization. Four tests cover end-to-end cryptographic/SQLite round trip, replay, malformed envelopes, tampering, wrong key, revocation and sender mutation. Local tests not run. This is a byte-level in-process transport reference, not a deployed authenticated network channel; production process identity, trusted key provisioning, network transport, bounded admission, clock and real agent qualification remain pending. No new endpoint, binding, permissions or resources. Register verified merged #185 as partial progress; RA-GRAPH-06 remains incomplete.

## RA-GRAPH-06C4 — Controlled cross-process integration experiment

Add a fixed synthetic Node child process generating its own ephemeral non-extractable signing key and one canonical signed observation. Parent test invokes only the fixed script with empty environment, no shell, bounded output and timeout; enrolls the returned public key solely under local test trust, then exercises existing durable ingestion, replay rejection, persisted journal read, server projection and browser graph model. Verify stale activity becomes unconfirmed, wrong plan is unavailable and milestone evidence remains partial. No LLM, external network call, production enrollment, endpoint, deployment binding or new cloud resource. This is a genuine process-boundary test with synthetic activity, not an actual AI agent or production authentication proof. One integration test added; local tests not run. Register verified merged #186 as partial progress; RA-GRAPH-06 remains incomplete.

## RA-GRAPH-06D1 — Owner-triggered runtime crypto diagnostic

Expose a fixed synthetic Web Crypto and wire protocol diagnostic through existing authenticated owner-only home-repository POST route with Origin/CSRF checks and single-flight lock. No arbitrary observation input, external requests, production keys, journal writes, new binding or resource. Test valid signature, tampering and replay against an advanced in-memory reference session. Return bounded booleans only, no live authority. Existing lock writes and request/CPU quota consumption apply; no claim of zero quota impact. Route test added; local tests not run. No UI trigger yet; production observation requires separate operator invocation after merge/deploy. SQLite integration and real agent identity remain unqualified in production. Register merged #187 as partial progress; RA-GRAPH-06 remains incomplete.

## RA-GRAPH-06D2 — Runtime diagnostic interface

Add a manual Symphony observation runtime diagnostic button for the existing home-repository owner-authenticated route. One request per click, no automatic polling or retry, suppress duplicate clicks, discard late results on scope/tab/logout clear. Validate synthetic-only response and three boolean checks, display a sanitized result without claiming live or production journal verification. Existing Worker request/CPU and lock storage usage applies. UI regression added; local tests not run. Production experiment pending operator invocation after merge/deploy. Register merged #188 as partial progress; RA-GRAPH-06 remains incomplete.

## RA-GRAPH-06D3 — Production runtime experiment 1 (operator observation)

- Date: 2026-11-30; operator screenshot `Screenshot_20261130-144804.png` shows local display time 14:48 (Europe/Stockholm context). No server-side timestamp or deployed commit is present in the screenshot.
- Environment: operator-reported published Repo Autopilot Cloudflare Worker, Research → Symphony → Observation runtime diagnostic; manually triggered after PR #189 merged. PR #188 supplies the runtime test and #189 the interface. Merge of #189 verified; merge commit `26382d30fed5ead08bd5e34c52db5a0541a7031d` is the associated source revision, not independently established as the deployed revision by the screenshot.
- Evidence: transcription of the operator-supplied screenshot, not an independently captured HTTP response or signed audit receipt. UI message: “Synthetic crypto checks passed — live agents and production journal not verified.”

```json
{
  "state": "reference-passed",
  "synthetic": true,
  "liveVerified": false,
  "dispatchAuthorized": false,
  "journalWriteAuthorized": false,
  "checks": {
    "signature": true,
    "tamperRejected": true,
    "replayRejected": true
  }
}
```

Result: 3/3 synthetic checks reported passed. Evidence supports runtime compatibility of ephemeral ECDSA P-256/SHA-256 signing, canonical wire encoding/decoding and verification, rejection of a modified signed observation, and rejection of replay against an advanced in-memory reference session. It does not establish durable replay rejection in the deployed SQLite journal, production enrollment, remote agent identity, actual AI execution, network transport, monotonic clock qualification, cost or quota measurements, or autonomous dispatch/merge authorization. The diagnostic uses existing Worker resources and lock storage; actual consumption was not measured. No additional experiment was executed while preparing this archive.

Next: qualify an isolated, bounded durable-storage diagnostic without writing synthetic activity to the production Symphony journal; independently verify deployed revision and archive both successful and unsuccessful outcomes. RA-GRAPH-06 remains incomplete. The manifest already contains eight progress references for RA-GRAPH-06 (schema maximum); do not remove historical references or promote completion merely to register #189 or this archive. Both are recorded here until a separately reviewed evidence schema extension is available.

## RA-GRAPH-06D4 — Isolated durable storage diagnostic

Add a manually invoked owner-only home-repository POST diagnostic using the existing ChatStore SQLite and transactionSync, fixed diagnostic-only table names and atomic namespace acquisition. Generate ephemeral keys, record a signed synthetic report, reread via fresh journal instances, reject replay and inject a receipt-write failure to verify rollback of session, history and receipt. Drop only the acquired diagnostic tables in a transaction; occupied namespace blocks without deletion, including after interrupted runs. No new binding, live journal writes, external calls or AI execution. Two Node SQLite tests added; local tests not run. Reopen is not an actual Durable Object restart; runtime compatibility, resource consumption and production results remain unverified. UI trigger follows separately. No manifest changes because the eight-reference cap is reached.

### PR #191 Codex P2 and CI correction

Initial CI run 46433196699 failed test 83 because the rollback injector matched a space after the receipt table name, but the actual INSERT uses an opening parenthesis. Both CI and Worker build workflows failed their test step. Match the actual INSERT with optional whitespace before the parenthesis. Keep original assertions and add a regression tracing actual successful SQL calls before the fault: two session updates, four history inserts and only one receipt insert; rollback must still be verified. No production execution; local tests not run.

### PR #191 second Codex P2 correction

CI runs 46433906114 and 46433906053 reported one failed test (524 passed, one skipped in the build log). The regression trace includes three successful session UPDATE calls: reservation, first observation and the second observation before the injected receipt failure. Correct the expected count to three; retain history and receipt counts and the independent rollback-state assertion. Local tests not run; new CI and Codex verification pending.

## RA-GRAPH-06D5 — Durable storage diagnostic interface

Add a manually triggered Symphony panel for the existing owner-only home-repository storage diagnostic. Display five validated boolean checks, count and sanitized JSON; warn on unconfirmed cleanup, reject inconsistent or authority-bearing results, prevent concurrent duplicate clicks and discard late results on scope/tab/logout clear. No automated retries, polling, new endpoint, binding or resource. The existing diagnostic creates and removes isolated tables in the existing SQLite database, consuming existing quota; no production journal writes. UI regression added; local tests not run. PR #191 merged with both P2 findings resolved and green CI. Manifest unchanged because the eight-reference cap is reached. Production experiment 2 and actual Durable Object restart qualification remain pending.

## RA-GRAPH-06D6 — Production storage experiment 2 (operator observation)

- Date: 2026-11-30; operator screenshot `Screenshot_20261130-151959.png`, local display time 15:19 (Europe/Stockholm context). No server timestamp or deployed commit appears in the screenshot.
- Environment: operator-reported published Repo Autopilot Cloudflare Worker, Research → Symphony → Durable storage diagnostic. Manually triggered after PR #192 merged. PR #191 provides the isolated SQLite diagnostic and #192 its UI. Verified merged source revision associated with #192: `464274e3e28e15bb7882b48247d2cb94d022e0d4`; exact deployment revision not independently established by the screenshot.
- Evidence: transcription of operator screenshot, not an independently captured HTTP response or signed audit receipt. UI message: “5/5 synthetic storage checks passed — live agents and production journal not verified.”

```json
{
  "state": "reference-passed",
  "synthetic": true,
  "liveVerified": false,
  "dispatchAuthorized": false,
  "journalWriteAuthorized": false,
  "checks": {
    "recorded": true,
    "readBack": true,
    "replayRejected": true,
    "rollback": true,
    "cleanup": true
  }
}
```

All five synthetic checks reported passed, including rollback following the two corrected P2 findings in PR #191. Combined with experiment 1, eight of eight reported checks passed across the two experiments; these are not statistical reliability measurements. Evidence supports signed ingestion, readback through fresh journal instances, replay rejection, rollback after an injected receipt-write failure, and cleanup of the isolated diagnostic namespace in the existing Cloudflare SQLite environment. It does not prove survival across a real Durable Object restart, independent cleanup inspection, production journal integration, remote agent identity, actual AI execution, trusted clocks, resource usage or autonomous authority. No additional experiment was executed while preparing this archive; no new resources or permissions added.

Next: qualify bounded persistence across separate authenticated requests, distinguishing fresh journal instances from an actual Durable Object restart; retain isolation and explicit cleanup controls. Verify deployment revision where available. RA-GRAPH-06 remains incomplete, and RA-GRAPH-07 remains dependent on it. Manifest unchanged because the eight-reference cap is reached; preserve all existing references.

## RA-GRAPH-06D7 — Cross-request persistence diagnostic backend

Three explicit owner-only home-repository POST phases (record/read/finish), one fixed isolated diagnostic namespace and one synthetic signed packet. Record stores public binding, signed packet and journal; read checks persisted receipt and session with new journal instances; finish requires read phase, rejects replay and atomically drops only diagnostic tables. Run ID correlates phases; no private key persists. Existing single-flight lock, no automatic retry, network calls, AI or additional bindings. Incomplete/occupied namespace fails closed; interrupted experiments may require separately reviewed manual recovery, not automatic deletion. Synthetic clock, not a real restart test or production agent identity proof. One SQLite integration test added; local tests not run. UI and production qualification pending. Manifest unchanged at cap.

## RA-GRAPH-06D8 — Cross-request diagnostic interface

Add three manual ordered phase buttons in Symphony, one request per click, home repository only, duplicate suppression, strict phase-specific synthetic result validation and matching run IDs across all three responses. Retain sanitized phase evidence in the current view; discard late responses on tab/repository/logout clear. Block further phases on invalid, blocked or mismatched result. No automatic retry or cleanup; interrupted runs may leave isolated storage requiring separate inspection. Complete phases in the same view without reload; no durable browser workflow recovery yet. Run ID comparison is client-side evidence correlation, not server-side phase authorization. No new resource, endpoint or AI execution. UI regression added; local tests not run. PR #194 merged; manifest unchanged at cap. Production experiment 3 pending.

## RA-GRAPH-06D9 — Production cross-request experiment 3 (operator observation)

- Date: 2026-11-30; operator screenshots `Screenshot_20261130-153801.png`, `Screenshot_20261130-153812(1).png`, `Screenshot_20261130-153829.png`, local display time 15:38 (Europe/Stockholm context). No server timestamps or deployed revision are visible.
- Environment: operator-reported published Repo Autopilot Cloudflare Worker, Research → Symphony → Cross-request persistence diagnostic. Three manually initiated phases after PR #195 merged. PR #194 supplies backend and #195 supplies UI. Associated merged source revision `e0ad5fe16c19d71d5816e2e28864b2357399d819`; exact deployment revision not independently established by the screenshots.
- Evidence: transcription of the cumulative operator screenshot, not independently captured HTTP traffic or signed audit receipt. Earlier screenshots separately show completion of phase 1 and phase 2. Final UI message: “3/3 phases passed — cross-request synthetic persistence observed; live agents and actual Durable Object restart not verified.”

```json
[
  {
    "phase": "record",
    "state": "recorded-reference",
    "runId": "7509df78ec693dddf7774e1030342b1f",
    "synthetic": true,
    "liveVerified": false,
    "dispatchAuthorized": false,
    "journalWriteAuthorized": false
  },
  {
    "phase": "read",
    "state": "read-reference",
    "runId": "7509df78ec693dddf7774e1030342b1f",
    "synthetic": true,
    "liveVerified": false,
    "dispatchAuthorized": false,
    "journalWriteAuthorized": false,
    "readBack": true
  },
  {
    "phase": "finish",
    "state": "reference-passed",
    "runId": "7509df78ec693dddf7774e1030342b1f",
    "synthetic": true,
    "liveVerified": false,
    "dispatchAuthorized": false,
    "journalWriteAuthorized": false,
    "replayRejected": true,
    "cleanup": true
  }
]
```

All three phases reported passed with identical run ID. Evidence supports preservation of a signed synthetic observation and corresponding journal state across separate authenticated requests, readback, rejection of replay and reported transactional cleanup. Combined experiments 1–3 reported 11/11 checks or phases passed (3 crypto checks, 5 storage checks, 3 cross-request phases); this is not a statistical reliability estimate or proof of independent checks. No independent cleanup inspection, process restart, elapsed persistence interval, monotonic clock, production journal integration, remote agent identity, actual AI execution, quota or monetary cost verification. No live dispatch or journal-write authority granted. No additional experiment executed while preparing this archive.

Next: design bounded restart/recovery qualification with explicit run binding at the server, safe inspection and recovery of interrupted diagnostic runs, and evidence distinguishing separate requests from a new Durable Object instance. No forced restart of the existing production object without explicit approval. RA-GRAPH-06 remains incomplete; RA-GRAPH-07 remains dependent. Manifest unchanged at eight-reference cap; preserve historical references.


## RA-GRAPH-06E1 — Local process replacement and research graph history

PR #197 merged after CI and Codex approval; disk-backed synthetic recovery regression across separate, gracefully exited Node processes. See [qualification plan](RA-GRAPH-06E1-RECOVERY.md). Not proof of abrupt interruption or a Cloudflare Durable Object restart. PRs #189–197 independently confirmed merged and restored as partial progress references under RA-GRAPH-06. Replace the eight-progress-reference per-node limit with the existing 120 unique-reference manifest ceiling; keep existing file size, milestone and paginated GitHub read budgets. Large graph/network/board cards show recent links or references and route to the complete milestone inspector; list and search retain history. No new resources or permissions. RA-GRAPH-06 remains partial, RA-GRAPH-07 remains dependent. Future PRs still require explicit manifest registration; open PR declarations remain provisional. CI pending for this change.


## RA-GRAPH — Inline progress history usability correction

Operator screenshot after #198 showed the compact card and #195–197 links, but the history button opened a distant inspector without visible feedback at the clicked location. Replace it with an inline toggle, bounded scrollable history, accessible expanded state and descending PR-number ordering (creation order proxy, not merge timestamp). Preserve expansion on same-repository refresh, keep the full inspector, and register merged #198 as partial progress. No extra GitHub reads, resources or completion authority. CI and production UI verification pending.


## RA-GRAPH-06E2 — Server-side recovery binding

PR #199 merged and registered as partial graph progress. Require explicit expectedRunId (32 lowercase hex characters) for read and finish across UI, owner-only home-repository API, Durable Object RPC and isolated diagnostic storage. Record must omit the ID; server generates it. Reject mismatches before journal construction or phase mutation; retain existing single-flight lock and transaction checks. Tests cover missing/malformed/wrong IDs, stale IDs after a new run, successful read/finish and disk-backed process replacement. Old clients must reload; interrupted slots are not automatically deleted. No live authority, new resources or production restart. CI and production qualification pending. Next: safe interrupted-state inspection and recovery.


## RA-GRAPH-06E3 — Interrupted state inspection (backend increment)

PR #200 merged and registered as partial progress. Add owner-only home-repository POST inspection using existing diagnostic lock; return empty, incomplete, occupied metadata or blocked, without journal construction or diagnostic mutation. Occupied metadata is not proof of recoverability; read must revalidate journal. No automatic cleanup or resume. UI integration and partial-slot recovery remain separate gates. Also unify completion, progress and provisional open PR ordering by descending number in graph/network/board/list/inspector; retain evidence labels and compact expandable history. CI and production verification pending. No new resources or permissions.


## RA-GRAPH-06E4 — Recovery control interface

PR #201 merged and registered as partial progress. Manual inspection in Symphony uses the existing owner-scoped endpoint and same client single-flight gate. Empty permits a new run; occupied metadata binds the run ID and enables manual read/revalidation even if stored phase is read; incomplete/blocked/invalid responses disable phase actions until another inspection. Finish remains explicit and requires successful current-view read. Preserve displayed evidence during inspection, sanitize metadata, suppress stale results after scope clear, and distinguish recovered read/finish from original three-phase evidence. No automatic cleanup, new resources or live execution. Browser evidence remains ephemeral; save before reload. CI/production verification pending; partial-slot repair and abrupt interruption qualification remain open.


## RA-GRAPH — Continuous recent PR association across merge

PR #202 merged and registered as partial progress. The existing read-only discovery now also samples up to 30 recently updated closed PRs on the selected default branch. Only closed PRs with a valid GitHub merged_at value, same-repository head/base, and exactly one known Research-Milestone declaration qualify. Merged declarations remain provisional associations, never completion evidence; registered manifest references take precedence and deduplicate the overlay. UI uses Merged (declared), descending PR order and merge-transition highlighting. Closed unmerged PRs are excluded. Existing per-node discovery bound remains eight; bounded recent discovery is not permanent historical storage. Continue explicit manifest registration in subsequent PRs. Closed discovery failure is surfaced separately. No writes or new cloud resources. CI and production verification pending.


## RA-GRAPH-06E5 — Production experiments 4 and 5 (operator observation)

Date: 2026-11-30, local display time 16:53–17:06 Europe/Stockholm. Operator screenshots of the published Symphony interface; associated main revision `047c1fde4c4c4994d3521471a5b909b4340188c0`. CI and Agent chat Worker workflow 46454591639 reported success; exact running revision not independently established. Full displayed JSON transcribed in [experiment archive](RA-GRAPH-06E5-EXPERIMENTS-4-5.json), not raw HTTP or independently signed audit evidence. PR #203 registered as partial progress.

- Experiment 4: run `d647fa478562aec5fc1f0a0a8c64a37c`. Initial empty inspection, record/read/finish all reported success, matching ID, readBack/replayRejected/cleanup true. Subsequent inspection returned empty. No client reload recovery evidenced in this run.
- Experiment 5: run `eda20798bf5fb819c5d717ba2610d7ba`. Empty inspection before recording; record response at 16:59; operator followed reload procedure, fresh view at 17:01 contained only occupied inspection with identical ID and storedPhase recorded; manual read at 17:02 and finish at 17:03 reported success. Final message distinguished recovered synthetic experiment from original three-phase evidence. readBack/replayRejected/cleanup true. Separate manual post-finish inspection at 17:06 returned state empty; no isolated diagnostic tables detected by the inspection. The initial empty inspection is shared with the experiment 4 after-check, not an additional independent observation.

Conclusion: operator-observed client interruption recovery in deployed diagnostic interface, with server-side run correlation, persisted synthetic state readback and reported replay rejection/cleanup. Browser reload is not a Durable Object restart; no live agent identity, actual dispatch, production journal integration, abrupt server interruption, actual cost or quota measurement verified. No statistical reliability claim. No new cloud resources or extra execution during archival. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent. Next: design bounded abrupt-interruption tests and instance identity evidence without forcing production restart.


## RA-GRAPH-06E6 — Abrupt interruption qualification (local test increment)

PR #204 merged and registered as partial progress; experiments 4 and 5 archived. Add isolated Node/SQLite fault-injection regression tests in test/agent-abrupt-recovery.test.js. Terminate only disposable child processes with SIGKILL after successful record/read and before response emission, during initial namespace transaction after metadata insertion, and during cleanup after the first table drop. Independent child processes inspect and revalidate the same temporary disk database; assert exact signal, no acknowledged result, retained run identity, duplicate record rejection, transaction rollback, replay rejection, cleanup and unrelated sentinel preservation. Windows explicitly skipped because POSIX signal semantics are required. No runtime fault hooks, production code changes, new resources or forced Cloudflare restart. CI pending; local tests not run. This does not cover every interruption boundary, especially committed partial initialization between journal transactions or lost finish acknowledgement. Next: qualify partial initialization and safe recovery, then introduce non-authoritative per-instance identity evidence. RA-GRAPH-06 remains partial and RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E7 — Partial initialization qualification

PR #205 merged and registered as partial progress. The previous inspection could report occupied when all five tables and metadata existed but journal initialization was incomplete. Add bounded read-only row cardinality checks (session 1, history 3, binding 1, receipt 1) before reporting occupied. This is a structural check only, not cryptographic or semantic validation; existing read phase remains required. Incomplete results disable phase actions in the existing UI. Add isolated SIGKILL tests after the first four committed initialization transactions (namespace, session, reservation, public binding), assert preserved snapshots and blocked record/read/finish, no deletion, unchanged unrelated sentinel. No automatic repair or cleanup, no new resources or permissions. CI pending, local tests not run. Next: design explicitly authorized recovery for partial slots with durable evidence preservation and identity binding, and qualify lost finish acknowledgement. No production restart. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E8 — Safe partial state recovery (internal reference)

PR #206 merged and registered as partial progress. Introduce a separate internal recovery function, not exposed to HTTP, RPC, UI or the existing phase dispatcher. Recover only the fourth committed initialization boundary: exact synthetic session and reservation history, existing public binding, no receipts, matching recorded run ID and original canonical signed packet. Existing ingestion verifies the signature and atomically commits the observation; metadata is fenced in each ingestion transaction and the caller must serialize the slot. No new key, replacement identity, deletion or repair of earlier incomplete boundaries. Tests exercise all four SIGKILL boundaries, incorrect/missing IDs, direct dispatcher rejection, duplicate recovery, tampered signatures, retained historical snapshots and read/finish after successful recovery. CI pending; local tests not run. Earlier boundaries lack the original persisted public key and remain blocked. Next: qualify owner-authorized recovery interface and lost finish acknowledgement separately. No production recovery endpoint, new resources or actual Cloudflare restart. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E9 — Authorized recovery backend

PR #207 merged and registered as partial progress. Separate owner-only POST recovery route requires home repository, explicit confirmRecovery true, and exact 32-character run ID; existing origin/CSRF checks and shared diagnostic lease apply. Private per-instance busy guard serializes inspect, record/read/finish and recovery across async crypto even if the HTTP lease expires. Inspection exposes only run ID and recoveryCandidate true for structural 1/2/1/0 recorded slots, still classified incomplete; no claim of signature validity. Recovery revalidates exact state using the E8 reference function. No automatic retry, deletion, new keys, production journal access or new resources. API tests cover invalid requests, CSRF/origin, lock contention and release; abrupt tests cover candidate metadata. UI deliberately unchanged; next increment will expose explicit confirmation and candidate identity. CI pending; local tests not run. No production recovery experiment or actual Cloudflare restart yet. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E10 — Recovery control interface

PR #208 merged and registered as partial progress. Display a recovery control only after a manual inspection returns incomplete with valid candidate metadata and run ID. Require a separate checkbox confirmation, consume it on submission, bind to the inspected identity, share the existing busy gate, discard stale responses after scope clear, and accept only matching recovered-reference with all synthetic/no-authority flags. Successful recovery enables manual read/revalidation, then explicit finish; blocked or invalid responses require fresh inspection. Retain sanitized evidence in the current view only. New UI regression covers confirmation, mismatch, late response, read/finish and malformed candidate. CI pending; local tests not run. No automatic recovery, deliberate production interruption, new resources or live execution. Experiment 6 requires a separately reviewed bounded way to produce a recoverable synthetic slot; an empty inspection alone cannot exercise recovery. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E11 — Controlled partial recovery experiment (backend)

PR #209 merged and registered as partial progress; initial CI failure due to missing existing DOM fixture IDs corrected and current code approved by Codex. Add separate owner-only POST preparation endpoint requiring home repository and confirmPartialSetup true, existing CSRF/origin checks, shared lease and private per-instance busy guard. The separate internal setup function reuses the ordinary synthetic record path but deliberately returns after the fourth committed initialization boundary, before signed observation ingestion. No process crash, caller-selected identity, packet, key or new namespace. Existing occupied slot remains blocked; original public key and signed packet remain stored. Manual inspection and explicit recovery remain necessary. Tests cover empty-to-partial-to-recovered lifecycle, occupied-slot rejection, preserved snapshots, replay/cleanup and sentinel preservation, plus route validation and lock contention. CI pending; local tests not run. No new cloud resources or live execution. Next: manual UI preparation control and experiment 6, distinguishing intentional partial setup from abrupt production interruption. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E12 — Experiment 6 preparation interface

PR #210 merged and registered as partial progress. Manual setup control appears only after empty inspection in current repository; separate checkbox confirmation is consumed before submission. Shared busy gate blocks competing phase actions, sanitized partial-prepared evidence is retained, fresh manual inspection must correlate candidate identity with preparation response when available in same view. Scope clear discards late results; after reload inspect independently and compare saved evidence manually. Existing strict DOM fixture and markup checks updated alongside new lifecycle regression. No automatic setup, recovery or cleanup, new resources or live execution. CI pending; local tests not run. Next: deploy and perform operator-observed experiment 6, save evidence before leaving the view, verify empty after finish. Intentional partial setup is not abrupt interruption or a verified Durable Object restart. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E13 — Production experiment 6 (operator-observed)

PR #211 merged and registered as partial progress. On 2026-11-30, operator screenshots at 19:21–19:28 Europe/Stockholm show seven manual responses from the production Symphony Control Center. Initial inspection empty; intentional partial preparation at 19:22; incomplete candidate at 19:23; recovered-reference at 19:24; read-reference/readBack true at 19:25; reference-passed/replayRejected true/cleanup true at 19:26; separate final inspection empty at 19:28. All five run-bound responses carry the same run ID `ca03a5cc3fc3684b32a2a78940bdd557`. All responses report synthetic true and liveVerified, dispatchAuthorized and journalWriteAuthorized false. Evidence transcription: [RA-GRAPH-06E13-EXPERIMENT-6.json](RA-GRAPH-06E13-EXPERIMENT-6.json). Original screenshots remain operator-provided conversation evidence; not raw HTTP capture or independent database inspection. Main revision 577be00b8dc0ed626a46b2ae336f84588d4648ff is associated with the UI; exact served revision not independently established by the screenshots. This is a successful observed controlled synthetic recovery, not an actual process crash, verified Durable Object restart or live agent test. Earlier partial boundaries lacking the original key remain blocked. Next: bounded instance lifecycle identity telemetry, then qualification of actual instance replacement without forcing production interruption. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent. No runtime changes or new cloud resources in this archive PR.


## RA-GRAPH-06E14 — Durable Object instance lifetime marker (backend)

PR #212 merged and registered as partial progress. Each ChatStore JavaScript object construction generates an ephemeral random 128-bit instanceId, retained only in memory. All cross-request diagnostic RPC results include this marker alongside existing synthetic flags and run identity where present. Existing owner-only HTTP routes, CSRF, shared lease and per-instance asynchronous busy guard remain in force. No platform identifier, durable marker storage, host identity, extra request or resource. Unit tests cover stability, distinct constructed instances, authoritative marker override, concurrent exclusion and release after failure. The marker is self-reported lifecycle evidence, not proof of a physical server reboot or cause of instance replacement. UI evidence capture deliberately deferred to next increment. CI pending; local tests not run. No production restart initiated. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E15 — Instance identity visualization

PR #213 merged and registered as partial progress. Existing manual cross-request diagnostic responses retain a validated optional 128-bit instanceId in sanitized JSON. Missing markers during rolling deployment are explicitly unavailable and do not establish continuity. Malformed markers reject the response before advancing the local phase. Latest marker summary compares prior accepted responses only for the same run ID; empty inspections cannot establish run-bound instance changes. Different markers are self-reported JavaScript lifetime evidence, not proof of physical restart or its cause. Scope clear removes displayed evidence; save screenshots before leaving. Updated strict DOM fixture and regression for same/different markers, malformed and absent markers, and scope clear. No new requests, resources, automated polling or forced restart. CI pending; local tests not run. Next: operator-observed experiment 7, compare markers across a naturally occurring instance replacement, report inconclusive if no replacement observed. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E16 — Production experiment 7 (operator-observed)

PR #214 merged and registered as partial progress. On 2026-11-30, operator screenshots at 19:42–19:51 Europe/Stockholm show seven accepted manual diagnostic responses: empty, partial-prepared, incomplete/recoveryCandidate true, recovered-reference, read-reference/readBack true, reference-passed/replayRejected true/cleanup true, final empty. Seven distinct self-reported instance markers overall; five distinct markers on the five responses bound to run ID `cfe1cd209b500160d0b155ceb124d205`. Preparation, inspection, recovery, readback and replay rejection therefore provide operator-observed evidence of synthetic persistence across JavaScript instance lifetimes. Initial and final empty inspections have no run ID. Evidence: [RA-GRAPH-06E16-EXPERIMENT-7.json](RA-GRAPH-06E16-EXPERIMENT-7.json). All responses synthetic true; liveVerified, dispatchAuthorized and journalWriteAuthorized false. Associated main revision f509826a18d954e063e96ec72b5f88df3d15900d; exact served revision not independently established by screenshots. No forced restart; marker changes do not establish physical server restart, eviction cause, or independently attested instance lifecycle. No raw HTTP/DB evidence or live agent recovery. Next: qualify lifecycle evidence and authenticated agent observation integration separately. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent. No runtime changes or new cloud resources in this archive PR.


## RA-GRAPH-06E17 — Receipt-backed activity integration reference

PR #215 merged and registered as partial progress. Introduce offline read-only projection of persisted observation receipts against the existing session and research plan, in one caller-supplied synchronous transaction. Bound receipt count and size; reject missing, mismatched or inconsistent receipts; do not present controller reservations as authenticated observations. Integration test exercises actual signed wire ingestion, receipt-backed milestone projection, replay and mismatched/missing receipt rejection. Receipts are trusted storage evidence, not independently reverified signatures; no new HTTP route, production journal binding, live authority, dispatch or resource. CI pending; local tests not run. Next qualify the integration reference with broader adversarial cases before exposing a bounded diagnostic. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E18 — Observation security qualification (offline)

PR #216 merged and registered as partial progress. Validate current journal head and adjacent history snapshots for every receipt by reconstructing its observation transition; check persisted public binding identity and validity window. Read-only bounded per-row queries. Revoked or expired binding downgrades running activity to unconfirmed; historical terminal receipt evidence remains reference-only. Adversarial integration cases cover forged receipt identity, revision, timestamps, milestone/plan mismatch, malformed binding, missing or altered history, revoked-key ingestion and replay rejection. This is consistency qualification of trusted storage, not independent historical signature re-verification or protection against coordinated rewriting of all storage. No production binding, HTTP endpoint, live dispatch or additional resources. CI pending; local tests not run. Next qualify resource bounds and expose an isolated integration diagnostic only after review. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E19 — Observation resource qualification (offline)

PR #217 merged and registered as partial progress. Conservative reference budgets: at most 128 receipts, 400 SQL queries, 8 MiB cumulative returned snapshot UTF-8 bytes and 512 KiB per history snapshot. Exceeding any budget fails closed without partial activity output or writes. Indexed current agents and projected activities; reuse one adjacent history snapshot rather than retaining unbounded history. Added actual signed sequential SQLite workload at and beyond receipt cap and synthetic adapter aggregate budget test. These are engineering limits, not measured Cloudflare CPU/memory capacity or billing estimates. No runtime binding, new resources or live dispatch. CI pending; local tests not run. Next: isolated bounded integration diagnostic. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E20 — Isolated observation integration diagnostic

PR #218 merged and registered as partial progress. Introduce a fixed synthetic diagnostic using a dedicated SQLite namespace, ECDSA signed ingestion, receipt-backed projection with existing resource budgets, replay rejection and revocation downgrade. Six bounded boolean checks include reservation exclusion and atomic cleanup. Existing occupied namespace is never removed or overwritten. Test exercises the real SQLite reference chain and preserves a pre-existing non-diagnostic table and an occupied diagnostic namespace. No HTTP route or Durable Object RPC yet; next increment binds the diagnostic behind owner-only authorization and exclusion. No production journal access, live dispatch, external calls or new resources. CI pending; local tests not run. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E21 — Observation integration diagnostic backend

PR #219 merged and registered as partial progress. Owner-only POST /api/symphony/integration-diagnostic requires the home repository and explicit confirmSyntheticIntegration: true, with existing session, Origin and CSRF validation. Durable HTTP lease plus separate per-instance asynchronous busy guard protect the fixed isolated namespace. Responses are no-store, bounded synthetic diagnostics only; no caller-selected packet, SQL, agent or key. Added endpoint tests for authorization, confirmation, input rejection, concurrent requests and lease release on failure. No UI yet, no production journal binding, external calls or live authority. CI pending; local tests not run. Next integrate explicit manual control and validated six-check results in Symphony Control Center. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E22 — Observation integration control interface

PR #220 merged and registered as partial progress. Symphony Control Center adds a manual Observation integration diagnostic panel with a fresh explicit synthetic confirmation per request. Home-repository and active-view gating, concurrent-click exclusion and epoch/scope checks suppress stale results. Validates all six boolean checks, synthetic and non-authority flags, and consistency of overall state; displays only allowlisted JSON fields and warns if cleanup is not confirmed. No automatic retry or polling, live agents, AI calls, production journal writes or additional cloud resources. UI regression covers confirmation, scope, concurrency, sanitization, invalid results and stale evidence. CI pending; local tests not run. Next verify deployment and execute operator-observed production experiment 8; archive its actual result. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## RA-GRAPH-06E23 — Production experiment 8: authenticated observation integration

PR #221 merged and registered as partial progress. Associated main revision 78133e297fc6543f3498b41c9b182e8154080e4a; main CI #625 and Agent chat Worker #470 succeeded, deployment workflow completed at 19:38:21 UTC on 2026-11-30. Operator screenshot at 20:40 Europe/Stockholm reports reference-passed, 6/6 synthetic integration checks passed: reservationExcluded, signedIngestion, receiptProjection, replayRejected, revocationDowngrade and cleanup all true. All authority flags false. Evidence: [RA-GRAPH-06E23-EXPERIMENT-8.json](RA-GRAPH-06E23-EXPERIMENT-8.json). This qualifies the isolated synthetic chain in the observed deployed interface; exact served revision is not independently established, cleanup is self-reported, and no raw signed packet, HTTP capture, independent database inspection, run identifier or resource telemetry is archived. No live agent, production journal or dispatch authority established. Next: specify persistent agent identity and trust lifecycle before any live integration; preserve manual control and fail-closed authorization. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent. Archive only; no runtime changes or new cloud resources.


## RA-GRAPH-06E24 — Persistent agent identity and trust lifecycle contract

PR #222 merged and registered as partial progress. Define proposed separate persistent principal, identity key generation, assignment key and single-use enrollment challenge; explicit controller approval, proof of possession, monotonic revisions, atomic rotation and terminal revocation, clock fencing, bounded registry and fail-closed recovery. See [RA-GRAPH-06E24-AGENT-IDENTITY-TRUST.md](RA-GRAPH-06E24-AGENT-IDENTITY-TRUST.md). Existing v1 observation protocol remains unchanged. This is a design contract, not implemented identity enrollment or live authority. Next implement a pure lifecycle reference and deterministic tests. No runtime changes or new cloud resources. RA-GRAPH-06 remains partial; RA-GRAPH-07 remains dependent.


## Parallel research tracks — work selection checkpoint

PR #223 merged and registered as partial progress. Organize existing milestones into five parallel research tracks in [RA-PARALLEL-RESEARCH-TRACKS.md](RA-PARALLEL-RESEARCH-TRACKS.md). Park identity/trust at E24; resume E25 when selected. Recommend switching to RA-GRAPH-09 read-only repository activity stream, independently gated by completed RA-GRAPH-01. No dependency or acceptance changes; RA-GRAPH-06 remains partial and RA-GRAPH-07 remains dependent. No runtime changes or new cloud resources.


## RA-ARS — Autonomous Research Society

Add sixth parallel research track and ten planned milestones in [RA-ARS.md](RA-ARS.md) and research-plan.json. Five primary roles with default 10/25/25/25/15 resource weights, persistent Research Forum, role-scoped artifacts, independent evaluation, deterministic coordinator and bounded resource allocation. Initial work is offline/local preview; final controlled pilot depends on identity, planning, orchestration, review and durable budget gates. No existing dependency or completion changes. Next RA-ARS-01; identity E25 checkpoint remains parked. Documentation only; no runtime changes or new cloud resources.
