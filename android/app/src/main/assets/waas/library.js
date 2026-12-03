// My stickers: every sticker you create is kept on the phone (IndexedDB, in its own database), with the
// project that made it (picture, sound, trims, effects) and the source files, so it can be sent again or
// edited again later.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  if (WAAS.lib) return;
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));
  const DB = "waas-library", VERSION = 1;
  // Source files bigger than this are not kept: the sticker can still be sent, not edited again.
  const MAX_SOURCE = 80e6;

  let dbp = null;
  function db() {
    if (!dbp) {
      dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB, VERSION);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains("stickers")) d.createObjectStore("stickers", { keyPath: "id" });
          if (!d.objectStoreNames.contains("files")) d.createObjectStore("files", { keyPath: "id" });
        };
        req.onsuccess = () => {
          const d = req.result;
          d.onversionchange = () => { d.close(); dbp = null; };
          resolve(d);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error(T("The sticker library is busy, try again")));
      });
      dbp.catch(() => { dbp = null; });
    }
    return dbp;
  }
  const done = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
  const txDone = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error("aborted")); });
  async function store(names, mode = "readonly") {
    const d = await db();
    const tx = d.transaction(names, mode);
    return { tx, s: (n) => tx.objectStore(n) };
  }

  let persistAsked = false;
  const askPersist = () => {
    if (persistAsked) return;
    persistAsked = true;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then((ok) => log("info", "lib:persist", ok)); } catch (e) { /* ignore */ }
  };

  // A small still picture for the grid: cheaper than dozens of animated stickers. A frame a third of the way
  // in (the first one is often blank with a fade-in).
  async function frameOf(webp) {
    if (typeof ImageDecoder !== "undefined") {
      try {
        const dec = new ImageDecoder({ data: await webp.arrayBuffer(), type: "image/webp" });
        await dec.tracks.ready;
        const n = (dec.tracks.selectedTrack && dec.tracks.selectedTrack.frameCount) || 1;
        const { image } = await dec.decode({ frameIndex: Math.floor(n / 3) });
        const bmp = await createImageBitmap(image);
        image.close();
        dec.close();
        return bmp;
      } catch (e) { /* fall back to the first frame */ }
    }
    return createImageBitmap(webp);
  }
  async function thumbOf(webp, side = 192) {
    try {
      const bmp = await frameOf(webp);
      const c = new OffscreenCanvas(side, side);
      c.getContext("2d").drawImage(bmp, 0, 0, side, side);
      bmp.close();
      return await c.convertToBlob({ type: "image/webp", quality: 0.8 });
    } catch (e) {
      log("warn", "lib:thumb", e);
      return null;
    }
  }

  const newId = () => "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const summary = (r) => ({
    id: r.id, created: r.created, used: r.used || r.created, sent: r.sent || 0, thumb: r.thumb, info: r.info,
    editable: !!r.project && r.editable !== false, bytes: r.bytes, name: r.name || "",
  });

  const lib = {
    MAX_SOURCE,
    // Saves a created sticker. files: { id: File } used by the project. replace: id of an entry to overwrite.
    async add({ webp, ogg, info, project, files = {}, name = "", replace = null }) {
      askPersist();
      const thumb = await thumbOf(webp);
      const keep = {};
      let editable = !!project;
      for (const [id, f] of Object.entries(files)) {
        if (!f) continue;
        if (f.size > MAX_SOURCE) { editable = false; continue; }
        keep[id] = f;
      }
      const old = replace ? await lib.get(replace).catch(() => null) : null;
      const id = old ? old.id : newId();
      const now = Date.now();
      const rec = {
        id, created: old ? old.created : now, used: now, sent: old ? old.sent || 0 : 0, name: name || (old && old.name) || "",
        webp, ogg, thumb, info, project: editable ? project : null, editable, fileIds: editable ? Object.keys(keep) : [],
        bytes: webp.size + (ogg ? ogg.size : 0) + (thumb ? thumb.size : 0),
      };
      const { tx, s } = await store(["stickers", "files"], "readwrite");
      const fs = s("files");
      for (const [fid, f] of Object.entries(keep)) {
        const have = await done(fs.get(fid));
        if (!have) fs.put({ id: fid, file: f, size: f.size });
      }
      s("stickers").put(rec);
      await txDone(tx);
      if (old) await lib._gcFiles();
      log("info", "lib:add", { id, replaced: !!old, editable, kb: Math.round(rec.bytes / 1000), files: Object.keys(keep).length });
      return id;
    },
    // Newest (created or last sent) first. Without the big blobs.
    async list() {
      const { s } = await store(["stickers"]);
      const all = await done(s("stickers").getAll());
      return all.map(summary).sort((a, b) => b.used - a.used);
    },
    async get(id) {
      const { s } = await store(["stickers"]);
      const r = await done(s("stickers").get(id));
      if (!r) throw new Error(T("This sticker is no longer in the library"));
      return r;
    },
    // { id: File } for an entry's project.
    async files(rec) {
      const { s } = await store(["files"]);
      const out = {};
      for (const fid of rec.fileIds || []) {
        const f = await done(s("files").get(fid));
        if (!f) throw new Error(T("A file this sticker was made from is missing"));
        out[fid] = f.file;
      }
      return out;
    },
    async markSent(id) {
      const { tx, s } = await store(["stickers"], "readwrite");
      const r = await done(s("stickers").get(id));
      if (r) { r.sent = (r.sent || 0) + 1; r.used = Date.now(); s("stickers").put(r); }
      await txDone(tx);
    },
    async rename(id, name) {
      const { tx, s } = await store(["stickers"], "readwrite");
      const r = await done(s("stickers").get(id));
      if (r) { r.name = String(name || "").slice(0, 60); s("stickers").put(r); }
      await txDone(tx);
    },
    async remove(id) {
      const { tx, s } = await store(["stickers"], "readwrite");
      s("stickers").delete(id);
      await txDone(tx);
      await lib._gcFiles();
      log("info", "lib:remove", { id });
    },
    // Source files no sticker uses any more.
    async _gcFiles() {
      const { tx, s } = await store(["stickers", "files"], "readwrite");
      const all = await done(s("stickers").getAll());
      const used = new Set(all.flatMap((r) => r.fileIds || []));
      const keys = await done(s("files").getAllKeys());
      for (const k of keys) if (!used.has(k)) s("files").delete(k);
      await txDone(tx);
    },
    async usage() {
      const { s } = await store(["stickers", "files"]);
      const st = await done(s("stickers").getAll());
      const fs = await done(s("files").getAll());
      return { count: st.length, bytes: st.reduce((a, r) => a + (r.bytes || 0), 0) + fs.reduce((a, f) => a + (f.size || 0), 0) };
    },
  };
  WAAS.lib = lib;
})();
