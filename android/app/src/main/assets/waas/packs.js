// Sticker packs that go straight into WhatsApp's own sticker tray, sounds included, through WhatsApp's official
// API for sticker apps (https://github.com/WhatsApp/stickers, «Sticker sounds»: WhatsApp 2.26.48.10 or newer).
// This file turns stickers from My stickers into what WhatsApp takes in a pack and hands the files to the app,
// which keeps them and serves them to WhatsApp (StickerPacks.kt). The Packs screens are in ui.js.
//
// WhatsApp's rules for a pack: 3 to 30 stickers, all animated or all still; each sticker a 512 × 512 WebP,
// animated ≤ 500 KB (still ≤ 100 KB), ≤ 10 s, frames ≥ 8 ms, 1 to 3 emoji; an optional sound per sticker,
// Ogg Opus ≤ 1 MB and ≤ 10 s; a 96 × 96 tray icon ≤ 50 KB.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.packs) return;
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));
  const te = new TextEncoder();

  const LIM = {
    min: 3, max: 30, maxPacks: 10, side: 512, tray: 96, maxMs: 10000, minFrameMs: 8,
    animBytes: 500 * 1024, stillBytes: 100 * 1024, soundBytes: 1000000, trayBytes: 50 * 1024,
  };
  // A little under WhatsApp's limits.
  const TARGET = { anim: 490000, still: 100000 };
  const EMOJI = ["😂", "🤣", "😀", "😍", "😘", "😎", "🤔", "😮", "😢", "😭", "😡", "😴", "👍", "👋", "🙏", "👏", "🎉", "❤️", "🔥", "💩"];
  const DEFAULT_EMOJI = "😂";

  const bridge = () => window.WAASAndroid || null;
  const has = (m) => { const A = bridge(); return !!(A && typeof A[m] === "function"); };
  const parse = (s) => { const j = JSON.parse(s); if (j && j.error) throw new Error(j.error); return j; };
  const checkAbort = (signal) => { if (signal && signal.aborted) throw new DOMException("Cancelled", "AbortError"); };
  const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
  const tag = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  const u24 = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  // ---------------------------------------------------------------- what WhatsApp on this phone can do

  // {installed, sounds, min, apps: [{pkg, business, version, sounds}]}, or null without the app (tests, desktop).
  let sup = null;
  function support(refresh) {
    if (!has("packSupport")) return null;
    if (!sup || refresh) {
      try { sup = JSON.parse(bridge().packSupport()); } catch (e) { log("warn", "packs:support", e); sup = null; }
    }
    return sup;
  }

  // ---------------------------------------------------------------- reading stickers and sounds

  // A WebP's size, frames and how long it plays (from its chunks, without decoding it).
  function webpInfo(b) {
    const out = { w: 0, h: 0, animated: false, frames: [], ms: 0, meta: false };
    if (b.length < 20 || tag(b, 0) !== "RIFF" || tag(b, 8) !== "WEBP") return out;
    let i = 12;
    while (i + 8 <= b.length) {
      const cc = tag(b, i), size = u32(b, i + 4), d = i + 8;
      if (d + size > b.length) break;
      if (cc === "VP8X") { out.animated = !!(b[d] & 0x02); out.w = 1 + u24(b, d + 4); out.h = 1 + u24(b, d + 7); }
      else if (cc === "ANMF") out.frames.push(u24(b, d + 12));
      else if (cc === "EXIF" || cc === "XMP ") out.meta = true;
      else if (!out.w && cc === "VP8 " && size >= 10) { out.w = (b[d + 6] | (b[d + 7] << 8)) & 0x3fff; out.h = (b[d + 8] | (b[d + 9] << 8)) & 0x3fff; }
      else if (!out.w && cc === "VP8L" && size >= 5) { const v = u32(b, d + 1); out.w = (v & 0x3fff) + 1; out.h = ((v >> 14) & 0x3fff) + 1; }
      i = d + size + (size & 1);
    }
    out.ms = out.frames.reduce((a, x) => a + x, 0);
    return out;
  }

  // An Ogg Opus sound as WhatsApp checks it: {ok, ms, why} (why: "format", "big" or "long").
  function opusInfo(b) {
    if (!b || !b.length) return { ok: false, ms: 0, why: "format" };
    if (b.length < 47 || tag(b, 0) !== "OggS" || String.fromCharCode(...b.subarray(28, 36)) !== "OpusHead") return { ok: false, ms: 0, why: "format" };
    const preSkip = b[38] | (b[39] << 8);
    let ms = -1;
    for (let i = b.length - 27; i >= 0; i--) {
      if (b[i] === 0x4f && b[i + 1] === 0x67 && b[i + 2] === 0x67 && b[i + 3] === 0x53) {
        let g = 0;
        for (let k = 7; k >= 0; k--) g = g * 256 + b[i + 6 + k];
        ms = g > preSkip ? Math.floor(((g - preSkip) * 1000) / 48000) : -1;
        break;
      }
    }
    if (ms <= 0) return { ok: false, ms: 0, why: "format" };
    if (ms > LIM.maxMs) return { ok: false, ms, why: "long" };
    if (b.length > LIM.soundBytes) return { ok: false, ms, why: "big" };
    return { ok: true, ms };
  }

  // Whether a sticker from My stickers can go in a pack: {ok, why, animated, ms}.
  async function check(rec) {
    const w = webpInfo(await bytesOf(rec.webp));
    const animated = w.animated && w.frames.length > 1;
    if (animated && w.ms > LIM.maxMs + 50) return { ok: false, animated, ms: w.ms, why: T("Longer than 10 seconds: packs take stickers up to 10 s.") };
    if (rec.ogg) {
      const s = opusInfo(await bytesOf(rec.ogg));
      if (s.why === "long") return { ok: false, animated, ms: s.ms, why: T("Its sound is longer than 10 seconds: packs take sounds up to 10 s.") };
    }
    if (!w.w) return { ok: false, animated, ms: 0, why: T("This sticker can't be read.") };
    return { ok: true, animated, ms: w.ms };
  }

  // ---------------------------------------------------------------- making a sticker for the pack

  const canvasOf = () => {
    const c = new OffscreenCanvas(LIM.side, LIM.side);
    const ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    return { c, ctx };
  };
  // The canvas as WebP image data (ALPH + VP8 / VP8L), ready to go in a frame.
  async function encodeCanvas(c, q) {
    const I = WAAS._internals;
    const blob = await c.convertToBlob({ type: "image/webp", quality: q });
    if (blob.type !== "image/webp") throw new Error("This browser cannot make WebP pictures");
    const parts = I.readChunks(await bytesOf(blob)).filter((x) => x.fourcc === "ALPH" || x.fourcc === "VP8 " || x.fourcc === "VP8L");
    return { payload: I.concat(parts.map((x) => I.chunk(x.fourcc, x.data))), hasAlpha: parts.some((x) => x.fourcc === "ALPH" || x.fourcc === "VP8L") };
  }
  // The same WebP without the EXIF/XMP metadata (WhatsApp adds its own when it sends a sticker from a pack).
  function stripMeta(b) {
    const I = WAAS._internals;
    const ch = I.readChunks(b).filter((x) => x.fourcc !== "EXIF" && x.fourcc !== "XMP ").map((x) => {
      if (x.fourcc !== "VP8X") return x;
      const d = new Uint8Array(x.data);
      d[0] &= ~(0x08 | 0x04);
      return { fourcc: x.fourcc, data: d };
    });
    const body = I.concat([te.encode("WEBP"), ...ch.map((x) => I.chunk(x.fourcc, x.data))]);
    const out = new Uint8Array(8 + body.length);
    out.set(te.encode("RIFF"), 0);
    new DataView(out.buffer).setUint32(4, body.length, true);
    out.set(body, 8);
    return out;
  }
  // Frames that show for less than 8 ms join the one before (WhatsApp refuses them).
  function frameTimes(ms) {
    const out = [];
    for (let i = 0; i < ms.length; i++) {
      const d = Math.max(1, ms[i]);
      if (out.length && (d < LIM.minFrameMs || out[out.length - 1].ms < LIM.minFrameMs)) out[out.length - 1].ms += d;
      else out.push({ idx: i, ms: d });
    }
    return out;
  }
  // Every other frame (each kept frame shows twice as long): half the size, when nothing else fits.
  const halve = (list) => {
    const out = [];
    for (let i = 0; i < list.length; i += 2) out.push({ idx: list[i].idx, ms: list[i].ms + (list[i + 1] ? list[i + 1].ms : 0) });
    return out;
  };
  const QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25, 0.15];

  // The sticker as a pack sticker: 512 × 512, within WhatsApp's size, plays as before. animated: the pack is
  // animated (a still picture then gets two identical frames).
  async function makeWebp(rec, animated, { signal, onFrac } = {}) {
    const I = WAAS._internals;
    const src = await bytesOf(rec.webp);
    const w = webpInfo(src);
    const isAnim = w.animated && w.frames.length > 1;
    const target = animated ? TARGET.anim : TARGET.still;
    const stats = { side: w.w, frames: w.frames.length || 1, kb0: Math.round(src.length / 1000) };
    // Already right: only the metadata goes.
    if (w.w === LIM.side && w.h === LIM.side && isAnim === animated && (!animated || (w.frames.every((x) => x >= LIM.minFrameMs) && w.ms <= LIM.maxMs))) {
      const b = stripMeta(src);
      if (b.length <= target) return { bytes: b, stats: { ...stats, fast: true } };
    }
    if (typeof ImageDecoder === "undefined") throw new Error("This browser cannot read animated WebP (ImageDecoder)");
    const dec = new ImageDecoder({ data: src, type: "image/webp" });
    try {
      await dec.tracks.ready;
      const n = (dec.tracks.selectedTrack && dec.tracks.selectedTrack.frameCount) || 1;
      const { c, ctx } = canvasOf();
      const draw = async (idx) => {
        const { image } = await dec.decode({ frameIndex: Math.min(idx, n - 1) });
        ctx.clearRect(0, 0, LIM.side, LIM.side);
        ctx.drawImage(image, 0, 0, LIM.side, LIM.side);
        image.close();
      };
      if (!animated) {
        await draw(0);
        for (const q of [0.9, ...QUALITIES]) {
          checkAbort(signal);
          const f = await encodeCanvas(c, q);
          const b = I.buildStillWebp(f, null, LIM.side);
          if (b.length <= target) return { bytes: b, stats: { ...stats, q, kb: Math.round(b.length / 1000) } };
        }
        throw new Error(T("This sticker is too detailed for a pack."));
      }
      // Animated: which frames, and for how long each.
      let list = isAnim ? frameTimes(w.frames.slice(0, n)) : [{ idx: 0, ms: 1000 }, { idx: 0, ms: 1000 }];
      // A few frames at several qualities tell which quality fits (so the whole sticker is made once or twice).
      const sample = [...new Set(Array.from({ length: Math.min(6, list.length) }, (_, k) => list[Math.floor((k * list.length) / Math.min(6, list.length))].idx))];
      const avg = {};
      for (const idx of sample) {
        checkAbort(signal);
        await draw(idx);
        for (const q of QUALITIES) avg[q] = (avg[q] || 0) + (await encodeCanvas(c, q)).payload.length / sample.length;
      }
      const fits = (q, len) => avg[q] * len * 1.04 + 200 <= target * 0.95;
      let qi = QUALITIES.findIndex((q) => fits(q, list.length));
      while (qi < 0 && list.length > 2) { list = halve(list); qi = QUALITIES.findIndex((q) => fits(q, list.length)); stats.halved = (stats.halved || 0) + 1; }
      if (qi < 0) qi = QUALITIES.length - 1;
      for (let pass = 0; pass < 6; pass++) {
        const q = QUALITIES[qi];
        const out = [];
        let prev = null;
        for (let k = 0; k < list.length; k++) {
          checkAbort(signal);
          let f;
          if (prev && list[k].idx === prev.idx) f = prev.f;
          else { await draw(list[k].idx); f = await encodeCanvas(c, q); }
          prev = { idx: list[k].idx, f };
          out.push({ payload: f.payload, hasAlpha: f.hasAlpha, durationMs: list[k].ms });
          if (onFrac && k % 5 === 0) onFrac((pass ? 0.5 : 0) + (k / list.length) * (pass ? 0.5 : 1));
        }
        const b = I.buildAnimatedWebp(out, null, LIM.side);
        if (b.length <= target) return { bytes: b, stats: { ...stats, q, n: out.length, pass, kb: Math.round(b.length / 1000) } };
        stats.tries = (stats.tries || []).concat(Math.round(b.length / 1000));
        if (qi < QUALITIES.length - 1) qi++;
        else if (list.length > 2) { list = halve(list); stats.halved = (stats.halved || 0) + 1; }
        else break;
      }
      throw new Error(T("This sticker is too detailed for a pack."));
    } finally {
      dec.close();
    }
  }

  // The sticker's sound as WhatsApp takes it in a pack (Ogg Opus, ≤ 1 MB, ≤ 10 s); made again only if needed.
  async function makeSound(rec) {
    if (!rec.ogg) return null;
    const b = await bytesOf(rec.ogg);
    const s = opusInfo(b);
    if (s.ok) return { bytes: b, stats: { ms: s.ms, kb: Math.round(b.length / 1000) } };
    if (s.why === "long") throw new Error(T("Its sound is longer than 10 seconds: packs take sounds up to 10 s."));
    const I = WAAS._internals;
    const buf = await I.decodeAudioFile(rec.ogg);
    const n = Math.min(buf.length, Math.floor(buf.sampleRate * LIM.maxMs / 1000));
    const pcm = new Float32Array(n);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) pcm[i] += d[i] / buf.numberOfChannels;
    }
    for (const kbps of [32000, 24000]) {
      const enc = await I.encodeOpus(pcm, kbps);
      const out = I.buildOggOpus(enc.packets, enc.preSkip, pcm.length);
      const s2 = opusInfo(out);
      if (s2.ok) return { bytes: out, stats: { ms: s2.ms, kb: Math.round(out.length / 1000), remade: s.why } };
    }
    throw new Error(T("Its sound can't be used in a pack."));
  }

  // The pack's icon in WhatsApp's tray: the sticker, 96 × 96 PNG.
  async function makeTray(rec) {
    let bmp;
    try { bmp = await createImageBitmap(rec.thumb || rec.webp); } catch (e) { bmp = await createImageBitmap(rec.webp); }
    for (const side of [LIM.tray, 72]) {
      const c = new OffscreenCanvas(side, side), x = c.getContext("2d");
      x.imageSmoothingQuality = "high";
      x.drawImage(bmp, 0, 0, side, side);
      const b = await bytesOf(await c.convertToBlob({ type: "image/png" }));
      if (b.length <= LIM.trayBytes) { bmp.close(); return b; }
    }
    bmp.close();
    throw new Error("The pack's icon is too big");
  }

  // A name for the files made from a sticker: changes when the sticker (or the kind of pack) changes.
  async function keyOf(rec, animated) {
    const a = await bytesOf(rec.webp), b = rec.ogg ? await bytesOf(rec.ogg) : new Uint8Array(0);
    const all = new Uint8Array(a.length + b.length);
    all.set(a, 0); all.set(b, a.length);
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", all));
    return rec.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) + "-" + [...h.subarray(0, 5)].map((x) => x.toString(16).padStart(2, "0")).join("") + (animated ? "-a" : "-s");
  }

  function b64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function put(packId, name, bytes) {
    const err = bridge().packPut(packId, name, b64(bytes));
    if (err) throw new Error(err);
  }

  // ---------------------------------------------------------------- the packs (kept by the app)

  const api = {
    LIM, EMOJI, DEFAULT_EMOJI,
    support,
    // Whether this phone can have packs at all (the app is there and WhatsApp is installed).
    available: () => { const s = support(); return !!(s && s.installed && has("packList")); },
    webpInfo, opusInfo, check, makeWebp, makeSound, makeTray, keyOf, stripMeta,
    // {packs: [...], support}
    list() {
      const j = parse(bridge().packList());
      if (j.support) sup = j.support;
      return j.packs || [];
    },
    save(d) { return parse(bridge().packSave(JSON.stringify(d))).pack; },
    remove(id) { const e = bridge().packDelete(id); if (e) throw new Error(e); },
    // In which WhatsApp the pack is: "yes" (every installed one), "some", "no", or "unknown".
    whereIs(p) {
      const w = p && p.where ? Object.values(p.where) : [];
      if (!p || !p.pub || !w.length) return p && p.pub ? "unknown" : "no";
      if (w.every((x) => x === true)) return "yes";
      if (w.some((x) => x === true)) return "some";
      return w.every((x) => x === false) ? "no" : "unknown";
    },
    // Whether what WhatsApp has differs from what the pack holds now (changes waiting to go to WhatsApp).
    changed(p) {
      if (!p.pub) return true;
      const st = p.pub.stickers || [];
      if (st.length !== p.items.length || (p.pub.name || "") !== (p.name || "")) return true;
      return p.items.some((it, i) => !it.key || st[i].file !== it.key + ".webp" || st[i].emoji !== (it.emoji || DEFAULT_EMOJI));
    },
    // Makes whatever WhatsApp doesn't have yet and gives WhatsApp the pack as it is now. Returns the pack
    // (with pub and where). onProgress(text, fraction).
    async publish(packId, { signal, onProgress } = {}) {
      const t0 = performance.now();
      const p = api.list().find((x) => x.id === packId);
      if (!p) throw new Error(T("This pack is no longer here."));
      const items = p.items || [];
      if (items.length < LIM.min) throw new Error(T("A pack needs at least 3 stickers."));
      const recs = await Promise.all(items.map((it) => WAAS.lib.get(it.lib).catch(() => null)));
      const checks = await Promise.all(recs.map((r) => (r ? check(r) : null)));
      checks.forEach((c, i) => { if (c && !c.ok) throw new Error(T("Sticker {0}: {1}", i + 1, c.why)); });
      const animated = items.some((it, i) => (recs[i] ? checks[i].animated : /-a$/.test(it.key || "")));
      const have = new Set(JSON.parse(bridge().packHave(packId)));
      const stickers = [], made = [];
      let ti = 0;
      for (let i = 0; i < items.length; i++) {
        checkAbort(signal);
        const it = items[i], rec = recs[i];
        let key;
        if (!rec) {
          // Deleted from My stickers: what the pack already has of it stays.
          key = it.key && /-[as]$/.test(it.key) && (it.key.endsWith(animated ? "-a" : "-s")) && have.has(it.key + ".webp") ? it.key : null;
          if (!key) throw new Error(T("Sticker {0} was deleted from My stickers. Remove it from the pack.", i + 1));
          stickers.push({ file: key + ".webp", sound: have.has(key + ".opus") ? key + ".opus" : "", emoji: it.emoji || DEFAULT_EMOJI });
          continue;
        }
        key = await keyOf(rec, animated);
        if (!have.has(key + ".webp") || (rec.ogg && !have.has(key + ".opus"))) {
          const frac = (f) => onProgress && onProgress(T("Getting sticker {0} of {1} ready…", i + 1, items.length), (i + f) / items.length);
          frac(0);
          const tw = performance.now();
          const wb = await makeWebp(rec, animated, { signal, onFrac: frac });
          const sb = await makeSound(rec);
          checkAbort(signal);
          put(packId, key + ".webp", wb.bytes);
          if (sb) put(packId, key + ".opus", sb.bytes);
          have.add(key + ".webp"); if (sb) have.add(key + ".opus");
          made.push({ i, ms: Math.round(performance.now() - tw), webp: wb.stats, sound: sb && sb.stats });
        }
        it.key = key;
        if (it.lib === p.tray) ti = i;
        stickers.push({ file: key + ".webp", sound: rec.ogg && have.has(key + ".opus") ? key + ".opus" : "", emoji: it.emoji || DEFAULT_EMOJI });
      }
      // The tray icon: the chosen sticker, or the first one still in My stickers.
      let trayRec = recs[ti] || recs.find(Boolean);
      const trayName = trayRec ? "tray-" + (await keyOf(trayRec, animated)) + ".png" : [...have].find((x) => x.startsWith("tray-"));
      if (!trayName) throw new Error(T("The pack needs at least one sticker that is still in My stickers, for its icon."));
      if (!have.has(trayName)) put(packId, trayName, await makeTray(trayRec));
      onProgress && onProgress(T("Handing the pack to WhatsApp…"), 1);
      api.save({ id: packId, items });
      const res = parse(bridge().packPublish(packId, JSON.stringify({ animated, tray: trayName, stickers })));
      log("info", "packs:publish", { id: packId, n: items.length, animated, version: res.pub.version, made, ms: Math.round(performance.now() - t0), where: res.where });
      return { ...p, items, pub: res.pub, where: res.where };
    },
  };
  WAAS.packs = api;
})();
