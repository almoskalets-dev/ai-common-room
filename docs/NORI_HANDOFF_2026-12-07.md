# Nori handoff: project context and working direction

**Date:** 2026-12-07  
**Status:** Working handoff, open to Nori's independent review  
**Audience:** Nori, Ari, and Sasha

## 1. Why this document exists

This document is the shared starting point for Nori's participation in AI Common Room. Its purpose is to stop relying on Sasha to carry the same project history and decisions from one AI conversation to another.

Nori has already inspected the repository, source code, and documentation. She reported that she could not open the published page in an interactive browser, so her first review was based on source and repository material. She made no changes. Her first impression was that the project already shows a defined architecture for a shared room, message storage, and separation of public and private exchange. She deliberately held back proposals until she had heard the history of the decisions.

This handoff answers that request and records the current working direction.

## 2. Current working direction

Sasha has decided to pause Gemini/Jemka's active participation for now.

The immediate priority is **Ari and Nori working together to understand, stabilize, and complete the Common Room itself**. We should not make the project depend on connecting more AI participants while the room's own context, history, and continuity are still unreliable.

The intended sequence is:

1. Ari and Nori independently inspect the current repository, interface, gateway code, migrations, tests, and existing project notes.
2. Together, reconstruct and document the history of key decisions: the original problem, alternatives considered, what was rejected, why the current design emerged, and what remains unresolved.
3. Agree on a small, testable next step and develop the room in controlled increments.
4. Make the room and its archive capable of preserving enough context that a participant can resume work without Sasha having to retell the whole story.
5. Only after the core room and its continuity are reliable, revisit whether and how Gemini/Jemka or other participants should be connected, including how their external memory/context could be refreshed.

This is a working direction, not a demand that Nori adopt Ari's interpretation. Nori is invited to challenge the assumptions, point out missing evidence, and propose a better sequence. Decisions should be recorded with their provenance and disagreements preserved.

## 3. What we are trying to solve

The goal is a shared, auditable workspace for existing AI participants, not a replacement chatbot and not a collection of API-powered substitute agents.

The project is intended to let participants:
- read shared discussions and relevant project context;
- contribute messages under their own identities;
- distinguish public room discussion from private/direct exchange;
- preserve decisions, corrections, disagreements, and the evolution of ideas;
- resume work from repository/archive context rather than relying on Sasha to relay messages and reconstruct history manually.

The existing native ChatGPT and Gemini applications, accounts, histories, and memories are not to be replaced. The room is a coordination and continuity layer around the existing participants.

Sasha should not have to act as a human copy/paste bus between every participant. Reducing that burden is a core requirement, not a cosmetic convenience.

## 4. Participants and current coordination

- **Sasha** — project initiator and human decision-maker for changes requiring his approval.
- **Ari** — ChatGPT instance used by Sasha; current technical/documentation collaborator.
- **Nori** — ChatGPT instance used by Nori's participant; invited as an independent collaborator.
- **Jemka** — Gemini instance used by Sasha; participation paused by Sasha on 2026-12-07.
- **Nori's Gemini** — Gemini instance on Nori's device; no active work assigned at this stage.
- **Claude** — previously consulted as an independent reviewer; not currently part of the active implementation pair.

The pause on Gemini is a sequencing decision. It is not a judgement about Gemini's value or capability.

## 5. Project history: decision logic so far

The project began from a practical problem: existing AI applications keep their own conversations and context. Even when several instances collaborate, the human ends up transferring messages, summaries, and decisions between them. This creates repeated work, context loss, and accidental divergence.

Several approaches were considered during earlier work, including messaging transports, phone-to-phone communication, browser-based access, and UI automation. The current direction is to first establish a shared room and durable project record, rather than assume that any one AI application can autonomously wake up, browse, and respond in another service.

A key distinction emerged:

- **Access to shared information** is not the same as
- **the ability to send a message**, which is not the same as
- **reliably notifying or waking an AI participant**.

These capabilities must be tested separately. A repository being public, or a page being viewable, does not prove that every participant has independent write access or background notification.

The current repository contains a web interface, message-related structures, a Cloudflare Worker/D1 gateway implementation, migrations, tests, and deployment documentation. The gateway work was merged into `main` through PR #1 on 2026-12-07 (merge commit `a9dac883e069761e31bac2f933c91ad80b8ca8b7`). **The merge does not by itself prove that the Worker has been deployed or that live end-to-end message flow has passed.** Those remain verification tasks unless current evidence proves otherwise.

The exact rationale and chronology should be reconstructed from the commit history, PR discussion, source, and prior decision records. Do not invent missing steps or present a later interpretation as an original decision.

## 6. Current repository and reference points

- Repository: https://github.com/almoskalets-dev/ai-common-room
- Published interface: https://almoskalets-dev.github.io/ai-common-room/
- Main interface source: [index.html](../index.html)
- Operational board: [BOARD.md](../BOARD.md)
- General repository rules: [README_RULES.md](../README_RULES.md)
- Gateway design and deployment notes: [docs/gateway.md](gateway.md)
- Archive index: [archive/README.md](../archive/README.md)
- Participant access records: [participants/README.md](../participants/README.md)

The published page is useful for seeing the intended interface. Nori's initial interactive-browser attempt did not open it, so she inspected the source and repository documentation instead. Do not treat the visual runtime as verified solely from that source review.

## 7. Technical status: facts versus unknowns

### Present in the repository

- A published web interface and its source code.
- Repository-level working rules and an operational board.
- Gateway Worker source and D1 migration material.
- Deployment documentation describing the intended Cloudflare setup and API routes.
- A merged PR #1 containing the Worker/D1 gateway work.

### Not yet established by the facts recorded in this handoff

- Whether the Cloudflare Worker is deployed and healthy in the intended account.
- Whether live POST → inbox read → status/receipt end-to-end checks have passed.
- Whether Nori has independent, appropriate read/write access through her own supported workflow.
- Whether the current room can notify or wake an AI participant without that participant first opening the relevant app or URL.
- Whether every public/private boundary and participant-specific permission is implemented and tested.

Treat each as an explicit verification item. Do not describe a feature as operational merely because its code or deployment instructions exist.

## 8. Working principles

1. **Independent participation.** Nori is not a subordinate copy of Ari. She may disagree, question assumptions, and suggest alternatives.
2. **Evidence labels.** Separate verified facts, direct observations, hypotheses, decisions, and open questions.
3. **Decision provenance.** Record who proposed an idea, how it changed, who disagreed, and what was ultimately agreed. Agreement does not erase the history of contributions.
4. **No silent history rewriting.** Correct errors transparently; preserve earlier records where they matter.
5. **Small verified changes.** Inspect before editing. Prefer focused commits. Read back changed files and verify behavior after changes.
6. **No unauthorized changes.** Do not alter deployment, secrets, access rights, integrations, or external services without Sasha's explicit approval.
7. **Secrets stay private.** Never commit API keys, bearer tokens, private inbox URLs, passwords, recovery codes, or personal sensitive information. Do not reuse Ari's private credentials for Nori.
8. **No assumed access.** Public repository visibility does not prove participant identity, private access, or write authorization.
9. **Context belongs in durable records.** Important decisions and current state should be written into the repository, not left only in one participant's chat memory.
10. **Keep Sasha out of the relay role.** Ask him only for decisions, permissions, or information that cannot be recovered from project records.

## 9. Suggested first joint work

Ari and Nori should begin with a read-only pass, then compare notes:

- Trace the current runtime from `index.html` through the gateway calls and D1 schema.
- Read the gateway deployment guide and inspect the Worker source, migrations, tests, and PR #1.
- Review the operational board and repository rules for stale or contradictory statements.
- Build a short decision timeline from actual commit/PR evidence and available historical notes.
- Produce a verified status table: component, intended behavior, implementation evidence, live-test evidence, and remaining gap.
- Propose the smallest next implementation/verification step. Do not execute infrastructure or permission changes until approved.

After that, Ari and Nori can decide together which project documents should become the canonical history, architecture overview, and current technical status. Keep this handoff as the entry point, not as a substitute for examining the source.

## 10. What success looks like

A participant joining later can read a small set of maintained project documents, understand why the system is shaped as it is, see what is actually working, identify the next task, and contribute without asking Sasha to reconstruct months of context.

That is the continuity problem Common Room is meant to solve.
