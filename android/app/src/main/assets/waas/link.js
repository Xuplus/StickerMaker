// Linking WhatsApp: a guide on WhatsApp Web's login page, for people who have not linked the app yet.
// It watches the page and moves on by itself: 1. tap «Log in with phone number» → 2. type your number →
// 3. type the 8-character code in WhatsApp on the phone → linked. WhatsApp Web's page can change at any time,
// so everything it finds there is optional: the steps make sense even if nothing is found.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.link) return;
  const P = window.WAAS_PLATFORM || {};
  const T = WAAS.T || ((s) => s);
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));
  const bridge = () => window.WAASAndroid || null;
  const buzz = (k) => { try { const A = bridge(); if (A && A.haptic) A.haptic(k); } catch (e) { /* no app */ } };

  // ---------------------------------------------------------------- what the page shows
  const ours = (el) => !!(el && el.closest && el.closest("#waas-root, #waas-link"));
  const shown = (el) => { if (!el || ours(el)) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // «Log in with phone number» / «Link with phone number instead», in English or Spanish.
  const PHONE_LINK = /(log\s?in|link|sign\s?in|connect).{0,24}phone\s?number|phone\s?number\s+instead|(iniciar\s+sesi[oó]n|inicia\s+sesi[oó]n|vincular|conectar).{0,30}(n[uú]mero|tel[eé]fono)/i;
  function phoneLink() {
    for (const el of document.querySelectorAll('a, button, [role="button"], [role="link"]')) {
      const t = (el.textContent || "").trim();
      if (t.length < 60 && PHONE_LINK.test(t) && shown(el)) return el;
    }
    return null;
  }
  function phoneInput() {
    for (const el of document.querySelectorAll('input[type="tel"], input[inputmode="tel"], input[aria-label], input[type="text"]')) {
      if (!shown(el)) continue;
      const label = (el.getAttribute("aria-label") || "") + " " + (el.getAttribute("placeholder") || "");
      if (el.type === "tel" || el.inputMode === "tel" || /phone|tel[eé]fono|n[uú]mero/i.test(label)) return el;
    }
    return null;
  }
  // The code: an element holding exactly 8 letters/digits, usually one box per character.
  function linkCode() {
    const tagged = document.querySelector("[data-link-code]");
    if (tagged) {
      const c = (tagged.getAttribute("data-link-code") || tagged.textContent || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      if (c.length === 8) return c;
    }
    for (const el of document.querySelectorAll("div, span, section")) {
      if (el.childElementCount < 2 || el.childElementCount > 12 || ours(el)) continue;
      const raw = el.textContent || "";
      if (raw.length > 24) continue;
      const c = raw.replace(/[\s\-–·]/g, "");
      if (/^[A-Z0-9]{8}$/.test(c) && /[A-Z]/.test(c) && shown(el)) return c;
    }
    return "";
  }
  // «Log in with QR code» (back from the phone-number screens), in English or Spanish.
  const QR_LINK = /(log\s?in|link|sign\s?in).{0,20}QR|(iniciar\s+sesi[oó]n|vincular).{0,24}QR/i;
  function qrLink() {
    for (const el of document.querySelectorAll('a, button, [role="button"], [role="link"]')) {
      const t = (el.textContent || "").trim();
      if (t.length < 60 && QR_LINK.test(t) && shown(el)) return el;
    }
    return null;
  }
  // What WhatsApp's page shows, for the debug log (so a log says why the guide did or didn't help).
  // Only WhatsApp's own button and heading texts: this runs while not linked, so there are no chats.
  function pageSummary() {
    const txt = (el) => (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 50);
    const vis = (sel) => [...document.querySelectorAll(sel)].filter(shown);
    return {
      url: location.pathname + (location.search.includes("post_logout") ? "?post_logout" : ""),
      headings: vis("h1, h2, h3").map(txt).filter(Boolean).slice(0, 6),
      buttons: vis('a, button, [role="button"], [role="link"]').map(txt).filter(Boolean).slice(0, 14),
      inputs: vis("input").map((i) => [i.type, i.getAttribute("aria-label") || i.getAttribute("placeholder") || ""].join(":")).slice(0, 4),
      canvases: vis("canvas").map((c) => c.getAttribute("aria-label") || (c.closest("[data-ref]") ? "data-ref" : "?")).slice(0, 4),
      found: { qr: qrShown(), phoneLink: !!phoneLink(), phoneInput: !!phoneInput(), code: !!linkCode(), qrLink: !!qrLink() },
    };
  }
  const qrShown = () => [...document.querySelectorAll("canvas[aria-label], [data-ref] canvas")]
    .some((c) => shown(c) && (c.closest("[data-ref]") || /scan|qr|escan/i.test(c.getAttribute("aria-label") || "")));

  // ---------------------------------------------------------------- the card
  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: system-ui, -apple-system, Roboto, "Segoe UI", sans-serif; -webkit-tap-highlight-color: transparent; }
  .wrap { --card:#ffffff; --fg:#111214; --muted:#6c6c70; --fill:rgba(118,118,128,.12); --line:rgba(60,60,67,.16); --accent:#008069; --accent-fg:#fff; --ink:#006654; --tint:rgba(0,128,105,.11);
          --shadow:0 12px 36px rgba(0,0,0,.22), 0 1px 3px rgba(0,0,0,.1); position: absolute; inset: 0; pointer-events: none; color: var(--fg); font-size: 15px; line-height: 1.4; }
  .wrap.dark { --card:#1c1c1e; --fg:#f5f5f7; --muted:#98989f; --fill:rgba(118,118,128,.24); --line:rgba(84,84,88,.6); --accent:#21c063; --accent-fg:#04140b; --ink:#21c063; --tint:rgba(33,192,99,.16);
          --shadow:0 12px 36px rgba(0,0,0,.7); }
  .card { position: absolute; left: 12px; right: 12px; bottom: 12px; max-height: 72%; overflow-y: auto; pointer-events: auto; background: var(--card); border-radius: 22px;
          padding: 16px 16px 14px; box-shadow: var(--shadow); animation: up .38s cubic-bezier(.2,.85,.3,1); }
  @keyframes up { from { transform: translateY(110%); } to { transform: none; } }
  .top { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
  .top .badge { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 11px; background: var(--tint); color: var(--accent); flex: none; }
  .top h2 { flex: 1; margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -.01em; }
  .top small { display: block; font-size: 13px; font-weight: 500; color: var(--muted); letter-spacing: 0; }
  .icon { width: 36px; height: 36px; border: none; border-radius: 18px; background: var(--fill); color: var(--muted); display: inline-flex; align-items: center; justify-content: center; flex: none; padding: 0; }
  svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .dots { display: flex; gap: 6px; margin: 2px 0 12px; }
  .dots i { height: 5px; flex: 1; border-radius: 3px; background: var(--fill); }
  .dots i.on { background: var(--accent); }
  p { margin: 0 0 10px; }
  .muted { color: var(--muted); font-size: 14px; }
  b.ui { font-weight: 650; }
  .code { display: flex; justify-content: center; gap: 6px; margin: 6px 0 12px; font-size: 26px; font-weight: 700; letter-spacing: .06em; font-variant-numeric: tabular-nums; }
  .code span { padding: 6px 10px; border-radius: 10px; background: var(--fill); }
  .row { display: flex; gap: 8px; margin: 4px 0 10px; }
  button { font: inherit; cursor: pointer; transition: transform .14s, opacity .15s; }
  button:active { transform: scale(.97); }
  .big { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 10px 14px; border: none; border-radius: 15px;
         background: var(--accent); color: var(--accent-fg); font-size: 16px; font-weight: 600; }
  .big.alt { background: var(--tint); color: var(--ink); }
  ol { margin: 0 0 10px; padding-left: 22px; }
  ol li { margin: 3px 0; }
  .more { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 40px; margin-top: 4px; padding: 8px 0 0; border: none; border-top: .5px solid var(--line);
          border-radius: 0; background: none; color: var(--ink); font-size: 15px; font-weight: 600; text-align: left; }
  .more svg { margin-left: auto; color: var(--muted); }
  .box { margin-top: 6px; padding: 12px 14px; border-radius: 14px; background: var(--fill); }
  .box p:last-child, .box ol:last-child { margin-bottom: 0; }
  .pill { position: absolute; left: 12px; bottom: 12px; pointer-events: auto; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 8px 16px 8px 12px;
          border: none; border-radius: 22px; background: var(--card); color: var(--fg); font-size: 15px; font-weight: 600; box-shadow: var(--shadow); }
  .pill svg { color: var(--accent); }
  .ring { position: absolute; border-radius: 14px; box-shadow: 0 0 0 3px #21c063, 0 0 0 9999px rgba(0,0,0,.16); pointer-events: none; animation: pulse 1.4s ease-in-out infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 6px rgba(33,192,99,.55), 0 0 0 9999px rgba(0,0,0,.16); } }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  `;
  const NS = "http://www.w3.org/2000/svg";
  const svg = (...d) => { const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    for (const x of d) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", x); s.append(p); } return s; };
  const IC = {
    link: () => svg("M10 13.5a4.5 4.5 0 0 0 6.4.3l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2", "M14 10.5a4.5 4.5 0 0 0-6.4-.3l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"),
    down: () => svg("M6 9l6 6 6-6"), up: () => svg("M6 15l6-6 6 6"), copy: () => svg("M9 9h10v11H9z", "M5 15V4h10"),
    open: () => svg("M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"), tap: () => svg("M9 11V5.5a1.5 1.5 0 0 1 3 0V11", "M12 10.5V9a1.5 1.5 0 0 1 3 0v2", "M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a5.5 5.5 0 0 1-4.3-2.1L4.5 15.5a1.5 1.5 0 0 1 2.3-1.9L9 16"),
    check: () => svg("M5 12.5l4.5 4.5L19 7.5"),
  };
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null) continue;
      if (k === "class") el.className = v; else if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  // «A» → bold UI label inside a sentence: "Tap {0} on this page." with {0} = «Log in with phone number».
  const say = (txt, ...labels) => {
    const parts = txt.split(/\{(\d)\}/);
    return parts.map((x, i) => (i % 2 ? h("b", { class: "ui" }, labels[+x]) : x));
  };

  const L = { awake: false, state: "none", shownAt: 0, collapsed: false, dismissed: false, code: "", host: null, root: null, wrap: null, timer: 0, sawLogin: false, doneTimer: 0, key: "" };
  function mount() {
    if (L.host) return;
    // The layer covers the screen but lets every touch through to WhatsApp's page (pointer-events: none);
    // only the card and the small button take touches.
    const host = h("div", { id: "waas-link", style: "position:fixed;left:0;top:0;z-index:2147482000;display:none;pointer-events:none" });
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; } catch (e) { root.append(h("style", null, CSS)); }
    L.wrap = h("div", { class: "wrap" });
    root.append(L.wrap);
    L.host = host; L.root = root;
    const fit = () => {
      const k = P.android && screen.width ? Math.max(1, window.innerWidth / screen.width) : 1;
      host.style.zoom = String(k);
      host.style.width = window.innerWidth / k + "px";
      host.style.height = window.innerHeight / k + "px";
      L.k = k;
    };
    window.addEventListener("resize", () => { fit(); render(true); });
    fit();
    if (WAAS.theme) WAAS.theme.onChange(() => render(true));
  }
  // The app's green button would cover the card's buttons: hidden while the card is open.
  const fabHidden = (on) => {
    if (L.fab === !!on) return;
    L.fab = !!on;
    try { const A = bridge(); if (A && A.fabHidden) A.fabHidden(!!on); } catch (e) { /* ignore */ }
  };

  function copyCode() {
    const c = L.code;
    if (!c) return;
    const A = bridge();
    let ok = false;
    try { if (A && A.copyText) { A.copyText(c); ok = true; } } catch (e) { /* fall back */ }
    if (!ok && navigator.clipboard) navigator.clipboard.writeText(c).catch(() => {});
    buzz("success");
    L.copied = Date.now();
    render(true);
  }
  function openWhatsApp() {
    const A = bridge();
    let err = "";
    try { err = A && A.openWhatsApp ? A.openWhatsApp() || "" : "no app"; } catch (e) { err = String(e.message || e); }
    log(err ? "warn" : "info", "link:open-whatsapp", { err });
    if (err) { L.openErr = true; render(true); }
  }

  // The other way: the QR code, scanned from a photo taken with a second phone or tablet (WhatsApp can't
  // scan its own phone's screen). Shown on request, under every step.
  function qrHelp() {
    const open = !!L.qrHelp;
    const toggle = h("button", { class: "more", "aria-expanded": String(open), onclick: () => { L.qrHelp = !open; log("info", "link:qr-help", { open: !open, step: L.state }); render(true); } },
      T("Code not working? Use the QR code"), open ? IC.up() : IC.down());
    if (!open) return [toggle];
    const back = L.state !== "qr" ? qrLink() : null;
    return [toggle, h("div", { class: "box" },
      h("p", null, T("If your WhatsApp is on another phone, just scan the QR code on this screen with it.")),
      h("p", null, T("If it's on this phone: WhatsApp can't scan its own screen, so you need a second phone or tablet for a moment.")),
      h("ol", null,
        back ? h("li", null, h("button", { class: "big alt", style: "flex:none;min-height:40px;padding:6px 14px;font-size:15px", onclick: () => { log("info", "link:show-qr"); try { back.click(); } catch (e) { /* ignore */ } } }, T("Show the QR code"))) : null,
        h("li", null, T("Take a photo of the QR code on this screen with the other phone or tablet.")),
        h("li", null, say(T("On this phone, open WhatsApp → {0} → {1} → {2}, and point the camera at that photo."), "⋮", T("Linked devices"), T("Link a device"))),
        h("li", null, T("Be quick: the QR code changes every few seconds. If it doesn't work, take a new photo."))))];
  }

  // What to show for each state.
  function body() {
    const s = L.state, step = s === "qr" ? 1 : s === "phone" ? 2 : s === "code" ? 3 : 4;
    const dots = h("div", { class: "dots", "aria-hidden": "true" }, [1, 2, 3].map((i) => h("i", { class: i <= step ? "on" : "" })));
    const top = h("div", { class: "top" }, h("span", { class: "badge" }, s === "done" ? IC.check() : IC.link()),
      h("h2", null, s === "done" ? T("WhatsApp is linked") : T("Link your WhatsApp"), s === "done" ? null : h("small", null, T("Step {0} of 3", step))),
      s === "done" ? null : h("button", { class: "icon", "aria-label": T("Hide"), title: T("Hide"), onclick: () => { L.collapsed = true; render(true); } }, IC.down()));
    if (s === "done") {
      return [top, h("p", null, T("Your chats are loading. Then tap the green button to make a sticker with sound.")),
        h("div", { class: "row" }, h("button", { class: "big", onclick: () => { L.dismissed = true; render(true); } }, T("OK")))];
    }
    if (s === "qr") {
      const target = phoneLink();
      return [top, dots,
        h("p", null, T("This app works through WhatsApp Web, so it needs to be linked to your WhatsApp once. It takes about a minute.")),
        h("p", null, say(T("Tap {0} on this page (it may also say {1})."), T("Log in with phone number"), T("Link with phone number"))),
        target ? h("div", { class: "row" }, h("button", { class: "big", onclick: () => { log("info", "link:tap-for-me"); try { target.click(); } catch (e) { /* ignore */ } } }, IC.tap(), T("Tap it for me"))) : null,
        ...qrHelp()];
    }
    if (s === "phone") {
      return [top, dots,
        h("p", null, say(T("Choose your country, type the phone number of your WhatsApp, then tap {0}."), T("Next"))),
        h("p", { class: "muted" }, T("WhatsApp then shows an 8-character code here.")), ...qrHelp()];
    }
    if (L.stuck) {
      return [top, dots,
        h("p", null, h("b", { class: "ui" }, T("Still logging in?"))),
        h("p", null, say(T("Linking can take up to a minute after you type the code. Check WhatsApp on your phone: {0} → {1}."), "⋮", T("Linked devices"))),
        h("ol", null,
          h("li", null, T("If this device is listed there, reload WhatsApp here: it usually finishes then.")),
          h("li", null, T("If it isn't, reload and try again, or use the QR code."))),
        h("div", { class: "row" }, h("button", { class: "big", onclick: () => { log("info", "link:reload"); location.reload(); } }, T("Reload WhatsApp"))),
        ...qrHelp()];
    }
    // code
    const c = L.code;
    const path = say(T("In WhatsApp, tap {0} (top right) → {1} → {2} → {3}, and type the code."), "⋮", T("Linked devices"), T("Link a device"), T("Link with phone number instead"));
    return [top, dots,
      c ? h("p", null, T("Your code:")) : h("p", null, T("Find the 8-character code on this page.")),
      c ? h("div", { class: "code", "aria-label": c.split("").join(" ") }, h("span", null, c.slice(0, 4)), h("span", null, c.slice(4))) : null,
      h("div", { class: "row" },
        c ? h("button", { class: "big alt", onclick: copyCode }, IC.copy(), L.copied && Date.now() - L.copied < 4000 ? T("Copied") : T("Copy code")) : null,
        bridge() && bridge().openWhatsApp ? h("button", { class: "big", onclick: openWhatsApp }, IC.open(), T("Open WhatsApp")) : null),
      L.openErr ? h("p", { class: "muted" }, T("Could not open WhatsApp: open it yourself from your apps.")) : null,
      h("ol", null, h("li", null, path), h("li", null, T("Or tap WhatsApp's notification to enter the code, if you get one.")), h("li", null, T("Then come back here: your chats load in a few seconds."))),
      h("p", { class: "muted" }, T("Keep this app open in the background meanwhile (don't close it from your recent apps): it finishes the linking.")),
      h("p", { class: "muted" }, T("Your WhatsApp can also be on another phone: do the same there.")), ...qrHelp()];
  }
  // The card is made once and then only its contents change (so it doesn't slide in again); the ring around
  // WhatsApp's button follows it on every check without touching the card.
  function render(force) {
    if (!L.host) return;
    const visible = !L.dismissed && L.state !== "none" && !(WAAS.ui && WAAS.ui.visible);
    L.host.style.display = visible ? "" : "none";
    fabHidden(visible && !L.collapsed && !L.typing && L.state !== "done");
    if (!visible) { L.key = ""; return; }
    L.wrap.classList.toggle("dark", !!(WAAS.theme && WAAS.theme.dark));
    const target = L.state === "qr" && !L.collapsed && !L.qrHelp ? phoneLink() : null;
    if (target) {
      const r = target.getBoundingClientRect(), k = L.k || 1, m = 6;
      if (!L.ringEl) { L.ringEl = h("div", { class: "ring" }); L.wrap.prepend(L.ringEl); }
      L.ringEl.style.cssText = `left:${r.left / k - m}px;top:${r.top / k - m}px;width:${r.width / k + 2 * m}px;height:${r.height / k + 2 * m}px`;
    } else if (L.ringEl) { L.ringEl.remove(); L.ringEl = null; }
    const small = L.collapsed || L.typing;
    const key = [L.state, L.code, small, !!L.qrHelp, !!L.stuck, !!L.openErr, L.copied && Date.now() - L.copied < 4000, WAAS.theme && WAAS.theme.dark, !!target].join("|");
    if (key === L.key && !force) return;
    L.key = key;
    if (small) {
      if (L.cardEl) { L.cardEl.remove(); L.cardEl = null; }
      if (!L.pillEl) { L.pillEl = h("button", { class: "pill", onclick: () => { L.collapsed = false; L.typing = false; render(true); } }, IC.up(), T("How to link WhatsApp")); L.wrap.append(L.pillEl); }
      return;
    }
    if (L.pillEl) { L.pillEl.remove(); L.pillEl = null; }
    if (!L.cardEl) { L.cardEl = h("div", { class: "card", role: "dialog", "aria-label": T("Link your WhatsApp") }); L.wrap.append(L.cardEl); }
    L.cardEl.replaceChildren(...body());
  }

  // ---------------------------------------------------------------- watching the page
  function detect() {
    const code = linkCode();
    if (code) { L.code = code; L.goneAt = 0; return "code"; }
    const inp = phoneInput(), plink = phoneLink(), qr = qrShown();
    if (inp && !qr) return "phone";
    if (plink || qr) return "qr";
    if (WAAS.waReady) return L.sawLogin ? "done" : "none";
    // The code screen went away but WhatsApp isn't linked yet: «Logging in…». Note since when.
    if (L.state === "code" && !L.goneAt) L.goneAt = Date.now();
    // Between two of WhatsApp's screens (nothing recognised for a moment): keep the step.
    return L.state === "qr" || L.state === "phone" || L.state === "code" ? L.state : "none";
  }
  // Keeps the app awake in the background while you type the code in WhatsApp (LinkKeeper in the app).
  const keepAwake = (on) => {
    if (L.awake === !!on) return;
    L.awake = !!on;
    log("info", "link:keep-awake", { on: !!on });
    try { const A = bridge(); if (A && A.linking) A.linking(!!on); } catch (e) { /* no app */ }
  };
  function tick() {
    let s = "none";
    try { s = detect(); } catch (e) { log("warn", "link:detect", e); }
    // The login page must show on two checks in a row (no flash while WhatsApp is still loading).
    if (L.state === "none" && s !== "none" && s !== "done" && L.pending !== s) { L.pending = s; return; }
    L.pending = "";
    if (s !== L.state) {
      let page = null;
      try { page = s === "done" ? null : pageSummary(); } catch (e) { /* ignore */ }
      log("info", "link:step", { from: L.state, to: s, code: !!L.code, page });
      if (s !== "none" && s !== "done") L.sawLogin = true;
      if (s === "done") { L.collapsed = false; buzz("success"); clearTimeout(L.doneTimer); L.doneTimer = setTimeout(() => { L.dismissed = true; render(true); }, 12000); }
      if (s === "code" && L.state !== "code") { L.copied = 0; L.stuck = false; L.goneAt = 0; }
      L.state = s;
      render(true);
    } else render(false);
    keepAwake(L.state === "code" && !L.dismissed);
    // Still «Logging in…» 40 s after the code went away: say so, and offer to reload.
    const stuck = L.state === "code" && !!L.goneAt && Date.now() - L.goneAt > 40000;
    if (stuck !== !!L.stuck) {
      L.stuck = stuck;
      if (stuck) { let page = null; try { page = pageSummary(); } catch (e) { /* ignore */ } log("warn", "link:stuck", { secs: Math.round((Date.now() - L.goneAt) / 1000), page }); }
      render(true);
    }
    // Not linked, but nothing recognised on WhatsApp's page after a while: say what is there (once).
    L.ticks = (L.ticks || 0) + 1;
    if (!WAAS.waReady && s === "none" && L.ticks === 10) { try { log("info", "link:page", pageSummary()); } catch (e) { /* ignore */ } }
    // Stop watching once linked and the «linked» card has been seen (or linked with no login page in sight).
    if (s === "done" && L.dismissed) { clearInterval(L.timer); L.timer = 0; keepAwake(false); render(true); }
    if (WAAS.waReady && !L.sawLogin && s === "none") { L.calm = (L.calm || 0) + 1; if (L.calm > 8) { clearInterval(L.timer); L.timer = 0; render(true); } } else L.calm = 0;
  }
  // Typing on WhatsApp's page (your number): the card makes way for the keyboard, and comes back after.
  const field = (el) => !!(el && !ours(el) && /^(INPUT|TEXTAREA)$/.test(el.tagName) && el.type !== "checkbox");
  document.addEventListener("focusin", (ev) => { if (field(ev.target) && L.state !== "none" && !L.typing) { L.typing = true; render(true); } }, true);
  document.addEventListener("focusout", (ev) => { if (field(ev.target) && L.typing) setTimeout(() => { if (!field(document.activeElement)) { L.typing = false; render(true); } }, 150); }, true);
  document.addEventListener("visibilitychange", () => {
    if (L.state === "none" || L.state === "done") return;
    let page = null;
    if (!document.hidden) { try { page = pageSummary(); } catch (e) { /* ignore */ } }
    log("info", document.hidden ? "link:app-hidden" : "link:app-back", { step: L.state, code: !!L.code, page });
  });
  function start() {
    if (L.timer) return;
    mount();
    L.timer = setInterval(tick, 1200);
    tick();
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start, { once: true });

  WAAS.link = {
    // Is WhatsApp showing its login page (so the app is not linked)?
    get needed() { return L.state === "qr" || L.state === "phone" || L.state === "code"; },
    get state() { return L.state; },
    // From the panel: show the guide again.
    open() { L.dismissed = false; L.collapsed = false; start(); render(true); },
    // The panel opened or closed: show or hide the card now (not at the next check).
    refresh() { render(true); },
    _tick: tick,
    _L: L,
  };
})();
