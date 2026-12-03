// Sound effects: speed, pitch, direction, filters, overlapping copies, loops, fades and volume.
// Everything is rendered offline on the sticker's own samples (mono, 48 kHz), and the panel's preview
// plays that same render, so what you hear in the panel is what the sticker gets.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  const SR = 48000;

  const FILTERS = [
    { id: "none", label: T("None"), desc: "" },
    { id: "bass", label: T("Bass boosted"), desc: T("Huge, slightly distorted bass.") },
    { id: "fried", label: T("Deep fried"), desc: T("Loud, crunchy and blown out, like a deep-fried picture.") },
    { id: "phone", label: T("Phone call"), desc: T("Thin and tinny, like a phone speaker.") },
    { id: "room", label: T("Next room"), desc: T("Muffled, like it's playing behind a wall.") },
    { id: "hall", label: T("Cathedral"), desc: T("A long, huge reverb.") },
    { id: "echo", label: T("Echo"), desc: T("Hello… hello… hello…") },
    { id: "robot", label: T("Robot"), desc: T("Metallic robot voice.") },
    { id: "wobbly", label: T("Wobbly"), desc: T("Seasick pitch wobble, like a worn-out tape.") },
    { id: "bit8", label: T("8-bit"), desc: T("Crunchy retro video-game sound.") },
    { id: "record", label: T("Old record"), desc: T("Crackly, narrow and slightly warped vinyl.") },
  ];
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
  const PITCHES = [
    { v: -12, label: T("Demon") },
    { v: -5, label: T("Deep") },
    { v: 0, label: T("Normal") },
    { v: 5, label: T("High") },
    { v: 12, label: T("Chipmunk") },
  ];
  const DIRS = [
    { id: "normal", label: T("Forward") },
    { id: "reverse", label: T("Reverse") },
    { id: "boomerang", label: T("Boomerang") },
  ];
  const COPIES = [1, 2, 3, 4, 6, 8];
  const GAP_MIN = 0.05, GAP_MAX = 1;
  const LOOPS = [
    { id: "off", label: T("Off") },
    { id: "repeat", label: T("Repeat") },
    { id: "perfect", label: T("Perfect loop") },
  ];
  const RISE_SEMITONES = 2; // «Each copy higher»: every copy is this much higher than the one before
  const MAX_TOTAL = 120;    // longest sound a perfect loop may build (seconds)
  const DEFAULTS = { speed: 1, dir: "normal", keepPitch: false, pitch: 0, filter: "none", copies: 1, gap: 0.25, rising: false, fadeIn: false, fadeOut: false, louder: false, loop: "off" };

  function normalize(a) {
    const o = { ...DEFAULTS, ...(a || {}) };
    o.speed = SPEEDS.includes(+o.speed) ? +o.speed : 1;
    if (!DIRS.some((d) => d.id === o.dir)) o.dir = "normal";
    o.pitch = PITCHES.some((p) => p.v === +o.pitch) ? +o.pitch : 0;
    if (!FILTERS.some((f) => f.id === o.filter)) o.filter = "none";
    o.copies = COPIES.includes(+o.copies) ? +o.copies : 1;
    o.gap = Math.round(Math.max(GAP_MIN, Math.min(GAP_MAX, +o.gap || DEFAULTS.gap)) * 100) / 100;
    if (!LOOPS.some((l) => l.id === o.loop)) o.loop = "off";
    for (const k of ["keepPitch", "rising", "fadeIn", "fadeOut", "louder"]) o[k] = !!o[k];
    return o;
  }
  // The video's own sound follows the picture: its speed and direction come from the picture effects
  // (tfx), and it needs no loop (it is as long as the picture by definition).
  const forSource = (a, own) => (own ? { ...a, speed: 1, dir: "normal", loop: "off" } : a);
  const isActive = (a) => a.speed !== 1 || a.dir !== "normal" || a.pitch !== 0 || a.filter !== "none" || a.copies > 1 || a.fadeIn || a.fadeOut || a.louder || a.loop !== "off";
  const rise = (i, a) => (a.rising ? Math.pow(2, (RISE_SEMITONES * i) / 12) : 1);
  // Length of the overlapped copies relative to one copy: copy i starts at i·gap and lasts 1/rise(i).
  function copiesFactor(a) {
    let k = 1;
    for (let i = 1; i < a.copies; i++) k = Math.max(k, i * a.gap + 1 / rise(i, a));
    return k;
  }

  // Works out the lengths before rendering anything (the panel shows them, the sticker uses them).
  //   srcLen:  length of the trimmed source sound (s)
  //   tfx:     { speed, dir } of the picture, when this is the video's own sound
  //   picture: how long the picture plays (s), or 0 for a photo
  // Returns rate (playback speed incl. the perfect-loop snap), snap, unit (one pass incl. copies),
  // total (final length), reps (passes that fit in total) and, for a perfect loop, fits / picLoops.
  function plan({ srcLen, tfx = null, afx, picture = 0 }) {
    const a = forSource(normalize(afx), !!tfx);
    const speed = tfx ? tfx.speed || 1 : a.speed;
    const dir = tfx ? tfx.dir || "normal" : a.dir;
    const passLen = (srcLen / speed) * (dir === "boomerang" ? 2 : 1);
    const k = copiesFactor(a);
    let unit = passLen * k, snap = 1, total = unit, fits = 0, picLoops = 0;
    if (!tfx && picture > 0.05 && a.loop === "repeat") {
      if (unit < picture - 0.01) total = picture;
    } else if (!tfx && picture > 0.05 && a.loop === "perfect") {
      // Closest length (on a log scale: 2× too fast is as far as 2× too slow) that either fits a whole
      // number of times into the picture, or holds the picture a whole number of times.
      let best = null;
      for (let n = 1; n <= 64; n++) { const L = picture / n; if (L >= 0.1) consider(L, n, 1); }
      for (let m = 2; picture * m <= MAX_TOTAL; m++) consider(picture * m, 1, m);
      function consider(L, n, m) { const d = Math.abs(Math.log(L / unit)); if (!best || d < best.d - 1e-9) best = { d, L, n, m }; }
      if (best) {
        snap = unit / best.L;
        unit = best.L;
        total = Math.max(picture, unit);
        fits = best.n;
        picLoops = best.m;
      }
    }
    return { rate: speed * snap, snap, dir, passLen: passLen / snap, unit, total, reps: total / unit, fits, picLoops, own: !!tfx };
  }

  // Length of one pass per second of source sound (for «Match picture length»).
  const unitPerSource = (afx, tfx) => plan({ srcLen: 1, tfx, afx: { ...normalize(afx), loop: "off" } }).unit;

  // ---------------------------------------------------------------- DSP helpers
  async function graph(x, build, outLen = x.length) {
    const ctx = new OfflineAudioContext(1, Math.max(1, outLen), SR);
    const buf = ctx.createBuffer(1, Math.max(1, x.length), SR);
    buf.copyToChannel(x, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    build(ctx, src).connect(ctx.destination);
    src.start();
    return (await ctx.startRendering()).getChannelData(0);
  }
  const biquad = (ctx, type, f, q = 0.7, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; };
  const gainNode = (ctx, g) => { const n = ctx.createGain(); n.gain.value = g; return n; };
  const chain = (...nodes) => { for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]); return nodes[nodes.length - 1]; };
  const peakOf = (x) => { let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; };
  const rmsOf = (x) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, x.length)); };
  const scaleTo = (x, peak) => { const p = peakOf(x); if (p > 1e-6) { const g = peak / p; for (let i = 0; i < x.length; i++) x[i] *= g; } return x; };
  // Gentle limiter: untouched below 0.7, rounds off the peaks above it (never past 1).
  const soft = (v) => { const a = Math.abs(v); return a < 0.7 ? v : Math.sign(v) * (0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)); };
  // Deterministic noise, so the same settings always give the same sound (and the same sticker).
  function noise(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; }; }
  // Reverb impulse: decaying noise, a little darker as it fades.
  function impulse(ctx, secs, decay, seed) {
    const n = Math.round(secs * SR), b = ctx.createBuffer(2, n, SR);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), r = noise(seed + c);
      let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / n; lp += (r() - lp) * (0.9 - 0.75 * t); d[i] = lp * Math.pow(1 - t, decay); }
    }
    return b;
  }
  // Delay line read with linear interpolation (vibrato, wow).
  function modDelay(x, delayAt) {
    const y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const p = i - delayAt(i) * SR, k = Math.floor(p), f = p - k;
      const a = k >= 0 && k < x.length ? x[k] : 0, b = k + 1 >= 0 && k + 1 < x.length ? x[k + 1] : 0;
      y[i] = a + (b - a) * f;
    }
    return y;
  }
  // Plain resampling by `rate` (faster = shorter and higher), linear interpolation.
  function resample(x, rate) {
    const n = Math.max(1, Math.floor(x.length / rate)), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = i * rate, k = Math.floor(p), f = p - k; const a = x[k] || 0, b = k + 1 < x.length ? x[k + 1] : 0; y[i] = a + (b - a) * f; }
    return y;
  }

  // Time stretch without changing the pitch (WSOLA): output is `factor` times as long.
  // Each 32 ms grain is taken from where the input matches the previous grain's natural continuation,
  // so voices and notes stay smooth instead of warbling.
  function stretch(x, factor) {
    if (Math.abs(factor - 1) < 1e-3 || x.length < 4096) return Math.abs(factor - 1) < 1e-3 ? x : resample(x, 1 / factor);
    const N = 1536, Hs = N >> 1, D = 384;
    const outLen = Math.max(1, Math.round(x.length * factor));
    const out = new Float32Array(outLen + N), wsum = new Float32Array(outLen + N);
    const win = new Float32Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    const get = (i) => (i >= 0 && i < x.length ? x[i] : 0);
    const corr = (p, nat, step) => { let c = 0; for (let i = 0; i < Hs; i += step) c += get(nat + i) * get(p + i); return c; };
    const Ha = Hs / factor;
    let prev = 0;
    for (let k = 0; k * Hs < outLen; k++) {
      let pos = 0;
      if (k) {
        const nominal = Math.round(k * Ha), nat = prev + Hs;
        let best = 0, bestC = -Infinity;
        for (let d = -D; d <= D; d += 8) { const c = corr(nominal + d, nat, 4); if (c > bestC) { bestC = c; best = d; } }
        const c0 = best;
        for (let d = c0 - 7; d <= c0 + 7; d++) { const c = corr(nominal + d, nat, 2); if (c > bestC) { bestC = c; best = d; } }
        pos = Math.max(0, Math.min(x.length - 1, nominal + best));
      }
      const o = k * Hs;
      for (let i = 0; i < N; i++) { out[o + i] += win[i] * get(pos + i); wsum[o + i] += win[i]; }
      prev = pos;
    }
    const y = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) y[i] = out[i] / Math.max(0.15, wsum[i]);
    return y;
  }

  // ---------------------------------------------------------------- filters
  // Every filter keeps the length. Tails (echo, reverb) that would run past the end are cut, or wrap
  // round to the start when the sound loops, so the loop has no seam.
  const FILTER_FX = {
    async bass(x) {
      const y = await graph(x, (c, s) => {
        const ws = c.createWaveShaper(), n = 2048, curve = new Float32Array(n);
        for (let i = 0; i < n; i++) { const v = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(2.4 * v) / Math.tanh(2.4); }
        ws.curve = curve; ws.oversample = "2x";
        return chain(s, gainNode(c, 0.9 / Math.max(0.05, peakOf(x))), biquad(c, "lowshelf", 120, 0.7, 15), biquad(c, "peaking", 60, 1, 6), gainNode(c, 0.35), ws);
      });
      return scaleTo(y, 0.95);
    },
    async fried(x) {
      const g = 14 / Math.max(0.05, peakOf(x));
      const d = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) { const v = Math.max(-1, Math.min(1, x[i] * g)); d[i] = Math.round(v * 24) / 24; }
      const y = await graph(d, (c, s) => chain(s, biquad(c, "lowshelf", 150, 0.7, 7), biquad(c, "peaking", 2600, 0.9, 8), gainNode(c, 0.5)));
      for (let i = 0; i < y.length; i++) y[i] = Math.max(-1, Math.min(1, y[i] * 1.6));
      return scaleTo(y, 0.92);
    },
    async phone(x) {
      const p = peakOf(x);
      const y = await graph(x, (c, s) => chain(s, biquad(c, "highpass", 450), biquad(c, "highpass", 450), biquad(c, "peaking", 1800, 1, 5), biquad(c, "lowpass", 3200), biquad(c, "lowpass", 3200)));
      for (let i = 0; i < y.length; i++) y[i] = Math.tanh(3 * y[i]);
      return scaleTo(y, Math.min(0.95, p));
    },
    async room(x, wrap) {
      const p = peakOf(x);
      const y = await graph(x, (c, s) => {
        const lp = chain(s, biquad(c, "lowpass", 480, 0.5), biquad(c, "lowpass", 480, 0.5));
        const conv = c.createConvolver(); conv.buffer = impulse(c, 0.45, 3, 7);
        const mix = gainNode(c, 1);
        lp.connect(mix); chain(lp, conv, gainNode(c, 0.5), mix);
        return mix;
      });
      return scaleTo(y, Math.min(0.95, p));
    },
    async hall(x) {
      const p = peakOf(x);
      const y = await graph(x, (c, s) => {
        const conv = c.createConvolver(); conv.buffer = impulse(c, 3.2, 2.2, 11);
        const pre = c.createDelay(0.1); pre.delayTime.value = 0.025;
        const mix = gainNode(c, 1);
        chain(s, gainNode(c, 0.75), mix);
        chain(s, pre, biquad(c, "highpass", 200), conv, gainNode(c, 0.9), mix);
        return mix;
      });
      return scaleTo(y, Math.min(0.95, p));
    },
    async echo(x) {
      const p = peakOf(x);
      const y = await graph(x, (c, s) => {
        const dl = c.createDelay(1); dl.delayTime.value = 0.3;
        const fb = gainNode(c, 0.5), mix = gainNode(c, 1);
        s.connect(mix);
        s.connect(dl); chain(dl, biquad(c, "lowpass", 3500), fb, dl);
        chain(dl, gainNode(c, 0.75), mix);
        return mix;
      });
      return scaleTo(y, Math.min(0.95, p));
    },
    async robot(x) {
      const p = peakOf(x);
      const ring = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) ring[i] = x[i] * (0.25 + 0.75 * Math.sin((2 * Math.PI * 70 * i) / SR));
      // Short metallic comb on top.
      const D = Math.round(0.0065 * SR), y = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) y[i] = ring[i] + (i >= D ? 0.55 * y[i - D] : 0);
      return scaleTo(y, Math.min(0.95, p));
    },
    async wobbly(x) {
      return modDelay(x, (i) => 0.006 + 0.0045 * Math.sin((2 * Math.PI * 4.5 * i) / SR) + 0.0015 * Math.sin((2 * Math.PI * 0.7 * i) / SR));
    },
    async bit8(x) {
      const p = Math.max(0.05, peakOf(x)), hold = 6, levels = 12, y = new Float32Array(x.length);
      let v = 0;
      for (let i = 0; i < x.length; i++) { if (i % hold === 0) v = Math.round((x[i] / p) * levels) / levels; y[i] = v; }
      return scaleTo(await graph(y, (c, s) => chain(s, biquad(c, "highpass", 120))), Math.min(0.9, p));
    },
    async record(x) {
      const p = peakOf(x);
      const wow = modDelay(x, (i) => 0.004 + 0.0012 * Math.sin((2 * Math.PI * 0.55 * i) / SR));
      const y = await graph(wow, (c, s) => chain(s, biquad(c, "highpass", 280), biquad(c, "lowpass", 4200), biquad(c, "peaking", 1200, 0.8, 4)));
      const P = Math.min(0.85, p);
      scaleTo(y, P);
      // Hiss and crackle, relative to the sound's own level.
      const r = noise(1234);
      let pop = 0, popDecay = 0;
      for (let i = 0; i < y.length; i++) {
        if (r() > 1 - 2 * (14 / SR)) { pop = (0.12 + 0.45 * Math.abs(r())) * P * (r() > 0 ? 1 : -1); popDecay = 0.55 + 0.3 * Math.abs(r()); }
        y[i] += 0.012 * P * r() + pop;
        pop *= -popDecay;
      }
      return y;
    },
  };

  // ---------------------------------------------------------------- rendering
  // decoded: AudioBuffer of the whole source file. Returns the final samples (Float32Array).
  // opts.edgeMs: tiny fade at the cut points (avoids clicks where the sound is cut mid-wave).
  async function render(decoded, start, srcLen, pl, afx, { edgeMs = 0 } = {}) {
    const a = forSource(normalize(afx), pl.own);
    const r = pl.rate;
    // Pitch factor: speed changes the pitch like a record unless «Keep the voice pitch»; the Pitch
    // setting comes on top. Resample to the pitch, then stretch (without changing pitch) to the length.
    const q = (a.keepPitch ? 1 : r) * Math.pow(2, a.pitch / 12);
    const rsLen = Math.max(1, Math.round((srcLen / q) * SR));
    const octx = new OfflineAudioContext(1, rsLen, SR);
    const src = octx.createBufferSource();
    src.buffer = decoded;
    src.playbackRate.value = q;
    src.connect(octx.destination); // mixes down to mono
    if (Math.abs(q - 1) < 1e-6) src.start(0, start, srcLen); else src.start(0, start);
    let x = (await octx.startRendering()).getChannelData(0);
    x = stretch(x, q / r);
    edges(x, edgeMs);
    if (pl.dir === "reverse") x = x.slice().reverse();
    else if (pl.dir === "boomerang") { const b = new Float32Array(x.length * 2); b.set(x); b.set(x.slice().reverse(), x.length); x = b; }

    // Overlapping copies: copy i starts gap·(pass length) after the previous one.
    if (a.copies > 1) {
      const step = Math.round(x.length * a.gap), parts = [];
      for (let i = 0; i < a.copies; i++) parts.push(rise(i, a) === 1 ? x : resample(x, rise(i, a)));
      const len = Math.max(...parts.map((p, i) => i * step + p.length)), y = new Float32Array(len);
      parts.forEach((p, i) => { const o = i * step; for (let k = 0; k < p.length; k++) y[o + k] += p[k]; });
      const pk = peakOf(y), lim = Math.max(peakOf(x), 0.05);
      if (pk > lim) { const g = Math.max(lim, Math.min(1, pk)) / pk; for (let i = 0; i < y.length; i++) y[i] = soft(y[i] * g * 1.15); }
      x = y;
    }

    // One pass is `unit` seconds; repeat it to the total length (perfect loop: a whole number of times).
    const unitN = Math.max(1, Math.round(pl.unit * SR)), totalN = Math.max(1, Math.round(pl.total * SR));
    x = fitLen(x, unitN);
    const looping = a.loop !== "off" && !pl.own;
    if (totalN !== unitN) {
      edges(x, 4);
      const y = new Float32Array(totalN);
      for (let o = 0; o < totalN; o += unitN) y.set(x.subarray(0, Math.min(unitN, totalN - o)), o);
      x = y;
      if (totalN % unitN) edges(x, 6, false, true);
    }

    if (a.filter !== "none" && FILTER_FX[a.filter]) {
      if (looping) {
        // Run the end of the sound first, so the echo/reverb tail of the end plays over the start.
        const pre = Math.min(x.length, Math.round(2.5 * SR));
        const z = new Float32Array(pre + x.length);
        z.set(x.subarray(x.length - pre), 0);
        z.set(x, pre);
        x = (await FILTER_FX[a.filter](z)).slice(pre);
      } else {
        x = await FILTER_FX[a.filter](x);
        edges(x, 30, false, true);
      }
    }

    const fd = Math.min(0.5, pl.total * 0.25);
    if (a.fadeIn || a.fadeOut) {
      const n = Math.max(1, Math.round(fd * SR));
      for (let i = 0; i < Math.min(n, x.length); i++) {
        const g = i / n;
        if (a.fadeIn) x[i] *= g * g;
        if (a.fadeOut) x[x.length - 1 - i] *= g * g;
      }
    }
    if (a.louder) {
      const rms = rmsOf(x), g = rms > 1e-5 ? Math.min(12, 0.24 / rms) : 1;
      for (let i = 0; i < x.length; i++) x[i] = soft(x[i] * g);
    }
    if (peakOf(x) > 1) for (let i = 0; i < x.length; i++) x[i] = soft(x[i]);
    return fitLen(x, totalN);
  }
  function fitLen(x, n) {
    if (x.length === n) return x;
    const y = new Float32Array(n);
    y.set(x.subarray(0, Math.min(n, x.length)));
    return y;
  }
  function edges(x, ms, start = true, end = true) {
    if (!(ms > 0)) return;
    const f = Math.min(Math.floor(x.length / 2), Math.round((ms / 1000) * SR));
    for (let i = 0; i < f; i++) { const g = i / f; if (start) x[i] *= g; if (end) x[x.length - 1 - i] *= g; }
  }

  // Short names of the active sound effects, for the summary line and the log.
  function summary(afx, own, pl) {
    const a = forSource(normalize(afx), own), out = [];
    if (a.speed !== 1) out.push(T("{0}× speed", WAAS.i18n ? WAAS.i18n.num(a.speed) : a.speed));
    if (a.dir !== "normal") out.push((DIRS.find((d) => d.id === a.dir) || {}).label);
    if (a.keepPitch && (a.speed !== 1 || own || a.loop === "perfect")) out.push(T("Pitch kept"));
    if (a.pitch) out.push((PITCHES.find((p) => p.v === a.pitch) || {}).label + " voice");
    if (a.filter !== "none") out.push((FILTERS.find((f) => f.id === a.filter) || {}).label);
    if (a.copies > 1) out.push(a.rising ? T("{0} overlapping copies, rising", a.copies) : T("{0} overlapping copies", a.copies));
    if (a.loop === "repeat") out.push(T("Repeat"));
    if (a.loop === "perfect") out.push(pl && pl.fits > 1 ? T("Perfect loop ({0}×)", pl.fits) : T("Perfect loop"));
    if (a.fadeIn) out.push(T("Fade in"));
    if (a.fadeOut) out.push(T("Fade out"));
    if (a.louder) out.push(T("Louder"));
    return out;
  }

  WAAS.afx = {
    FILTERS, SPEEDS, PITCHES, DIRS, COPIES, LOOPS, DEFAULTS, GAP_MIN, GAP_MAX, SR,
    normalize, forSource, isActive, plan, unitPerSource, render, summary,
    _internals: { stretch, resample, copiesFactor },
  };
})();
