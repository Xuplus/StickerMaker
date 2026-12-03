// Language of everything the panel shows: English or Spanish. «Auto» follows the phone.
// Texts are written in English in the code and wrapped in WAAS.T("..."): in Spanish, T looks them up in ES (i18n-es.js).
// Placeholders {0}, {1}… are filled from T's other arguments, so a translation can put them in its own order.
// The language is fixed for the page's lifetime: changing it reloads WhatsApp (see the Settings page).
// Runs before every other script (document-start injection), so modules can translate their labels as they load.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.i18n) return;
  const MODES = ["auto", "en", "es"];
  const bridge = () => window.WAASAndroid || null;

  let mode = "auto", system = "en", fromApp = false;
  try {
    const A = bridge();
    if (A && typeof A.getLanguage === "function") {
      const j = JSON.parse(A.getLanguage());
      mode = j.mode;
      system = j.system || "en";
      fromApp = true;
    }
  } catch (e) { /* no bridge yet */ }
  if (!fromApp) {
    try { mode = JSON.parse(localStorage.getItem("waas-lang")) || "auto"; } catch (e) { mode = "auto"; }
    try { system = navigator.language || "en"; } catch (e) { system = "en"; }
  }
  if (!MODES.includes(mode)) mode = "auto";
  const lang = mode === "auto" ? (/^es\b/i.test(system) ? "es" : "en") : mode;

  // Texts asked for in Spanish that have no translation yet (the tests check this stays empty).
  const missing = new Set();
  const fill = (s, args) => (args.length ? s.replace(/\{(\d)\}/g, (m, i) => (args[i] != null ? String(args[i]) : m)) : s);
  function T(s, ...args) {
    if (s == null) return s;
    s = String(s);
    if (lang === "es" && s) {
      const t = WAAS.i18n.ES[s];
      if (t != null) return fill(t, args);
      missing.add(s);
    }
    return fill(s, args);
  }

  WAAS.T = T;
  WAAS.i18n = {
    MODES,
    NAMES: { auto: "Auto", en: "English", es: "Español" },
    get mode() { return mode; },
    lang,
    ES: {}, // filled by i18n-es.js, the next script
    missing,
    // Number with the decimal separator of the language (1.5 → «1,5» in Spanish).
    num: (x) => (lang === "es" ? String(x).replace(".", ",") : String(x)),
    // Saves the choice (in the app when there is one); the caller reloads the page to apply it.
    set(m) {
      if (!MODES.includes(m)) return;
      mode = m;
      const A = bridge();
      if (A && typeof A.setLanguage === "function") { try { A.setLanguage(m); } catch (e) { /* ignore */ } }
      else { try { localStorage.setItem("waas-lang", JSON.stringify(m)); } catch (e) { /* no storage */ } }
    },
  };
})();
