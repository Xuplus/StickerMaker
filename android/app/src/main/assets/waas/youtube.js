// Sounds from YouTube videos: search, listen at any moment of a video, and take a section of its sound.
// The app does the requests (YouTube can't be reached from WhatsApp's page): "youtube" for YouTube's own
// search and player answers, "youtubeBytes" for pieces of the sound file. Nothing is downloaded whole: the
// file's index says where each ~10 s piece is, so a moment two hours in is as quick as the start.
// YouTube changes without notice. What may need updating is CLIENT: a kind of player that gets plain links
// to the sound (see INNERTUBE_CLIENTS in yt-dlp, github.com/yt-dlp/yt-dlp, for the ones that work).
//
//   const yt = WAAS.youtube.create({ call })      call = the app bridge (netCall)
//   WAAS.youtube.link(text)                       { id, t } of a pasted link, or null
//   await yt.search(q, next)                      { items: [{ id, title, by, dur, live }], next }
//   const tr = await yt.open(id)                  { id, title, by, dur, mime, init, segs }
//   await yt.section(tr, a, b, name)              { file, a, dur }: an audio file of seconds a..b
//   yt.player(tr, audio)                          plays it in an <audio>: { close() }; set audio.currentTime to seek
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.youtube) return;
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));
  const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
  const WEB = { clientName: "WEB", clientVersion: "2.20261201.00.00" };
  const CLIENT = { id: "101", client: { clientName: "VISIONOS", clientVersion: "1.02", deviceMake: "Apple", deviceModel: "RealityDevice17,1", osName: "visionOS", osVersion: "26.5.23O471", userAgent: UA } };
  const ONLY_VIDEOS = "EgIQAQ=="; // search filter: videos

  const secs = (t) => {
    if (/^\d+$/.test(t)) return +t;
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  };
  function link(text) {
    const m = /(?:https?:\/\/)?(?:(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])([^\s]*)/i.exec(String(text || ""));
    if (!m) return null;
    const all = m[0], t = /[?&#](?:t|start)=([0-9hms]+)/.exec(all);
    return { id: m[1], t: t ? secs(t[1]) : 0 };
  }
  const textOf = (x) => (!x ? "" : x.simpleText != null ? x.simpleText : (x.runs || []).map((r) => r.text).join(""));
  const clock = (t) => { const p = String(t || "").split(":").map(Number); return p.length > 1 && p.every((n) => n >= 0) ? p.reduce((a, n) => a * 60 + n, 0) : 0; };

  // ---------------------------------------------------------------- the sound file (fragmented MP4)
  const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const u64 = (b, o) => u32(b, o) * 4294967296 + u32(b, o + 4);
  const kind = (b, o) => String.fromCharCode(b[o + 4], b[o + 5], b[o + 6], b[o + 7]);
  // The index: [{ from, to (bytes), a, b (seconds) }]. at: where the index starts in the file.
  function readIndex(b, at) {
    if (b.length < 32 || kind(b, 0) !== "sidx") throw new Error("no index");
    const v = b[8], scale = u32(b, 16);
    let o = 20, t = v ? u64(b, o) : u32(b, o);
    const off = v ? u64(b, o + 8) : u32(b, o + 4);
    o += v ? 16 : 8;
    let pos = at + u32(b, 0) + off;
    const n = (b[o + 2] << 8) | b[o + 3], out = [];
    o += 4;
    if (!scale || b.length < o + n * 12) throw new Error("bad index");
    for (let i = 0; i < n; i++, o += 12) {
      const x = u32(b, o), d = u32(b, o + 4);
      if (x >>> 31) throw new Error("nested index");
      out.push({ from: pos, to: pos + x - 1, a: t / scale, b: (t + d) / scale });
      pos += x; t += d;
    }
    return out;
  }
  // Pieces moved to the start of time, so they decode as a file of their own. Changes b in place.
  function rebase(b) {
    let base = null;
    const walk = (from, to) => {
      for (let o = from; o + 8 <= to;) {
        const n = u32(b, o), k = kind(b, o);
        if (n < 8 || o + n > to) break;
        if (k === "moof" || k === "traf") walk(o + 8, o + n);
        if (k === "tfdt") {
          const v = b[o + 8], t = v ? u64(b, o + 12) : u32(b, o + 12);
          if (base === null) base = t;
          const x = Math.max(0, t - base), dv = new DataView(b.buffer, b.byteOffset + o + 12, v ? 8 : 4);
          if (v) { dv.setUint32(0, Math.floor(x / 4294967296)); dv.setUint32(4, x >>> 0); } else dv.setUint32(0, x);
        }
        o += n;
      }
    };
    walk(0, b.length);
    return b;
  }
  const join = (list) => { const out = new Uint8Array(list.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of list) { out.set(x, o); o += x.length; } return out; };

  function create({ call }) {
    const hl = WAAS.i18n && WAAS.i18n.lang === "es" ? "es" : "en";
    const yt = {};
    let visitor = "";
    const ask = async (api, client, body) => {
      const headers = { "User-Agent": UA };
      if (visitor) headers["X-Goog-Visitor-Id"] = visitor;
      if (client === CLIENT.client) { headers["X-Youtube-Client-Name"] = CLIENT.id; headers["X-Youtube-Client-Version"] = client.clientVersion; }
      const c = { ...client, hl };
      if (visitor) c.visitorData = visitor;
      const r = JSON.parse(await call("youtube", JSON.stringify({ api, headers, body: JSON.stringify({ context: { client: c }, ...body }) }), 40000));
      const v = r.responseContext && r.responseContext.visitorData;
      if (v && !visitor) visitor = v;
      return r;
    };

    yt.search = async (q, next) => {
      const r = await ask("search", WEB, next ? { continuation: next } : { query: q, params: ONLY_VIDEOS });
      const items = [], seen = new Set();
      let more = null, any = 0;
      const walk = (o) => {
        if (!o || typeof o !== "object") return;
        if (Array.isArray(o)) { o.forEach(walk); return; }
        if (o.continuationItemRenderer) {
          const c = o.continuationItemRenderer.continuationEndpoint;
          if (c && c.continuationCommand) more = c.continuationCommand.token;
          return;
        }
        const v = o.videoRenderer;
        if (v && /^[A-Za-z0-9_-]{11}$/.test(v.videoId || "")) {
          any++;
          const dur = clock(textOf(v.lengthText));
          if (!seen.has(v.videoId) && dur) { seen.add(v.videoId); items.push({ id: v.videoId, title: textOf(v.title), by: textOf(v.ownerText || v.longBylineText), dur }); } // no length: a live video
          return;
        }
        Object.values(o).forEach(walk);
      };
      walk(r.contents || r.onResponseReceivedCommands);
      return { items, next: more, any };
    };

    const bytes = async (tr, from, to) => {
      for (let turn = 0; ; turn++) {
        try {
          const a = JSON.parse(await call("youtubeBytes", JSON.stringify({ url: tr.url, from, to, ua: UA }), 60000));
          const r = await fetch(a.url);
          if (!r.ok) throw new Error("HTTP " + r.status);
          const b = new Uint8Array(await r.arrayBuffer());
          if (b.length !== to - from + 1) throw new Error("short answer");
          return b;
        } catch (e) {
          // The links last some hours, and only on the connection they were made for: ask for a new one, once.
          if (turn || !/HTTP 4/.test(e.message || "")) throw e;
          log("info", "yt:new-link", { why: e.message });
          tr.url = (await sound(tr.id)).url;
        }
      }
    };
    // Where a video's sound is, or why YouTube doesn't give it.
    async function sound(id) {
      if (!visitor) try { await ask("visitor_id", WEB, {}); } catch (e) { /* it may work without */ }
      const r = await ask("player", CLIENT.client, { videoId: id, contentCheckOk: true, racyCheckOk: true });
      const p = r.playabilityStatus || {}, d = r.videoDetails || {};
      if (d.isLive || p.status === "LIVE_STREAM_OFFLINE") throw new Error(T("Live videos can't be used until they end."));
      const list = ((r.streamingData || {}).adaptiveFormats || []).filter((f) => f.url && f.initRange && f.indexRange && /^audio\/mp4/.test(f.mimeType || ""));
      if (p.status !== "OK" || !list.length) {
        log("warn", "yt:refused", { id, status: p.status, reason: p.reason, formats: ((r.streamingData || {}).adaptiveFormats || []).length });
        if (p.status === "LOGIN_REQUIRED" && !/age|edad/i.test(p.reason || "")) throw new Error(T("YouTube didn't give the sound of this video right now. Try another one, or this one again later."));
        throw new Error(p.status !== "OK" && p.reason ? T("YouTube doesn't let this video be used: {0}", p.reason) : T("The sound of this video can't be read. Try another one."));
      }
      // The original language (not a dub), the normal volume version, the best quality.
      const rank = (f) => (f.audioTrack && !f.audioTrack.audioIsDefault ? 0 : 4) + (f.isDrc ? 0 : 2) + (f.itag === 140 ? 1 : 0);
      const f = list.sort((a, b) => rank(b) - rank(a))[0];
      return { url: f.url, f, title: d.title || "", by: d.author || "", dur: +d.lengthSeconds || (+f.approxDurationMs || 0) / 1000 };
    }

    yt.open = async (id) => {
      const t0 = performance.now(), s = await sound(id);
      const tr = { id, title: s.title, by: s.by, url: s.url, mime: s.f.mimeType, got: new Map() };
      const ie = +s.f.initRange.end, xs = +s.f.indexRange.start, xe = +s.f.indexRange.end;
      const head = await bytes(tr, 0, Math.max(ie, xe));
      tr.init = head.slice(0, ie + 1);
      tr.segs = readIndex(head.subarray(xs, xe + 1), xs);
      tr.dur = tr.segs.length ? tr.segs[tr.segs.length - 1].b : s.dur;
      log("info", "yt:open", { id, dur: Math.round(tr.dur), pieces: tr.segs.length, itag: s.f.itag, ms: Math.round(performance.now() - t0) });
      return tr;
    };
    // Piece i of the sound (kept for a while: what you listened to doesn't come down again).
    const piece = (tr, i) => {
      if (!tr.got.has(i)) {
        const p = bytes(tr, tr.segs[i].from, tr.segs[i].to);
        p.catch(() => tr.got.delete(i));
        tr.got.set(i, p);
        if (tr.got.size > 30) tr.got.delete(tr.got.keys().next().value);
      }
      return tr.got.get(i);
    };
    const at = (tr, t) => { const i = tr.segs.findIndex((s) => t < s.b - 1e-3); return i < 0 ? tr.segs.length - 1 : i; };

    yt.section = async (tr, a, b, name) => {
      const t0 = performance.now();
      a = Math.max(0, a); b = Math.min(tr.dur, b);
      const i0 = at(tr, a), i1 = Math.max(i0, at(tr, b - 1e-3));
      const got = await Promise.all(Array.from({ length: i1 - i0 + 1 }, (_, k) => piece(tr, i0 + k)));
      const mp4 = join([tr.init, rebase(join(got))]), ctx = new OfflineAudioContext(1, 48000, 48000);
      const d = await ctx.decodeAudioData(mp4.buffer);
      const s0 = Math.max(0, Math.round((a - tr.segs[i0].a) * d.sampleRate)), s1 = Math.min(d.length, Math.round((b - tr.segs[i0].a) * d.sampleRate));
      if (s1 - s0 < 480) throw new Error(T("The sound of this video can't be read. Try another one."));
      const pcm = new Float32Array(s1 - s0);
      for (let c = 0; c < d.numberOfChannels; c++) { const x = d.getChannelData(c); for (let i = 0; i < pcm.length; i++) pcm[i] += x[s0 + i] / d.numberOfChannels; }
      // Kept as Ogg Opus: small in My stickers, and it can be trimmed to the exact moment.
      const I = WAAS._internals, enc = await I.encodeOpus(pcm, 128000, true);
      const ogg = I.buildOggOpus(enc.packets, enc.preSkip, pcm.length);
      const clean = String(name || tr.title || "YouTube").replace(/[\\/:*?"<>|\s]+/g, " ").trim().slice(0, 60) || "YouTube";
      log("info", "yt:section", { id: tr.id, a: Math.round(a), len: +(pcm.length / 48000).toFixed(1), pieces: got.length, kb: Math.round(ogg.length / 1000), ms: Math.round(performance.now() - t0) });
      return { file: new File([ogg], clean + ".ogg", { type: "audio/ogg", lastModified: Date.now() }), a, dur: pcm.length / 48000 };
    };

    yt.player = (tr, audio, onError) => {
      const ms = new MediaSource(), url = URL.createObjectURL(ms);
      let sb = null, closed = false, busy = false;
      const fail = (e) => { if (!closed && onError) onError(e); };
      const append = (b) => new Promise((res, rej) => {
        const done = (ev) => { sb.removeEventListener("updateend", done); sb.removeEventListener("error", done); if (ev.type === "error") rej(new Error("append")); else res(); };
        sb.addEventListener("updateend", done); sb.addEventListener("error", done);
        sb.appendBuffer(b);
      });
      const has = (s) => { const m = (s.a + s.b) / 2; for (let i = 0; i < sb.buffered.length; i++) if (sb.buffered.start(i) <= m && sb.buffered.end(i) >= m) return true; return false; };
      const drop = (a, b) => new Promise((res) => { if (!(b > a)) return res(); sb.addEventListener("updateend", res, { once: true }); sb.remove(a, b); });
      // Keeps about 25 seconds ready from where it plays.
      async function pump() {
        if (busy || closed || !sb) return;
        busy = true;
        try {
          for (;;) {
            const t = audio.currentTime;
            let i = at(tr, t);
            while (i < tr.segs.length && has(tr.segs[i])) i++;
            if (i >= tr.segs.length) { if (ms.readyState === "open") ms.endOfStream(); break; }
            if (tr.segs[i].a > t + 25) break;
            const b = await piece(tr, i);
            if (closed) return;
            try { await append(b); } catch (e) {
              if (closed) return;
              if (e.name !== "QuotaExceededError") throw e;
              await drop(0, Math.max(0, audio.currentTime - 5));
              await append(b);
            }
          }
        } catch (e) { fail(e); } finally { busy = false; }
      }
      ms.addEventListener("sourceopen", async () => {
        if (sb || closed) { pump(); return; } // opens again when more is added after the end
        try {
          sb = ms.addSourceBuffer(tr.mime);
          ms.duration = tr.dur;
          await append(tr.init);
          pump();
        } catch (e) { fail(e); }
      });
      const ev = ["timeupdate", "seeking", "waiting"];
      ev.forEach((k) => audio.addEventListener(k, pump));
      audio.src = url;
      return { close: () => {
        if (closed) return;
        closed = true;
        ev.forEach((k) => audio.removeEventListener(k, pump));
        audio.pause(); audio.removeAttribute("src"); audio.load();
        URL.revokeObjectURL(url);
      } };
    };
    return yt;
  }
  WAAS.youtube = { create, link, _readIndex: readIndex, _rebase: rebase };
})();
