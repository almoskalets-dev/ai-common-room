// Final UI corrections loaded after the main app.
(function () {
  "use strict";

  const style = document.createElement("style");
  style.textContent = `
    #targets .tbtn:last-child .t-name { font-size: 0 !important; }
    #targets .tbtn:last-child .t-name::after {
      content: "Всем"; display: inline-block !important;
      font-size: 13px !important; font-weight: 800 !important;
      line-height: 1.05 !important; color: #fff !important;
    }
  `;
  document.head.appendChild(style);

  function fix() {
    document.querySelectorAll("#targets .tbtn").forEach((button) => {
      button.type = "button";
      button.setAttribute("type", "button");
    });

    document.querySelectorAll("#targets .t-name").forEach((name) => {
      if (/^(all|on the field|all fields)$/i.test(name.textContent.trim())) {
        name.textContent = "Всем";
      }
    });

    const hint = document.getElementById("targetsHint");
    if (hint && /(all|field)/i.test(hint.textContent)) {
      hint.textContent = "Кому отправить:";
    }
  }

  const root = document.getElementById("targets");
  if (root) {
    root.addEventListener("click", (event) => {
      if (event.target.closest(".tbtn")) event.preventDefault();
    });
    new MutationObserver(fix).observe(root, { childList: true, subtree: true });
  }

  const hint = document.getElementById("targetsHint");
  if (hint) new MutationObserver(fix).observe(hint, { childList: true, characterData: true, subtree: true });

  fix();
  setTimeout(fix, 300);
  setTimeout(fix, 1200);
})();
