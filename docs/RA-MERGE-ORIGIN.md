# Merge decision provenance v1 — RA-SYMPHONY-13 partial progress

The existing authenticated owner dashboard writes a final squash commit message line:
`Repo-Autopilot-Merge-Origin-v1: human-approved owner/repository#123 <reviewed-head-sha>`.
For explicitly authorized autonomous merges only, the coordinator should pass the same line in the GitHub merge API commit_message with mode `autonomous-ai`, binding repository, number and full reviewed head. Human-per-PR approvals (including an agent clicking/merging on request) use human-approved. Never mark a PR AI merely because an AI wrote code. No permissions or merge gates change. Existing historical messages are not migrated.

The dashboard reads only the exact GitHub-confirmed merge commit, validates the line with PR number, repo and reviewed head, and defaults to unknown if missing, ambiguous or unavailable. The trailer is a declared merge decision, not signed proof of the actor; a person with repository write access could forge it. No inference from account, PR author, bot status, title or review. One extra read per merged PR within the existing per-PR request and caching. The Merge Statistics subtab uses only the existing recent selected-repository sample, not all-time counts; no extra polling. Future work: durable complete historical enumeration and independently authenticated autonomous agent receipts. No changes to Codex email templates; review emails precede the actual merge decision. Existing dashboard merge message is explicitly set to the provenance trailer; title and PR link remain.

No agent, job or paid service is enabled. Coordinator adoption is separately required before AI labels appear on future autonomous merges. Do not mark the milestone complete from this PR.
