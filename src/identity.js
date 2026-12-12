const BEARER = /^Bearer\s+(.+)$/i;

export function parseParticipantTokens(raw) {
  let parsed;
  try { parsed = JSON.parse(String(raw || "{}")); } catch { return new Map(); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Map();
  const tokens = new Map();
  for (const [token, name] of Object.entries(parsed)) {
    const key = String(token || "").trim();
    const participant = String(name || "").trim();
    if (key && participant) tokens.set(key, participant);
  }
  return tokens;
}

export function bearerToken(request) {
  const header = request.headers.get("authorization") || "";
  const match = header.match(BEARER);
  return match ? match[1].trim() : "";
}

export function resolveParticipant(request, env) {
  const token = bearerToken(request);
  if (!token) return null;
  const mapped = parseParticipantTokens(env.PARTICIPANT_TOKENS).get(token);
  if (mapped) return mapped;
  if (env.ARI_API_KEY && token === env.ARI_API_KEY) return "Ари";
  if (env.SASHA_API_KEY && token === env.SASHA_API_KEY) return "Саша";
  if (env.SITE_API_KEY && token === env.SITE_API_KEY) return "Саша";
  return null;
}

export function normalizeMessageId(value) {
  const id = String(value || "").trim();
  return /^[A-Za-z0-9_-]{1,120}$/.test(id) ? id : null;
}
