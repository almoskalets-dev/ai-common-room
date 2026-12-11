// Compact recipient buttons and Russian recipient hint.
(function () {
  "use strict";

  const style = document.createElement("style");
  style.textContent = `
    #targets .tbtn {
      min-height: 50px !important; height: 50px !important;
      padding: 3px 2px !important; gap: 1px !important;
    }
    #targets .t-avatar {
      font-size: 18px !important; height: 19px !important; line-height: 19px !important;
    }
    #targets .t-name {
      font-size: 11.5px !important; line-height: 1 !important;
    }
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
  setInterval(fixHint, 500);
})();
