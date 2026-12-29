// Adapted from WA-audio-stickers by Shirtep (https://github.com/Shirtep/WA-audio-stickers), English fork by vish-4-1.
// Licensed under PolyForm Noncommercial 1.0.0 (see LICENSE.md).
// Conversión en el navegador: video, GIF o imagen + audio -> sticker WebP + audio Ogg/Opus (formato de WhatsApp).
// No depende de WhatsApp; usa <video>, ImageDecoder (GIF), canvas (WebP), WebAudio y WebCodecs.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));

  const SIDE = 512;                    // lado máximo (WhatsApp usa 512; más grande no se ve mejor y pesa 4 veces más)
  const MAX_STICKER_BYTES = 1_000_000; // el servidor de WhatsApp rechaza stickers más pesados (HTTP 413)
  const SAFE_BYTES = 900_000;          // margen para la estimación (verde = estimado ≤ 900 KB)
  const MAX_AUDIO_BYTES = 1_000_000;   // límite de WhatsApp Web para el audio del sticker
  const SAMPLE_RATE = 48000;
  const CAPTURE_MEM_BYTES = 200e6;     // memoria máxima para los cuadros capturados (reducida para teléfonos)
  const SIDES = [512, 448, 384, 320, 256, 224, 192, 160, 128, 96, 64];
  const FPS_LIST = [30, 25, 20, 15, 12, 10, 8, 6, 5];
  const Q_MIN = 0.15;
  // Calidad WebP por lado: con menos píxeles conviene comprimir menos.
  const Q_BY_SIDE = { 512: 0.75, 448: 0.7, 384: 0.65, 320: 0.6, 256: 0.55, 224: 0.55, 192: 0.5, 160: 0.5, 128: 0.45, 96: 0.45, 64: 0.4 };

  // Preferencia para la opción automática: la fluidez pesa más que la resolución (en pantalla un
  // sticker es pequeño), pero sin bajar de ~160 px salvo que no quede otra.
  // Más de 20 fps casi no suma (solo desempata); bajar de 192 px penaliza.
  const FPS_SCORE = { 30: 101, 25: 100.5, 20: 100, 15: 80, 12: 55, 10: 40, 8: 25, 6: 12, 5: 5 };
  function score(side, fps) {
    return (FPS_SCORE[fps] || 0) + (40 * side) / 512 - (side < 192 ? (192 - side) / 3 : 0);
  }

  // fps de captura según la duración: lo que puede llegar a caber en 1 MB.
  function captureFpsFor(dur) {
    return dur <= 10 ? 30 : dur <= 20 ? 25 : dur <= 40 ? 20 : dur <= 80 ? 15 : 12;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const te = new TextEncoder();

  function checkAbort(signal) {
    if (signal && signal.aborted) throw new DOMException(T("Cancelled by user"), "AbortError");
  }

  // ---------------------------------------------------------------- video
  function loadVideo(file) {
    return new Promise((resolve, reject) => {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      const url = URL.createObjectURL(file);
      const timer = setTimeout(() => { URL.revokeObjectURL(url); reject(new Error(T("Timed out loading video"))); }, 30000);
      v.onloadeddata = async () => {
        clearTimeout(timer);
        // Algunos videos recortados conservan marcas de tiempo que no empiezan en 0
        // (p. ej. empiezan en 130 s). Chrome se posiciona en el primer cuadro: ese es el desfase.
        v._waasOffset = Number.isFinite(v.currentTime) ? v.currentTime : 0;
        if (v.readyState < 4) {
          await new Promise((r) => { const t = setTimeout(r, 5000); v.addEventListener("canplaythrough", () => { clearTimeout(t); r(); }, { once: true }); });
        }
        // Chrome solo corrige la duración cuando llega al final del archivo: se salta al final
        // mientras la duración siga creciendo, y luego se vuelve al inicio.
        const seekWait = (t) => new Promise((r) => {
          const to = setTimeout(r, 3000);
          v.addEventListener("seeked", () => { clearTimeout(to); r(); }, { once: true });
          v.currentTime = t;
        });
        const initialDuration = v.duration;
        for (let i = 0; i < 8 && Number.isFinite(v.duration); i++) {
          const d = v.duration;
          await seekWait(Math.max(0, d - 0.01));
          await sleep(40);
          if (!(v.duration > d + 0.01)) break;
        }
        await seekWait(v._waasOffset);
        if (v.duration !== initialDuration) log("info", "video:duracion-corregida", { inicial: initialDuration, final: v.duration, desfase: v._waasOffset });
        resolve(v);
      };
      v.onerror = () => {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
        const e = v.error;
        reject(new Error(T("The browser could not read the video") + (e ? ` (code ${e.code}: ${e.message || "unsupported format"})` : "")));
      };
      v.src = url;
      v._waasUrl = url;
    });
  }

  function seek(v, t) {
    return new Promise((resolve, reject) => {
      if (Math.abs(v.currentTime - t) < 0.0005 && v.readyState >= 2) return resolve();
      const timer = setTimeout(() => { v.removeEventListener("seeked", done); reject(new Error(T("Timed out seeking to {0} s", t.toFixed(2)))); }, 8000);
      function done() { clearTimeout(timer); resolve(); }
      v.addEventListener("seeked", done, { once: true });
      v.currentTime = t;
    });
  }

  // Dimensiones de cualquier fuente dibujable: <video>, VideoFrame (GIF) o ImageBitmap (imagen).
  const srcW = (s) => s.videoWidth || s.displayWidth || s.width;
  const srcH = (s) => s.videoHeight || s.displayHeight || s.height;

  // mode: "ajustar" (fit), "recortar" (fill) or a free crop { z, cx, cy }:
  //   z  = zoom relative to "fit" (1 = whole picture visible, larger = closer);
  //   cx, cy = point of the picture (0..1) that lands at the centre of the sticker.
  function drawFrame(ctx, v, mode, side) {
    const vw = srcW(v), vh = srcH(v);
    ctx.clearRect(0, 0, side, side);
    if (mode && typeof mode === "object") {
      const s = Math.min(side / vw, side / vh) * (mode.z > 0 ? mode.z : 1);
      const w = vw * s, h = vh * s;
      const cx = Number.isFinite(mode.cx) ? mode.cx : 0.5, cy = Number.isFinite(mode.cy) ? mode.cy : 0.5;
      ctx.drawImage(v, side / 2 - cx * w, side / 2 - cy * h, w, h);
      return;
    }
    const s = mode === "recortar" ? Math.max(side / vw, side / vh) : Math.min(side / vw, side / vh);
    const w = vw * s, h = vh * s;
    ctx.drawImage(v, (side - w) / 2, (side - h) / 2, w, h);
  }

  async function probeVideo(file) {
    const v = await loadVideo(file);
    try {
      const offset = v._waasOffset || 0;
      return { duration: v.duration - offset, offset, width: v.videoWidth, height: v.videoHeight };
    } finally {
      URL.revokeObjectURL(v._waasUrl);
    }
  }

  // matte: the cut-out of a GIF or video ({ M, outline, shadow, off }, see matte.js); t: the frame's time.
  function makeSnapper(side, mode, matte = null) {
    const canvas = new OffscreenCanvas(side, side);
    const ctx = canvas.getContext("2d");
    const fpCanvas = new OffscreenCanvas(32, 32);
    const fpCtx = fpCanvas.getContext("2d", { willReadFrequently: true });
    return (v, t = 0) => {
      const src = matte ? WAAS.matte.frame(v, srcW(v), srcH(v), matte.M, t - (matte.off || 0), matte.outline, matte.shadow) : v;
      drawFrame(ctx, src, mode, side);
      fpCtx.clearRect(0, 0, 32, 32);
      fpCtx.drawImage(canvas, 0, 0, 32, 32);
      const fp = fpCtx.getImageData(0, 0, 32, 32).data;
      return { bmpPromise: createImageBitmap(canvas), fp, used: false };
    };
  }

  // Captura reproduciendo el video y tomando cada cuadro mostrado (requestVideoFrameCallback).
  // Es mucho más rápida que saltar cuadro por cuadro en videos largos.
  function captureByPlayback(v, t0, dur, fps, side, mode, onProgress, signal, matte) {
    return new Promise((resolve, reject) => {
      if (typeof v.requestVideoFrameCallback !== "function") return reject(new Error("sin requestVideoFrameCallback"));
      const n = Math.max(1, Math.round(dur * fps));
      const TV = Array.from({ length: n }, (_, k) => t0 + (k + 0.5) / fps);
      const tEnd = t0 + dur;
      const slots = new Array(n);
      const snap = makeSnapper(side, mode, matte);
      let next = 0, last = null, pendingFirst = 0, done = false, presented = 0;
      // El elemento se adjunta al documento (casi invisible) para que Chrome componga sus cuadros.
      v.style.cssText = "position:fixed;right:0;bottom:0;width:4px;height:4px;opacity:0.01;pointer-events:none;z-index:-1";
      document.body.appendChild(v);
      let watchdog = setTimeout(() => finish(new Error(T("Playback produced no frames"))), 4000);
      const finish = (err) => {
        if (done) return;
        done = true;
        clearTimeout(watchdog);
        v.pause();
        v.remove();
        if (err) {
          for (const s of new Set(slots.filter(Boolean).concat(last ? [last] : []))) s.bmpPromise.then((b) => b.close());
          return reject(err);
        }
        while (next < n && last) slots[next++] = last;
        if (last) last.used = true;
        resolve({ slots, presented });
      };
      const cb = (now, meta) => {
        if (done) return;
        if (signal && signal.aborted) return finish(new DOMException(T("Cancelled by user"), "AbortError"));
        clearTimeout(watchdog);
        watchdog = setTimeout(() => finish(new Error(T("Playback stalled"))), 4000);
        presented++;
        const mt = meta.mediaTime;
        // Los puntos de muestreo anteriores a este cuadro pertenecen al cuadro previo.
        while (next < n && TV[next] < mt - 1e-4) {
          if (last) { slots[next++] = last; last.used = true; } else { pendingFirst++; next++; }
        }
        if (last && !last.used) last.bmpPromise.then((b) => b.close());
        last = snap(v, mt);
        if (pendingFirst) { for (let i = 0; i < pendingFirst; i++) slots[i] = last; last.used = true; pendingFirst = 0; }
        if (onProgress && presented % 10 === 0) onProgress(T("Reading frames {0}/{1}", next, n), next / n);
        if (next >= n || mt >= tEnd || v.ended) return finish();
        v.requestVideoFrameCallback(cb);
      };
      v.addEventListener("ended", () => finish(), { once: true });
      seek(v, t0).then(() => {
        v.requestVideoFrameCallback(cb);
        v.playbackRate = 1;
        return v.play();
      }).catch((e) => finish(e));
    });
  }

  // Captura saltando cuadro por cuadro (respaldo, más lenta pero no depende de la reproducción).
  async function captureBySeeking(v, t0, dur, fps, side, mode, onProgress, signal, matte) {
    const n = Math.max(1, Math.round(dur * fps));
    const snap = makeSnapper(side, mode, matte);
    const maxT = Math.max(0, v.duration - 0.001);
    const slots = [];
    for (let i = 0; i < n; i++) {
      checkAbort(signal);
      // Se toma el cuadro en la mitad de cada intervalo: si el salto cae justo en el borde entre
      // dos cuadros, el navegador a veces devuelve el anterior y se pierden cuadros.
      const at = Math.min(t0 + (i + 0.5) / fps, maxT);
      await seek(v, at);
      const s = snap(v, at);
      s.used = true;
      slots.push(s);
      if (onProgress && (i % 5 === 0 || i === n - 1)) onProgress(T("Reading frames {0}/{1}", i + 1, n), (i + 1) / n);
    }
    return { slots, presented: n };
  }

  // Por defecto se salta cuadro por cuadro: es más lento pero exacto (cada instante recibe su cuadro).
  // La reproducción queda como respaldo si un salto se atasca.
  async function captureFrames(file, start, dur, fps, side, mode, onProgress, signal, method = "saltos", matte = null) {
    const t0 = performance.now();
    let v = await loadVideo(file);
    try {
      if (!v.videoWidth || !v.videoHeight) throw new Error(T("The video has no image track (audio-only?)"));
      const offset = v._waasOffset || 0;
      const mt = matte ? { ...matte, off: offset } : null;
      const methods = method === "reproduccion" ? ["reproduccion", "saltos"] : ["saltos", "reproduccion"];
      let res, metodo;
      for (let i = 0; i < methods.length; i++) {
        metodo = methods[i];
        try {
          res = metodo === "saltos"
            ? await captureBySeeking(v, offset + start, dur, fps, side, mode, onProgress, signal, mt)
            : await captureByPlayback(v, offset + start, dur, fps, side, mode, onProgress, signal, mt);
          break;
        } catch (e) {
          if ((e && e.name === "AbortError") || i === methods.length - 1) throw e;
          log("info", "video:captura-respaldo", { fallo: metodo, motivo: String(e && e.message || e) });
          URL.revokeObjectURL(v._waasUrl);
          v = await loadVideo(file);
        }
      }
      // Resolver los bitmaps y deduplicar referencias.
      const frames = [];
      const cache = new Map();
      for (const s of res.slots) {
        if (!cache.has(s)) cache.set(s, { bmp: await s.bmpPromise, fp: s.fp });
        frames.push(cache.get(s));
      }
      let unique = 0;
      for (let i = 0; i < frames.length; i++) if (i === 0 || !sameBytes(frames[i].fp, frames[i - 1].fp)) unique++;
      log("info", "video:cuadros", { metodo, cuadros: frames.length, distintos: unique, mostrados: res.presented, fpsCaptura: fps, ladoCaptura: side, ms: Math.round(performance.now() - t0), ancho: v.videoWidth, alto: v.videoHeight, duracionVideo: v.duration, desfase: offset });
      if (offset > 0) log("info", "video:desfase", `El video empieza en ${offset.toFixed(3)} s; se compensó`);
      return frames;
    } finally {
      URL.revokeObjectURL(v._waasUrl);
      v.removeAttribute("src");
      v.load();
    }
  }

  // ---------------------------------------------------------------- GIF e imágenes
  // GIF, WebP animado y APNG se decodifican con ImageDecoder (WebCodecs): <video> no los abre.
  const animCache = new WeakMap(); // File -> { durs (ms por cuadro), width, height }

  function isAnimationFile(file) {
    return /^image\/(gif|webp|png|apng)$/i.test(file.type || "") || /\.(gif|webp|png|apng)$/i.test(file.name || "");
  }

  function imageType(file) {
    if (file.type && file.type.startsWith("image/")) return file.type;
    const ext = (file.name || "").split(".").pop().toLowerCase();
    return { gif: "image/gif", webp: "image/webp", png: "image/png", apng: "image/apng", jpg: "image/jpeg", jpeg: "image/jpeg" }[ext] || "image/gif";
  }

  async function openDecoder(file) {
    if (typeof ImageDecoder === "undefined") throw new Error(T("This browser cannot read animated GIFs (missing ImageDecoder). Use an up-to-date Chrome or Edge."));
    const type = imageType(file);
    if (!(await ImageDecoder.isTypeSupported(type))) throw new Error(T("The browser cannot read {0} images", type));
    const dec = new ImageDecoder({ data: await file.arrayBuffer(), type });
    await dec.completed;
    await dec.tracks.ready;
    return dec;
  }

  // Duración de cada cuadro. Los navegadores muestran a 100 ms los cuadros de GIF que dicen durar
  // 10 ms o menos (muchos GIF viejos dicen 0); aquí se hace lo mismo para que se vea igual.
  async function probeAnimation(file) {
    if (animCache.has(file)) return animCache.get(file);
    const dec = await openDecoder(file);
    try {
      const track = dec.tracks.selectedTrack;
      const n = track ? track.frameCount : 1;
      const durs = [];
      let width = 0, height = 0;
      for (let i = 0; i < n; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        if (!i) { width = image.displayWidth; height = image.displayHeight; }
        const ms = image.duration != null ? image.duration / 1000 : 0;
        durs.push(ms > 10 ? ms : 100);
        image.close();
      }
      const info = { frames: n, durs, duration: n > 1 ? durs.reduce((a, b) => a + b, 0) / 1000 : 0, width, height, animated: n > 1 };
      animCache.set(file, info);
      return info;
    } finally {
      dec.close();
    }
  }

  // Every frame of a GIF, scaled down to fit the preview, with its start time (s). For the panel's
  // live preview, which plays the GIF at the chosen speed and direction. Kept under ~48 MB.
  async function previewFrames(file, maxSide = 720) {
    const info = await probeAnimation(file);
    const n = info.frames;
    const side = Math.max(48, Math.min(maxSide, Math.floor(Math.sqrt((48e6 / 4) / Math.max(1, n)))));
    const k = Math.min(1, side / Math.max(info.width, info.height));
    const w = Math.max(1, Math.round(info.width * k)), hh = Math.max(1, Math.round(info.height * k));
    const dec = await openDecoder(file);
    const frames = [];
    try {
      let t = 0;
      for (let i = 0; i < n; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        try { frames.push({ bmp: await createImageBitmap(image, { resizeWidth: w, resizeHeight: hh, resizeQuality: "medium" }), t }); } finally { image.close(); }
        t += info.durs[i] / 1000;
      }
    } catch (e) {
      frames.forEach((f) => f.bmp.close());
      throw e;
    } finally {
      dec.close();
    }
    return { frames, duration: info.duration, width: w, height: hh };
  }

  // Captura un GIF a fps fijo durante dur segundos (si dur supera al GIF, este se repite).
  async function captureAnimation(file, dur, fps, side, mode, onProgress, signal, matte = null) {
    const t0 = performance.now();
    const info = await probeAnimation(file);
    const ends = [];
    let acc = 0;
    for (const d of info.durs) { acc += d; ends.push(acc); }
    const total = acc || 1;
    const n = Math.max(1, Math.round(dur * fps));
    const want = [];
    for (let i = 0; i < n; i++) {
      const t = (((i + 0.5) * 1000) / fps) % total;
      let k = 0;
      while (k < ends.length - 1 && ends[k] <= t) k++;
      want.push(k);
    }
    const needed = [...new Set(want)].sort((a, b) => a - b);
    const snap = makeSnapper(side, mode, matte);
    const starts = info.durs.map((d, k) => (ends[k] - d) / 1000);
    const byIndex = new Map();
    const dec = await openDecoder(file);
    try {
      for (let j = 0; j < needed.length; j++) {
        checkAbort(signal);
        const { image } = await dec.decode({ frameIndex: needed[j] });
        const s = snap(image, starts[needed[j]]);
        image.close();
        byIndex.set(needed[j], { bmp: await s.bmpPromise, fp: s.fp });
        if (onProgress && (j % 5 === 0 || j === needed.length - 1)) onProgress(T("Reading GIF frames {0}/{1}", j + 1, needed.length), (j + 1) / needed.length);
      }
    } finally {
      dec.close();
    }
    const frames = want.map((k) => byIndex.get(k));
    log("info", "gif:cuadros", { cuadrosGif: info.frames, usados: needed.length, cuadros: frames.length, fpsCaptura: fps, ladoCaptura: side, duracionGif: info.duration, ms: Math.round(performance.now() - t0) });
    return frames;
  }

  // Frames of a GIF (all of them) or a video (at the given times, in seconds of the clip), one at a time, at
  // most maxSide px: for the cut-out. next() → { t, canvas } (the same canvas each time) or null at the end.
  async function sourceFrames(file, kind, times, maxSide) {
    let i = 0, canvas = null, ctx = null;
    const fit = (w, h) => {
      const k = Math.min(1, maxSide / Math.max(w, h));
      const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      if (!canvas) { canvas = new OffscreenCanvas(W, H); ctx = canvas.getContext("2d"); }
      return [canvas.width, canvas.height];
    };
    if (kind === "gif") {
      const info = await probeAnimation(file), starts = [];
      let acc = 0;
      for (const d of info.durs) { starts.push(acc / 1000); acc += d; }
      const dec = await openDecoder(file);
      return {
        total: info.frames,
        duration: info.duration,
        async next() {
          if (i >= info.frames) return null;
          const { image } = await dec.decode({ frameIndex: i });
          try {
            const [W, H] = fit(image.displayWidth, image.displayHeight);
            ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
            ctx.drawImage(image, 0, 0, W, H);
          } finally { image.close(); }
          return { t: starts[i++], canvas };
        },
        close() { try { dec.close(); } catch (e) { /* already closed */ } },
      };
    }
    const v = await loadVideo(file), off = v._waasOffset || 0, maxT = Math.max(0, v.duration - 0.001);
    return {
      total: times.length,
      async next() {
        if (i >= times.length) return null;
        const t = times[i++];
        await seek(v, Math.min(off + t, maxT));
        const [W, H] = fit(v.videoWidth, v.videoHeight);
        ctx.drawImage(v, 0, 0, W, H);
        return { t, canvas };
      },
      close() { URL.revokeObjectURL(v._waasUrl); v.removeAttribute("src"); v.load(); },
    };
  }

  // Imagen fija (JPG, PNG, WebP…). En un GIF se toma el primer cuadro.
  async function probeImage(file) {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch (e) { throw new Error(T("The browser could not read the image (") + (e && e.message ? e.message : e) + ")"); }
    const out = { width: bmp.width, height: bmp.height, animated: false };
    bmp.close();
    if (isAnimationFile(file) && typeof ImageDecoder !== "undefined") {
      try { out.animated = (await probeAnimation(file)).animated; } catch (e) { /* se usa como imagen fija */ }
    }
    return out;
  }

  async function captureImage(file, side, mode) {
    const bmp = await createImageBitmap(file);
    try {
      const s = makeSnapper(side, mode)(bmp);
      return { bmp: await s.bmpPromise, fp: s.fp };
    } finally {
      bmp.close();
    }
  }

  // Línea de tiempo del sticker: los cuadros capturados (que cubren capDur) se reparten en dur
  // segundos. Si dur es mayor, la animación se repite ("repetir") o se queda en su último cuadro.
  function fitTimeline(captured, capDur, dur, fps, fit) {
    const n = Math.max(1, Math.round(dur * fps));
    if (n === captured.length) return captured;
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / fps;
      const tv = fit === "repetir" ? t % capDur : Math.min(t, capDur);
      out[i] = captured[Math.max(0, Math.min(captured.length - 1, Math.floor(tv * fps)))];
    }
    return out;
  }

  // ---------------------------------------------------------------- WebP
  function readChunks(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    if (tag(0) !== "RIFF" || tag(8) !== "WEBP") throw new Error("Canvas did not return a valid WebP");
    const chunks = [];
    let i = 12;
    while (i + 8 <= bytes.length) {
      const fourcc = tag(i);
      const size = dv.getUint32(i + 4, true);
      chunks.push({ fourcc, data: bytes.subarray(i + 8, i + 8 + size) });
      i += 8 + size + (size & 1);
    }
    return chunks;
  }

  function chunk(fourcc, data) {
    const pad = data.length & 1;
    const out = new Uint8Array(8 + data.length + pad);
    out.set(te.encode(fourcc), 0);
    new DataView(out.buffer).setUint32(4, data.length, true);
    out.set(data, 8);
    return out;
  }

  function concat(parts) {
    const len = parts.reduce((a, p) => a + p.length, 0);
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  function u24(arr, off, v) { arr[off] = v & 255; arr[off + 1] = (v >> 8) & 255; arr[off + 2] = (v >> 16) & 255; }

  // A frame is either a captured picture { bmp, fp } or an effect frame { src, st, key, fx } that is
  // drawn on demand from its source picture (so effects never multiply the memory used).
  // A moving-parts frame { wsrc, plan, ws, key } is the picture { bmp, fp } bent by the parts at one moment.
  // A slideshow frame with moving parts { sl: { t, cuts, trans, dur, st, bmps, plans, wss }, key }: the photos
  // on screen are bent, then laid out with the transition.
  const pictureOf = (x, side) => (x.sl ? slidePicture(x.sl, side) : x.wsrc ? WAAS.parts.render(x.wsrc.bmp, x.plan, x.ws, side) : x.bmp);
  const slTmp = [];
  let slComp = null;
  function slidePicture(S, side) {
    const srcs = S.bmps.slice();
    let slot = 0;
    for (const k of [S.st.a, S.st.b]) {
      if (k < 0 || !S.wss[k]) continue;
      const n = S.bmps[k].width;
      const c = WAAS.parts.render(S.bmps[k], S.plans[k], S.wss[k], n);
      let tmp = slTmp[slot];
      if (!tmp || tmp.width !== n) tmp = slTmp[slot] = new OffscreenCanvas(n, n);
      slot++;
      const tx = tmp.getContext("2d");
      tx.clearRect(0, 0, n, n);
      tx.drawImage(c, 0, 0);
      srcs[k] = tmp;
    }
    if (!slComp || slComp.width !== side) slComp = new OffscreenCanvas(side, side);
    WAAS.slides.draw(slComp.getContext("2d"), srcs, S.t, S.cuts, S.trans, S.dur, side);
    return slComp;
  }
  function drawSticker(ctx, f, side) {
    if (f.src) { WAAS.fx.draw(ctx, pictureOf(f.src, side), f.st, side, f.fx); return; }
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(pictureOf(f, side), 0, 0, side, side);
  }
  // Whether two frames look the same (repeated frames are merged and cost almost nothing).
  function sameFrame(a, b) {
    if (a === b) return true;
    if (a.key || b.key) return !!a.key && a.key === b.key;
    return sameBytes(a.fp, b.fp);
  }
  const basesOf = (x) => (x.sl ? x.sl.bmps : [x.wsrc ? x.wsrc.bmp : x.bmp]);
  const bitmapsOf = (f) => basesOf(f.src || f);

  // Codifica un cuadro como WebP estático y devuelve los sub-chunks de imagen (ALPH + VP8 / VP8L).
  async function encodeStaticFrame(frame, quality, canvas, ctx) {
    drawSticker(ctx, frame, canvas.width);
    const blob = await canvas.convertToBlob({ type: "image/webp", quality });
    if (blob.type !== "image/webp") throw new Error("This browser cannot encode WebP (returned " + blob.type + "). Use Chrome or Edge.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const parts = readChunks(bytes).filter((c) => c.fourcc === "ALPH" || c.fourcc === "VP8 " || c.fourcc === "VP8L");
    if (!parts.some((c) => c.fourcc === "VP8 " || c.fourcc === "VP8L")) throw new Error("WebP missing image data");
    const payload = concat(parts.map((c) => chunk(c.fourcc, c.data)));
    const hasAlpha = parts.some((c) => c.fourcc === "ALPH" || c.fourcc === "VP8L");
    return { payload, hasAlpha };
  }

  function buildAnimatedWebp(frames, exif, side = SIDE) {
    // frames: [{payload, hasAlpha, durationMs}]
    const anyAlpha = frames.some((f) => f.hasAlpha);
    const vp8x = new Uint8Array(10);
    vp8x[0] = 0x02 | (anyAlpha ? 0x10 : 0) | (exif ? 0x08 : 0); // animación, alfa, EXIF
    u24(vp8x, 4, side - 1);
    u24(vp8x, 7, side - 1);
    const anim = new Uint8Array(6); // color de fondo 0 (transparente), bucle infinito
    const parts = [chunk("VP8X", vp8x), chunk("ANIM", anim)];
    for (const f of frames) {
      const hdr = new Uint8Array(16);
      u24(hdr, 0, 0); u24(hdr, 3, 0);
      u24(hdr, 6, side - 1); u24(hdr, 9, side - 1);
      u24(hdr, 12, Math.max(1, Math.min(0xffffff, f.durationMs)));
      hdr[15] = 0x02; // sin mezcla (cada cuadro reemplaza al anterior), sin descarte
      parts.push(chunk("ANMF", concat([hdr, f.payload])));
    }
    if (exif) parts.push(chunk("EXIF", exif));
    const body = concat(parts);
    const riff = new Uint8Array(12);
    riff.set(te.encode("RIFF"), 0);
    new DataView(riff.buffer).setUint32(4, 4 + body.length, true);
    riff.set(te.encode("WEBP"), 8);
    return concat([riff, body]);
  }

  // WebP fijo (un solo cuadro, sin animación) con los metadatos de WhatsApp.
  function buildStillWebp(frame, exif, side = SIDE) {
    const vp8x = new Uint8Array(10);
    vp8x[0] = (frame.hasAlpha ? 0x10 : 0) | (exif ? 0x08 : 0);
    u24(vp8x, 4, side - 1);
    u24(vp8x, 7, side - 1);
    const body = concat([chunk("VP8X", vp8x), frame.payload].concat(exif ? [chunk("EXIF", exif)] : []));
    const riff = new Uint8Array(12);
    riff.set(te.encode("RIFF"), 0);
    new DataView(riff.buffer).setUint32(4, 4 + body.length, true);
    riff.set(te.encode("WEBP"), 8);
    return concat([riff, body]);
  }

  function exifWhatsApp(meta) {
    // Bloque TIFF big-endian con un único tag 0x5741 ("WA") que contiene el JSON (igual que WhatsApp).
    const js = te.encode(JSON.stringify(meta));
    const out = new Uint8Array(26 + js.length);
    const dv = new DataView(out.buffer);
    out.set([0x4d, 0x4d, 0x00, 0x2a], 0);
    dv.setUint32(4, 8);
    dv.setUint16(8, 1);
    dv.setUint16(10, 0x5741);
    dv.setUint16(12, 7);
    dv.setUint32(14, js.length);
    dv.setUint32(18, 26);
    dv.setUint32(22, 0);
    out.set(js, 26);
    return out;
  }

  function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // Elige qué cuadros capturados usar para un fps y cuánto dura cada uno.
  function plan(nCaptured, dur, fps, captureFps) {
    const totalMs = Math.round(dur * 1000);
    const count = Math.max(1, Math.round(dur * fps));
    const out = [];
    for (let k = 0; k < count; k++) {
      const startMs = Math.round((k * 1000) / fps);
      const endMs = k === count - 1 ? totalMs : Math.min(totalMs, Math.round(((k + 1) * 1000) / fps));
      const idx = Math.min(nCaptured - 1, Math.round((k * captureFps) / fps));
      out.push({ idx, durationMs: Math.max(1, endMs - startMs) });
    }
    return out;
  }

  // Codifica el sticker para un lado y fps dados. Empieza con la calidad del lado y la baja
  // solo si hace falta para no pasar de 1 MB.
  async function encodeWebp(an, side, fps, exifMeta, { onProgress, signal, syncMs = 0, still = false }) {
    const { frames, dur, captureFps } = an;
    const canvas = new OffscreenCanvas(side, side);
    const ctx = canvas.getContext("2d");
    const p = plan(frames.length, dur, fps, captureFps);
    const qStart = Q_BY_SIDE[side] || 0.5;
    const qList = [];
    for (let q = qStart; q >= Q_MIN - 1e-9; q -= 0.1) qList.push(+q.toFixed(2));
    if (qList[qList.length - 1] > Q_MIN) qList.push(Q_MIN);
    const attempts = [];
    let best = null;
    for (let i = 0; i < qList.length; i++) {
      const q = qList[i];
      // Con la muestra del análisis se salta directo a una calidad que probablemente quepa.
      if (best && an.sampleBytes && i < qList.length - 1) {
        const ratio = sampleAvg(an, side, q) / sampleAvg(an, side, best.q);
        if (ratio > 0 && best.bytes.length * ratio > MAX_STICKER_BYTES * 0.98) { attempts.push({ q, saltado: true, previsto: Math.round(best.bytes.length * ratio) }); continue; }
      }
      const cache = new Map();
      const out = [];
      let prevF = null;
      for (let k = 0; k < p.length; k++) {
        checkAbort(signal);
        const f = frames[p[k].idx];
        const prev = out[out.length - 1];
        // Cuadro repetido (mismo criterio que la estimación): se alarga el anterior y no se codifica.
        if (prev && prevF && sameFrame(f, prevF)) { prev.durationMs += p[k].durationMs; continue; }
        let enc = cache.get(f);
        if (!enc) { enc = await encodeStaticFrame(f, q, canvas, ctx); cache.set(f, enc); }
        prevF = f;
        if (prev && sameBytes(prev.payload, enc.payload)) prev.durationMs += p[k].durationMs;
        else out.push({ payload: enc.payload, hasAlpha: enc.hasAlpha, durationMs: p[k].durationMs });
        if (onProgress && k % 10 === 0) onProgress(T("Encoding ({0} px, {1} fps, quality {2}) {3}/{4}", side, fps, Math.round(q * 100), k + 1, p.length), (k + 1) / p.length);
      }
      // Compensación de desfase: el primer cuadro se muestra syncMs más, para que la imagen espere al audio.
      if (syncMs > 0 && !still) out[0] = { ...out[0], durationMs: out[0].durationMs + syncMs };
      const bytes = still ? buildStillWebp(out[0], exifWhatsApp(exifMeta), side) : buildAnimatedWebp(out, exifWhatsApp(exifMeta), side);
      attempts.push({ q, bytes: bytes.length, cuadros: out.length });
      best = { bytes, side, fps, q, frames: out.length };
      if (bytes.length <= MAX_STICKER_BYTES) break;
    }
    log("info", "webp:intentos", { side, fps, intentos: attempts });
    if (!best || best.bytes.length > MAX_STICKER_BYTES) {
      throw new Error(T("Exceeds 1 MB even at minimum quality ({0} KB). Choose lower fps or resolution.", Math.round(best.bytes.length / 1000)));
    }
    return best;
  }

  function sampleAvg(an, side, q) {
    const m = an.sampleBytes && an.sampleBytes[side];
    if (!m) return 0;
    if (m[q] != null) return m[q];
    // Interpolación lineal entre las calidades medidas.
    const qs = Object.keys(m).map(Number).sort((x, y) => x - y);
    if (q <= qs[0]) return m[qs[0]];
    if (q >= qs[qs.length - 1]) return m[qs[qs.length - 1]];
    for (let i = 0; i < qs.length - 1; i++) if (q >= qs[i] && q <= qs[i + 1]) {
      const t = (q - qs[i]) / (qs[i + 1] - qs[i]);
      return m[qs[i]] + t * (m[qs[i + 1]] - m[qs[i]]);
    }
    return 0;
  }

  // ---------------------------------------------------------------- audio
  // El audio decodificado se guarda por archivo: la forma de onda y la creación no lo decodifican dos veces.
  const audioCache = new WeakMap();
  function decodeAudioFile(file) {
    if (!audioCache.has(file)) {
      const p = (async () => {
        const buf = await file.arrayBuffer();
        try {
          const dctx = new OfflineAudioContext(1, SAMPLE_RATE, SAMPLE_RATE);
          return await dctx.decodeAudioData(buf);
        } catch (e) {
          const err = new Error(T("Could not read audio. Does the file have sound? (") + (e && e.message ? e.message : e) + ")");
          err.cause = e;
          throw err;
        }
      })();
      p.catch(() => audioCache.delete(file));
      audioCache.set(file, p);
    }
    return audioCache.get(file);
  }

  // Duración y forma de onda (picos por tramo) de un archivo de audio o de video.
  async function probeAudio(file, buckets = 1200) {
    const d = await decodeAudioFile(file);
    const chans = Array.from({ length: d.numberOfChannels }, (_, c) => d.getChannelData(c));
    const per = Math.max(1, Math.floor(d.length / buckets));
    const peaks = new Float32Array(Math.ceil(d.length / per));
    let max = 0;
    for (let b = 0; b < peaks.length; b++) {
      let p = 0;
      const end = Math.min(d.length, (b + 1) * per);
      for (const ch of chans) for (let i = b * per; i < end; i += 4) { const a = Math.abs(ch[i]); if (a > p) p = a; }
      peaks[b] = p;
      if (p > max) max = p;
    }
    return { duration: d.duration, channels: d.numberOfChannels, peaks, peakMax: max };
  }

  // The sticker's sound, with its effects (see audiofx.js).
  // A = { file, start, srcDur, dur, tfx, afx, plan, layers, bgVol }:
  //   srcDur: length of the source clip (defaults to dur); tfx: { speed, dir } when it is the video's own
  //   sound (it follows the picture); afx: sound effects; plan: WAAS.afx.plan() (worked out if missing).
  //   layers: extra sounds mixed on top (see mixLayers); bgVol: background volume 0..1 when there are layers.
  // edgeMs: tiny fade where a separate sound is cut, so the cut does not click.
  async function renderSound(A, edgeMs = 0) {
    const decoded = await decodeAudioFile(A.file);
    const srcLen = A.srcDur || A.dur;
    if (decoded.duration < A.start + 0.05) throw new Error(T("Audio is {0} s long and the clip starts at {1} s", decoded.duration.toFixed(2), A.start.toFixed(2)));
    const afx = WAAS.afx.normalize(A.afx);
    const pl = A.plan || WAAS.afx.plan({ srcLen, tfx: A.tfx || null, afx });
    const pcm = await WAAS.afx.render(decoded, A.start, srcLen, pl, afx, { edgeMs });
    if (A.layers && A.layers.length) {
      // The background can be turned down so the extra sounds stand out.
      const bg = A.bgVol == null ? 1 : Math.max(0, Math.min(1, A.bgVol));
      if (bg !== 1) for (let i = 0; i < pcm.length; i++) pcm[i] *= bg;
      await mixLayers(pcm, A.layers);
    }
    let peak = 0, sumsq = 0;
    for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; sumsq += pcm[i] * pcm[i]; }
    const rms = Math.sqrt(sumsq / pcm.length);
    log("info", "audio:pcm", { canalesOriginales: decoded.numberOfChannels, rateOriginal: decoded.sampleRate, duracionAudio: decoded.duration, muestras: pcm.length, pico: +peak.toFixed(4), rms: +rms.toFixed(4),
      efectos: WAAS.afx.summary(afx, !!A.tfx, pl), velocidad: +pl.rate.toFixed(4), pasada: +pl.unit.toFixed(3), total: +pl.total.toFixed(3) });
    if (peak < 0.0005) log("warn", "audio:silencio", "El tramo elegido parece no tener sonido");
    return pcm;
  }

  // Extra sounds on top of the background: each { file, at, start, len, vol } plays once, from `at` seconds
  // into the sticker, without the background's effects. Cut at the end of the sticker's sound.
  async function mixLayers(pcm, layers) {
    const SR = SAMPLE_RATE, fade = Math.round(0.005 * SR);
    let mixed = 0;
    for (const L of layers) {
      const d = await decodeAudioFile(L.file);
      const chans = Array.from({ length: d.numberOfChannels }, (_, c) => d.getChannelData(c));
      const from = Math.max(0, Math.round((L.start || 0) * SR));
      const n = Math.min(d.length - from, Math.round((L.len > 0 ? L.len : d.duration) * SR));
      const at = Math.round(Math.max(0, L.at || 0) * SR);
      const end = Math.min(pcm.length - at, n);
      if (end <= 0) continue;
      const vol = L.vol == null ? 1 : Math.max(0, Math.min(2, L.vol)), k = vol / chans.length;
      for (let i = 0; i < end; i++) {
        let x = 0;
        for (const ch of chans) x += ch[from + i];
        // Tiny fades where the clip starts and ends (or is cut), so it does not click.
        const g = Math.min(1, i / fade, (end - 1 - i) / fade);
        pcm[at + i] += x * k * g;
      }
      mixed++;
    }
    if (!mixed) return;
    // Soft limit: sounds added together can go over full scale; round off the top instead of clipping.
    for (let i = 0; i < pcm.length; i++) {
      const a = Math.abs(pcm[i]);
      if (a > 0.8) pcm[i] = Math.sign(pcm[i]) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
    }
    log("info", "audio:capas", { capas: mixed });
  }

  async function encodeOpus(pcm, bitrate = 32000, music = false) {
    if (typeof AudioEncoder === "undefined") throw new Error(T("This browser lacks WebCodecs (AudioEncoder). Use an up-to-date Chrome or Edge."));
    const base = { codec: "opus", sampleRate: SAMPLE_RATE, numberOfChannels: 1, bitrate };
    const candidates = [
      ...(music ? [{ ...base, bitrateMode: "variable", opus: { frameDuration: 20000, complexity: 10, application: "audio", signal: "music" } }] : []),
      { ...base, bitrateMode: "variable", opus: { frameDuration: 20000, complexity: 10, application: "voip", signal: "voice" } },
      { ...base, bitrateMode: "variable", opus: { frameDuration: 20000 } },
      base,
    ];
    let config = null;
    for (const c of candidates) {
      try { if ((await AudioEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch (e) { /* probar siguiente */ }
    }
    if (!config) throw new Error("This browser cannot encode Opus with WebCodecs");
    const packets = [];
    let description = null;
    let encError = null;
    const enc = new AudioEncoder({
      output: (chunkOut, meta) => {
        const b = new Uint8Array(chunkOut.byteLength);
        chunkOut.copyTo(b);
        packets.push(b);
        if (!description && meta && meta.decoderConfig && meta.decoderConfig.description) {
          const d = meta.decoderConfig.description;
          description = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
        }
      },
      error: (e) => { encError = e; },
    });
    enc.configure(config);
    const BLOCK = 960 * 50;
    for (let i = 0; i < pcm.length; i += BLOCK) {
      const n = Math.min(BLOCK, pcm.length - i);
      const data = new Float32Array(pcm.subarray(i, i + n));
      const ad = new AudioData({ format: "f32-planar", sampleRate: SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 1, timestamp: Math.round((i / SAMPLE_RATE) * 1e6), data });
      enc.encode(ad);
      ad.close();
    }
    await enc.flush();
    enc.close();
    if (encError) throw encError;
    let preSkip = 312;
    if (description && description.length >= 12 && String.fromCharCode(...description.subarray(0, 8)) === "OpusHead") {
      preSkip = description[10] | (description[11] << 8);
    }
    return { packets, preSkip, config };
  }

  // Ogg (RFC 3533) + encapsulado Opus (RFC 7845)
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let r = i << 24;
      for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
      t[i] = r >>> 0;
    }
    return t;
  })();
  function oggCrc(bytes) {
    let c = 0;
    for (let i = 0; i < bytes.length; i++) c = ((c << 8) ^ CRC_TABLE[((c >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
    return c >>> 0;
  }
  function oggPage(headerType, granule, serial, seq, packetList) {
    const lacing = [];
    for (const p of packetList) {
      let len = p.length;
      while (len >= 255) { lacing.push(255); len -= 255; }
      lacing.push(len);
    }
    if (lacing.length > 255) throw new Error("Ogg page has too many segments");
    const dataLen = packetList.reduce((a, p) => a + p.length, 0);
    const page = new Uint8Array(27 + lacing.length + dataLen);
    const dv = new DataView(page.buffer);
    page.set(te.encode("OggS"), 0);
    page[4] = 0;
    page[5] = headerType;
    dv.setBigInt64(6, BigInt(granule), true);
    dv.setUint32(14, serial, true);
    dv.setUint32(18, seq, true);
    dv.setUint32(22, 0, true);
    page[26] = lacing.length;
    page.set(lacing, 27);
    let o = 27 + lacing.length;
    for (const p of packetList) { page.set(p, o); o += p.length; }
    dv.setUint32(22, oggCrc(page), true);
    return page;
  }
  function buildOggOpus(packets, preSkip, totalSamples) {
    const serial = (Math.random() * 0xffffffff) >>> 0;
    const head = new Uint8Array(19);
    head.set(te.encode("OpusHead"), 0);
    head[8] = 1; head[9] = 1;
    new DataView(head.buffer).setUint16(10, preSkip, true);
    new DataView(head.buffer).setUint32(12, SAMPLE_RATE, true);
    const vendor = te.encode("WAAudioStickers");
    const tags = new Uint8Array(8 + 4 + vendor.length + 4);
    tags.set(te.encode("OpusTags"), 0);
    new DataView(tags.buffer).setUint32(8, vendor.length, true);
    tags.set(vendor, 12);
    const pages = [oggPage(0x02, 0, serial, 0, [head]), oggPage(0x00, 0, serial, 1, [tags])];
    const finalGranule = preSkip + totalSamples;
    const PER_PAGE = 50; // ~1 s por página con cuadros de 20 ms
    let seq = 2;
    for (let i = 0; i < packets.length; i += PER_PAGE) {
      const group = packets.slice(i, i + PER_PAGE);
      const last = i + PER_PAGE >= packets.length;
      const granule = last ? finalGranule : Math.min(finalGranule, preSkip + (i + group.length) * 960);
      pages.push(oggPage(last ? 0x04 : 0x00, granule, serial, seq++, group));
    }
    return concat(pages);
  }

  async function sha256b64(bytes) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    let s = "";
    for (const b of h) s += String.fromCharCode(b);
    return btoa(s);
  }

  async function verifyOgg(bytes) {
    try {
      const ctx = new OfflineAudioContext(1, SAMPLE_RATE, SAMPLE_RATE);
      const buf = await ctx.decodeAudioData(bytes.slice().buffer);
      return { ok: true, duracion: +buf.duration.toFixed(3) };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  }

  // ---------------------------------------------------------------- metadatos del sticker
  // WhatsApp muestra el nombre del paquete y el autor bajo el sticker. Los stickers con el mismo
  // paquete y autor comparten identificador (se calcula a partir de ambos) para agruparse.
  async function packIdFor(packName, publisher) {
    if (!packName && !publisher) return crypto.randomUUID();
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode("stickers-con-sonido|" + packName + "|" + publisher)));
    const x = Array.from(h.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
  }
  async function stickerMeta({ packName = "", publisher = "", soundSha }) {
    packName = String(packName || "").trim().slice(0, 128);
    publisher = String(publisher || "").trim().slice(0, 128);
    const meta = { "sticker-pack-id": await packIdFor(packName, publisher) };
    if (packName) meta["sticker-pack-name"] = packName;
    if (publisher) meta["sticker-pack-publisher"] = publisher;
    meta.emojis = soundSha ? ["🔊"] : ["🙂"];
    if (soundSha) meta["sound-sha256"] = soundSha;
    return meta;
  }
  // Cambia los metadatos (EXIF) de un sticker ya creado sin volver a codificarlo.
  async function retagWebp(blob, { packName, publisher, soundSha }) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const chunks = readChunks(bytes).filter((c) => c.fourcc !== "EXIF");
    const vp8x = chunks.find((c) => c.fourcc === "VP8X");
    if (vp8x) { const d = new Uint8Array(vp8x.data); d[0] |= 0x08; vp8x.data = d; }
    const meta = await stickerMeta({ packName, publisher, soundSha });
    const body = concat([te.encode("WEBP")].concat(chunks.map((c) => chunk(c.fourcc, c.data)), [chunk("EXIF", exifWhatsApp(meta))]));
    const riff = new Uint8Array(8);
    riff.set(te.encode("RIFF"), 0);
    new DataView(riff.buffer).setUint32(4, body.length, true);
    return new Blob([concat([riff, body])], { type: "image/webp" });
  }

  // Loudness of the sound for each sticker frame (0..1): fast rise, slower fall, like a VU meter.
  function envelope(pcm, n, fps) {
    const raw = new Float32Array(n);
    const per = SAMPLE_RATE / fps;
    let max = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * per), b = Math.min(pcm.length, Math.floor((i + 1) * per));
      let s = 0;
      for (let k = a; k < b; k++) s += pcm[k] * pcm[k];
      raw[i] = b > a ? Math.sqrt(s / (b - a)) : 0;
      if (raw[i] > max) max = raw[i];
    }
    const out = new Array(n);
    const fall = Math.exp(-1 / (fps * 0.15));
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const v = max > 1e-4 ? raw[i] / max : 0;
      prev = Math.max(v, prev * fall);
      out[i] = Math.round(prev * prev * 100) / 100; // squared: quiet parts stay still, hits jump
    }
    return out;
  }

  // Applies the effects to the sticker timeline. Every frame becomes an effect frame keyed by its
  // source picture and effect state, so identical frames are still detected (and merged).
  async function applyEffects(frames, fx, dur, fps, audio, signal) {
    await WAAS.fx.ready(fx);
    let env = null;
    if (WAAS.fx.needsEnvelope(fx) && !audio.silent) {
      try {
        const pcm = await renderSound(audio);
        env = envelope(pcm, frames.length, fps);
      } catch (e) { log("warn", "efectos:envolvente", String(e && e.message || e)); }
    }
    checkAbort(signal);
    const ids = new Map();
    const cache = new Map();
    let nextId = 0, prev = null;
    return frames.map((b, i) => {
      let id = ids.get(b);
      if (id == null) { id = prev && !b.key && !prev.key && sameBytes(b.fp, prev.fp) ? ids.get(prev) : nextId++; ids.set(b, id); }
      prev = b;
      const st = WAAS.fx.at(fx, (i + 0.5) / fps, dur, env ? env[i] : null);
      const key = id + "|" + WAAS.fx.stateKey(st);
      let f = cache.get(key);
      if (!f) { f = { src: b, st, key, fx }; cache.set(key, f); }
      return f;
    });
  }

  // Cut-out parts move over the picture with the gaps behind them filled in: the panel hands over the fill
  // its preview shows; without one it is made here, from the framed picture.
  async function partsPlan(list, dur, parts, fill, bmp, signal) {
    const P = WAAS.parts.plan(list, dur, { curve: parts.curve, hits: parts.hits, fill });
    if (P.cuts && !P.fill) {
      const F = await WAAS.parts.fill(bmp, { x0: 0, y0: 0, w: 1, h: 1 }, list, { signal });
      if (F) P.fill = { img: F.img, key: F.key, tf: [1, 1, 0, 0] };
    }
    if (P.cuts) log("info", "convert:cut-parts", { n: P.cuts, fill: P.fill ? (fill ? "panel" : "made here") : "none" });
    return P;
  }
  // Moving parts: every frame is the picture bent at that moment. Equal moments share one frame.
  async function applyParts(frames, parts, dur, fps, signal) {
    const P = await partsPlan(parts.list, dur, parts, parts.fill, frames[0] && frames[0].bmp, signal);
    const cache = new Map();
    return frames.map((b, i) => {
      const ws = WAAS.parts.stateAt(P, (i + 0.5) / fps);
      const key = "w" + ws.key;
      let f = cache.get(key);
      if (!f) { f = { wsrc: b, plan: P, ws, key }; cache.set(key, f); }
      return f;
    });
  }

  // ---------------------------------------------------------------- API pública
  // Paso 1: captura el tramo una sola vez y estima cuánto pesaría cada combinación de
  // resolución y fps. Los cuadros quedan en memoria para crear el sticker sin recapturar.
  //
  // Fuentes:
  // - visual: { kind: "video" | "gif" | "image", file, start, dur }  (un GIF se usa completo: start 0)
  // - audio:  { file, start, dur }  (puede ser otro archivo; por defecto, el mismo video y tramo)
  // - fit, cuando la imagen y el audio duran distinto:
  //   "repetir"       el sticker dura lo que el audio y la animación se repite;
  //   "congelar"      el sticker dura lo que el audio y queda en el último cuadro;
  //   "independiente" cada uno conserva su duración (WhatsApp no exige que coincidan).
  // Si la animación es más larga que el audio, con "repetir"/"congelar" se corta al largo del audio.
  // Una imagen fija siempre dura lo que el audio.
  // parts (photos only): { list: moving parts in sticker-square units (WAAS.parts.toSquare), curve, hits }.
  // A sticker without sound: audio = { silent: true, dur } (dur: how long a photo or slideshow lasts).
  async function analyze({ file, start = 0, duration, mode = "ajustar", visual, audio, fit = "repetir", effects = null, parts = null, captureMethod = "saltos", onProgress, signal }) {
    if (!visual) visual = { kind: "video", file, start, dur: duration };
    if (!audio) audio = { file: visual.file, start: visual.start, dur: visual.dur };
    const prog = onProgress || (() => {});
    const t0 = performance.now();
    const isImage = visual.kind === "image";
    // A slideshow is photos too: it lasts as long as the sound.
    const isSlides = visual.kind === "slides";
    // visual.dur is the length of the source clip; speed and direction change how long it shows.
    const fx = WAAS.fx.forKind(WAAS.fx.normalize(effects), visual.kind);
    const withFx = WAAS.fx.isActive(fx);
    const vDur = isImage || isSlides ? audio.dur : WAAS.fx.displayLen(visual.dur, fx);
    const dur = isImage || isSlides || fit !== "independiente" ? audio.dur : vDur; // duración del sticker
    const base = { file: visual.file, start: visual.start || 0, visual, audio, fit, dur, vDur, mode, fx };
    const fxLog = withFx ? WAAS.fx.summary(fx, visual.kind) : [];
    const withParts = isImage && !!parts && WAAS.parts.active(parts.list);
    if (withParts) fxLog.push(...WAAS.parts.summary(parts.list));
    if (visual.matte && (visual.kind === "video" || visual.kind === "gif")) fxLog.unshift(T("Cut out"));

    if (isImage && !WAAS.fx.isAnimated(fx) && !withParts) {
      // Un solo cuadro que dura todo el audio: no hay combinaciones de fps que elegir.
      log("info", "analizar:parametros", { tipo: "imagen", archivo: visual.file.name, bytes: visual.file.size, duracionAudio: audio.dur, modo: mode, efectos: fxLog });
      prog(T("Reading image…"), 0.3);
      let frames = [await captureImage(visual.file, SIDE, mode)];
      if (withFx) frames = await applyEffects(frames, fx, dur, 1, audio, signal);
      const cells = SIDES.map((side) => ({ side, fps: 1, estado: "ok", score: side }));
      const an = { ...base, frames, captureFps: 1, captureSide: SIDE, distinct: { 1: 1 }, cells, auto: cells[0], animated: false, ms: Math.round(performance.now() - t0) };
      prog(T("Image ready"), 1);
      return an;
    }

    const captureFps = captureFpsFor(dur);
    let captureSide, display, dispDur, slidePartsLog = [];
    if (isSlides) {
      captureSide = SIDE;
      const list = visual.slides || [];
      const cutList = visual.cuts || WAAS.slides.cuts(list.length, dur);
      const trans = visual.trans || "fade";
      log("info", "analizar:parametros", { tipo: "slides", fotos: list.length, cortes: cutList, transicion: trans, duracionAudio: audio.dur, captureFps, efectos: fxLog });
      // Each photo framed once as a square; transition frames are blends of two of them.
      const squares = [];
      for (let i = 0; i < list.length; i++) {
        checkAbort(signal);
        prog(T("Reading photo {0} of {1}…", i + 1, list.length), (0.6 * i) / list.length);
        squares.push(await captureImage(list[i].file, SIDE, list[i].crop || "ajustar"));
      }
      // Moving parts, per photo (in sticker-square units).
      const plans = [];
      try {
        for (let i = 0; i < list.length; i++) {
          const pl = parts && parts.slides && parts.slides[i];
          if (pl && WAAS.parts.active(pl)) prog(T("Moving the parts…"), 0.6);
          plans.push(pl && WAAS.parts.active(pl) ? await partsPlan(pl, dur, parts, parts.fills && parts.fills[i], squares[i].bmp, signal) : null);
        }
      } catch (e) {
        for (const q of squares) q.bmp.close();
        throw e;
      }
      const anyParts = plans.some(Boolean);
      if (anyParts) { slidePartsLog = WAAS.parts.summary((parts.slides || []).flatMap((x) => x || [])); fxLog.push(...slidePartsLog); }
      const n = Math.max(1, Math.round(dur * captureFps));
      const canvas = new OffscreenCanvas(SIDE, SIDE), ctx = canvas.getContext("2d");
      const fpCanvas = new OffscreenCanvas(32, 32), fpCtx = fpCanvas.getContext("2d", { willReadFrequently: true });
      const byKey = new Map();
      display = new Array(n);
      try {
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / captureFps;
          const st = WAAS.slides.at(t, cutList, trans, dur);
          const moving = [st.a, st.b].filter((k) => k >= 0 && plans[k]);
          if (moving.length) {
            const wss = {};
            let key = "p" + WAAS.slides.keyAt(t, cutList, trans, dur, captureFps);
            for (const k of moving) { wss[k] = WAAS.parts.stateAt(plans[k], t); key += "|" + k + ":" + wss[k].key; }
            let f = byKey.get(key);
            if (!f) { f = { sl: { t, cuts: cutList, trans, dur, st, bmps: squares.map((q) => q.bmp), plans, wss }, key }; byKey.set(key, f); }
            display[i] = f;
            continue;
          }
          if (st.b < 0) { display[i] = squares[Math.min(st.a, squares.length - 1)]; continue; }
          const key = WAAS.slides.keyAt(t, cutList, trans, dur, captureFps);
          let f = byKey.get(key);
          if (!f) {
            checkAbort(signal);
            WAAS.slides.draw(ctx, squares.map((q) => q.bmp), t, cutList, trans, dur, SIDE);
            fpCtx.clearRect(0, 0, 32, 32);
            fpCtx.drawImage(canvas, 0, 0, 32, 32);
            f = { bmp: await createImageBitmap(canvas), fp: fpCtx.getImageData(0, 0, 32, 32).data };
            byKey.set(key, f);
          }
          display[i] = f;
          if (i % 8 === 0) prog(T("Making transitions…"), 0.6 + (0.2 * i) / n);
        }
      } catch (e) {
        for (const q of squares) q.bmp.close();
        for (const f of byKey.values()) if (f.bmp) f.bmp.close();
        throw e;
      }
      // Photos bent by their parts are drawn when encoding: keep them all (closed with the frames).
      const used = new Set(display);
      if (!anyParts) for (const q of squares) if (!used.has(q)) q.bmp.close();
      dispDur = dur;
    } else if (isImage) {
      // A photo with moving effects becomes an animation of the same picture.
      captureSide = SIDE;
      log("info", "analizar:parametros", { tipo: "imagen animada", archivo: visual.file.name, bytes: visual.file.size, duracionAudio: audio.dur, modo: mode, captureFps, efectos: fxLog });
      prog(T("Reading image…"), 0.1);
      const f = await captureImage(visual.file, SIDE, mode);
      dispDur = dur;
      display = new Array(Math.max(1, Math.round(dur * captureFps))).fill(f);
    } else {
      // Source frames are read at captureFps × speed, then laid out on the sticker's timeline
      // (sped up, slowed down, reversed or there-and-back).
      const srcFps = Math.min(60, captureFps * fx.speed);
      const capSrc = fx.dir !== "normal" ? visual.dur : Math.min(visual.dur, Math.min(vDur, dur) * fx.speed);
      const slots = Math.ceil(capSrc * srcFps);
      captureSide = Math.max(64, Math.min(SIDE, Math.floor(Math.sqrt(CAPTURE_MEM_BYTES / (4 * slots)))));
      log("info", "analizar:parametros", {
        tipo: visual.kind, archivo: visual.file.name, bytes: visual.file.size, inicio: visual.start || 0, duracionImagen: vDur, duracionFuente: visual.dur,
        audioAparte: audio.file !== visual.file, duracionAudio: audio.dur, ajuste: fit, duracionSticker: dur, modo: mode, captureFps, srcFps, captureSide, efectos: fxLog,
      });
      const capProg = (t, f) => prog(t, f * 0.8);
      const captured = visual.kind === "gif"
        ? await captureAnimation(visual.file, capSrc, srcFps, captureSide, mode, capProg, signal, visual.matte || null)
        : await captureFrames(visual.file, visual.start || 0, capSrc, srcFps, captureSide, mode, capProg, signal, captureMethod, visual.matte || null);
      dispDur = WAAS.fx.displayLen(capSrc, fx);
      if (!WAAS.fx.hasTime(fx)) display = captured;
      else {
        display = Array.from({ length: Math.max(1, Math.round(dispDur * captureFps)) }, (_, i) =>
          captured[Math.max(0, Math.min(captured.length - 1, Math.floor(WAAS.fx.srcTime((i + 0.5) / captureFps, capSrc, fx) * srcFps)))]);
        const used = new Set(display);
        for (const c of new Set(captured)) if (!used.has(c)) c.bmp.close();
      }
    }
    let frames = fitTimeline(display, dispDur, dur, captureFps, fit);
    try {
      if (withParts) {
        prog(T("Moving the parts…"), 0.75);
        frames = await applyParts(frames, parts, dur, captureFps, signal);
      }
      if (withFx) {
        prog(T("Applying effects…"), 0.8);
        frames = await applyEffects(frames, fx, dur, captureFps, audio, signal);
      }
      const sides = SIDES.filter((x) => x <= captureSide);
      const fpsList = FPS_LIST.filter((x) => x <= captureFps);
      // Cuadros distintos para cada fps (los repetidos se fusionan y casi no pesan).
      const distinct = {};
      for (const f of fpsList) {
        const p = plan(frames.length, dur, f, captureFps);
        let d = 0;
        for (let k = 0; k < p.length; k++) {
          const a = frames[p[k].idx], b = k ? frames[p[k - 1].idx] : null;
          if (!b || !sameFrame(a, b)) d++;
        }
        distinct[f] = d;
      }
      // Muestra: hasta 24 cuadros distintos repartidos por el tramo, con un desplazamiento
      // irregular para no coincidir con contenidos que se repiten en ciclos (p. ej. cada segundo).
      const uniq = [];
      for (let i = 0; i < frames.length; i++) if (!i || !sameFrame(frames[i], frames[i - 1])) uniq.push(frames[i]);
      const M = Math.min(24, uniq.length);
      const sample = Array.from({ length: M }, (_, i) => uniq[Math.min(uniq.length - 1, Math.floor(((i + ((i * 0.618) % 1)) * uniq.length) / M))]);
      const sampleBytes = {};
      let done = 0;
      for (const side of sides) {
        const canvas = new OffscreenCanvas(side, side);
        const ctx = canvas.getContext("2d");
        sampleBytes[side] = {};
        for (const q of [Q_BY_SIDE[side], 0.35, Q_MIN]) {
          if (sampleBytes[side][q] != null) continue;
          let sum = 0;
          for (const f of sample) { checkAbort(signal); sum += (await encodeStaticFrame(f, q, canvas, ctx)).payload.length; }
          sampleBytes[side][q] = sum / sample.length;
        }
        prog(T("Calculating options…"), 0.8 + (0.2 * ++done) / sides.length);
      }
      const overhead = 32; // cabecera ANMF + chunk
      const cells = [];
      for (const side of SIDES) for (const fps of FPS_LIST) {
        if (!sampleBytes[side] || distinct[fps] == null) { cells.push({ side, fps, estado: "fuera" }); continue; }
        const n = distinct[fps];
        const est = (sampleBytes[side][Q_BY_SIDE[side]] + overhead) * n + 400;
        const estMin = (sampleBytes[side][Q_MIN] + overhead) * n + 400;
        const estado = est <= SAFE_BYTES ? "ok" : estMin <= SAFE_BYTES ? "baja" : "no";
        cells.push({ side, fps, est: Math.round(est), estMin: Math.round(estMin), estado, score: score(side, fps) });
      }
      const pick = (st) => cells.filter((c) => c.estado === st).sort((x, y) => y.score - x.score)[0];
      const auto = pick("ok") || pick("baja") || null;
      const an = { ...base, frames, captureFps, captureSide, sampleBytes, distinct, cells, auto, animated: true, ms: Math.round(performance.now() - t0),
        partsLog: withParts ? WAAS.parts.summary(parts.list) : slidePartsLog };
      log("info", "analizar:resultado", {
        ms: an.ms, captureFps, captureSide, distintos: distinct, muestra: M,
        auto: auto && { side: auto.side, fps: auto.fps, est: auto.est, estado: auto.estado },
        caben: cells.filter((c) => c.estado === "ok").length, conMenosCalidad: cells.filter((c) => c.estado === "baja").length,
      });
      prog(T("Options ready"), 1);
      return an;
    } catch (e) {
      release({ frames });
      throw e;
    }
  }

  function release(an) {
    if (!an || !an.frames) return;
    for (const b of new Set(an.frames.flatMap(bitmapsOf))) { try { b.close(); } catch (e) { /* ya cerrado */ } }
    an.frames = null;
  }

  // Paso 2: codifica el audio y el sticker con la combinación elegida.
  async function create(an, { side, fps, syncMs = 0, still = false, audio = null, onProgress, signal, packName = "", publisher = "" }) {
    if (!an || !an.frames) throw new Error("Calculate options for the clip first");
    syncMs = Math.max(0, Math.min(1000, Math.round(+syncMs || 0)));
    still = !!still && an.visual.kind === "image" && !an.animated;
    const prog = onProgress || (() => {});
    const t0 = performance.now();
    const { dur } = an;
    // El audio puede cambiar después del análisis sin recalcular: con "independiente" no afecta a los cuadros.
    const A = audio || an.audio;
    if (an.visual.kind === "image" || an.fit !== "independiente") {
      if (Math.abs(A.dur - an.audio.dur) > 0.002) throw new Error("Audio duration changed: recalculate options");
    }
    const cell = an.cells.find((c) => c.side === side && c.fps === fps);
    log("info", "crear:parametros", { side, fps, compensacionMs: syncMs, estatico: still, estimado: cell && cell.est, estado: cell && cell.estado });

    if (A.silent) {
      const exifMeta = await stickerMeta({ packName, publisher, soundSha: null });
      const w = await encodeWebp(an, side, fps, exifMeta, { onProgress: prog, signal, syncMs: 0, still });
      const info = {
        tipo: an.visual.kind, ajuste: an.fit, sinSonido: true,
        duracion: dur, duracionAudio: 0, segundosAudio: 0,
        fps: an.animated ? w.fps : null, efectos: [...(an.visual.matte && an.visual.kind !== "image" ? [T("Cut out")] : []), ...(an.partsLog || []), ...(an.fx ? WAAS.fx.summary(an.fx, an.visual.kind) : [])],
        efectosSonido: [], calidad: w.q, lado: w.side, cuadros: w.frames, isAnimated: !still,
        compensacionMs: 0, webpBytes: w.bytes.length, estimado: cell && cell.est,
        oggBytes: 0, paquete: exifMeta["sticker-pack-name"] || "", autor: exifMeta["sticker-pack-publisher"] || "",
        msTotal: Math.round(performance.now() - t0),
      };
      log("info", "crear:resultado", info);
      prog(T("Ready"), 1);
      return { webp: new Blob([w.bytes], { type: "image/webp" }), ogg: null, info };
    }
    // Audio: la tasa de bits baja en clips largos para no pasar de 1 MB (límite de WhatsApp).
    const bitrate = Math.max(12000, Math.min(32000, Math.floor((0.9 * MAX_AUDIO_BYTES * 8) / A.dur)));
    if ((bitrate / 8) * A.dur > 0.97 * MAX_AUDIO_BYTES) throw new Error(T("At {0} s the audio exceeds 1 MB (WhatsApp limit). Max is about {1} minutes.", Math.round(A.dur), Math.floor((0.9 * MAX_AUDIO_BYTES * 8) / 12000 / 60)));
    prog(T("Extracting audio…"), 0);
    // Un audio aparte se corta donde el usuario quiera: se suaviza el corte para evitar clics.
    const pcm = await renderSound(A, A.file !== an.visual.file ? 8 : 0);
    checkAbort(signal);
    prog(T("Encoding audio…"), 0.05);
    const { packets, preSkip, config } = await encodeOpus(pcm, bitrate);
    const ogg = buildOggOpus(packets, preSkip, pcm.length);
    if (ogg.length > MAX_AUDIO_BYTES) throw new Error(T("Audio is {0} KB (max 1000 KB)", Math.round(ogg.length / 1000)));
    const soundSha = await sha256b64(ogg);
    const oggCheck = await verifyOgg(ogg);
    log(oggCheck.ok ? "info" : "error", "audio:ogg", { bytes: ogg.length, paquetes: packets.length, preSkip, config, verificacion: oggCheck, soundSha256: soundSha });
    if (!oggCheck.ok) throw new Error(T("Generated audio cannot be played: ") + oggCheck.error);

    const exifMeta = await stickerMeta({ packName, publisher, soundSha });
    const w = await encodeWebp(an, side, fps, exifMeta, { onProgress: prog, signal, syncMs, still });
    const info = {
      tipo: an.visual.kind, ajuste: an.fit,
      duracion: dur, duracionAudio: A.dur, segundosAudio: Math.max(1, Math.round(A.dur)),
      fps: an.animated ? w.fps : null, efectos: [...(an.visual.matte && an.visual.kind !== "image" ? [T("Cut out")] : []), ...(an.partsLog || []), ...(an.fx ? WAAS.fx.summary(an.fx, an.visual.kind) : [])],
      efectosSonido: WAAS.afx.summary(WAAS.afx.normalize(A.afx), !!A.tfx, A.plan), calidad: w.q, lado: w.side, cuadros: w.frames, isAnimated: !still,
      compensacionMs: syncMs, webpBytes: w.bytes.length, estimado: cell && cell.est,
      oggBytes: ogg.length, audioKbps: Math.round(bitrate / 1000), soundSha256: soundSha, paquete: exifMeta["sticker-pack-name"] || "", autor: exifMeta["sticker-pack-publisher"] || "",
      msTotal: Math.round(performance.now() - t0),
    };
    log("info", "crear:resultado", info);
    prog(T("Ready"), 1);
    return { webp: new Blob([w.bytes], { type: "image/webp" }), ogg: new Blob([ogg], { type: "audio/ogg; codecs=opus" }), info };
  }

  // Atajo (pruebas): analizar + elegir (automático o fijo) + crear.
  async function convert({ file, start = 0, duration, mode = "ajustar", visual, audio, fit, still = false, syncMs = 0, side = "auto", fps = "auto", onProgress, signal }) {
    const an = await analyze({ file, start, duration, mode, visual, audio, fit, onProgress, signal });
    try {
      let c = an.auto;
      if (side !== "auto" || fps !== "auto") {
        const ok = an.cells.filter((x) => (side === "auto" || x.side === +side) && (fps === "auto" || x.fps === +fps) && x.estado !== "no" && x.estado !== "fuera");
        c = ok.sort((x, y) => y.score - x.score)[0];
      }
      if (!c) throw new Error(T("No combination fits under 1 MB for this clip"));
      const r = await create(an, { side: c.side, fps: c.fps, syncMs, still, onProgress, signal });
      r.analysis = { auto: an.auto, cells: an.cells, ms: an.ms, captureFps: an.captureFps, captureSide: an.captureSide };
      return r;
    } finally {
      release(an);
    }
  }

  // Comprobaciones del navegador para el diagnóstico.
  async function capabilities() {
    const out = { offscreenCanvas: typeof OffscreenCanvas !== "undefined", webCodecsAudio: typeof AudioEncoder !== "undefined" };
    try {
      const c = new OffscreenCanvas(4, 4);
      c.getContext("2d").fillRect(0, 0, 2, 2);
      const b = await c.convertToBlob({ type: "image/webp", quality: 0.5 });
      out.webpEncode = b.type;
    } catch (e) { out.webpEncode = "error: " + e.message; }
    if (out.webCodecsAudio) {
      try { out.opus = (await AudioEncoder.isConfigSupported({ codec: "opus", sampleRate: 48000, numberOfChannels: 1, bitrate: 32000 })).supported; } catch (e) { out.opus = "error: " + e.message; }
    }
    return out;
  }

  WAAS.convert = convert;
  WAAS.probeVideo = probeVideo;
  WAAS.probeAudio = probeAudio;
  WAAS.probeImage = probeImage;
  WAAS.probeAnimation = probeAnimation;
  WAAS.isAnimationFile = isAnimationFile;
  WAAS.capabilities = capabilities;
  WAAS.analyze = analyze;
  WAAS.retagWebp = retagWebp;
  WAAS.create = create;
  WAAS.release = release;
  WAAS.limits = { SIDE, MAX_STICKER_BYTES, MAX_AUDIO_BYTES, SIDES, FPS_LIST };
  WAAS.drawCrop = drawFrame;
  WAAS.renderSound = renderSound;
  WAAS.soundEnvelope = envelope;
  WAAS.gifPreviewFrames = previewFrames;
  WAAS.sourceFrames = sourceFrames;
  WAAS._internals = { envelope, sameFrame, buildOggOpus, buildAnimatedWebp, buildStillWebp, fitTimeline, exifWhatsApp, readChunks, chunk, concat, encodeOpus, decodeAudioFile, plan, sha256b64, score };
})();
