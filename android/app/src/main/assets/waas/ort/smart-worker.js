// Smart select, off the page's main thread: EdgeTAM (a small "segment anything" model) on ONNX Runtime Web.
// The picture is looked at once ("encode", a few seconds); then each tap is answered in a fraction of a
// second ("decode") with three nested shapes around it (say a hand, the arm, the whole person).
// Everything runs on the phone: the model files come from the app (downloaded once), nothing is uploaded.
//
// Messages in: { id, type: "init", ort, model, files } · { id, type: "encode", key, bitmap (1024×1024) }
//              { id, type: "decode", key, points: [[x, y], …] (0..1 of the bitmap), labels: [1 | 0, …] }
// Messages out: { id, ok: true, … } or { id, ok: false, error }.
/* global ort */
let enc = null, dec = null, emb = null, embKey = null;

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], S = 1024;

async function load(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("Could not read " + url.split("/").pop() + " (HTTP " + r.status + ")");
  return new Uint8Array(await r.arrayBuffer());
}

async function init(m) {
  if (enc && dec) return { ready: true };
  importScripts(m.ort + "ort.wasm.min.js" + (m.v ? "?v=" + m.v : ""));
  // WhatsApp's page is not cross-origin isolated: one thread (and no proxy worker of its own).
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  const q = m.v ? "?v=" + m.v : "";
  ort.env.wasm.wasmPaths = { mjs: m.ort + "ort-wasm-simd-threaded.mjs" + q, wasm: m.ort + "ort-wasm-simd-threaded.wasm" + q };
  const opts = (name, data) => ({ executionProviders: ["wasm"], graphOptimizationLevel: "all", externalData: [{ path: name + ".onnx_data", data }] });
  const f = m.files;
  const [e1, e2, d1, d2] = await Promise.all([load(m.model + f.enc), load(m.model + f.enc + "_data"), load(m.model + f.dec), load(m.model + f.dec + "_data")]);
  enc = await ort.InferenceSession.create(e1, opts(f.enc.replace(/\.onnx$/, ""), e2));
  dec = await ort.InferenceSession.create(d1, opts(f.dec.replace(/\.onnx$/, ""), d2));
  return { ready: true };
}

async function encode(m) {
  if (embKey === m.key && emb) return { key: m.key, ms: 0 };
  const t0 = performance.now();
  const c = new OffscreenCanvas(S, S), x = c.getContext("2d");
  x.drawImage(m.bitmap, 0, 0, S, S);
  m.bitmap.close && m.bitmap.close();
  const d = x.getImageData(0, 0, S, S).data, px = new Float32Array(3 * S * S), P = S * S;
  for (let i = 0; i < P; i++) {
    px[i] = (d[i * 4] / 255 - MEAN[0]) / STD[0];
    px[P + i] = (d[i * 4 + 1] / 255 - MEAN[1]) / STD[1];
    px[2 * P + i] = (d[i * 4 + 2] / 255 - MEAN[2]) / STD[2];
  }
  emb = null; embKey = null;
  const out = await enc.run({ pixel_values: new ort.Tensor("float32", px, [1, 3, S, S]) });
  emb = out; embKey = m.key;
  return { key: m.key, ms: Math.round(performance.now() - t0) };
}

async function decode(m) {
  if (!emb || embKey !== m.key) throw new Error("not-encoded");
  const n = m.points.length;
  const pts = new Float32Array(n * 2), lab = new BigInt64Array(n);
  m.points.forEach((p, i) => { pts[i * 2] = p[0] * S; pts[i * 2 + 1] = p[1] * S; lab[i] = BigInt(m.labels[i] ? 1 : 0); });
  const t0 = performance.now();
  const o = await dec.run({
    input_points: new ort.Tensor("float32", pts, [1, 1, n, 2]),
    input_labels: new ort.Tensor("int64", lab, [1, 1, n]),
    input_boxes: new ort.Tensor("float32", new Float32Array(0), [1, 0, 4]),
    "image_embeddings.0": emb["image_embeddings.0"],
    "image_embeddings.1": emb["image_embeddings.1"],
    "image_embeddings.2": emb["image_embeddings.2"],
  });
  const masks = new Float32Array(o.pred_masks.data); // 3 × 256 × 256 logits (> 0: in the shape)
  return { masks, scores: Array.from(o.iou_scores.data), side: o.pred_masks.dims[o.pred_masks.dims.length - 1], ms: Math.round(performance.now() - t0), transfer: [masks.buffer] };
}

self.onmessage = async (ev) => {
  const m = ev.data || {};
  try {
    const r = m.type === "init" ? await init(m) : m.type === "encode" ? await encode(m) : m.type === "decode" ? await decode(m) : null;
    if (!r) throw new Error("unknown request");
    const transfer = r.transfer || [];
    delete r.transfer;
    self.postMessage({ id: m.id, ok: true, ...r }, transfer);
  } catch (e) {
    self.postMessage({ id: m.id, ok: false, error: String((e && e.message) || e) });
  }
};
