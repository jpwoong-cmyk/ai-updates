/* NewsAI XARC | Phase 3: Spatial Interaction. Enhancement only. */
(function () {
  "use strict";

  const nav = document.getElementById("providerNav");
  const archive = document.getElementById("archiveSection");
  if (!nav || !archive || !window.matchMedia) return;

  const finePointer = window.matchMedia(
    "(min-width: 1024px) and (hover: hover) and (pointer: fine)"
  );
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const enabled = () => finePointer.matches && !reducedMotion.matches;

  let surface = null;
  let spot = null;
  let pendingPointer = null;
  let frame = 0;

  function clearSpot() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    pendingPointer = null;
    if (surface) surface.classList.remove("xarcSpotActive");
    if (spot) spot.remove();
    surface = null;
    spot = null;
  }

  function handleArchivePointer(event) {
    if (!enabled()) return;
    const target = event.target instanceof Element ? event.target : null;
    const next = target && target.closest(".archiveToolbar, .changeDateGroup");
    if (!next || !archive.contains(next)) {
      clearSpot();
      return;
    }
    if (surface !== next) {
      clearSpot();
      surface = next;
      spot = document.createElement("span");
      spot.className = "xarcInteractionSpot";
      spot.setAttribute("aria-hidden", "true");
      surface.appendChild(spot);
      surface.classList.add("xarcSpotActive");
    }
    pendingPointer = { x: event.clientX, y: event.clientY };
    if (frame) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      if (!surface || !surface.isConnected || !pendingPointer) return;
      const rect = surface.getBoundingClientRect();
      surface.style.setProperty("--xarc-spot-x", `${pendingPointer.x - rect.left}px`);
      surface.style.setProperty("--xarc-spot-y", `${pendingPointer.y - rect.top}px`);
    });
  }

  archive.addEventListener("pointermove", handleArchivePointer, { passive: true });
  archive.addEventListener("pointerleave", clearSpot);

  let lens = null;
  let lastOrb = null;

  function clearOrb() {
    nav.classList.remove("xarcOrbIsLit");
    lastOrb = null;
  }

  function positionOrb(button) {
    if (!enabled() || nav.classList.contains("isDismantling") ||
        nav.classList.contains("isDismantled")) {
      clearOrb();
      return;
    }
    if (!lens) {
      lens = document.createElement("span");
      lens.className = "xarcOrbLens";
      lens.setAttribute("aria-hidden", "true");
      nav.appendChild(lens);
    }
    if (lastOrb !== button) {
      const orb = button.querySelector(".providerOrb") || button;
      const navRect = nav.getBoundingClientRect();
      const orbRect = orb.getBoundingClientRect();
      lens.style.left = `${orbRect.left - navRect.left + nav.scrollLeft + orbRect.width / 2}px`;
      lens.style.top = `${orbRect.top - navRect.top + nav.scrollTop + orbRect.height / 2}px`;
      lastOrb = button;
    }
    nav.classList.add("xarcOrbIsLit");
  }

  nav.addEventListener("pointermove", function (event) {
    const target = event.target instanceof Element ? event.target : null;
    const button = target && target.closest(".providerOrbButton");
    if (button && nav.contains(button)) positionOrb(button);
    else clearOrb();
  }, { passive: true });
  nav.addEventListener("pointerleave", clearOrb);

  function clearAll() {
    clearSpot();
    clearOrb();
  }
  window.addEventListener("blur", clearAll);
  window.addEventListener("resize", clearAll, { passive: true });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) clearAll();
  });
  // Handles live changes to pointer capabilities and reduced-motion settings.
  for (const query of [finePointer, reducedMotion]) {
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", clearAll);
    }
  }
})();
