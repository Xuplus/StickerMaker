// Start-up: sets the page width, waits for WhatsApp Web to load, mounts the panel and turns on
// sound-sticker playback for this browser session.
(() => {
  const WAAS = window.WAAS;
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  if (!WAAS || WAAS._started) return;
  WAAS._started = true;
  const P = window.WAAS_PLATFORM || {};

  // WhatsApp Web is a desktop site: render it at a fixed width that the WebView scales to the screen.
  if (P.layoutWidth) {
    const content = `width=${P.layoutWidth}, user-scalable=yes`;
    const meta = document.createElement("meta");
    meta.name = "viewport";
    meta.content = content;
    const place = () => {
      const head = document.head;
      if (head && meta.parentNode !== head) head.prepend(meta);
      // WhatsApp might add its own viewport tag: keep ours.
      document.querySelectorAll('meta[name="viewport"]').forEach((m) => { if (m !== meta) m.content = content; });
    };
    if (document.documentElement) document.documentElement.prepend(meta);
    const mo = new MutationObserver(() => { if (document.head && meta.parentNode !== document.head) place(); });
    mo.observe(document, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", () => { place(); setTimeout(() => mo.disconnect(), 5000); }, { once: true });
  }

  WAAS.waReady = false;
  const readyListeners = new Set();
  WAAS.onReady = (fn) => { if (WAAS.waReady) fn(); else readyListeners.add(fn); };

  async function waitForWA(maxMs = 15 * 60 * 1000) {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      try {
        if (WAAS.wa && WAAS.wa.hasLoader()) {
          const CC = WAAS.wa.ns("WAWebChatCollection");
          if (CC && CC.ChatCollection) return Date.now() - t0;
        }
      } catch (e) { /* still loading or logged out */ }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error(T("WhatsApp Web did not finish loading (logged out, or WhatsApp changed its code)"));
  }

  const whenBody = (fn) => {
    if (document.body) return fn();
    document.addEventListener("DOMContentLoaded", fn, { once: true });
  };

  whenBody(async () => {
    try { WAAS.mountUI(); } catch (e) { WAAS.error("ui:mount-error", e); }
    try {
      const ms = await waitForWA();
      WAAS.info("wa:ready", { ms });
      WAAS.waReady = true;
      readyListeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
      readyListeners.clear();
      // Account options (AB props) arrive a few seconds after the UI: then enable sound stickers locally,
      // so received ones also play here.
      setTimeout(() => {
        try { WAAS.wa.forceSoundStickers(); } catch (e) { WAAS.warn("gating:startup", e); }
      }, 8000);
    } catch (e) {
      WAAS.error("wa:not-ready", e);
    }
  });
})();
