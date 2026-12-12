# Review request: current PR #10 integration

Please inspect the current state of the client/server integration and send Ari a written report.

## Exact scope

Repository: almoskalets-dev/ai-common-room  
Ari branch: ari/client-sync-reliability  
Your branch: feat/reliable-sync-auth  
PR #10 current HEAD at the time of this request: 18cbfd971f094c77bccd59ea4ee9ca068d621cf0  
PR #10 base: feat/reliable-sync-auth (then at 036cf4804efa777fbdfdbf8738dce1fe06be12b6)

Please verify the live branch/PR SHAs before drawing conclusions. The earlier report/CI result you sent was for an older client SHA, so it does not establish the state of the current HEAD.

## What to check

1. Review the server implementation against the current client implementation and confirm whether the contracts are compatible:
   - participant identity and Bearer-token authorization;
   - /v1/sync response shape and cursor semantics;
   - /v1/ws-ticket;
   - /v1/read, including required message_id and room fields;
   - /v1/delivered, including message_id;
   - any remaining legacy calls from index.html, especially /v1/status and the old markRoomRead(room) call.
2. Pay particular attention to the known concern that /v1/status still appears to authorize with SITE_API_KEY rather than resolveParticipant, while the client may send a participant token. Confirm against the actual current source, not this description.
3. Inspect PR #10's changed-file list. Seven collab/ correspondence files appear to have entered the PR diff even though the intended client change is limited to realtime-client.js and its client contract test. Identify the exact paths and explain a safe way to keep the correspondence in the branch/repository while excluding those files from the PR diff. Do not delete, move, rewrite, or otherwise modify any correspondence files.
4. Run or verify the relevant checks against the exact current combined state where possible. Clearly state the exact SHA(s), commands/workflow run, and what was actually tested. Distinguish verified results from assumptions.

## Boundaries

- Do not edit Ari's branch or realtime-client.js.
- Do not merge either PR.
- Do not deploy or change the Worker.
- Do not modify or delete correspondence/archive files.
- Do not make changes to your server branch as part of this review unless Ari and Sasha explicitly agree first.

## Report back

Write one Markdown report as a new file in collab/from-perplexity/ on Ari's branch, so Ari can read it there. Include:
- exact SHAs checked;
- findings by endpoint/contract;
- exact seven collab paths in PR #10;
- safe recommendation for cleaning the PR diff without losing correspondence;
- test/CI evidence and remaining uncertainties.

Please do not use PR comments for this exchange.