/* Patrick's European Portuguese (pt-PT) Studio — Living Tree 60fps Motion Engine (Wada Sanzo #290) */
(function () {
  "use strict";

  const TREE_NODES = [
    // ROOTS (Base — largest medallions, cat_roots.webp)
    {
      id: "words",
      route: "words",
      tier: "root",
      tierLabel: "Root · Foundation",
      title: "Base Words",
      sub: "Top 2,500 Words",
      art: "hub/art/cat_roots.webp",
      desktop: { x: 29, y: 85 },
      mobile: { x: 24, y: 76 },
      parents: [],
      deckIds: [],
    },
    {
      id: "sentences",
      route: "sentences",
      tier: "root",
      tierLabel: "Root · Foundation",
      title: "Base Sentences",
      sub: "Top 2,500 Lines",
      art: "hub/art/cat_roots.webp",
      desktop: { x: 50, y: 89 },
      mobile: { x: 50, y: 86 },
      parents: [],
      deckIds: [],
    },
    {
      id: "listening",
      route: "listening",
      tier: "root",
      tierLabel: "Root · Immersion",
      title: "Active Listening",
      sub: "128 Audio Tracks",
      art: "hub/art/cat_roots.webp",
      desktop: { x: 71, y: 85 },
      mobile: { x: 76, y: 76 },
      parents: [],
      deckIds: [],
    },

    // TRUNK (2 Distinct Main Places)
    {
      id: "islands",
      route: "islands",
      tier: "trunk",
      tierLabel: "Lower Trunk · Personal Core",
      title: "My Stories",
      sub: "10 Islands · 600 Lines",
      art: "hub/art/cat_stories.webp",
      desktop: { x: 50, y: 71 },
      mobile: { x: 50, y: 62 },
      parents: ["words", "sentences", "listening"],
      deckIds: ["02_islands_b1", "02_islands_b2", "02_islands_qa"],
    },
    {
      id: "verbs",
      route: "verbs",
      tier: "trunk",
      tierLabel: "Upper Trunk · Structure",
      title: "Verbs & Patterns",
      sub: "200 Verbs & Grammar",
      art: "hub/art/cat_grammar.webp",
      desktop: { x: 50, y: 54 },
      mobile: { x: 50, y: 49 },
      parents: ["islands"],
      deckIds: ["03_verbs_200", "03_verbs_core15", "04_grammar"],
    },

    // BIG PRIMARY BRANCHES (Left & Right Boughs)
    {
      id: "sounds",
      route: "sounds",
      tier: "bough",
      tierLabel: "Left Bough · Ear & Mouth",
      title: "Lisbon Sounds",
      sub: "5 New Sounds & Quiz",
      art: "hub/art/cat_sounds.webp",
      desktop: { x: 26, y: 44 },
      mobile: { x: 25, y: 38 },
      parents: ["verbs"],
      deckIds: ["01_sounds"],
    },
    {
      id: "bridge",
      route: "bridge",
      tier: "bough",
      tierLabel: "Right Bough · RO ↔ PT",
      title: "RO ↔ PT & Traps",
      sub: "Shortcuts & Shield",
      art: "hub/art/cat_bridge.webp",
      desktop: { x: 74, y: 44 },
      mobile: { x: 75, y: 38 },
      parents: ["verbs"],
      deckIds: ["05_shield"],
    },

    // SMALL UPPER BRANCHES (4 Compact Canopy Twigs framing the Crimson Moon)
    {
      id: "flashcards",
      route: "flashcards",
      tier: "twig",
      tierLabel: "Canopy · Daily Recall",
      title: "Smart Cards",
      sub: "2,511 Cards",
      art: "hub/art/cat_cards.webp",
      desktop: { x: 17, y: 26 },
      mobile: { x: 23, y: 26 },
      parents: ["sounds"],
      deckIds: ["all"],
    },
    {
      id: "daily",
      route: "daily",
      tier: "twig",
      tierLabel: "Canopy · Rhythm",
      title: "Daily Plan",
      sub: "Checklist & Timers",
      art: "hub/art/cat_cards.webp",
      desktop: { x: 33, y: 16 },
      mobile: { x: 29, y: 15 },
      parents: ["sounds", "verbs"],
      deckIds: [],
    },
    {
      id: "numbers",
      route: "numbers",
      tier: "twig",
      tierLabel: "Canopy · Real Life",
      title: "Numbers & Time",
      sub: "Euros, Clocks & Dates",
      art: "hub/art/cat_courtyard.webp",
      desktop: { x: 67, y: 16 },
      mobile: { x: 71, y: 15 },
      parents: ["bridge", "verbs"],
      deckIds: ["06_numbers"],
    },
    {
      id: "guides",
      route: "guides",
      tier: "twig",
      tierLabel: "Canopy · Studio Shelf",
      title: "Guides & Anki",
      sub: "6 Guides & Podcasts",
      art: "hub/art/cat_courtyard.webp",
      desktop: { x: 83, y: 26 },
      mobile: { x: 77, y: 26 },
      parents: ["bridge"],
      deckIds: [],
    },
  ];

  const NODE_MAP = Object.fromEntries(TREE_NODES.map((n) => [n.route, n]));

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isReducedMotion() {
    try {
      return typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (e) {
      return false;
    }
  }

  function isMobileViewport() {
    try {
      return typeof window !== "undefined" && typeof window.innerWidth === "number" && window.innerWidth <= 768;
    } catch (e) {
      return false;
    }
  }

  function getNodeCoords(node, mobile) {
    return mobile ? node.mobile : node.desktop;
  }

  // Smooth organic cubic Bezier flowing upward from child/parent root -> upper node
  function buildVeinPath(fromPt, toPt) {
    const dx = toPt.x - fromPt.x;
    const dy = toPt.y - fromPt.y;
    const c1x = fromPt.x + dx * 0.16;
    const c1y = fromPt.y + dy * 0.56;
    const c2x = toPt.x - dx * 0.18;
    const c2y = toPt.y - dy * 0.34;
    return `M ${fromPt.x.toFixed(2)} ${fromPt.y.toFixed(2)} C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${toPt.x.toFixed(2)} ${toPt.y.toFixed(2)}`;
  }

  // ===== 60fps Canvas Sunlight Motes / Moonlit Fireflies =====
  let moteState = {
    rafId: null,
    canvas: null,
    ctx: null,
    motes: [],
    running: false,
    width: 0,
    height: 0,
  };

  function stopMotes() {
    moteState.running = false;
    if (moteState.rafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(moteState.rafId);
    }
    moteState.rafId = null;
  }

  function seedMotes(w, h) {
    const count = w < 640 ? 22 : 38;
    const arr = [];
    for (let i = 0; i < count; i++) {
      const kind = i % 9 === 0 ? "crimson" : i % 3 === 0 ? "cobalt" : "lemon";
      arr.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: kind === "crimson" ? 1.6 + Math.random() * 1.8 : 1.3 + Math.random() * 2.5,
        vy: -(0.14 + Math.random() * 0.34),
        vx: (Math.random() - 0.5) * 0.22,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 0.01 + Math.random() * 0.018,
        kind,
      });
    }
    moteState.motes = arr;
  }

  function resizeMoteCanvas() {
    const c = moteState.canvas;
    if (!c || !c.parentElement) return;
    const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    const w = c.parentElement.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 1280) || 1280;
    const h = c.parentElement.clientHeight || (typeof window !== "undefined" ? window.innerHeight : 800) || 800;
    moteState.width = w;
    moteState.height = h;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    if (moteState.ctx && moteState.ctx.setTransform) {
      moteState.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (!moteState.motes.length) seedMotes(w, h);
  }

  function tickMotes() {
    if (!moteState.running || !moteState.ctx) return;
    if (typeof document !== "undefined" && document.hidden) {
      moteState.rafId = requestAnimationFrame(tickMotes);
      return;
    }
    const ctx = moteState.ctx;
    const w = moteState.width;
    const h = moteState.height;
    ctx.clearRect(0, 0, w, h);

    const isDark = typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") !== "light";
    for (const m of moteState.motes) {
      m.phase += m.phaseSpeed;
      m.x += m.vx + Math.sin(m.phase) * 0.16;
      m.y += m.vy;
      if (m.y < -14) {
        m.y = h + 12;
        m.x = Math.random() * w;
      }
      if (m.x < -14) m.x = w + 12;
      if (m.x > w + 14) m.x = -12;

      const alpha = (isDark ? 0.36 : 0.28) + Math.sin(m.phase) * 0.26;
      const a = Math.max(0.06, Math.min(0.88, alpha));
      // Soft outer halo for gaslamp embers
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 2.4, 0, Math.PI * 2);
      if (m.kind === "cobalt") {
        ctx.fillStyle = `rgba(143, 177, 153, ${(a * 0.24).toFixed(3)})`;
      } else if (m.kind === "crimson") {
        ctx.fillStyle = `rgba(196, 114, 130, ${(a * 0.28).toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(209, 200, 151, ${(a * 0.28).toFixed(3)})`;
      }
      ctx.fill();

      // Crisp glowing core
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      if (m.kind === "cobalt") {
        ctx.fillStyle = `rgba(143, 177, 153, ${a.toFixed(3)})`;
      } else if (m.kind === "crimson") {
        ctx.fillStyle = `rgba(227, 168, 179, ${a.toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(236, 226, 176, ${a.toFixed(3)})`;
      }
      ctx.fill();
    }
    moteState.rafId = requestAnimationFrame(tickMotes);
  }

  function startMotes(canvasEl) {
    stopMotes();
    if (!canvasEl || isReducedMotion() || typeof requestAnimationFrame !== "function") return;
    let ctx = null;
    try {
      ctx = canvasEl.getContext && canvasEl.getContext("2d");
    } catch (e) {}
    if (!ctx) return;
    moteState.canvas = canvasEl;
    moteState.ctx = ctx;
    moteState.motes = [];
    resizeMoteCanvas();
    moteState.running = true;
    moteState.rafId = requestAnimationFrame(tickMotes);
  }

  // ===== Render Full-Screen Living Tree Home =====
  let activeResizeHandler = null;
  let lastZoomOrigin = { x: 50, y: 50 };

  function renderTreeHome(root, opts) {
    const progressMap = (opts && opts.progressMap) || {};
    const onSelectRoute = (opts && opts.onSelectRoute) || function () {};
    const onOpenMap = (opts && opts.onOpenMap) || function () {};
    const onOpenPhone = (opts && opts.onOpenPhone) || function () {};
    const onToggleTheme = (opts && opts.onToggleTheme) || function () {};
    const theme = (opts && opts.theme) || "light";
    const zoomBack = !!(opts && opts.zoomBack);
    const mobile = isMobileViewport();

    // Build SVG sap vein paths flowing upward: Roots -> Trunk -> Boughs -> Twigs
    const veinsHtml = [];
    TREE_NODES.forEach((target) => {
      if (!target.parents || !target.parents.length) return;
      const toPt = getNodeCoords(target, mobile);
      const tProg = progressMap[target.route] || { pct: 0, active: false };
      target.parents.forEach((parentId, pIdx) => {
        const src = NODE_MAP[parentId];
        if (!src) return;
        const fromPt = getNodeCoords(src, mobile);
        const sProg = progressMap[src.route] || { pct: 0, active: false };
        const d = buildVeinPath(fromPt, toPt);
        const energized = tProg.pct > 0 || sProg.pct > 0 || tProg.active;
        const delay = ((pIdx * 0.9 + (target.desktop.x % 7) * 0.35) % 4.5).toFixed(2);
        const cls = energized ? "vein-pulse energized" : "vein-pulse";
        const width = target.tier === "trunk" ? 0.55 : target.tier === "bough" ? 0.44 : 0.34;
        veinsHtml.push(`<path class="vein-base" d="${d}" stroke-width="${(width + 0.15).toFixed(2)}" />`);
        veinsHtml.push(`<path class="${cls}" d="${d}" stroke-width="${width.toFixed(2)}" style="animation-delay:-${delay}s" />`);
      });
    });

    const RING_R = 20;
    const RING_C = +(2 * Math.PI * RING_R).toFixed(2);

    const nodesHtml = TREE_NODES.map((n) => {
      const pt = getNodeCoords(n, mobile);
      const prog = progressMap[n.route] || { pct: 0, badge: "", active: false };
      const pct = Math.max(0, Math.min(100, Math.round(prog.pct || 0)));
      const dashOffset = +(RING_C * (1 - pct / 100)).toFixed(2);
      const glowCls = prog.active || pct > 0 ? " has-glow" : "";
      const tierCls = `tier-${n.tier}`;
      return `
        <button
          type="button"
          class="tree-node ${tierCls}${glowCls}"
          data-node-route="${esc(n.route)}"
          data-nx="${pt.x}"
          data-ny="${pt.y}"
          style="left:${pt.x}%;top:${pt.y}%"
          aria-label="${esc(n.title)} — ${esc(n.sub)}"
        >
          <span class="tree-node-orb" aria-hidden="true">
            <svg class="node-halo" viewBox="0 0 46 46">
              <circle class="node-halo-track" cx="23" cy="23" r="${RING_R}" />
              <circle class="node-halo-fill" cx="23" cy="23" r="${RING_R}" stroke-dasharray="${RING_C}" stroke-dashoffset="${dashOffset}" />
            </svg>
            <span class="tree-node-core"></span>
          </span>
          <span class="tree-node-text">
            <span class="tree-node-title">${esc(n.title)}</span>
            <span class="tree-node-sub">${esc(n.sub)}</span>
          </span>
          ${prog.badge ? `<span class="tree-node-badge">${esc(prog.badge)}</span>` : ""}
        </button>
      `;
    }).join("");

    const summaryDue = (progressMap.flashcards && progressMap.flashcards.badge) || "";
    const summaryDaily = (progressMap.daily && progressMap.daily.badge) || "";

    // Build 24 delicate antique-brass astrolabe clockwork ticks + 12 inner gear teeth
    const tickLines = Array.from({ length: 24 }, (_, idx) => {
      const ang = (idx * 15 * Math.PI) / 180;
      const major = idx % 2 === 0;
      const r1 = major ? 216 : 222;
      const r2 = 232;
      const x1 = (250 + Math.cos(ang) * r1).toFixed(1);
      const y1 = (250 + Math.sin(ang) * r1).toFixed(1);
      const x2 = (250 + Math.cos(ang) * r2).toFixed(1);
      const y2 = (250 + Math.sin(ang) * r2).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${major ? "astro-tick-major" : "astro-tick"}" />`;
    }).join("");

    const gearTicks = Array.from({ length: 16 }, (_, idx) => {
      const ang = (idx * 22.5 * Math.PI) / 180;
      const x1 = (250 + Math.cos(ang) * 102).toFixed(1);
      const y1 = (250 + Math.sin(ang) * 102).toFixed(1);
      const x2 = (250 + Math.cos(ang) * 114).toFixed(1);
      const y2 = (250 + Math.sin(ang) * 114).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="astro-gear-tooth" />`;
    }).join("");

    root.innerHTML = `
      <section class="tree-stage${zoomBack ? " zoom-return" : ""}" id="tree-stage" aria-label="Living Portuguese Learning Tree">
        <div class="tree-camera" id="tree-camera" style="transform-origin:${lastZoomOrigin.x}% ${lastZoomOrigin.y}%">
          <div class="tree-art-layer" aria-hidden="true">
            <picture class="tree-picture">
              <source media="(max-width: 768px)" srcset="hub/art/tree_mobile.webp" />
              <img class="tree-art-img" src="hub/art/tree_desktop.webp" alt="" decoding="async" fetchpriority="high" />
            </picture>
            <div class="tree-atmosphere"></div>
            <div class="tree-crimson-moon"></div>
            <div class="tree-sunbeams"></div>
          </div>

          <!-- Counter-Rotating Antique Brass Sacred Astrolabe & Clockwork Halo -->
          <div class="tree-astrolabe-wrap" aria-hidden="true">
            <svg class="tree-astrolabe-svg" id="tree-astrolabe-svg" viewBox="0 0 500 500">
              <g class="astro-ring-outer">
                <circle cx="250" cy="250" r="232" class="astro-stroke-gold" stroke-dasharray="10 6" />
                <circle cx="250" cy="250" r="214" class="astro-stroke-faint" />
                ${tickLines}
                <polygon points="250,10 255,18 250,26 245,18" class="astro-diamond" />
                <polygon points="250,474 255,482 250,490 245,482" class="astro-diamond" />
                <polygon points="10,250 18,245 26,250 18,255" class="astro-diamond" />
                <polygon points="474,250 482,245 490,250 482,255" class="astro-diamond" />
              </g>
              <g class="astro-ring-inner">
                <circle cx="250" cy="250" r="176" class="astro-stroke-mist" stroke-dasharray="3 9" />
                <circle cx="250" cy="250" r="158" class="astro-stroke-gold" stroke-opacity="0.24" />
                <polygon points="250,92 362,138 408,250 362,362 250,408 138,362 92,250 138,138" class="astro-geo" />
                <polygon points="250,104 388,250 250,396 112,250" class="astro-geo" />
              </g>
              <g class="astro-ring-core">
                <circle cx="250" cy="250" r="102" class="astro-stroke-gold" stroke-opacity="0.22" />
                <circle cx="250" cy="250" r="84" class="astro-stroke-crimson" stroke-dasharray="6 8" />
                ${gearTicks}
              </g>
            </svg>
          </div>

          <!-- Swirling "Above the Gray Fog" Multi-Layer Celadon-Gray Mist -->
          <div class="tree-fog-layer tree-fog-back" aria-hidden="true"></div>
          <div class="tree-fog-layer tree-fog-front" aria-hidden="true"></div>

          <canvas class="tree-motes-canvas" id="tree-motes-canvas" aria-hidden="true"></canvas>

          <svg class="tree-veins-svg" id="tree-veins-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="sapGrad" x1="0%" y1="100%" x2="0%" y2="0%">
                <stop offset="0%" stop-color="#D1C897" stop-opacity="0.96" />
                <stop offset="48%" stop-color="#F2E6B8" stop-opacity="0.98" />
                <stop offset="100%" stop-color="#8FB199" stop-opacity="0.92" />
              </linearGradient>
            </defs>
            ${veinsHtml.join("")}
          </svg>

          <div class="tree-nodes-layer" id="tree-nodes-layer">
            ${nodesHtml}
          </div>
        </div>

        <!-- Floating Top Studio Chrome (No Sidebar) -->
        <header class="tree-hud-top">
          <div class="tree-brand-pill">
            <span class="tree-brand-dot" aria-hidden="true"></span>
            <span class="tree-brand-name">Portugal Studio</span>
            <span class="tree-brand-tag">Lisbon · pt-PT</span>
          </div>
          <div class="tree-hud-actions">
            <button type="button" class="tree-hud-btn" id="tree-btn-map" aria-label="Open all 11 study rooms">All Rooms</button>
            <button type="button" class="tree-hud-btn tree-hud-phone" id="tree-btn-phone" title="Open on Phone (QR)">Phone QR</button>
            <button type="button" class="tree-hud-btn tree-hud-theme" id="tree-btn-theme" title="Switch Gray Fog Dark / Archival Light mode" aria-label="Switch Dark or Light theme">${theme === "dark" ? "☀️" : "🌙"}</button>
          </div>
        </header>

        <!-- Gentle Floating Bottom Whisper Bar -->
        <div class="tree-hud-bottom" aria-label="Quick study cue">
          <span class="tree-whisper-text">Tap any root, trunk, or branch to enter</span>
          <div class="tree-quick-chips">
            ${summaryDaily ? `<button type="button" class="tree-chip" data-quick-route="daily">Today ${esc(summaryDaily)}</button>` : ""}
            ${summaryDue ? `<button type="button" class="tree-chip tree-chip-lemon" data-quick-route="flashcards">Cards · ${esc(summaryDue)}</button>` : ""}
          </div>
        </div>
      </section>
    `;

    // Clean zoom-return entrance when arriving back from a branch
    if (zoomBack && !isReducedMotion() && typeof requestAnimationFrame === "function") {
      const stageEl = document.getElementById("tree-stage");
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (stageEl) stageEl.classList.remove("zoom-return");
        });
      });
    } else if (zoomBack) {
      const stageEl = document.getElementById("tree-stage");
      if (stageEl) stageEl.classList.remove("zoom-return");
    }

    // Bind camera zoom + route selection
    let zooming = false;
    function triggerZoomTo(route, nx, ny) {
      if (zooming) return;
      zooming = true;
      lastZoomOrigin = { x: nx, y: ny };
      const cam = document.getElementById("tree-camera");
      const stage = document.getElementById("tree-stage");
      if (!cam || !stage || isReducedMotion() || typeof requestAnimationFrame !== "function") {
        stopMotes();
        onSelectRoute(route);
        return;
      }
      cam.style.transformOrigin = `${nx}% ${ny}%`;
      stage.classList.add("zoom-entering");
      setTimeout(() => {
        stopMotes();
        onSelectRoute(route);
      }, 420);
    }

    root.querySelectorAll("[data-node-route]").forEach((btn) => {
      btn.onclick = () => {
        const r = btn.dataset.nodeRoute;
        const nx = parseFloat(btn.dataset.nx) || 50;
        const ny = parseFloat(btn.dataset.ny) || 50;
        triggerZoomTo(r, nx, ny);
      };
    });

    root.querySelectorAll("[data-quick-route]").forEach((btn) => {
      btn.onclick = () => {
        const r = btn.dataset.quickRoute;
        const node = NODE_MAP[r];
        const pt = node ? getNodeCoords(node, mobile) : { x: 50, y: 50 };
        triggerZoomTo(r, pt.x, pt.y);
      };
    });

    const bm = document.getElementById("tree-btn-map");
    if (bm) bm.onclick = onOpenMap;
    const bp = document.getElementById("tree-btn-phone");
    if (bp) bp.onclick = onOpenPhone;
    const bt = document.getElementById("tree-btn-theme");
    if (bt) bt.onclick = onToggleTheme;

    // Start 60fps motes canvas
    startMotes(document.getElementById("tree-motes-canvas"));

    // Keep veins & motes responsive across orientation/window resize
    if (activeResizeHandler && typeof window !== "undefined" && window.removeEventListener) {
      window.removeEventListener("resize", activeResizeHandler);
    }
    let lastWasMobile = mobile;
    activeResizeHandler = () => {
      const nowMobile = isMobileViewport();
      if (nowMobile !== lastWasMobile) {
        lastWasMobile = nowMobile;
        if (document.getElementById("tree-stage")) {
          renderTreeHome(root, Object.assign({}, opts, { zoomBack: false }));
        }
        return;
      }
      resizeMoteCanvas();
    };
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("resize", activeResizeHandler);
    }
  }

  function unmountTree() {
    stopMotes();
    if (activeResizeHandler && typeof window !== "undefined" && window.removeEventListener) {
      window.removeEventListener("resize", activeResizeHandler);
      activeResizeHandler = null;
    }
  }

  window.PT_TREE = {
    NODES: TREE_NODES,
    NODE_MAP,
    renderTreeHome,
    unmountTree,
  };
})();
