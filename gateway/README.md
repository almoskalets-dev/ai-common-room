# Common Room Gate: realtime backend

This package adds a D1-backed event log, one-time WebSocket tickets, and a Durable Object WebSocket hub. Existing `/v1/messages`, `/v1/status`, `/v1/ari/send/...`, and `/v1/ari/inbox/...` routes remain available.

## Endpoints

- `POST /v1/ws-ticket` — requires `Authorization: Bearer SITE_API_KEY`; JSON body `{ "room": "all" | "ari" }`; returns a 60-second, one-use ticket. Only the SHA-256 hash is stored in D1.
- `GET /v1/ws` — requires `Upgrade: websocket`; send the ticket as the `ticket.<value>` WebSocket subprotocol. The server consumes it atomically and echoes the selected subprotocol in the handshake.
- `GET /v1/sync?since=<seq>` — requires the same bearer key; returns `{ ok, cursor, events, messages }`. The cursor advances only through events included in the response, so clients can page safely when more than 80 events are pending.

WebSocket frames are JSON objects of type `message.created` or `message.read`. Each room has its own Durable Object. The hub drains that room's D1 event log by ascending `seq` rather than trusting the order in which concurrent Worker requests reach it. The hub is server-push only. Clients should use `/v1/sync` after reconnect to recover events missed while disconnected.

`/v1/sync/repo` is intentionally not implemented: this repository has no GitHub webhook/event-ingestion route or trusted event producer for repository changes. Returning fabricated or permanently empty repository events would imply a recovery guarantee the backend cannot provide.

## Apply and deploy

1. Back up the D1 database.
2. Apply migration `0002_events.sql` to the same D1 database bound as `DB` (for local development use `npx wrangler d1 migrations apply common-room-gate --local`; for production use `npx wrangler d1 migrations apply common-room-gate --remote`).
3. Merge the `ROOM_HUB` Durable Object binding and `v1` SQLite-class migration from `wrangler.toml` into the deployment configuration. Preserve the real D1 `database_id`; do not deploy the placeholder.
4. Ensure the Worker secret `SITE_API_KEY` is configured exactly as before. `ARI_READ_KEY` and `ARI_WRITE_KEY` remain unchanged.
5. Deploy the Worker only after reviewing the diff and verifying the configured D1 database ID.

The Durable Object class migration is a Cloudflare deployment migration and is applied by Wrangler during deployment. It is separate from the D1 SQL migration.

## Verification limits

The included Node tests cover route contracts and mocked Durable Object fan-out. They do not emulate Cloudflare's production WebSocket handshake, D1 concurrency, or Durable Object hibernation. Those require a Cloudflare Workers integration run before production rollout.
