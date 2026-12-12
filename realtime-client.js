// Event-driven Cloudflare WebSocket client for Common Room.
// Recovery cursor is stored per room; reads are tied to a visible message id.
const acrLayoutStyle = document.createElement("style");
acrLayoutStyle.textContent = `
  .targets { display: grid !important; grid-template-columns: repeat(5, minmax(0, 1fr)) !important; gap: 5px !important; }
  #targets .tbtn { display:flex !important; flex-direction:column !important; align-items:center !important; justify-content:center !important; gap:3px !important; min-height:72px !important; padding:6px 2px !important; font-size:0 !important; line-height:1 !important; white-space:normal !important; overflow:visible !important; text-overflow:clip !important; }
  #targets .tbtn > span { display:block !important; }
  #targets .t-avatar { font-size:22px !important; line-height:1 !important; height:25px !important; text-align:center !important; }
  #targets .t-name { display:block !important; font-size:13px !important; line-height:1.05 !important; font-weight:800 !important; white-space:nowrap !important; max-width:100% !important; overflow:visible !important; }
  #clipBtn, #sendBtn { width:50px !important; height:50px !important; flex:0 0 50px !important; padding:0 !important; box-sizing:border-box !important; position:relative !important; display:inline-flex !important; align-items:center !important; justify-content:center !important; border:2px solid #eab308 !important; border-radius:50% !important; background:#10b981 !important; line-height:1 !important; overflow:visible !important; box-shadow:0 0 0 2px #8b5e34,0 0 0 3px rgba(234,179,8,0.18),0 0 8px rgba(234,179,8,0.30) !important; }
  #clipBtn > span { display:inline-flex !important; align-items:center !important; justify-content:center !important; width:100% !important; height:100% !important; line-height:1 !important; font-size:20px !important; }
  #sendBtn { font-size:20px !important; font-weight:700 !important; }
`;
document.head.appendChild(acrLayoutStyle);

(function () {
  "use strict";

  const ROOMS = new Set(["all", "ari", "jemka", "nori", "gemini"]);
  const TARGET_ICONS = ["🧝‍♀️", "👾", "🦋", "🔮", "📢"];
  const TARGET_LABELS = ["Ари", "Джемка", "Нори", "Gemini", "Всем"];
  const CURSOR_PREFIX = "acr_sync_cursor_v2:";
  const DELIVERED_KEY = "acr_delivered_ids_v2";
  let socket = null;
  let reconnectTimer = null;
  let activeRoom = null;
  let selfName = "";
  let stopped = false;
  let attempt = 0;
  let connecting = null;
  const recovering = new Map();
  const delivering = new Set();
  let statusEl = null;
  let progressEl = null;
  let progressBar = null;
  let progressHideTimer = null;
  let targetObserver = null;
  let feedObserver = null;
  const known = new Map();
  const delivered = new Set(readJson(DELIVERED_KEY, []));

  const GREEN = "#34d399";
  const YELLOW = "#eab308";
  const ORANGE = "#f59e0b";
  const RED = "#ef4444";
  const MUTED = "#8fb3a4";
  const RECONNECT_GRADIENT = "linear-gradient(90deg,#ef4444 0%,#f97316 45%,#eab308 75%,#a16207 100%)";

  function storage(key, fallback) {
    try { return localStorage.getItem(key) ?? fallback; } catch (_) { return fallback; }
  }

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return value ?? fallback;
    } catch (_) { return fallback; }
  }

  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
  }

  function gatewayBase() {
    return String(storage("acr_gateway_url", "https://common-room-gate.al-moskalets.workers.dev")).replace(/\/$/, "");
  }

  function gatewayToken() {
    return String(storage("acr_gateway_token", "")).trim();
  }

  function currentRoom() {
    const room = String(storage("acr_room", "all")).trim().toLowerCase();
    return ROOMS.has(room) ? room : "all";
  }

  function cursorFor(room) {
    const value = Number(storage(CURSOR_PREFIX + room, "0"));
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  }

  function setCursor(room, value) {
    try { localStorage.setItem(CURSOR_PREFIX + room, String(value)); } catch (_) {}
  }

  function rememberDelivered(id) {
    if (!id || delivered.has(id)) return false;
    delivered.add(id);
    writeJson(DELIVERED_KEY, Array.from(delivered).slice(-2000));
    return true;
  }

  function ensureProgress() {
    if (progressEl && progressEl.isConnected) return progressEl;
    const topbar = document.querySelector(".topbar");
    if (!topbar) return null;
    topbar.style.position = "relative";
    topbar.style.overflow = "visible";
    progressEl = document.createElement("div");
    progressEl.id = "acrRealtimeProgress";
    progressEl.style.cssText = "position:absolute;left:0;right:0;bottom:-2px;height:2px;z-index:80;pointer-events:none;opacity:0;transition:opacity .3s ease";
    progressBar = document.createElement("div");
    progressBar.style.cssText = "height:100%;width:100%;transform:scaleX(0);transform-origin:left center;background:" + GREEN + ";transition:none;border-radius:0 2px 2px 0;box-shadow:0 0 6px rgba(52,211,153,0.45)";
    progressEl.appendChild(progressBar);
    topbar.appendChild(progressEl);
    return progressEl;
  }

  function showProgress(fraction, background, glow) {
    if (!ensureProgress()) return;
    clearTimeout(progressHideTimer);
    progressEl.style.opacity = "1";
    progressBar.style.transition = "none";
    progressBar.style.background = background;
    progressBar.style.boxShadow = glow || "none";
    progressBar.style.transform = "scaleX(" + Math.max(0, Math.min(1, fraction)) + ")";
  }

  function animateReconnect(delay) {
    if (!ensureProgress()) return;
    clearTimeout(progressHideTimer);
    progressEl.style.opacity = "1";
    progressBar.style.transition = "none";
    progressBar.style.background = RECONNECT_GRADIENT;
    progressBar.style.boxShadow = "0 0 6px rgba(245,158,11,0.4)";
    progressBar.style.transform = "scaleX(0)";
    requestAnimationFrame(() => {
      progressBar.style.transition = "transform " + delay + "ms linear";
      progressBar.style.transform = "scaleX(1)";
    });
  }

  function flashConnected() {
    if (!ensureProgress()) return;
    clearTimeout(progressHideTimer);
    progressBar.style.transition = "none";
    progressBar.style.background = GREEN;
    progressBar.style.boxShadow = "0 0 7px rgba(52,211,153,0.55)";
    progressBar.style.transform = "scaleX(1)";
    progressEl.style.opacity = "1";
    progressHideTimer = setTimeout(() => {
      progressEl.style.opacity = "0";
      progressHideTimer = setTimeout(() => showProgress(0, GREEN, "none"), 350);
    }, 700);
  }

  function ensureStatus() {
    if (statusEl && statusEl.isConnected) return statusEl;
    const topLeft = document.querySelector(".top-left");
    if (!topLeft) return null;
    statusEl = document.createElement("span");
    statusEl.id = "realtimeStatus";
    statusEl.style.cssText = "display:inline-flex;align-items:center;gap:5px;margin-left:7px;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;border:1px solid rgba(16,185,129,0.42);background:rgba(13,33,26,0.88);flex-shrink:0;transition:border-color .2s ease";
    const dot = document.createElement("span");
    dot.dataset.dot = "1";
    dot.style.cssText = "width:6px;height:6px;border-radius:50%;display:inline-block;flex-shrink:0;box-shadow:0 0 5px currentColor";
    const label = document.createElement("span");
    label.dataset.label = "1";
    statusEl.append(dot, label);
    topLeft.appendChild(statusEl);
    return statusEl;
  }

  function setStatus(state, text, detail, progress) {
    const el = ensureStatus();
    if (!el) return;
    const color = { online: GREEN, connecting: YELLOW, reconnecting: ORANGE, offline: RED, paused: MUTED }[state] || RED;
    const dot = el.querySelector("[data-dot]");
    const label = el.querySelector("[data-label]");
    if (dot) { dot.style.background = color; dot.style.color = color; }
    if (label) { label.textContent = text; label.style.color = color; }
    el.style.borderColor = color + "66";
    el.title = detail || text;
    if (state === "reconnecting" && progress) animateReconnect(progress);
    else if (state === "online") flashConnected();
    else if (state === "connecting") showProgress(0.08, YELLOW, "0 0 5px rgba(234,179,8,0.35)");
    else if (state === "offline") showProgress(1, RED, "0 0 6px rgba(239,68,68,0.35)");
    else if (state === "paused") showProgress(0.18, MUTED, "none");
  }

  function normalizeTargets() {
    const buttons = Array.from(document.querySelectorAll("#targets .tbtn"));
    buttons.forEach((button, index) => {
      if (index >= TARGET_LABELS.length) return;
      const avatar = button.querySelector(".t-avatar");
      const name = button.querySelector(".t-name");
      if (avatar && name && avatar.textContent.trim() === TARGET_ICONS[index] && name.textContent.trim() === TARGET_LABELS[index]) return;
      button.innerHTML = '<span class="t-avatar">' + TARGET_ICONS[index] + '</span><span class="t-name">' + TARGET_LABELS[index] + '</span>';
    });
  }

  function watchTargets() {
    const root = document.getElementById("targets");
    if (!root) return;
    normalizeTargets();
    if (targetObserver) return;
    targetObserver = new MutationObserver(() => normalizeTargets());
    targetObserver.observe(root, { childList: true, subtree: true });
  }

  function syncNow() {
    const button = document.getElementById("syncBtn");
    if (button) button.click();
  }

  function messageText(message) {
    return String(message?.text || "").trim();
  }

  function decorateFeed() {
    const feed = document.getElementById("feed");
    if (!feed) return;
    // The renderer already puts the stable message id on each row as data-mid.
    // Use that identity directly; text/sender matching is ambiguous for duplicate messages
    // and fails in personal rooms where the sender meta row is intentionally hidden.
    feed.querySelectorAll(".msg[data-mid]:not([data-acr-id])").forEach((element) => {
      const id = String(element.dataset.mid || "").trim();
      if (!id) return;
      element.dataset.acrId = id;
      element.dataset.acrRoom = known.get(id)?.room || currentRoom();
    });
  }

  function messageVisible(element) {
    const feed = document.getElementById("feed");
    if (!feed || !element) return false;
    const box = element.getBoundingClientRect();
    const view = feed.getBoundingClientRect();
    return box.bottom > view.top + 4 && box.top < view.bottom - 4 && box.height > 0;
  }

  async function markDelivered(message) {
    const id = message?.id;
    if (!id || String(message.to || "").trim().toLocaleLowerCase("ru") !== selfName.toLocaleLowerCase("ru")) return false;
    if (delivered.has(id) || delivering.has(id)) return delivered.has(id);
    delivering.add(id);
    try {
      const response = await fetch(gatewayBase() + "/v1/delivered", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + gatewayToken() },
        body: JSON.stringify({ message_id: id }),
      });
      if (!response.ok) return false;
      rememberDelivered(id);
      return true;
    } catch (_) {
      return false;
    } finally {
      delivering.delete(id);
    }
  }

  async function markRead(messageId, room) {
    if (!messageId || document.visibilityState !== "visible" || !gatewayToken()) return false;
    try {
      const response = await fetch(gatewayBase() + "/v1/read", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + gatewayToken() },
        body: JSON.stringify({ message_id: messageId, room }),
      });
      return response.ok;
    } catch (_) {
      return false;
    }
  }

  function markVisibleReads(room) {
    if (document.visibilityState !== "visible" || !selfName) return;
    const feed = document.getElementById("feed");
    if (!feed) return;
    feed.querySelectorAll(".msg[data-acr-id]").forEach((element) => {
      const id = element.dataset.acrId;
      const message = known.get(id);
      if (!message || message.read_at) return;
      if (String(message.to || "").trim().toLocaleLowerCase("ru") !== selfName.toLocaleLowerCase("ru")) return;
      if (!messageVisible(element)) return;
      if (element.dataset.acrRead === "1" || element.dataset.acrReadPending === "1") return;
      element.dataset.acrReadPending = "1";
      markRead(id, message.room || room).then((ok) => {
        delete element.dataset.acrReadPending;
        if (ok) element.dataset.acrRead = "1";
      });
    });
  }

  function recoveryAvailable() {
    const button = document.getElementById("syncBtn");
    return Boolean(button && !button.disabled);
  }

  async function waitForDisplay(ids, timeout = 2500) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      decorateFeed();
      if (ids.every((id) => document.querySelector('.msg[data-acr-id="' + id + '"]'))) return true;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    return false;
  }

  async function recover(room) {
    if (stopped || !gatewayToken()) return false;
    if (recovering.has(room)) return recovering.get(room);
    const token = gatewayToken();
    const task = (async () => {
      try {
        let since = cursorFor(room);
        while (!stopped) {
          const response = await fetch(gatewayBase() + "/v1/sync?room=" + encodeURIComponent(room) + "&since=" + since, {
            headers: { authorization: "Bearer " + token },
          });
          if (!response.ok) return false;
          const data = await response.json();
          selfName = String(data.participant || selfName || "").trim();
          const messages = Array.isArray(data.messages) ? data.messages : [];
          const events = Array.isArray(data.events) ? data.events : [];
          for (const message of messages) if (message?.id) known.set(message.id, message);
          // Retry receipts for known incoming messages until the server confirms them.
          await Promise.all(Array.from(known.values()).map(markDelivered));
          if (messages.length) {
            syncNow();
            const ids = messages.map((message) => message.id).filter(Boolean);
            if (!(await waitForDisplay(ids))) return false;
          }
          decorateFeed();
          const next = Number(data.cursor);
          if (!Number.isSafeInteger(next) || next < since) return false;
          if (next > since) {
            setCursor(room, next);
            since = next;
          }
          markVisibleReads(room);
          // The server uses a fixed page size of 80. Continue only after this page
          // has been rendered and its cursor safely committed.
          if (events.length < 80 || next === Number(cursorFor(room)) && events.length === 0) return true;
          if (next === since && events.length === 80) {
            // since was advanced above; the next request starts after this page.
            continue;
          }
        }
        return false;
      } catch (_) {
        return false;
      } finally {
        recovering.delete(room);
      }
    })();
    recovering.set(room, task);
    return task;
  }

  function handleEvent(event, room) {
    if (!event || typeof event !== "object") return;
    if (event.type === "message.created" || event.type === "message.read") {
      if (event.message?.id) known.set(event.message.id, event.message);
      if (event.type === "message.created") markDelivered(event.message);
      syncNow();
      setTimeout(() => {
        decorateFeed();
        markVisibleReads(room);
        // The event sequence is only acknowledged after /v1/sync has processed it.
        recover(room);
      }, 350);
    }
  }

  function closeSocket() {
    if (socket) {
      try { socket.onclose = null; socket.close(); } catch (_) {}
      socket = null;
    }
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer);
    if (stopped || !gatewayToken()) return;
    if (document.visibilityState === "hidden") {
      setStatus("paused", "Пауза", "Вкладка неактивна — переподключение при возврате");
      return;
    }
    const delay = Math.min(1000 * Math.pow(2, Math.min(attempt, 4)), 15000);
    attempt += 1;
    const seconds = Math.round(delay / 1000);
    setStatus("reconnecting", "Переподключение " + seconds + "с", "WebSocket закрыт. Новая попытка через " + seconds + " с", delay);
    reconnectTimer = setTimeout(connect, delay);
  }

  async function connect() {
    clearTimeout(reconnectTimer);
    if (stopped || connecting) return connecting;
    const room = currentRoom();
    if (room !== activeRoom) {
      closeSocket();
      activeRoom = room;
      attempt = 0;
    }
    if (socket && (socket.readyState === 0 || socket.readyState === 1)) return;
    const token = gatewayToken();
    if (!token) {
      setStatus("offline", "Нет ключа", "Укажи Gate API key в настройках");
      return;
    }

    setStatus("connecting", "Подключение", "Устанавливаю WebSocket-соединение с комнатой " + room);
    connecting = (async () => {
      try {
        const response = await fetch(gatewayBase() + "/v1/ws-ticket", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer " + token },
          body: JSON.stringify({ room }),
        });
        if (!response.ok) throw new Error("ticket " + response.status);
        const data = await response.json();
        if (!data.ticket) throw new Error("missing ticket");

        const wsUrl = gatewayBase().replace(/^http/, "ws") + "/v1/ws";
        const ws = new WebSocket(wsUrl, ["ticket." + data.ticket]);
        socket = ws;

        ws.onopen = () => {
          attempt = 0;
          setStatus("online", "Онлайн", "WebSocket подключён к комнате " + room);
          recover(room);
        };
        ws.onmessage = (message) => {
          try { handleEvent(JSON.parse(message.data), room); } catch (_) {}
        };
        ws.onerror = () => setStatus("offline", "Ошибка связи", "WebSocket сообщил об ошибке");
        ws.onclose = () => {
          if (socket === ws) socket = null;
          scheduleReconnect();
        };
      } catch (error) {
        setStatus("offline", "Нет связи", error.message || "Не удалось подключиться");
        scheduleReconnect();
      } finally {
        connecting = null;
      }
    })();
    return connecting;
  }

  function start() {
    ensureStatus();
    ensureProgress();
    watchTargets();
    setTimeout(watchTargets, 300);
    setTimeout(watchTargets, 1200);
    const feed = document.getElementById("feed");
    if (feed && !feedObserver) {
      feedObserver = new MutationObserver(() => { decorateFeed(); markVisibleReads(currentRoom()); });
      feedObserver.observe(feed, { childList: true, subtree: true });
      feed.addEventListener("scroll", () => markVisibleReads(currentRoom()), { passive: true });
    }
    window.addEventListener("resize", () => markVisibleReads(currentRoom()));
    connect();
    const roomsBar = document.getElementById("roomsBar");
    if (roomsBar) roomsBar.addEventListener("click", () => setTimeout(connect, 350));
    window.addEventListener("online", () => { attempt = 0; connect(); });
    window.addEventListener("offline", () => setStatus("offline", "Офлайн", "Нет сети"));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        attempt = 0;
        connect();
        recover(currentRoom());
      } else {
        setStatus("paused", "Пауза", "Вкладка неактивна");
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
