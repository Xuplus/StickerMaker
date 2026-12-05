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

  // The sticker panel is a phone screen on top of WhatsApp Web: while it is open, the page can't be zoomed
  // (and is shown at its normal size). WhatsApp Web keeps its zoom otherwise. The app also turns pinch-zoom off.
  WAAS.lockZoom = (on) => {
    if (!P.layoutWidth) return;
    const fit = screen.width ? +(screen.width / P.layoutWidth).toFixed(4) : 0;
    const content = on && fit ? `width=${P.layoutWidth}, initial-scale=${fit}, minimum-scale=${fit}, maximum-scale=${fit}, user-scalable=no`
      : `width=${P.layoutWidth}, user-scalable=yes`;
    document.querySelectorAll('meta[name="viewport"]').forEach((m) => { m.content = content; });
  };

  WAAS.waReady = false;
  const readyListeners = new Set();
  WAAS.onReady = (fn) => { if (WAAS.waReady) fn(); else readyListeners.add(fn); };

  // Waits until WhatsApp Web has loaded AND is linked to a phone (on the login page its code loads too, and
  // nothing can be sent). No time limit: linking can take a while; it slows down after a quarter of an hour.
  async function waitForWA() {
    const t0 = Date.now();
    let loaded = 0, told = false;
    for (;;) {
      try {
        if (WAAS.wa && WAAS.wa.hasLoader()) {
          const CC = WAAS.wa.ns("WAWebChatCollection");
          if (CC && CC.ChatCollection) {
            if (!loaded) loaded = Date.now();
            const via = WAAS.wa.linked();
            if (via) return { ms: Date.now() - t0, via };
            if (!told && Date.now() - loaded > 3000) { told = true; WAAS.info("wa:not-linked", { ms: Date.now() - t0, url: location.href.split("?")[0] }); }
          }
        }
      } catch (e) { /* still loading */ }
      await new Promise((r) => setTimeout(r, Date.now() - t0 > 15 * 60 * 1000 ? 3000 : 1000));
    }
  }

  const whenBody = (fn) => {
    if (document.body) return fn();
    document.addEventListener("DOMContentLoaded", fn, { once: true });
  };

  whenBody(async () => {
    try { WAAS.mountUI(); } catch (e) { WAAS.error("ui:mount-error", e); }
    try {
      const { ms, via } = await waitForWA();
      WAAS.info("wa:ready", { ms, via });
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
