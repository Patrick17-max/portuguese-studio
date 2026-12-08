/* Patrick's European Portuguese (pt-PT) Learning Hub — Zero-Dependency Interactive App */
(function () {
  "use strict";

  const HUB = window.PT_HUB || {};
  const STORE_KEY = "patrick_ptpt_hub_v1";
  const FSRS_STORE_KEY = "patrick_ptpt_fsrs_v1";

  function isCloudHost() {
    try {
      return window.location.protocol === "https:" && !isLoopbackUrl(window.location.origin);
    } catch (e) {
      return false;
    }
  }

  // ===== Helpers =====
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveStore(obj) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(obj));
    } catch (e) {
      // Ignore storage quota / private-mode failures gracefully
    }
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ===== XSS-Safe Offline Markdown-to-HTML Renderer =====
  function renderMdInline(raw) {
    const codeTokens = [];
    const withCodeSlots = String(raw == null ? "" : raw).replace(/`([^`\n]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${esc(code)}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });
    let s = esc(withCodeSlots);
    // Allow explicit line breaks inside Markdown table cells safely
    s = s.replace(/&lt;br\s*\/?&gt;/gi, "<br>");
    // Tokenize safe http/https links BEFORE emphasis so URLs containing '*' are never corrupted
    const linkTokens = [];
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)\)/g, (_, label, url) => {
      const idx = linkTokens.length;
      const styledLabel = applyMdEmphasis(label);
      linkTokens.push(`<a href="${url}" target="_blank" rel="noopener noreferrer">${styledLabel}</a>`);
      return `\u0000LINK${idx}\u0000`;
    });
    s = applyMdEmphasis(s);
    // Restore links, then inline code spans
    s = s.replace(/\u0000LINK(\d+)\u0000/g, (_, idx) => linkTokens[parseInt(idx, 10)] || "");
    s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[parseInt(idx, 10)] || "");
    return s;
  }

  function applyMdEmphasis(s) {
    // Bold+italic (***...***) first to guarantee valid HTML tag nesting
    s = s.replace(/\*\*\*((?:(?!\*\*\*).)+?)\*\*\*/g, "<strong><em>$1</em></strong>");
    // Bold (supports nested single-* italics inside bold), strikethrough, italic
    s = s.replace(/\*\*((?:(?!\*\*).)+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/~~((?:(?!~~).)+?)~~/g, "<del>$1</del>");
    s = s.replace(/\*([^*\n]+?)\*/g, "<em>$1</em>");
    return s;
  }

  function splitMdTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
    if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);
    const cells = [];
    let cur = "";
    let inCode = false;
    for (let k = 0; k < trimmed.length; k++) {
      const ch = trimmed[k];
      if (ch === "\\" && !inCode && k + 1 < trimmed.length && trimmed[k + 1] === "|") {
        cur += "|";
        k += 1;
        continue;
      }
      if (ch === "`") {
        inCode = !inCode;
        cur += ch;
        continue;
      }
      if (ch === "|" && !inCode) {
        cells.push(cur.trim());
        cur = "";
        continue;
      }
      cur += ch;
    }
    cells.push(cur.trim());
    return cells;
  }

  function isMdTableSep(line) {
    if (!line || !line.includes("|")) return false;
    const cells = splitMdTableRow(line);
    return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
  }

  function renderMarkdown(md) {
    const lines = String(md == null ? "" : md).replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    const listStack = []; // { type: 'ul'|'ol', indent: number, hasOpenLi: boolean }
    let i = 0;

    function closeListsTo(minIndent, closeEqualDiffType) {
      while (listStack.length > 0) {
        const top = listStack[listStack.length - 1];
        const shouldClose =
          minIndent < 0 ||
          top.indent > minIndent ||
          (closeEqualDiffType && top.indent === minIndent && top.type !== closeEqualDiffType);
        if (!shouldClose) break;
        if (top.hasOpenLi) out.push("</li>");
        out.push(`</${top.type}>`);
        listStack.pop();
      }
    }

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Blank line
      if (!trimmed) {
        closeListsTo(-1);
        i += 1;
        continue;
      }

      // Fenced code block
      if (/^```/.test(trimmed)) {
        closeListsTo(-1);
        const codeLines = [];
        i += 1;
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        out.push(`<pre><code>${esc(codeLines.join("\n"))}</code></pre>`);
        continue;
      }

      // Horizontal rule
      if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
        closeListsTo(-1);
        out.push("<hr>");
        i += 1;
        continue;
      }

      // Headings h1-h6
      const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        closeListsTo(-1);
        const lvl = hMatch[1].length;
        out.push(`<h${lvl}>${renderMdInline(hMatch[2])}</h${lvl}>`);
        i += 1;
        continue;
      }

      // Blockquote (supports multi-paragraph quotes separated by bare '>')
      if (/^>\s?/.test(trimmed)) {
        closeListsTo(-1);
        const bqParas = [[]];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          const text = lines[i].trim().replace(/^>\s?/, "");
          if (!text) {
            if (bqParas[bqParas.length - 1].length) bqParas.push([]);
          } else {
            bqParas[bqParas.length - 1].push(text);
          }
          i += 1;
        }
        const bqHtml = bqParas
          .filter((p) => p.length > 0)
          .map((p) => `<p>${p.map(renderMdInline).join("<br>")}</p>`)
          .join("");
        out.push(`<blockquote>${bqHtml}</blockquote>`);
        continue;
      }

      // GFM Pipe Table (with or without outer '|' borders)
      if (trimmed.includes("|") && i + 1 < lines.length && isMdTableSep(lines[i + 1])) {
        closeListsTo(-1);
        const headers = splitMdTableRow(trimmed);
        const seps = splitMdTableRow(lines[i + 1]);
        const aligns = seps.map((s) => {
          if (s.startsWith(":") && s.endsWith(":")) return "center";
          if (s.endsWith(":")) return "right";
          return "left";
        });
        i += 2;
        const bodyRows = [];
        while (i < lines.length) {
          const bt = lines[i].trim();
          if (!bt || !bt.includes("|") || /^```/.test(bt) || /^#{1,6}\s+/.test(bt) || /^>\s?/.test(bt)) break;
          bodyRows.push(splitMdTableRow(lines[i]));
          i += 1;
        }
        const thHtml = headers
          .map((h, idx) => `<th style="text-align:${aligns[idx] || "left"}">${renderMdInline(h)}</th>`)
          .join("");
        const tbHtml = bodyRows
          .map(
            (row) =>
              `<tr>${headers
                .map((_, idx) => `<td style="text-align:${aligns[idx] || "left"}">${renderMdInline(row[idx] || "")}</td>`)
                .join("")}</tr>`
          )
          .join("");
        out.push(`<div class="table-wrap"><table class="data-table"><thead><tr>${thHtml}</tr></thead><tbody>${tbHtml}</tbody></table></div>`);
        continue;
      }

      // Unordered or Ordered List item (supports arbitrary nesting + preserves ol start number)
      const listMatch = line.match(/^(\s*)(?:([-*+])|(\d+)\.)\s+(.+)$/);
      if (listMatch) {
        const indent = listMatch[1].replace(/\t/g, "  ").length;
        const type = listMatch[2] ? "ul" : "ol";
        const startNum = listMatch[3] ? parseInt(listMatch[3], 10) : 1;
        const content = listMatch[4];

        closeListsTo(indent, type);
        const top = listStack[listStack.length - 1];
        if (!top || indent > top.indent) {
          listStack.push({ type, indent, hasOpenLi: false });
          out.push(type === "ol" && startNum !== 1 ? `<ol start="${startNum}">` : `<${type}>`);
        } else if (top.hasOpenLi) {
          out.push("</li>");
        }
        listStack[listStack.length - 1].hasOpenLi = true;
        out.push(`<li>${renderMdInline(content)}`);
        i += 1;
        continue;
      }

      // Paragraph
      closeListsTo(-1);
      const paraLines = [];
      while (i < lines.length) {
        const cur = lines[i];
        const ct = cur.trim();
        if (!ct) break;
        if (/^```/.test(ct) || /^(\*{3,}|-{3,}|_{3,})$/.test(ct) || /^#{1,6}\s+/.test(ct) || /^>\s?/.test(ct)) break;
        if (/^\s*(?:[-*+]|\d+\.)\s+/.test(cur)) break;
        if (ct.includes("|") && i + 1 < lines.length && isMdTableSep(lines[i + 1])) break;
        paraLines.push(ct);
        i += 1;
      }
      out.push(`<p>${paraLines.map(renderMdInline).join(" ")}</p>`);
    }

    closeListsTo(-1);
    return out.join("\n");
  }

  // ===== Core 2,500 Sentence Domains (2001–2500) =====
  const CORE_SENTENCE_DOMAINS = [
    ["cafe_restaurant", "Café & Restaurant"],
    ["transport_travel", "Transport & Travel"],
    ["shopping_money", "Shopping & Money"],
    ["home_routine", "Home & Routine"],
    ["phone_tech", "Phone & Tech"],
    ["work_projects", "Work & Projects"],
    ["social_opinions", "Social & Opinions"],
    ["health_pharmacy", "Health & Pharmacy"],
    ["time_weather", "Time & Weather"],
    ["connectors_requests", "Connectors & Requests"],
  ];
  const CORE_DOMAIN_LABELS = Object.fromEntries([
    ["corpus_spoken", "Spoken Corpus"],
    ...CORE_SENTENCE_DOMAINS,
  ]);

  function matchesCoreSentenceTag(cat, selectedTag) {
    if (selectedTag === "all") return true;
    if (selectedTag === "everyday_portugal") return cat !== "corpus_spoken";
    return cat === selectedTag;
  }

  if (HUB) {
    HUB._renderMarkdown = renderMarkdown;
  }

  // ===== Canonical Routes & Legacy Aliases (Living Tree + 11 Rooms) =====
  const VALID_ROUTES = [
    "tree",
    "words", "sentences", "listening",
    "islands", "verbs",
    "sounds", "bridge",
    "flashcards", "daily", "numbers", "guides",
  ];
  const LEGACY_ALIASES = {
    today: "daily",
    core: "words",
    shield: "bridge",
    resources: "guides",
  };

  function resolveRoute(rawHash) {
    const clean = String(rawHash || "").replace(/^#/, "").trim().toLowerCase();
    if (!clean) return "tree";
    const mapped = LEGACY_ALIASES[clean] || clean;
    return VALID_ROUTES.includes(mapped) ? mapped : "tree";
  }

  function isDesktopWide() {
    return typeof window !== "undefined" && typeof window.innerWidth === "number" ? window.innerWidth >= 960 : true;
  }

  // ===== Persistent State =====
  const saved = loadStore();
  const state = {
    route: resolveRoute(window.location.hash || "#tree"),
    theme: saved.theme || "dark",
    phase: saved.phase || 1,
    busyFloor: !!saved.busyFloor,
    dailyChecks: saved.dailyChecks || {},
    clipSpeed: saved.clipSpeed || 1.0,
    blurPt: false,

    // View-specific UI state
    soundsTab: "pairs",
    soundsDay: 1,
    soundsQuizDay: 1,
    soundsShowHints: true,

    islandsMode: "browse", // browse | recall | qa | tracks
    islandsBatch: "all",
    islandsFilter: "all",
    islandsSearch: "",

    verbsTab: "top200", // top200 | core15 | grammar | tracks
    verbsMode: "browse", // browse | recall
    verbsLevel: "A1",
    verbsSearch: "",
    core15Verb: "all",
    core15Tense: "all",
    grammarLevel: "A1",
    grammarSet: 1,
    grammarShowHint: false,

    shieldTab: "shortcuts", // shortcuts | ff | nc | br | anchors | quiz
    shieldCat: "all",
    shieldSearch: "",

    numbersTab: "0–100",
    numbersSearch: "",
    numbersMode: "browse", // browse | quiz

    coreTab: "words", // words | sentences | audio (kept in sync with #words/#sentences/#listening)
    coreChapter: 1,
    coreSearch: "",
    coreTag: "all",
    corePage: 1,
    coreAudioSet: "sentences_pt_only",
    listeningTab: "core", // core | packs

    fcMode: "overview", // overview | study
    fcDeck: "all",
    fcExtraNew: 0,
  };

  function persist() {
    saveStore({
      theme: state.theme,
      phase: state.phase,
      busyFloor: state.busyFloor,
      dailyChecks: state.dailyChecks,
      clipSpeed: state.clipSpeed,
    });
  }

  // ===== Gentle Web Audio Chime (Offline) =====
  function playChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, now + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.12 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.12);
        osc.stop(now + i * 0.12 + 0.48);
      });
    } catch (e) {}
  }

  // ===== Audio Playback Engine =====
  const clipAudio = document.getElementById("clip-player");
  const gpBar = document.getElementById("global-player");
  const gpAudio = document.getElementById("gp-audio");
  const gpTitle = document.getElementById("gp-title");
  const gpSub = document.getElementById("gp-sub");
  const gpTime = document.getElementById("gp-time");
  const gpPlay = document.getElementById("gp-play");
  const gpSeek = document.getElementById("gp-seek");
  const gpProgressFill = document.getElementById("gp-progress-fill");
  const gpExpand = document.getElementById("gp-expand");
  const gpMetaToggle = document.getElementById("gp-meta-toggle");
  const gpBack10 = document.getElementById("gp-back-10");
  const gpFwd10 = document.getElementById("gp-fwd-10");
  const gpSpeed = document.getElementById("gp-speed");
  const gpPrev = document.getElementById("gp-prev");
  const gpNext = document.getElementById("gp-next");
  const globalSpeedSel = document.getElementById("global-speed");

  let activePlayBtn = null;
  let trackPlaylist = { active: false, items: [], idx: 0, setTitle: "" };

  function formatAudioTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function syncPlayerPlayState() {
    if (!gpPlay || !gpAudio) return;
    const isPaused = gpAudio.paused !== false;
    gpPlay.textContent = isPaused ? "▶" : "⏸";
    gpPlay.setAttribute("aria-label", isPaused ? "Play track" : "Pause track");
  }

  function syncPlayerProgress() {
    if (!gpAudio) return;
    const cur = Number.isFinite(gpAudio.currentTime) ? gpAudio.currentTime : 0;
    const dur = Number.isFinite(gpAudio.duration) && gpAudio.duration > 0 ? gpAudio.duration : 0;
    const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
    if (gpProgressFill) gpProgressFill.style.width = `${pct.toFixed(2)}%`;
    if (gpSeek) gpSeek.value = String(pct.toFixed(1));
    if (gpTime) gpTime.textContent = dur > 0 ? `${formatAudioTime(cur)} / ${formatAudioTime(dur)}` : `${formatAudioTime(cur)} / 0:00`;
  }

  function syncPlaylistControls() {
    const show = trackPlaylist.active && trackPlaylist.items.length > 1;
    if (gpPrev) {
      gpPrev.style.display = show ? "inline-flex" : "none";
      gpPrev.disabled = !show || trackPlaylist.idx <= 0;
    }
    if (gpNext) {
      gpNext.style.display = show ? "inline-flex" : "none";
      gpNext.disabled = !show || trackPlaylist.idx >= trackPlaylist.items.length - 1;
    }
  }

  function clearActiveBtn() {
    if (activePlayBtn) {
      activePlayBtn.classList.remove("playing");
      activePlayBtn = null;
    }
  }

  function playClip(src, btnEl, overrideSpeed, onEndedCb, onBlockedCb) {
    if (!src) return;
    clearActiveBtn();
    try { gpAudio.pause(); } catch (e) {}
    clipAudio.onended = null;
    clipAudio.onerror = null;
    clipAudio.src = src;
    clipAudio.playbackRate = overrideSpeed || state.clipSpeed || 1.0;
    if (btnEl) {
      activePlayBtn = btnEl;
      btnEl.classList.add("playing");
    }
    clipAudio.onended = () => {
      clearActiveBtn();
      if (onEndedCb) onEndedCb();
    };
    clipAudio.onerror = () => {
      clearActiveBtn();
      if (onEndedCb) onEndedCb();
    };
    const p = clipAudio.play();
    if (p && p.catch) {
      p.catch((err) => {
        clearActiveBtn();
        if (onBlockedCb) onBlockedCb(err);
      });
    }
  }

  function playTrack(src, title, sub, keepPlaylist) {
    stopShadowLoop();
    try { clipAudio.pause(); } catch (e) {}
    clearActiveBtn();
    if (!keepPlaylist) {
      trackPlaylist.active = false;
      trackPlaylist.items = [];
      trackPlaylist.idx = 0;
      trackPlaylist.setTitle = "";
    }
    syncPlaylistControls();
    gpTitle.textContent = title || "Audio Track";
    gpSub.textContent = sub || "Lisbon Neural Voice · pt-PT";
    if (gpProgressFill) gpProgressFill.style.width = "0%";
    if (gpSeek) gpSeek.value = "0";
    if (gpTime) gpTime.textContent = "0:00 / 0:00";
    gpBar.classList.add("visible");
    gpAudio.src = src;
    gpAudio.playbackRate = parseFloat(gpSpeed.value) || 1.0;
    const p = gpAudio.play();
    if (gpPlay) gpPlay.textContent = "⏸";
    if (p && p.catch) p.catch(() => { syncPlayerPlayState(); });
  }

  function playChapterPlaylist(audioSet, startIdx) {
    if (!audioSet || !Array.isArray(audioSet.chapters) || !audioSet.chapters.length) return;
    const idx = Math.max(0, Math.min(startIdx || 0, audioSet.chapters.length - 1));
    trackPlaylist = {
      active: true,
      items: audioSet.chapters,
      idx,
      setTitle: audioSet.title || "Audio Set",
    };
    const item = trackPlaylist.items[idx];
    playTrack(
      item.file,
      `${trackPlaylist.setTitle} · ${item.label}`,
      `Chapter ${idx + 1} of ${trackPlaylist.items.length} · Auto-Next`,
      true
    );
  }

  if (gpAudio) {
    gpAudio.onended = () => {
      syncPlayerPlayState();
      if (trackPlaylist.active && trackPlaylist.idx + 1 < trackPlaylist.items.length) {
        trackPlaylist.idx += 1;
        const nextItem = trackPlaylist.items[trackPlaylist.idx];
        playTrack(
          nextItem.file,
          `${trackPlaylist.setTitle} · ${nextItem.label}`,
          `Chapter ${trackPlaylist.idx + 1} of ${trackPlaylist.items.length} · Auto-Next`,
          true
        );
      }
    };
    if (gpAudio.addEventListener) {
      gpAudio.addEventListener("play", syncPlayerPlayState);
      gpAudio.addEventListener("pause", syncPlayerPlayState);
      gpAudio.addEventListener("timeupdate", syncPlayerProgress);
      gpAudio.addEventListener("loadedmetadata", syncPlayerProgress);
    }
  }

  // ===== Sequential Shadowing Auto-Looper =====
  let shadowLoop = {
    active: false,
    items: [],
    idx: 0,
    rep: 0,
    mode: "lr", // lr | walk | continuous
    pauseMs: 2200,
    timerId: null,
    resumable: false,
  };

  function stopShadowLoop(keepResume) {
    shadowLoop.active = false;
    if (!keepResume) shadowLoop.resumable = false;
    if (shadowLoop.timerId) {
      clearTimeout(shadowLoop.timerId);
      shadowLoop.timerId = null;
    }
    try { clipAudio.pause(); } catch (e) {}
    clipAudio.onended = null;
    document.querySelectorAll(".sentence-row.active-loop").forEach((el) => el.classList.remove("active-loop"));
    const statusEl = document.getElementById("loop-status-text");
    if (statusEl && !keepResume) statusEl.textContent = "Ready";
    const toggleBtn = document.getElementById("btn-loop-toggle");
    if (toggleBtn) {
      toggleBtn.textContent = keepResume ? `▶ Resume from #${shadowLoop.idx + 1}` : "▶ Start Auto-Loop";
      toggleBtn.classList.remove("btn-warm");
      toggleBtn.classList.add("btn-primary");
    }
  }

  function stepShadowLoop() {
    if (!shadowLoop.active || !shadowLoop.items.length) return;
    if (shadowLoop.idx >= shadowLoop.items.length) shadowLoop.idx = 0;
    const item = shadowLoop.items[shadowLoop.idx];
    document.querySelectorAll(".sentence-row.active-loop").forEach((el) => el.classList.remove("active-loop"));
    const rowEl = document.querySelector(`[data-loop-id="${item.id}"]`);
    if (rowEl) {
      rowEl.classList.add("active-loop");
      rowEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    const statusEl = document.getElementById("loop-status-text");
    if (statusEl) {
      const repNote = shadowLoop.mode === "walk" ? ` (Rep ${shadowLoop.rep + 1}/2)` : "";
      statusEl.textContent = `Playing ${shadowLoop.idx + 1} / ${shadowLoop.items.length}${repNote}`;
    }

    playClip(
      item.clip,
      null,
      state.clipSpeed,
      () => {
        if (!shadowLoop.active) return;
        if (shadowLoop.mode === "walk" && shadowLoop.rep === 0) {
          shadowLoop.rep = 1;
          shadowLoop.timerId = setTimeout(stepShadowLoop, 450);
        } else {
          shadowLoop.rep = 0;
          shadowLoop.idx = (shadowLoop.idx + 1) % shadowLoop.items.length;
          const delay = shadowLoop.mode === "lr" ? shadowLoop.pauseMs : shadowLoop.mode === "walk" ? 800 : 650;
          shadowLoop.timerId = setTimeout(stepShadowLoop, delay);
        }
      },
      () => {
        // Mobile Safari / background tab autoplay pause recovery
        if (!shadowLoop.active) return;
        shadowLoop.resumable = true;
        stopShadowLoop(true);
        const st = document.getElementById("loop-status-text");
        if (st) st.textContent = `Paused by browser at #${shadowLoop.idx + 1} — tap Resume (or play a full .m4a track for lock-screen walks)`;
      }
    );
  }

  function startShadowLoop(items, mode, pauseSec) {
    const canResume = shadowLoop.resumable && shadowLoop.items.length === (items || []).length && shadowLoop.idx < shadowLoop.items.length;
    const resumeIdx = canResume ? shadowLoop.idx : 0;
    stopShadowLoop(false);
    if (!items || !items.length) return;
    try { gpAudio.pause(); } catch (e) {}
    shadowLoop.active = true;
    shadowLoop.items = items;
    shadowLoop.idx = resumeIdx;
    shadowLoop.rep = 0;
    shadowLoop.mode = mode || "lr";
    shadowLoop.pauseMs = Math.round((pauseSec || 2.2) * 1000);
    const toggleBtn = document.getElementById("btn-loop-toggle");
    if (toggleBtn) {
      toggleBtn.textContent = "⏹ Stop Auto-Loop";
      toggleBtn.classList.remove("btn-primary");
      toggleBtn.classList.add("btn-warm");
    }
    stepShadowLoop();
  }

  // ===== Live Session Timer Engine (incl. 4/3/2 Sprint) =====
  const timerState = {
    running: false,
    remaining: 900,
    label: "Block 1 · 15-Min Spoken Active Recall",
    initialSec: 900,
    initialLabel: "Block 1 · 15-Min Spoken Active Recall",
    initialQueue: null,
    intervalId: null,
    sprintQueue: null, // array of {sec, label}
  };

  function formatSec(s) {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function updateTimerDOM() {
    const disp = document.getElementById("timer-display");
    const lbl = document.getElementById("timer-label");
    const toggle = document.getElementById("timer-toggle");
    if (disp) disp.textContent = formatSec(timerState.remaining);
    if (lbl) lbl.textContent = timerState.label;
    if (toggle) toggle.textContent = timerState.running ? "⏸ Pause" : "▶ Start Timer";
  }

  function stopTimer() {
    timerState.running = false;
    if (timerState.intervalId) {
      clearInterval(timerState.intervalId);
      timerState.intervalId = null;
    }
    updateTimerDOM();
  }

  function tickTimer() {
    if (timerState.remaining > 0) {
      timerState.remaining -= 1;
      updateTimerDOM();
    }
    if (timerState.remaining === 0) {
      playChime();
      if (timerState.sprintQueue && timerState.sprintQueue.length > 0) {
        const next = timerState.sprintQueue.shift();
        timerState.remaining = next.sec;
        timerState.label = next.label;
        updateTimerDOM();
      } else {
        stopTimer();
        timerState.label = "✓ Done! Take a 15-sec eyes-closed micro-break.";
        updateTimerDOM();
      }
    }
  }

  function setTimerPreset(sec, label, autoStart, sprintQueue) {
    stopTimer();
    timerState.remaining = sec;
    timerState.label = label;
    timerState.initialSec = sec;
    timerState.initialLabel = label;
    timerState.initialQueue = sprintQueue ? sprintQueue.slice() : null;
    timerState.sprintQueue = sprintQueue ? sprintQueue.slice() : null;
    if (autoStart) {
      timerState.running = true;
      timerState.intervalId = setInterval(tickTimer, 1000);
    }
    updateTimerDOM();
  }

  // ===== Active Recall Engine (10-card Error-Free Rounds) =====
  let recallSession = {
    cards: [],
    queue: [],
    current: null,
    revealed: false,
    gotCount: 0,
    totalCount: 0,
    mode: "ro_to_pt", // ro_to_pt | qa
  };

  function initRecall(items, mode, limit) {
    const pool = (limit ? items.slice(0, limit) : items).slice();
    recallSession = {
      cards: pool,
      queue: pool.slice(),
      current: pool[0] || null,
      revealed: false,
      gotCount: 0,
      totalCount: pool.length,
      mode: mode || "ro_to_pt",
    };
  }

  function renderRecallArena(containerId, titleLabel) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!recallSession.totalCount) {
      el.innerHTML = `<div class="arena-card"><p>No cards match this filter. Try clearing the search box.</p></div>`;
      return;
    }
    if (!recallSession.current) {
      el.innerHTML = `
        <div class="arena-card">
          <div class="pill pill-success">✓ Round Complete!</div>
          <h3 class="arena-cue" style="margin-top:14px">You cleared all ${recallSession.totalCount} cards error-free!</h3>
          <p class="arena-sub">Take a 15-second eyes-closed micro-break so your brain replays the speech patterns.</p>
          <div class="arena-actions">
            <button class="btn btn-primary" id="recall-restart">↻ Practice Again (Shuffled)</button>
          </div>
        </div>`;
      const rb = document.getElementById("recall-restart");
      if (rb) rb.onclick = () => { initRecall(shuffle(recallSession.cards), recallSession.mode); renderRecallArena(containerId, titleLabel); };
      return;
    }

    const c = recallSession.current;
    const remaining = recallSession.queue.length;
    const isQA = recallSession.mode === "qa";

    el.innerHTML = `
      <div class="arena-card">
        <div class="arena-progress">${esc(titleLabel)} · Mastered ${recallSession.gotCount}/${recallSession.totalCount} · ${remaining} left in round</div>
        <div class="pill pill-accent" style="margin-bottom:10px">${esc(c.badge || (isQA ? "Q&A Direct Reflex" : "Spoken Active Recall"))}</div>
        ${isQA ? `
          <div class="arena-cue" style="color:var(--accent)">${esc(c.pt_q)}</div>
          <div class="arena-sub">Listen to the question &amp; answer OUT LOUD directly in Portuguese</div>
          <button class="play-btn" id="recall-play-q">▶ Play Question (Lisbon)</button>
        ` : `
          <div class="arena-cue">${esc(c.cue_ro)}</div>
          <div class="arena-sub">${esc(c.cue_en)}</div>
          ${c.trap ? `<div class="trap-banner">⚠️ ${esc(c.trap)}</div>` : ""}
          <div style="font-size:13px;color:var(--text-soft);font-style:italic">Speak the European Portuguese (pt-PT) sentence OUT LOUD before revealing</div>
        `}

        ${!recallSession.revealed ? `
          <div class="arena-actions">
            <button class="btn btn-primary" id="recall-reveal">Reveal &amp; Hear Lisbon Audio</button>
          </div>
        ` : `
          <div class="arena-answer">
            <div class="arena-pt">${esc(isQA ? c.pt_a : c.pt)}</div>
            <button class="play-btn" id="recall-play-a">▶ Replay Lisbon Voice</button>
            ${isQA ? `<div class="sentence-note" style="margin-top:12px;text-align:left"><strong>RO:</strong> ${esc(c.ro_a)}<br><strong>EN:</strong> ${esc(c.en_a)}</div>` : ""}
            ${c.note ? `<div class="sentence-note" style="margin-top:12px;text-align:left">${esc(c.note)}</div>` : ""}
            <div class="arena-actions">
              <button class="btn btn-warm" id="recall-again">↻ Repeat Again (Missed)</button>
              <button class="btn btn-success" id="recall-got">✓ Got It Cleanly</button>
            </div>
          </div>
        `}
      </div>
    `;

    const pq = document.getElementById("recall-play-q");
    if (pq) pq.onclick = () => playClip(c.clip_q, pq);
    const pa = document.getElementById("recall-play-a");
    if (pa) pa.onclick = () => playClip(isQA ? c.clip_a : c.clip, pa);

    const rev = document.getElementById("recall-reveal");
    if (rev) {
      rev.onclick = () => {
        recallSession.revealed = true;
        renderRecallArena(containerId, titleLabel);
        playClip(isQA ? c.clip_a : c.clip, document.getElementById("recall-play-a"));
      };
    }
    const ag = document.getElementById("recall-again");
    if (ag) {
      ag.onclick = () => {
        const cur = recallSession.queue.shift();
        const insertAt = Math.min(3, recallSession.queue.length);
        recallSession.queue.splice(insertAt, 0, cur);
        recallSession.current = recallSession.queue[0] || null;
        recallSession.revealed = false;
        renderRecallArena(containerId, titleLabel);
        if (isQA && recallSession.current) playClip(recallSession.current.clip_q);
      };
    }
    const got = document.getElementById("recall-got");
    if (got) {
      got.onclick = () => {
        recallSession.queue.shift();
        recallSession.gotCount += 1;
        recallSession.current = recallSession.queue[0] || null;
        recallSession.revealed = false;
        renderRecallArena(containerId, titleLabel);
        if (isQA && recallSession.current) playClip(recallSession.current.clip_q);
      };
    }
  }

  // ===== Streak Calculator =====
  function computeStreak() {
    let streak = 0;
    const d = new Date();
    for (let i = 0; i < 365; i++) {
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const dayObj = state.dailyChecks[k] || {};
      const doneAny = Object.values(dayObj).some(Boolean);
      if (doneAny) {
        streak += 1;
      } else if (i > 0) {
        break;
      }
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }

  // ===== Living Tree Progress & Hybrid Category Hero Helpers =====
  const CATEGORY_HERO_META = {
    words: { tier: "Root · Foundation", title: "Base Words", art: "hub/art/cat_roots.webp" },
    sentences: { tier: "Root · Foundation", title: "Base Sentences", art: "hub/art/cat_roots.webp" },
    listening: { tier: "Root · Immersion", title: "Active Listening", art: "hub/art/cat_roots.webp" },
    islands: { tier: "Lower Trunk · Personal Core", title: "My Stories", art: "hub/art/cat_stories.webp" },
    verbs: { tier: "Upper Trunk · Structure", title: "Verbs & Patterns", art: "hub/art/cat_grammar.webp" },
    sounds: { tier: "Left Bough · Ear & Mouth", title: "Lisbon Sounds", art: "hub/art/cat_sounds.webp" },
    bridge: { tier: "Right Bough · RO ↔ PT", title: "RO ↔ PT & Traps", art: "hub/art/cat_bridge.webp" },
    flashcards: { tier: "Canopy · Daily Recall", title: "Smart Cards", art: "hub/art/cat_cards.webp" },
    daily: { tier: "Canopy · Rhythm", title: "Daily Plan", art: "hub/art/cat_cards.webp" },
    numbers: { tier: "Canopy · Real Life", title: "Numbers & Time", art: "hub/art/cat_courtyard.webp" },
    guides: { tier: "Canopy · Studio Shelf", title: "Guides & Anki", art: "hub/art/cat_courtyard.webp" },
  };

  function renderCategoryHero(route, desc, extraHtml) {
    const m = CATEGORY_HERO_META[route] || CATEGORY_HERO_META.words;
    return `
      <section class="cat-hero">
        <div class="cat-hero-media" aria-hidden="true">
          <img class="cat-hero-img" src="${esc(m.art)}" alt="" decoding="async" />
          <div class="cat-hero-scrim"></div>
        </div>
        <div class="cat-hero-body">
          <div class="cat-hero-tier">${esc(m.tier)}</div>
          <h1 class="cat-hero-title">${esc(m.title)}</h1>
          <p class="cat-hero-desc">${desc}</p>
          ${extraHtml || ""}
        </div>
      </section>
    `;
  }

  function computeTreeProgress() {
    const out = {};
    const meta = HUB.meta || {};
    const tk = todayKey();
    const checks = state.dailyChecks[tk] || {};
    const blocks = state.busyFloor ? (meta.routine_blocks || []).filter((b) => b.busy_floor) : (meta.routine_blocks || []);
    const doneBlocks = blocks.filter((b) => checks[b.id]).length;
    const dailyPct = blocks.length ? Math.round((doneBlocks / blocks.length) * 100) : 0;

    out.daily = {
      pct: dailyPct,
      badge: `${doneBlocks}/${blocks.length}`,
      active: doneBlocks > 0,
    };

    try {
      const allCards = buildAllFlashcards();
      const store = loadFsrsStore();
      const allStats = getDeckQueueStats(allCards, store, "all", state.fcExtraNew);
      const touchedTotal = Object.keys(store.cards || {}).length;
      const overallPct = allCards.length ? Math.round((touchedTotal / allCards.length) * 100) : 0;
      out.flashcards = {
        pct: Math.max(overallPct, allStats.reviewedToday + allStats.learnedToday > 0 ? 18 : 0),
        badge: allStats.orderedQueue.length > 0 ? `${allStats.orderedQueue.length} due` : "Done",
        active: allStats.orderedQueue.length > 0,
      };

      const calcDecks = (deckIds) => {
        let total = 0;
        let touched = 0;
        for (const c of allCards) {
          if (deckIds.includes(c.deck)) {
            total += 1;
            if (store.cards[c.id]) touched += 1;
          }
        }
        const pct = total ? Math.round((touched / total) * 100) : 0;
        return { pct, active: touched > 0 };
      };

      out.sounds = calcDecks(["01_sounds"]);
      out.islands = calcDecks(["02_islands_b1", "02_islands_b2", "02_islands_qa"]);
      out.verbs = calcDecks(["03_verbs_200", "03_verbs_core15", "04_grammar"]);
      out.bridge = calcDecks(["05_shield"]);
      out.numbers = calcDecks(["06_numbers"]);

      // Roots glow warmly as daily / card energy flows upward
      const rootGlow = dailyPct > 0 || touchedTotal > 0;
      const rootPct = Math.min(100, Math.max(dailyPct, overallPct));
      out.words = { pct: rootPct, active: rootGlow };
      out.sentences = { pct: rootPct, active: rootGlow };
      out.listening = { pct: rootPct, active: rootGlow };
      out.guides = { pct: dailyPct > 0 ? 25 : 0, active: false };
    } catch (e) {}

    return out;
  }

  // ===== VIEW: DAILY PLAN (#daily, alias #today) =====
  function renderDaily(root) {
    const meta = HUB.meta;
    const tk = todayKey();
    const checks = state.dailyChecks[tk] || {};
    const blocks = state.busyFloor ? meta.routine_blocks.filter((b) => b.busy_floor) : meta.routine_blocks;
    const doneCount = blocks.filter((b) => checks[b.id]).length;
    const pctDone = blocks.length ? Math.round((doneCount / blocks.length) * 100) : 0;
    const streak = computeStreak();
    const todayDow = new Date().getDay();
    const todayRhythm = meta.weekly_rhythm.find((w) => w.day_idx === todayDow) || meta.weekly_rhythm[0];
    const activePhaseObj = meta.roadmap.find((r) => r.phase === state.phase) || meta.roadmap[0];
    const desktopWide = isDesktopWide();

    let fcReadyCount = 0;
    try {
      const fcStats = getDeckQueueStats(buildAllFlashcards(), loadFsrsStore(), "all", state.fcExtraNew);
      fcReadyCount = fcStats.orderedQueue.length;
    } catch (e) {}

    const heroExtras = `
      <div class="hero-progress-wrap" style="margin-top:14px">
        <div class="hero-progress-meta">
          <span>Today's Progress · ${doneCount} of ${blocks.length} blocks complete · Streak: ${streak} ${streak === 1 ? "day" : "days"}</span>
          <span>${pctDone}%</span>
        </div>
        <div class="progress-track" role="progressbar" aria-valuenow="${pctDone}" aria-valuemin="0" aria-valuemax="100" aria-label="Today's study completion">
          <div class="progress-fill" style="width:${pctDone}%"></div>
        </div>
      </div>
      <div class="hero-actions" style="margin-top:12px">
        <button class="btn btn-lemon hero-cta-primary" id="btn-today-flashcards">Start Smart Cards (${fcReadyCount} ready)</button>
        <button class="btn hero-guide-btn" id="btn-today-guides">System Method &amp; Guides</button>
      </div>
    `;

    root.innerHTML = `
      ${renderCategoryHero("daily", `Olá Patrick — ready for today's ${state.busyFloor ? "20-minute floor" : "50-minute focus loop"}? Phase ${state.phase} (${esc(activePhaseObj.timeline)}) · Today: ${esc(todayRhythm.day)}.`, heroExtras)}

      <div class="today-grid">
        <!-- Daily Checklist Card -->
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
            <div>
              <h2 class="card-title" style="margin:0">Today's Study Checklist</h2>
              <div style="font-size:13px;color:var(--text-muted)">${state.busyFloor ? "Busy-Day Floor active (20 min focused + 15 min passive — never miss twice)" : "Standard 50-min focused loop + 30–60 min dead-time passive audio"}</div>
            </div>
            <button class="btn btn-sm ${state.busyFloor ? "btn-warm" : "btn-soft"}" id="toggle-busy-floor">
              ${state.busyFloor ? "Busy-Day Floor ON" : "Switch to 20-Min Floor"}
            </button>
          </div>

          <div id="routine-list">
            ${blocks.map((b) => {
              const isDone = !!checks[b.id];
              const timeDisp = state.busyFloor && b.busy_time ? b.busy_time : b.time;
              const timerSec = state.busyFloor && b.busy_timer_sec ? b.busy_timer_sec : b.timer_sec;
              return `
                <div class="routine-item ${isDone ? "done" : ""}">
                  <input type="checkbox" class="routine-check" data-block="${b.id}" ${isDone ? "checked" : ""} aria-label="${esc(b.title)}" />
                  <div class="routine-body">
                    <div class="routine-head">
                      <span class="pill pill-accent">${esc(timeDisp)}</span>
                      <span class="routine-title">${esc(b.title)}</span>
                    </div>
                    <p class="routine-desc">${esc(b.desc)}</p>
                  </div>
                  <button class="btn btn-sm routine-timer-btn" data-start-timer="${timerSec}" data-timer-label="${esc(b.title)} (${esc(timeDisp)})" title="Load into live timer" aria-label="Load ${esc(b.title)} into timer">⏱</button>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <!-- Live Session Timers & Active Phase Card -->
        <div class="card">
          <h2 class="card-title">Focus &amp; Fluency Timer</h2>
          <p class="card-sub">60-second focus lock, 15-second eyes-closed replay break, and the 4/3/2 Speaking Sprint.</p>
          <div class="timer-box">
            <div class="timer-label" id="timer-label">${esc(timerState.label)}</div>
            <div class="timer-display" id="timer-display">${formatSec(timerState.remaining)}</div>
            <div class="timer-presets">
              <button class="btn btn-sm" data-preset="60" data-plabel="60s Focus Lock (breathe &amp; fixate)">1m Focus</button>
              <button class="btn btn-sm" data-preset="15" data-plabel="15s Eyes-Closed Micro-Break (replay!)">15s Break</button>
              <button class="btn btn-sm" data-preset="900" data-plabel="15-Min Spoken Active Recall / Shadowing">15m Block</button>
              <button class="btn btn-sm" data-preset="600" data-plabel="10-Min New Lines / Output Push">10m Block</button>
              <button class="btn btn-sm btn-warm" id="btn-432-sprint">4/3/2 Sprint</button>
            </div>
            <div style="display:flex;gap:8px;justify-content:center;margin-top:10px">
              <button class="btn btn-primary" id="timer-toggle">${timerState.running ? "⏸ Pause" : "▶ Start Timer"}</button>
              <button class="btn" id="timer-reset">↺ Reset</button>
            </div>
          </div>

          <div class="phase-box">
            <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;color:var(--text-soft);margin-bottom:8px">Active Phase · Tap to switch</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
              ${meta.roadmap.map((r) => `<button class="tab-btn ${state.phase === r.phase ? "active" : ""}" data-set-phase="${r.phase}">Phase ${r.phase}</button>`).join("")}
            </div>
            <div class="phase-detail">
              <div style="font-weight:700;margin-bottom:3px">${esc(activePhaseObj.title)} (${esc(activePhaseObj.timeline)})</div>
              <div style="color:var(--text-muted);margin-bottom:5px">${esc(activePhaseObj.focus)}</div>
              <div style="color:var(--success);font-weight:600">Checkpoint: ${esc(activePhaseObj.checkpoint)}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Weekly Rhythm (Progressive Disclosure) -->
      <details class="fold-card" ${desktopWide ? "open" : ""}>
        <summary class="fold-summary">
          <div class="fold-summary-main">
            <span class="fold-summary-title">Weekly Rhythm · Today: ${esc(todayRhythm.day)}</span>
            <span class="fold-summary-sub">${esc(todayRhythm.twist)} — Goal: ${esc(todayRhythm.goal)}</span>
          </div>
          <span class="fold-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div class="fold-body">
          <div class="week-grid">
            ${meta.weekly_rhythm.map((w) => `
              <div class="week-day ${w.day_idx === todayDow ? "today" : ""}">
                <div class="week-day-name"><span>${esc(w.day)}</span>${w.day_idx === todayDow ? `<span class="week-today-tag">TODAY</span>` : ""}</div>
                <div style="color:var(--text-muted);margin-bottom:5px">${esc(w.twist)}</div>
                <div style="font-size:11.5px;color:var(--accent);font-weight:600">${esc(w.goal)}</div>
              </div>
            `).join("")}
          </div>
        </div>
      </details>

      <!-- Quick Jump Directory -->
      <details class="fold-card" ${desktopWide ? "open" : ""}>
        <summary class="fold-summary">
          <div class="fold-summary-main">
            <span class="fold-summary-title">All Study Rooms on Your Tree</span>
            <span class="fold-summary-sub">Jump straight to any Root, Trunk, Branch, or Canopy room.</span>
          </div>
          <span class="fold-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div class="fold-body">
          <div class="grid-4" style="margin-top:12px">
            <button class="step-card" data-jump="words"><span class="step-card-num">Root · Base</span><span class="step-card-title">Base Words</span><span class="step-card-desc">Top 2,500 most-used Portugal words with Romanian &amp; English cues.</span></button>
            <button class="step-card" data-jump="sentences"><span class="step-card-num">Root · Base</span><span class="step-card-title">Base Sentences</span><span class="step-card-desc">Top 2,500 real sentences, including 500 everyday Lisbon scenes.</span></button>
            <button class="step-card" data-jump="listening"><span class="step-card-num">Root · Immersion</span><span class="step-card-title">Active Listening</span><span class="step-card-desc">All 128 Lisbon audio tracks &amp; continuous chapter playlists.</span></button>
            <button class="step-card" data-jump="islands"><span class="step-card-num">Lower Trunk</span><span class="step-card-title">My Stories</span><span class="step-card-desc">600 personal lines across 10 Islands + 32 Q&amp;A reflex drills.</span></button>
            <button class="step-card" data-jump="verbs"><span class="step-card-num">Upper Trunk</span><span class="step-card-title">Verbs &amp; Patterns</span><span class="step-card-desc">Top 200 verbs (800), Core 15 tenses (120) &amp; 400 pattern lines.</span></button>
            <button class="step-card" data-jump="sounds"><span class="step-card-num">Left Branch</span><span class="step-card-title">Lisbon Sounds</span><span class="step-card-desc">Only 5 new sounds, 75 minimal pairs, ear quiz &amp; 20 fast lines.</span></button>
            <button class="step-card" data-jump="bridge"><span class="step-card-num">Right Branch</span><span class="step-card-title">RO ↔ PT &amp; Traps</span><span class="step-card-desc">Romanian shortcuts, 24 false friends, 120 memory tricks &amp; Brazil traps.</span></button>
            <button class="step-card" data-jump="numbers"><span class="step-card-num">Canopy</span><span class="step-card-title">Numbers &amp; Time</span><span class="step-card-desc">300 numbers, euro prices, Lisbon clock times, dates &amp; ear quiz.</span></button>
            <button class="step-card" data-jump="guides"><span class="step-card-num">Canopy</span><span class="step-card-title">Guides &amp; Anki</span><span class="step-card-desc">6 built-in guides, Anki sync decks, Portugal podcasts &amp; AI prompts.</span></button>
            <button class="step-card" id="jump-phone-modal"><span class="step-card-num">Anywhere · Mobile</span><span class="step-card-title">Open on Your Phone</span><span class="step-card-desc">Scan a QR code to study and listen offline on Android or iPhone.</span></button>
          </div>
        </div>
      </details>
    `;

    // Bindings
    document.getElementById("toggle-busy-floor").onclick = () => {
      state.busyFloor = !state.busyFloor;
      persist();
      renderCurrent();
    };
    root.querySelectorAll(".routine-check").forEach((cb) => {
      cb.onchange = () => {
        const id = cb.dataset.block;
        state.dailyChecks[tk] = state.dailyChecks[tk] || {};
        state.dailyChecks[tk][id] = cb.checked;
        persist();
        renderCurrent();
      };
    });
    root.querySelectorAll("[data-start-timer]").forEach((btn) => {
      btn.onclick = () => setTimerPreset(parseInt(btn.dataset.startTimer, 10), btn.dataset.timerLabel, true);
    });
    root.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.onclick = () => setTimerPreset(parseInt(btn.dataset.preset, 10), btn.dataset.plabel, false);
    });
    document.getElementById("btn-432-sprint").onclick = () => {
      setTimerPreset(240, "🔥 4/3/2 Sprint — Round 1 (4:00 · Build flow)", true, [
        { sec: 10, label: "Breath & reset — get ready for Round 2 (3:00)" },
        { sec: 180, label: "🔥 4/3/2 Sprint — Round 2 (3:00 · Smoother transitions!)" },
        { sec: 10, label: "Breath & reset — final speed sprint (2:00)!" },
        { sec: 120, label: "🔥 4/3/2 Sprint — Round 3 (2:00 · Maximum automatic fluency!)" },
      ]);
    };
    document.getElementById("timer-toggle").onclick = () => {
      if (timerState.running) stopTimer();
      else {
        if (timerState.remaining === 0) timerState.remaining = 60;
        timerState.running = true;
        timerState.intervalId = setInterval(tickTimer, 1000);
        updateTimerDOM();
      }
    };
    document.getElementById("timer-reset").onclick = () => setTimerPreset(timerState.initialSec || 900, timerState.initialLabel || "Block 1 · 15-Min Spoken Active Recall", false, timerState.initialQueue);
    root.querySelectorAll("[data-set-phase]").forEach((b) => {
      b.onclick = () => {
        state.phase = parseInt(b.dataset.setPhase, 10);
        persist();
        renderCurrent();
      };
    });
    root.querySelectorAll("[data-jump]").forEach((b) => {
      b.onclick = () => navigate(b.dataset.jump);
    });
    const pm = document.getElementById("jump-phone-modal");
    if (pm) pm.onclick = openPhoneModal;
    const tf = document.getElementById("btn-today-flashcards");
    if (tf) tf.onclick = () => { state.fcMode = "overview"; navigate("flashcards"); };
    const tg = document.getElementById("btn-today-guides");
    if (tg) tg.onclick = () => openGuideModal();
  }

  // ===== VIEW 1: WEEK-1 SOUND TRAINER & BRIDGE =====
  let mpQuiz = { score: 0, total: 0, current: null, targetSide: "a", answered: false, pickedSide: null, slow: false };

  function nextMpQuizItem() {
    const p1 = HUB.pack1;
    const pool = state.soundsQuizDay === 0 ? p1.minimal_pairs : p1.minimal_pairs.filter((m) => m.day === state.soundsQuizDay);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    mpQuiz.current = pick;
    mpQuiz.targetSide = Math.random() < 0.5 ? "a" : "b";
    mpQuiz.answered = false;
    mpQuiz.pickedSide = null;
  }

  function renderSounds(root) {
    const p1 = HUB.pack1;
    const meta = HUB.meta;
    if (state.soundsDay < 1 || state.soundsDay > 5) state.soundsDay = 1;
    const dayObj = p1.days.find((d) => d.day === state.soundsDay) || p1.days[0];
    const pairs = p1.minimal_pairs.filter((m) => m.day === dayObj.day);

    root.innerHTML = `
      ${renderCategoryHero("sounds", "You already own 4 of Lisbon's signature sounds from Romanian (î, ă, ș, j). Practice the only 5 new sounds plus 20 fast Lisbon lines.")}

      <div class="tabs no-print">
        <button class="tab-btn ${state.soundsTab === "pairs" ? "active" : ""}" data-stab="pairs">5-Day Sound Pairs (75)</button>
        <button class="tab-btn ${state.soundsTab === "quiz" ? "active" : ""}" data-stab="quiz">Ear Quiz</button>
        <button class="tab-btn ${state.soundsTab === "twisters" ? "active" : ""}" data-stab="twisters">20 Fast Lisbon Lines</button>
        <button class="tab-btn ${state.soundsTab === "onepager" ? "active" : ""}" data-stab="onepager">Print Cheat Sheet</button>
      </div>

      ${state.soundsTab === "pairs" ? `
        <div class="card">
          <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:14px">
            ${p1.days.map((d) => `<button class="tab-btn ${state.soundsDay === d.day ? "active" : ""}" data-sday="${d.day}">Day ${d.day}: ${esc(d.short_title)}</button>`).join("")}
          </div>
          <h2 class="card-title">${esc(dayObj.title)}</h2>
          <div class="grid-2" style="margin-bottom:14px">
            <div class="mnemonic-box" style="margin:0"><strong>Mouth Position:</strong> ${esc(dayObj.mouth_cue)}</div>
            <div class="sentence-note" style="margin:0"><strong>Romanian Shortcut:</strong> ${esc(dayObj.ro_tip)}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
            ${p1.audio_tracks.slice(0, 2).map((t) => `<button class="btn btn-sm btn-soft" data-track="${esc(t.file)}" data-ttitle="${esc(t.title)}">▶ ${esc(t.title)}</button>`).join("")}
          </div>

          ${pairs.map((m) => `
            <div class="mp-card">
              <div class="mp-pair-row">
                <div class="mp-side">
                  <div>
                    <div class="mp-word">${esc(m.word_a)}</div>
                    <div class="mp-meaning">${esc(m.ro_a)} · ${esc(m.en_a)}</div>
                  </div>
                  <div style="display:flex;gap:5px">
                    <button class="play-btn" data-clip="${esc(m.clip_a_slow)}" data-speed="1" title="Slow 0.85x">0.85×</button>
                    <button class="play-btn" data-clip="${esc(m.clip_a)}" title="Natural 1.0x">▶</button>
                  </div>
                </div>
                <div class="mp-side">
                  <div>
                    <div class="mp-word">${esc(m.word_b)}</div>
                    <div class="mp-meaning">${esc(m.ro_b)} · ${esc(m.en_b)}</div>
                  </div>
                  <div style="display:flex;gap:5px">
                    <button class="play-btn" data-clip="${esc(m.clip_b_slow)}" data-speed="1" title="Slow 0.85x">0.85×</button>
                    <button class="play-btn" data-clip="${esc(m.clip_b)}" title="Natural 1.0x">▶</button>
                  </div>
                </div>
              </div>
              <div style="font-size:13px;color:var(--text-muted)">💡 ${esc(m.note)}</div>
            </div>
          `).join("")}
        </div>
      ` : ""}

      ${state.soundsTab === "quiz" ? `
        <div class="toolbar">
          <span style="font-weight:700;font-size:14px">Focus:</span>
          <select id="mpq-day" class="select-input">
            <option value="0" ${state.soundsQuizDay === 0 ? "selected" : ""}>All 5 Days Mixed (75 pairs)</option>
            ${p1.days.map((d) => `<option value="${d.day}" ${state.soundsQuizDay === d.day ? "selected" : ""}>Day ${d.day}: ${esc(d.short_title)}</option>`).join("")}
          </select>
          <button class="btn btn-sm ${mpQuiz.slow ? "btn-warm" : ""}" id="mpq-slow">${mpQuiz.slow ? "Speed: 0.85× Slow" : "Speed: 1.0× Natural"}</button>
          <span class="pill pill-success" id="mpq-score-pill" style="margin-left:auto">Score: ${mpQuiz.score} / ${mpQuiz.total}</span>
        </div>
        <div id="mp-quiz-arena"></div>
      ` : ""}

      ${state.soundsTab === "twisters" ? `
        <div class="loop-bar">
          <button class="btn btn-primary btn-sm" id="btn-loop-toggle">▶ Start Auto-Loop</button>
          <select id="tw-loop-mode" class="select-input" style="min-width:155px">
            <option value="lr">Listen &amp; Repeat (2.5s)</option>
            <option value="walk">2-Rep Walk Shadowing</option>
            <option value="continuous">Continuous Loop</option>
          </select>
          <button class="btn btn-sm ${state.blurPt ? "btn-warm" : ""}" id="btn-blur-pt">${state.blurPt ? "Eyes-Off ON" : "Blur PT"}</button>
          <button class="btn btn-sm ${state.soundsShowHints ? "btn-soft" : ""}" id="btn-ear-hints">${state.soundsShowHints ? "Ear Hints: ON" : "Ear Hints: OFF"}</button>
          <span id="loop-status-text" style="font-size:12.5px;color:var(--text-muted);margin-left:auto">Ready</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          ${p1.audio_tracks.slice(2).map((t) => `<button class="btn btn-sm btn-soft" data-track="${esc(t.file)}" data-ttitle="${esc(t.title)}">▶ ${esc(t.title)}</button>`).join("")}
        </div>
        <div class="sentence-list ${state.blurPt ? "blur-pt" : ""}">
          ${p1.tongue_twisters.map((t) => `
            <div class="sentence-row" data-loop-id="${esc(t.id)}">
              <div class="sentence-idx">#${t.index}</div>
              <div class="sentence-main">
                <div class="sentence-pt">${esc(t.pt_pt)}</div>
                ${state.soundsShowHints ? `<div class="ear-hint-line">Ear: ${esc(t.ro_ear_hint)}</div>` : ""}
                <div class="sentence-ro"><span class="lang-tag lang-tag-ro">RO</span>${esc(t.romanian)}</div>
                <div class="sentence-en"><span class="lang-tag lang-tag-en">EN</span>${esc(t.english)}</div>
                <div class="sentence-note">${esc(t.note)}</div>
              </div>
              <div style="display:flex;gap:6px;flex-shrink:0">
                <button class="play-btn" data-clip="${esc(t.clip_slow)}" data-speed="1">0.85×</button>
                <button class="play-btn" data-clip="${esc(t.clip)}">▶</button>
              </div>
            </div>
          `).join("")}
        </div>
      ` : ""}

      ${state.soundsTab === "onepager" ? `
        <div class="no-print" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
          <span style="font-size:14px;color:var(--text-muted)">Print this sheet or save as PDF for quick Week-1 reference.</span>
          <button class="btn btn-primary" id="btn-print-onepager">🖨️ Print / Save PDF One-Pager</button>
        </div>

        <div class="card">
          <h2 class="card-title">1. Your 5 Romanian Phonetic Superpowers</h2>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>pt-PT Spelling</th><th>Lisbon Sound</th><th>Romanian Match</th><th>Why It's Effortless</th></tr></thead>
            <tbody>
              ${meta.bridge_superpowers.map((s) => `<tr><td><strong>${esc(s.feature)}</strong></td><td>${esc(s.lisbon)}</td><td><strong>${esc(s.ro)}</strong></td><td>${esc(s.why)}</td></tr>`).join("")}
            </tbody>
          </table></div>
        </div>

        <div class="card">
          <h2 class="card-title">2. The 6 Latin Sound-Shift Decoders (RO ↔ pt-PT)</h2>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Latin Pattern</th><th>Romanian</th><th>European Portuguese</th><th>Meaning</th></tr></thead>
            <tbody>
              ${meta.sound_laws.map((l) => `<tr><td><strong>${esc(l.law)}</strong></td><td>${esc(l.ro)}</td><td><strong style="color:var(--accent)">${esc(l.pt)}</strong></td><td>${esc(l.meaning)}</td></tr>`).join("")}
            </tbody>
          </table></div>
        </div>

        <div class="card">
          <h2 class="card-title">3. The 6 Core Structural Deltas (2-Minute Rule Sheet)</h2>
          <div class="grid-2">
            ${meta.structural_deltas.map((d) => `
              <div style="padding:12px 14px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle)">
                <div style="font-weight:800;color:var(--accent);margin-bottom:4px">${d.num}. ${esc(d.title)}</div>
                <div style="font-size:13.5px">${esc(d.rule)}</div>
              </div>
            `).join("")}
          </div>
        </div>
      ` : ""}
    `;

    root.querySelectorAll("[data-stab]").forEach((b) => {
      b.onclick = () => { stopShadowLoop(); state.soundsTab = b.dataset.stab; renderCurrent(); };
    });
    root.querySelectorAll("[data-sday]").forEach((b) => {
      b.onclick = () => { state.soundsDay = parseInt(b.dataset.sday, 10); renderCurrent(); };
    });
    bindAudioButtons(root);

    if (state.soundsTab === "twisters") {
      document.getElementById("btn-blur-pt").onclick = () => { state.blurPt = !state.blurPt; renderCurrent(); };
      document.getElementById("btn-ear-hints").onclick = () => { state.soundsShowHints = !state.soundsShowHints; renderCurrent(); };
      document.getElementById("btn-loop-toggle").onclick = () => {
        if (shadowLoop.active) stopShadowLoop();
        else startShadowLoop(p1.tongue_twisters, document.getElementById("tw-loop-mode").value, 2.5);
      };
    }

    if (state.soundsTab === "onepager") {
      document.getElementById("btn-print-onepager").onclick = () => window.print();
    }

    if (state.soundsTab === "quiz") {
      document.getElementById("mpq-day").onchange = (e) => {
        state.soundsQuizDay = parseInt(e.target.value, 10);
        mpQuiz.current = null;
        renderCurrent();
      };
      document.getElementById("mpq-slow").onclick = () => {
        mpQuiz.slow = !mpQuiz.slow;
        renderCurrent();
      };
      if (!mpQuiz.current) nextMpQuizItem();
      renderMpQuizBox();
    }
  }

  function renderMpQuizBox() {
    const box = document.getElementById("mp-quiz-arena");
    if (!box || !mpQuiz.current) return;
    const m = mpQuiz.current;
    const clip = mpQuiz.targetSide === "a" ? (mpQuiz.slow ? m.clip_a_slow : m.clip_a) : (mpQuiz.slow ? m.clip_b_slow : m.clip_b);
    const ok = mpQuiz.answered && mpQuiz.pickedSide === mpQuiz.targetSide;
    const clsFor = (side) => {
      if (!mpQuiz.answered) return "";
      if (side === mpQuiz.targetSide) return " correct";
      if (side === mpQuiz.pickedSide) return " wrong";
      return "";
    };

    box.innerHTML = `
      <div class="arena-card">
        <div class="pill pill-accent">Day ${m.day} · ${esc(m.sound_group)}</div>
        <h3 class="arena-cue" style="margin-top:14px">Which word did Lisbon just say?</h3>
        <p class="arena-sub">Tap Play, listen carefully without guessing blindly, then choose A or B.</p>
        <button class="btn btn-primary" id="mpq-play">▶ Play Mystery Word</button>

        <div class="quiz-options">
          <button class="quiz-opt${clsFor("a")}" data-pick="a" id="mpq-opt-a">${esc(m.word_a)}<div style="font-size:13px;font-weight:500;color:var(--text-muted)">${esc(m.ro_a)} / ${esc(m.en_a)}</div></button>
          <button class="quiz-opt${clsFor("b")}" data-pick="b" id="mpq-opt-b">${esc(m.word_b)}<div style="font-size:13px;font-weight:500;color:var(--text-muted)">${esc(m.ro_b)} / ${esc(m.en_b)}</div></button>
        </div>
        <div id="mpq-feedback">
          ${mpQuiz.answered ? `
            <div class="sentence-note" style="text-align:left;margin-top:12px">
              <strong>${ok ? "✓ Spot on!" : "Not quite — listen to both side by side:"}</strong> ${esc(m.note)}
              <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
                <button class="play-btn" id="mpq-cmp-a">▶ ${esc(m.word_a)}</button>
                <button class="play-btn" id="mpq-cmp-b">▶ ${esc(m.word_b)}</button>
                <button class="btn btn-primary btn-sm" id="mpq-next" style="margin-left:auto">Next Pair →</button>
              </div>
            </div>` : ""}
        </div>
      </div>
    `;

    const playBtn = document.getElementById("mpq-play");
    playBtn.onclick = () => playClip(clip, playBtn, 1.0);
    if (!mpQuiz.answered) {
      playClip(clip, playBtn, 1.0);
    } else {
      const ca = document.getElementById("mpq-cmp-a");
      const cb = document.getElementById("mpq-cmp-b");
      const nx = document.getElementById("mpq-next");
      if (ca) ca.onclick = (e) => playClip(mpQuiz.slow ? m.clip_a_slow : m.clip_a, e.currentTarget, 1.0);
      if (cb) cb.onclick = (e) => playClip(mpQuiz.slow ? m.clip_b_slow : m.clip_b, e.currentTarget, 1.0);
      if (nx) nx.onclick = () => { nextMpQuizItem(); renderMpQuizBox(); };
    }

    box.querySelectorAll("[data-pick]").forEach((opt) => {
      opt.onclick = () => {
        if (mpQuiz.answered) return;
        mpQuiz.answered = true;
        mpQuiz.pickedSide = opt.dataset.pick;
        mpQuiz.total += 1;
        if (mpQuiz.pickedSide === mpQuiz.targetSide) mpQuiz.score += 1;
        const sp = document.getElementById("mpq-score-pill");
        if (sp) sp.textContent = `Score: ${mpQuiz.score} / ${mpQuiz.total}`;
        renderMpQuizBox();
      };
    });
  }

  // ===== VIEW 2: LANGUAGE ISLANDS (600 LINES) =====
  function getFilteredIslands() {
    const p2 = HUB.pack2;
    const q = state.islandsSearch.trim().toLowerCase();
    return p2.sentences.filter((s) => {
      if (state.islandsBatch !== "all" && String(s.batch) !== String(state.islandsBatch)) return false;
      if (state.islandsFilter !== "all" && s.island_id !== state.islandsFilter) return false;
      if (q && !(`${s.pt_pt} ${s.romanian} ${s.english} ${s.block}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }

  function renderIslands(root) {
    const p2 = HUB.pack2;
    const filtered = getFilteredIslands();

    root.innerHTML = `
      ${renderCategoryHero("islands", "600 natural Portugal sentences built around your real life — cafés, AI work, design, classical music, via ferrata, and 3 mini-speeches.")}

      <div class="tabs">
        <button class="tab-btn ${state.islandsMode === "browse" ? "active" : ""}" data-imode="browse">Read &amp; Shadow</button>
        <button class="tab-btn ${state.islandsMode === "recall" ? "active" : ""}" data-imode="recall">Speak Out Loud</button>
        <button class="tab-btn ${state.islandsMode === "qa" ? "active" : ""}" data-imode="qa">Q&amp;A Reflex (${p2.qa_reflex_pairs.length})</button>
        <button class="tab-btn ${state.islandsMode === "tracks" ? "active" : ""}" data-imode="tracks">Story Loops (10)</button>
      </div>

      ${state.islandsMode !== "tracks" && state.islandsMode !== "qa" ? `
        <details class="filter-drawer" ${isDesktopWide() ? "open" : ""}>
          <summary class="filter-drawer-summary">
            <span>Filters</span>
            <span class="pill pill-accent" id="isl-count-pill">${filtered.length} lines</span>
            <span class="filter-drawer-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div class="toolbar">
            <select id="isl-batch" class="select-input">
              <option value="all" ${state.islandsBatch === "all" ? "selected" : ""}>All 600 Lines (Batches 1 &amp; 2)</option>
              <option value="1" ${state.islandsBatch === "1" ? "selected" : ""}>Batch 1 · Everyday Core (300)</option>
              <option value="2" ${state.islandsBatch === "2" ? "selected" : ""}>Batch 2 · Stories &amp; Identity (300)</option>
            </select>
            <select id="isl-select" class="select-input" style="max-width:290px">
              <option value="all">${state.islandsBatch === "all" ? "All 10 Islands" : `All Batch ${state.islandsBatch} Islands`}</option>
              ${p2.islands.filter((isl) => state.islandsBatch === "all" || String(isl.batch) === String(state.islandsBatch)).map((isl) => `<option value="${esc(isl.id)}" ${state.islandsFilter === isl.id ? "selected" : ""}>${esc(isl.title)} (${isl.count})</option>`).join("")}
            </select>
            <input id="isl-search" class="search-input" type="search" placeholder="Search Portuguese, Romanian, or English..." value="${esc(state.islandsSearch)}" />
          </div>
        </details>
      ` : ""}

      ${state.islandsMode === "browse" ? `
        <div class="loop-bar">
          <button class="btn btn-primary btn-sm" id="btn-loop-toggle">▶ Start Auto-Loop</button>
          <select id="isl-loop-mode" class="select-input" style="min-width:160px">
            <option value="lr">Listen &amp; Repeat (2.2s)</option>
            <option value="walk">2-Rep Walk Shadowing</option>
            <option value="continuous">Continuous Loop</option>
          </select>
          <button class="btn btn-sm ${state.blurPt ? "btn-warm" : ""}" id="btn-blur-pt">${state.blurPt ? "Eyes-Off ON" : "Blur PT"}</button>
          <span id="loop-status-text" style="font-size:12.5px;color:var(--text-muted);margin-left:auto">Tap ▶ or run hands-free loop</span>
        </div>

        <div id="isl-list-wrap" class="sentence-list ${state.blurPt ? "blur-pt" : ""}"></div>
      ` : ""}

      ${state.islandsMode === "recall" ? `
        <div style="text-align:center;margin-bottom:14px">
          <button class="btn btn-sm btn-soft" id="isl-rec-10">10-Card Error-Free Round</button>
          <button class="btn btn-sm" id="isl-rec-25">25-Card Batch</button>
          <button class="btn btn-sm" id="isl-rec-shuf">🔀 Shuffle Filtered (${filtered.length})</button>
        </div>
        <div id="islands-recall-box"></div>
      ` : ""}

      ${state.islandsMode === "qa" ? `
        <p style="font-size:14px;color:var(--text-muted);margin-top:0">Raquel asks you in natural Lisbon Portuguese → answer OUT LOUD directly in Portuguese before revealing Duarte's model answer.</p>
        <div id="islands-qa-box"></div>
      ` : ""}

      ${state.islandsMode === "tracks" ? `
        <div class="grid-2">
          <div class="card">
            <h2 class="card-title">Batch 1 · Core 300 Lines (5 Modes)</h2>
            <p class="card-sub">Islands 01, 02, 03, 07, 08, 10 — your Weeks 1–3 everyday engine.</p>
            ${p2.audio_tracks.filter((t) => t.batch === 1).map((t) => `
              <div class="track-card">
                <div class="track-info"><div class="track-title">${esc(t.mode)}</div><div class="track-meta">${esc(t.title)}</div></div>
                <button class="play-btn" data-track="${esc(t.file)}" data-ttitle="${esc(t.title)}">▶ Play</button>
              </div>
            `).join("")}
          </div>
          <div class="card">
            <h2 class="card-title">Batch 2 · Identity &amp; Mini-Speeches 300 (5 Modes)</h2>
            <p class="card-sub">Islands 04, 05, 06, 09 — Psychology/Design, Classical Music, Via Ferrata &amp; 3 Stories.</p>
            ${p2.audio_tracks.filter((t) => t.batch === 2).map((t) => `
              <div class="track-card">
                <div class="track-info"><div class="track-title">${esc(t.mode)}</div><div class="track-meta">${esc(t.title)}</div></div>
                <button class="play-btn" data-track="${esc(t.file)}" data-ttitle="${esc(t.title)}">▶ Play</button>
              </div>
            `).join("")}
          </div>
        </div>
      ` : ""}
    `;

    root.querySelectorAll("[data-imode]").forEach((b) => {
      b.onclick = () => { stopShadowLoop(); state.islandsMode = b.dataset.imode; renderCurrent(); };
    });

    function paintIslandsList() {
      const items = getFilteredIslands();
      const cp = document.getElementById("isl-count-pill");
      if (cp) cp.textContent = `${items.length} lines`;
      const wrap = document.getElementById("isl-list-wrap");
      if (wrap) {
        wrap.innerHTML = items.length ? items.map((s) => `
          <div class="sentence-row" data-loop-id="${esc(s.id)}">
            <div class="sentence-idx">#${s.index}</div>
            <div class="sentence-main">
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px">
                <span class="pill">Island ${String(s.island_num).padStart(2, "0")}</span>
                <span class="pill pill-accent">${esc(s.block)}</span>
                ${s.qa_role ? `<span class="pill pill-warm">${s.qa_role === "question" ? "Question (Raquel)" : "Answer (Duarte)"}</span>` : ""}
              </div>
              <div class="sentence-pt">${esc(s.pt_pt)}</div>
              <div class="sentence-ro"><span class="lang-tag lang-tag-ro">RO</span>${esc(s.romanian)}</div>
              <div class="sentence-en"><span class="lang-tag lang-tag-en">EN</span>${esc(s.english)}</div>
            </div>
            <button class="play-btn" data-clip="${esc(s.clip)}" aria-label="Play Portuguese sentence ${s.index}">▶</button>
          </div>
        `).join("") : `<div class="card">No matching sentences found. Try clearing filters.</div>`;
        bindAudioButtons(wrap);
      }
      return items;
    }

    const bSel = document.getElementById("isl-batch");
    if (bSel) bSel.onchange = (e) => { stopShadowLoop(); state.islandsBatch = e.target.value; state.islandsFilter = "all"; renderCurrent(); };
    const iSel = document.getElementById("isl-select");
    if (iSel) iSel.onchange = (e) => { stopShadowLoop(); state.islandsFilter = e.target.value; renderCurrent(); };
    const sInp = document.getElementById("isl-search");
    if (sInp) sInp.oninput = (e) => {
      state.islandsSearch = e.target.value;
      if (state.islandsMode === "browse") {
        stopShadowLoop();
        paintIslandsList();
      } else {
        renderCurrent();
        refocusInput("isl-search", e.target.value.length);
      }
    };

    bindAudioButtons(root);

    if (state.islandsMode === "browse") {
      paintIslandsList();
      const blurBtn = document.getElementById("btn-blur-pt");
      if (blurBtn) blurBtn.onclick = () => { state.blurPt = !state.blurPt; renderCurrent(); };
      const lt = document.getElementById("btn-loop-toggle");
      if (lt) lt.onclick = () => {
        if (shadowLoop.active) stopShadowLoop();
        else startShadowLoop(getFilteredIslands(), document.getElementById("isl-loop-mode").value, 2.2);
      };
    }

    if (state.islandsMode === "recall") {
      const toCards = (arr) => arr.map((s) => ({
        badge: `Island ${String(s.island_num).padStart(2, "0")} · ${s.block}`,
        cue_ro: s.romanian,
        cue_en: s.english,
        pt: s.pt_pt,
        clip: s.clip,
      }));
      initRecall(toCards(filtered), "ro_to_pt", 10);
      renderRecallArena("islands-recall-box", "Language Islands Active Recall");
      document.getElementById("isl-rec-10").onclick = () => { initRecall(toCards(shuffle(filtered)), "ro_to_pt", 10); renderRecallArena("islands-recall-box", "10-Card Error-Free Round"); };
      document.getElementById("isl-rec-25").onclick = () => { initRecall(toCards(shuffle(filtered)), "ro_to_pt", 25); renderRecallArena("islands-recall-box", "25-Card Recall Batch"); };
      document.getElementById("isl-rec-shuf").onclick = () => { initRecall(toCards(shuffle(filtered)), "ro_to_pt"); renderRecallArena("islands-recall-box", "Full Filtered Recall"); };
    }

    if (state.islandsMode === "qa") {
      const qaCards = p2.qa_reflex_pairs.map((q) => ({
        badge: `Island ${String(q.island_num).padStart(2, "0")}`,
        pt_q: q.pt_q,
        clip_q: q.clip_q,
        pt_a: q.pt_a,
        clip_a: q.clip_a,
        ro_a: q.ro_a,
        en_a: q.en_a,
      }));
      initRecall(qaCards, "qa");
      renderRecallArena("islands-qa-box", "Direct pt-PT Q→A Reflex");
    }
  }

  // ===== VIEW 3: VERBS & UNLABELED GRAMMAR =====
  function renderVerbs(root) {
    const p3 = HUB.pack3;
    const q = state.verbsSearch.trim().toLowerCase();

    let currentItems = [];
    if (state.verbsTab === "top200") {
      currentItems = p3.verb_sentences.filter((s) => {
        if (state.verbsLevel !== "ALL" && s.level !== state.verbsLevel) return false;
        if (q && !(`${s.verb} ${s.pt_pt} ${s.romanian} ${s.english}`.toLowerCase().includes(q))) return false;
        return true;
      });
    } else if (state.verbsTab === "core15") {
      currentItems = p3.core15_sentences.filter((s) => {
        if (state.core15Verb !== "all" && s.verb !== state.core15Verb) return false;
        if (state.core15Tense !== "all" && s.tense_id !== state.core15Tense) return false;
        return true;
      });
    } else if (state.verbsTab === "grammar") {
      currentItems = p3.grammar_sentences.filter((s) => s.level === state.grammarLevel && (state.grammarSet === 0 || s.set_num === state.grammarSet));
    }

    const activeSetMeta = p3.grammar_sets.find((gs) => gs.level === state.grammarLevel && gs.set_num === state.grammarSet);
    const core15Names = Array.from(new Set(p3.core15_sentences.map((c) => c.verb)));
    const tenseList = [
      ["presente", "Present"], ["perfeito", "Past (Completed)"], ["imperfeito", "Past (Ongoing/Habit)"],
      ["futuro", "Future"], ["condicional", "Conditional (Would)"], ["conj_pres", "Subjunctive (Wish/Doubt)"],
      ["conj_fut", "Future Subjunctive (When/If)"], ["inf_pessoal", "Personal Infinitive"],
    ];

    root.innerHTML = `
      ${renderCategoryHero("verbs", "Zero dry tables or textbook jargon — 1,320 spoken Portugal sentences that wire verbs and everyday patterns straight into your mouth.")}

      <div class="tabs">
        <button class="tab-btn ${state.verbsTab === "top200" ? "active" : ""}" data-vtab="top200">Top 200 Verbs (800)</button>
        <button class="tab-btn ${state.verbsTab === "core15" ? "active" : ""}" data-vtab="core15">15 Core Verbs (120)</button>
        <button class="tab-btn ${state.verbsTab === "grammar" ? "active" : ""}" data-vtab="grammar">Everyday Patterns (400)</button>
        <button class="tab-btn ${state.verbsTab === "tracks" ? "active" : ""}" data-vtab="tracks">Audio Loops (8)</button>
      </div>

      ${state.verbsTab === "top200" ? `
        <details class="filter-drawer" ${isDesktopWide() ? "open" : ""}>
          <summary class="filter-drawer-summary">
            <span>Filters</span>
            <span class="pill pill-accent" id="v-count-pill">${currentItems.length} lines</span>
            <span class="filter-drawer-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div class="toolbar">
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${[["A1", "Starter"], ["A2", "Everyday"], ["B1", "Fluent"], ["ALL", "All 800"]].map(([lv, lbl]) => `<button class="tab-btn ${state.verbsLevel === lv ? "active" : ""}" data-vlevel="${lv}">${lbl}</button>`).join("")}
            </div>
            <input id="v-search" class="search-input" type="search" placeholder="Search verb, Portuguese, Romanian, English..." value="${esc(state.verbsSearch)}" />
            <button class="btn btn-sm ${state.verbsMode === "recall" ? "btn-warm" : "btn-soft"}" id="v-toggle-mode">${state.verbsMode === "recall" ? "Back to List" : "Speak Out Loud"}</button>
          </div>
        </details>
      ` : ""}

      ${state.verbsTab === "core15" ? `
        <details class="filter-drawer" ${isDesktopWide() ? "open" : ""}>
          <summary class="filter-drawer-summary">
            <span>Filters</span>
            <span class="pill pill-accent">${currentItems.length} lines</span>
            <span class="filter-drawer-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div class="toolbar">
            <select id="c15-verb" class="select-input">
              <option value="all">All 15 Core Verbs (120)</option>
              ${core15Names.map((v) => `<option value="${esc(v)}" ${state.core15Verb === v ? "selected" : ""}>${esc(v)}</option>`).join("")}
            </select>
            <select id="c15-tense" class="select-input">
              <option value="all">All 8 Time Forms</option>
              ${tenseList.map(([tid, tlbl]) => `<option value="${tid}" ${state.core15Tense === tid ? "selected" : ""}>${esc(tlbl)}</option>`).join("")}
            </select>
            <button class="btn btn-sm ${state.verbsMode === "recall" ? "btn-warm" : "btn-soft"}" id="v-toggle-mode">${state.verbsMode === "recall" ? "Back to List" : "Speak Out Loud"}</button>
          </div>
        </details>
      ` : ""}

      ${state.verbsTab === "grammar" ? `
        <details class="filter-drawer" ${isDesktopWide() ? "open" : ""}>
          <summary class="filter-drawer-summary">
            <span>Filters</span>
            <span class="pill pill-accent">${currentItems.length} lines</span>
            <span class="filter-drawer-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div class="toolbar">
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${[["A1", "Stage 1"], ["A2", "Stage 2"], ["B1", "Stage 3"], ["B2", "Stage 4"]].map(([lv, lbl]) => `<button class="tab-btn ${state.grammarLevel === lv ? "active" : ""}" data-glvl="${lv}">${lbl}</button>`).join("")}
            </div>
            <select id="g-set" class="select-input">
              <option value="0" ${state.grammarSet === 0 ? "selected" : ""}>All 10 Sets (100 lines)</option>
              ${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${state.grammarSet === n ? "selected" : ""}>Set ${String(n).padStart(2, "0")} (10 lines)</option>`).join("")}
            </select>
            <button class="btn btn-sm ${state.verbsMode === "recall" ? "btn-warm" : "btn-soft"}" id="v-toggle-mode">${state.verbsMode === "recall" ? "Back to List" : "Speak Out Loud"}</button>
            ${activeSetMeta ? `<button class="btn btn-sm" id="g-hint-toggle">${state.grammarShowHint ? "Hide Pattern Cue" : "Peek 1-Line Cue"}</button>` : ""}
          </div>
        </details>
        ${activeSetMeta && state.grammarShowHint ? `<div class="mnemonic-box" style="margin-bottom:14px"><strong>Pattern Cue (Set ${String(state.grammarSet).padStart(2, "0")}):</strong> ${esc(activeSetMeta.hidden_hint)}</div>` : ""}
      ` : ""}

      ${state.verbsTab === "tracks" ? `
        <div class="card">
          <h2 class="card-title">Pack 3 Portable .m4a Study Tracks</h2>
          <p class="card-sub">Play right here or load onto your phone for walks and workouts.</p>
          ${p3.audio_tracks.map((t) => `
            <div class="track-card">
              <div class="track-info"><div class="track-title">${esc(t.title)}</div><div class="track-meta">Lisbon Neural Voice · pt-PT</div></div>
              <button class="play-btn" data-track="${esc(t.file)}" data-ttitle="${esc(t.title)}">▶ Play</button>
            </div>
          `).join("")}
        </div>
      ` : state.verbsMode === "recall" ? `
        <div id="verbs-recall-box"></div>
      ` : `
        <div class="loop-bar">
          <button class="btn btn-primary btn-sm" id="btn-loop-toggle">▶ Start Auto-Loop</button>
          <select id="v-loop-mode" class="select-input" style="min-width:160px">
            <option value="lr">Listen &amp; Repeat (2.0s)</option>
            <option value="walk">2-Rep Walk Shadowing</option>
            <option value="continuous">Continuous Loop</option>
          </select>
          <button class="btn btn-sm ${state.blurPt ? "btn-warm" : ""}" id="btn-blur-pt">${state.blurPt ? "Eyes-Off ON" : "Blur PT"}</button>
          <span id="loop-status-text" style="font-size:12.5px;color:var(--text-muted);margin-left:auto">Ready</span>
        </div>
        <div id="v-list-wrap" class="sentence-list ${state.blurPt ? "blur-pt" : ""}"></div>
      `}
    `;

    function getCurrentVerbItems() {
      const qNow = state.verbsSearch.trim().toLowerCase();
      if (state.verbsTab === "top200") {
        return p3.verb_sentences.filter((s) => {
          if (state.verbsLevel !== "ALL" && s.level !== state.verbsLevel) return false;
          if (qNow && !(`${s.verb} ${s.pt_pt} ${s.romanian} ${s.english}`.toLowerCase().includes(qNow))) return false;
          return true;
        });
      }
      return currentItems;
    }

    function paintVerbsList() {
      const items = getCurrentVerbItems();
      const cp = document.getElementById("v-count-pill");
      if (cp) cp.textContent = `${items.length} lines`;
      const wrap = document.getElementById("v-list-wrap");
      if (wrap) {
        wrap.innerHTML = items.length ? items.map((s) => `
          <div class="sentence-row" data-loop-id="${esc(s.id)}">
            <div class="sentence-idx">#${s.index}</div>
            <div class="sentence-main">
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px">
                ${state.verbsTab === "top200" ? `<span class="pill pill-accent">${esc(s.level)}</span><span class="pill">#${s.verb_rank} ${esc(s.verb)} (${esc(s.ro_inf)})</span>` : ""}
                ${state.verbsTab === "core15" ? `<span class="pill pill-accent">${esc(s.verb)}</span><span class="pill pill-warm">${esc(s.tense_label)} · ${esc(s.form_highlight)}</span>` : ""}
                ${state.verbsTab === "grammar" ? `<span class="pill pill-accent">${esc(s.level)} · Set ${String(s.set_num).padStart(2, "0")}</span>` : ""}
              </div>
              <div class="sentence-pt">${esc(s.pt_pt)}</div>
              <div class="sentence-ro"><span class="lang-tag lang-tag-ro">RO</span>${esc(s.romanian)}</div>
              <div class="sentence-en"><span class="lang-tag lang-tag-en">EN</span>${esc(s.english)}</div>
            </div>
            <button class="play-btn" data-clip="${esc(s.clip)}">▶</button>
          </div>
        `).join("") : `<div class="card">No matching sentences found.</div>`;
        bindAudioButtons(wrap);
      }
      return items;
    }

    root.querySelectorAll("[data-vtab]").forEach((b) => {
      b.onclick = () => { stopShadowLoop(); state.verbsTab = b.dataset.vtab; state.verbsMode = "browse"; renderCurrent(); };
    });
    root.querySelectorAll("[data-vlevel]").forEach((b) => {
      b.onclick = () => { stopShadowLoop(); state.verbsLevel = b.dataset.vlevel; renderCurrent(); };
    });
    root.querySelectorAll("[data-glvl]").forEach((b) => {
      b.onclick = () => { stopShadowLoop(); state.grammarLevel = b.dataset.glvl; state.grammarSet = 1; state.grammarShowHint = false; renderCurrent(); };
    });

    const vs = document.getElementById("v-search");
    if (vs) vs.oninput = (e) => {
      state.verbsSearch = e.target.value;
      if (state.verbsMode === "browse") { stopShadowLoop(); paintVerbsList(); }
      else { renderCurrent(); refocusInput("v-search", e.target.value.length); }
    };
    const cv = document.getElementById("c15-verb");
    if (cv) cv.onchange = (e) => { stopShadowLoop(); state.core15Verb = e.target.value; renderCurrent(); };
    const ct = document.getElementById("c15-tense");
    if (ct) ct.onchange = (e) => { stopShadowLoop(); state.core15Tense = e.target.value; renderCurrent(); };
    const gs = document.getElementById("g-set");
    if (gs) gs.onchange = (e) => { stopShadowLoop(); state.grammarSet = parseInt(e.target.value, 10); state.grammarShowHint = false; renderCurrent(); };
    const gh = document.getElementById("g-hint-toggle");
    if (gh) gh.onclick = () => { state.grammarShowHint = !state.grammarShowHint; renderCurrent(); };
    const vm = document.getElementById("v-toggle-mode");
    if (vm) vm.onclick = () => { stopShadowLoop(); state.verbsMode = state.verbsMode === "recall" ? "browse" : "recall"; renderCurrent(); };

    bindAudioButtons(root);

    if (state.verbsTab !== "tracks" && state.verbsMode === "browse") {
      paintVerbsList();
      const blurBtn = document.getElementById("btn-blur-pt");
      if (blurBtn) blurBtn.onclick = () => { state.blurPt = !state.blurPt; renderCurrent(); };
      const lt = document.getElementById("btn-loop-toggle");
      if (lt) lt.onclick = () => {
        if (shadowLoop.active) stopShadowLoop();
        else startShadowLoop(getCurrentVerbItems(), document.getElementById("v-loop-mode").value, 2.0);
      };
    }

    if (state.verbsTab !== "tracks" && state.verbsMode === "recall") {
      const cards = shuffle(currentItems).slice(0, 15).map((s) => ({
        badge: state.verbsTab === "top200" ? `${s.level} · ${s.verb}` : state.verbsTab === "core15" ? `${s.verb} · ${s.tense_label}` : `${s.level} · Set ${String(s.set_num).padStart(2, "0")}`,
        cue_ro: s.romanian,
        cue_en: s.english,
        pt: s.pt_pt,
        clip: s.clip,
        note: state.verbsTab === "core15" ? `Target form: ${s.form_highlight}` : "",
      }));
      initRecall(cards, "ro_to_pt");
      renderRecallArena("verbs-recall-box", "Spoken Active Recall (15-Card Round)");
    }
  }

  // ===== VIEW 4: FALSE-FRIENDS & MNEMONIC SHIELD =====
  let shieldQuiz = { mode: "ff", score: 0, total: 0, current: null, options: [], answered: false, pickedIdx: null };

  function nextShieldQuiz() {
    const p4 = HUB.pack4;
    shieldQuiz.answered = false;
    shieldQuiz.pickedIdx = null;
    if (shieldQuiz.mode === "ff") {
      const item = p4.false_friends[Math.floor(Math.random() * p4.false_friends.length)];
      const distractors = shuffle(p4.false_friends.filter((f) => f.index !== item.index)).slice(0, 3).map((d) => `${d.actual_en} (${d.actual_ro})`);
      const correctStr = `${item.actual_en} (${item.actual_ro})`;
      shieldQuiz.current = item;
      shieldQuiz.correctVal = correctStr;
      shieldQuiz.options = shuffle([correctStr, ...distractors]);
    } else {
      const item = p4.pt_vs_br[Math.floor(Math.random() * p4.pt_vs_br.length)];
      shieldQuiz.current = item;
      shieldQuiz.correctVal = item.pt_pt;
      shieldQuiz.options = shuffle([item.pt_pt, item.pt_br_trap]);
    }
  }

  function renderShield(root) {
    const p4 = HUB.pack4;
    const meta = HUB.meta;
    const cats = Array.from(new Set(p4.non_cognates.map((n) => n.category)));
    const q = state.shieldSearch.trim().toLowerCase();
    const ncFiltered = p4.non_cognates.filter((n) => {
      if (state.shieldCat !== "all" && n.category !== state.shieldCat) return false;
      if (q && !(`${n.pt_pt} ${n.romanian} ${n.english} ${n.mnemonic}`.toLowerCase().includes(q))) return false;
      return true;
    });

    root.innerHTML = `
      ${renderCategoryHero("bridge", "Your Romanian advantage in one place: 5 shared sounds, 6 Latin sound shortcuts, 6 structural differences, plus 24 false friends, 120 memory tricks, and 20 Brazil traps.")}

      <div class="tabs">
        <button class="tab-btn ${state.shieldTab === "shortcuts" ? "active" : ""}" data-shtab="shortcuts">RO ↔ PT Shortcuts</button>
        <button class="tab-btn ${state.shieldTab === "ff" ? "active" : ""}" data-shtab="ff">False Friends (24)</button>
        <button class="tab-btn ${state.shieldTab === "nc" ? "active" : ""}" data-shtab="nc">Memory Tricks (120)</button>
        <button class="tab-btn ${state.shieldTab === "br" ? "active" : ""}" data-shtab="br">Portugal vs. Brazil (20)</button>
        <button class="tab-btn ${state.shieldTab === "anchors" ? "active" : ""}" data-shtab="anchors">6 Pattern Anchors</button>
        <button class="tab-btn ${state.shieldTab === "quiz" ? "active" : ""}" data-shtab="quiz">Trap Quiz</button>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
        ${p4.audio_tracks.map((t) => `<button class="btn btn-sm btn-soft" data-track="${esc(t.file)}" data-ttitle="${esc(t.title)}">▶ ${esc(t.title)}</button>`).join("")}
      </div>

      ${state.shieldTab === "shortcuts" ? `
        <div class="card">
          <h2 class="card-title">1. Your 5 Romanian Sound Superpowers</h2>
          <p class="card-sub">Lisbon sounds you already pronounce naturally from Romanian.</p>
          <div class="table-wrap cards-on-mobile"><table class="data-table">
            <thead><tr><th>pt-PT Spelling</th><th>Lisbon Sound</th><th>Romanian Match</th><th>Why It's Easy</th></tr></thead>
            <tbody>
              ${meta.bridge_superpowers.map((s) => `<tr><td class="cell-hero" data-label="Spelling"><strong>${esc(s.feature)}</strong></td><td data-label="Lisbon Sound">${esc(s.lisbon)}</td><td data-label="Romanian Match"><strong style="color:var(--lake)">${esc(s.ro)}</strong></td><td data-label="Why It's Easy">${esc(s.why)}</td></tr>`).join("")}
            </tbody>
          </table></div>
        </div>

        <div class="card">
          <h2 class="card-title">2. The 6 Latin Sound-Shift Shortcuts (RO ↔ pt-PT)</h2>
          <p class="card-sub">Decode thousands of Portuguese words automatically from Romanian.</p>
          <div class="table-wrap cards-on-mobile"><table class="data-table">
            <thead><tr><th>Pattern</th><th>Romanian</th><th>European Portuguese</th><th>Meaning</th></tr></thead>
            <tbody>
              ${meta.sound_laws.map((l) => `<tr><td data-label="Pattern"><strong>${esc(l.law)}</strong></td><td data-label="Romanian" style="color:var(--lake)">${esc(l.ro)}</td><td class="cell-hero" data-label="Portugal"><strong style="color:var(--accent)">${esc(l.pt)}</strong></td><td data-label="Meaning">${esc(l.meaning)}</td></tr>`).join("")}
            </tbody>
          </table></div>
        </div>

        <div class="card">
          <h2 class="card-title">3. The 6 Key Structural Differences</h2>
          <p class="card-sub">The only 6 places where Portuguese builds sentences differently from Romanian.</p>
          <div class="grid-2">
            ${meta.structural_deltas.map((d) => `
              <div style="padding:13px 15px;border:1px solid var(--border);border-left:3px solid var(--cobalt);border-radius:0 var(--radius-sm) var(--radius-sm) 0;background:var(--bg-subtle)">
                <div style="font-weight:800;color:var(--accent);margin-bottom:4px">${d.num}. ${esc(d.title)}</div>
                <div style="font-size:13.5px;color:var(--text-muted)">${esc(d.rule)}</div>
              </div>
            `).join("")}
          </div>
        </div>
      ` : ""}

      ${state.shieldTab === "ff" ? `
        <div class="grid-2">
          ${p4.false_friends.map((f) => `
            <div class="shield-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div>
                  <span style="font-size:20px;font-weight:800;color:var(--accent)">${esc(f.pt_pt)}</span>
                  <span class="pill pill-success" style="margin-left:8px">${esc(f.actual_en)}</span>
                </div>
                <button class="play-btn" data-clip="${esc(f.clip)}" aria-label="Play ${esc(f.pt_pt)}">▶</button>
              </div>
              <div style="font-size:14px;color:var(--text-muted);margin-top:2px">RO meaning: <strong>${esc(f.actual_ro)}</strong></div>
              <div class="trap-banner">⚠️ Trap: ${esc(f.trap)} · Instead use: <u>${esc(f.correct_pt)}</u></div>
              <div class="mnemonic-box"><strong>Memory Trick:</strong> ${esc(f.mnemonic)}</div>
              <div class="sentence-note"><strong>${esc(f.example_pt)}</strong><br>${esc(f.example_ro)} · <em>${esc(f.example_en)}</em></div>
            </div>
          `).join("")}
        </div>
      ` : ""}

      ${state.shieldTab === "nc" ? `
        <details class="filter-drawer" ${isDesktopWide() ? "open" : ""}>
          <summary class="filter-drawer-summary">
            <span>Filters</span>
            <span class="pill pill-accent" id="sh-count-pill">${ncFiltered.length} words</span>
            <span class="filter-drawer-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div class="toolbar">
            <select id="sh-cat" class="select-input">
              <option value="all">All 6 Topics (120 words)</option>
              ${cats.map((c) => `<option value="${esc(c)}" ${state.shieldCat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
            <input id="sh-search" class="search-input" type="search" placeholder="Search word, Romanian, English, or memory trick..." value="${esc(state.shieldSearch)}" />
          </div>
        </details>
        <div id="sh-nc-wrap" class="grid-2"></div>
      ` : ""}

      ${state.shieldTab === "br" ? `
        <div class="table-wrap cards-on-mobile"><table class="data-table">
          <thead><tr><th>Meaning</th><th>Always Use in Portugal (pt-PT)</th><th>Avoid (Brazil Trap)</th><th>Portugal Example</th><th>Audio</th></tr></thead>
          <tbody>
            ${p4.pt_vs_br.map((b) => `
              <tr>
                <td data-label="Meaning"><strong>${esc(b.meaning)}</strong> <span class="pill" style="margin-left:4px">${esc(b.category)}</span></td>
                <td class="cell-hero" data-label="Portugal (pt-PT)"><strong style="color:var(--success);font-size:16.5px">${esc(b.pt_pt)}</strong></td>
                <td data-label="Avoid (BR)"><span style="color:var(--danger);text-decoration:line-through">${esc(b.pt_br_trap)}</span></td>
                <td data-label="Example">${esc(b.example_pt)}</td>
                <td data-label="Audio"><button class="play-btn" data-clip="${esc(b.clip)}" aria-label="Play ${esc(b.pt_pt)}">▶</button></td>
              </tr>
            `).join("")}
          </tbody>
        </table></div>
      ` : ""}

      ${state.shieldTab === "anchors" ? `
        <div class="grid-2">
          ${p4.grammar_anchors.map((a) => `
            <div class="card">
              <span class="pill pill-warm">${esc(a.pattern)}</span>
              <h3 class="card-title" style="margin-top:8px">${esc(a.title)}</h3>
              <p style="margin:0;font-size:14.5px;color:var(--text-muted)">${esc(a.scene)}</p>
            </div>
          `).join("")}
        </div>
      ` : ""}

      ${state.shieldTab === "quiz" ? `
        <div class="toolbar">
          <button class="tab-btn ${shieldQuiz.mode === "ff" ? "active" : ""}" id="sq-mode-ff">⚠️ False-Friend Meaning Quiz</button>
          <button class="tab-btn ${shieldQuiz.mode === "br" ? "active" : ""}" id="sq-mode-br">🇵🇹 Portugal vs. Brazil Spotter</button>
          <span class="pill pill-success" id="sq-score-pill" style="margin-left:auto">Score: ${shieldQuiz.score} / ${shieldQuiz.total}</span>
        </div>
        <div id="shield-quiz-box"></div>
      ` : ""}
    `;

    root.querySelectorAll("[data-shtab]").forEach((b) => {
      b.onclick = () => { state.shieldTab = b.dataset.shtab; renderCurrent(); };
    });
    function paintShieldNC() {
      const qNow = state.shieldSearch.trim().toLowerCase();
      const items = p4.non_cognates.filter((n) => {
        if (state.shieldCat !== "all" && n.category !== state.shieldCat) return false;
        if (qNow && !(`${n.pt_pt} ${n.romanian} ${n.english} ${n.mnemonic}`.toLowerCase().includes(qNow))) return false;
        return true;
      });
      const cp = document.getElementById("sh-count-pill");
      if (cp) cp.textContent = `${items.length} words`;
      const wrap = document.getElementById("sh-nc-wrap");
      if (wrap) {
        wrap.innerHTML = items.length ? items.map((n) => `
          <div class="shield-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <div>
                <span style="font-size:19px;font-weight:800;color:var(--accent)">${esc(n.pt_pt)}</span>
                <span class="pill" style="margin-left:6px">${esc(n.pos)}</span>
              </div>
              <button class="play-btn" data-clip="${esc(n.clip)}">▶</button>
            </div>
            <div style="font-size:14px;margin-top:3px"><strong>${esc(n.romanian)}</strong> · ${esc(n.english)}</div>
            <div style="font-size:12.5px;color:var(--warm);font-weight:700;margin-top:5px">Sound anchor: ${esc(n.sound_anchor)}</div>
            <div class="mnemonic-box">${esc(n.mnemonic)}</div>
            <div class="sentence-note"><strong>${esc(n.example_pt)}</strong><br>${esc(n.example_ro)}</div>
          </div>
        `).join("") : `<div class="card">No matching words found.</div>`;
        bindAudioButtons(wrap);
      }
    }

    const sc = document.getElementById("sh-cat");
    if (sc) sc.onchange = (e) => { state.shieldCat = e.target.value; paintShieldNC(); };
    const ss = document.getElementById("sh-search");
    if (ss) ss.oninput = (e) => { state.shieldSearch = e.target.value; paintShieldNC(); };
    bindAudioButtons(root);
    if (state.shieldTab === "nc") paintShieldNC();

    if (state.shieldTab === "quiz") {
      document.getElementById("sq-mode-ff").onclick = () => { shieldQuiz = { mode: "ff", score: 0, total: 0, current: null, options: [], answered: false, pickedIdx: null }; nextShieldQuiz(); renderCurrent(); };
      document.getElementById("sq-mode-br").onclick = () => { shieldQuiz = { mode: "br", score: 0, total: 0, current: null, options: [], answered: false, pickedIdx: null }; nextShieldQuiz(); renderCurrent(); };
      if (!shieldQuiz.current) nextShieldQuiz();
      renderShieldQuizBox();
    }
  }

  function renderShieldQuizBox() {
    const box = document.getElementById("shield-quiz-box");
    if (!box || !shieldQuiz.current) return;
    const item = shieldQuiz.current;
    const isFF = shieldQuiz.mode === "ff";
    const correctIdx = shieldQuiz.options.indexOf(shieldQuiz.correctVal);
    const ok = shieldQuiz.answered && shieldQuiz.pickedIdx === correctIdx;
    const clsFor = (idx) => {
      if (!shieldQuiz.answered) return "";
      if (idx === correctIdx) return " correct";
      if (idx === shieldQuiz.pickedIdx) return " wrong";
      return "";
    };

    box.innerHTML = `
      <div class="arena-card">
        <div class="pill pill-warm">${isFF ? "False Friend Alert" : "Portugal Lock Check"}</div>
        <div class="arena-cue" style="margin-top:12px">${isFF ? `What does "${esc(item.pt_pt)}" ACTUALLY mean in Portugal?` : `Which form is authentic European Portuguese for "${esc(item.meaning)}"?`}</div>
        ${isFF ? `<div class="arena-sub">Watch out — don't fall for: ${esc(item.trap)}</div>` : `<div class="arena-sub">Choose the Portugal form, NOT the Brazilian trap!</div>`}
        <div class="quiz-options">
          ${shieldQuiz.options.map((opt, idx) => `<button class="quiz-opt${clsFor(idx)}" data-sqopt="${idx}">${esc(opt)}</button>`).join("")}
        </div>
        <div id="sq-feedback">
          ${shieldQuiz.answered ? `
            <div class="sentence-note" style="text-align:left;margin-top:12px">
              <strong>${ok ? "✓ Nailed it!" : "Trap caught!"}</strong>
              ${isFF ? ` In Portugal, <strong>${esc(item.pt_pt)}</strong> = ${esc(item.actual_en)} (${esc(item.actual_ro)}). For the trap meaning use <strong>${esc(item.correct_pt)}</strong>.<br><em>${esc(item.mnemonic)}</em>` : ` Always say <strong>${esc(item.pt_pt)}</strong> (avoid <s>${esc(item.pt_br_trap)}</s>). Example: <em>${esc(item.example_pt)}</em>`}
              <div style="margin-top:10px;text-align:right"><button class="btn btn-primary btn-sm" id="sq-next">Next Question →</button></div>
            </div>` : ""}
        </div>
      </div>
    `;

    if (shieldQuiz.answered) {
      const nx = document.getElementById("sq-next");
      if (nx) nx.onclick = () => { nextShieldQuiz(); renderShieldQuizBox(); };
    }

    box.querySelectorAll("[data-sqopt]").forEach((btn) => {
      btn.onclick = () => {
        if (shieldQuiz.answered) return;
        shieldQuiz.answered = true;
        shieldQuiz.pickedIdx = parseInt(btn.dataset.sqopt, 10);
        shieldQuiz.total += 1;
        if (shieldQuiz.pickedIdx === correctIdx) shieldQuiz.score += 1;
        const sp = document.getElementById("sq-score-pill");
        if (sp) sp.textContent = `Score: ${shieldQuiz.score} / ${shieldQuiz.total}`;
        playClip(item.clip);
        renderShieldQuizBox();
      };
    });
  }

  // ===== VIEW 5: NUMBERS, PRICES, TIME & DATES =====
  let numQuiz = { current: null, revealed: false, score: 0, total: 0 };

  function nextNumQuiz() {
    const entries = HUB.pack5.entries;
    numQuiz.current = entries[Math.floor(Math.random() * entries.length)];
    numQuiz.revealed = false;
  }

  function renderNumbers(root) {
    const p5 = HUB.pack5;
    const q = state.numbersSearch.trim().toLowerCase();
    const filtered = p5.entries.filter((e) => {
      if (state.numbersTab !== "ALL" && e.category !== state.numbersTab) return false;
      if (q && !(`${e.cue} ${e.pt_pt} ${e.romanian} ${e.english}`.toLowerCase().includes(q))) return false;
      return true;
    });

    root.innerHTML = `
      ${renderCategoryHero("numbers", "Loop 300 Portugal numbers (dezasseis, dezanove), euro prices (cêntimos), clocks, and dates until they feel automatic.")}

      <div class="card">
        <div style="font-weight:700;margin-bottom:8px">Continuous Lisbon Audio Loops</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${p5.audio_tracks.map((t) => `<button class="btn btn-sm btn-soft" data-track="${esc(t.file)}" data-ttitle="${esc(t.title)}">▶ ${esc(t.title)}</button>`).join("")}
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${state.numbersMode === "browse" ? "active" : ""}" data-nmode="browse">Browse &amp; Auto-Loop</button>
        <button class="tab-btn ${state.numbersMode === "quiz" ? "active" : ""}" data-nmode="quiz">Number Ear Quiz</button>
      </div>

      ${state.numbersMode === "browse" ? `
        <details class="filter-drawer" ${isDesktopWide() ? "open" : ""}>
          <summary class="filter-drawer-summary">
            <span>Filters</span>
            <span class="pill pill-accent" id="loop-status-text">${filtered.length} items</span>
            <span class="filter-drawer-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div class="toolbar">
            <select id="num-cat" class="select-input">
              <option value="ALL" ${state.numbersTab === "ALL" ? "selected" : ""}>All 300 Entries</option>
              ${p5.categories.map((c) => `<option value="${esc(c)}" ${state.numbersTab === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
            <input id="num-search" class="search-input" type="search" placeholder="Search 19, 3,50 €, terça-feira..." value="${esc(state.numbersSearch)}" />
          </div>
        </details>

        <div class="loop-bar">
          <button class="btn btn-primary btn-sm" id="btn-loop-toggle">▶ Start Auto-Loop</button>
          <span style="font-size:12.5px;color:var(--text-muted)">Hands-free sequential Lisbon pronunciation</span>
        </div>

        <div id="num-list-wrap" class="sentence-list"></div>
      ` : `
        <div id="num-quiz-box"></div>
      `}
    `;

    function getFilteredNumbers() {
      const qNow = state.numbersSearch.trim().toLowerCase();
      return p5.entries.filter((e) => {
        if (state.numbersTab !== "ALL" && e.category !== state.numbersTab) return false;
        if (qNow && !(`${e.cue} ${e.pt_pt} ${e.romanian} ${e.english}`.toLowerCase().includes(qNow))) return false;
        return true;
      });
    }

    function paintNumbersList() {
      const items = getFilteredNumbers();
      const st = document.getElementById("loop-status-text");
      if (st && !shadowLoop.active) st.textContent = `${items.length} items`;
      const wrap = document.getElementById("num-list-wrap");
      if (wrap) {
        wrap.innerHTML = items.length ? items.map((e) => `
          <div class="sentence-row" data-loop-id="${esc(e.id)}">
            <div class="num-cue-badge">${esc(e.cue)}</div>
            <div class="sentence-main">
              <div class="sentence-pt">${esc(e.pt_pt)}</div>
              <div class="sentence-ro"><span class="lang-tag lang-tag-ro">RO</span>${esc(e.romanian)}</div>
              <div class="sentence-en"><span class="lang-tag lang-tag-en">EN</span>${esc(e.english)}</div>
              ${e.note ? `<div class="sentence-note">${esc(e.note)}</div>` : ""}
            </div>
            <button class="play-btn" data-clip="${esc(e.clip)}" aria-label="Play ${esc(e.pt_pt)}">▶</button>
          </div>
        `).join("") : `<div class="card">No matching entries found.</div>`;
        bindAudioButtons(wrap);
      }
      return items;
    }

    root.querySelectorAll("[data-nmode]").forEach((b) => {
      b.onclick = () => { stopShadowLoop(); state.numbersMode = b.dataset.nmode; renderCurrent(); };
    });
    const nc = document.getElementById("num-cat");
    if (nc) nc.onchange = (e) => { stopShadowLoop(); state.numbersTab = e.target.value; paintNumbersList(); };
    const ns = document.getElementById("num-search");
    if (ns) ns.oninput = (e) => { stopShadowLoop(); state.numbersSearch = e.target.value; paintNumbersList(); };
    bindAudioButtons(root);

    if (state.numbersMode === "browse") {
      paintNumbersList();
      const lt = document.getElementById("btn-loop-toggle");
      if (lt) lt.onclick = () => {
        if (shadowLoop.active) stopShadowLoop();
        else startShadowLoop(getFilteredNumbers(), "continuous", 1.0);
      };
    } else {
      if (!numQuiz.current) nextNumQuiz();
      renderNumQuizBox();
    }
  }

  function renderNumQuizBox() {
    const box = document.getElementById("num-quiz-box");
    if (!box || !numQuiz.current) return;
    const e = numQuiz.current;
    box.innerHTML = `
      <div class="arena-card">
        <div class="pill pill-accent">${esc(e.category)} · Cleared: ${numQuiz.score}/${numQuiz.total}</div>
        <h3 class="arena-cue" style="margin-top:12px">Listen blindly &amp; call out the number, price, or time!</h3>
        <div style="margin:14px 0"><button class="btn btn-primary" id="nq-play">▶ Play Lisbon Audio</button></div>
        ${!numQuiz.revealed ? `
          <button class="btn btn-soft" id="nq-reveal">Reveal Answer</button>
        ` : `
          <div class="arena-answer">
            <div style="font-size:30px;font-weight:800;color:var(--warm)">${esc(e.cue)}</div>
            <div class="arena-pt">${esc(e.pt_pt)}</div>
            <div class="arena-sub">${esc(e.romanian)} · ${esc(e.english)}</div>
            ${e.note ? `<div class="sentence-note">${esc(e.note)}</div>` : ""}
            <div class="arena-actions">
              <button class="btn btn-warm" id="nq-miss">Missed It</button>
              <button class="btn btn-success" id="nq-hit">✓ Got It Fast!</button>
            </div>
          </div>
        `}
      </div>
    `;
    const pb = document.getElementById("nq-play");
    pb.onclick = () => playClip(e.clip, pb);
    if (!numQuiz.revealed) {
      playClip(e.clip, pb);
      document.getElementById("nq-reveal").onclick = () => { numQuiz.revealed = true; renderNumQuizBox(); };
    } else {
      document.getElementById("nq-miss").onclick = () => { numQuiz.total += 1; nextNumQuiz(); renderNumQuizBox(); };
      document.getElementById("nq-hit").onclick = () => { numQuiz.total += 1; numQuiz.score += 1; nextNumQuiz(); renderNumQuizBox(); };
    }
  }

  // ===== ROOT VIEWS: BASE WORDS (#words), BASE SENTENCES (#sentences), ACTIVE LISTENING (#listening) =====
  function renderCoreDataView(root, mode) {
    state.coreTab = mode; // "words" | "sentences"
    const core = HUB.core;
    const PER_PAGE = 50;
    const isWords = mode === "words";

    function getFilteredCoreRows() {
      const qNow = state.coreSearch.trim().toLowerCase();
      if (isWords) {
        return core.words.filter((r) => {
          if (state.coreChapter !== 0 && r[1] !== state.coreChapter) return false;
          if (state.coreTag !== "all" && r[6] !== state.coreTag) return false;
          if (qNow && !(`${r[2]} ${r[4]} ${r[5]} ${r[3]}`.toLowerCase().includes(qNow))) return false;
          return true;
        });
      }
      return core.sentences.filter((r) => {
        if (state.coreChapter !== 0 && r[1] !== state.coreChapter) return false;
        if (!matchesCoreSentenceTag(r[5], state.coreTag)) return false;
        if (qNow && !(`${r[2]} ${r[3]} ${r[4]}`.toLowerCase().includes(qNow))) return false;
        return true;
      });
    }

    const initialRows = getFilteredCoreRows();
    const chIdx = state.coreChapter >= 1 && state.coreChapter <= 25 ? state.coreChapter - 1 : 0;
    const ptSet = core.audio_sets.find((a) => a.id === (isWords ? "words_pt_only" : "sentences_pt_only"));
    const roSet = core.audio_sets.find((a) => a.id === (isWords ? "words_ro_to_pt" : "sentences_ro_to_pt"));

    root.innerHTML = `
      ${renderCategoryHero(
        mode,
        isWords
          ? "The 2,500 most common words in Portugal — sorted by real spoken frequency with Romanian & English cues and chapter audio."
          : "2,500 everyday European Portuguese sentences (including 500 real-life Portugal scenes) paired with Lisbon audio chapters."
      )}

      <div class="tabs">
        <button class="tab-btn ${isWords ? "active" : ""}" data-root-nav="words">Base Words (2,500)</button>
        <button class="tab-btn ${!isWords ? "active" : ""}" data-root-nav="sentences">Base Sentences (2,500)</button>
        <button class="tab-btn" data-root-nav="listening">Active Listening (128 Tracks)</button>
      </div>

      <details class="filter-drawer" ${isDesktopWide() ? "open" : ""}>
        <summary class="filter-drawer-summary">
          <span>Filters</span>
          <span class="pill pill-accent" id="core-count-pill">${initialRows.length} matches</span>
          <span class="filter-drawer-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div class="toolbar">
          <select id="core-ch" class="select-input">
            <option value="0" ${state.coreChapter === 0 ? "selected" : ""}>All 25 Chapters (2,500)</option>
            ${Array.from({ length: 25 }, (_, i) => i + 1).map((c) => `<option value="${c}" ${state.coreChapter === c ? "selected" : ""}>Chapter ${String(c).padStart(2, "0")} (${(c - 1) * 100 + 1}–${c * 100})</option>`).join("")}
          </select>
          ${isWords ? `
            <select id="core-tag" class="select-input">
              <option value="all" ${state.coreTag === "all" ? "selected" : ""}>All Word Types</option>
              <option value="new" ${state.coreTag === "new" ? "selected" : ""}>New Words (learn first)</option>
              <option value="false_friend" ${state.coreTag === "false_friend" ? "selected" : ""}>False Friends (watch out)</option>
              <option value="cognate" ${state.coreTag === "cognate" ? "selected" : ""}>Easy Matches (like RO)</option>
            </select>
          ` : `
            <select id="core-tag" class="select-input">
              <option value="all" ${state.coreTag === "all" ? "selected" : ""}>All Categories (2,500)</option>
              <option value="corpus_spoken" ${state.coreTag === "corpus_spoken" ? "selected" : ""}>Spoken Corpus (1–2000)</option>
              <option value="everyday_portugal" ${state.coreTag === "everyday_portugal" ? "selected" : ""}>Everyday Portugal (2001–2500)</option>
              <optgroup label="Everyday Portugal Domains (2001–2500)">
                ${CORE_SENTENCE_DOMAINS.map(([val, lbl]) => `<option value="${val}" ${state.coreTag === val ? "selected" : ""}>${esc(lbl)}</option>`).join("")}
              </optgroup>
            </select>
          `}
          <input id="core-search" class="search-input" type="search" placeholder="Search Portuguese, Romanian, English..." value="${esc(state.coreSearch)}" />
        </div>
      </details>

      ${state.coreChapter > 0 ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          <button class="btn btn-sm btn-soft" data-track="${esc(ptSet.chapters[chIdx].file)}" data-ttitle="${esc(ptSet.title + " · " + ptSet.chapters[chIdx].label)}">▶ Listen Chapter ${String(state.coreChapter).padStart(2, "0")} (PT Only)</button>
          <button class="btn btn-sm btn-soft" data-track="${esc(roSet.chapters[chIdx].file)}" data-ttitle="${esc(roSet.title + " · " + roSet.chapters[chIdx].label)}">▶ Listen Chapter ${String(state.coreChapter).padStart(2, "0")} (RO → PT)</button>
        </div>
      ` : ""}

      <div id="core-table-wrap"></div>
    `;

    root.querySelectorAll("[data-root-nav]").forEach((b) => {
      b.onclick = () => {
        const dest = b.dataset.rootNav;
        if (dest !== mode) {
          state.coreTag = "all";
          state.corePage = 1;
          navigate(dest);
        }
      };
    });

    function paintCoreTable() {
      const filteredRows = getFilteredCoreRows();
      const tp = Math.max(1, Math.ceil(filteredRows.length / PER_PAGE));
      if (state.corePage > tp) state.corePage = 1;
      const pRows = filteredRows.slice((state.corePage - 1) * PER_PAGE, state.corePage * PER_PAGE);
      const cp = document.getElementById("core-count-pill");
      if (cp) cp.textContent = `${filteredRows.length} matches`;
      const wrap = document.getElementById("core-table-wrap");
      if (!wrap) return;
      wrap.innerHTML = `
        <div class="table-wrap cards-on-mobile"><table class="data-table">
          <thead>
            ${isWords
              ? `<tr><th>#</th><th>Portuguese (pt-PT)</th><th>Type</th><th>Romanian</th><th>English</th><th>Tag</th></tr>`
              : `<tr><th>#</th><th>European Portuguese (pt-PT)</th><th>Romanian</th><th>English</th><th>Topic</th><th>Ch</th></tr>`}
          </thead>
          <tbody>
            ${pRows.length ? pRows.map((r) => isWords
              ? `<tr><td data-label="#">${r[0]}</td><td class="cell-hero" data-label="Portuguese"><strong style="color:var(--text)">${esc(r[2])}</strong></td><td data-label="Type">${esc(r[3])}</td><td data-label="RO" style="color:var(--lake)">${esc(r[4])}</td><td data-label="EN">${esc(r[5])}</td><td data-label="Tag"><span class="pill ${r[6] === "false_friend" ? "pill-danger" : r[6] === "new" ? "pill-lemon" : "pill-success"}">${esc(r[6])}</span></td></tr>`
              : `<tr><td data-label="#">${r[0]}</td><td class="cell-hero" data-label="Portuguese"><strong style="color:var(--text)">${esc(r[2])}</strong></td><td data-label="RO" style="color:var(--lake)">${esc(r[3])}</td><td data-label="EN">${esc(r[4])}</td><td data-label="Topic"><span class="pill ${r[5] === "corpus_spoken" ? "pill-accent" : "pill-lemon"}">${esc(CORE_DOMAIN_LABELS[r[5]] || r[5])}</span></td><td data-label="Chapter" style="white-space:nowrap">Ch ${String(r[1]).padStart(2, "0")}</td></tr>`
            ).join("") : `<tr><td colspan="6" class="cell-empty" style="text-align:center;color:var(--text-muted);padding:18px">No matches found.</td></tr>`}
          </tbody>
        </table></div>
        <div class="pager">
          <button class="btn btn-sm" id="core-prev" ${state.corePage <= 1 ? "disabled" : ""}>← Prev</button>
          <span style="font-size:13.5px;color:var(--text-muted)">Page ${state.corePage} of ${tp}</span>
          <button class="btn btn-sm" id="core-next" ${state.corePage >= tp ? "disabled" : ""}>Next →</button>
        </div>
      `;
      const pr = document.getElementById("core-prev");
      if (pr) pr.onclick = () => { if (state.corePage > 1) { state.corePage -= 1; paintCoreTable(); } };
      const nx = document.getElementById("core-next");
      if (nx) nx.onclick = () => { if (state.corePage < tp) { state.corePage += 1; paintCoreTable(); } };
    }

    const cc = document.getElementById("core-ch");
    if (cc) cc.onchange = (e) => {
      state.coreChapter = parseInt(e.target.value, 10);
      state.corePage = 1;
      if (state.coreChapter !== 0 && state.coreTag !== "all") {
        const hasMatch = !isWords
          ? core.sentences.some((r) => r[1] === state.coreChapter && matchesCoreSentenceTag(r[5], state.coreTag))
          : core.words.some((r) => r[1] === state.coreChapter && r[6] === state.coreTag);
        if (!hasMatch) state.coreTag = "all";
      }
      renderCurrent();
    };
    const ct = document.getElementById("core-tag");
    if (ct) ct.onchange = (e) => {
      state.coreTag = e.target.value;
      state.corePage = 1;
      if (state.coreChapter !== 0 && state.coreTag !== "all") {
        if (!isWords) {
          state.coreChapter = 0;
          renderCurrent();
          return;
        }
        const hasMatch = core.words.some((r) => r[1] === state.coreChapter && r[6] === state.coreTag);
        if (!hasMatch) {
          state.coreChapter = 0;
          renderCurrent();
          return;
        }
      }
      paintCoreTable();
    };
    const cs = document.getElementById("core-search");
    if (cs) cs.oninput = (e) => { state.coreSearch = e.target.value; state.corePage = 1; paintCoreTable(); };
    bindAudioButtons(root);
    paintCoreTable();
  }

  function renderListening(root) {
    const core = HUB.core;
    const activeAudioSet = core.audio_sets.find((a) => a.id === state.coreAudioSet) || core.audio_sets[0];
    const packGroups = [
      { title: "Lisbon Sounds & Compression Loops", sub: "Pack 1 · 5 new sounds & 20 fast lines", tracks: (HUB.pack1 && HUB.pack1.audio_tracks) || [] },
      { title: "My 10 Personal Stories (Batches 1 & 2)", sub: "Pack 2 · 600 personal lines in 5 walk/shadow modes", tracks: (HUB.pack2 && HUB.pack2.audio_tracks) || [] },
      { title: "Verbs & Everyday Pattern Loops", sub: "Pack 3 · 200 verbs, 15 core tenses & grammar", tracks: (HUB.pack3 && HUB.pack3.audio_tracks) || [] },
      { title: "RO ↔ PT Traps & Memory Loops", sub: "Pack 4 · False friends, 120 tricks & Brazil traps", tracks: (HUB.pack4 && HUB.pack4.audio_tracks) || [] },
      { title: "Numbers, Euro Prices & Time Loops", sub: "Pack 5 · 300 sequential entries (1.0×, 1.25×, RO→PT)", tracks: (HUB.pack5 && HUB.pack5.audio_tracks) || [] },
    ];
    const totalPackTracks = packGroups.reduce((sum, g) => sum + g.tracks.length, 0);
    const totalCoreChapters = core.audio_sets.reduce((sum, s) => sum + (s.chapters ? s.chapters.length : 0), 0);

    root.innerHTML = `
      ${renderCategoryHero("listening", `All ${totalCoreChapters + totalPackTracks} European Portuguese listening tracks in one place — continuous 25-chapter playlists and hands-free walk loops.`)}

      <div class="tabs">
        <button class="tab-btn ${state.listeningTab === "core" ? "active" : ""}" data-ltab="core">Core 2,500 Playlists (${totalCoreChapters})</button>
        <button class="tab-btn ${state.listeningTab === "packs" ? "active" : ""}" data-ltab="packs">Story &amp; Drill Loops (${totalPackTracks})</button>
      </div>

      ${state.listeningTab === "core" ? `
        <div class="toolbar">
          ${core.audio_sets.map((s) => `<button class="tab-btn ${state.coreAudioSet === s.id ? "active" : ""}" data-aset="${esc(s.id)}">${esc(s.title.replace("Top 2,500 ", ""))}</button>`).join("")}
        </div>
        <div class="card">
          <div class="track-card track-card-featured">
            <div class="track-info">
              <div class="track-title">Continuous 25-Chapter Playlist — ${esc(activeAudioSet.title)}</div>
              <div class="track-meta">Plays all 25 chapters back-to-back automatically with ⏮ / ⏭ controls</div>
            </div>
            <button class="btn btn-primary btn-sm" id="btn-play-all-chapters">▶ Play All 25 Chapters</button>
          </div>
          <div class="grid-3" style="margin-top:14px">
            ${activeAudioSet.chapters.map((c, cIdx) => `
              <div class="track-card" style="margin-bottom:0">
                <div class="track-info"><div class="track-title">${esc(c.label)}</div></div>
                <button class="play-btn" data-ch-idx="${cIdx}" title="Play from ${esc(c.label)} (Auto-Next)" aria-label="Play ${esc(c.label)}">▶</button>
              </div>
            `).join("")}
          </div>
        </div>
      ` : `
        <div class="grid-2">
          ${packGroups.map((g) => `
            <div class="card">
              <h2 class="card-title">${esc(g.title)}</h2>
              <p class="card-sub">${esc(g.sub)}</p>
              ${g.tracks.map((t) => `
                <div class="track-card">
                  <div class="track-info">
                    <div class="track-title">${esc(t.mode || t.title)}</div>
                    ${t.mode ? `<div class="track-meta">${esc(t.title)}</div>` : `<div class="track-meta">Lisbon Voice · pt-PT</div>`}
                  </div>
                  <button class="play-btn" data-track="${esc(t.file)}" data-ttitle="${esc(t.title)}" aria-label="Play ${esc(t.title)}">▶</button>
                </div>
              `).join("")}
            </div>
          `).join("")}
        </div>
      `}
    `;

    root.querySelectorAll("[data-ltab]").forEach((b) => {
      b.onclick = () => { state.listeningTab = b.dataset.ltab; renderCurrent(); };
    });
    root.querySelectorAll("[data-aset]").forEach((b) => {
      b.onclick = () => { state.coreAudioSet = b.dataset.aset; renderCurrent(); };
    });
    const pac = document.getElementById("btn-play-all-chapters");
    if (pac) pac.onclick = () => playChapterPlaylist(activeAudioSet, 0);
    root.querySelectorAll("[data-ch-idx]").forEach((b) => {
      b.onclick = () => playChapterPlaylist(activeAudioSet, parseInt(b.dataset.chIdx, 10) || 0);
    });
    bindAudioButtons(root);
  }

  // ===== VIEW: BUILT-IN 2,511-CARD FSRS FLASHCARDS ENGINE =====
  const FC_DECK_DEFS = [
    { id: "01_sounds", title: "01 · Week-1 Sound Trainer", sub: "75 Minimal Pairs + 20 Lisbon Compression Lines" },
    { id: "02_islands_b1", title: "02 · Language Islands · Batch 1 Core", sub: "300 core daily-life, Lisbon, & travel sentences" },
    { id: "02_islands_b2", title: "02 · Language Islands · Batch 2 Identity", sub: "300 AI, marketing, music, design, outdoor & 3 mini-speeches" },
    { id: "02_islands_qa", title: "02 · Q&A Direct Reflex", sub: "32 direct Lisbon question → instant answer reflex cards" },
    { id: "03_verbs_200", title: "03 · Top 200 Verbs (A1–B1)", sub: "800 everyday European Portuguese verb sentences" },
    { id: "03_verbs_core15", title: "03 · 15 Core Verbs All Tenses", sub: "120 master conjugation sentences across 8 tenses" },
    { id: "04_grammar", title: "04 · Unlabeled Grammar (A1–B2)", sub: "400 intuition-first grammar pattern sentences" },
    { id: "05_shield", title: "05 · False Friends & Mnemonic Shield", sub: "24 False Friends + 120 Campayo Mnemonics + 20 PT-vs-BR Traps" },
    { id: "06_numbers", title: "06 · Numbers, Prices, Time & Dates", sub: "300 sequential 0–100M, euro prices & Lisbon clock times" },
  ];

  let cachedFlashcards = null;
  function buildAllFlashcards() {
    if (cachedFlashcards) return cachedFlashcards;
    const cards = [];

    const p1 = HUB.pack1 || {};
    (p1.minimal_pairs || []).forEach((m) => {
      cards.push({
        id: m.id,
        deck: "01_sounds",
        kind: "minimal_pair",
        badge: `Pack 1 · Day ${m.day} · ${m.sound_group}`,
        word_a: m.word_a,
        meaning_a: `${m.ro_a} / ${m.en_a}`,
        clip_a: m.clip_a,
        word_b: m.word_b,
        meaning_b: `${m.ro_b} / ${m.en_b}`,
        clip_b: m.clip_b,
        note: m.note,
      });
    });
    (p1.tongue_twisters || []).forEach((t) => {
      cards.push({
        id: t.id,
        deck: "01_sounds",
        kind: "spoken",
        badge: `Pack 1 · Lisbon Compression #${t.index}`,
        cue_ro: t.romanian,
        cue_en: t.english,
        pt: t.pt_pt,
        clip: t.clip,
        note: `Ear Hint: ${t.ro_ear_hint} — ${t.note}`,
      });
    });

    const p2 = HUB.pack2 || {};
    (p2.sentences || []).forEach((s) => {
      cards.push({
        id: s.id,
        deck: s.batch === 1 ? "02_islands_b1" : "02_islands_b2",
        kind: "spoken",
        badge: `Island ${String(s.island_num).padStart(2, "0")} · ${s.block}`,
        cue_ro: s.romanian,
        cue_en: s.english,
        pt: s.pt_pt,
        clip: s.clip,
        note: "",
      });
    });
    (p2.qa_reflex_pairs || []).forEach((qa) => {
      cards.push({
        id: `p2_${qa.qa_id}`,
        deck: "02_islands_qa",
        kind: "qa_reflex",
        badge: `Q&A Reflex · Island ${String(qa.island_num).padStart(2, "0")}`,
        pt_q: qa.pt_q,
        clip_q: qa.clip_q,
        pt_a: qa.pt_a,
        clip_a: qa.clip_a,
        ro_a: qa.ro_a,
        en_a: qa.en_a,
      });
    });

    const p3 = HUB.pack3 || {};
    (p3.verb_sentences || []).forEach((v) => {
      cards.push({
        id: v.id,
        deck: "03_verbs_200",
        kind: "spoken",
        badge: `Top 200 Verbs · ${v.level} · ${v.verb}`,
        cue_ro: v.romanian,
        cue_en: v.english,
        pt: v.pt_pt,
        clip: v.clip,
        note: `${v.verb} (${v.ro_inf})`,
      });
    });
    (p3.core15_sentences || []).forEach((c) => {
      cards.push({
        id: c.id,
        deck: "03_verbs_core15",
        kind: "spoken",
        badge: `Core 15 · ${c.verb} · ${c.tense_label}`,
        cue_ro: c.romanian,
        cue_en: c.english,
        pt: c.pt_pt,
        clip: c.clip,
        note: `Target form: ${c.form_highlight}`,
      });
    });
    (p3.grammar_sentences || []).forEach((g) => {
      cards.push({
        id: g.id,
        deck: "04_grammar",
        kind: "spoken",
        badge: `Unlabeled Grammar · ${g.level} · Set ${g.set_num}`,
        cue_ro: g.romanian,
        cue_en: g.english,
        pt: g.pt_pt,
        clip: g.clip,
        note: g.hidden_hint || "",
      });
    });

    const p4 = HUB.pack4 || {};
    (p4.false_friends || []).forEach((ff) => {
      cards.push({
        id: ff.id,
        deck: "05_shield",
        kind: "shield",
        badge: `False Friend #${ff.index}`,
        cue_ro: ff.actual_ro,
        cue_en: ff.actual_en,
        trap: `Trap: ${ff.trap} (Target concept ≠ false twin: ${ff.correct_pt})`,
        pt: ff.pt_pt,
        example_pt: ff.example_pt,
        clip: ff.clip,
        note: ff.mnemonic,
      });
    });
    (p4.non_cognates || []).forEach((nc) => {
      cards.push({
        id: nc.id,
        deck: "05_shield",
        kind: "shield",
        badge: `Campayo Shield · ${nc.category}`,
        cue_ro: nc.romanian,
        cue_en: nc.english,
        trap: "",
        pt: nc.pt_pt,
        example_pt: nc.example_pt,
        clip: nc.clip,
        note: `${nc.sound_anchor} — ${nc.mnemonic}`,
      });
    });
    (p4.pt_vs_br || []).forEach((br) => {
      cards.push({
        id: br.id,
        deck: "05_shield",
        kind: "shield",
        badge: `Portugal Lock · ${br.category}`,
        cue_ro: br.meaning,
        cue_en: `Say Portugal word (NOT Brazilian "${br.pt_br_trap}")`,
        trap: `Avoid Brazilian trap: ${br.pt_br_trap}`,
        pt: br.pt_pt,
        example_pt: br.example_pt,
        clip: br.clip,
        note: `Strictly Portugal: ${br.pt_pt}`,
      });
    });

    const p5 = HUB.pack5 || {};
    (p5.entries || []).forEach((n) => {
      cards.push({
        id: n.id,
        deck: "06_numbers",
        kind: "spoken",
        badge: `Numbers & Time · ${n.category} (${n.cue})`,
        cue_ro: n.romanian,
        cue_en: `${n.english} [${n.cue}]`,
        pt: n.pt_pt,
        clip: n.clip,
        note: n.note || "",
      });
    });

    cachedFlashcards = cards;
    return cards;
  }

  function loadFsrsStore() {
    try {
      const raw = localStorage.getItem(FSRS_STORE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") {
        return {
          cards: parsed.cards && typeof parsed.cards === "object" ? parsed.cards : {},
          settings: {
            dailyNew: parseInt(parsed.settings && parsed.settings.dailyNew, 10) || 20,
            retention: parseFloat(parsed.settings && parsed.settings.retention) || 0.9,
            autoPlay: parsed.settings && parsed.settings.autoPlay !== undefined ? !!parsed.settings.autoPlay : true,
          },
          stats: parsed.stats && typeof parsed.stats === "object" ? parsed.stats : {},
        };
      }
    } catch (e) {}
    return { cards: {}, settings: { dailyNew: 20, retention: 0.9, autoPlay: true }, stats: {} };
  }

  function saveFsrsStore(store) {
    try {
      localStorage.setItem(FSRS_STORE_KEY, JSON.stringify(store));
    } catch (e) {}
  }

  let fcSession = {
    deckId: "all",
    currentCard: null,
    revealed: false,
    queueInfo: null,
  };

  function getDeckQueueStats(allCards, store, deckId, extraNew) {
    const now = Date.now();
    const tk = todayKey();
    const dayStat = store.stats[tk] || { newCount: 0, reviewCount: 0 };
    const newBudget = Math.max(0, store.settings.dailyNew + (extraNew || 0) - (dayStat.newCount || 0));

    const pool = deckId === "all" ? allCards : allCards.filter((c) => c.deck === deckId);
    const dueLearning = [];
    const dueReview = [];
    const newPool = [];
    let mastered = 0;

    for (const c of pool) {
      const st = store.cards[c.id];
      if (!st || st.state === 0) {
        newPool.push(c);
      } else {
        if (st.state === 2 && (st.intervalDays || 0) >= 7) mastered += 1;
        if (st.due <= now) {
          if (st.state === 1 || st.state === 3) dueLearning.push({ card: c, due: st.due });
          else dueReview.push({ card: c, due: st.due });
        }
      }
    }

    dueLearning.sort((a, b) => a.due - b.due);
    dueReview.sort((a, b) => a.due - b.due);

    const allowedNew = newPool.slice(0, newBudget);
    const ordered = [
      ...dueLearning.map((x) => x.card),
      ...dueReview.map((x) => x.card),
      ...allowedNew,
    ];

    return {
      total: pool.length,
      dueLearningCount: dueLearning.length,
      dueReviewCount: dueReview.length,
      dueCount: dueLearning.length + dueReview.length,
      unseenTotal: newPool.length,
      newTodayCount: allowedNew.length,
      masteredCount: mastered,
      orderedQueue: ordered,
      newBudget,
      reviewedToday: dayStat.reviewCount || 0,
      learnedToday: dayStat.newCount || 0,
    };
  }

  function renderFlashcards(root) {
    const FSRS = window.PT_FSRS;
    const allCards = buildAllFlashcards();
    const store = loadFsrsStore();
    const tk = todayKey();

    if (state.fcMode === "study" && FSRS) {
      const qStats = getDeckQueueStats(allCards, store, state.fcDeck, state.fcExtraNew);
      const activeDeckMeta =
        state.fcDeck === "all"
          ? { title: "All 2,511 Cards (Recommended Order)" }
          : FC_DECK_DEFS.find((d) => d.id === state.fcDeck) || { title: "Flashcards" };
      const card = qStats.orderedQueue[0] || null;
      fcSession.deckId = state.fcDeck;
      fcSession.currentCard = card;

      if (!card) {
        fcSession.revealed = false;
        root.innerHTML = `
          <div class="page-header">
            <div class="page-eyebrow">Built-In FSRS Flashcards · Sync-Free Offline Mode</div>
            <h1 class="page-title">${esc(activeDeckMeta.title)}</h1>
          </div>
          <div class="arena-card">
            <div class="pill pill-success">✓ Today's Queue Complete!</div>
            <h2 class="arena-cue" style="margin-top:14px">You finished all due cards in this deck!</h2>
            <p class="arena-sub">
              Reviewed today: <strong>${qStats.reviewedToday}</strong> · New learned today: <strong>${qStats.learnedToday}</strong> · Still unseen in deck: <strong>${qStats.unseenTotal}</strong>
            </p>
            <div class="arena-actions">
              <button class="btn btn-primary" id="fc-back-decks">← Back to All Decks</button>
              ${qStats.unseenTotal > 0 ? `<button class="btn btn-soft" id="fc-more-new">+10 Extra New Cards</button>` : ""}
            </div>
          </div>
        `;
        document.getElementById("fc-back-decks").onclick = () => {
          state.fcMode = "overview";
          renderCurrent();
        };
        const mn = document.getElementById("fc-more-new");
        if (mn) {
          mn.onclick = () => {
            state.fcExtraNew += 10;
            fcSession.revealed = false;
            renderCurrent();
          };
        }
        return;
      }

      const cardState = store.cards[card.id] || FSRS.createCard(Date.now());
      const previews = FSRS.previewIntervals(cardState, Date.now(), store.settings.retention);
      const rev = !!fcSession.revealed;
      const doneSession = qStats.reviewedToday + qStats.learnedToday;
      const totalSession = doneSession + qStats.orderedQueue.length;
      const pctSession = totalSession > 0 ? Math.min(100, Math.round((doneSession / totalSession) * 100)) : 0;

      let frontHtml = "";
      let backHtml = "";
      if (card.kind === "minimal_pair") {
        frontHtml = `
          <div class="arena-cue" style="font-size:21px">Listen &amp; Speak Both Sounds Aloud</div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin:14px 0">
            <button class="play-btn play-btn-lg" id="fc-mp-a">▶ Sound A (Lisbon)</button>
            <button class="play-btn play-btn-lg" id="fc-mp-b">▶ Sound B (Lisbon)</button>
          </div>
          <div class="arena-prompt-hint">Distinguish which is which out loud before revealing</div>
        `;
        backHtml = `
          <div class="mp-pair-row" style="text-align:left;margin-top:10px">
            <div class="mp-side">
              <div><div class="mp-word">${esc(card.word_a)}</div><div class="mp-meaning">${esc(card.meaning_a)}</div></div>
              <button class="play-btn" id="fc-ans-a">▶</button>
            </div>
            <div class="mp-side">
              <div><div class="mp-word">${esc(card.word_b)}</div><div class="mp-meaning">${esc(card.meaning_b)}</div></div>
              <button class="play-btn" id="fc-ans-b">▶</button>
            </div>
          </div>
          ${card.note ? `<div class="sentence-note" style="text-align:left">${esc(card.note)}</div>` : ""}
        `;
      } else if (card.kind === "qa_reflex") {
        frontHtml = `
          <div class="arena-cue" style="color:var(--accent)">${esc(card.pt_q)}</div>
          <div class="arena-sub">Answer directly OUT LOUD in European Portuguese</div>
          <button class="play-btn play-btn-lg" id="fc-play-front">▶ Replay Question (Lisbon)</button>
        `;
        backHtml = `
          <div class="arena-pt">${esc(card.pt_a)}</div>
          <button class="play-btn play-btn-lg" id="fc-play-back">▶ Replay Lisbon Answer</button>
          <div class="sentence-note" style="margin-top:12px;text-align:left"><strong>RO:</strong> ${esc(card.ro_a)}<br><strong>EN:</strong> ${esc(card.en_a)}</div>
        `;
      } else if (card.kind === "shield") {
        frontHtml = `
          <div class="arena-cue">${esc(card.cue_ro)}</div>
          <div class="arena-sub">${esc(card.cue_en)}</div>
          ${card.trap ? `<div class="trap-banner">⚠️ ${esc(card.trap)}</div>` : ""}
          <div class="arena-prompt-hint">Say the exact Portugal (pt-PT) word &amp; sentence aloud before revealing</div>
        `;
        backHtml = `
          <div class="arena-pt">${esc(card.pt)}</div>
          <div style="font-size:16px;font-weight:600;margin-bottom:12px">${esc(card.example_pt)}</div>
          <button class="play-btn play-btn-lg" id="fc-play-back">▶ Replay Lisbon Audio</button>
          ${card.note ? `<div class="mnemonic-box" style="text-align:left;margin-top:12px">${esc(card.note)}</div>` : ""}
        `;
      } else {
        frontHtml = `
          <div class="arena-cue">${esc(card.cue_ro)}</div>
          <div class="arena-sub">${esc(card.cue_en)}</div>
          <div class="arena-prompt-hint">Speak the European Portuguese (pt-PT) line OUT LOUD — tap card or button to reveal</div>
        `;
        backHtml = `
          <div class="arena-pt">${esc(card.pt)}</div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
            <button class="play-btn play-btn-lg" id="fc-play-back">▶ Replay 1.0×</button>
            <button class="play-btn play-btn-lg" id="fc-play-slow">0.85× Slow</button>
          </div>
          ${card.note ? `<div class="sentence-note" style="margin-top:12px;text-align:left">${esc(card.note)}</div>` : ""}
        `;
      }

      root.innerHTML = `
        <div class="fc-study-bar">
          <button class="btn btn-sm" id="fc-back-decks">← All Decks</button>
          <div class="pill pill-accent">${esc(activeDeckMeta.title)}</div>
          <div class="fc-study-counts">
            <span style="color:var(--accent)">${qStats.newTodayCount} new</span> ·
            <span style="color:var(--lake)">${qStats.dueLearningCount} learn</span> ·
            <span style="color:var(--success)">${qStats.dueReviewCount} due</span>
          </div>
        </div>
        <div class="fc-study-progress" role="progressbar" aria-valuenow="${pctSession}" aria-valuemin="0" aria-valuemax="100" aria-label="Flashcard session progress">
          <div class="fc-study-progress-fill" style="width:${pctSession}%"></div>
        </div>

        <div class="arena-card ${!rev ? "tap-to-reveal" : ""}" id="fc-arena-card">
          <div class="arena-progress">${["New", "Learning", "Review", "Relearning"][cardState.state] || "New"} · Reps: ${cardState.reps} · ${qStats.orderedQueue.length} left today</div>
          <div class="pill pill-lemon" style="margin-bottom:10px">${esc(card.badge)}</div>
          ${frontHtml}
          ${!rev ? `
            <div class="arena-actions">
              <button class="btn btn-primary arena-reveal-btn" id="fc-show-answer">Show Answer &amp; Hear Audio</button>
            </div>
          ` : `
            <div class="arena-answer">
              ${backHtml}
              <div class="fc-rating-grid">
                <button class="fc-rate-btn again" data-rate="1"><span>1 · Again</span><span class="fc-rate-ivl">${esc(previews[1])}</span></button>
                <button class="fc-rate-btn hard" data-rate="2"><span>2 · Hard</span><span class="fc-rate-ivl">${esc(previews[2])}</span></button>
                <button class="fc-rate-btn good" data-rate="3"><span>3 · Good</span><span class="fc-rate-ivl">${esc(previews[3])}</span></button>
                <button class="fc-rate-btn easy" data-rate="4"><span>4 · Easy</span><span class="fc-rate-ivl">${esc(previews[4])}</span></button>
              </div>
            </div>
          `}
        </div>
        <div class="kbd-hint">Shortcuts: <kbd>Space</kbd> Reveal · <kbd>1</kbd>–<kbd>4</kbd> Rate · <kbd>R</kbd> Replay Audio</div>
      `;

      document.getElementById("fc-back-decks").onclick = () => {
        state.fcMode = "overview";
        fcSession.revealed = false;
        renderCurrent();
      };

      const bindPlay = (id, clipSrc, speedOv) => {
        const el = document.getElementById(id);
        if (el && clipSrc) el.onclick = (ev) => { if (ev && ev.stopPropagation) ev.stopPropagation(); playClip(clipSrc, el, speedOv || state.clipSpeed); };
      };
      bindPlay("fc-mp-a", card.clip_a);
      bindPlay("fc-mp-b", card.clip_b);
      bindPlay("fc-ans-a", card.clip_a);
      bindPlay("fc-ans-b", card.clip_b);
      bindPlay("fc-play-front", card.clip_q);
      bindPlay("fc-play-back", card.kind === "qa_reflex" ? card.clip_a : card.clip);
      bindPlay("fc-play-slow", card.kind === "qa_reflex" ? card.clip_a : card.clip, 0.85);

      const revealNow = () => {
        fcSession.revealed = true;
        renderCurrent();
        if (store.settings.autoPlay) {
          const clip = card.kind === "qa_reflex" ? card.clip_a : card.kind === "minimal_pair" ? card.clip_a : card.clip;
          if (clip) playClip(clip, document.getElementById("fc-play-back") || document.getElementById("fc-ans-a"));
        }
      };

      const sa = document.getElementById("fc-show-answer");
      if (sa) {
        sa.onclick = (ev) => {
          if (ev && ev.stopPropagation) ev.stopPropagation();
          revealNow();
        };
      }
      const arenaCardEl = document.getElementById("fc-arena-card");
      if (arenaCardEl && !rev) {
        arenaCardEl.onclick = (ev) => {
          if (ev && ev.target && ev.target.closest && ev.target.closest("button, a, input, select")) return;
          revealNow();
        };
      }

      root.querySelectorAll("[data-rate]").forEach((btn) => {
        btn.onclick = () => {
          const rating = parseInt(btn.dataset.rate, 10) || 3;
          const nowMs = Date.now();
          const prev = store.cards[card.id] || FSRS.createCard(nowMs);
          const wasNew = prev.state === 0;
          const updated = FSRS.reviewCard(prev, rating, nowMs, store.settings.retention);
          store.cards[card.id] = updated;
          store.stats[tk] = store.stats[tk] || { newCount: 0, reviewCount: 0 };
          if (wasNew) store.stats[tk].newCount = (store.stats[tk].newCount || 0) + 1;
          else store.stats[tk].reviewCount = (store.stats[tk].reviewCount || 0) + 1;
          saveFsrsStore(store);

          fcSession.revealed = false;
          renderCurrent();
          if (store.settings.autoPlay) {
            const nextStats = getDeckQueueStats(allCards, store, state.fcDeck, state.fcExtraNew);
            const nxt = nextStats.orderedQueue[0];
            if (nxt && nxt.kind === "qa_reflex" && nxt.clip_q) playClip(nxt.clip_q);
          }
        };
      });
      return;
    }

    // Flashcards Overview Mode
    const totalStats = getDeckQueueStats(allCards, store, "all", state.fcExtraNew);
    const recommendedDeck =
      FC_DECK_DEFS.find((d) => getDeckQueueStats(allCards, store, d.id, state.fcExtraNew).orderedQueue.length > 0)?.id ||
      "all";

    root.innerHTML = `
      ${renderCategoryHero("flashcards", "All 2,511 cards with native Lisbon audio and automatic smart review scheduling — works offline on phone and computer.")}

      <div class="fc-stats-strip">
        <div class="fc-stat-box stat-due"><div class="fc-stat-num">${totalStats.dueCount}</div><div class="fc-stat-lbl">Due Now</div></div>
        <div class="fc-stat-box"><div class="fc-stat-num">${totalStats.newTodayCount}</div><div class="fc-stat-lbl">New Ready Today</div></div>
        <div class="fc-stat-box"><div class="fc-stat-num">${totalStats.reviewedToday + totalStats.learnedToday}</div><div class="fc-stat-lbl">Studied Today</div></div>
        <div class="fc-stat-box stat-mastered"><div class="fc-stat-num">${totalStats.masteredCount} / ${allCards.length}</div><div class="fc-stat-lbl">Mastered (≥7d)</div></div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div>
            <h2 class="card-title" style="margin:0">Today's Smart Study Queue</h2>
            <div style="font-size:13.5px;color:var(--text-muted)">Say every European Portuguese answer <strong>OUT LOUD</strong> before tapping Show Answer.</div>
          </div>
          <button class="btn btn-primary" id="fc-start-recommended">▶ Study Next Cards (${totalStats.orderedQueue.length})</button>
        </div>
      </div>

      <details class="fold-card fold-compact">
        <summary class="fold-summary">
          <div class="fold-summary-main">
            <span class="fold-summary-title" style="font-size:15.5px">Study Settings &amp; Progress Backup</span>
            <span class="fold-summary-sub">${store.settings.dailyNew} new/day · Target ${Math.round(store.settings.retention * 100)}% recall · Auto-play ${store.settings.autoPlay ? "ON" : "OFF"}</span>
          </div>
          <span class="fold-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div class="fold-body">
          <div class="fc-settings-row">
            <label class="fc-setting-item">New/day:
              <select id="fc-set-new" class="select-input" style="min-width:84px;min-height:38px">
                ${[10, 20, 30, 50].map((v) => `<option value="${v}" ${store.settings.dailyNew === v ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </label>
            <label class="fc-setting-item">Retention:
              <select id="fc-set-ret" class="select-input" style="min-width:96px;min-height:38px">
                ${[0.85, 0.9, 0.95].map((r) => `<option value="${r}" ${Math.abs(store.settings.retention - r) < 0.01 ? "selected" : ""}>${r.toFixed(2)}</option>`).join("")}
              </select>
            </label>
            <label class="fc-setting-item" style="cursor:pointer">
              <input type="checkbox" id="fc-set-autoplay" ${store.settings.autoPlay ? "checked" : ""} /> Auto-play Lisbon audio
            </label>
            <div style="display:flex;gap:7px;flex-wrap:wrap;margin-left:auto">
              <button class="btn btn-sm" id="fc-export-btn" title="Download backup JSON of your FSRS progress">⬇ Export Backup</button>
              <button class="btn btn-sm" id="fc-import-btn" title="Restore FSRS progress from JSON backup">⬆ Restore Backup</button>
              <input type="file" id="fc-import-file" accept=".json,application/json" style="display:none" />
            </div>
          </div>
        </div>
      </details>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <h2 class="card-title" style="margin:0">All 9 Subdecks (2,511 Cards Total)</h2>
          <button class="btn btn-sm btn-soft" data-study-deck="all">▶ Study All Combined (${totalStats.orderedQueue.length} today)</button>
        </div>

        ${FC_DECK_DEFS.map((d) => {
          const ds = getDeckQueueStats(allCards, store, d.id, state.fcExtraNew);
          const mPct = ds.total > 0 ? Math.min(100, Math.round((ds.masteredCount / ds.total) * 100)) : 0;
          return `
            <div class="fc-deck-row">
              <div class="fc-deck-info">
                <div class="fc-deck-title">${esc(d.title)}</div>
                <div class="fc-deck-sub">${esc(d.sub)}</div>
                <div class="fc-deck-counts">
                  <span class="pill">${ds.total} cards</span>
                  <span class="pill pill-accent">${ds.newTodayCount} new ready</span>
                  <span class="pill ${ds.dueCount > 0 ? "pill-warm" : ""}">${ds.dueCount} due</span>
                  <span class="pill pill-success">${ds.masteredCount} mastered</span>
                </div>
                <div class="fc-deck-bar">
                  <div class="progress-track progress-track-light"><div class="progress-fill" style="width:${mPct}%"></div></div>
                </div>
              </div>
              <button class="btn btn-sm ${ds.orderedQueue.length > 0 ? "btn-primary" : "btn-soft"}" data-study-deck="${esc(d.id)}">
                ${ds.orderedQueue.length > 0 ? `Study (${ds.orderedQueue.length})` : "Review"}
              </button>
            </div>
          `;
        }).join("")}
      </div>
    `;

    document.getElementById("fc-start-recommended").onclick = () => {
      state.fcDeck = recommendedDeck;
      state.fcMode = "study";
      fcSession.revealed = false;
      renderCurrent();
    };
    root.querySelectorAll("[data-study-deck]").forEach((b) => {
      b.onclick = () => {
        state.fcDeck = b.dataset.studyDeck;
        state.fcMode = "study";
        fcSession.revealed = false;
        renderCurrent();
      };
    });
    document.getElementById("fc-set-new").onchange = (e) => {
      store.settings.dailyNew = parseInt(e.target.value, 10) || 20;
      saveFsrsStore(store);
      renderCurrent();
    };
    document.getElementById("fc-set-ret").onchange = (e) => {
      store.settings.retention = parseFloat(e.target.value) || 0.9;
      saveFsrsStore(store);
      renderCurrent();
    };
    document.getElementById("fc-set-autoplay").onchange = (e) => {
      store.settings.autoPlay = !!e.target.checked;
      saveFsrsStore(store);
    };
    document.getElementById("fc-export-btn").onclick = () => {
      try {
        const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `patrick_ptpt_fsrs_backup_${tk}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (e) {}
    };
    const impBtn = document.getElementById("fc-import-btn");
    const impFile = document.getElementById("fc-import-file");
    if (impBtn && impFile) {
      impBtn.onclick = () => impFile.click();
      impFile.onchange = (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || ""));
            if (parsed && typeof parsed === "object" && parsed.cards && typeof parsed.cards === "object") {
              saveFsrsStore({
                cards: parsed.cards,
                settings: Object.assign({ dailyNew: 20, retention: 0.9, autoPlay: true }, parsed.settings || {}),
                stats: parsed.stats && typeof parsed.stats === "object" ? parsed.stats : {},
              });
              renderCurrent();
            }
          } catch (err) {}
        };
        reader.readAsText(f);
      };
    }
  }

  // ===== VIEW: GUIDES & ANKI (#guides, alias #resources) =====
  function renderGuides(root) {
    const meta = HUB.meta;
    const cloud = isCloudHost();
    root.innerHTML = `
      ${renderCategoryHero("guides", "All 6 full study guides (readable offline), ready-to-import Anki decks with Lisbon audio, vetted Portugal podcasts, and AI practice prompts.")}

      <!-- Two Ways to Run Anki on Mobile & Web -->
      <div class="card" style="border-color:var(--accent)">
        <h2 class="card-title">📱 Use All 2,511 Flashcards on Your Phone &amp; Web (2 Free Ways)</h2>
        <div class="grid-2" style="margin-top:10px">
          <div style="padding:14px;border:1px solid var(--accent-border);border-radius:var(--radius-sm);background:var(--accent-soft)">
            <div style="font-weight:800;font-size:15px;margin-bottom:4px">Option A · Built-In Web Hub Flashcards (Zero Setup)</div>
            <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 10px">All 2,511 cards, Lisbon audio, and FSRS-5 scheduling run natively inside this Hub — works offline in Chrome on Android.</p>
            <button class="btn btn-sm btn-primary" id="res-open-flashcards">🃏 Open Web Flashcards (2,511)</button>
          </div>
          <div style="padding:14px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle)">
            <div style="font-weight:800;font-size:15px;margin-bottom:4px">Option B · Official AnkiWeb + AnkiDroid (Free Android Sync)</div>
            <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 10px">Tap <strong>Sync</strong> in Mac Anki (free AnkiWeb account), then sign into <strong>ankiweb.net</strong> (browser) or free <strong>AnkiDroid</strong> (Google Play) to pull all cards &amp; audio.</p>
            <button class="btn btn-sm btn-soft" data-open-guide="anki_fsrs">📖 Read AnkiWeb + AnkiDroid Guide</button>
          </div>
        </div>
      </div>

      <!-- Anki Decks -->
      <div class="card">
        <h2 class="card-title">⚡ Smart Anki FSRS Flashcard Decks (Embedded Lisbon Audio)</h2>
        <p class="card-sub">Double-click the Master deck on your Mac (or download directly onto Android for AnkiDroid), then turn <strong>FSRS ON</strong> with <strong>Desired Retention = 0.90</strong>.</p>
        ${meta.anki_decks.map((d) => {
          const href = cloud && d.release_url ? d.release_url : d.file;
          return `
            <div class="track-card ${d.recommended ? "track-card-featured" : ""}">
              <div class="track-info">
                <div class="track-title">${d.recommended ? "★ " : ""}${esc(d.title)}</div>
                <div class="track-meta">${esc(d.desc)} · <strong>${d.cards.toLocaleString()} cards</strong>${d.size_mb ? ` · ${d.size_mb} MB` : ""}</div>
              </div>
              <a class="btn btn-sm ${d.recommended ? "btn-primary" : "btn-soft"}" href="${esc(href)}" download="${esc(d.filename)}" ${cloud && d.release_url ? 'target="_blank" rel="noopener noreferrer"' : ""}>⬇ .apkg</a>
            </div>
          `;
        }).join("")}

        <div class="mnemonic-box" style="margin-top:14px">
          <strong>Tip if you don't see the gear icon in Mac Anki:</strong> Click directly on <strong>Patrick pt-PT</strong> → click <strong>Options</strong> at the bottom (or press <code>O</code>) → turn <strong>FSRS ON</strong>, Retention = <strong>0.90</strong> → <strong>Save to All Subdecks</strong>.
        </div>

        <details style="margin-top:12px">
          <summary style="cursor:pointer;font-weight:700;font-size:14px;color:var(--accent)">CSV Spreadsheet Backups (9 files, incl. Top 2,500 Words &amp; Sentences)</summary>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            ${meta.anki_csvs.map((c) => `<a class="btn btn-sm" href="${esc(c.file)}" download>⬇ ${esc(c.label)}</a>`).join("")}
          </div>
        </details>
      </div>

      <!-- Vetted Portugal Resources -->
      <div class="card">
        <h2 class="card-title">🇵🇹 Vetted Strictly-Portugal Immersion Directory</h2>
        <p class="card-sub">Never click random YouTube results marked just "Portuguese"—85%+ are Brazilian. Stick strictly to these Portugal creators:</p>
        <div class="grid-2">
          ${meta.vetted_resources.map((r) => `
            <div style="padding:14px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
                <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" style="font-weight:800;font-size:15px">${esc(r.name)} ↗</a>
                <span class="pill pill-accent">${esc(r.level)}</span>
              </div>
              <div style="font-size:12.5px;color:var(--warm);font-weight:700;margin-bottom:4px">${esc(r.format)}</div>
              <div style="font-size:13.5px;color:var(--text-muted)">${esc(r.use)}</div>
            </div>
          `).join("")}
        </div>
      </div>

      <!-- AI Prompts -->
      <div class="card">
        <h2 class="card-title">🤖 Copy-Ready AI Practice Prompts (Strictly pt-PT)</h2>
        <p class="card-sub">Use these in voice chat or text chat to practice unscripted Lisbon conversation and mine Portugal transcripts.</p>
        ${meta.ai_prompts.map((p, i) => `
          <div style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div><strong>${esc(p.title)}</strong> <span class="pill" style="margin-left:6px">${esc(p.when)}</span></div>
              <button class="btn btn-sm btn-soft" data-copy-prompt="${i}">📋 Copy Prompt</button>
            </div>
            <div class="prompt-pre">${esc(p.prompt)}</div>
          </div>
        `).join("")}
      </div>

      <!-- Built-In System Knowledge & Guides (Offline Reader) -->
      <div class="card">
        <h2 class="card-title">📖 System Knowledge &amp; Guides (Built-In PC &amp; Mobile Reader)</h2>
        <p class="card-sub">Every researched method, SLA framework, Romanian→pt-PT shortcut, routine, and Anki FSRS guide — formatted cleanly right inside the Hub (100% offline).</p>
        <div class="grid-2" id="guides-card-grid">
          ${(HUB.guides || []).map((g) => `
            <div class="guide-card">
              <div><span class="pill pill-accent">${esc(g.badge)}</span></div>
              <h3 class="guide-card-title">${esc(g.title)}</h3>
              <p class="guide-card-summary">${esc(g.summary)}</p>
              <div class="guide-card-actions">
                <button class="btn btn-sm btn-primary" data-open-guide="${esc(g.id)}">📖 Read in Hub</button>
                <a class="btn btn-sm" href="${esc(g.file)}" download="${esc(g.filename)}" title="Download raw Markdown file">⬇ .md</a>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    root.querySelectorAll("[data-open-guide]").forEach((btn) => {
      btn.onclick = () => openGuideModal(btn.dataset.openGuide);
    });
    const rof = document.getElementById("res-open-flashcards");
    if (rof) rof.onclick = () => { state.fcMode = "overview"; navigate("flashcards"); };

    root.querySelectorAll("[data-copy-prompt]").forEach((btn) => {
      btn.onclick = () => {
        const text = meta.ai_prompts[parseInt(btn.dataset.copyPrompt, 10)].prompt;
        const markCopied = () => {
          btn.textContent = "✓ Copied!";
          setTimeout(() => { btn.textContent = "📋 Copy Prompt"; }, 1800);
        };
        const fallbackCopy = () => {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          try { document.execCommand("copy"); } catch (e) {}
          document.body.removeChild(ta);
          markCopied();
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(markCopied).catch(fallbackCopy);
        } else {
          fallbackCopy();
        }
      };
    });
  }

  // ===== Shared Audio Button Binder =====
  function bindAudioButtons(root) {
    root.querySelectorAll("[data-clip]").forEach((btn) => {
      btn.onclick = () => {
        const ov = btn.dataset.speed ? parseFloat(btn.dataset.speed) : null;
        playClip(btn.dataset.clip, btn, ov);
      };
    });
    root.querySelectorAll("[data-track]").forEach((btn) => {
      btn.onclick = () => playTrack(btn.dataset.track, btn.dataset.ttitle);
    });
    root.querySelectorAll(".sentence-pt").forEach((el) => {
      el.onclick = () => el.classList.toggle("unblurred");
    });
  }

  function refocusInput(id, pos) {
    const el = document.getElementById(id);
    if (el) {
      el.focus();
      try { el.setSelectionRange(pos, pos); } catch (e) {}
    }
  }

  // ===== Routing & Living Tree Shell Chrome =====
  const MORE_SHEET_ROUTES = ["words", "sentences", "verbs", "sounds", "bridge", "daily", "numbers", "guides"];
  const ROUTE_META = {
    tree: { stage: "Home", title: "Living Tree" },
    words: { stage: "Root", title: "Base Words" },
    sentences: { stage: "Root", title: "Base Sentences" },
    listening: { stage: "Root", title: "Active Listening" },
    islands: { stage: "Trunk", title: "My Stories" },
    verbs: { stage: "Trunk", title: "Verbs & Patterns" },
    sounds: { stage: "Branch", title: "Lisbon Sounds" },
    bridge: { stage: "Branch", title: "RO ↔ PT & Traps" },
    flashcards: { stage: "Canopy", title: "Smart Cards" },
    daily: { stage: "Canopy", title: "Daily Plan" },
    numbers: { stage: "Canopy", title: "Numbers & Time" },
    guides: { stage: "Canopy", title: "Guides & Anki" },
  };

  let pendingTreeZoomBack = false;

  function openRoomsModal() {
    const mm = document.getElementById("modal-more");
    if (mm) mm.classList.add("open");
    if (document.body) document.body.classList.add("modal-open");
  }

  function navigate(route, opts) {
    const prevRoute = state.route;
    const resolved = resolveRoute(route);
    stopShadowLoop();
    if (prevRoute === "tree" && resolved !== "tree" && window.PT_TREE && window.PT_TREE.unmountTree) {
      window.PT_TREE.unmountTree();
    }
    pendingTreeZoomBack = !!(opts && opts.zoomBack && resolved === "tree" && prevRoute !== "tree");
    state.route = resolved;
    if (window.location.hash !== `#${resolved}`) {
      try { history.replaceState(null, "", `#${resolved}`); } catch (e) {}
    }
    closeModals();
    renderCurrent();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function syncNavHighlight() {
    const isTree = state.route === "tree";
    if (document.body) {
      document.body.classList.toggle("mode-tree", isTree);
      document.body.classList.toggle("mode-branch", !isTree);
    }
    const ambEl = document.getElementById("cat-ambient-bg");
    if (ambEl) {
      const heroMeta = CATEGORY_HERO_META[state.route];
      ambEl.style.backgroundImage = !isTree && heroMeta ? `url("${heroMeta.art}")` : "none";
    }

    document.querySelectorAll("[data-route]").forEach((el) => {
      el.classList.toggle("active", el.dataset.route === state.route);
    });
    const moreBtn = document.getElementById("btn-mobile-more");
    if (moreBtn) {
      moreBtn.classList.toggle("active", MORE_SHEET_ROUTES.includes(state.route));
    }
    const rm = ROUTE_META[state.route] || ROUTE_META.tree;
    const stageEl = document.getElementById("topbar-stage");
    const titleEl = document.getElementById("topbar-title");
    if (stageEl) stageEl.textContent = rm.stage;
    if (titleEl) titleEl.textContent = rm.title;
  }

  function renderCurrent() {
    syncNavHighlight();
    const root = document.getElementById("app-main");
    if (!root) return;
    if (state.route !== "tree" && window.PT_TREE && window.PT_TREE.unmountTree) {
      window.PT_TREE.unmountTree();
    }
    if (state.route === "tree") {
      const zBack = pendingTreeZoomBack;
      pendingTreeZoomBack = false;
      if (window.PT_TREE && window.PT_TREE.renderTreeHome) {
        window.PT_TREE.renderTreeHome(root, {
          progressMap: computeTreeProgress(),
          theme: state.theme,
          zoomBack: zBack,
          onSelectRoute: (r) => navigate(r),
          onOpenMap: openRoomsModal,
          onOpenPhone: openPhoneModal,
          onToggleTheme: toggleTheme,
        });
      }
      return;
    }
    if (state.route === "words") renderCoreDataView(root, "words");
    else if (state.route === "sentences") renderCoreDataView(root, "sentences");
    else if (state.route === "listening") renderListening(root);
    else if (state.route === "islands") renderIslands(root);
    else if (state.route === "verbs") renderVerbs(root);
    else if (state.route === "sounds") renderSounds(root);
    else if (state.route === "bridge") renderShield(root);
    else if (state.route === "flashcards") renderFlashcards(root);
    else if (state.route === "daily") renderDaily(root);
    else if (state.route === "numbers") renderNumbers(root);
    else if (state.route === "guides") renderGuides(root);
  }

  // ===== Theme & Modals =====
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const label = state.theme === "dark" ? "☀️ Sunlit Mode" : "🌙 Moonlit Mode";
    const sBtn = document.getElementById("btn-theme-side");
    const tBtn = document.getElementById("btn-theme-top");
    const treeTBtn = document.getElementById("tree-btn-theme");
    if (sBtn) sBtn.textContent = label;
    if (tBtn) tBtn.textContent = state.theme === "dark" ? "☀️" : "🌙";
    if (treeTBtn) treeTBtn.textContent = state.theme === "dark" ? "☀️" : "🌙";
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", state.theme === "dark" ? "#12130E" : "#3D3B23");
  }

  function toggleTheme() {
    state.theme = state.theme === "dark" ? "light" : "dark";
    persist();
    applyTheme();
  }

  function closeModals() {
    document.getElementById("modal-more").classList.remove("open");
    document.getElementById("modal-phone").classList.remove("open");
    const mr = document.getElementById("modal-reader");
    if (mr) mr.classList.remove("open");
    if (document.body) document.body.classList.remove("modal-open");
  }

  function openGuideModal(guideId) {
    const guides = HUB.guides || [];
    if (!guides.length) return;
    const guide = guides.find((g) => g.id === guideId) || guides[0];
    const modal = document.getElementById("modal-reader");
    const badgeEl = document.getElementById("reader-badge");
    const titleEl = document.getElementById("reader-title");
    const rawLink = document.getElementById("reader-raw-link");
    const navEl = document.getElementById("reader-nav");
    const bodyEl = document.getElementById("reader-body");
    if (!modal || !bodyEl) return;

    if (badgeEl) badgeEl.textContent = guide.badge;
    if (titleEl) titleEl.textContent = guide.title;
    if (rawLink) {
      rawLink.setAttribute("href", guide.file);
      rawLink.setAttribute("download", guide.filename || "");
    }
    if (navEl) {
      navEl.innerHTML = guides
        .map(
          (g) =>
            `<button class="tab-btn ${g.id === guide.id ? "active" : ""}" data-switch-guide="${esc(g.id)}">${esc(g.badge)}</button>`
        )
        .join("");
      navEl.querySelectorAll("[data-switch-guide]").forEach((btn) => {
        btn.onclick = () => openGuideModal(btn.dataset.switchGuide);
      });
    }
    bodyEl.innerHTML = renderMarkdown(guide.markdown);
    bodyEl.scrollTop = 0;
    modal.classList.add("open");
    if (document.body) document.body.classList.add("modal-open");
    if (navEl) {
      const activeNavBtn = navEl.querySelector(".tab-btn.active");
      if (activeNavBtn && activeNavBtn.scrollIntoView) {
        try { activeNavBtn.scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) {}
      }
    }
  }

  if (HUB) {
    HUB._openGuideModal = openGuideModal;
  }

  function isLoopbackUrl(u) {
    return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(u);
  }

  function updatePhoneQR(urlStr) {
    const qrBox = document.getElementById("phone-qr-box");
    const statusBox = document.getElementById("phone-status-box");
    const clean = (urlStr || "").trim();
    if (!clean || clean.startsWith("file://")) {
      statusBox.innerHTML = `<div class="trap-banner">Opened directly as a local file. For zero-Mac mobile use, open your live GitHub Pages link on Android Chrome, OR double-click <code>Start_Hub_For_PC_and_Phone.command</code> on Mac!</div>`;
      qrBox.innerHTML = `<div class="qr-placeholder">Paste your live URL below to render a live QR code.</div>`;
      return;
    }
    if (isLoopbackUrl(clean)) {
      statusBox.innerHTML = `<div class="trap-banner">⚠️ <code>localhost</code> / <code>127.0.0.1</code> only works on this Mac — a phone cannot open it! Connect your Mac to Wi-Fi and enter your Mac's local Wi-Fi link (e.g. <code>http://192.168.1.25:8765/</code>) below.</div>`;
      qrBox.innerHTML = `<div class="qr-placeholder">Waiting for your Mac's Wi-Fi IP address (shown in the Terminal window when you run <code>Start_Hub_For_PC_and_Phone.command</code>).</div>`;
      return;
    }
    const svg = window.PT_QR ? window.PT_QR.renderQRSVG(clean, 210) : "";
    if (!svg) {
      statusBox.innerHTML = `<div class="trap-banner">URL is too long for a compact QR code (max 134 characters). Shorten it to the root link.</div>`;
      qrBox.innerHTML = `<div class="qr-placeholder">Shorten the URL below and tap Update QR.</div>`;
      return;
    }
    const isRemote = clean.startsWith("https://");
    const label = isRemote ? "Live Standalone Link (Zero Mac Needed):" : "Phone Wi-Fi Link:";
    statusBox.innerHTML = `<div class="mnemonic-box" style="margin:6px 0"><strong>${label}</strong> <code>${esc(clean)}</code></div>`;
    qrBox.innerHTML = svg;
  }

  function openPhoneModal() {
    closeModals();
    const isHttp = window.location.protocol.startsWith("http");
    const currentUrl = isHttp ? window.location.origin + window.location.pathname : "";
    const intro = document.getElementById("phone-intro-text");
    if (intro) {
      if (isCloudHost()) {
        intro.innerHTML = `This Hub is live online — <strong>zero Mac needed</strong>! Open the link below in <strong>Chrome on Android</strong> (or scan this QR code), then tap <strong>Menu (⋮) → Install app / Add to Home screen</strong>.`;
      } else {
        intro.innerHTML = `Connect your phone to the <strong>same Wi-Fi</strong> as your Mac, double-click <code>Start_Hub_For_PC_and_Phone.command</code> in Finder, and scan the QR code below with your phone's camera.`;
      }
    }
    const inp = document.getElementById("phone-url-input");
    if (inp) inp.value = currentUrl;
    updatePhoneQR(currentUrl);
    document.getElementById("modal-phone").classList.add("open");
    if (document.body) document.body.classList.add("modal-open");

    // If opened on localhost/127.0.0.1, ask serve_hub.py for the real Mac Wi-Fi LAN link!
    if (isHttp && isLoopbackUrl(currentUrl) && typeof fetch === "function") {
      fetch("/api/server-info")
        .then((r) => (r.ok ? r.json() : null))
        .then((info) => {
          if (info && info.lan_url) {
            if (inp) inp.value = info.lan_url;
            updatePhoneQR(info.lan_url);
          }
        })
        .catch(() => {});
    }
  }

  // ===== Boot =====
  function init() {
    applyTheme();
    if (globalSpeedSel) {
      globalSpeedSel.value = String(state.clipSpeed);
      globalSpeedSel.onchange = (e) => {
        state.clipSpeed = parseFloat(e.target.value) || 1.0;
        persist();
      };
    }
    if (gpPlay) {
      gpPlay.onclick = () => {
        if (!gpAudio) return;
        if (gpAudio.paused !== false) {
          const p = gpAudio.play();
          if (p && p.catch) p.catch(() => {});
        } else {
          try { gpAudio.pause(); } catch (e) {}
        }
        syncPlayerPlayState();
      };
    }
    if (gpSeek) {
      gpSeek.oninput = (e) => {
        if (!gpAudio || !Number.isFinite(gpAudio.duration) || gpAudio.duration <= 0) return;
        const pct = parseFloat(e.target.value) || 0;
        gpAudio.currentTime = (pct / 100) * gpAudio.duration;
        syncPlayerProgress();
      };
    }
    if (gpBack10) {
      gpBack10.onclick = () => {
        if (!gpAudio) return;
        gpAudio.currentTime = Math.max(0, (gpAudio.currentTime || 0) - 10);
        syncPlayerProgress();
      };
    }
    if (gpFwd10) {
      gpFwd10.onclick = () => {
        if (!gpAudio) return;
        const dur = Number.isFinite(gpAudio.duration) ? gpAudio.duration : (gpAudio.currentTime || 0) + 10;
        gpAudio.currentTime = Math.min(dur, (gpAudio.currentTime || 0) + 10);
        syncPlayerProgress();
      };
    }
    const toggleGpExpand = () => {
      if (!gpBar) return;
      const isExp = gpBar.classList.toggle("expanded");
      if (gpMetaToggle) gpMetaToggle.setAttribute("aria-expanded", String(isExp));
    };
    if (gpExpand) gpExpand.onclick = toggleGpExpand;
    if (gpMetaToggle) {
      gpMetaToggle.onclick = toggleGpExpand;
      gpMetaToggle.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleGpExpand(); }
      };
    }
    if (gpSpeed) {
      gpSpeed.onchange = (e) => { gpAudio.playbackRate = parseFloat(e.target.value) || 1.0; };
    }
    if (gpPrev) {
      gpPrev.onclick = () => {
        if (trackPlaylist.active && trackPlaylist.idx > 0) {
          playChapterPlaylist({ title: trackPlaylist.setTitle, chapters: trackPlaylist.items }, trackPlaylist.idx - 1);
        }
      };
    }
    if (gpNext) {
      gpNext.onclick = () => {
        if (trackPlaylist.active && trackPlaylist.idx + 1 < trackPlaylist.items.length) {
          playChapterPlaylist({ title: trackPlaylist.setTitle, chapters: trackPlaylist.items }, trackPlaylist.idx + 1);
        }
      };
    }
    document.getElementById("gp-close").onclick = () => {
      try { gpAudio.pause(); } catch (e) {}
      trackPlaylist.active = false;
      syncPlaylistControls();
      gpBar.classList.remove("visible");
      gpBar.classList.remove("expanded");
    };

    document.querySelectorAll("[data-route]").forEach((btn) => {
      btn.onclick = () => navigate(btn.dataset.route, { zoomBack: btn.dataset.route === "tree" });
    });
    const backTreeBtn = document.getElementById("btn-back-tree");
    if (backTreeBtn) backTreeBtn.onclick = () => navigate("tree", { zoomBack: true });
    const roomsTopBtn = document.getElementById("btn-open-rooms-top");
    if (roomsTopBtn) roomsTopBtn.onclick = openRoomsModal;
    const mobileMoreBtn = document.getElementById("btn-mobile-more");
    if (mobileMoreBtn) mobileMoreBtn.onclick = openRoomsModal;
    const cm = document.getElementById("close-more");
    if (cm) cm.onclick = closeModals;
    const cp = document.getElementById("close-phone");
    if (cp) cp.onclick = closeModals;
    const cr = document.getElementById("close-reader");
    if (cr) cr.onclick = closeModals;
    const pSide = document.getElementById("btn-open-phone-side");
    if (pSide) pSide.onclick = openPhoneModal;
    const pTop = document.getElementById("btn-open-phone-top");
    if (pTop) pTop.onclick = openPhoneModal;
    const ps = document.getElementById("btn-open-phone-sheet");
    if (ps) ps.onclick = openPhoneModal;
    const tSide = document.getElementById("btn-theme-side");
    if (tSide) tSide.onclick = toggleTheme;
    const tTop = document.getElementById("btn-theme-top");
    if (tTop) tTop.onclick = toggleTheme;
    const uQr = document.getElementById("btn-update-qr");
    if (uQr) uQr.onclick = () => updatePhoneQR(document.getElementById("phone-url-input").value);

    // Subtle scroll parallax on category hero banners (respects reduced motion)
    if (typeof window !== "undefined" && window.addEventListener) {
      let parallaxPending = false;
      window.addEventListener("scroll", () => {
        if (parallaxPending || state.route === "tree") return;
        parallaxPending = true;
        const applyParallax = () => {
          parallaxPending = false;
          const img = document.querySelector(".cat-hero-img");
          if (img) {
            const y = Math.min(20, Math.max(0, (window.scrollY || 0) * 0.08));
            img.style.setProperty("--hero-parallax", `${y.toFixed(1)}px`);
          }
        };
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(applyParallax);
        else applyParallax();
      }, { passive: true });
    }

    // Close modals on backdrop click or Escape + Flashcards keyboard shortcuts
    ["modal-more", "modal-phone", "modal-reader"].forEach((id) => {
      const mEl = document.getElementById(id);
      if (mEl) mEl.onclick = (e) => { if (e.target.id === id) closeModals(); };
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModals();
        return;
      }
      if (state.route !== "flashcards" || state.fcMode !== "study") return;
      if (document.body && document.body.classList.contains("modal-open")) return;
      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === " " || e.key === "Enter") && !fcSession.revealed) {
        const sa = document.getElementById("fc-show-answer");
        if (sa) { e.preventDefault(); sa.click(); }
      } else if (fcSession.revealed && ["1", "2", "3", "4"].includes(e.key)) {
        const rb = document.querySelector(`[data-rate="${e.key}"]`);
        if (rb) { e.preventDefault(); rb.click(); }
      } else if ((e.key === "r" || e.key === "R")) {
        const pb = document.getElementById("fc-play-back") || document.getElementById("fc-play-front") || document.getElementById("fc-ans-a");
        if (pb) pb.click();
      }
    });
    window.addEventListener("hashchange", () => {
      const r = resolveRoute(window.location.hash || "#tree");
      if (r !== state.route) {
        state.route = r;
        renderCurrent();
      }
    });

    if (typeof navigator !== "undefined" && "serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    state.route = resolveRoute(state.route);
    renderCurrent();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
