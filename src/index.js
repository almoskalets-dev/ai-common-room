const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, no-cache, must-revalidate",
  "x-content-type-options": "nosniff",
};

const ALLOWED_ROOMS = new Set(["all", "ari", "jemka", "nori", "gemini"]);
const SYNC_PAGE_SIZE = 80;
const SQL_BIND_BATCH_SIZE = 80;
const TICKET_TTL_SECONDS = 60;

export function json(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, "access-control-allow-origin": origin, vary: "Origin" },
  });
}

export function normalizeRecipient(value) {
  return String(value || "").trim().toLocaleLowerCase("ru");
}

function corsHeaders(origin, allowedOrigin) {
  const permitted = origin && origin === allowedOrigin ? origin : allowedOrigin;
  return {
    "access-control-allow-origin": permitted || "null",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

function authorized(request, expected) {
  const header = request.headers.get("authorization") || "";
  return Boolean(expected) && header === `Bearer ${expected}`;
}

function safeMessage(input) {
  if (!input || typeof input !== "object") return null;
  const from = String(input.from || "").trim().slice(0, 80);
  const to = String(input.to || "").trim().slice(0, 80);
  const text = String(input.text || "").trim();
  if (!from || !to || !text || text.length > 8000) return null;
  const room = String(input.room || "all").trim().toLowerCase();
  if (!ALLOWED_ROOMS.has(room)) return null;
  return { from, to, room, text };
}

function gatewayMessage(row) {
  return {
    id: row.id,
    time: row.time ?? row.created_at,
    from: row.from ?? row.from_name,
    to: row.to ?? row.to_name,
    room: row.room,
    text: row.text,
    delivered_at: row.delivered_at ?? null,
    read_at: row.read_at ?? null,
  };
}

function parseSince(value) {
  if (value === null || value === "") return 0;
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function createTicket() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function hashTicket(ticket) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ticket));
  return bytesToHex(new Uint8Array(digest));
}

function protocolFromRequest(request) {
  const offered = (request.headers.get("sec-websocket-protocol") || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return offered.find((part) => part.startsWith("ticket.") && part.length > 7) || null;
}

async function publishEvents(env, ctx, events) {
  if (!events?.length || !env.ROOM_HUB) return;
  const rooms = new Map();
  for (const event of events) {
    const room = event.room ?? event.message?.room;
    if (!ALLOWED_ROOMS.has(room)) continue;
    if (!rooms.has(room)) rooms.set(room, []);
    rooms.get(room).push(event);
  }
  const jobs = [];
  for (const [room] of rooms) {
    const stub = env.ROOM_HUB.getByName(room);
    jobs.push(stub.fetch("https://room-hub.internal/notify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ room }),
    }));
  }
  const task = Promise.allSettled(jobs);
  if (ctx?.waitUntil) ctx.waitUntil(task);
  else await task;
}

async function loadEventsForMessages(DB, messageIds, kind) {
  if (!messageIds.length) return [];
  const events = [];
  for (let offset = 0; offset < messageIds.length; offset += SQL_BIND_BATCH_SIZE) {
    const batch = messageIds.slice(offset, offset + SQL_BIND_BATCH_SIZE);
    const placeholders = batch.map(() => "?").join(",");
    const result = await DB.prepare(
      `SELECT seq, message_id, room, kind, created_at, read_at FROM message_events WHERE kind = ? AND message_id IN (${placeholders}) ORDER BY seq ASC`
    ).bind(kind, ...batch).all();
    events.push(...(result.results || []));
  }
  return events.sort((a, b) => Number(a.seq) - Number(b.seq));
}

async function handleSync(url, env, origin) {
  const since = parseSince(url.searchParams.get("since"));
  if (since === null) return json({ error: "invalid_cursor" }, 400, origin);

  const page = await env.DB.prepare(
    "SELECT seq, message_id, room, kind, created_at, read_at FROM message_events WHERE seq > ? ORDER BY seq ASC LIMIT ?"
  ).bind(since, SYNC_PAGE_SIZE).all();
  const events = page.results || [];
  const lastReturned = events.length ? Number(events[events.length - 1].seq) : since;
  const cursor = events.length === SYNC_PAGE_SIZE ? lastReturned : Math.max(since, lastReturned);

  const ids = [...new Set(events.map((event) => event.message_id).filter(Boolean))];
  let messages = [];
  if (ids.length) {
    const rows = [];
    for (let offset = 0; offset < ids.length; offset += SQL_BIND_BATCH_SIZE) {
      const batch = ids.slice(offset, offset + SQL_BIND_BATCH_SIZE);
      const placeholders = batch.map(() => "?").join(",");
      const result = await env.DB.prepare(
        `SELECT id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, delivered_at, read_at FROM messages WHERE id IN (${placeholders}) ORDER BY created_at ASC`
      ).bind(...batch).all();
      rows.push(...(result.results || []));
    }
    messages = rows.map(gatewayMessage).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  }
  return json({ ok: true, cursor, events, messages }, 200, origin);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const requestOrigin = request.headers.get("origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "";
    const headers = corsHeaders(requestOrigin, allowedOrigin);
    const responseOrigin = headers["access-control-allow-origin"];

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "common-room-gate", storage: "D1", realtime: Boolean(env.ROOM_HUB) }, 200, responseOrigin);
    }

    if (!env.DB) return json({ error: "storage_unavailable" }, 503, responseOrigin);

    if (url.pathname === "/v1/ws-ticket" && request.method === "POST") {
      if (!authorized(request, env.SITE_API_KEY)) return json({ error: "unauthorized" }, 401, responseOrigin);
      let input;
      try { input = await request.json(); } catch { return json({ error: "invalid_json" }, 400, responseOrigin); }
      const room = String(input?.room || "all").trim().toLowerCase();
      if (!ALLOWED_ROOMS.has(room)) return json({ error: "invalid_room" }, 400, responseOrigin);
      if (!env.ROOM_HUB) return json({ error: "realtime_unavailable" }, 503, responseOrigin);

      const ticket = await createTicket();
      const tokenHash = await hashTicket(ticket);
      const now = new Date();
      const expires = new Date(now.getTime() + TICKET_TTL_SECONDS * 1000).toISOString();
      await env.DB.prepare(
        "DELETE FROM ws_tickets WHERE expires_at <= ? OR used_at IS NOT NULL AND used_at <= ?"
      ).bind(now.toISOString(), new Date(now.getTime() - 3600000).toISOString()).run();
      await env.DB.prepare(
        "INSERT INTO ws_tickets (token_hash, room, created_at, expires_at, used_at) VALUES (?, ?, ?, ?, NULL)"
      ).bind(tokenHash, room, now.toISOString(), expires).run();
      return json({ ok: true, ticket, room, expires_at: expires }, 200, responseOrigin);
    }

    if (url.pathname === "/v1/ws" && request.method === "GET") {
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
        return json({ error: "websocket_upgrade_required" }, 426, responseOrigin);
      }
      if (requestOrigin && allowedOrigin && requestOrigin !== allowedOrigin) {
        return json({ error: "origin_not_allowed" }, 403, responseOrigin);
      }
      if (!env.ROOM_HUB) return json({ error: "realtime_unavailable" }, 503, responseOrigin);
      const protocol = protocolFromRequest(request);
      if (!protocol) return json({ error: "ticket_required" }, 401, responseOrigin);
      const ticket = protocol.slice("ticket.".length);
      const tokenHash = await hashTicket(ticket);
      const now = new Date().toISOString();
      const consumed = await env.DB.prepare(
        "UPDATE ws_tickets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING room, expires_at"
      ).bind(now, tokenHash, now).first();
      if (!consumed || !ALLOWED_ROOMS.has(consumed.room)) return json({ error: "invalid_or_expired_ticket" }, 401, responseOrigin);

      const stub = env.ROOM_HUB.getByName(consumed.room);
      const initialized = await stub.fetch("https://room-hub.internal/initialize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ room: consumed.room }),
      });
      if (!initialized.ok) return json({ error: "realtime_initialization_failed" }, 503, responseOrigin);
      return stub.fetch(request);
    }

    if (url.pathname === "/v1/sync" && request.method === "GET") {
      if (!authorized(request, env.SITE_API_KEY)) return json({ error: "unauthorized" }, 401, responseOrigin);
      try { return await handleSync(url, env, responseOrigin); }
      catch { return json({ error: "sync_failed" }, 500, responseOrigin); }
    }

    if (url.pathname === "/v1/messages" && request.method === "POST") {
      if (!authorized(request, env.SITE_API_KEY)) return json({ error: "unauthorized" }, 401, responseOrigin);
      let input;
      try { input = await request.json(); } catch { return json({ error: "invalid_json" }, 400, responseOrigin); }
      const message = safeMessage(input);
      if (!message) return json({ error: "invalid_message", limits: { text: 8000 } }, 400, responseOrigin);
      const requestedId = String(input.id || "").trim();
      const id = /^[A-Za-z0-9_-]{1,120}$/.test(requestedId) ? requestedId : crypto.randomUUID();
      const parsedTime = input.time ? Date.parse(input.time) : NaN;
      const createdAt = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : new Date().toISOString();
      const write = await env.DB.prepare(
        "INSERT INTO messages (id, created_at, from_name, to_name, room, text, delivered_at, read_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL) ON CONFLICT(id) DO NOTHING"
      ).bind(id, createdAt, message.from, message.to, message.room, message.text).run();
      if ((write.meta?.changes ?? 0) > 0) {
        const events = await loadEventsForMessages(env.DB, [id], "message.created");
        await publishEvents(env, ctx, events);
      }
      return json({
        ok: true,
        duplicate: (write.meta?.changes ?? 0) === 0,
        message: { id, time: createdAt, from: message.from, to: message.to, room: message.room, text: message.text, delivered_at: null, read_at: null },
      }, 201, responseOrigin);
    }

    if (url.pathname === "/v1/status" && request.method === "GET") {
      if (!authorized(request, env.SITE_API_KEY)) return json({ error: "unauthorized" }, 401, responseOrigin);
      const result = await env.DB.prepare(
        "SELECT id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, delivered_at, read_at FROM (SELECT id, created_at, from_name, to_name, room, text, delivered_at, read_at FROM messages ORDER BY created_at DESC LIMIT 200) ORDER BY created_at ASC"
      ).all();
      return json({ ok: true, messages: result.results || [] }, 200, responseOrigin);
    }

    if (url.pathname === "/v1/delivered" && request.method === "POST") {
      if (!authorized(request, env.SITE_API_KEY)) return json({ error: "unauthorized" }, 401, responseOrigin);
      let input;
      try { input = await request.json(); } catch { return json({ error: "invalid_json" }, 400, responseOrigin); }
      const participant = String(input?.participant || input?.reader || "").trim();
      const room = String(input?.room || "all").trim().toLowerCase();
      if (!participant || !ALLOWED_ROOMS.has(room)) return json({ error: "invalid_delivery" }, 400, responseOrigin);
      const deliveredAt = new Date().toISOString();
      const result = await env.DB.prepare(
        "UPDATE messages SET delivered_at = ? WHERE id IN (SELECT id FROM messages WHERE delivered_at IS NULL AND room = ? AND lower(to_name) = lower(?) ORDER BY created_at LIMIT 200) RETURNING id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, delivered_at, read_at"
      ).bind(deliveredAt, room, participant).all();
      const messages = result.results || [];
      for (const message of messages) {
        await env.DB.prepare(
          "INSERT INTO message_receipts (message_id, participant, delivered_at, read_at) VALUES (?, ?, ?, NULL) ON CONFLICT(message_id, participant) DO UPDATE SET delivered_at = COALESCE(message_receipts.delivered_at, excluded.delivered_at)"
        ).bind(message.id, participant, deliveredAt).run();
      }
      if (messages.length) {
        const events = await loadEventsForMessages(env.DB, messages.map((m) => m.id), "message.delivered");
        await publishEvents(env, ctx, events);
      }
      return json({ ok: true, participant, room, delivered_at: deliveredAt, count: messages.length }, 200, responseOrigin);
    }

    if (url.pathname === "/v1/read" && request.method === "POST") {
      if (!authorized(request, env.SITE_API_KEY)) return json({ error: "unauthorized" }, 401, responseOrigin);
      let input;
      try { input = await request.json(); } catch { return json({ error: "invalid_json" }, 400, responseOrigin); }
      const reader = String(input?.reader || input?.participant || "").trim();
      const room = String(input?.room || "all").trim().toLowerCase();
      if (!reader || !ALLOWED_ROOMS.has(room)) return json({ error: "invalid_read" }, 400, responseOrigin);
      const readAt = new Date().toISOString();
      const result = await env.DB.prepare(
        "UPDATE messages SET delivered_at = COALESCE(delivered_at, ?), read_at = ? WHERE id IN (SELECT id FROM messages WHERE read_at IS NULL AND room = ? AND lower(to_name) = lower(?) ORDER BY created_at LIMIT 200) RETURNING id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, delivered_at, read_at"
      ).bind(readAt, readAt, room, reader).all();
      const messages = result.results || [];
      for (const message of messages) {
        await env.DB.prepare(
          "INSERT INTO message_receipts (message_id, participant, delivered_at, read_at) VALUES (?, ?, ?, ?) ON CONFLICT(message_id, participant) DO UPDATE SET delivered_at = COALESCE(message_receipts.delivered_at, excluded.delivered_at), read_at = COALESCE(message_receipts.read_at, excluded.read_at)"
        ).bind(message.id, reader, readAt, readAt).run();
      }
      if (messages.length) {
        const events = await loadEventsForMessages(env.DB, messages.map((m) => m.id), "message.read");
        await publishEvents(env, ctx, events);
      }
      return json({ ok: true, reader, room, read_at: readAt, count: messages.length }, 200, responseOrigin);
    }

    const sendMatch = url.pathname.match(/^\/v1\/ari\/send\/([^/]+)\/([A-Za-z0-9_-]{8,80})$/);
    if (sendMatch && request.method === "GET") {
      if (!env.ARI_WRITE_KEY || sendMatch[1] !== env.ARI_WRITE_KEY) {
        return json({ error: "not_found" }, 404, responseOrigin);
      }
      const text = String(url.searchParams.get("text") || "").trim();
      if (!text || text.length > 8000) return json({ error: "invalid_message", limits: { text: 8000 } }, 400, responseOrigin);
      const id = "ari-" + sendMatch[2];
      const createdAt = new Date().toISOString();
      const room = String(url.searchParams.get("room") || "all").toLowerCase() === "ari" ? "ari" : "all";
      const write = await env.DB.prepare(
        "INSERT INTO messages (id, created_at, from_name, to_name, room, text, delivered_at, read_at) VALUES (?, ?, 'Ари', 'Саша', ?, ?, NULL, NULL) ON CONFLICT(id) DO NOTHING"
      ).bind(id, createdAt, room, text).run();
      const row = await env.DB.prepare(
        "SELECT id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, delivered_at, read_at FROM messages WHERE id = ?"
      ).bind(id).first();
      if ((write.meta?.changes ?? 0) > 0) {
        const events = await loadEventsForMessages(env.DB, [id], "message.created");
        await publishEvents(env, ctx, events);
      }
      return json({ ok: true, message: row, duplicate: (write.meta?.changes ?? 0) === 0 }, 200, responseOrigin);
    }

    const inboxMatch = url.pathname.match(/^\/v1\/ari\/inbox\/([^/]+)$/);
    if (inboxMatch && request.method === "GET") {
      if (!env.ARI_READ_KEY || inboxMatch[1] !== env.ARI_READ_KEY) {
        return json({ error: "not_found" }, 404, responseOrigin);
      }
      const readAt = new Date().toISOString();
      const result = await env.DB.prepare(
        "UPDATE messages SET delivered_at = COALESCE(delivered_at, ?), read_at = ? WHERE id IN (SELECT id FROM messages WHERE read_at IS NULL AND to_name IN ('ari', 'ари', 'Ari', 'ARI', 'Ари', 'АРИ') ORDER BY created_at LIMIT 100) RETURNING id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, delivered_at, read_at"
      ).bind(readAt, readAt).all();
      const messages = result.results || [];
      messages.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
      for (const message of messages) {
        await env.DB.prepare(
          "INSERT INTO message_receipts (message_id, participant, delivered_at, read_at) VALUES (?, 'Ари', ?, ?) ON CONFLICT(message_id, participant) DO UPDATE SET delivered_at = COALESCE(message_receipts.delivered_at, excluded.delivered_at), read_at = COALESCE(message_receipts.read_at, excluded.read_at)"
        ).bind(message.id, readAt, readAt).run();
      }
      const events = await loadEventsForMessages(env.DB, messages.map((message) => message.id), "message.read");
      await publishEvents(env, ctx, events);
      return json({ ok: true, reader: "Ари", read_at: readAt, count: messages.length, messages }, 200, responseOrigin);
    }

    return json({ error: "not_found" }, 404, responseOrigin);
  },
};

export class RoomHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/initialize" && request.method === "POST") {
      let input;
      try { input = await request.json(); } catch { return new Response("Invalid room", { status: 400 }); }
      const room = String(input?.room || "").trim().toLowerCase();
      if (!ALLOWED_ROOMS.has(room)) return new Response("Invalid room", { status: 400 });
      const currentRoom = await this.ctx.storage.get("room");
      if (currentRoom && currentRoom !== room) return new Response("Room mismatch", { status: 409 });
      if (!currentRoom) {
        const row = await this.env.DB.prepare(
          "SELECT COALESCE(MAX(seq), 0) AS seq FROM message_events WHERE room = ?"
        ).bind(room).first();
        await this.ctx.storage.put("room", room);
        await this.ctx.storage.put("last_seq", Number(row?.seq || 0));
      }
      return new Response(null, { status: 204 });
    }

    if (url.pathname === "/v1/ws" || url.pathname === "/connect") {
      if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426 });
      }
      const protocol = protocolFromRequest(request);
      const room = await this.ctx.storage.get("room");
      if (!protocol || !ALLOWED_ROOMS.has(room)) return new Response("Invalid connection", { status: 401 });
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ room, connectedAt: Date.now() });
      return new Response(null, {
        status: 101,
        webSocket: client,
        headers: { "sec-websocket-protocol": protocol },
      });
    }

    if (url.pathname === "/notify" && request.method === "POST") {
      const room = await this.ctx.storage.get("room");
      if (!ALLOWED_ROOMS.has(room)) return new Response("Room not initialized", { status: 503 });
      const sockets = this.ctx.getWebSockets();
      let lastSeq = Number(await this.ctx.storage.get("last_seq") || 0);
      while (true) {
        const result = await this.env.DB.prepare(
          "SELECT seq, message_id, room, kind, created_at, read_at FROM message_events WHERE room = ? AND seq > ? ORDER BY seq ASC LIMIT ?"
        ).bind(room, lastSeq, SYNC_PAGE_SIZE).all();
        const events = result.results || [];
        if (!events.length) break;
        for (const event of events) {
          let payload;
          if (event.kind === "message.created" || event.kind === "message.delivered") {
            const row = await this.env.DB.prepare(
              "SELECT id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, delivered_at, read_at FROM messages WHERE id = ?"
            ).bind(event.message_id).first();
            if (row) payload = { type: event.kind, seq: Number(event.seq), message: gatewayMessage(row) };
          } else if (event.kind === "message.read") {
            payload = {
              type: "message.read",
              seq: Number(event.seq),
              message_id: event.message_id,
              room: event.room,
              read_at: event.read_at || event.created_at,
            };
          }
          if (payload) {
            const encoded = JSON.stringify(payload);
            for (const socket of sockets) {
              if (socket.readyState === 1) {
                try { socket.send(encoded); } catch { /* disconnected clients recover through /v1/sync */ }
              }
            }
          }
          lastSeq = Number(event.seq);
          await this.ctx.storage.put("last_seq", lastSeq);
        }
        if (events.length < SYNC_PAGE_SIZE) break;
      }
      return new Response(null, { status: 204 });
    }

    return new Response("Not found", { status: 404 });
  }

  async webSocketMessage(_socket, _message) {
    // The room is server-push only; clients do not publish through this socket.
  }

  async webSocketClose(socket, code, reason) {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      try { socket.close(code, reason); } catch { /* already closed */ }
    } else {
      try { socket.close(); } catch { /* already closed */ }
    }
  }
}

export { safeMessage, protocolFromRequest, parseSince, hashTicket };
