// Compact recipient buttons, Russian hint, sound previews, and a single loud send bloop.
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
  function unlockAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (_) { return null; }
    }
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    if (!audioCtx.__acrUnlocked) {
      audioCtx.__acrUnlocked = true;
      try {
        const buffer = audioCtx.createBuffer(1, 1, 22050);
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(audioCtx.destination);
        source.start(0);
      } catch (_) {}
    }
    return audioCtx;
  }

  function enabled(key) {
    try { return localStorage.getItem(key) !== "0"; } catch (_) { return true; }
  }

  function playBloop(preview) {
    if (!preview && (!enabled("acr_sound_on") || !enabled("acr_bloop"))) return;
    const slider = document.getElementById("bloopVolRange");
    const vol = slider ? Number(slider.value) : 75;
    const context = unlockAudio();
    if (!context) return;
    try {
      const t = context.currentTime;
      const level = Math.max(0.03, (vol / 100) * 0.82);
      const osc = context.createOscillator();
      const osc2 = context.createOscillator();
      const gain = context.createGain();
      const comp = context.createDynamicsCompressor();

      osc.type = "sine";
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(620, t + 0.105);

      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(440, t);
      osc2.frequency.exponentialRampToValueAtTime(980, t + 0.09);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(level, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.13);

      comp.threshold.setValueAtTime(-18, t);
      comp.knee.setValueAtTime(12, t);
      comp.ratio.setValueAtTime(4, t);
      comp.attack.setValueAtTime(0.003, t);
      comp.release.setValueAtTime(0.12, t);

      const second = context.createGain();
      second.gain.value = 0.34;
      osc.connect(gain);
      osc2.connect(second);
      second.connect(gain);
      gain.connect(comp);
      comp.connect(context.destination);

      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.14);
      osc2.stop(t + 0.14);
    } catch (_) {}
  }

  function playIncoming(preview) {
    if (!preview && !enabled("acr_sound_on")) return;
    const slider = document.getElementById("volRange");
    const vol = slider ? Number(slider.value) : 85;
    const context = unlockAudio();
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

  let lastSendSound = 0;
  function sendSound() {
    const now = Date.now();
    if (now - lastSendSound < 800) return;
    lastSendSound = now;
    playBloop(false);
  }

  function wireSound() {
    const send = document.getElementById("sendBtn");
    if (send && !send.dataset.acrSendSound) {
      send.dataset.acrSendSound = "1";
      send.addEventListener("click", sendSound, true);
    }
    const bloop = document.getElementById("bloopVolRange");
    if (bloop && !bloop.dataset.acrPreview) {
      bloop.dataset.acrPreview = "1";
      bloop.addEventListener("pointerup", () => playBloop(true));
      bloop.addEventListener("change", () => playBloop(true));
    }
    const incoming = document.getElementById("volRange");
    if (incoming && !incoming.dataset.acrPreview) {
      incoming.dataset.acrPreview = "1";
      incoming.addEventListener("pointerup", () => playIncoming(true));
      incoming.addEventListener("change", () => playIncoming(true));
    }
  }

  document.addEventListener("pointerdown", unlockAudio, { capture: true, once: true });
  document.addEventListener("touchstart", unlockAudio, { capture: true, once: true });

  const root = document.getElementById("targets");
  if (root) {
    new MutationObserver(fixHint).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    root.addEventListener("click", () => setTimeout(fixHint, 0), true);
  }

  fixHint();
  wireSound();
  setInterval(() => { fixHint(); wireSound(); }, 500);
})();
