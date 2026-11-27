// Theme: Auto (follows the phone), Light or Dark, for the panel and for WhatsApp Web itself.
// WhatsApp Web's theme setting «System default» (its default) follows matchMedia("(prefers-color-scheme: dark)").
// Inside the app's WebView that query reflects the app's Android theme, not the phone's dark mode, so it is
// answered here from the chosen theme, and WhatsApp is told when it changes (no reload needed).
// Runs before WhatsApp's own scripts (document-start injection).
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.theme) return;
  const MODES = ["auto", "light", "dark"];
  const bridge = () => window.WAASAndroid || null;
  const nativeMM = typeof window.matchMedia === "function" ? window.matchMedia.bind(window) : null;
  const realDark = () => { try { return !!nativeMM && nativeMM("(prefers-color-scheme: dark)").matches; } catch (e) { return false; } };

  let mode = "auto", systemDark = false, fromApp = false;
  try {
    const A = bridge();
    if (A && typeof A.getTheme === "function") {
      const t = JSON.parse(A.getTheme());
      mode = t.mode;
      systemDark = !!t.systemDark;
      fromApp = true;
    }
  } catch (e) { /* no bridge yet */ }
  if (!fromApp) {
    try { mode = JSON.parse(localStorage.getItem("waas-theme")) || "auto"; } catch (e) { mode = "auto"; }
    systemDark = realDark();
  }
  if (!MODES.includes(mode)) mode = "auto";
  const dark = () => mode === "dark" || (mode === "auto" && systemDark);

  // ---- prefers-color-scheme answered from the chosen theme
  const SIMPLE = /^\s*\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)\s*$/i;
  const queries = new Map(); // one object per query text (no leak however often the page asks)
  class ColorSchemeQuery extends EventTarget {
    constructor(media, want) { super(); this.media = media; this._want = want; this.onchange = null; this._last = this.matches; }
    get matches() { return dark() === (this._want === "dark"); }
    addListener(fn) { if (fn) this.addEventListener("change", fn); }
    removeListener(fn) { if (fn) this.removeEventListener("change", fn); }
  }
  if (nativeMM) {
    window.matchMedia = function matchMedia(q) {
      const m = SIMPLE.exec(String(q));
      if (!m) return nativeMM(q);
      const key = m[1].toLowerCase();
      if (!queries.has(key)) queries.set(key, new ColorSchemeQuery(`(prefers-color-scheme: ${key})`, key));
      return queries.get(key);
    };
  }

  const listeners = new Set();
  function changed() {
    for (const q of queries.values()) {
      const now = q.matches;
      if (now === q._last) continue;
      q._last = now;
      const ev = new Event("change");
      Object.defineProperty(ev, "matches", { value: now });
      Object.defineProperty(ev, "media", { value: q.media });
      try { q.dispatchEvent(ev); } catch (e) { /* page listener failed */ }
      try { if (typeof q.onchange === "function") q.onchange.call(q, ev); } catch (e) { /* ignore */ }
    }
    listeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
  }
  // Outside the app (tests, desktop), «Auto» follows the browser's own setting.
  if (!fromApp && nativeMM) {
    try { nativeMM("(prefers-color-scheme: dark)").addEventListener("change", (e) => { systemDark = e.matches; if (mode === "auto") changed(); }); } catch (e) { /* old browser */ }
  }

  WAAS.theme = {
    MODES,
    get mode() { return mode; },
    get dark() { return dark(); },
    // fromApp: the change came from the app's menu (already saved there).
    set(m, fromAppMenu) {
      if (!MODES.includes(m)) return;
      mode = m;
      const A = bridge();
      if (!fromAppMenu) {
        if (fromApp && A && typeof A.setTheme === "function") { try { A.setTheme(m); } catch (e) { /* ignore */ } }
        else { try { localStorage.setItem("waas-theme", JSON.stringify(m)); } catch (e) { /* no storage */ } }
      }
      if (WAAS.log) WAAS.log("info", "theme", { mode, dark: dark() });
      changed();
    },
    // The phone switched dark mode on or off (called by the app).
    _system(d) { systemDark = !!d; if (mode === "auto") changed(); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
})();
