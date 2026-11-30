# Parallel research tracks

These tracks are navigation and work-selection guidance over the existing research manifest, not new completion claims or authorization. Existing milestone IDs, dependencies, acceptance criteria and PR evidence remain authoritative. Switch between tracks deliberately at merged checkpoints; no need to finish an entire track before starting independent work elsewhere.

| Track | Existing milestones | Suggested next independent work |
| --- | --- | --- |
| Agent identity and trust | RA-GRAPH-06, RA-SYMPHONY-4, 9 | Resume RA-GRAPH-06E25 lifecycle engine from the E24 contract when selected. |
| Research visualization and activity | RA-GRAPH-01–05, 08, 09 | RA-GRAPH-09 read-only repository activity stream; RA-GRAPH-08 accessible change highlights. |
| Research intelligence and planning | RA-RESEARCH-PLAN-1–4, RA-GRAPH-07 | Acceptance mappings and offline candidate-selection prototypes only; RA-GRAPH-07 completion remains gated by RA-GRAPH-06. |
| Multi-agent orchestration | RA-SYMPHONY-1–14 | Offline task allocation, scaling and benchmark design; no live execution, merge or cancellation authority. |
| Cloud infrastructure and budgets | RA-CLOUD-1–10, RA-SYMPHONY-8 | Durable budget reference and read-only evidence qualification; no provisioning or spending authority. |

| Autonomous Research Society | RA-ARS-01–10 | Role architecture, Research Forum and configurable allocation preview. |

## Parked checkpoint: identity and trust

PR #223 merged at 91fcd1eca1dc46e1c2a4a6c329b081c74e5c7f4f. Experiment 8 archived in PR #222. The E24 identity/trust contract is in [RA-GRAPH-06E24-AGENT-IDENTITY-TRUST.md](RA-GRAPH-06E24-AGENT-IDENTITY-TRUST.md). Next unimplemented increment is E25 (pure lifecycle engine and deterministic tests), followed by persistent registry, proof of possession, rotation/revocation, assignment binding, security/resource qualification and isolated diagnostics. Resume from then-current main, recheck contract and dependencies. No live agent, production registry or new authority exists.

## Recommended switch

Prioritize Autonomous Research Society (RA-ARS-01) next. Research visualization and activity remains an independent alternative, starting with RA-GRAPH-09, which depends on already merged RA-GRAPH-01 rather than unfinished RA-GRAPH-06. Initially show only grounded repository events from existing authorized read paths; identify source and freshness, distinguish repository events from agent activity, bound data and avoid automatic polling. No new cloud resources. Later authenticated agent events require their own qualification.

The operator may choose another track at any checkpoint. Parking is neither completion nor abandonment. Do not remove dependency gates to advance a track.
