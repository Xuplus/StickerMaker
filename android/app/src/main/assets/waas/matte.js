// Cut-out for GIFs and videos: one mask per frame (what is in front), made on the phone by the app's
// background remover and applied whenever a frame is drawn (the panel's preview and the sticker).
// The GIF or video itself stays as it is, so a video keeps its own sound and can still be trimmed.
//
// A matte M = { w, h, n, times, data, floor, step, box }:
//   w × h      size of each mask (the frames' shape, at most MAX px), n masks one after the other in data;
//   times      the source time (s) of each mask, sorted: video time (trim start = 0 of the file), or a GIF
//              frame's start;
//   floor      GIF: a mask lasts until the next one; video: the nearest one is used;
//   step       video: the time between masks (what «covered» means);
//   box        where the kept things are over all frames (0..1 of the frame), for framing and the outline.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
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
    const T = M.times, n = T.length;
    if (M.floor) t += 1e-6; // a GIF frame's start, however it was added up
    if (n <= 1 || t <= T[0]) return 0;
    if (t >= T[n - 1]) return n - 1;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
    if (M.floor) return lo;
    return t - T[lo] <= T[hi] - t ? lo : hi;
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
  // Video: mask times for [a, b] at fps (shorter clips get more masks, up to 15 per second).
  const fpsFor = (len) => Math.max(6, Math.min(15, Math.floor(150 / Math.max(0.1, len))));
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
  // Masks for a GIF (every frame) or a video (times given), from the app's background remover.
  //   call(json) → Promise of the app's answer {url, w, h, n}; onProgress(done, total); signal: cancels.
  async function build({ file, kind, times, call, onProgress, signal }) {
    const frames = await WAAS.sourceFrames(file, kind, times, MAX);
    const total = frames.total;
    let w = 0, h = 0, data = null, done = 0;
    const T = [];
    const fail = () => { if (signal && signal.aborted) throw new DOMException("Cancelled", "AbortError"); };
    // Prepares the next batch while the app works on the current one.
    const nextBatch = async () => {
      const b = [], ts = [];
      while (b.length < BATCH) {
        const f = await frames.next();
        if (!f) break;
        b.push(await toB64(f.canvas));
        ts.push(f.t);
      }
      return { b, ts };
    };
    let ahead = null;
    try {
      let batch = await nextBatch();
      while (batch.b.length) {
        fail();
        const pending = call(JSON.stringify(batch.b));
        ahead = nextBatch();
        const ans = JSON.parse(await pending);
        fail();
        const r = await fetch(ans.url);
        if (!r.ok) throw new Error("HTTP " + r.status);
        const buf = new Uint8Array(await r.arrayBuffer());
        if (!data) { w = ans.w; h = ans.h; data = new Uint8Array(total * w * h); }
        if (ans.w !== w || ans.h !== h || buf.length < ans.n * w * h) throw new Error("The app sent masks of the wrong size");
        for (let i = 0; i < ans.n; i++) {
          const off = (done + i) * w * h;
          for (let p = 0; p < w * h; p++) data[off + p] = CURVE[buf[i * w * h + p]];
        }
        T.push(...batch.ts);
        done += ans.n;
        if (onProgress) onProgress(done, total);
        batch = await ahead;
        ahead = null;
      }
    } finally {
      // Stopped half way: the batch being prepared is dropped (its frames may fail once closed).
      if (ahead) ahead.catch(() => {});
      frames.close();
    }
    if (!done) throw new Error("No frames to cut out");
    const M = finish(w, h, T, data.subarray(0, done * w * h), kind === "gif", kind === "gif" ? 0 : times.length > 1 ? times[1] - times[0] : 0.1);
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
    if (new TextDecoder().decode(bytes.subarray(0, nl1)) !== MAGIC) throw new Error("Not a cut-out file");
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
  // Draws frame src (any drawable) cut out with mask i into ctx, filling W × H.
  const scratch = { c: null };
  function compose(ctx, src, W, H, M, i, outline = "none", shadow = false) {
    const L = layers(M, i, outline, shadow);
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
    compose(c.getContext("2d"), src, W, H, M, at(M, t), outline, shadow);
    return c;
  }

  WAAS.matte = { MAX, at, gaps, gapLen, fpsFor, timesFor, build, merge, toFile, fromFile, compose, frame, layers };
})();
