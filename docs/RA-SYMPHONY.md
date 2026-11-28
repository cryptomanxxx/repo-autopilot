# RA-SYMPHONY — configurable autonomous sessions

## Session configuration preview

Autonomous Research / Symphony offers maximum working time (15, 30, 60, 120, 240 or 480 minutes) and maximum parallel agents (1–10). Conservative defaults are 15 minutes and one agent. The browser computes duration × count as proposed maximum aggregate agent-minutes, not an estimate of tokens, monetary cost or actual runtime. Choices are ephemeral and reset on clear, repository change, sign-out or leaving the relevant view. No storage, network submission, timers, agent dispatch or new authorization. Existing START, PAUSE and STOP ALL AGENTS remain disabled. Local snapshot inspection remains separate from live status.

## Next qualification gates

Before enabling controls, enforce a trusted server-side deadline and concurrency ceiling, durable session identity and reservation, bounded API/token/monetary budgets, explicit authorization scoped to repository and task, isolated worktrees or branches, safe checkpointing, cancellation and reconciliation of in-flight operations, and independent verification of orchestration and model quotas. The selected values are requested upper bounds, not entitlement or permission. Stop admitting work on deadline or budget exhaustion; do not claim remote cancellation until confirmed. No automatic paid fallback or automatic merge. RA-CLOUD infrastructure readiness does not establish model access or free inference. Two synthetic UI tests added; local tests not run.
