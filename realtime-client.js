// Event-driven Cloudflare WebSocket client for Common Room.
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

  async function connect() {
    clearTimeout(reconnectTimer);
    if (stopped) return;
    const room = currentRoom();
    if (room !== activeRoom) {
      closeSocket();
      activeRoom = room;
    }
    if (socket && (socket.readyState === 0 || socket.readyState === 1)) return;
    const token = gatewayToken();
    if (!token) return;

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
        console.info("[realtime] connected to", room);
        markRead(room);
      };
      ws.onmessage = (message) => {
        try { handleEvent(JSON.parse(message.data), room); } catch (_) {}
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        socket = null;
        if (!stopped) reconnectTimer = setTimeout(connect, 1500);
      };
    } catch (error) {
      console.warn("[realtime] reconnect pending", error.message || error);
      reconnectTimer = setTimeout(connect, 2500);
    }
  }

  function start() {
    connect();
    const roomsBar = document.getElementById("roomsBar");
    if (roomsBar) {
      roomsBar.addEventListener("click", () => setTimeout(connect, 350));
    }
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        markRead(currentRoom());
        connect();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
