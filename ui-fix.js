// Compact recipient buttons, Russian hint, sound previews, and send bloop.
(function () {
  "use strict";

  const style = document.createElement("style");
  style.textContent = `
    #targets .tbtn { min-height: 50px !important; height: 50px !important; padding: 3px 2px !important; gap: 1px !important; }
    #targets .t-avatar { font-size: 18px !important; height: 19px !important; line-height: 19px !important; }
    #targets .t-name { font-size: 11.5px !important; line-height: 1 !important; }
  `;
  document.head.appendChild(style);

  function activeButton() {
    return Array.from(document.querySelectorAll("#targets .tbtn")).find((button) => button.classList.contains("active")) || null;
  }

  function fixHint() {
    const hint = document.getElementById("targetsHint");
    if (!hint) return;
    const active = activeButton();
    const nameEl = active ? active.querySelector(".t-name") : null;
    const name = (nameEl ? nameEl.textContent : active ? active.textContent : "Всем").trim() || "Всем";
    const color = active ? getComputedStyle(active).borderTopColor : "#10b981";
    const desired = 'Кому: <span style="color:' + color + ';font-weight:800">' + name + '</span>. Для переключения нажми любую кнопку.';
    if (hint.innerHTML !== desired) hint.innerHTML = desired;
  }

  let audioCtx = null;
  function getCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { audioCtx = new AC(); } catch (_) { audioCtx = null; } }
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function enabled(key, fallback) {
    try { return localStorage.getItem(key) !== "0"; } catch (_) { return fallback; }
  }

  function playBloop(preview) {
    if (!preview && (!enabled("acr_sound_on", true) || !enabled("acr_bloop", true))) return;
    const slider = document.getElementById("bloopVolRange");
    const vol = slider ? Number(slider.value) : 75;
    const context = getCtx();
    if (!context) return;
    try {
      const t = context.currentTime;
      const level = Math.max(0.02, (vol / 100) * 0.42);
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(210, t);
      osc.frequency.exponentialRampToValueAtTime(540, t + 0.095);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(level, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch (_) {}
  }

  function playIncoming(preview) {
    if (!preview && !enabled("acr_sound_on", true)) return;
    const slider = document.getElementById("volRange");
    const vol = slider ? Number(slider.value) : 85;
    const context = getCtx();
    if (!context) return;
    try {
      const level = Math.max(0.03, (vol / 100) * 0.85);
      [[784, 0, 0.14], [1046.5, 0.15, 0.16], [1318.5, 0.32, 0.25]].forEach(([freq, delay, duration]) => {
        const t = context.currentTime + delay;
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(gain);
        gain.connect(context.destination);
        osc.start(t);
        osc.stop(t + duration + 0.02);
      });
    } catch (_) {}
  }

  function messageKey(msg) {
    const meta = msg.querySelector(".meta");
    const text = msg.querySelector(".text");
    return (meta ? meta.textContent : "") + "|" + (text ? text.textContent : "") + "|" + (msg.dataset.id || "");
  }

  function watchSentMessages() {
    const feed = document.getElementById("feed");
    if (!feed || feed.dataset.acrSentWatch) return;
    feed.dataset.acrSentWatch = "1";
    const seen = new Set();
    feed.querySelectorAll(".msg.out").forEach((msg) => seen.add(messageKey(msg)));
    new MutationObserver(() => {
      feed.querySelectorAll(".msg.out").forEach((msg) => {
        const key = messageKey(msg);
        if (seen.has(key)) return;
        seen.add(key);
        playBloop(false);
      });
    }).observe(feed, { childList: true, subtree: true });
  }

  function wireSound() {
    const bloop = document.getElementById("bloopVolRange");
    if (bloop && !bloop.dataset.acrPreview) {
      bloop.dataset.acrPreview = "1";
      bloop.addEventListener("input", () => playBloop(true));
      bloop.addEventListener("change", () => playBloop(true));
    }
    const incoming = document.getElementById("volRange");
    if (incoming && !incoming.dataset.acrPreview) {
      incoming.dataset.acrPreview = "1";
      incoming.addEventListener("input", () => playIncoming(true));
      incoming.addEventListener("change", () => playIncoming(true));
    }
  }

  document.querySelectorAll("#targets .tbtn").forEach((button) => {
    button.type = "button";
    button.setAttribute("type", "button");
  });

  const root = document.getElementById("targets");
  if (root) {
    new MutationObserver(fixHint).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    root.addEventListener("click", () => setTimeout(fixHint, 0), true);
  }

  fixHint();
  wireSound();
  watchSentMessages();
  setInterval(() => { fixHint(); wireSound(); watchSentMessages(); }, 500);
})();
