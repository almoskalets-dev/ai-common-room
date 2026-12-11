// Event-driven Cloudflare WebSocket client for Common Room.
// Published: 2026-12-12
const acrLayoutStyle = document.createElement("style");
acrLayoutStyle.textContent = `
  .targets { display: grid !important; grid-template-columns: repeat(5, minmax(0, 1fr)) !important; gap: 5px !important; }
  .tbtn {
    display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important;
    gap: 2px; min-height: 62px; padding: 7px 2px !important; font-size: 14px !important;
    line-height: 1.12; white-space: normal !important; overflow: visible !important;
    text-overflow: clip !important; overflow-wrap: anywhere; text-align: center;
  }
  #targets .tbtn {
    display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important;
    gap: 3px !important; min-height: 70px !important; padding: 6px 2px !important;
    font-size: 0 !important; line-height: 1 !important; white-space: normal !important;
  }
  #targets .tbtn > span { display: block !important; }
  #targets .t-avatar { font-size: 22px !important; line-height: 1 !important; height: 24px !important; }
  #targets .t-name {
    font-size: 13px !important; line-height: 1.05 !important; font-weight: 800 !important;
    white-space: nowrap !important; max-width: 100% !important; overflow: visible !important;
  }
  #clipBtn, #sendBtn {
    width: 50px !important; height: 50px !important; flex: 0 0 50px !important;
    padding: 0 !important; box-sizing: border-box !important; position: relative !important;
    display: inline-flex !important; align-items: center !important; justify-content: center !important;
    border: 2px solid #eab308 !important; border-radius: 50% !important;
    background: #10b981 !important; line-height: 1 !important; overflow: visible !important;
    box-shadow: 0 0 0 2px #8b5e34, 0 0 0 3px rgba(234,179,8,0.18), 0 0 8px rgba(234,179,8,0.30) !important;
  }
  #clipBtn > span {
    display: inline-flex !important; align-items: center !important; justify-content: center !important;
    width: 100% !important; height: 100% !important; line-height: 1 !important; font-size: 20px !important;
  }
  #sendBtn { font-size: 20px !important; font-weight: 700 !important; }
`;
document.head.appendChild(acrLayoutStyle);

(function () {
  "use strict";

  const nativeSetInterval = window.setInterval.bind(window);
  window.setInterval = function (fn, delay, ...args) {
    if (Number(delay) >= 4000 && Number(delay) <= 8000) {
      console.info("[realtime] periodic polling disabled");
      return 0;
    }
    return nativeSetInterval(fn, delay, ...args);
  };

  const ROOMS = new Set(["all", "ari", "jemka", "nori", "gemini"]);
  let socket = null;
  let reconnectTimer = null;
  let activeRoom = null;
  let stopped = false;
  let attempt = 0;
  let connecting = null;
  let statusEl = null;
  let progressEl = null;
  let progressBar = null;
  let progressHideTimer = null;
  let targetObserver = null;

  const GREEN = "#34d399";
  const YELLOW = "#eab308";
  const ORANGE = "#f59e0b";
  const RED = "#ef4444";
  const MUTED = "#8fb3a4";
  const RECONNECT_GRADIENT = "linear-gradient(90deg,#ef4444 0%,#f97316 45%,#eab308 75%,#a16207 100%)";

  function storage(key, fallback) {
    try { return localStorage.getItem(key) ?? fallback; } catch (_) { return fallback; }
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
    const buttons = document.querySelectorAll("#targets .tbtn");
    buttons.forEach((button) => {
      if (!button.dataset.acrSplit) {
        const onlyChild = button.children.length === 1 ? button.firstElementChild : null;
        if (onlyChild && onlyChild.children.length === 0 && !button.querySelector(".t-avatar")) {
          const parts = onlyChild.textContent.trim().match(/^(\S+)\s+(.+)$/s);
          if (parts) {
            onlyChild.innerHTML = '<span class="t-avatar">' + parts[1] + '</span><span class="t-name">' + parts[2] + '</span>';
          }
        } else if (button.children.length === 0) {
          const parts = button.textContent.trim().match(/^(\S+)\s+(.+)$/s);
          if (parts) {
            button.innerHTML = '<span class="t-avatar">' + parts[1] + '</span><span class="t-name">' + parts[2] + '</span>';
          }
        } else if (button.children.length >= 2 && !button.querySelector(".t-name")) {
          button.children[0].classList.add("t-avatar");
          button.children[1].classList.add("t-name");
        }
        button.dataset.acrSplit = "1";
      }

      let name = button.querySelector(".t-name");
      if (!name && button.children.length >= 2) {
        button.children[1].classList.add("t-name");
        name = button.children[1];
      }
      if (name) {
        const text = name.textContent.trim();
        if (/^(all|on the field|all fields)$/i.test(text)) name.textContent = "Всем";
      }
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

  async function markRead(room) {
    const token = gatewayToken();
    if (!token || document.visibilityState !== "visible") return;
    try {
      await fetch(gatewayBase() + "/v1/read", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + token },
        body: JSON.stringify({ reader: "Саша", room }),
      });
    } catch (_) {}
  }

  function handleEvent(event, room) {
    if (!event || typeof event !== "object") return;
    if (event.type === "message.created" || event.type === "message.read") {
      syncNow();
      if (event.type === "message.created" && event.message && String(event.message.to || "").toLowerCase() === "саша") {
        setTimeout(() => markRead(room), 250);
      }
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
          markRead(room);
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
    connect();
    const roomsBar = document.getElementById("roomsBar");
    if (roomsBar) roomsBar.addEventListener("click", () => setTimeout(connect, 350));
    window.addEventListener("online", () => { attempt = 0; connect(); });
    window.addEventListener("offline", () => setStatus("offline", "Офлайн", "Нет сети"));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        markRead(currentRoom());
        attempt = 0;
        connect();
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
