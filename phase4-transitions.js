/* NewsAI XARC | Phase 4: Cinematic handoff. No app.js modifications needed. */
(function () {
  "use strict";

  const nav = document.getElementById("providerNav");
  const archive = document.getElementById("archiveSection");
  const toolbar = document.getElementById("archiveHeader");
  const feed = document.getElementById("changelogFeed");
  const shell = document.querySelector(".pageShell");
  if (!nav || !archive || !toolbar || !feed || !shell || !window.matchMedia) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktop = window.matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine)");
  const SVG_NS = "http://www.w3.org/2000/svg";

  let queued = false;
  let pendingButton = null;
  let arrivalTimer = 0;
  let refreshTimer = 0;
  let pulseTimer = 0;
  let signalTimer = 0;
  let signal = null;
  let pulsingButton = null;

  function endSignal() {
    window.clearTimeout(signalTimer);
    signalTimer = 0;
    if (signal) signal.remove();
    signal = null;
  }

  function endPulse() {
    window.clearTimeout(pulseTimer);
    pulseTimer = 0;
    if (pulsingButton) pulsingButton.classList.remove("xarcP4Selected");
    pulsingButton = null;
  }

  // All geometry is read only on selection, never on scroll or pointermove.
  function drawHandoff(button) {
    endSignal();
    if (!button || !nav.contains(button) || !desktop.matches || reducedMotion.matches) return;
    if (nav.classList.contains("isDismantled") || nav.classList.contains("isDismantling")) return;

    const orb = button.querySelector(".providerOrb");
    if (!orb) return;
    const shellRect = shell.getBoundingClientRect();
    const source = orb.getBoundingClientRect();
    const target = toolbar.getBoundingClientRect();
    const width = shell.clientWidth;
    const height = shell.scrollHeight;
    const x1 = source.left + source.width / 2 - shellRect.left;
    const y1 = source.bottom + 18 - shellRect.top;
    const x2 = target.left + target.width / 2 - shellRect.left;
    const y2 = target.top - 8 - shellRect.top;
    const distance = y2 - y1;

    // No connector if the layout isn't an ordinary hero -> archive handoff.
    if (distance < 35 || distance > 520 || width <= 0 || height <= 0) return;

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.classList.add("xarcP4Signal");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.style.setProperty(
      "--xarc-p4-accent",
      getComputedStyle(button).getPropertyValue("--provider-accent").trim() || "#8fa2ff"
    );

    const path = document.createElementNS(SVG_NS, "path");
    const control = Math.max(22, Math.min(distance * .56, 150));
    path.setAttribute(
      "d",
      `M ${x1.toFixed(1)} ${y1.toFixed(1)} ` +
      `C ${x1.toFixed(1)} ${(y1 + control).toFixed(1)}, ` +
      `${x2.toFixed(1)} ${(y2 - control).toFixed(1)}, ` +
      `${x2.toFixed(1)} ${y2.toFixed(1)}`
    );
    path.setAttribute("pathLength", "100");
    svg.appendChild(path);
    shell.appendChild(svg);
    signal = svg;
    signalTimer = window.setTimeout(endSignal, 1100);
  }

  function pulseOrb(button) {
    endPulse();
    if (!button || !nav.contains(button) || reducedMotion.matches) return;
    button.classList.add("xarcP4Selected");
    pulsingButton = button;
    pulseTimer = window.setTimeout(endPulse, 700);
  }

  function beginArrival(button) {
    if (archive.hidden || reducedMotion.matches) return;
    window.clearTimeout(arrivalTimer);
    archive.classList.remove("xarcP4Arriving");
    // Removing then reapplying in the next frame reliably replays the one-shot sequence.
    window.requestAnimationFrame(function () {
      if (archive.hidden || reducedMotion.matches) return;
      archive.classList.add("xarcP4Arriving");
      pulseOrb(button);
      drawHandoff(button);
      arrivalTimer = window.setTimeout(function () {
        archive.classList.remove("xarcP4Arriving");
      }, 1200);
    });
  }

  function scheduleArrival(button) {
    if (button) pendingButton = button;
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(function () {
      queued = false;
      const activeButton = pendingButton;
      pendingButton = null;
      beginArrival(activeButton);
    });
  }

  function refreshFeed() {
    if (archive.hidden || reducedMotion.matches) return;
    window.clearTimeout(refreshTimer);
    feed.classList.remove("xarcP4Refreshing");
    window.requestAnimationFrame(function () {
      if (archive.hidden) return;
      feed.classList.add("xarcP4Refreshing");
      refreshTimer = window.setTimeout(function () {
        feed.classList.remove("xarcP4Refreshing");
      }, 380);
    });
  }

  // Bubble-phase handler runs after app.js's button handlers, so selection is known.
  document.addEventListener("click", function (event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const provider = target.closest("[data-provider-id]");
    if (provider && (nav.contains(provider) || provider.closest("#providerRobotDock"))) {
      if (!archive.hidden && provider.getAttribute("aria-current") === "true") {
        scheduleArrival(nav.contains(provider) ? provider : null);
      } else if (archive.hidden) {
        endSignal();
        endPulse();
        archive.classList.remove("xarcP4Arriving");
      }
      return;
    }
    if (target.closest("#tagFilters .tagButton, #paginationControls .paginationButton")) {
      refreshFeed();
    }
  });

  for (const control of ["audienceFilter", "sortOrder"]) {
    document.getElementById(control)?.addEventListener("change", refreshFeed);
  }

  // Also works for bookmarked provider URLs and browser hash navigation.
  window.addEventListener("hashchange", function () {
    if (!archive.hidden) scheduleArrival(null);
  });
  new MutationObserver(function () {
    if (!archive.hidden) scheduleArrival(null);
    else {
      endSignal();
      endPulse();
      archive.classList.remove("xarcP4Arriving");
    }
  }).observe(archive, { attributes: true, attributeFilter: ["hidden"] });

  function cancelDecorations() {
    endSignal();
    endPulse();
  }
  window.addEventListener("resize", cancelDecorations, { passive: true });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) cancelDecorations();
  });
  if (typeof reducedMotion.addEventListener === "function") {
    reducedMotion.addEventListener("change", function () {
      if (reducedMotion.matches) {
        cancelDecorations();
        archive.classList.remove("xarcP4Arriving");
        feed.classList.remove("xarcP4Refreshing");
      }
    });
  }
})();
