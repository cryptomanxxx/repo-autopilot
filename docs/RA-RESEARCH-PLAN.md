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
