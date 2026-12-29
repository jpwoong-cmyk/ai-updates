import { MINI_AI_CHATBOT_CONFIG } from "./config.js";
import { createMiniAiBot } from "./bot-art.js";
import { MiniAiChatPanel } from "./chat-panel.js";

const panel = new MiniAiChatPanel(MINI_AI_CHATBOT_CONFIG);
const { root: launcher, bubble } = createMiniAiBot({
  label: "Open Mini AI Encyclopedia chatbot"
});

// One stable launcher: no timed popovers or duplicate scroll-bound controls.
bubble.remove();
launcher.append("Chat");
launcher.setAttribute("aria-controls", "miniChat");
panel.root.id = "miniChat";
document.querySelector(".headerInner").append(launcher);
launcher.addEventListener("click", () => panel.toggle());

const compact = matchMedia("(max-width: 1199px)");
const reader = document.getElementById("reader");
const header = document.querySelector(".siteHeader");
const dock = document.getElementById("providerRobotDock");
let wasOpen = false;

function syncPanel() {
  const open = panel.root.classList.contains("is-open");
  launcher.setAttribute("aria-expanded", String(open));
  launcher.setAttribute("aria-label", (open ? "Close" : "Open") + " Mini AI Encyclopedia chatbot");
  // On narrow screens chat temporarily replaces the reader, preserving its scroll.
  for (const element of [header, reader, dock, document.querySelector(".skipLink")]) {
    element.inert = open && compact.matches;
  }
  if (!open && wasOpen) launcher.focus({ preventScroll: true });
  if (open && compact.matches && !panel.root.contains(document.activeElement)) {
    panel.closeButton.focus({ preventScroll: true });
  }
  wasOpen = open;
}

new MutationObserver(syncPanel).observe(panel.root, { attributes: true, attributeFilter: ["class"] });
compact.addEventListener("change", syncPanel);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && wasOpen) panel.close();
});
syncPanel();
