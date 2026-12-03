// Picture effects: colour filters, fades, flips, motion, speed/direction and meme captions.
// The same maths drives the live preview in the panel (CSS on the picture) and the sticker frames
// (canvas), so what the square shows is what the sticker gets.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  const P = window.WAAS_PLATFORM || {};
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));

  // CSS filter strings work both on elements (preview) and on canvas (ctx.filter).
  const FILTERS = [
    { id: "none", label: T("Original"), css: "" },
    { id: "bw", label: T("B&W"), css: "grayscale(1)" },
    { id: "noir", label: T("Noir"), css: "grayscale(1) contrast(1.7) brightness(0.92)" },
    { id: "sepia", label: T("Old photo"), css: "sepia(0.9) contrast(1.1) brightness(0.95)" },
    { id: "sad", label: T("Sad blue"), css: "grayscale(0.3) sepia(1) hue-rotate(175deg) saturate(1.4) brightness(0.8)" },
    { id: "vivid", label: T("Vivid"), css: "saturate(1.9) contrast(1.15)" },
    { id: "fried", label: T("Deep fried"), css: "saturate(4) contrast(2) brightness(1.2) hue-rotate(-8deg)" },
    { id: "invert", label: T("Invert"), css: "invert(1)" },
    { id: "rainbow", label: T("Rainbow"), css: "saturate(1.6)", animated: true },
  ];
  const MOTIONS = [
    { id: "none", label: T("None"), icon: "○" },
    { id: "shake", label: T("Shake"), icon: "≋" },
    { id: "pulse", label: T("Pulse to sound"), icon: "◉" },
    { id: "spin", label: T("Spin"), icon: "↻" },
    { id: "wobble", label: T("Wobble"), icon: "∿" },
    { id: "bounce", label: T("Bounce"), icon: "⤒" },
    { id: "zoom", label: T("Slow zoom"), icon: "⊕" },
  ];
  const SPEEDS = [0.5, 1, 1.5, 2, 3];
  const DIRS = [
    { id: "normal", label: T("Forward") },
    { id: "reverse", label: T("Reverse") },
    { id: "boomerang", label: T("Boomerang") },
  ];
  const DEFAULTS = { filter: "none", motion: "none", fadeIn: false, fadeOut: false, fadeBW: false, mirror: false, flipV: false, speed: 1, dir: "normal", top: "", bottom: "" };
  const MAX_TEXT = 80;

  function normalize(fx) {
    const o = { ...DEFAULTS, ...(fx || {}) };
    if (!FILTERS.some((f) => f.id === o.filter)) o.filter = "none";
    if (!MOTIONS.some((m) => m.id === o.motion)) o.motion = "none";
    o.speed = SPEEDS.includes(+o.speed) ? +o.speed : 1;
    if (!DIRS.some((d) => d.id === o.dir)) o.dir = "normal";
    for (const k of ["fadeIn", "fadeOut", "fadeBW", "mirror", "flipV"]) o[k] = !!o[k];
    o.top = String(o.top || "").slice(0, MAX_TEXT);
    o.bottom = String(o.bottom || "").slice(0, MAX_TEXT);
    return o;
  }
  // Speed and direction only make sense for moving pictures: a photo ignores them.
  const forKind = (fx, kind) => (kind === "image" || kind === "slides" ? { ...fx, speed: 1, dir: "normal" } : fx);
  const hasText = (fx) => !!(String(fx.top || "").trim() || String(fx.bottom || "").trim());
  const isAnimated = (fx) => fx.filter === "rainbow" || fx.motion !== "none" || fx.fadeIn || fx.fadeOut || fx.fadeBW;
  const hasTime = (fx) => fx.speed !== 1 || fx.dir !== "normal";
  const isActive = (fx) => isAnimated(fx) || hasTime(fx) || fx.filter !== "none" || fx.mirror || fx.flipV || hasText(fx);
  const needsEnvelope = (fx) => fx.motion === "pulse";

  // Length of the picture once speed and direction are applied (a boomerang plays it twice).
  const displayLen = (srcLen, fx) => (srcLen / (fx.speed || 1)) * (fx.dir === "boomerang" ? 2 : 1);
  // Which moment of the source clip (0..srcLen) is shown at time t of the transformed picture.
  function srcTime(t, srcLen, fx) {
    const u = t * (fx.speed || 1);
    let s = u;
    if (fx.dir === "boomerang") { const m = u % (2 * srcLen); s = m <= srcLen ? m : 2 * srcLen - m; }
    else if (fx.dir === "reverse") s = srcLen - u;
    return Math.max(0, Math.min(srcLen, s));
  }

  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const smooth = (x) => x * x * (3 - 2 * x);
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const rnd = (n, k) => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  // Without a sound to follow, «Pulse» beats twice a second.
  const beat = (t) => Math.pow(Math.max(0, Math.cos(2 * Math.PI * 2 * t)), 6);

  // Effect state at time t (s) of a sticker L seconds long. env: loudness of the sound at t (0..1).
  // neutral: only the steady parts (filter, flips): used while framing so the picture holds still.
  // Repeating effects (spin, wobble, bounce, rainbow) do whole cycles so the sticker loops smoothly.
  function at(fx, t, L, env, neutral) {
    L = L > 0 ? L : 1;
    const st = { filter: "", alpha: 1, tx: 0, ty: 0, rot: 0, scale: 1, kx: 1, ky: 1, sx: fx.mirror ? -1 : 1, sy: fx.flipV ? -1 : 1 };
    const f = FILTERS.find((x) => x.id === fx.filter);
    const parts = f && f.css ? [f.css] : [];
    if (!neutral) {
      const p = clamp01(t / L);
      if (fx.filter === "rainbow") parts.push(`hue-rotate(${Math.round(360 * Math.max(1, Math.round(L / 2)) * p) % 360}deg)`);
      if (fx.fadeBW) { const g = smooth(clamp01((p - 0.15) / 0.6)); if (g > 0.002) parts.push(`grayscale(${r3(g)})`); }
      const fd = Math.min(0.5, L * 0.25);
      if (fx.fadeIn) st.alpha = Math.min(st.alpha, clamp01(t / fd));
      if (fx.fadeOut) st.alpha = Math.min(st.alpha, clamp01((L - t) / fd));
      switch (fx.motion) {
        case "shake": {
          const n = Math.floor(t * 15);
          st.tx = 0.04 * (2 * rnd(n, 1) - 1); st.ty = 0.04 * (2 * rnd(n, 2) - 1); st.rot = 0.05 * (2 * rnd(n, 3) - 1); st.scale = 1.1;
          break;
        }
        case "pulse": st.scale = 1 + 0.3 * (env == null ? beat(t) : env); break;
        case "spin": st.rot = 2 * Math.PI * Math.max(1, Math.round(L / 2)) * p; break;
        case "wobble": st.rot = 0.22 * Math.sin(2 * Math.PI * Math.max(1, Math.round(L * 1.25)) * p); break;
        case "bounce": {
          const ph = (Math.max(1, Math.round(L * 1.8)) * p) % 1;
          const hgt = Math.sin(Math.PI * ph);
          const sq = Math.pow(1 - hgt, 8); // squash when it lands
          st.scale = 0.86; st.ty = 0.07 - 0.16 * hgt; st.kx = 1 + 0.1 * sq; st.ky = 1 - 0.1 * sq;
          break;
        }
        case "zoom": st.scale = 1 + 0.8 * smooth(p); break;
      }
    }
    st.filter = parts.join(" ");
    for (const k of ["alpha", "tx", "ty", "rot", "scale", "kx", "ky"]) st[k] = r3(st[k]);
    return st;
  }
  const stateKey = (st) => [st.filter, st.alpha, st.tx, st.ty, st.rot, st.scale, st.kx, st.ky, st.sx, st.sy].join("|");

  // Same transform for CSS: the picture element is moved about the centre of the sticker square.
  function cssTransform(st, B) {
    return `translate(${st.tx * B}px, ${st.ty * B}px) rotate(${st.rot}rad) scale(${st.scale * st.sx * st.kx}, ${st.scale * st.sy * st.ky})`;
  }

  // Draws one sticker frame: the (already cropped, square) picture with the effect state, then the caption.
  function draw(ctx, img, st, side, fx) {
    ctx.save();
    ctx.clearRect(0, 0, side, side);
    ctx.globalAlpha = st.alpha;
    ctx.filter = st.filter || "none";
    ctx.imageSmoothingQuality = "high";
    ctx.translate(side / 2 + st.tx * side, side / 2 + st.ty * side);
    if (st.rot) ctx.rotate(st.rot);
    ctx.scale(st.scale * st.sx * st.kx, st.scale * st.sy * st.ky);
    ctx.drawImage(img, -side / 2, -side / 2, side, side);
    ctx.restore();
    if (hasText(fx) && st.alpha > 0) {
      ctx.save();
      ctx.globalAlpha = st.alpha;
      drawCaption(ctx, fx, side);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- captions
  // Classic meme text: white capitals with a black outline, top and/or bottom, shrunk to fit.
  const FONT = "WAASMeme";
  const FONT_STACK = `${FONT}, Impact, "Arial Black", sans-serif-condensed, sans-serif`;

  function wrap(ctx, text, maxW) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (!cur || ctx.measureText(t).width <= maxW) cur = t;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return { lines, widest: Math.max(0, ...lines.map((l) => ctx.measureText(l).width)) };
  }
  function layoutText(ctx, text, side) {
    const maxW = side * 0.92, maxH = side * 0.32;
    const min = Math.max(6, Math.round(side * 0.05));
    let size = Math.round(side * 0.16), r;
    for (; size >= min; size -= Math.max(1, Math.round(side * 0.005))) {
      ctx.font = `${size}px ${FONT_STACK}`;
      r = wrap(ctx, text, maxW);
      if (r.widest <= maxW && r.lines.length * size * 1.05 <= maxH) return { ...r, size };
    }
    ctx.font = `${min}px ${FONT_STACK}`;
    return { ...wrap(ctx, text, maxW), size: min };
  }
  function drawCaption(ctx, fx, side) {
    for (const [raw, top] of [[fx.top, true], [fx.bottom, false]]) {
      const text = String(raw || "").trim().toUpperCase();
      if (!text) continue;
      const L = layoutText(ctx, text, side);
      const lh = L.size * 1.05, pad = side * 0.035;
      ctx.font = `${L.size}px ${FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(2, L.size * 0.14);
      ctx.strokeStyle = "#000";
      ctx.fillStyle = "#fff";
      L.lines.forEach((line, i) => {
        const y = top ? pad + lh / 2 + i * lh : side - pad - lh / 2 - (L.lines.length - 1 - i) * lh;
        ctx.strokeText(line, side / 2, y);
        ctx.fillText(line, side / 2, y);
      });
    }
  }

  // The meme font (Anton, SIL Open Font License) ships inside the app and is served on WhatsApp's
  // origin by the Android app. Loaded from bytes, so WhatsApp's font CSP does not apply.
  let fontP = null;
  function loadFont() {
    if (fontP) return fontP;
    const url = (P.assetBase || "/__waas_shared__/asset/") + "anton.ttf";
    fontP = (async () => {
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error("HTTP " + r.status);
        const face = new FontFace(FONT, await r.arrayBuffer());
        await face.load();
        document.fonts.add(face);
        log("info", "fx:font", "loaded");
        return true;
      } catch (e) {
        log("warn", "fx:font", "Meme font not available, using a system font: " + (e && e.message ? e.message : e));
        return false;
      }
    })();
    return fontP;
  }
  // Waits (briefly) for whatever the effects need before drawing frames.
  async function ready(fx) {
    if (hasText(fx)) await Promise.race([loadFont(), new Promise((r) => setTimeout(r, 5000))]);
  }

  // Short names of the active effects, for the panel's summary line and the log.
  function summary(fx, kind) {
    const out = [];
    const f = FILTERS.find((x) => x.id === fx.filter);
    if (fx.filter !== "none" && f) out.push(f.label);
    const m = MOTIONS.find((x) => x.id === fx.motion);
    if (fx.motion !== "none" && m) out.push(m.label);
    if (fx.fadeIn) out.push(T("Fade in"));
    if (fx.fadeOut) out.push(T("Fade out"));
    if (fx.fadeBW) out.push(T("Fade to B&W"));
    if (fx.mirror) out.push(T("Mirrored"));
    if (fx.flipV) out.push(T("Upside down"));
    if (kind !== "image" && kind !== "slides") {
      if (fx.speed !== 1) out.push(T("{0}× speed", WAAS.i18n ? WAAS.i18n.num(fx.speed) : fx.speed));
      if (fx.dir !== "normal") out.push((DIRS.find((d) => d.id === fx.dir) || {}).label);
    }
    if (hasText(fx)) out.push(T("Text"));
    return out;
  }

  // ---------------------------------------------------------------- cut-out: outline and shadow
  // For pictures with a transparent background (a cut-out, a PNG, a sticker): a white outline that
  // follows the shape and a soft shadow under it, baked into a new PNG. The preview and the sticker then
  // use that PNG like any other picture, so they always match.
  const OUTLINES = [
    { id: "none", label: T("None"), k: 0 },
    { id: "thin", label: T("Thin"), k: 0.025 },
    { id: "thick", label: T("Thick"), k: 0.05 },
  ];
  const EDGE_MAX = 1024; // longest side kept: the sticker is 512 px
  const EDGE_DEFAULT = { outline: "thin", shadow: true };

  async function bitmapMax(file, max) {
    const b = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(b.width, b.height));
    if (k === 1) return b;
    b.close();
    // Not resize options alone: they ignore the picture's rotation in some versions.
    const full = await createImageBitmap(file);
    const c = new OffscreenCanvas(Math.max(1, Math.round(full.width * k)), Math.max(1, Math.round(full.height * k)));
    const ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(full, 0, 0, c.width, c.height);
    full.close();
    return c.transferToImageBitmap();
  }

  // Whether a picture has see-through parts (checked on a small copy).
  async function hasAlpha(file) {
    try {
      const b = await createImageBitmap(file, { resizeWidth: 64, resizeHeight: 64 });
      const c = new OffscreenCanvas(64, 64), ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(b, 0, 0);
      b.close();
      const d = ctx.getImageData(0, 0, 64, 64).data;
      let clear = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 200) clear++;
      return clear > 64 * 64 * 0.02;
    } catch (e) {
      return false;
    }
  }

  // The cut-out trimmed to what is left (plus a small margin). Throws when nothing was kept.
  async function trimToSubject(blob, name) {
    const b = await bitmapMax(blob, EDGE_MAX);
    const w = b.width, hh = b.height;
    const c = new OffscreenCanvas(w, hh), ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(b, 0, 0);
    b.close();
    const d = ctx.getImageData(0, 0, w, hh).data;
    let x0 = w, y0 = hh, x1 = -1, y1 = -1, solid = 0;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const a = d[(y * w + x) * 4 + 3];
      if (a > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (a > 127) solid++;
    }
    const share = solid / (w * hh);
    if (x1 < 0 || share < 0.004) throw new Error(T("Nothing stands out in this picture. Try one where the person or thing is clearly in front."));
    const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.01) + 1;
    x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(hh - 1, y1 + m);
    const out = new OffscreenCanvas(x1 - x0 + 1, y1 - y0 + 1);
    out.getContext("2d").drawImage(c, -x0, -y0);
    const png = await out.convertToBlob({ type: "image/png" });
    // box: where the trimmed picture is in the one given (0..1), so things placed on it can follow.
    const box = { x: x0 / w, y: y0 / hh, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / hh };
    return { file: new File([png], name, { type: "image/png", lastModified: Date.now() }), share: r3(share), box, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  }

  // Squared distance to the nearest set pixel, exact (Felzenszwalb & Huttenlocher), in place.
  function edt1(f, n, v, z, d) {
    let k = 0;
    v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let s;
      for (;;) {
        const p = v[k];
        s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
        if (s > z[k]) break;
        k--;
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      d[q] = (q - p) * (q - p) + f[p];
    }
  }
  function edt(grid, w, hh) {
    const n = Math.max(w, hh);
    const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < hh; y++) f[y] = grid[y * w + x];
      edt1(f, hh, v, z, d);
      for (let y = 0; y < hh; y++) grid[y * w + x] = d[y];
    }
    for (let y = 0; y < hh; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) f[x] = grid[row + x];
      edt1(f, w, v, z, d);
      for (let x = 0; x < w; x++) grid[row + x] = d[x];
    }
  }

  // Size of renderEdge's margins: where its result is, relative to the picture it starts from (0..1 units of it).
  function edgeRect(bw, bh, outline, shadow) {
    const o = OUTLINES.find((x) => x.id === outline) || OUTLINES[0];
    if (o.k === 0 && !shadow) return { x: 0, y: 0, w: 1, h: 1 };
    const k = Math.min(1, EDGE_MAX / Math.max(bw, bh));
    const w = Math.max(1, Math.round(bw * k)), hh = Math.max(1, Math.round(bh * k)), L = Math.max(w, hh);
    const r = Math.round(o.k * L);
    const pad = r + (shadow ? Math.max(2, Math.round(0.03 * L)) + Math.max(1, Math.round(0.02 * L)) : 0) + 2;
    return { x: -pad / w, y: -pad / hh, w: (w + 2 * pad) / w, h: (hh + 2 * pad) / hh };
  }

  // A new PNG: the picture with a white outline and/or a shadow around its shape.
  async function renderEdge(file, outline, shadow, name) {
    const o = OUTLINES.find((x) => x.id === outline) || OUTLINES[0];
    const b = await bitmapMax(file, EDGE_MAX);
    const w = b.width, hh = b.height, L = Math.max(w, hh);
    const r = Math.round(o.k * L);
    const blur = shadow ? Math.max(2, Math.round(0.03 * L)) : 0, dy = shadow ? Math.max(1, Math.round(0.02 * L)) : 0;
    const pad = r + (shadow ? blur + dy : 0) + 2;
    const W = w + 2 * pad, Hh = hh + 2 * pad;
    const pic = new OffscreenCanvas(W, Hh), pctx = pic.getContext("2d", { willReadFrequently: true });
    pctx.drawImage(b, pad, pad);
    b.close();
    let shape = pic;
    if (r > 0) {
      const img = pctx.getImageData(0, 0, W, Hh), d = img.data;
      const grid = new Float64Array(W * Hh);
      for (let i = 0; i < W * Hh; i++) grid[i] = d[i * 4 + 3] >= 128 ? 0 : 1e20;
      edt(grid, W, Hh);
      const out = new ImageData(W, Hh), od = out.data;
      for (let i = 0; i < W * Hh; i++) {
        // Smooth edge: one pixel of anti-aliasing at the outline's border.
        const a = Math.max(0, Math.min(1, r + 0.5 - Math.sqrt(grid[i])));
        const j = i * 4;
        od[j] = od[j + 1] = od[j + 2] = 255;
        od[j + 3] = Math.max(Math.round(a * 255), d[j + 3]);
      }
      shape = new OffscreenCanvas(W, Hh);
      shape.getContext("2d").putImageData(out, 0, 0);
    }
    const c = new OffscreenCanvas(W, Hh), ctx = c.getContext("2d");
    if (shadow) {
      // Only the shadow: the shape itself is drawn far outside and its shadow is moved back in.
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = blur;
      ctx.shadowOffsetX = W * 2;
      ctx.shadowOffsetY = dy;
      ctx.drawImage(shape, -W * 2, 0);
      ctx.restore();
    }
    if (r > 0) ctx.drawImage(shape, 0, 0);
    ctx.drawImage(pic, 0, 0);
    const png = await c.convertToBlob({ type: "image/png" });
    log("info", "fx:edge", { outline: o.id, shadow: !!shadow, w: W, h: Hh, kb: Math.round(png.size / 1000) });
    return new File([png], name, { type: "image/png", lastModified: Date.now() });
  }

  WAAS.fx = {
    FILTERS, MOTIONS, SPEEDS, DIRS, DEFAULTS, MAX_TEXT,
    normalize, forKind, hasText, isAnimated, hasTime, isActive, needsEnvelope,
    displayLen, srcTime, at, stateKey, cssTransform, draw, drawCaption, loadFont, ready, summary,
    OUTLINES, EDGE_DEFAULT, hasAlpha, trimToSubject, renderEdge, edgeRect, distance: edt,
  };
})();
