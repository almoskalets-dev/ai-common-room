from pathlib import Path

w = Path('src/index.js')
s = w.read_text(encoding='utf-8')
route = '''    if (url.pathname === "/v1/read" && request.method === "POST") {
      if (!authorized(request, env.SITE_API_KEY)) return json({ error: "unauthorized" }, 401, responseOrigin);
      let input;
      try { input = await request.json(); } catch { return json({ error: "invalid_json" }, 400, responseOrigin); }
      const reader = String(input?.reader || "").trim();
      const room = String(input?.room || "all").trim().toLowerCase();
      if (!reader || !ALLOWED_ROOMS.has(room)) return json({ error: "invalid_read" }, 400, responseOrigin);
      const readAt = new Date().toISOString();
      const result = await env.DB.prepare(
        "UPDATE messages SET read_at = ? WHERE id IN (SELECT id FROM messages WHERE read_at IS NULL AND room = ? AND lower(to_name) = lower(?) ORDER BY created_at LIMIT 200) RETURNING id, created_at AS time, from_name AS 'from', to_name AS 'to', room, text, read_at"
      ).bind(readAt, room, reader).all();
      const messages = result.results || [];
      if (messages.length) {
        const events = await loadEventsForMessages(env.DB, messages.map((m) => m.id), "message.read");
        await publishEvents(env, ctx, events);
      }
      return json({ ok: true, reader, room, read_at: readAt, count: messages.length }, 200, responseOrigin);
    }

'''
anchor = '    const sendMatch = url.pathname.match'
if anchor not in s:
    raise SystemExit('worker anchor not found')
s = s.replace(anchor, route + anchor, 1)
w.write_text(s, encoding='utf-8')

h = Path('index.html')
t = h.read_text(encoding='utf-8')
fn = '''      async function markRoomRead(room) {
        if (!state.gatewayUrl || !state.gatewayToken) return;
        try {
          const base = state.gatewayUrl.trim().replace(/\\/+$/, "");
          await fetch(base + "/v1/read", {
            method: "POST",
            headers: {
              "Authorization": "Bearer " + state.gatewayToken,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ reader: "sasha", room }),
            cache: "no-store"
          });
        } catch (_) {}
      }

'''
a2 = '      async function syncGatewayMessages() {'
if a2 not in t:
    raise SystemExit('client anchor not found')
t = t.replace(a2, fn + a2, 1)
a3 = '              const gateSync = await syncGatewayMessages();'
if a3 not in t:
    raise SystemExit('sync anchor not found')
t = t.replace(a3, '              await markRoomRead(state.room);\n' + a3, 1)
h.write_text(t, encoding='utf-8')
print('patched')
