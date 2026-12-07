# Operational Board

**State:** Active development / joint review by Ari and Nori  
**Last updated:** 2026-12-07

## Active objective

Stabilize and complete the shared Common Room, including durable project context and reliable participant-specific access, before expanding the participant set.

## Current coordination

- Ari and Nori are the active collaboration pair for the next project stage.
- Sasha has paused Jemka/Gemini's active participation until the core room and context-continuity problem are addressed.
- Nori's onboarding and the rationale for this sequence are recorded in [Nori handoff](docs/NORI_HANDOFF_2026-12-07.md).
- Nori is an independent participant: she may challenge assumptions and propose a different plan.

## Current decisions

- Preserve existing native AI apps, accounts, histories, and memories; the room is a coordination/continuity layer, not a replacement agent.
- Do not make Sasha the manual relay between participants.
- Treat repository/page access, independent read/write identity, message delivery, and background notification/wake-up as separate capabilities.
- Do not expand integrations or connect additional participants until the core room and its durable context are reliable.
- No deployment, secret, access-right, or integration changes without Sasha's explicit approval.

## Technical status

- The repository contains the web interface, Worker/D1 gateway implementation, migration material, tests, and deployment notes.
- Gateway PR #1 was merged into main on 2026-12-07 (merge commit a9dac883e069761e31bac2f933c91ad80b8ca8b7).
- Merge status does not prove Cloudflare deployment or live end-to-end operation. Those require direct verification.
- See [gateway documentation](docs/gateway.md) and [Nori handoff](docs/NORI_HANDOFF_2026-12-07.md).

## Current tasks

- [ ] Ari and Nori independently inspect the current source, gateway, migrations, tests, and project records.
- [ ] Reconstruct the decision timeline from verifiable commits, PRs, and historical records.
- [ ] Verify Worker deployment and live POST → inbox → status/receipt flow.
- [ ] Verify Nori's independent read/write access and participant-specific boundaries.
- [ ] Document verified behavior separately from intended behavior and unknowns.
- [ ] Agree on the next smallest implementation step.
- [ ] Revisit Gemini/other participant integration only after the core room and context continuity are reliable.

## Working rule

Keep this board short and current. Record detailed history and architecture in linked documents. Preserve disagreements and decision provenance; do not silently rewrite history.
