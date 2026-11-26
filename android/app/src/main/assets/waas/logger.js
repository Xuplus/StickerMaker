// Event and error log, kept in memory (and the last entries in localStorage) so it can be shared
// from the panel when something fails. Phone numbers and long ids are masked.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.log) return;

  WAAS.VERSION = (window.WAAS_PLATFORM && window.WAAS_PLATFORM.appVersion) || "dev";
  WAAS.sessionId = Math.random().toString(36).slice(2, 10);
  WAAS.entries = [];
  WAAS.activeRun = null;
  const MAX_MEM = 3000;
  const STORE_KEY = "waas-log";
  const STORE_MAX = 600;
  const listeners = new Set();

  function maskIds(s) {
    return String(s).replace(/\d{7,}/g, (m) => "…" + m.slice(-3));
  }

  function sanitize(value, depth = 0) {
    if (value == null) return value;
    if (depth > 4) return "[max depth]";
    if (value instanceof Error || (value && typeof value === "object" && "stack" in value && "message" in value)) {
      return { name: value.name, message: maskIds(String(value.message)), stack: maskIds(String(value.stack || "")).slice(0, 3000) };
    }
    if (typeof Blob !== "undefined" && value instanceof Blob) return { blob: true, size: value.size, type: value.type };
    if (value instanceof ArrayBuffer) return { arrayBuffer: value.byteLength };
    if (ArrayBuffer.isView(value)) return { bytes: value.byteLength };
    if (typeof value === "string") return maskIds(value.length > 3000 ? value.slice(0, 3000) + "…" : value);
    if (typeof value === "number" || typeof value === "boolean") return value;
    if (typeof value === "bigint") return String(value);
    if (typeof value === "function") return "[function " + (value.name || "anonymous") + "]";
    if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitize(v, depth + 1));
    if (typeof value === "object") {
      const out = {};
      let n = 0;
      for (const k of Object.keys(value)) {
        if (n++ > 60) { out["…"] = "more keys omitted"; break; }
        try { out[k] = sanitize(value[k], depth + 1); } catch (e) { out[k] = "[unreadable]"; }
      }
      return out;
    }
    return String(value);
  }

  let persistTimer = null;
  function persist() {
    persistTimer = null;
    try {
      let prev = [];
      try { prev = JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); } catch (e) { prev = []; }
      const fresh = WAAS.entries.filter((e) => !e._saved);
      fresh.forEach((e) => { e._saved = true; });
      const all = prev.concat(fresh.map(({ _saved, ...rest }) => rest)).slice(-STORE_MAX);
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch (e) { /* storage full or unavailable */ }
  }

  function log(level, event, data) {
    const entry = { ts: new Date().toISOString(), level, event, run: WAAS.activeRun, session: WAAS.sessionId, data: sanitize(data) };
    WAAS.entries.push(entry);
    if (WAAS.entries.length > MAX_MEM) WAAS.entries.splice(0, WAAS.entries.length - MAX_MEM);
    if (!persistTimer) persistTimer = setTimeout(persist, 1500);
    try { console.debug("[WAAS]", level, event, entry.data ?? ""); } catch (e) { /* ignore */ }
    for (const l of listeners) { try { l(entry); } catch (e) { /* ignore */ } }
    return entry;
  }

  WAAS.log = log;
  WAAS.info = (event, data) => log("info", event, data);
  WAAS.warn = (event, data) => log("warn", event, data);
  WAAS.error = (event, data) => log("error", event, data);
  WAAS.onLog = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  WAAS.maskIds = maskIds;

  WAAS.run = async function (name, fn) {
    const prev = WAAS.activeRun;
    const id = name + "-" + Date.now().toString(36);
    WAAS.activeRun = id;
    const t0 = performance.now();
    log("info", name + ":start", null);
    try {
      const r = await fn();
      log("info", name + ":end", { ms: Math.round(performance.now() - t0) });
      return r;
    } catch (err) {
      log("error", name + ":error", { ms: Math.round(performance.now() - t0), error: err });
      throw err;
    } finally {
      WAAS.activeRun = prev;
    }
  };

  // Full log: entries stored by earlier sessions plus the ones from this session.
  WAAS.getFullLog = function () {
    persist();
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); } catch (e) { return WAAS.entries.slice(); }
  };
  WAAS.clearLog = function () {
    WAAS.entries.length = 0;
    try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
  };

  window.addEventListener("error", (ev) => {
    if (!WAAS.activeRun) return;
    log("error", "page-error", { message: ev.message, file: ev.filename, line: ev.lineno, col: ev.colno, error: ev.error });
  }, true);
  window.addEventListener("unhandledrejection", (ev) => {
    if (!WAAS.activeRun) return;
    log("error", "unhandled-rejection", { reason: ev.reason });
  });

  log("info", "logger:ready", { version: WAAS.VERSION, url: location.href, ua: navigator.userAgent });
})();
