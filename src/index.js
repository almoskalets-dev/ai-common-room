const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, no-cache, must-revalidate",
  "x-content-type-options": "nosniff",
};

export function json(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, "access-control-allow-origin": origin, "vary": "Origin" },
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
    "vary": "Origin",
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
  if (room !== "all" && room !== "ari") return null;
  return { from, to, room, text };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("origin") || "";
    const headers = corsHeaders(origin, env.ALLOWED_ORIGIN);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "common-room-gate", storage: "D1" }, 200, headers["access-control-allow-origin"]);
    }

    if (!env.DB) return json({ error: "storage_unavailable" }, 503, headers["access-control-allow-origin"]);

    if (url.pathname === "/v1/messages" && request.method === "POST") {
      if (!authorized(request, env.SITE_API_KEY)) {
        return json({ error: "unauthorized" }, 401, headers["access-control-allow-origin"]);
      }
      let input;
      try { input = await request.json(); } catch { return json({ error: "invalid_json" }, 400, headers["access-control-allow-origin"]); }
      const message = safeMessage(input);
      if (!message) return json({ error: "invalid_message", limits: { text: 8000 } }, 400, headers["access-control-allow-origin"]);
      const requestedId = String(input.id || "").trim();
      const id = /^[A-Za-z0-9_-]{1,120}$/.test(requestedId) ? requestedId : crypto.randomUUID();
      const parsedTime = input.time ? Date.parse(input.time) : NaN;
      const createdAt = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : new Date().toISOString();
      const write = await env.DB.prepare(
        "INSERT INTO messages (id, created_at, from_name, to_name, room, text, read_at) VALUES (?, ?, ?, ?, ?, ?, NULL) ON CONFLICT(id) DO NOTHING"
      ).bind(id, createdAt, message.from, message.to, message.room, message.text).run();
      return json({
        ok: true,
        duplicate: (write.meta?.changes ?? 0) === 0,
        message: { id, time: createdAt, from: message.from, to: message.to, room: message.room, text: message.text, read_at: null }
      }, 201, headers["access-control-allow-origin"]);
    }

    if (url.pathname === "/v1/status" && request.method === "GET") {
      if (!authorized(request, env.SITE_API_KEY)) {
        return json({ error: "unauthorized" }, 401, headers["access-control-allow-origin"]);
      }
      const result = await env.DB.prepare(
        "SELECT id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, read_at FROM (SELECT id, created_at, from_name, to_name, room, text, read_at FROM messages ORDER BY created_at DESC LIMIT 200) ORDER BY created_at ASC"
      ).all();
      return json({ ok: true, messages: result.results || [] }, 200, headers["access-control-allow-origin"]);
    }

    const sendMatch = url.pathname.match(/^\/v1\/ari\/send\/([^/]+)\/([A-Za-z0-9_-]{8,80})$/);
    if (sendMatch && request.method === "GET") {
      if (!env.ARI_WRITE_KEY || sendMatch[1] !== env.ARI_WRITE_KEY) {
        return json({ error: "not_found" }, 404, headers["access-control-allow-origin"]);
      }
      const text = String(url.searchParams.get("text") || "").trim();
      if (!text || text.length > 8000) {
        return json({ error: "invalid_message", limits: { text: 8000 } }, 400, headers["access-control-allow-origin"]);
      }
      const id = "ari-" + sendMatch[2];
      const createdAt = new Date().toISOString();
      const write = await env.DB.prepare(
        "INSERT INTO messages (id, created_at, from_name, to_name, room, text, read_at) VALUES (?, ?, 'Ари', 'Саша', ?, ?, NULL) ON CONFLICT(id) DO NOTHING"
      ).bind(id, createdAt, String(url.searchParams.get("room") || "all").toLowerCase() === "ari" ? "ari" : "all", text).run();
      const row = await env.DB.prepare(
        "SELECT id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, read_at FROM messages WHERE id = ?"
      ).bind(id).first();
      return json({ ok: true, message: row, duplicate: (write.meta?.changes ?? 0) === 0 }, 200, headers["access-control-allow-origin"]);
    }

    const inboxMatch = url.pathname.match(/^\/v1\/ari\/inbox\/([^/]+)$/);
    if (inboxMatch && request.method === "GET") {
      if (!env.ARI_READ_KEY || inboxMatch[1] !== env.ARI_READ_KEY) {
        return json({ error: "not_found" }, 404, headers["access-control-allow-origin"]);
      }
      const readAt = new Date().toISOString();
      const result = await env.DB.prepare(
        "UPDATE messages SET read_at = ? WHERE id IN (SELECT id FROM messages WHERE read_at IS NULL AND to_name IN ('ari', 'ари', 'Ari', 'ARI', 'Ари', 'АРИ') ORDER BY created_at LIMIT 100) RETURNING id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, read_at"
      ).bind(readAt).all();
      const messages = result.results || [];
      messages.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
      return json({
        ok: true,
        reader: "Ари",
        read_at: readAt,
        count: messages.length,
        messages,
      }, 200, headers["access-control-allow-origin"]);
    }

    return json({ error: "not_found" }, 404, headers["access-control-allow-origin"]);
  },
};

export { safeMessage };
