// Smart select for moving parts: tap a hand, a head or a person and get its exact shape.
// The model (EdgeTAM, ~20 MB) is downloaded once by the Android app and served on WhatsApp's origin under
// /__waas_shared__/smart/; ONNX Runtime ships with the app under /__waas_shared__/ort/. The model runs in
// a worker (ort/smart-worker.js), so the panel stays responsive while it thinks.
//
//   const sm = WAAS.smart.create({ call, version })   call = the app bridge (netCall)
//   sm.supported()           the app can download the model
//   await sm.check()         "ready" | "absent" (also sm.state; "downloading", "error" while/after getting it)
//   await sm.download(f)     f(fraction 0..1) while it downloads
//   await sm.prepare(key, draw)   looks at a picture once: draw(ctx, side) paints it (the fit square)
//   await sm.segment(key, points, labels)   → { N, shapes: [{ bits, area, score }] small → big, best }
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.smart) return;
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));
  const FILES = { enc: "vision_encoder_fp16.onnx", dec: "prompt_encoder_mask_decoder_fp16.onnx" };
  const SIDE = 1024;
  // SAM-style models pad with the mean colour: transparent parts of the picture look like "nothing".
  const PAD = "rgb(124,116,104)";

  // Keeps the pieces of a shape that were tapped: tap a hand and «Bigger» is that arm, not both arms
  // (the model groups things that look alike). Untapped pieces can still be added with a tap.
  // Changes bits in place; returns the area left.
  function touching(bits, N, seeds) {
    const lab = new Int32Array(N * N), stack = [], sizes = [0];
    let n = 0;
    for (let q0 = 0; q0 < N * N; q0++) {
      if (!bits[q0] || lab[q0]) continue;
      n++; lab[q0] = n; stack.push(q0);
      let size = 0;
      while (stack.length) {
        const q = stack.pop(), x = q % N, y = (q - x) / N;
        size++;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const u = x + dx, v = y + dy;
          if (u < 0 || v < 0 || u >= N || v >= N) continue;
          const t = v * N + u;
          if (bits[t] && !lab[t]) { lab[t] = n; stack.push(t); }
        }
      }
      sizes.push(size);
    }
    if (n < 2) return n ? sizes[1] : 0;
    const keep = new Set();
    for (const [sx, sy] of seeds) {
      // The piece under the tap, or the nearest one within a few cells (a tap on the edge).
      const cx = Math.floor(sx * N), cy = Math.floor(sy * N);
      let best = 0, bd = 1e9;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const u = cx + dx, v = cy + dy;
        if (u < 0 || v < 0 || u >= N || v >= N) continue;
        const l = lab[v * N + u], d = dx * dx + dy * dy;
        if (l && d < bd) { bd = d; best = l; }
      }
      if (best) keep.add(best);
    }
    if (!keep.size) return bits.reduce((a, b) => a + b, 0);
    let area = 0;
    for (let q = 0; q < N * N; q++) {
      if (!bits[q]) continue;
      if (keep.has(lab[q])) area++; else bits[q] = 0;
    }
    return area;
  }

  function create({ call, version = "", base = (window.WAAS_SMART_BASE || "/__waas_shared__/") }) {
    const sm = { state: "unknown", progress: 0, error: "", encodedKey: null, encoding: null };
    let worker = null, seq = 0, ready = null;
    const pending = new Map();
    const A = () => window.WAASAndroid || null;

    sm.supported = () => { const a = A(); return !!(a && typeof a.smartModel === "function"); };

    sm.check = async () => {
      if (!sm.supported()) { sm.state = "absent"; return sm.state; }
      if (sm.state === "downloading") return sm.state;
      try {
        const st = JSON.parse(await call("smartModel", "status", 10000));
        sm.state = st.ready ? "ready" : "absent";
        sm.mb = st.mb || 20;
      } catch (e) { sm.state = "absent"; log("warn", "smart:status", String(e.message || e)); }
      return sm.state;
    };

    sm.download = async (onProgress) => {
      if (sm.state === "downloading") return sm.dl;
      sm.state = "downloading"; sm.progress = 0; sm.error = "";
      sm.dl = (async () => {
        try {
          await call("smartModel", "get", 30 * 60 * 1000, (t) => {
            const f = Math.max(0, Math.min(1, parseFloat(t) / 100));
            if (Number.isFinite(f)) { sm.progress = f; if (onProgress) onProgress(f); }
          });
          sm.state = "ready";
          log("info", "smart:downloaded", {});
        } catch (e) {
          sm.state = "error"; sm.error = String(e.message || e);
          log("warn", "smart:download", sm.error);
          throw e;
        }
      })();
      return sm.dl;
    };

    function ask(msg, transfer) {
      return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        worker.postMessage({ ...msg, id }, transfer || []);
      });
    }
    function reset(why) {
      if (worker) try { worker.terminate(); } catch (e) { /* ignore */ }
      worker = null; ready = null; sm.encodedKey = null; sm.encoding = null;
      for (const p of pending.values()) p.reject(new Error(why));
      pending.clear();
    }
    // Reads a file the app serves, from the page itself (a worker's own requests may not reach the app).
    async function get(url, what) {
      let r;
      try { r = await fetch(url, { cache: "no-store" }); } catch (e) { throw new Error("Could not read " + what + " (" + (e.message || e) + ")"); }
      if (!r.ok) throw new Error("Could not read " + what + " (HTTP " + r.status + ")");
      return r;
    }
    async function boot() {
      if (ready) return ready;
      ready = (async () => {
        const t0 = performance.now(), q = version ? "?v=" + encodeURIComponent(version) : "";
        const ort = base + "ort/", model = base + "smart/";
        // Everything is read here and handed to the worker: the worker itself starts from a blob and
        // loads nothing by URL (WhatsApp's page allows blob: workers and scripts).
        const [src, ortJs, ortMjs, wasm, enc, encData, dec, decData] = await Promise.all([
          get(ort + "smart-worker.js" + q, "smart-worker.js").then((r) => r.text()),
          get(ort + "ort.wasm.min.js" + q, "ort.wasm.min.js").then((r) => r.text()),
          get(ort + "ort-wasm-simd-threaded.mjs" + q, "ort-wasm-simd-threaded.mjs").then((r) => r.text()),
          get(ort + "ort-wasm-simd-threaded.wasm" + q, "ort-wasm-simd-threaded.wasm").then((r) => r.arrayBuffer()),
          get(model + FILES.enc, FILES.enc).then((r) => r.arrayBuffer()),
          get(model + FILES.enc + "_data", FILES.enc + "_data").then((r) => r.arrayBuffer()),
          get(model + FILES.dec, FILES.dec).then((r) => r.arrayBuffer()),
          get(model + FILES.dec + "_data", FILES.dec + "_data").then((r) => r.arrayBuffer()),
        ]);
        log("info", "smart:files", { ms: Math.round(performance.now() - t0), mb: +((wasm.byteLength + enc.byteLength + encData.byteLength + dec.byteLength + decData.byteLength) / 1e6).toFixed(1) });
        const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
        try { worker = new Worker(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 10000); }
        worker.onmessage = (ev) => {
          const m = ev.data || {}, p = pending.get(m.id);
          if (!p) return;
          pending.delete(m.id);
          if (m.ok) p.resolve(m); else p.reject(new Error(m.error || "Smart select failed"));
        };
        worker.onerror = (ev) => {
          const why = ev.message ? ev.message + (ev.lineno ? " (line " + ev.lineno + ")" : "") : "the worker could not start";
          log("warn", "smart:worker", why);
          reset("Smart select stopped: " + why);
        };
        await ask({ type: "init", ortJs, ortMjs, wasm, files: FILES, enc, encData, dec, decData }, [wasm, enc, encData, dec, decData]);
        log("info", "smart:loaded", { ms: Math.round(performance.now() - t0) });
      })();
      try { await ready; } catch (e) { log("warn", "smart:boot", String(e.message || e)); reset(String(e.message || e)); throw e; }
      return ready;
    }

    // Looks at the picture (once per key). draw(ctx, side) paints the fit square.
    sm.prepare = (key, draw) => {
      if (sm.encodedKey === key) return Promise.resolve();
      if (sm.encoding && sm.encoding.key === key) return sm.encoding.p;
      const p = (async () => {
        await boot();
        const c = new OffscreenCanvas(SIDE, SIDE), x = c.getContext("2d");
        x.fillStyle = PAD; x.fillRect(0, 0, SIDE, SIDE);
        draw(x, SIDE);
        const bmp = await createImageBitmap(c);
        const r = await ask({ type: "encode", key, bitmap: bmp }, [bmp]);
        log("info", "smart:encoded", { ms: r.ms });
        if (sm.encoding && sm.encoding.key === key) { sm.encodedKey = key; sm.encoding = null; }
      })();
      sm.encoding = { key, p };
      p.catch(() => { if (sm.encoding && sm.encoding.key === key) sm.encoding = null; });
      return p;
    };

    // The shapes around the taps, smallest first, near-duplicates dropped. best: the model's favourite.
    sm.segment = async (key, points, labels) => {
      if (sm.encodedKey !== key) throw new Error("not-encoded");
      let r;
      try { r = await ask({ type: "decode", key, points, labels }); } catch (e) {
        if (/not-encoded/.test(e.message)) sm.encodedKey = null;
        throw e;
      }
      const N = r.side, P = N * N, all = [];
      const seeds = points.filter((_, i) => labels[i]);
      for (let k = 0; k < r.masks.length / P; k++) {
        const bits = new Uint8Array(P);
        for (let q = 0; q < P; q++) if (r.masks[k * P + q] > 0) bits[q] = 1;
        const area = touching(bits, N, seeds);
        if (area >= 4) all.push({ bits, area, score: r.scores[k] || 0 });
      }
      all.sort((a, b) => a.area - b.area);
      const shapes = [];
      for (const s of all) {
        const prev = shapes[shapes.length - 1];
        if (prev) {
          let both = 0;
          for (let q = 0; q < P; q++) if (s.bits[q] && prev.bits[q]) both++;
          if (both / (s.area + prev.area - both) > 0.9) { if (s.score > prev.score) shapes[shapes.length - 1] = s; continue; }
        }
        shapes.push(s);
      }
      let best = 0;
      shapes.forEach((s, i) => { if (s.score > shapes[best].score) best = i; });
      log("info", "smart:decoded", { ms: r.ms, n: shapes.length, taps: points.length });
      return { N, shapes, best };
    };

    sm.stop = () => reset("stopped");
    return sm;
  }

  WAAS.smart = { create, FILES };
})();
