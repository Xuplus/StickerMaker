// Cut-out for GIFs and videos: one mask per frame (what is in front), made on the phone by the app's
// background remover and applied whenever a frame is drawn (the panel's preview and the sticker).
// The GIF or video itself stays as it is, so a video keeps its own sound and can still be trimmed.
//
// A matte M = { w, h, n, times, data, floor, step, box }:
//   w × h      size of each mask (the frames' shape, at most MAX px), n masks one after the other in data;
//   times      the source time (s) of each mask, sorted: video time (trim start = 0 of the file), or a GIF
//              frame's start;
//   floor      GIF (every frame): a mask lasts until the next one; otherwise the two nearest are blended;
//   step       video: the time between masks (what «covered» means);
//   box        where the kept things are over all frames (0..1 of the frame), for framing and the outline.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  const log = (...a) => (WAAS.log ? WAAS.log(...a) : undefined);
  const MAX = 512; // longest side of a frame sent to the remover (the sticker is 512 px)
  const BATCH = 4; // frames per call to the app
  const MAGIC = "WAASMATTE1";

  // Confidence (0..1 as 0..255) to alpha: a short soft edge around 50%, so there is no grey halo.
  const CURVE = new Uint8Array(256).map((_, c) => {
    const x = Math.max(0, Math.min(1, (c / 255 - 0.3) / 0.4));
    return Math.round(x * x * (3 - 2 * x) * 255);
  });

  // ---------------------------------------------------------------- lookup
  function at(M, t) {
    const TM = M.times, n = TM.length;
    if (M.floor) t += 1e-6; // a GIF frame's start, however it was added up
    if (n <= 1 || t <= TM[0]) return 0;
    if (t >= TM[n - 1]) return n - 1;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (TM[mid] <= t) lo = mid; else hi = mid; }
    if (M.floor) return lo;
    return t - TM[lo] <= TM[hi] - t ? lo : hi;
  }
  // The mask(s) for time t: [i, j, f] = mask i blended with mask j by f (0..1). Between two masks close
  // enough in time (not across a part that was never cut out) they are blended, so the edge moves smoothly.
  function pick(M, t) {
    const i = at(M, t), TM = M.times;
    if (M.floor || M.n < 2) return [i, i, 0];
    const lo = TM[i] <= t ? i : i - 1, hi = lo + 1;
    if (lo < 0 || hi >= M.n) return [i, i, 0];
    const span = TM[hi] - TM[lo];
    if (!(span > 0) || span > (M.step || 0.1) * 2.5) return [i, i, 0];
    return [lo, hi, Math.max(0, Math.min(1, (t - TM[lo]) / span))];
  }
  // Parts of [a, b] (video time) with no mask close enough: [[from, to], …].
  function gaps(M, a, b) {
    if (!M || M.floor) return [];
    const h = (M.step || 0.1) * 0.75, out = [];
    let x = a;
    for (const t of M.times) {
      if (t + h < x) continue;
      if (t - h > b) break;
      if (t - h > x + 1e-6) out.push([x, Math.min(b, t - h)]);
      x = Math.max(x, t + h);
      if (x >= b) break;
    }
    if (x < b - 1e-6) out.push([x, b]);
    return out.filter(([p, q]) => q - p > 0.02);
  }
  const gapLen = (M, a, b) => gaps(M, a, b).reduce((s, [p, q]) => s + q - p, 0);
  // Video: mask times for [a, b] at fps (about 60 masks at most: 12 a second for short clips, at least 5;
  // the masks in between are blended).
  const fpsFor = (len) => Math.max(5, Math.min(12, Math.floor(60 / Math.max(0.1, len))));
  // A GIF with many frames at a high rate: a mask for every k-th frame (about 12 a second), blended between.
  const gifEvery = (frames, dur) => (frames > 48 && dur > 0 ? Math.max(1, Math.round(frames / dur / 12)) : 1);
  function timesFor(a, b, fps) {
    const n = Math.max(1, Math.ceil((b - a) * fps - 1e-6)), out = [];
    for (let k = 0; k < n; k++) out.push(Math.min(b, a + (k + 0.5) / fps));
    return out;
  }

  // ---------------------------------------------------------------- building
  // The union of where things were kept, and how much was kept on average.
  function measure(w, h, n, data) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1, solid = 0;
    const S = 2; // every other pixel is plenty
    for (let k = 0; k < n; k++) {
      const off = k * w * h;
      for (let y = 0; y < h; y += S) for (let x = 0; x < w; x += S) {
        if (data[off + y * w + x] > 127) { solid++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    const share = (solid * S * S) / Math.max(1, n * w * h);
    const box = x1 < 0 ? null : { x: x0 / w, y: y0 / h, w: Math.min(1, (x1 - x0 + S) / w), h: Math.min(1, (y1 - y0 + S) / h) };
    return { box, share };
  }
  function finish(w, h, times, data, floor, step) {
    const n = times.length, m = measure(w, h, n, data);
    return { w, h, n, times: Array.from(times), data, floor: !!floor, step: step || 0, box: m.box, share: m.share, cache: new Map() };
  }
  // Adds the masks of B to A (same size): sorted by time, B wins where both have one.
  function merge(A, B) {
    if (!A) return B;
    const sz = A.w * A.h, rows = [];
    for (let i = 0; i < A.n; i++) rows.push([A.times[i], A, i]);
    for (let i = 0; i < B.n; i++) rows.push([B.times[i], B, i]);
    rows.sort((p, q) => p[0] - q[0]);
    const kept = [];
    for (const r of rows) {
      const last = kept[kept.length - 1];
      if (last && Math.abs(last[0] - r[0]) < 1e-4) { if (r[1] === B) kept[kept.length - 1] = r; continue; }
      kept.push(r);
    }
    const data = new Uint8Array(kept.length * sz);
    kept.forEach(([, M, i], k) => data.set(M.data.subarray(i * sz, (i + 1) * sz), k * sz));
    return finish(A.w, A.h, kept.map((r) => r[0]), data, A.floor, Math.min(A.step || B.step, B.step || A.step));
  }

  async function toB64(canvas) {
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.88 });
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
    return String(url).slice(String(url).indexOf(",") + 1);
  }
  // A tiny grey copy of a frame, to notice when one is the same as the one before (a GIF holding a pose,
  // a still moment of a video): that frame reuses the mask instead of asking the app again.
  const FP = 24;
  let fpCanvas = null;
  function fingerprint(canvas) {
    if (!fpCanvas) fpCanvas = new OffscreenCanvas(FP, FP);
    const x = fpCanvas.getContext("2d", { willReadFrequently: true });
    x.drawImage(canvas, 0, 0, FP, FP);
    const d = x.getImageData(0, 0, FP, FP).data, out = new Uint8Array(FP * FP);
    for (let p = 0; p < FP * FP; p++) out[p] = (d[p * 4] * 77 + d[p * 4 + 1] * 150 + d[p * 4 + 2] * 29) >> 8;
    return out;
  }
  function same(a, b) {
    if (!a || !b) return false;
    let sum = 0, max = 0;
    for (let p = 0; p < a.length; p++) { const d = Math.abs(a[p] - b[p]); sum += d; if (d > max) max = d; }
    return sum / a.length < 1 && max < 12;
  }
  // Masks for a GIF (its frames) or a video (times given), from the app's background remover.
  //   call(json) → Promise of the app's answer {url, w, h, n, ms}; onProgress(done, total); signal: cancels.
  // M.stats says where the time went (ms): preparing frames, waiting for the app (and inside it), applying.
  async function build({ file, kind, times, call, onProgress, signal }) {
    const frames = await WAAS.sourceFrames(file, kind, times, MAX);
    const every = kind === "gif" ? gifEvery(frames.total, frames.duration || 0) : 1;
    const total = Math.ceil(frames.total / every);
    const st = { frames: total, sent: 0, reused: 0, batches: 0, prep: 0, wait: 0, apply: 0, ready: 0, read: 0, model: 0, write: 0 };
    let w = 0, h = 0, data = null, done = 0, idx = 0, lastFp = null;
    const TM = [];
    const fail = () => { if (signal && signal.aborted) throw new DOMException(T("Cancelled"), "AbortError"); };
    // The next batch: up to BATCH frames to send, plus the frames in between that reuse the mask before them.
    // rows: { t, k } (k: which sent frame of this batch, or -1: same as the mask before it).
    const nextBatch = async () => {
      const t0 = performance.now(), b = [], rows = [];
      while (b.length < BATCH) {
        const f = await frames.next();
        if (!f) break;
        if (idx++ % every) continue;
        const fp = fingerprint(f.canvas);
        if (same(fp, lastFp)) rows.push({ t: f.t, k: -1 });
        else { rows.push({ t: f.t, k: b.length }); b.push(await toB64(f.canvas)); }
        lastFp = fp;
      }
      st.prep += performance.now() - t0;
      return { b, rows };
    };
    let ahead = null;
    try {
      let batch = await nextBatch();
      while (batch.rows.length) {
        fail();
        let buf = null, ans = null;
        if (batch.b.length) {
          const t0 = performance.now();
          const pending = call(JSON.stringify(batch.b));
          ahead = nextBatch();
          ans = JSON.parse(await pending);
          fail();
          const r = await fetch(ans.url);
          if (!r.ok) throw new Error("HTTP " + r.status);
          buf = new Uint8Array(await r.arrayBuffer());
          st.wait += performance.now() - t0;
          st.batches++; st.sent += ans.n;
          if (ans.ms) for (const k of ["ready", "read", "model", "write"]) st[k] += ans.ms[k] || 0;
          if (!data) { w = ans.w; h = ans.h; data = new Uint8Array(total * w * h); }
          if (ans.w !== w || ans.h !== h || buf.length < ans.n * w * h) throw new Error(T("The app sent masks of the wrong size"));
        } else ahead = nextBatch();
        const t1 = performance.now(), sz = w * h;
        for (const row of batch.rows) {
          const off = done * sz;
          if (row.k < 0) {
            if (!done) continue; // nothing before it yet (cannot happen: the first frame is always sent)
            data.copyWithin(off, off - sz, off);
            st.reused++;
          } else {
            for (let p = 0; p < sz; p++) data[off + p] = CURVE[buf[row.k * sz + p]];
          }
          TM.push(row.t);
          done++;
        }
        st.apply += performance.now() - t1;
        if (onProgress) onProgress(done, total);
        batch = await ahead;
        ahead = null;
      }
    } finally {
      // Stopped half way: the batch being prepared is dropped (its frames may fail once closed).
      if (ahead) ahead.catch(() => {});
      frames.close();
    }
    if (!done) throw new Error(T("No frames to cut out"));
    const step = TM.length > 1 ? (TM[TM.length - 1] - TM[0]) / (TM.length - 1) : 0.1;
    const M = finish(w, h, TM, data.subarray(0, done * w * h), kind === "gif" && every === 1, kind === "gif" ? step : times.length > 1 ? times[1] - times[0] : 0.1);
    for (const k of Object.keys(st)) st[k] = Math.round(st[k]);
    M.stats = st;
    return M;
  }

  // ---------------------------------------------------------------- saving (undo, My stickers)
  async function toFile(M, name) {
    const head = JSON.stringify({ w: M.w, h: M.h, n: M.n, times: M.times.map((t) => +t.toFixed(4)), floor: M.floor, step: M.step });
    const raw = new Blob([MAGIC + "\n" + head + "\n", M.data]);
    let blob = raw;
    if (typeof CompressionStream !== "undefined") blob = await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    const f = new File([blob], name, { type: "application/octet-stream", lastModified: Date.now() });
    byFile.set(f, M);
    return f;
  }
  const byFile = new WeakMap();
  async function fromFile(file) {
    if (!file) return null;
    if (byFile.has(file)) return byFile.get(file);
    let bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const nl1 = bytes.indexOf(10), nl2 = bytes.indexOf(10, nl1 + 1);
    if (new TextDecoder().decode(bytes.subarray(0, nl1)) !== MAGIC) throw new Error(T("Not a cut-out file"));
    const hd = JSON.parse(new TextDecoder().decode(bytes.subarray(nl1 + 1, nl2)));
    const M = finish(hd.w, hd.h, hd.times, bytes.slice(nl2 + 1, nl2 + 1 + hd.n * hd.w * hd.h), hd.floor, hd.step);
    byFile.set(file, M);
    return M;
  }

  // ---------------------------------------------------------------- drawing
  // Per mask: the mask as a canvas, and what goes under the cut frame (shadow and white outline).
  const CACHE = 24;
  function layers(M, i, outline, shadow) {
    const key = i + "|" + outline + "|" + !!shadow;
    const c = M.cache;
    if (c.has(key)) { const v = c.get(key); c.delete(key); c.set(key, v); return v; }
    const w = M.w, h = M.h, sz = w * h, m = M.data.subarray(i * sz, (i + 1) * sz);
    const id = new ImageData(w, h), d = id.data;
    for (let p = 0; p < sz; p++) { d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = 255; d[p * 4 + 3] = m[p]; }
    const mask = new OffscreenCanvas(w, h);
    mask.getContext("2d").putImageData(id, 0, 0);
    let deco = null;
    const o = (WAAS.fx.OUTLINES.find((x) => x.id === outline) || WAAS.fx.OUTLINES[0]).k;
    if (o > 0 || shadow) {
      const b = M.box || { w: 1, h: 1 }, L = Math.max(8, Math.max(b.w * w, b.h * h));
      const r = Math.round(o * L);
      let shape = mask;
      if (r > 0) {
        const grid = new Float64Array(sz);
        for (let p = 0; p < sz; p++) grid[p] = m[p] >= 128 ? 0 : 1e20;
        WAAS.fx.distance(grid, w, h);
        const out = new ImageData(w, h), od = out.data;
        for (let p = 0; p < sz; p++) {
          const a = Math.max(0, Math.min(1, r + 0.5 - Math.sqrt(grid[p])));
          od[p * 4] = od[p * 4 + 1] = od[p * 4 + 2] = 255;
          od[p * 4 + 3] = Math.max(Math.round(a * 255), m[p]);
        }
        shape = new OffscreenCanvas(w, h);
        shape.getContext("2d").putImageData(out, 0, 0);
      }
      deco = new OffscreenCanvas(w, h);
      const ctx = deco.getContext("2d");
      if (shadow) {
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.4)";
        ctx.shadowBlur = Math.max(2, Math.round(0.03 * L));
        ctx.shadowOffsetX = w * 2;
        ctx.shadowOffsetY = Math.max(1, Math.round(0.02 * L));
        ctx.drawImage(shape, -w * 2, 0);
        ctx.restore();
      }
      if (r > 0) ctx.drawImage(shape, 0, 0);
    }
    const v = { mask, deco };
    c.set(key, v);
    while (c.size > CACHE) c.delete(c.keys().next().value);
    return v;
  }
  // Mask and decoration for a pick [i, j, f]: one mask's, or two blended.
  const mix = { mask: null, deco: null };
  function blended(M, sel, outline, shadow) {
    const [i, j, f] = Array.isArray(sel) ? sel : [sel, sel, 0];
    if (i === j || f < 0.03) return layers(M, i, outline, shadow);
    if (f > 0.97) return layers(M, j, outline, shadow);
    const A = layers(M, i, outline, shadow), B = layers(M, j, outline, shadow);
    const blend = (key, a, b) => {
      if (!a || !b) return null;
      if (!mix[key] || mix[key].width !== M.w || mix[key].height !== M.h) mix[key] = new OffscreenCanvas(M.w, M.h);
      const x = mix[key].getContext("2d");
      x.globalCompositeOperation = "source-over"; x.globalAlpha = 1;
      x.clearRect(0, 0, M.w, M.h);
      x.globalAlpha = 1 - f; x.drawImage(a, 0, 0);
      x.globalCompositeOperation = "lighter"; x.globalAlpha = f; x.drawImage(b, 0, 0);
      x.globalCompositeOperation = "source-over"; x.globalAlpha = 1;
      return mix[key];
    };
    return { mask: blend("mask", A.mask, B.mask), deco: blend("deco", A.deco, B.deco) };
  }
  // Draws frame src (any drawable) cut out into ctx, filling W × H. sel: a mask index or a pick [i, j, f].
  const scratch = { c: null };
  function compose(ctx, src, W, H, M, sel, outline = "none", shadow = false) {
    const L = blended(M, sel, outline, shadow);
    if (!scratch.c || scratch.c.width !== W || scratch.c.height !== H) scratch.c = new OffscreenCanvas(W, H);
    const t = scratch.c.getContext("2d");
    t.globalCompositeOperation = "source-over";
    t.clearRect(0, 0, W, H);
    t.imageSmoothingQuality = "high";
    t.drawImage(src, 0, 0, W, H);
    t.globalCompositeOperation = "destination-in";
    t.drawImage(L.mask, 0, 0, W, H);
    t.globalCompositeOperation = "source-over";
    if (L.deco) ctx.drawImage(L.deco, 0, 0, W, H);
    ctx.drawImage(scratch.c, 0, 0);
  }
  // A cut-out frame as its own canvas (at most `max` px on its longest side): what the converter crops.
  function frame(src, sw, sh, M, t, outline, shadow, max = 1024) {
    const k = Math.min(1, max / Math.max(sw, sh));
    const W = Math.max(1, Math.round(sw * k)), H = Math.max(1, Math.round(sh * k));
    const c = new OffscreenCanvas(W, H);
    compose(c.getContext("2d"), src, W, H, M, pick(M, t), outline, shadow);
    return c;
  }

  WAAS.matte = { MAX, at, pick, gifEvery, gaps, gapLen, fpsFor, timesFor, build, merge, toFile, fromFile, compose, frame, layers };
})();
