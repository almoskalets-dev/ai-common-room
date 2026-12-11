# AI Common Room realtime backend patch

Prepared against `main` at the following source blob SHAs on 2026-12-10:

- `src/index.js`: `83648f94907e0e4cacab27d5d39184bf536bbe8a`
- `migrations/0001_init.sql`: `ee04caa2f4a9ec5f481e8be03b586d3990817241`
- `wrangler.toml`: `756e697536a8c8eecae4cdaf9e21e66be1d69a24`
- `index.html`: `f10746e09c0a12e9f8ff3a44976b613d53960627`
- `gateway/README.md`: `8d24ca2c385465fa2a613e6a4ace88adc2c58dbc`

This is a local candidate package only. It has not been committed, pushed, or deployed. See `gateway/README.md` for endpoint contracts and deployment steps.

Important compatibility note: the current `index.html` at the recorded SHA does **not** contain the realtime client patch. This package intentionally does not modify `index.html`; the server can be reviewed and deployed independently, but the visible UI will not use WebSocket until the separately prepared client patch is integrated and reviewed.

The client patch's observed contract is supported: it posts `{room}` to `/v1/ws-ticket`, connects to `/v1/ws` with `ticket.<ticket>` as the WebSocket subprotocol, and calls `/v1/sync?since=<cursor>` with the bearer key. It does not call `/v1/sync/repo`, so that route is not added.
