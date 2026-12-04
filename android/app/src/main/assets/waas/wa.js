// Adapted from WA-audio-stickers by Shirtep (https://github.com/Shirtep/WA-audio-stickers), English fork by vish-4-1.
// Licensed under PolyForm Noncommercial 1.0.0 (see LICENSE.md).
// Integración con WhatsApp Web: usa sus propios módulos internos (window.require) para
// subir el audio, enviar el sticker con stickerAudio y abrir el diálogo nativo de "Reenviar".
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  const log = (lvl, ev, data) => WAAS.log(lvl, ev, data);
  const W = (WAAS.wa = {});

  const SOUND_PROPS = ["sound_stickers_consumption_enabled", "sound_stickers_creation_enabled", "sound_stickers_audio_playing_enabled"];
  const NEEDED = [
    "WAWebChatCollection", "WAWebMsgCollection", "WAWebMediaPrep", "WAWebMediaOpaqueData",
    "WAWebUploadManagerMainThread", "WAWebUploadManager", "WAWebCreateMediaUploadMetrics", "WAWebMmsMediaTypes",
    "WAWebMediaGetUploadOriginForChat", "WAWebSoundStickerGating", "WAWebSoundStickerUtils", "WAWebABProps",
    "WAWebModalManager", "WAWebForwardMessageFlowLoadable", "WAWebStateUtils", "WAWebUserPrefsMeUser",
    "WAWebFindChatAction", "WAWebSendMsgResultAction", "WAWebAck", "WALogger", "react",
  ];

  // ------------------------------------------------------------ acceso a módulos
  function hasLoader() { return typeof window.require === "function" && typeof window.__d === "function"; }

  function ns(name) {
    if (typeof window.importNamespace === "function") {
      try { const m = window.importNamespace(name); if (m) return m; } catch (e) { /* probar require */ }
    }
    return window.require(name);
  }
  function def(name) {
    const m = ns(name);
    return m && m.default !== undefined ? m.default : m;
  }
  async function load(name, timeoutMs = 15000) {
    try { return ns(name); } catch (e) { /* puede ser un módulo diferido */ }
    if (typeof window.requireLazy !== "function") throw new Error(`Module ${name} unavailable and requireLazy is missing`);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`Timed out loading module ${name}`)), timeoutMs);
      window.requireLazy([name], () => { clearTimeout(t); resolve(); });
    });
    return ns(name);
  }
  W.ns = ns; W.def = def; W.load = load; W.hasLoader = hasLoader;

  function waVersion() {
    try { return (window.Debug && window.Debug.VERSION) || null; } catch (e) { return null; }
  }

  function abValues() {
    const out = {};
    try {
      const AB = ns("WAWebABProps");
      for (const p of SOUND_PROPS.concat(["sound_stickers_channels_send_enabled"])) {
        try { out[p] = AB.getABPropConfigValue(p); } catch (e) { out[p] = "error: " + e.message; }
      }
    } catch (e) { out.error = e.message; }
    return out;
  }

  // ------------------------------------------------------------ diagnóstico
  W.diagnose = async function () {
    const mods = {};
    for (const n of NEEDED) {
      try { const m = ns(n); mods[n] = m ? "ok" : "vacío"; } catch (e) { mods[n] = "falta: " + e.message.slice(0, 120); }
    }
    let caps = null;
    try { caps = await WAAS.capabilities(); } catch (e) { caps = { error: e.message }; }
    let activeChat = null;
    try { const c = ns("WAWebChatCollection").ChatCollection.getActive(); activeChat = c ? describeChat(c) : null; } catch (e) { activeChat = "error: " + e.message; }
    const d = {
      extension: WAAS.VERSION,
      waVersion: waVersion(),
      loader: { require: typeof window.require, importNamespace: typeof window.importNamespace, requireLazy: typeof window.requireLazy },
      modulos: mods,
      abPropsOriginales: W._abOriginal || abValues(),
      abPropsActuales: abValues(),
      navegador: caps,
      chatAbierto: activeChat,
      gatingForzado: !!W._forced,
    };
    log("info", "diagnostico", d);
    return d;
  };

  function describeChat(chat) {
    try {
      const id = chat.id;
      return {
        tipo: id.isGroup && id.isGroup() ? "grupo" : id.server === "lid" ? "lid" : id.isUser && id.isUser() ? "usuario" : String(id.server),
        id: WAAS.maskIds(String(id._serialized || id)),
      };
    } catch (e) { return { error: e.message }; }
  }
  W.describeChat = describeChat;

  // ------------------------------------------------------------ activar stickers con sonido (local)
  W.forceSoundStickers = function () {
    if (W._forced) return true;
    W._abOriginal = abValues();
    let method = null;
    try {
      const AB = ns("WAWebABProps");
      const orig = AB.getABPropConfigValue;
      if (!orig.__waas) {
        const patched = function (name) {
          if (SOUND_PROPS.includes(name)) return true;
          return orig.apply(this, arguments);
        };
        patched.__waas = true;
        AB.getABPropConfigValue = patched;
      }
      method = "WAWebABProps";
    } catch (e) { log("warn", "gating:abprops-fallo", e); }
    let G;
    try { G = ns("WAWebSoundStickerGating"); } catch (e) { log("error", "gating:modulo-falta", e); }
    const ok = () => { try { return G.isSoundStickerCreationEnabled() === true && G.isSoundStickerConsumptionEnabled() === true; } catch (e) { return false; } };
    if (G && !ok()) {
      try {
        G.isSoundStickerConsumptionEnabled = () => true;
        G.isSoundStickerCreationEnabled = () => true;
        G.isSoundStickerPlaybackEnabled = () => true;
        method = "WAWebSoundStickerGating";
      } catch (e) { log("warn", "gating:modulo-fallo", e); }
    }
    W._forced = !!G && ok();
    log(W._forced ? "info" : "error", "gating:forzar", { metodo: method, original: W._abOriginal, ahora: abValues(), activo: W._forced });
    return W._forced;
  };

  // ------------------------------------------------------------ registrar logs internos de WA durante una operación
  W.hookWALogger = function () {
    if (W._loggerHooked) return;
    try {
      const L = ns("WALogger");
      const RELEVANT = /sticker|media|upload|sound|forward|prep|send|mms|encrypt|kaleidoscope/i;
      for (const lvl of ["LOG", "WARN", "ERROR"]) {
        const orig = L[lvl];
        if (typeof orig !== "function" || orig.__waas) continue;
        const wrapped = function (strings) {
          try {
            if (WAAS.activeRun && strings && strings.raw) {
              const vals = Array.prototype.slice.call(arguments, 1);
              let msg = "";
              for (let i = 0; i < strings.length; i++) msg += strings[i] + (i < vals.length ? String(vals[i]) : "");
              if (lvl !== "LOG" || RELEVANT.test(msg)) log(lvl === "ERROR" ? "error" : lvl === "WARN" ? "warn" : "info", "wa-" + lvl.toLowerCase(), msg);
            }
          } catch (e) { /* nunca romper el logger de WA */ }
          return orig.apply(this, arguments);
        };
        wrapped.__waas = true;
        L[lvl] = wrapped;
      }
      W._loggerHooked = true;
      log("info", "walogger:enganchado", null);
    } catch (e) { log("warn", "walogger:no-enganchado", e); }
  };

  // ------------------------------------------------------------ linked?
  // WhatsApp Web loads its code (chat list included) on the login page too, so «loaded» is not «linked».
  // Linked means: we know your own number, or there are chats, or WhatsApp shows its chat list.
  // Returns how it knows (for the log), or "" while not linked.
  W.linked = function () {
    try {
      const Me = W.ns("WAWebUserPrefsMeUser");
      for (const g of ["getMaybeMePnUser", "getMaybeMeLidUser", "getMaybeMeUser"]) {
        if (Me && typeof Me[g] === "function") { try { if (Me[g]()) return "me:" + g; } catch (e) { /* not linked */ } }
      }
    } catch (e) { /* module missing */ }
    try {
      const CC = W.ns("WAWebChatCollection").ChatCollection;
      const n = CC && (typeof CC.getModelsArray === "function" ? CC.getModelsArray().length : CC.length || 0);
      if (n > 0) return "chats";
    } catch (e) { /* not loaded */ }
    try { if (document.querySelector("#pane-side")) return "chatlist"; } catch (e) { /* no page */ }
    return "";
  };

  // ------------------------------------------------------------ chats
  W.getActiveChat = function () {
    return ns("WAWebChatCollection").ChatCollection.getActive() || null;
  };

  W.getSelfChat = async function () {
    const Me = ns("WAWebUserPrefsMeUser");
    const CC = ns("WAWebChatCollection").ChatCollection;
    const getters = ["getMaybeMePnUser", "getMeUserOrThrow", "getMaybeMeLidUser"];
    let firstWid = null;
    for (const g of getters) {
      try {
        const wid = Me[g] && Me[g]();
        if (!wid) continue;
        firstWid = firstWid || wid;
        const c = CC.get(wid) || CC.get(String(wid._serialized || wid));
        if (c) { log("info", "chat-propio:encontrado", { via: g, chat: describeChat(c) }); return c; }
      } catch (e) { /* siguiente */ }
    }
    if (!firstWid) throw new Error(T("Could not get your own phone number"));
    const r = await ns("WAWebFindChatAction").findOrCreateLatestChat(firstWid, "forwardSelectedModals");
    const chat = r && (r.chat || r);
    log("info", "chat-propio:creado", { chat: describeChat(chat) });
    return chat;
  };

  // ------------------------------------------------------------ subida del audio
  function toB64(v) {
    if (v == null) return v;
    if (typeof v === "string") return v;
    const bytes = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer || v);
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }
  function b64Len(s) { try { return atob(s).length; } catch (e) { return -1; } }

  const noopQpl = new Proxy({}, { get: () => () => undefined });

  W.uploadAudio = async function (oggBlob, seconds, chat) {
    const MT = ns("WAWebMmsMediaTypes").MEDIA_TYPES;
    let uploadOrigin = 1;
    try { uploadOrigin = def("WAWebMediaGetUploadOriginForChat")(chat); } catch (e) { log("warn", "subida:origen", e); }
    const params = {
      blob: oggBlob, type: MT.AUDIO, signal: new AbortController().signal, uploadQpl: noopQpl,
      uploadOrigin, fileOrigin: undefined, userUploadAttemptCount: 0, forwardedFromWeb: false, isViewOnce: false, isHdPhoto: false,
    };
    let res, via;
    try {
      const metrics = def("WAWebCreateMediaUploadMetrics")(params);
      res = await def("WAWebUploadManagerMainThread").encryptAndUpload(params, metrics);
      via = "MainThread";
    } catch (e) {
      log("warn", "subida:mainthread-fallo", e);
      res = await def("WAWebUploadManager").encryptAndUpload(params);
      via = "UploadManager";
    }
    const bytes = new Uint8Array(await oggBlob.arrayBuffer());
    const filehash = await WAAS._internals.sha256b64(bytes);
    const stickerAudio = {
      deprecatedMms3Url: res.url || undefined,
      directPath: res.directPath,
      mediaKey: toB64(res.mediaKey),
      mediaKeyTimestamp: res.mediaKeyTimestamp,
      filehash,
      encFilehash: toB64(res.encFilehash),
      size: bytes.length,
      mimetype: "audio/ogg; codecs=opus",
      duration: seconds,
    };
    let complete = null;
    try { complete = ns("WAWebSoundStickerUtils").isCompleteStickerAudio(stickerAudio); } catch (e) { complete = "error: " + e.message; }
    log(complete === true ? "info" : "error", "subida:audio", {
      via,
      tiposRespuesta: Object.fromEntries(Object.entries(res || {}).map(([k, v]) => [k, v == null ? String(v) : v.constructor ? v.constructor.name : typeof v])),
      directPath: stickerAudio.directPath ? stickerAudio.directPath.split("?")[0] : null,
      tieneUrl: !!stickerAudio.deprecatedMms3Url,
      mediaKeyBytes: b64Len(stickerAudio.mediaKey),
      encFilehashBytes: b64Len(stickerAudio.encFilehash),
      filehash, size: stickerAudio.size, duration: seconds,
      isCompleteStickerAudio: complete,
    });
    if (complete !== true) throw new Error("WhatsApp rejected the uploaded audio (isCompleteStickerAudio=" + complete + ")");
    return stickerAudio;
  };

  // ------------------------------------------------------------ envío del sticker
  W.sendSticker = async function (chat, webpBlob, info, stickerAudio) {
    const Opaque = def("WAWebMediaOpaqueData");
    const MediaPrep = def("WAWebMediaPrep");
    const opaque = await Opaque.createFromData(webpBlob, "image/webp");
    const data = {
      type: "sticker", mediaBlob: opaque, mimetype: "image/webp", size: webpBlob.size,
      fullWidth: info.lado || 512, fullHeight: info.lado || 512, isAnimated: !!info.isAnimated, emojis: stickerAudio ? ["🔊"] : ["🙂"],
    };
    const prep = new MediaPrep("sticker", Promise.resolve(data));
    log("info", "envio:preparado", { chat: describeChat(chat), webpBytes: webpBlob.size, conAudio: !!stickerAudio });
    const res = await prep.sendToChat({ chat, options: stickerAudio ? { stickerAudio } : {} });
    const OK = ns("WAWebSendMsgResultAction").SendMsgResult.OK;
    const msg = res && res.msg;
    const resumen = {
      resultado: res && res.messageSendResult,
      ok: res && res.messageSendResult === OK,
      msgId: msg && msg.id ? WAAS.maskIds(String(msg.id._serialized || msg.id)) : null,
      msgTieneStickerAudio: msg ? !!(msg.stickerAudio || (msg.attributes && msg.attributes.stickerAudio)) : null,
      ack: msg ? msg.ack : null,
    };
    log(resumen.ok ? "info" : "error", "envio:resultado", resumen);
    if (!resumen.ok) throw new Error(T("WhatsApp could not send the sticker (") + resumen.resultado + ")");
    return msg;
  };

  W.waitForAck = async function (msg, timeoutMs = 30000) {
    const ACK = ns("WAWebAck").ACK;
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const a = msg.ack;
      if (a >= ACK.SENT) { log("info", "envio:ack", { ack: a, ms: Date.now() - t0 }); return a; }
      if (a < 0) throw new Error("Message entered an error state (ack " + a + ")");
      await new Promise((r) => setTimeout(r, 300));
    }
    log("warn", "envio:ack-tiempo-agotado", { ack: msg.ack });
    throw new Error(T("Timed out waiting for WhatsApp server acknowledgment"));
  };

  W.openForward = async function (msg) {
    const React = ns("react");
    const MM = ns("WAWebModalManager");
    const FL = await load("WAWebForwardMessageFlowLoadable");
    const SU = ns("WAWebStateUtils");
    let model = msg;
    try {
      const MC = ns("WAWebMsgCollection").MsgCollection;
      model = MC.get(msg.id) || msg;
    } catch (e) { /* usar msg */ }
    const close = MM.closeModalManager || (() => MM.ModalManager.close());
    MM.ModalManager.open(
      React.createElement(FL.ForwardMessageFlowLoadable, {
        msgs: [SU.unproxy(model)],
        onClose: close,
        onForward: (msgs) => log("info", "reenvio:hecho", { mensajes: msgs ? msgs.length : null }),
      }),
      { transition: "modal-flow" }
    );
    log("info", "reenvio:dialogo-abierto", null);
  };

  // ------------------------------------------------------------ remix: stickers already in a chat
  // The sound of a sound sticker is in the message's stickerAudio (the same fields we upload).
  function stickerAudioOf(m) {
    const get = (k) => { try { return m[k] || (m.attributes && m.attributes[k]) || (typeof m.get === "function" && m.get(k)) || null; } catch (e) { return null; } };
    const sa = get("stickerAudio") || (m.mediaData && m.mediaData.stickerAudio) || null;
    return sa && (sa.directPath || sa.deprecatedMms3Url) && sa.mediaKey ? sa : null;
  }
  // Newest first, among the messages WhatsApp has loaded for the chat (what you can scroll back to).
  W.chatStickers = function (chat, max = 40) {
    chat = chat || W.getActiveChat();
    if (!chat) throw new Error(T("No chat is open in WhatsApp"));
    const coll = chat.msgs;
    const msgs = (coll && (typeof coll.getModelsArray === "function" ? coll.getModelsArray() : coll.models || coll._models)) || [];
    const out = [];
    for (let i = msgs.length - 1; i >= 0 && out.length < max; i--) {
      const m = msgs[i];
      if (!m || m.type !== "sticker" || m.isRevoked) continue;
      const sa = stickerAudioOf(m);
      out.push({
        key: String((m.id && (m.id._serialized || m.id.id)) || i), msg: m, sound: !!sa, seconds: sa && sa.duration ? +sa.duration : null,
        fromMe: !!(m.id && m.id.fromMe), t: (m.t || 0) * 1000, animated: !!m.isAnimated,
      });
    }
    log("info", "remix:lista", { mensajes: msgs.length, stickers: out.length, conSonido: out.filter((x) => x.sound).length });
    if (!out.length && msgs.length) {
      // For the log: what a sticker message looks like if the type check missed it.
      const any = msgs.find((m) => m && /sticker/i.test(String(m.type)));
      if (any) log("info", "remix:forma", { type: any.type, keys: Object.keys(any.attributes || any).slice(0, 60) });
    }
    return out;
  };

  const b64bytes = (v) => (typeof v === "string" ? Uint8Array.from(atob(v), (c) => c.charCodeAt(0)) : new Uint8Array(v.buffer ? v.buffer : v));
  const INFO = { sticker: "WhatsApp Image Keys", image: "WhatsApp Image Keys", audio: "WhatsApp Audio Keys", ptt: "WhatsApp Audio Keys" };
  // WhatsApp media encryption: HKDF-SHA256(mediaKey) → iv, AES-CBC key, MAC key; the file ends with 10 bytes of HMAC.
  async function mediaKeys(mediaKey, kind) {
    const ikm = await crypto.subtle.importKey("raw", b64bytes(mediaKey), "HKDF", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode(INFO[kind]) }, ikm, 112 * 8));
    return { iv: bits.slice(0, 16), cipher: bits.slice(16, 48), mac: bits.slice(48, 80) };
  }
  async function decryptMedia(enc, mediaKey, kind) {
    enc = new Uint8Array(enc);
    if (enc.length < 26) throw new Error(T("The file is too short"));
    const k = await mediaKeys(mediaKey, kind);
    const data = enc.subarray(0, enc.length - 10), mac = enc.subarray(enc.length - 10);
    const hk = await crypto.subtle.importKey("raw", k.mac, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signed = new Uint8Array(k.iv.length + data.length);
    signed.set(k.iv); signed.set(data, k.iv.length);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", hk, signed));
    for (let i = 0; i < 10; i++) if (sig[i] !== mac[i]) throw new Error(T("The file does not match its key"));
    const ak = await crypto.subtle.importKey("raw", k.cipher, "AES-CBC", false, ["decrypt"]);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv: k.iv }, ak, data));
  }
  // For tests: the other direction.
  async function encryptMedia(plain, mediaKey, kind) {
    const k = await mediaKeys(mediaKey, kind);
    const ak = await crypto.subtle.importKey("raw", k.cipher, "AES-CBC", false, ["encrypt"]);
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: k.iv }, ak, plain));
    const hk = await crypto.subtle.importKey("raw", k.mac, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signed = new Uint8Array(16 + data.length);
    signed.set(k.iv); signed.set(data, 16);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", hk, signed)).subarray(0, 10);
    const out = new Uint8Array(data.length + 10);
    out.set(data); out.set(sig, data.length);
    return out;
  }
  W._decryptMedia = decryptMedia;
  W._encryptMedia = encryptMedia;

  // Downloads one media file: WhatsApp's own downloader first, then fetching and decrypting it here.
  async function downloadMedia(f, kind, mimetype) {
    const errs = [];
    try {
      const DM = await load("WAWebDownloadManager");
      const dm = DM.downloadManager || (DM.default && (DM.default.downloadManager || DM.default)) || DM;
      const buf = await dm.downloadAndMaybeDecrypt({
        directPath: f.directPath, encFilehash: f.encFilehash, filehash: f.filehash, mediaKey: f.mediaKey,
        mediaKeyTimestamp: f.mediaKeyTimestamp, type: kind, signal: new AbortController().signal,
      });
      if (buf && (buf.byteLength || buf.size)) return new Blob([buf], { type: mimetype });
      errs.push("downloader: empty");
    } catch (e) { errs.push("downloader: " + (e && e.message || e)); }
    const urls = [];
    if (f.directPath) urls.push("https://mmg.whatsapp.net" + f.directPath);
    if (f.deprecatedMms3Url) urls.push(f.deprecatedMms3Url);
    for (const u of urls) {
      try {
        const r = await fetch(u);
        if (!r.ok) throw new Error("HTTP " + r.status);
        const plain = await decryptMedia(await r.arrayBuffer(), f.mediaKey, kind);
        return new Blob([plain], { type: mimetype });
      } catch (e) { errs.push(u.split("?")[0].slice(0, 60) + ": " + (e && e.message || e)); }
    }
    log("warn", "remix:descarga", { kind, errores: errs });
    throw new Error(T("Could not download it from WhatsApp (") + errs[errs.length - 1] + ")");
  }

  // { webp, ogg } of a sticker from W.chatStickers(); ogg is null for a sticker without sound.
  // sound: false skips the sound (thumbnails).
  W.stickerFiles = async function (item, { sound = true } = {}) {
    const m = item.msg;
    let webp = null;
    try {
      const mb = m.mediaData && m.mediaData.mediaBlob;
      if (mb && typeof mb.forceToBlob === "function") webp = await mb.forceToBlob();
      else if (mb instanceof Blob) webp = mb;
    } catch (e) { log("info", "remix:blob-local", e); }
    if (!webp || !webp.size) {
      webp = await downloadMedia({ directPath: m.directPath, encFilehash: m.encFilehash, filehash: m.filehash, mediaKey: m.mediaKey, mediaKeyTimestamp: m.mediaKeyTimestamp, deprecatedMms3Url: m.deprecatedMms3Url || m.clientUrl }, "sticker", "image/webp");
    }
    if (webp.type !== "image/webp") webp = new Blob([webp], { type: "image/webp" });
    const sa = stickerAudioOf(m);
    const ogg = sa && sound ? await downloadMedia(sa, "audio", "audio/ogg") : null;
    log("info", "remix:descargado", { webpBytes: webp.size, oggBytes: ogg ? ogg.size : 0 });
    return { webp, ogg, seconds: sa && sa.duration ? +sa.duration : null };
  };

  // Flujo completo: subir audio, enviar al chat de destino y (opcional) abrir Reenviar.
  W.publish = async function ({ webp, ogg, info }, { destino = "propio", abrirReenviar = true, onProgress } = {}) {
    const prog = onProgress || (() => {});
    W.hookWALogger();
    if (!W.forceSoundStickers()) log("warn", "publicar:gating", "No se pudo activar la opción de stickers con sonido; el audio podría descartarse");
    prog(T("Finding chat…"));
    const chat = destino === "abierto" ? W.getActiveChat() : await W.getSelfChat();
    if (!chat) throw new Error(destino === "abierto" ? T("Open a chat first") : T("Could not find your self chat"));
    if (chat.isReadOnly || chat.canSend === false) throw new Error(T("You cannot send messages in this chat"));
    // A sticker without sound is sent as a regular sticker.
    let stickerAudio = null;
    if (ogg) {
      prog(T("Uploading audio…"));
      stickerAudio = await W.uploadAudio(ogg, info.segundosAudio, chat);
    }
    prog(T("Sending sticker…"));
    const msg = await W.sendSticker(chat, webp, info, stickerAudio);
    if (abrirReenviar) {
      prog(T("Waiting for server acknowledgment…"));
      await W.waitForAck(msg);
      prog(T("Opening Forward…"));
      await W.openForward(msg);
    }
    return { chat, msg };
  };
})();
