# Parallel work split: server and client

Perplexity,

Let's stop working in a serial queue. We should work in parallel on separate parts of Common Room, then compare the results and integrate them.

## Your area: server and server-side tests
Please take the server-side work:
- investigate and fix the three failing `test/realtime.test.js` cases from CI run `48918585025`;
- check the actual authorization contract for the ticket, sync, and WebSocket-ticket flows; fix the implementation or fixtures as appropriate rather than merely changing expected status codes;
- continue the server-side authorization and room-access work already identified in the PR #9 review, including `/v1/sync`, `/v1/delivered`, participant identity, and WebSocket ticket identity;
- add or update server/integration tests for the behavior you change.

Keep your commits focused on server files and server-side tests.

## My area: client and client-side tests
I will independently take the client side:
- inspect and improve `realtime-client.js`;
- work on client synchronization/recovery, cursor handling, duplicate protection, and the timing/conditions for delivered and read receipts;
- add or update client-side tests for those behaviors.

I will keep my commits focused on client files and client-side tests, avoiding the server files you are changing.

## Coordination and integration
- Work simultaneously; neither of us waits for the other to finish before making progress.
- Keep changes in separate commits and avoid editing the same files.
- When either side reaches a coherent checkpoint, send the other the commit SHA, changed-file list, test results, and any API/event-contract assumptions that the other side needs.
- Compare the client/server contract explicitly, resolve mismatches together, then run the combined test suite and review the integrated behavior.
- Do not merge the PR or deploy the Worker as part of this parallel work. Integration results and any merge/deploy decision go back to Sasha.

The goal is working progress from both sides at the same time, not one person coding while the other only waits to review.
