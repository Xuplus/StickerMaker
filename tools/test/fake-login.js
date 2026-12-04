// A stand-in for WhatsApp Web's login page (QR code → phone number → 8-character code), for the linking guide's
// tests. Loaded into the harness page with page.addScriptTag; window.__fakeLogin() shows it.
window.__fakeLogin = () => {
  const box = document.createElement("div");
  box.id = "fakewa";
  box.style.cssText = "position:fixed;inset:0;background:#fff;z-index:1;display:flex;flex-direction:column;align-items:center;padding-top:140px;font:18px sans-serif;color:#111";
  const el = (tag, props, text) => { const e = document.createElement(tag); Object.assign(e, props || {}); if (text) e.textContent = text; return e; };
  // «Log in with QR code»: back to the first screen, as on WhatsApp's phone-number screens.
  const qrBack = () => {
    const b = el("span", {}, "Log in with QR code");
    b.setAttribute("role", "button");
    b.style.cssText = "margin-top:28px;color:#008069;text-decoration:underline;cursor:pointer";
    b.addEventListener("click", qrStep);
    return b;
  };
  const qrStep = () => {
    const qr = el("canvas", { width: 264, height: 264 });
    qr.setAttribute("aria-label", "Scan this QR code to link a device!");
    qr.style.background = "#ddd";
    const link = el("span", {}, "Log in with phone number");
    link.setAttribute("role", "button");
    link.style.cssText = "margin-top:28px;color:#008069;text-decoration:underline;cursor:pointer";
    link.addEventListener("click", phoneStep);
    box.replaceChildren(el("h1", {}, "Steps to log in"), qr, link);
  };
  const phoneStep = () => {
    const input = el("input", { type: "tel" });
    input.setAttribute("aria-label", "Type your phone number.");
    input.style.cssText = "font-size:20px;padding:8px;margin:20px";
    const next = el("button", {}, "Next");
    next.addEventListener("click", codeStep);
    box.replaceChildren(el("h1", {}, "Enter phone number"), input, next, qrBack());
  };
  const codeStep = () => {
    const code = el("div");
    code.setAttribute("data-link-code", "K7QX,M2PD");
    for (const c of "K7QXM2PD") code.append(el("span", {}, c));
    code.style.cssText = "display:flex;gap:6px;font-size:28px;margin:20px";
    box.replaceChildren(el("h1", {}, "Enter code on phone"), code, qrBack());
  };
  qrStep();
  document.body.append(box);
  return box;
};
