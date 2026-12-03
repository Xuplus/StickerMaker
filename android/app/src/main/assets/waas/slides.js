// Slideshow: several photos, one after another, for as long as the sound lasts.
// Shared by the panel's preview and the converter, so the preview shows exactly what gets made.
// Each slide is first drawn as a square (its own framing); this module decides which squares show at
// a given time and blends them during a transition.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  if (WAAS.slides) return;

  const TRANSITIONS = [
    { id: "cut", label: T("Cut") },
    { id: "fade", label: T("Fade") },
    { id: "slide", label: T("Slide") },
    { id: "pop", label: T("Pop") },
  ];
  const TIMINGS = [
    { id: "even", label: T("Even") },
    { id: "beat", label: T("On the beat") },
  ];
  const MAX = 20;

  // Times (seconds) where each slide ends: n - 1 cuts over dur.
  // "beat" moves each cut to the strongest attack of the sound near its even position.
  // curve: loudness 0..1 sampled at `rate` per second over the sticker (or null).
  function cuts(n, dur, timing = "even", curve = null, rate = 30) {
    if (n < 2 || !(dur > 0)) return [];
    const slot = dur / n;
    const even = Array.from({ length: n - 1 }, (_, k) => ((k + 1) * dur) / n);
    if (timing !== "beat" || !curve || curve.length < 4) return even.map(r3);
    // Attack strength: how much louder than just before.
    const on = new Float32Array(curve.length);
    let top = 0;
    for (let i = 1; i < curve.length; i++) {
      const before = Math.max(curve[i - 1], i > 1 ? curve[i - 2] : 0, i > 2 ? curve[i - 3] : 0);
      on[i] = Math.max(0, curve[i] - before);
      top = Math.max(top, on[i]);
    }
    if (top < 0.02) return even.map(r3);
    const out = [];
    let prev = 0;
    for (let k = 0; k < even.length; k++) {
      const lo = Math.max(prev + 0.35 * slot, even[k] - 0.45 * slot);
      const hi = Math.min(dur - 0.35 * slot, even[k] + 0.45 * slot);
      let best = -1, bestV = top * 0.2;
      for (let i = Math.ceil(lo * rate); i <= Math.floor(hi * rate) && i < on.length; i++) {
        // Prefer attacks close to the even position when they are about as strong.
        const v = on[i] * (1 - 0.35 * Math.abs(i / rate - even[k]) / (0.45 * slot));
        if (v > bestV) { bestV = v; best = i; }
      }
      const c = best >= 0 ? best / rate : Math.max(lo, Math.min(hi, even[k]));
      out.push(r3(c));
      prev = c;
    }
    return out;
  }
  const r3 = (x) => Math.round(x * 1000) / 1000;

  // Length of a transition around a cut: short enough that every slide is mostly still.
  const transLen = (trans, cutList, dur) => {
    if (trans === "cut") return 0;
    let slot = dur;
    let prev = 0;
    for (const c of [...cutList, dur]) { slot = Math.min(slot, c - prev); prev = c; }
    return Math.max(0, Math.min(0.45, slot * 0.4));
  };

  // What shows at time t: slide a, or a blend from a to b with progress p (0..1).
  function at(t, cutList, trans, dur) {
    const TL = transLen(trans, cutList, dur);
    let k = 0;
    while (k < cutList.length && t >= cutList[k]) k++;
    if (TL > 0) {
      for (let j = Math.max(0, k - 1); j <= Math.min(cutList.length - 1, k); j++) {
        const s = cutList[j] - TL / 2;
        if (t >= s && t < s + TL) return { a: j, b: j + 1, p: (t - s) / TL };
      }
    }
    return { a: k, b: -1, p: 0 };
  }
  // A key for the picture at t: frames with the same key look the same.
  function keyAt(t, cutList, trans, dur, fps) {
    const s = at(t, cutList, trans, dur);
    return s.b < 0 ? "s" + s.a : "t" + s.a + "-" + Math.round(s.p * fps * 4);
  }

  const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
  // squares[i]: the slide i already framed as a square (anything drawable). Draws into a side×side ctx.
  function draw(ctx, squares, t, cutList, trans, dur, side) {
    const s = at(t, cutList, trans, dur);
    ctx.save();
    ctx.clearRect(0, 0, side, side);
    const A = squares[Math.min(s.a, squares.length - 1)];
    if (s.b < 0 || !squares[s.b]) {
      if (A) ctx.drawImage(A, 0, 0, side, side);
      ctx.restore();
      return;
    }
    const B = squares[s.b], p = s.p, e = ease(p);
    if (trans === "slide") {
      ctx.drawImage(A, -e * side, 0, side, side);
      ctx.drawImage(B, (1 - e) * side, 0, side, side);
    } else if (trans === "pop") {
      ctx.drawImage(A, 0, 0, side, side);
      const z = 0.25 + 0.75 * (1 - Math.pow(1 - p, 3)) + 0.06 * Math.sin(p * Math.PI);
      const w = side * Math.min(1.06, z);
      ctx.globalAlpha = Math.min(1, p * 2.5);
      ctx.drawImage(B, (side - w) / 2, (side - w) / 2, w, w);
    } else {
      // Fade: an exact cross-dissolve (the two add up to one).
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 1 - e;
      ctx.drawImage(A, 0, 0, side, side);
      ctx.globalAlpha = e;
      ctx.drawImage(B, 0, 0, side, side);
    }
    ctx.restore();
  }

  WAAS.slides = { TRANSITIONS, TIMINGS, MAX, cuts, at, keyAt, draw, transLen };
})();
