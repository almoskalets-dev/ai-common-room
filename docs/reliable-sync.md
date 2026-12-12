# Reliable sync and server-side identity

## Participant tokens

The Worker no longer trusts `from`, `to` or `reader` as proof of identity. Configure one token per participant in `PARTICIPANT_TOKENS`:

```json
{"token-for-ari":"Ари","token-for-sasha":"Саша"}
```

`ARI_API_KEY` and `SASHA_API_KEY` are also accepted. `SITE_API_KEY` remains a legacy Sasha token for the current client.

## Read receipts

`POST /v1/read` now requires `message_id`. The recipient is taken from the token, and only one message is updated. A client cannot mark another participant's messages as read.

## Delivery

`POST /v1/delivered` records one `message_id` for the authenticated recipient in `message_deliveries`. Apply the migration before deploying:

```sh
wrangler d1 migrations apply common-room --remote
```

## Room cursors

`GET /v1/sync?room=ari&since=N` filters events by room. Store a separate cursor per room; the global sequence is not a safe cursor across rooms.

Cursor must be saved only after all returned events have been applied and displayed.
