// Mobile panel: full-screen sheet (Shadow DOM) on top of WhatsApp Web.
// Picture (photo, GIF or video) + sound (video's own, audio file or mic recording) -> sticker with sound,
// then send it through WhatsApp Web. No innerHTML anywhere: WhatsApp Web enforces Trusted Types.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const P = window.WAAS_PLATFORM || {};
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));
  const bridge = () => window.WAASAndroid || null;

  const STEP = 0.05;        // fine-tune step (seconds)
  const MIN_LEN = 0.3;      // shortest clip
  const DEFAULT_LEN = 10;   // initial clip length when a file is opened
  const MAX_RECORD = 60;    // seconds of mic recording

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: system-ui, Roboto, "Segoe UI", sans-serif; -webkit-tap-highlight-color: transparent; }
  .sheet { --bg:#ffffff; --fg:#111b21; --muted:#667781; --card:#f0f2f5; --line:#d1d7db; --accent:#00a884; --accent-fg:#fff;
           --err:#d13b3b; --warn:#b77d00; --sel:rgba(0,168,132,.28);
           position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); font-size: 15px; }
  .sheet.dark { --bg:#0b141a; --fg:#e9edef; --muted:#8696a0; --card:#1f2c34; --line:#2a3942; --sel:rgba(0,168,132,.35); }
  header { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--line); flex: none; }
  header h1 { font-size: 18px; margin: 0; flex: 1; }
  .chip { font-size: 12px; padding: 3px 9px; border-radius: 12px; background: var(--card); color: var(--muted); white-space: nowrap; }
  .chip.ok { color: var(--accent); }
  .x { border: none; background: none; color: var(--fg); font-size: 26px; line-height: 1; width: 40px; height: 40px; border-radius: 20px; }
  .body { flex: 1; overflow-y: auto; padding: 10px 12px 28px; overscroll-behavior: contain; }
  section { background: var(--card); border-radius: 14px; padding: 14px; margin: 0 0 12px; }
  section.off { opacity: .45; pointer-events: none; }
  h2 { margin: 0 0 10px; font-size: 16px; display: flex; align-items: center; gap: 8px; }
  h2 .n { display: inline-flex; width: 24px; height: 24px; border-radius: 50%; background: var(--accent); color: var(--accent-fg); align-items: center; justify-content: center; font-size: 13px; }
  .muted { color: var(--muted); font-size: 13px; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 8px 0; }
  .grow { flex: 1; }
  button { font: inherit; cursor: pointer; }
  button:disabled { opacity: .45; cursor: default; }
  .big { width: 100%; padding: 14px 16px; border-radius: 26px; border: none; background: var(--accent); color: var(--accent-fg); font-weight: 600; font-size: 16px; }
  .big.alt { background: var(--bg); color: var(--fg); border: 1px solid var(--line); }
  .btn { padding: 9px 14px; border-radius: 20px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 14px; }
  .btn.on { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
  .rec { width: 72px; height: 72px; border-radius: 50%; border: 4px solid var(--line); background: #e53935; color: #fff; font-size: 13px; font-weight: 700; }
  .rec.live { background: #fff; color: #e53935; border-color: #e53935; animation: pulse 1s infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 8px rgba(229,57,53,.2); } }
  .seg { display: flex; border: 1px solid var(--line); border-radius: 22px; overflow: hidden; width: 100%; }
  .seg button { flex: 1; border: none; padding: 10px 6px; background: var(--bg); color: var(--fg); font-size: 14px; }
  .seg button.on { background: var(--accent); color: var(--accent-fg); font-weight: 600; }
  .seg button:disabled { opacity: .35; }
  video { display: block; width: 100%; max-height: 300px; background: #000; border-radius: 10px; }
  .preview { display: block; margin: 0 auto; width: 200px; height: 200px; object-fit: contain; border-radius: 10px;
             background: repeating-conic-gradient(#c8c8c8 0 25%, #eee 0 50%) 50% / 20px 20px; }
  .track { position: relative; height: 48px; margin: 16px 14px 6px; background: var(--line); border-radius: 8px; touch-action: none; user-select: none; }
  .track.audio { height: 64px; }
  .track canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .track .selr { position: absolute; top: 0; bottom: 0; background: var(--sel); border-top: 3px solid var(--accent); border-bottom: 3px solid var(--accent); pointer-events: none; }
  .track .handle { position: absolute; top: -8px; bottom: -8px; width: 26px; margin-left: -13px; background: var(--accent); border-radius: 6px; }
  .track .handle::after { content: ""; position: absolute; left: 9px; top: 14px; bottom: 14px; width: 8px; border-left: 2px solid rgba(255,255,255,.85); border-right: 2px solid rgba(255,255,255,.85); }
  .track .ph { position: absolute; top: -10px; bottom: -10px; width: 2px; margin-left: -1px; background: var(--fg); pointer-events: none; }
  .times { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); margin: 0 14px; }
  .fine { display: grid; grid-template-columns: auto 1fr auto; gap: 6px 8px; align-items: center; margin-top: 10px; }
  .fine .val { text-align: center; font-variant-numeric: tabular-nums; }
  .fine button { width: 44px; height: 36px; border-radius: 18px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 18px; }
  .fine .lbl { grid-column: 1 / -1; font-size: 12px; color: var(--muted); margin-top: 4px; }
  input[type=text] { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font: inherit; }
  label.f { display: block; margin: 8px 0 4px; font-size: 13px; color: var(--muted); }
  select { width: 100%; padding: 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font: inherit; }
  details { margin: 6px 0 10px; }
  summary { color: var(--muted); font-size: 14px; padding: 6px 0; }
  .bar { height: 6px; background: var(--line); border-radius: 3px; overflow: hidden; margin-top: 12px; }
  .bar > div { height: 100%; width: 0; background: var(--accent); transition: width .2s; }
  .status { font-size: 14px; margin: 8px 0 0; min-height: 20px; }
  .status.err { color: var(--err); font-weight: 600; }
  .result { text-align: center; margin-top: 12px; }
  .stack > * + * { margin-top: 10px; }
  .note { color: var(--warn); font-size: 13px; }
  .crop { position: relative; width: 100%; max-width: 340px; aspect-ratio: 1 / 1; margin: 12px auto 6px; overflow: hidden; border-radius: 14px;
          touch-action: none; user-select: none; background: repeating-conic-gradient(#c8c8c8 0 25%, #eee 0 50%) 50% / 20px 20px;
          box-shadow: inset 0 0 0 2px var(--accent); }
  .crop > video, .crop > img { position: absolute; display: block; max-width: none; max-height: none; border-radius: 0; background: transparent; pointer-events: none; }
  .crop .grid { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .2s;
          background:
            linear-gradient(to right, transparent calc(33.333% - 1px), rgba(255,255,255,.85) calc(33.333% - 1px), rgba(255,255,255,.85) 33.333%, transparent 33.333%, transparent calc(66.666% - 1px), rgba(255,255,255,.85) calc(66.666% - 1px), rgba(255,255,255,.85) 66.666%, transparent 66.666%),
            linear-gradient(to bottom, transparent calc(33.333% - 1px), rgba(255,255,255,.85) calc(33.333% - 1px), rgba(255,255,255,.85) 33.333%, transparent 33.333%, transparent calc(66.666% - 1px), rgba(255,255,255,.85) calc(66.666% - 1px), rgba(255,255,255,.85) 66.666%, transparent 66.666%); }
  .crop.active .grid { opacity: 1; }
  .crop .hint { position: absolute; left: 10px; right: 10px; bottom: 10px; text-align: center; font-size: 12px; color: #fff; background: rgba(0,0,0,.5);
          border-radius: 10px; padding: 5px 8px; pointer-events: none; transition: opacity .4s; }
  .crop .zoom { position: absolute; top: 8px; right: 8px; font-size: 12px; color: #fff; background: rgba(0,0,0,.5); border-radius: 10px; padding: 2px 8px; pointer-events: none; opacity: 0; transition: opacity .2s; }
  .crop.active .zoom { opacity: 1; }
  .nowrap { flex-wrap: nowrap; }
  input[type=search] { flex: 1; min-width: 0; padding: 10px 12px; border-radius: 20px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font: inherit; }
  .results { margin-top: 8px; max-height: 320px; overflow-y: auto; border-radius: 10px; }
  .res { display: flex; align-items: center; gap: 10px; padding: 8px 6px; border-bottom: 1px solid var(--line); }
  .res.sel { background: var(--sel); border-radius: 10px; }
  .res .dot { width: 12px; height: 12px; border-radius: 50%; flex: none; }
  .res .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .res .play { width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 15px; flex: none; }
  .res .use { padding: 8px 14px; border-radius: 18px; border: none; background: var(--accent); color: var(--accent-fg); font-weight: 600; flex: none; }
  .ok { color: var(--accent); }
  footer.foot { display: flex; justify-content: space-between; align-items: center; padding: 4px 4px 0; }
  .link { border: none; background: none; color: var(--accent); font-size: 14px; padding: 8px 0; }
  `;

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null) continue;
        if (k === "class") el.className = v;
        else if (k === "style") el.style.cssText = v;
        else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
        else if (k in el) el[k] = v;
        else el.setAttribute(k, v);
      }
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }

  const fmtT = (t) => (t >= 60 ? Math.floor(t / 60) + ":" + (t % 60).toFixed(1).padStart(4, "0") : t.toFixed(2) + " s");
  const fmtB = (b) => (b >= 1e6 ? (b / 1e6).toFixed(2) + " MB" : Math.round(b / 1000) + " KB");
  const store = {
    get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* no storage */ } },
  };
  const isDark = () => {
    try {
      return document.body.classList.contains("dark") || document.documentElement.classList.contains("dark") ||
        matchMedia("(prefers-color-scheme: dark)").matches;
    } catch (e) { return false; }
  };
  const isVideoFile = (f) => /^video\//i.test(f.type || "") || /\.(mp4|m4v|mov|webm|mkv|3gp|avi)$/i.test(f.name || "");
  const isAudioFile = (f) => /^audio\//i.test(f.type || "") || /\.(mp3|m4a|aac|ogg|opus|wav|flac|amr|weba)$/i.test(f.name || "");
  const baseName = (f) => (f && f.name ? f.name.replace(/\.[^.]+$/, "") : "sticker") || "sticker";

  function toB64(blob) {
    return blob.arrayBuffer().then((buf) => {
      const bytes = new Uint8Array(buf);
      let s = "";
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(s);
    });
  }

  // Files picked on Android are links to the gallery's copy, read again on every use. If the gallery
  // (e.g. Google Photos) revokes access or reports a change, later reads fail ("could not be decoded",
  // "MEDIA_ELEMENT_ERROR"). Copy the bytes once, right after picking, so the sticker never depends on it.
  const MAX_COPY = 300e6;
  async function ownCopy(file) {
    if (!file || file.size > MAX_COPY) return file;
    try {
      const buf = await file.arrayBuffer();
      return new File([buf], file.name, { type: file.type, lastModified: file.lastModified });
    } catch (e) {
      throw new Error("Could not read the file from your gallery (" + (e && e.message ? e.message : e) + ")");
    }
  }
  // Explains the errors browsers give when a file can no longer be read.
  function friendly(e) {
    const m = String((e && e.message) || e);
    if (/could not be decoded|MEDIA_ELEMENT_ERROR|NotReadable|could not be read/i.test(m)) return m + " — choose the file again.";
    return m;
  }

  function download(blob, name) {
    const a = h("a", { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function mount() {
    if (document.getElementById("waas-root")) return;
    const host = h("div", { id: "waas-root", style: "position:fixed;left:0;top:0;z-index:2147483000;display:none" });
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet];
    } catch (e) {
      root.append(h("style", { textContent: CSS }));
    }

    // The page is laid out wider than the phone and scaled down: scale the panel back up so it
    // fills the screen at normal size.
    const fit = () => {
      const scale = P.android && screen.width ? Math.max(1, window.innerWidth / screen.width) : 1;
      host.style.zoom = String(scale);
      host.style.width = window.innerWidth / scale + "px";
      host.style.height = window.innerHeight / scale + "px";
    };
    window.addEventListener("resize", fit);
    fit();

    // ---------------------------------------------------------------- shared state
    const G = { busy: false, abort: null };
    const S = {
      visual: null,        // { kind: "video"|"gif"|"image", file, info }
      videoAudio: null,    // probeAudio() of the video, or null if it has no sound
      audioMode: null,     // "own" | "file" | "mic"
      audioFile: null,     // File for "file" and "mic"
      fit: "auto",
      result: null,
      resultKey: null,
      urls: [],
    };
    const refreshers = new Set();
    const refresh = () => refreshers.forEach((fn) => { try { fn(); } catch (e) { log("warn", "ui:refresh", e); } });
    const run = async (name, fn) => {
      const ac = new AbortController();
      G.abort = ac;
      G.busy = true;
      refresh();
      try { return await WAAS.run(name, () => fn(ac.signal)); } finally { G.abort = null; G.busy = false; refresh(); }
    };

    // ---------------------------------------------------------------- trimmer (video or audio)
    function makeTrimmer(kind) {
      const isVideo = kind === "video";
      const media = isVideo ? h("video", { playsInline: true, preload: "auto" }) : h("audio", { preload: "auto" });
      const wave = isVideo ? null : h("canvas");
      const selBar = h("div", { class: "selr" });
      const hS = h("div", { class: "handle" });
      const hE = h("div", { class: "handle" });
      const ph = h("div", { class: "ph" });
      const track = h("div", { class: "track" + (isVideo ? "" : " audio") }, wave, selBar, ph, hS, hE);
      const tLeft = h("span"), tMid = h("span"), tRight = h("span");
      const playBtn = h("button", { class: "btn", textContent: "▶ Play clip" });
      const startVal = h("span", { class: "val" }), endVal = h("span", { class: "val" });
      const t = { start: 0, end: 0, playhead: 0, stopAt: null, dur: 0, offset: 0, url: null, peaks: null, peakMax: 1 };
      const listeners = new Set();
      const emit = () => listeners.forEach((fn) => fn());
      const stepBtn = (txt, fn) => h("button", { textContent: txt, onclick: fn });
      const el = h("div", null,
        isVideo ? media : null, track, h("div", { class: "times" }, tLeft, tMid, tRight),
        h("div", { class: "row" }, playBtn, h("span", { class: "muted grow", style: "text-align:right" }, "Drag the green handles")),
        h("div", { class: "fine" },
          h("span", { class: "lbl" }, "Start"), null, null,
          stepBtn("−", () => setStart(t.start - STEP)), startVal, stepBtn("+", () => setStart(t.start + STEP)),
          h("span", { class: "lbl" }, "End"), null, null,
          stepBtn("−", () => setEnd(t.end - STEP)), endVal, stepBtn("+", () => setEnd(t.end + STEP))));

      const layout = () => {
        const d = t.dur || 1;
        const pct = (x) => Math.max(0, Math.min(100, (x / d) * 100)) + "%";
        selBar.style.left = pct(t.start);
        selBar.style.width = Math.max(0, ((t.end - t.start) / d) * 100) + "%";
        hS.style.left = pct(t.start);
        hE.style.left = pct(t.end);
        ph.style.left = pct(t.playhead);
        tLeft.textContent = "0 s";
        tMid.textContent = "clip " + fmtT(t.end - t.start);
        tRight.textContent = fmtT(t.dur);
        startVal.textContent = fmtT(t.start);
        endVal.textContent = fmtT(t.end);
      };

      const drawWave = () => {
        if (!wave) return;
        const w = track.clientWidth, hh = track.clientHeight;
        if (!w) return;
        const dpr = window.devicePixelRatio || 1;
        wave.width = Math.round(w * dpr); wave.height = Math.round(hh * dpr);
        const ctx = wave.getContext("2d");
        ctx.clearRect(0, 0, wave.width, wave.height);
        if (!t.peaks) return;
        ctx.fillStyle = getComputedStyle(track).getPropertyValue("--muted").trim() || "#667781";
        const n = t.peaks.length, cols = wave.width, mid = wave.height / 2, norm = 1 / (t.peakMax || 1);
        for (let x = 0; x < cols; x++) {
          const a = Math.floor((x / cols) * n), b = Math.max(a + 1, Math.floor(((x + 1) / cols) * n));
          let p = 0;
          for (let i = a; i < b && i < n; i++) if (t.peaks[i] > p) p = t.peaks[i];
          const hgt = Math.max(1, p * norm * (wave.height - 4));
          ctx.fillRect(x, mid - hgt / 2, 1, hgt);
        }
      };
      if (wave && typeof ResizeObserver !== "undefined") new ResizeObserver(drawWave).observe(track);

      let seeking = false, pendingSeek = null;
      const seekTo = (x) => { pendingSeek = x; if (!seeking) doSeek(); };
      const doSeek = () => {
        if (pendingSeek == null) return;
        const x = pendingSeek; pendingSeek = null; seeking = true;
        t.playhead = x;
        media.currentTime = t.offset + x;
        layout();
      };
      media.addEventListener("seeked", () => { seeking = false; if (pendingSeek != null) doSeek(); });

      const changed = () => { layout(); emit(); };
      const setStart = (x, seek = true) => {
        if (!t.dur) return;
        t.start = Math.max(0, Math.min(x, t.end - MIN_LEN));
        changed();
        if (seek) { stop(); seekTo(t.start); }
      };
      const setEnd = (x, seek = true) => {
        if (!t.dur) return;
        t.end = Math.min(t.dur, Math.max(x, t.start + MIN_LEN));
        changed();
        if (seek) { stop(); seekTo(Math.max(t.start, t.end - 1 / 30)); }
      };

      const tAt = (ev) => {
        const r = track.getBoundingClientRect();
        return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * t.dur;
      };
      // Touch: grab the nearest handle if the finger lands close to it, otherwise move the cursor.
      let drag = null;
      track.addEventListener("pointerdown", (ev) => {
        if (!t.dur || G.busy) return;
        const r = track.getBoundingClientRect();
        const x = ev.clientX - r.left;
        const xs = (t.start / t.dur) * r.width, xe = (t.end / t.dur) * r.width;
        const ds = Math.abs(x - xs), de = Math.abs(x - xe);
        const grab = Math.max(22, r.width * 0.06);
        drag = ev.target === hS ? "s" : ev.target === hE ? "e" : Math.min(ds, de) <= grab ? (ds <= de ? "s" : "e") : "p";
        track.setPointerCapture(ev.pointerId);
        stop();
        applyDrag(ev);
        ev.preventDefault();
      });
      track.addEventListener("pointermove", (ev) => { if (drag) applyDrag(ev); });
      const endDrag = () => { drag = null; };
      track.addEventListener("pointerup", endDrag);
      track.addEventListener("pointercancel", endDrag);
      const applyDrag = (ev) => {
        const x = tAt(ev);
        if (drag === "s") setStart(x);
        else if (drag === "e") setEnd(x);
        else seekTo(x);
      };

      let raf = 0;
      const tick = () => {
        t.playhead = Math.max(0, media.currentTime - t.offset);
        layout();
        if (t.stopAt != null && media.currentTime >= t.offset + t.stopAt) { stop(); return; }
        if (!media.paused) raf = requestAnimationFrame(tick);
        else playBtn.textContent = "▶ Play clip";
      };
      function stop() {
        cancelAnimationFrame(raf);
        if (!media.paused) media.pause();
        t.stopAt = null;
        playBtn.textContent = "▶ Play clip";
      }
      const play = (from, to) => {
        stop();
        t.stopAt = to;
        seeking = false; pendingSeek = null;
        media.currentTime = t.offset + from;
        playBtn.textContent = "■ Stop";
        return media.play().then(() => { raf = requestAnimationFrame(tick); }).catch((e) => { playBtn.textContent = "▶ Play clip"; log("warn", "ui:play", e); });
      };
      playBtn.addEventListener("click", () => { if (!media.paused) stop(); else play(t.start, t.end); });

      const load = (file, { duration, offset = 0, peaks = null, peakMax = 1, len = DEFAULT_LEN }) => {
        stop();
        if (t.url) URL.revokeObjectURL(t.url);
        t.url = URL.createObjectURL(file);
        Object.assign(t, { dur: duration, offset, start: 0, end: Math.min(duration, len), playhead: 0, peaks, peakMax });
        media.addEventListener("loadeddata", () => seekTo(0), { once: true });
        media.src = t.url;
        changed();
        requestAnimationFrame(drawWave);
      };
      const clear = () => {
        stop();
        if (t.url) URL.revokeObjectURL(t.url);
        t.url = null;
        media.removeAttribute("src");
        Object.assign(t, { dur: 0, start: 0, end: 0, playhead: 0, peaks: null });
        changed();
        drawWave();
      };
      // Sets the clip exactly (used by "Match picture length").
      const setRange = (s, e) => {
        if (!t.dur) return;
        t.start = Math.max(0, Math.min(s, t.dur - MIN_LEN));
        t.end = Math.min(t.dur, Math.max(e, t.start + MIN_LEN));
        changed();
        stop();
        seekTo(t.start);
      };
      layout();
      return {
        el, media, load, clear, stop, drawWave, setRange,
        get dur() { return t.dur; },
        onChange: (fn) => listeners.add(fn),
        setMuted: (m) => { media.muted = m; },
        get loaded() { return t.dur > 0; },
        get start() { return t.start; },
        get end() { return t.end; },
        get len() { return t.end - t.start; },
        get key() { return t.start.toFixed(3) + "-" + t.end.toFixed(3); },
      };
    }

    // ---------------------------------------------------------------- 1. picture + crop
    const picInput = h("input", { type: "file", accept: "image/*,video/*", style: "display:none" });
    const picBtn = h("button", { class: "big", textContent: "Choose photo, GIF or video" });
    const picInfo = h("div", { class: "muted", style: "margin-top:8px" });
    const picImg = h("img", { alt: "picture", draggable: false, style: "display:none" });
    const vTrim = makeTrimmer("video");
    const cropGrid = h("div", { class: "grid" });
    const cropZoom = h("div", { class: "zoom" });
    const cropHint = h("div", { class: "hint" }, "Pinch to zoom · drag to move · double-tap: fit / fill");
    // The square is the sticker: what is inside it is what gets sent. Outside the picture stays transparent.
    const cropBox = h("div", { class: "crop" }, picImg, vTrim.media, cropGrid, cropZoom, cropHint);
    const vWrap = h("div", { style: "display:none" }, vTrim.el);
    const fitBtn = h("button", { textContent: "Fit whole picture" });
    const fillBtn = h("button", { textContent: "Fill the square" });
    const framing = h("div", { style: "display:none" }, cropBox, h("div", { class: "seg", style: "margin-top:8px" }, fitBtn, fillBtn));
    picBtn.addEventListener("click", () => picInput.click());
    picInput.addEventListener("change", () => {
      const f = picInput.files && picInput.files[0];
      picInput.value = "";
      if (f) setVisual(f);
    });
    vTrim.onChange(refresh);
    const picSection = h("section", null, h("h2", null, h("span", { class: "n" }, "1"), "Picture"), picBtn, picInfo, framing, vWrap, picInput);

    // Crop = { z, cx, cy }: zoom relative to "fit", and the picture point (0..1) at the centre of the sticker.
    const srcDims = () => {
      const i = S.visual && S.visual.info;
      return i && i.width && i.height ? { w: i.width, h: i.height } : null;
    };
    const FIT = () => ({ z: 1, cx: 0.5, cy: 0.5 });
    const FILL = () => { const d = srcDims(); return { z: d ? Math.max(d.w, d.h) / Math.min(d.w, d.h) : 1, cx: 0.5, cy: 0.5 }; };
    const sameCrop = (a, b) => Math.abs(a.z - b.z) < 0.01 && Math.abs(a.cx - b.cx) < 0.005 && Math.abs(a.cy - b.cy) < 0.005;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    S.crop = FIT();

    function applyCrop() {
      const d = srcDims();
      const B = cropBox.clientWidth;
      if (!d || !B) return;
      const base = Math.min(B / d.w, B / d.h) * S.crop.z;
      const w = d.w * base, hh = d.h * base;
      const el = S.visual.kind === "video" ? vTrim.media : picImg;
      el.style.width = w + "px";
      el.style.height = hh + "px";
      el.style.left = B / 2 - S.crop.cx * w + "px";
      el.style.top = B / 2 - S.crop.cy * hh + "px";
      cropZoom.textContent = Math.round(S.crop.z * 100) + "%";
    }
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(applyCrop).observe(cropBox);
    const setCrop = (c, remember) => {
      S.crop = c;
      if (remember) store.set("waas-framing", remember);
      applyCrop();
      refresh();
    };
    fitBtn.addEventListener("click", () => setCrop(FIT(), "ajustar"));
    fillBtn.addEventListener("click", () => setCrop(FILL(), "recortar"));

    // Gestures: one finger pans, two fingers pinch-zoom around their midpoint, double-tap toggles fit/fill,
    // mouse wheel zooms (desktop). The picture point under the fingers stays under the fingers.
    const ptrs = new Map();
    let gest = null, lastTap = 0, refreshTimer = 0;
    const localPt = (ev) => {
      const r = cropBox.getBoundingClientRect();
      const k = r.width / (cropBox.clientWidth || r.width) || 1;
      return { x: (ev.clientX - r.left) / k, y: (ev.clientY - r.top) / k };
    };
    const centroid = (pts) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length });
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const beginGesture = () => {
      const pts = [...ptrs.values()];
      if (!pts.length) { gest = null; return; }
      const c = centroid(pts);
      gest = { crop: { ...S.crop }, c, d: pts.length > 1 ? dist(pts[0], pts[1]) : 0, n: pts.length, t0: gest && gest.t0 || performance.now(), start: gest && gest.start || c, moved: gest ? gest.moved : 0 };
    };
    // Moves/zooms so that the picture point that was under `from` (at gesture start) ends up under `to`.
    const transformTo = (base, from, to, z) => {
      const d = srcDims();
      const B = cropBox.clientWidth;
      if (!d || !B) return base;
      const unit = Math.min(B / d.w, B / d.h);
      const w0 = d.w * unit * base.z, h0 = d.h * unit * base.z;
      const zz = clamp(z, 0.2, 12);
      const w1 = d.w * unit * zz, h1 = d.h * unit * zz;
      const px = base.cx + (from.x - B / 2) / w0, py = base.cy + (from.y - B / 2) / h0;
      return { z: zz, cx: clamp(px - (to.x - B / 2) / w1, 0, 1), cy: clamp(py - (to.y - B / 2) / h1, 0, 1) };
    };
    const softRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 120); };
    const hideHint = () => { if (cropHint.style.opacity !== "0") { cropHint.style.opacity = "0"; store.set("waas-crop-hint", 1); } };
    if (store.get("waas-crop-hint", 0)) cropHint.style.opacity = "0";
    cropBox.addEventListener("pointerdown", (ev) => {
      if (!S.visual || G.busy) return;
      try { cropBox.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      ptrs.set(ev.pointerId, localPt(ev));
      beginGesture();
      cropBox.classList.add("active");
      ev.preventDefault();
    });
    cropBox.addEventListener("pointermove", (ev) => {
      if (!ptrs.has(ev.pointerId) || !gest) return;
      ptrs.set(ev.pointerId, localPt(ev));
      const pts = [...ptrs.values()];
      const c = centroid(pts);
      const z = gest.n > 1 && pts.length > 1 && gest.d > 0 ? gest.crop.z * (dist(pts[0], pts[1]) / gest.d) : gest.crop.z;
      S.crop = transformTo(gest.crop, gest.c, c, z);
      gest.moved = Math.max(gest.moved, dist(c, gest.start));
      if (gest.moved > 6) hideHint();
      applyCrop();
      softRefresh();
    });
    const endPtr = (ev) => {
      if (!ptrs.has(ev.pointerId)) return;
      ptrs.delete(ev.pointerId);
      if (ptrs.size) { beginGesture(); return; }
      const g = gest;
      gest = null;
      cropBox.classList.remove("active");
      if (g && g.n === 1 && g.moved < 8 && performance.now() - g.t0 < 300) {
        const now = performance.now();
        if (now - lastTap < 350) { lastTap = 0; hideHint(); setCrop(sameCrop(S.crop, FIT()) ? FILL() : FIT()); return; }
        lastTap = now;
      }
      refresh();
    };
    cropBox.addEventListener("pointerup", endPtr);
    cropBox.addEventListener("pointercancel", endPtr);
    cropBox.addEventListener("wheel", (ev) => {
      if (!S.visual || G.busy) return;
      ev.preventDefault();
      const p = localPt(ev);
      S.crop = transformTo(S.crop, p, p, S.crop.z * Math.exp(-ev.deltaY * 0.0015));
      hideHint();
      applyCrop();
      softRefresh();
    }, { passive: false });

    async function setVisual(file) {
      await run("picture", async () => {
        picInfo.textContent = "Reading " + file.name + "…";
        try { file = await ownCopy(file); } catch (e) { picInfo.textContent = e.message; log("error", "ui:picture-copy", e); return; }
        S.visual = null; S.videoAudio = null;
        picImg.style.display = "none"; vWrap.style.display = "none"; vTrim.media.style.display = "none";
        vTrim.clear();
        try {
          if (isVideoFile(file)) {
            const info = await WAAS.probeVideo(file);
            if (!info.width) throw new Error("This video has no picture");
            S.visual = { kind: "video", file, info };
            vTrim.load(file, { duration: info.duration, offset: info.offset });
            vWrap.style.display = "";
            vTrim.media.style.display = "";
            let a = null;
            try { a = await WAAS.probeAudio(file); } catch (e) { log("info", "ui:video-without-audio", e); }
            S.videoAudio = a && a.peakMax > 0.0005 ? a : null;
            picInfo.textContent = `${file.name} · ${fmtT(info.duration)} · ${info.width}×${info.height}${S.videoAudio ? "" : " · no sound"}`;
          } else {
            const info = await WAAS.probeImage(file);
            let kind = "image", anim = null;
            if (info.animated) { anim = await WAAS.probeAnimation(file); kind = "gif"; }
            S.visual = { kind, file, info: anim || info };
            const u = URL.createObjectURL(file);
            S.urls.push(u);
            picImg.src = u;
            picImg.style.display = "";
            picInfo.textContent = `${file.name} · ${info.width}×${info.height}` + (anim ? ` · animated ${fmtT(anim.duration)}` : "");
          }
          S.crop = store.get("waas-framing", "ajustar") === "recortar" ? FILL() : FIT();
          requestAnimationFrame(applyCrop);
          // Sensible sound default for the new picture.
          // Keep a sound the user already chose; otherwise use the video's own sound when it has one.
          if (S.visual.kind === "video" && S.videoAudio && S.audioMode !== "file" && S.audioMode !== "mic") S.audioMode = "own";
          else if (S.audioMode === "own" || !S.audioMode) S.audioMode = "file";
          vTrim.setMuted(S.audioMode !== "own");
          log("info", "ui:picture", { kind: S.visual.kind, type: file.type, bytes: file.size, sound: !!S.videoAudio });
        } catch (e) {
          log("error", "ui:picture-error", e);
          picInfo.textContent = "Could not read it: " + e.message;
          S.visual = null;
        }
      });
    }

    // ---------------------------------------------------------------- 2. sound
    const ownBtn = h("button", { textContent: "Video" });
    const fileBtn = h("button", { textContent: "File" });
    const micBtn = h("button", { textContent: "Record" });
    const webBtn = h("button", { textContent: "Search" });
    const audInput = h("input", { type: "file", accept: "audio/*,video/*", style: "display:none" });
    const audPick = h("button", { class: "big alt", textContent: "Choose audio or video file" });
    const audInfo = h("div", { class: "muted", style: "margin-top:8px" });
    const aTrim = makeTrimmer("audio");
    const matchBtn = h("button", { class: "btn" });
    const matchInfo = h("span", { class: "muted grow" });
    const aWrap = h("div", { style: "display:none" }, aTrim.el, h("div", { class: "row" }, matchBtn, matchInfo));
    const recBtn = h("button", { class: "rec", textContent: "REC" });
    const recInfo = h("div", { class: "muted" }, "Tap to start recording. Tap again to stop.");
    const recBox = h("div", { class: "row", style: "display:none;gap:14px" }, recBtn, h("div", { class: "grow" }, recInfo));
    const fitSel = h("select", null,
      h("option", { value: "auto", textContent: "Automatic (never cut the picture short)" }),
      h("option", { value: "repetir", textContent: "Sticker as long as the sound (picture loops or is cut)" }),
      h("option", { value: "congelar", textContent: "Hold the last frame until the sound ends" }),
      h("option", { value: "independiente", textContent: "Keep each one's own length" }));
    fitSel.addEventListener("change", () => { S.fit = fitSel.value; refresh(); });
    const fitWrap = h("div", { style: "display:none" }, h("label", { class: "f" }, "If picture and sound have different lengths"), fitSel);
    const qInput = h("input", { type: "search", placeholder: "Meme sounds: bruh, vine boom…", enterKeyHint: "search" });
    const qBtn = h("button", { class: "btn on", textContent: "Search" });
    const searchInfo = h("div", { class: "muted", style: "margin-top:6px" });
    const results = h("div", { class: "results" });
    const moreBtn = h("button", { class: "btn", textContent: "More results", style: "display:none;margin-top:8px" });
    const searchBox = h("div", { style: "display:none" },
      h("div", { class: "row nowrap", style: "margin-top:0" }, qInput, qBtn), searchInfo, results, moreBtn,
      h("div", { class: "muted", style: "margin-top:8px" }, "Sounds from myinstants.com (community uploads). Tap ▶ to listen, «Use» to add it."));
    const soundSummary = h("div", { class: "muted", style: "margin-top:10px" });
    const ownNote = h("div", { class: "muted", style: "display:none;margin-top:8px" }, "The sticker uses the clip you chose above, with its sound.");
    const soundSection = h("section", { class: "off" }, h("h2", null, h("span", { class: "n" }, "2"), "Sound"),
      h("div", { class: "seg" }, ownBtn, fileBtn, micBtn, webBtn),
      h("div", { style: "margin-top:12px" }, ownNote, searchBox, h("div", { class: "fileui" }, audPick, audInfo, aWrap), recBox),
      fitWrap, soundSummary, audInput);

    const setMode = (m) => {
      if (S.audioMode === "mic" && m !== "mic") stopRecording(true);
      S.audioMode = m;
      if (m !== "own" && S.audioFile && S.audioFileFrom !== m) { /* keep the file: lets the user switch tabs freely */ }
      vTrim.setMuted(m !== "own");
      refresh();
    };
    ownBtn.addEventListener("click", () => setMode("own"));
    fileBtn.addEventListener("click", () => setMode("file"));
    micBtn.addEventListener("click", () => setMode("mic"));
    webBtn.addEventListener("click", () => { setMode("search"); if (!SR.loaded && !SR.loading) runSearch(""); });
    audPick.addEventListener("click", () => audInput.click());
    audInput.addEventListener("change", () => {
      const f = audInput.files && audInput.files[0];
      audInput.value = "";
      if (f) setAudioFile(f, "file");
    });
    aTrim.onChange(refresh);

    // "Match picture length": the sound clip becomes exactly as long as the picture (video clip or GIF),
    // starting where it starts now (or earlier if the sound ends too soon).
    const pictureLen = () => {
      const v = S.visual;
      if (!v) return 0;
      if (v.kind === "video") return vTrim.len;
      if (v.kind === "gif") return v.info.duration || 0;
      return 0;
    };
    matchBtn.addEventListener("click", () => {
      const L = pictureLen();
      if (!L || !aTrim.loaded) return;
      if (aTrim.dur - aTrim.start >= L - 1e-3) aTrim.setRange(aTrim.start, aTrim.start + L);
      else if (aTrim.dur >= L) aTrim.setRange(aTrim.dur - L, aTrim.dur);
      else aTrim.setRange(0, aTrim.dur);
      log("info", "ui:match-length", { picture: +L.toFixed(3), sound: +aTrim.len.toFixed(3) });
      refresh();
    });

    // ---------------------------------------------------------------- online meme sounds (MyInstants)
    // The page cannot call myinstants.com itself (no CORS, WhatsApp's CSP): the Android app does the
    // requests and answers asynchronously through WAAS.net._done().
    const NET = (WAAS.net = WAAS.net || { n: 0, pending: new Map() });
    NET._done = (id, ok, payload) => {
      const p = NET.pending.get(id);
      if (!p) return;
      NET.pending.delete(id);
      clearTimeout(p.timer);
      if (ok) p.resolve(payload); else p.reject(new Error(payload || "Network error"));
    };
    const netCall = (method, url, timeoutMs = 30000) => new Promise((resolve, reject) => {
      const A = bridge();
      if (!A || typeof A[method] !== "function") return reject(new Error("Online sounds only work inside the Android app"));
      const id = "n" + ++NET.n;
      const timer = setTimeout(() => { NET.pending.delete(id); reject(new Error("No answer from the server")); }, timeoutMs);
      NET.pending.set(id, { resolve, reject, timer });
      try { A[method](id, url); } catch (e) { clearTimeout(timer); NET.pending.delete(id); reject(e); }
    });
    const API = "https://www.myinstants.com/api/v1/instants/";
    const SR = { q: "", page: 0, next: false, loading: false, loaded: false, items: [], selected: null, files: new Map(), playing: null };
    const preview = h("audio", { preload: "auto" });
    preview.addEventListener("ended", () => { if (SR.playing) { SR.playing.textContent = "▶"; SR.playing = null; } });

    async function soundFile(item) {
      if (SR.files.has(item.sound)) return SR.files.get(item.sound);
      const info = JSON.parse(await netCall("soundDownload", item.sound, 60000));
      const r = await fetch(info.url);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const blob = await r.blob();
      const name = (String(item.name || "sound").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "sound") + ".mp3";
      const f = new File([blob], name, { type: info.type || blob.type || "audio/mpeg" });
      SR.files.set(item.sound, f);
      return f;
    }

    function renderResult(item) {
      const play = h("button", { class: "play", textContent: "▶", title: "Listen" });
      const use = h("button", { class: "use", textContent: "Use" });
      const row = h("div", { class: "res" + (SR.selected === item.sound ? " sel" : "") },
        h("span", { class: "dot", style: "background:#" + (/^[0-9a-f]{6}$/i.test(item.color || "") ? item.color : "00a884") }),
        play, h("span", { class: "name", textContent: item.name || "(no name)" }), use);
      play.addEventListener("click", async () => {
        if (SR.playing === play) { preview.pause(); play.textContent = "▶"; SR.playing = null; return; }
        if (SR.playing) SR.playing.textContent = "▶";
        SR.playing = play;
        play.textContent = "…";
        try {
          const f = await soundFile(item);
          if (SR.playing !== play) return;
          if (preview._url) URL.revokeObjectURL(preview._url);
          preview._url = URL.createObjectURL(f);
          preview.src = preview._url;
          await preview.play();
          play.textContent = "■";
        } catch (e) {
          play.textContent = "▶";
          SR.playing = null;
          searchInfo.textContent = "Could not play it: " + e.message;
        }
      });
      use.addEventListener("click", async () => {
        use.disabled = true;
        use.textContent = "…";
        try {
          preview.pause();
          const f = await soundFile(item);
          SR.selected = item.sound;
          results.querySelectorAll(".res.sel").forEach((x) => x.classList.remove("sel"));
          row.classList.add("sel");
          await setAudioFile(f, "search");
        } catch (e) {
          searchInfo.textContent = "Could not get it: " + e.message;
        }
        use.disabled = false;
        use.textContent = "Use";
      });
      return row;
    }

    async function runSearch(q, more) {
      if (SR.loading) return;
      SR.loading = true;
      if (!more) { SR.q = q; SR.page = 0; SR.items = []; results.textContent = ""; }
      searchInfo.textContent = more ? "Loading more…" : q ? `Searching «${q}»…` : "Loading popular sounds…";
      moreBtn.style.display = "none";
      try {
        const page = SR.page + 1;
        const url = API + "?format=json&page=" + page + (SR.q ? "&name=" + encodeURIComponent(SR.q) : "");
        const data = JSON.parse(await netCall("soundsApi", url));
        const items = (data.results || []).filter((r) => r && typeof r.sound === "string" && r.sound.startsWith("https://www.myinstants.com/media/sounds/"));
        SR.page = page;
        SR.next = !!data.next;
        SR.items.push(...items);
        items.forEach((it) => results.append(renderResult(it)));
        SR.loaded = true;
        searchInfo.textContent = SR.items.length ? (SR.q ? `${data.count || SR.items.length} results for «${SR.q}»` : "Popular sounds") : `Nothing found for «${SR.q}»`;
        moreBtn.style.display = SR.next ? "" : "none";
        log("info", "ui:sound-search", { q: SR.q, page, results: items.length });
      } catch (e) {
        searchInfo.textContent = "Search failed: " + e.message;
        log("warn", "ui:sound-search-error", e);
      }
      SR.loading = false;
    }
    qBtn.addEventListener("click", () => { qInput.blur(); runSearch(qInput.value.trim()); });
    qInput.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); qInput.blur(); runSearch(qInput.value.trim()); } });
    moreBtn.addEventListener("click", () => runSearch(SR.q, true));

    async function setAudioFile(file, from) {
      await run("audio", async () => {
        audInfo.textContent = "Reading " + file.name + "…";
        try { file = await ownCopy(file); } catch (e) { audInfo.textContent = e.message; log("error", "ui:audio-copy", e); return; }
        try {
          const a = await WAAS.probeAudio(file);
          S.audioFile = file;
          S.audioFileFrom = from;
          S.audioMode = from;
          aTrim.load(file, { duration: a.duration, peaks: a.peaks, peakMax: a.peakMax, len: from === "file" ? DEFAULT_LEN : Math.min(a.duration, 30) });
          audInfo.textContent = `${file.name} · ${fmtT(a.duration)}${a.peakMax < 0.001 ? " · seems silent" : ""}`;
          vTrim.setMuted(true);
          log("info", "ui:audio", { from, type: file.type, bytes: file.size, duration: a.duration, peak: +a.peakMax.toFixed(4) });
        } catch (e) {
          log("error", "ui:audio-error", e);
          audInfo.textContent = "Could not read it: " + e.message;
          S.audioFile = null;
          aTrim.clear();
        }
      });
    }

    // Mic recording (MediaRecorder -> webm/opus file, then trimmed like any audio file).
    const R = { mr: null, stream: null, chunks: [], t0: 0, timer: null };
    function stopRecording(discard) {
      if (!R.mr) return;
      R.discard = !!discard;
      try { R.mr.stop(); } catch (e) { /* already stopped */ }
    }
    recBtn.addEventListener("click", async () => {
      if (R.mr) { stopRecording(false); return; }
      try {
        R.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
      } catch (e) {
        log("error", "ui:mic-denied", e);
        recInfo.textContent = "Microphone not available: " + e.message;
        return;
      }
      const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm"].find((x) => window.MediaRecorder && MediaRecorder.isTypeSupported(x)) || "";
      R.mr = new MediaRecorder(R.stream, type ? { mimeType: type, audioBitsPerSecond: 128000 } : undefined);
      R.chunks = [];
      R.discard = false;
      R.mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) R.chunks.push(ev.data); };
      R.mr.onstop = () => {
        clearInterval(R.timer);
        R.stream.getTracks().forEach((tr) => tr.stop());
        const chunks = R.chunks, mime = R.mr.mimeType || "audio/webm", discard = R.discard;
        R.mr = null; R.stream = null;
        recBtn.classList.remove("live"); recBtn.textContent = "REC";
        if (discard || !chunks.length) { recInfo.textContent = "Tap to start recording. Tap again to stop."; refresh(); return; }
        const ext = /ogg/.test(mime) ? "ogg" : "webm";
        const file = new File(chunks, `recording-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.${ext}`, { type: mime.split(";")[0] });
        recInfo.textContent = "Recorded. Trim it below, or record again.";
        setAudioFile(file, "mic");
      };
      R.mr.start(250);
      R.t0 = Date.now();
      recBtn.classList.add("live"); recBtn.textContent = "STOP";
      const upd = () => {
        const s = (Date.now() - R.t0) / 1000;
        recInfo.textContent = `Recording… ${s.toFixed(1)} s (max ${MAX_RECORD} s)`;
        if (s >= MAX_RECORD) stopRecording(false);
      };
      upd();
      R.timer = setInterval(upd, 200);
      refresh();
    });

    // ---------------------------------------------------------------- parameters for the converter
    // Returns { visual, audio, fit } or { missing: "reason" }.
    function params() {
      const v = S.visual;
      if (!v) return { missing: "Choose a picture first." };
      let visual;
      if (v.kind === "video") visual = { kind: "video", file: v.file, start: vTrim.start, dur: vTrim.len };
      else if (v.kind === "gif") visual = { kind: "gif", file: v.file, start: 0, dur: v.info.duration };
      else visual = { kind: "image", file: v.file, start: 0, dur: 0 };
      let audio = null;
      if (S.audioMode === "own") {
        if (v.kind !== "video" || !S.videoAudio) return { missing: "This picture has no sound: choose an audio file or record." };
        audio = { file: v.file, start: vTrim.start, dur: vTrim.len };
      } else if ((S.audioMode === "file" || S.audioMode === "mic" || S.audioMode === "search") && S.audioFile && aTrim.loaded && S.audioFileFrom === S.audioMode) {
        audio = { file: S.audioFile, start: aTrim.start, dur: aTrim.len };
      } else if (S.audioMode === "mic" && R.mr) {
        return { missing: "Stop the recording first." };
      } else {
        return { missing: S.audioMode === "mic" ? "Record some sound." : S.audioMode === "search" ? "Pick a sound from the list («Use»)." : "Choose an audio file." };
      }
      // Automatic: a sound shorter than the picture plays over the whole picture (never cut the picture short);
      // a longer sound makes the picture loop until the sound ends.
      let fitMode = S.audioMode === "own" ? "repetir" : S.fit;
      if (fitMode === "auto") fitMode = visual.kind !== "image" && audio.dur < visual.dur - 0.05 ? "independiente" : "repetir";
      return { visual, audio, fit: fitMode };
    }
    const fileId = (x) => (x ? x.name + "|" + x.size + "|" + x.lastModified : "");
    function paramsKey() {
      const p = params();
      if (p.missing) return null;
      return JSON.stringify([p.visual.kind, fileId(p.visual.file), +p.visual.start.toFixed(3), +p.visual.dur.toFixed(3),
        fileId(p.audio.file), +p.audio.start.toFixed(3), +p.audio.dur.toFixed(3), p.fit,
        +S.crop.z.toFixed(3), +S.crop.cx.toFixed(3), +S.crop.cy.toFixed(3)]);
    }
    function stickerLength(p) {
      if (p.visual.kind === "image" || p.fit !== "independiente") return p.audio.dur;
      return p.visual.dur;
    }

    // ---------------------------------------------------------------- 3. create
    const META_KEY = "waas-metadata";
    const meta0 = store.get(META_KEY, {}) || {};
    const packInput = h("input", { type: "text", maxLength: 128, placeholder: "e.g. My sound stickers", value: meta0.pack || "" });
    const authorInput = h("input", { type: "text", maxLength: 128, placeholder: "e.g. your name", value: meta0.author || "" });
    const saveMeta = () => store.set(META_KEY, { pack: packInput.value, author: authorInput.value });
    packInput.addEventListener("change", saveMeta);
    authorInput.addEventListener("change", saveMeta);
    const accurateChk = h("input", { type: "checkbox", checked: !!store.get("waas-accurate", false), style: "width:20px;height:20px" });
    accurateChk.addEventListener("change", () => store.set("waas-accurate", accurateChk.checked));
    const createBtn = h("button", { class: "big", textContent: "Create sticker" });
    const cancelBtn = h("button", { class: "big alt", textContent: "Cancel", style: "display:none;margin-top:10px" });
    const barIn = h("div");
    const bar = h("div", { class: "bar", style: "display:none" }, barIn);
    const status = h("div", { class: "status" });
    const missing = h("div", { class: "muted", style: "margin-top:8px" });
    const resImg = h("img", { class: "preview", alt: "sticker preview" });
    const resAudio = h("audio", { preload: "auto" });
    const playBoth = h("button", { class: "btn", textContent: "▶ Play with sound" });
    const resInfo = h("div", { class: "muted", style: "margin-top:8px" });
    const staleNote = h("div", { class: "note", style: "display:none;margin-top:8px" }, "You changed something: tap «Create sticker» again to update it.");
    const result = h("div", { class: "result", style: "display:none" }, resImg, h("div", { class: "row", style: "justify-content:center" }, playBoth), resInfo, staleNote, resAudio);
    const createSection = h("section", { class: "off" }, h("h2", null, h("span", { class: "n" }, "3"), "Create"),
      h("details", null, h("summary", null, "Pack name, author and options"),
        h("label", { class: "f" }, "Pack name"), packInput, h("label", { class: "f" }, "Author"), authorInput,
        h("label", { class: "row", style: "margin-top:12px" }, accurateChk,
          h("span", null, "Accurate video frames (slower)", h("div", { class: "muted" }, "Reads every frame one by one. Use it if a video sticker looks jerky.")))),
      createBtn, cancelBtn, missing, bar, status, result);

    const setStatus = (txt, frac, isErr) => {
      status.textContent = txt || "";
      status.className = "status" + (isErr ? " err" : "");
      if (frac != null) { bar.style.display = frac > 0 && frac < 1 ? "" : "none"; barIn.style.width = Math.round(frac * 100) + "%"; }
    };
    const revoke = () => { S.urls.forEach((u) => URL.revokeObjectURL(u)); S.urls = []; };

    createBtn.addEventListener("click", async () => {
      const p = params();
      if (p.missing) return;
      if (R.mr) stopRecording(false);
      vTrim.stop(); aTrim.stop();
      const key = paramsKey();
      try {
        const res = await run("create", async (signal) => {
          setStatus("Reading frames…", 0.01);
          const an = await WAAS.analyze({ ...p, mode: { ...S.crop }, captureMethod: accurateChk.checked ? "saltos" : "reproduccion", signal, onProgress: (txt, f) => setStatus(txt, 0.02 + f * 0.48) });
          try {
            if (!an.auto) throw new Error("This clip does not fit WhatsApp's 1 MB limit even at the lowest quality. Make it shorter.");
            return await WAAS.create(an, {
              side: an.auto.side, fps: an.auto.fps, audio: p.audio, packName: packInput.value, publisher: authorInput.value,
              onProgress: (txt, f) => setStatus(txt, 0.5 + f * 0.5), signal,
            });
          } finally {
            WAAS.release(an);
          }
        });
        saveMeta();
        S.result = res;
        S.resultKey = key;
        const u1 = URL.createObjectURL(res.webp), u2 = URL.createObjectURL(res.ogg);
        S.urls.push(u1, u2);
        resImg.src = u1;
        resAudio.src = u2;
        const i = res.info;
        resInfo.textContent = `${fmtT(i.duracion)} · ${i.lado} px${i.fps ? " · " + i.fps + " fps" : ""} · sticker ${fmtB(i.webpBytes)} · sound ${fmtB(i.oggBytes)}`;
        setStatus("Sticker ready. Check it, then send it below.", 1);
        result.style.display = "";
        setTimeout(() => sendSection.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
      } catch (e) {
        setStatus(e.name === "AbortError" ? "Cancelled." : "Error: " + friendly(e), 0, e.name !== "AbortError");
      }
      refresh();
    });
    cancelBtn.addEventListener("click", () => { if (G.abort) G.abort.abort(); });
    playBoth.addEventListener("click", () => {
      if (!S.result) return;
      const u = resImg.src;
      resImg.src = "";
      resImg.src = u;
      resAudio.currentTime = 0;
      resAudio.play().catch((e) => log("warn", "ui:play-result", e));
    });

    // ---------------------------------------------------------------- 4. send
    const chatName = h("span");
    const sendOpenBtn = h("button", { class: "big" }, "Send to open chat ", chatName);
    const sendFwdBtn = h("button", { class: "big alt", textContent: "Send to «You», then choose chats…" });
    const sendSelfBtn = h("button", { class: "big alt", textContent: "Only save to «You» chat" });
    const saveBtn = h("button", { class: "big alt", textContent: "Save files to Downloads" });
    const sendStatus = h("div", { class: "status" });
    const waNote = h("div", { class: "note" });
    const sendSection = h("section", { class: "off" }, h("h2", null, h("span", { class: "n" }, "4"), "Send"),
      waNote, h("div", { class: "stack" }, sendOpenBtn, sendFwdBtn, sendSelfBtn, saveBtn), sendStatus,
      h("div", { class: "muted", style: "margin-top:10px" },
        "Tip: to keep a sticker for later, send it to «You», then long-press it in WhatsApp and add it to favourites."));

    const activeChatName = () => {
      try {
        const c = WAAS.waReady && WAAS.wa.getActiveChat();
        return c ? String(c.formattedTitle || c.name || (c.contact && c.contact.name) || "chat") : null;
      } catch (e) { return null; }
    };

    async function send(dest, forward) {
      if (!S.result) return;
      sendStatus.className = "status";
      try {
        await run("send", async () => {
          const i = S.result.info;
          if (packInput.value.trim() !== (i.paquete || "") || authorInput.value.trim() !== (i.autor || "")) {
            S.result.webp = await WAAS.retagWebp(S.result.webp, { packName: packInput.value, publisher: authorInput.value, soundSha: i.soundSha256 });
            i.paquete = packInput.value.trim(); i.autor = authorInput.value.trim();
          }
          saveMeta();
          await WAAS.wa.publish(S.result, { destino: dest, abrirReenviar: forward, onProgress: (txt) => { sendStatus.textContent = txt; } });
        });
        sendStatus.textContent = forward ? "Sent. Pick the chats in WhatsApp's Forward window." : "Sent ✓";
        if (forward || dest === "abierto") {
          hide();
          toast(forward ? "Choose chats to forward to" : "Sticker sent");
        }
      } catch (e) {
        sendStatus.textContent = "Could not send: " + e.message;
        sendStatus.className = "status err";
      }
    }
    sendOpenBtn.addEventListener("click", () => send("abierto", false));
    sendFwdBtn.addEventListener("click", () => send("propio", true));
    sendSelfBtn.addEventListener("click", () => send("propio", false));
    saveBtn.addEventListener("click", async () => {
      if (!S.result) return;
      const base = baseName(S.visual && S.visual.file) + "-sound";
      const A = bridge();
      try {
        if (A && A.saveFile) {
          const e1 = A.saveFile(base + ".webp", "image/webp", await toB64(S.result.webp));
          const e2 = A.saveFile(base + ".ogg", "audio/ogg", await toB64(S.result.ogg));
          if (e1 || e2) throw new Error(e1 || e2);
          sendStatus.className = "status";
          sendStatus.textContent = "Saved to Downloads/AudioStickers (" + base + ".webp and .ogg).";
        } else {
          download(S.result.webp, base + ".webp");
          download(S.result.ogg, base + ".ogg");
        }
      } catch (e) {
        sendStatus.className = "status err";
        sendStatus.textContent = "Could not save: " + e.message;
      }
    });

    // ---------------------------------------------------------------- frame
    const waChip = h("span", { class: "chip" });
    const closeBtn = h("button", { class: "x", textContent: "×", title: "Close" });
    const logBtn = h("button", { class: "link", textContent: "Share debug log" });
    const sheet = h("div", { class: "sheet" },
      h("header", null, h("h1", null, "Audio sticker"), waChip, closeBtn),
      h("div", { class: "body" }, picSection, soundSection, createSection, sendSection,
        h("footer", { class: "foot" }, logBtn, h("span", { class: "muted" }, "v" + WAAS.VERSION))));
    root.append(sheet);
    closeBtn.addEventListener("click", () => hide());
    logBtn.addEventListener("click", () => shareLog());

    // ---------------------------------------------------------------- refresh
    refreshers.add(() => {
      const busy = G.busy;
      const v = S.visual;
      picBtn.disabled = busy;
      picBtn.textContent = v ? "Change picture" : "Choose photo, GIF or video";
      framing.style.display = v ? "" : "none";
      fitBtn.classList.toggle("on", !!v && sameCrop(S.crop, FIT()));
      fillBtn.classList.toggle("on", !!v && sameCrop(S.crop, FILL()));
      fitBtn.disabled = fillBtn.disabled = busy;

      soundSection.classList.toggle("off", !v);
      const ownOk = !!(v && v.kind === "video" && S.videoAudio);
      ownBtn.disabled = busy || !ownOk;
      fileBtn.disabled = micBtn.disabled = busy && !R.mr;
      if (S.audioMode === "own" && !ownOk && v) S.audioMode = "file";
      ownBtn.classList.toggle("on", S.audioMode === "own");
      fileBtn.classList.toggle("on", S.audioMode === "file");
      micBtn.classList.toggle("on", S.audioMode === "mic");
      webBtn.classList.toggle("on", S.audioMode === "search");
      webBtn.disabled = busy;
      searchBox.style.display = S.audioMode === "search" ? "" : "none";
      ownNote.style.display = S.audioMode === "own" ? "" : "none";
      const showTrim = (S.audioMode === "file" || S.audioMode === "mic" || S.audioMode === "search") && S.audioFile && S.audioFileFrom === S.audioMode;
      root.querySelector(".fileui").style.display = S.audioMode === "file" || showTrim ? "" : "none";
      const L = pictureLen();
      matchBtn.parentNode.style.display = showTrim && L > 0 ? "" : "none";
      matchBtn.textContent = "⟷ Match picture length (" + fmtT(L) + ")";
      matchBtn.disabled = busy;
      const matched = showTrim && L > 0 && Math.abs(aTrim.len - L) < 0.02;
      matchInfo.textContent = matched ? "✓ Same length" : showTrim && aTrim.dur < L - 0.02 ? `Sound is only ${fmtT(aTrim.dur)}` : "";
      matchInfo.className = "grow " + (matched ? "ok" : "muted");
      audPick.style.display = S.audioMode === "file" ? "" : "none";
      audInfo.style.display = showTrim || S.audioMode === "file" ? "" : "none";
      if (!showTrim && aWrap.style.display !== "none") aTrim.stop();
      aWrap.style.display = showTrim ? "" : "none";
      if (showTrim) requestAnimationFrame(aTrim.drawWave);
      recBox.style.display = S.audioMode === "mic" ? "" : "none";
      audPick.disabled = busy;
      fitWrap.style.display = v && v.kind !== "image" && S.audioMode !== "own" ? "" : "none";
      fitSel.value = S.fit;

      const p = params();
      soundSummary.textContent = p.missing ? "" : `Sticker length: ${fmtT(stickerLength(p))}` + (p.visual.kind !== "image" && Math.abs(p.visual.dur - p.audio.dur) > 0.05 ? ` (picture ${fmtT(p.visual.dur)}, sound ${fmtT(p.audio.dur)})` : "");

      createSection.classList.toggle("off", !!p.missing && !S.result);
      missing.textContent = p.missing && v ? p.missing : "";
      const stale = !!S.result && S.resultKey !== paramsKey();
      createBtn.disabled = busy || !!p.missing;
      createBtn.textContent = S.result ? (stale ? "Create sticker again" : "✓ Created — create again") : "Create sticker";
      cancelBtn.style.display = busy && G.abort && WAAS.activeRun && /^create/.test(WAAS.activeRun) ? "" : "none";
      staleNote.style.display = stale ? "" : "none";
      result.style.opacity = stale ? ".5" : "";

      sendSection.classList.toggle("off", !S.result);
      const chat = activeChatName();
      chatName.textContent = chat ? "(" + chat.slice(0, 28) + ")" : "";
      sendOpenBtn.disabled = busy || !S.result || !WAAS.waReady || !chat;
      sendFwdBtn.disabled = sendSelfBtn.disabled = busy || !S.result || !WAAS.waReady;
      saveBtn.disabled = busy || !S.result;
      waNote.textContent = WAAS.waReady ? (chat ? "" : "No chat is open in WhatsApp: close this panel and open one to use «Send to open chat».")
        : "WhatsApp is not connected yet. Close this panel and link your phone (Link with phone number), then come back.";
      waNote.style.display = waNote.textContent ? "" : "none";
      waChip.textContent = WAAS.waReady ? "WhatsApp ✓" : "WhatsApp: not linked";
      waChip.className = "chip" + (WAAS.waReady ? " ok" : "");
      sheet.classList.toggle("dark", isDark());
    });

    // ---------------------------------------------------------------- open / close
    let visible = false;
    function show() {
      fit();
      host.style.display = "";
      visible = true;
      refresh();
      try { bridge() && bridge().panelVisible(true); } catch (e) { /* ignore */ }
    }
    function hide() {
      vTrim.stop(); aTrim.stop();
      try { resAudio.pause(); } catch (e) { /* ignore */ }
      host.style.display = "none";
      visible = false;
      try { bridge() && bridge().panelVisible(false); } catch (e) { /* ignore */ }
    }
    function toast(txt) {
      try { if (bridge()) bridge().toast(txt); } catch (e) { /* ignore */ }
    }

    async function shareLog() {
      let caps = null;
      try { caps = await WAAS.capabilities(); } catch (e) { caps = { error: e.message }; }
      let diag = null;
      try { diag = WAAS.waReady ? await WAAS.wa.diagnose() : null; } catch (e) { diag = { error: e.message }; }
      const content = JSON.stringify({ exported: new Date().toISOString(), version: WAAS.VERSION, ua: navigator.userAgent, screen: [screen.width, screen.height, innerWidth, innerHeight, devicePixelRatio], waReady: WAAS.waReady, caps, diag, entries: WAAS.getFullLog() }, null, 1);
      const name = "audio-stickers-log-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + ".json";
      const A = bridge();
      if (A && A.shareText) A.shareText(name, content);
      else download(new Blob([content], { type: "application/json" }), name);
    }

    // Files shared to the app from the gallery (Android share sheet).
    async function pullShared() {
      const A = bridge();
      if (!A || !A.takeShared) return;
      let items = [];
      try { items = JSON.parse(A.takeShared() || "[]"); } catch (e) { items = []; }
      if (!items.length) return;
      show();
      for (const it of items) {
        try {
          const r = await fetch(it.url);
          if (!r.ok) throw new Error("HTTP " + r.status);
          const blob = await r.blob();
          const file = new File([blob], it.name || "shared", { type: it.type || blob.type });
          log("info", "ui:shared", { type: file.type, bytes: file.size });
          if (isAudioFile(file) && !isVideoFile(file)) { S.audioMode = "file"; await setAudioFile(file, "file"); }
          else if (!S.visual || !isAudioFile(file)) await setVisual(file);
        } catch (e) {
          log("error", "ui:shared-error", e);
          picInfo.textContent = "Could not open the shared file: " + e.message;
        }
      }
      refresh();
    }

    WAAS.onReady && WAAS.onReady(refresh);
    setInterval(() => { if (visible && !G.busy) refresh(); }, 2000);

    WAAS.ui = {
      show, hide, shareLog, pullShared,
      toggle: () => (visible ? hide() : show()),
      back: () => { if (visible) { hide(); return true; } return false; },
      get visible() { return visible; },
      _state: S,
      _root: root,
      _vTrim: vTrim,
      _aTrim: aTrim,
    };
    refresh();
    log("info", "ui:mounted", { scale: host.style.zoom });
    setTimeout(pullShared, 500);
  }

  WAAS.mountUI = mount;
})();
