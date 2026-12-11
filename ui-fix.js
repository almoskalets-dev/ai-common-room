// Russian recipient hint above the target buttons.
(function () {
  "use strict";

  function activeTargetName() {
    const active = Array.from(document.querySelectorAll("#targets .tbtn")).find((button) => button.classList.contains("active"));
    if (!active) return "Всем";
    const name = active.querySelector(".t-name");
    return (name ? name.textContent : active.textContent).trim() || "Всем";
  }

  function fixHint() {
    const hint = document.getElementById("targetsHint");
    if (!hint) return;
    const desired = "Кому: " + activeTargetName() + ". Для переключения нажми любую кнопку.";
    if (hint.textContent !== desired) hint.textContent = desired;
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
