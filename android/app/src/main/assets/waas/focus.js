// Typing in the panel. WhatsApp Web runs underneath and likes to keep the cursor for itself (its dialogs and
// its message box take the focus back), and then a tap on one of the panel's text fields shows no cursor and
// no keyboard. While the panel is open, its text fields keep the focus:
//  · WhatsApp's page isn't told when the focus moves into the panel, nor about its touches and keys;
//  · its focus() calls do nothing while you are in one of the panel's fields;
//  · if the focus is taken in some other way, or the tap didn't give it, the field gets it back.
// Loaded before WhatsApp's own scripts, so these listeners run first.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.focus) return;
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));
  const HOSTS = "#waas-root, #waas-link";
  const FIELD = 'input[type="text"], input[type="search"], textarea';
  const F = { el: null, lost: 0, tap: null, tapAt: 0, back: 0, told: "" };
  const open = () => { const h = document.getElementById("waas-root"); return !!h && h.style.display !== "none" && !!(WAAS.ui && WAAS.ui.visible); };
  const ours = (t) => {
    if (!t || !t.nodeType) return false;
    const root = t.getRootNode && t.getRootNode(), el = root && root.host ? root.host : t;
    return !!(el.closest && el.closest(HOSTS));
  };
  const inner = (ev) => (ev.composedPath && ev.composedPath()[0]) || ev.target;
  const panelField = (t) => !!(t && t.matches && t.matches(FIELD) && t.getRootNode().host && t.getRootNode().host.id === "waas-root");
  const hasFocus = (el) => el.isConnected && el.getRootNode().activeElement === el;
  const what = (el) => (el && el.tagName ? el.tagName.toLowerCase() + (el.getAttribute("role") ? "[" + el.getAttribute("role") + "]" : "") + (el.isContentEditable ? " (editable)" : "") : "nothing");
  const focus = HTMLElement.prototype.focus;
  // One line per kind of thing in the debug log, not one per attempt.
  const tell = (how, el) => { const k = how + what(el); if (F.told !== k) { F.told = k; log("info", "ui:focus-kept", { how, from: what(el) }); } };

  HTMLElement.prototype.focus = function (...a) {
    if (F.el && open() && hasFocus(F.el) && !ours(this)) { tell("call", this); return undefined; }
    return focus.apply(this, a);
  };
  // Put away on purpose (Enter, Search): it isn't given back.
  const blur = HTMLElement.prototype.blur;
  HTMLElement.prototype.blur = function () {
    const r = blur.call(this);
    if (this === F.el || this === F.tap) F.el = F.tap = null;
    return r;
  };
  function giveBack(el, how, from) {
    if (F.back >= 5 || !open() || !el.isConnected || el.disabled || !el.offsetParent || hasFocus(el)) return;
    F.back++;
    tell(how, from);
    focus.call(el, { preventScroll: true });
  }

  for (const type of ["focusin", "focus", "focusout", "blur"]) window.addEventListener(type, (ev) => {
    if (!open() || ev.target === window || ev.target === document) return;
    const t = inner(ev), mine = ours(t);
    if (mine) {
      if (type === "focusin") F.el = panelField(t) ? t : null;
      if (type === "focusout" && t === F.el) F.lost = performance.now();
    } else if (type === "focusin") {
      const now = performance.now(), el = F.tap && now - F.tapAt < 1500 ? F.tap : F.el && now - F.lost < 300 ? F.el : null;
      if (el) setTimeout(() => giveBack(el, "taken", t), 0);
    }
    // Moving into, inside or out of the panel is none of the page's business.
    if (mine || ours(ev.relatedTarget)) ev.stopImmediatePropagation();
  }, true);

  // Touching something else leaves the field.
  window.addEventListener("pointerdown", (ev) => { if (open() && inner(ev) !== F.el) F.el = F.tap = null; }, true);
  // A tap on a field gives it the focus, whatever the page did with the touch.
  window.addEventListener("click", (ev) => {
    if (!ev.isTrusted || !open()) return;
    const t = inner(ev);
    F.tap = panelField(t) ? t : null;
    F.tapAt = performance.now();
    F.back = 0;
    if (F.tap && !hasFocus(F.tap)) giveBack(F.tap, "tap", document.activeElement);
  }, true);

  // host: the panel's element. Its touches and keys stay in it.
  function guard(host) {
    for (const type of ["pointerdown", "mousedown", "touchstart", "keydown", "keypress", "keyup"])
      host.addEventListener(type, (ev) => ev.stopPropagation(), { passive: true });
  }
  WAAS.focus = { guard, _state: F };
})();
