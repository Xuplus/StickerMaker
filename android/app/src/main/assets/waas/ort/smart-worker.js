// Smart select in a worker, so the panel stays responsive while the model thinks (see smart-core.js).
// It starts from a blob and loads nothing by URL: the page reads every file and hands it over.
//
// Messages in: { id, type: "init", ortJs, ortMjs, coreJs (text), wasm, enc, encData, dec, decData (ArrayBuffers), files }
//              { id, type: "encode", … } · { id, type: "decode", … } (see smart-core.js)
// Messages out: { hello: true } once it runs; then { id, ok: true, … } or { id, ok: false, error }.
let core = null;

self.onmessage = async (ev) => {
  const m = ev.data || {};
  try {
    let r;
    if (m.type === "init") {
      if (!core) {
        const blob = (text) => URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
        importScripts(blob(m.ortJs), blob(m.coreJs));
        core = self.WAAS_SMART_CORE(self.ort);
      }
      r = await core.init({ ...m, mjs: URL.createObjectURL(new Blob([m.ortMjs], { type: "text/javascript" })) });
    } else if (!core) throw new Error("not started");
    else if (m.type === "encode") r = await core.encode(m);
    else if (m.type === "decode") r = await core.decode(m);
    if (!r) throw new Error("unknown request");
    const transfer = r.transfer || [];
    delete r.transfer;
    self.postMessage({ id: m.id, ok: true, ...r }, transfer);
  } catch (e) {
    self.postMessage({ id: m.id, ok: false, error: String((e && e.message) || e) });
  }
};
self.postMessage({ hello: true });
