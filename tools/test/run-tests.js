// Headless tests for the injected sticker panel and converter (no WhatsApp needed).
//   node tools/test/run-tests.js [outDir]
// Needs: Playwright (with Chromium) available to require(), ffmpeg, python3 + Pillow for validation.
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "tools/test/out"));
const MEDIA = path.join(OUT, "media");
fs.mkdirSync(MEDIA, { recursive: true });

function makeMedia() {
  const ff = (args) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args], { cwd: MEDIA });
  if (!fs.existsSync(path.join(MEDIA, "clip.mp4")))
    ff(["-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=30", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100", "-t", "6",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "clip.mp4"]);
  if (!fs.existsSync(path.join(MEDIA, "tone.mp3")))
    ff(["-f", "lavfi", "-i", "sine=frequency=660:sample_rate=48000,volume=0.6", "-t", "4", "tone.mp3"]);
  if (!fs.existsSync(path.join(MEDIA, "pop.wav")))
    ff(["-f", "lavfi", "-i", "anoisesrc=d=0.2:a=0.5:r=48000,adelay=300,apad=pad_dur=0.3", "pop.wav"]);
  if (!fs.existsSync(path.join(MEDIA, "anim.gif")))
    ff(["-f", "lavfi", "-i", "testsrc=size=480x480:rate=10", "-t", "2", "anim.gif"]);
  // A GIF that holds each picture for 5 frames (cut-out reuses the mask of a repeated frame).
  if (!fs.existsSync(path.join(MEDIA, "held.gif")))
    ff(["-f", "lavfi", "-i", "testsrc=size=320x320:rate=2", "-t", "2", "-r", "10", "held.gif"]);
  if (!fs.existsSync(path.join(MEDIA, "wide.png")))
    execFileSync("python3", ["-c", `
from PIL import Image, ImageDraw
im = Image.new('RGB', (800, 400), (220, 30, 30)); d = ImageDraw.Draw(im)
d.rectangle((350, 150, 450, 250), fill=(30, 30, 220))
im.save(${JSON.stringify(path.join(MEDIA, "wide.png"))})`]);
  if (!fs.existsSync(path.join(MEDIA, "lr.png")))
    execFileSync("python3", ["-c", `
from PIL import Image, ImageDraw
im = Image.new('RGB', (400, 400), (230, 20, 20)); ImageDraw.Draw(im).rectangle((200, 0, 399, 399), fill=(20, 20, 230))
im.save(${JSON.stringify(path.join(MEDIA, "lr.png"))})`]);
  // A figure for smart select: head, body, an arm with a hand, legs, on a sky and grass.
  if (!fs.existsSync(path.join(MEDIA, "figure.png")))
    execFileSync("python3", ["-c", `
from PIL import Image, ImageDraw
im = Image.new('RGB', (600, 600), (150, 200, 240)); d = ImageDraw.Draw(im)
d.rectangle((0, 470, 599, 599), fill=(70, 150, 60))
d.rectangle((250, 400, 285, 560), fill=(60, 60, 70)); d.rectangle((315, 400, 350, 560), fill=(60, 60, 70))
d.rounded_rectangle((235, 215, 365, 420), 30, fill=(200, 40, 50))
d.line((345, 240, 470, 330), fill=(200, 40, 50), width=34)
d.ellipse((462, 315, 512, 365), fill=(235, 180, 140))
d.line((255, 240, 190, 380), fill=(200, 40, 50), width=34)
d.ellipse((168, 368, 214, 414), fill=(235, 180, 140))
d.ellipse((245, 95, 355, 205), fill=(235, 180, 140))
d.ellipse((275, 135, 290, 150), fill=(30, 30, 30)); d.ellipse((310, 135, 325, 150), fill=(30, 30, 30))
im.save(${JSON.stringify(path.join(MEDIA, "figure.png"))})`]);
  // A «YouTube» sound: 90 s in 10 s pieces with an index, a different note every 5 s (300, 400, 500… Hz).
  if (!fs.existsSync(path.join(MEDIA, "yt.mp4")))
    ff(["-f", "lavfi", "-i", "aevalsrc=0.5*sin(2*PI*(300+100*floor(t/5))*t):s=48000:d=90", "-c:a", "libopus", "-b:a", "64k", "-strict", "-2", "-movflags", "+frag_keyframe+empty_moov+default_base_moof+global_sidx", "-frag_duration", "10000000", "yt.mp4"]);
  // Two people: standing apart, and side by side touching.
  for (const [name, dx] of [["two.png", 0], ["touching.png", 100]]) if (!fs.existsSync(path.join(MEDIA, name)))
    execFileSync("python3", ["-c", `
from PIL import Image, ImageDraw
im = Image.new('RGB', (800, 600), (150, 200, 240)); d = ImageDraw.Draw(im)
def person(x, shirt, hair):
    d.rectangle((x - 45, 420, x - 8, 580), fill=(60, 60, 70)); d.rectangle((x + 8, 420, x + 45, 580), fill=(60, 60, 70))
    d.rounded_rectangle((x - 75, 220, x + 75, 440), 30, fill=shirt)
    d.rectangle((x - 20, 200, x + 20, 230), fill=(235, 180, 140))
    d.ellipse((x - 55, 90, x + 55, 210), fill=hair); d.ellipse((x - 45, 110, x + 45, 210), fill=(235, 180, 140))
    d.ellipse((x - 25, 145, x - 12, 158), fill=(30, 30, 30)); d.ellipse((x + 12, 145, x + 25, 158), fill=(30, 30, 30))
person(${220 + dx}, (200, 40, 50), (90, 50, 20)); person(${580 - dx + (dx ? -15 : 0)}, (40, 60, 200), (240, 210, 90))
im.save(${JSON.stringify(path.join(MEDIA, name))})`]);
  if (!fs.existsSync(path.join(MEDIA, "face.png")))
    execFileSync("python3", ["-c", `
from PIL import Image, ImageDraw
im = Image.new('RGBA', (800, 600), (0,0,0,0)); d = ImageDraw.Draw(im)
d.ellipse((150,50,650,550), fill=(255,200,0,255)); d.ellipse((280,200,340,260), fill=(0,0,0,255))
d.ellipse((460,200,520,260), fill=(0,0,0,255)); d.arc((260,280,540,460), 0, 180, fill=(0,0,0,255), width=14)
im.save(${JSON.stringify(path.join(MEDIA, "face.png"))})`]);
}

// Smart select's model (EdgeTAM, ~20 MB) for the "smart" tests: tools/test/get-smart-model.sh puts it here.
const SMART_DIR = path.resolve(process.env.SMART_DIR || path.join(ROOT, "tools/test/.cache/smart"));
// WhatsApp Web's headers (roughly): the harness page with ?wa=1 gets them, to check smart select's worker works there.
const WA_HEADERS = {
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  // script-src as WhatsApp's (blob: and wasm, no eval), plus 'unsafe-inline' for the harness's own scripts.
  "Content-Security-Policy": "default-src 'self' blob:; script-src blob: 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob: data:; child-src 'self' blob: data:; connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: data:; style-src 'self' 'unsafe-inline' data: blob:; font-src 'self' data:",
};
// ?noworker=1: like the phones whose WebView will not start smart select's worker (nor run blob: scripts).
const NO_WORKER_CSP = WA_HEADERS["Content-Security-Policy"].replace("script-src blob: ", "script-src ").replace("worker-src 'self' blob: data:", "worker-src 'none'");
const WORKER_REQUESTS = [];
function serve() {
  const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".gif": "image/gif", ".png": "image/png", ".jpg": "image/jpeg", ".webm": "video/webm", ".ttf": "font/ttf" };
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x"), u = decodeURIComponent(url.pathname);
    // Like the Android app: bundled assets are served under /__waas_shared__/asset/, ONNX Runtime under
    // /__waas_shared__/ort/ and the downloaded smart select model under /__waas_shared__/smart/.
    const smartFile = u.startsWith("/__waas_shared__/smart/") ? path.join(SMART_DIR, path.basename(u)) : null;
    const file = u.startsWith("/media/") ? path.join(MEDIA, u.slice(7))
      : u.startsWith("/__waas_shared__/asset/") ? path.join(ROOT, "android/app/src/main/assets/waas/fonts", u.slice(23))
        : u.startsWith("/__waas_shared__/ort/") ? path.join(ROOT, "android/app/src/main/assets/waas/ort", path.basename(u))
          : smartFile || path.join(ROOT, u);
    if (!file.startsWith(ROOT) && !file.startsWith(MEDIA) && !smartFile) { res.writeHead(403); return res.end(); }
    // On the phone a worker's own requests may not reach the app: only the page's fetches are answered.
    const dest = req.headers["sec-fetch-dest"] || "", ref = req.headers.referer || "";
    if (/^\/__waas_shared__\/(ort|smart)\//.test(u) && (dest === "worker" || dest === "script" || /\/ort\//.test(ref))) {
      WORKER_REQUESTS.push(u + " (" + dest + ")");
      res.writeHead(404); return res.end("not for workers");
    }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end("not found"); }
      const hd = { "Content-Type": types[path.extname(file)] || "application/octet-stream" };
      if (u.startsWith("/__waas_shared__/")) Object.assign(hd, { "Cross-Origin-Resource-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" });
      if (u.endsWith("/harness.html") && url.searchParams.get("wa")) Object.assign(hd, WA_HEADERS);
      if (u.endsWith("/harness.html") && url.searchParams.get("noworker")) hd["Content-Security-Policy"] = NO_WORKER_CSP;
      res.writeHead(200, hd);
      res.end(data);
    });
  });
  return new Promise((r) => srv.listen(0, "127.0.0.1", () => r(srv)));
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}

async function pipelineTests(page) {
  const cases = [
    { name: "video with its own sound", js: `(async () => {
        const f = await fetchFile('/media/clip.mp4', 'clip.mp4', 'video/mp4');
        return { visual: { kind: 'video', file: f, start: 1, dur: 3 }, audio: { file: f, start: 1, dur: 3 }, fit: 'repetir' };
      })()`, expectDur: 3, animated: true },
    { name: "photo + mp3", js: `(async () => {
        const f = await fetchFile('/media/face.png', 'face.png', 'image/png');
        const a = await fetchFile('/media/tone.mp3', 'tone.mp3', 'audio/mpeg');
        return { visual: { kind: 'image', file: f, start: 0, dur: 0 }, audio: { file: a, start: 0.5, dur: 2.5 }, fit: 'repetir' };
      })()`, expectDur: 2.5, animated: true },
    { name: "GIF looped under mp3", js: `(async () => {
        const f = await fetchFile('/media/anim.gif', 'anim.gif', 'image/gif');
        const a = await fetchFile('/media/tone.mp3', 'tone.mp3', 'audio/mpeg');
        const g = await WAAS.probeAnimation(f);
        return { visual: { kind: 'gif', file: f, start: 0, dur: g.duration }, audio: { file: a, start: 0, dur: 4 }, fit: 'repetir' };
      })()`, expectDur: 4, animated: true },
  ];
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const t0 = Date.now();
    const r = await page.evaluate(async (src) => {
      const p = await eval(src);
      const an = await WAAS.analyze({ ...p, mode: "ajustar" });
      try {
        const res = await WAAS.create(an, { side: an.auto.side, fps: an.auto.fps, audio: p.audio, packName: "Test pack", publisher: "Tester" });
        return { webp: await b64(res.webp), ogg: await b64(res.ogg), info: res.info, auto: an.auto };
      } finally { WAAS.release(an); }
    }, c.js).catch((e) => ({ error: String(e && e.message || e) }));
    if (r.error) { check(`pipeline: ${c.name}`, false, r.error); continue; }
    const base = path.join(OUT, `case${i + 1}`);
    fs.writeFileSync(base + ".webp", Buffer.from(r.webp, "base64"));
    fs.writeFileSync(base + ".ogg", Buffer.from(r.ogg, "base64"));
    const v = JSON.parse(execFileSync("python3", [path.join(__dirname, "validate.py"), base + ".webp", base + ".ogg"]).toString());
    const ms = Date.now() - t0;
    check(`pipeline: ${c.name}`, v.ok && Math.abs(v.webpDuration - c.expectDur) < 0.15 && Math.abs(v.oggDuration - c.expectDur) < 0.1,
      `${r.info.lado}px ${r.info.fps || "-"}fps, ${v.frames} frames, webp ${Math.round(v.webpBytes / 1000)}KB/${v.webpDuration}s, ogg ${Math.round(v.oggBytes / 1000)}KB/${v.oggDuration}s, ${ms}ms${v.problems.length ? ", problems: " + v.problems.join("; ") : ""}`);
  }
}

// Effects: run the converter with effects and look at the sticker's pixels, frames and lengths.
async function effectsTests(page) {
  // Runs analyze + create with the given effects; returns sticker facts and pixels of chosen frames.
  const make = (o) => page.evaluate(async (o) => {
    const vf = await fetchFile("/media/" + o.pic, o.pic, o.type);
    const af = o.audio ? await fetchFile("/media/" + o.audio, o.audio, "audio/mpeg") : vf;
    const fx = WAAS.fx.normalize(o.fx);
    const kind = o.type.startsWith("video") ? "video" : "image";
    const visual = { kind, file: vf, start: kind === "video" ? 1 : 0, dur: kind === "video" ? o.len : 0 };
    const disp = WAAS.fx.displayLen(visual.dur, WAAS.fx.forKind(fx, kind));
    const audio = o.audio ? { file: af, start: 0, dur: o.audioDur }
      : { file: vf, start: 1, dur: disp, srcDur: o.len, tfx: WAAS.fx.hasTime(fx) ? { speed: fx.speed, dir: fx.dir } : null };
    const an = await WAAS.analyze({ visual, audio, fit: "repetir", effects: fx, mode: o.mode || "ajustar" });
    let res;
    try { res = await WAAS.create(an, { side: an.auto.side, fps: an.auto.fps, audio }); } finally { WAAS.release(an); }
    // Decode frames of the sticker (animated WebP) to check their pixels.
    const dec = new ImageDecoder({ data: await res.webp.arrayBuffer(), type: "image/webp" });
    await dec.tracks.ready;
    const n = dec.tracks.selectedTrack.frameCount;
    const px = async (i, pts) => {
      const { image } = await dec.decode({ frameIndex: Math.min(n - 1, i < 0 ? n + i : i) });
      const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), x = c.getContext("2d");
      x.drawImage(image, 0, 0); image.close();
      return pts.map(([fx, fy]) => Array.from(x.getImageData(Math.floor(fx * c.width), Math.floor(fy * c.height), 1, 1).data));
    };
    const out = { n, info: res.info, webp: await b64(res.webp), ogg: await b64(res.ogg), first: await px(0, o.pts || [[0.5, 0.5]]), last: await px(-1, o.pts || [[0.5, 0.5]]) };
    if (o.band) {
      // Share of white and black pixels in the top fifth (where the caption goes).
      const { image } = await dec.decode({ frameIndex: 0 });
      const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), x = c.getContext("2d");
      x.drawImage(image, 0, 0); image.close();
      const d = x.getImageData(0, 0, c.width, Math.floor(c.height / 5)).data;
      let white = 0, black = 0, tot = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 200 && d[i] > 230 && d[i + 1] > 230 && d[i + 2] > 230) white++; if (d[i + 3] > 200 && d[i] < 30 && d[i + 1] < 30 && d[i + 2] < 30) black++; }
      out.band = { white: white / tot, black: black / tot };
    }
    dec.close();
    return out;
  }, o).catch((e) => ({ error: String(e && e.stack || e) }));
  const validate = (r, name) => {
    const base = path.join(OUT, "fx-" + name);
    fs.writeFileSync(base + ".webp", Buffer.from(r.webp, "base64"));
    fs.writeFileSync(base + ".ogg", Buffer.from(r.ogg, "base64"));
    return JSON.parse(execFileSync("python3", [path.join(__dirname, "validate.py"), base + ".webp", base + ".ogg"]).toString());
  };
  const gray = (p) => Math.max(Math.abs(p[0] - p[1]), Math.abs(p[1] - p[2]), Math.abs(p[0] - p[2])) < 6;

  let r = await make({ pic: "face.png", type: "image/png", audio: "tone.mp3", audioDur: 2, fx: { filter: "bw" } });
  if (r.error) check("effects: B&W photo", false, r.error);
  else { const v = validate(r, "bw"); check("effects: B&W photo stays a single still frame and is grey", v.ok && r.n === 1 && gray(r.first[0]) && r.first[0][3] > 250, JSON.stringify({ frames: r.n, px: r.first[0], efectos: r.info.efectos })); }

  r = await make({ pic: "lr.png", type: "image/png", audio: "tone.mp3", audioDur: 2, fx: { mirror: true }, pts: [[0.1, 0.5], [0.9, 0.5]] });
  if (r.error) check("effects: mirror", false, r.error);
  else check("effects: mirror swaps left and right", r.first[0][2] > 180 && r.first[0][0] < 80 && r.first[1][0] > 180, JSON.stringify(r.first));

  r = await make({ pic: "face.png", type: "image/png", audio: "tone.mp3", audioDur: 3, fx: { motion: "spin", fadeIn: true, fadeOut: true } });
  if (r.error) check("effects: spin + fades on a photo", false, r.error);
  else {
    const v = validate(r, "spin");
    check("effects: spin + fades turn a photo into an animation that fades in and out",
      v.ok && r.n > 20 && Math.abs(v.webpDuration - 3) < 0.15 && r.first[0][3] < 120 && r.last[0][3] < 120,
      JSON.stringify({ frames: r.n, fps: r.info.fps, kb: Math.round(v.webpBytes / 1000), dur: v.webpDuration, firstAlpha: r.first[0][3], lastAlpha: r.last[0][3], problems: v.problems }));
  }

  r = await make({ pic: "face.png", type: "image/png", audio: "tone.mp3", audioDur: 2, fx: { top: "when the code", bottom: "works" }, band: true });
  if (r.error) check("effects: caption", false, r.error);
  else check("effects: caption draws white text with a black outline at the top", r.band.white > 0.05 && r.band.black > 0.03, JSON.stringify(r.band));

  r = await make({ pic: "clip.mp4", type: "video/mp4", len: 2, fx: { dir: "boomerang" } });
  if (r.error) check("effects: boomerang", false, r.error);
  else {
    const v = validate(r, "boomerang");
    // A boomerang ends where it starts: the last frame matches the first.
    const same = r.first[0].every((c, i) => Math.abs(c - r.last[0][i]) < 40);
    check("effects: boomerang video plays there and back (picture and its sound 2× long)",
      v.ok && Math.abs(v.webpDuration - 4) < 0.15 && Math.abs(v.oggDuration - 4) < 0.1 && same,
      JSON.stringify({ webp: v.webpDuration, ogg: v.oggDuration, first: r.first[0], last: r.last[0], problems: v.problems }));
  }

  r = await make({ pic: "clip.mp4", type: "video/mp4", len: 3, fx: { speed: 2 } });
  if (r.error) check("effects: speed 2×", false, r.error);
  else { const v = validate(r, "fast"); check("effects: 2× speed halves the picture and its sound", v.ok && Math.abs(v.webpDuration - 1.5) < 0.12 && Math.abs(v.oggDuration - 1.5) < 0.1, JSON.stringify({ webp: v.webpDuration, ogg: v.oggDuration })); }

  r = await make({ pic: "clip.mp4", type: "video/mp4", len: 1, fx: { speed: 0.5, dir: "reverse", filter: "fried", motion: "pulse" } });
  if (r.error) check("effects: slow reverse + deep fried + pulse", false, r.error);
  else { const v = validate(r, "slowrev"); check("effects: ½× reverse video with deep fried and pulse to sound", v.ok && Math.abs(v.webpDuration - 2) < 0.15 && Math.abs(v.oggDuration - 2) < 0.1, JSON.stringify({ webp: v.webpDuration, ogg: v.oggDuration, kb: Math.round(v.webpBytes / 1000), efectos: r.info.efectos })); }
}

// Sound effects: render the test tone (660 Hz, 4 s) and measure length and pitch; then a full sticker.
async function soundFxTests(page) {
  const r = await page.evaluate(async () => {
    const f = await fetchFile("/media/tone.mp3", "tone.mp3", "audio/mpeg");
    const ac = new OfflineAudioContext(1, 1, 48000);
    const decoded = await ac.decodeAudioData(await f.arrayBuffer());
    const A = WAAS.afx, SR = A.SR;
    // Frequency from zero crossings in the middle half; NaN check; peak.
    const facts = (x) => {
      let nan = false, peak = 0;
      for (let i = 0; i < x.length; i++) { if (!Number.isFinite(x[i])) nan = true; peak = Math.max(peak, Math.abs(x[i])); }
      const a = Math.floor(x.length * 0.25), b = Math.floor(x.length * 0.75);
      let zc = 0;
      for (let i = a + 1; i < b; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) zc++;
      return { len: +(x.length / SR).toFixed(3), hz: Math.round(zc / 2 / ((b - a) / SR)), peak: +peak.toFixed(3), nan };
    };
    const go = async (afx, picture = 0) => {
      const a = A.normalize(afx), pl = A.plan({ srcLen: 4, afx: a, picture });
      return { ...facts(await A.render(decoded, 0, 4, pl, a)), plan: { rate: +pl.rate.toFixed(4), unit: +pl.unit.toFixed(3), total: +pl.total.toFixed(3), fits: pl.fits, picLoops: pl.picLoops } };
    };
    const out = {
      plain: await go({}),
      fastKeep: await go({ speed: 2, keepPitch: true }),
      fastTape: await go({ speed: 2 }),
      chipmunk: await go({ pitch: 12 }),
      perfect: await go({ loop: "perfect" }, 3),
      perfectShort: await go({ loop: "perfect", speed: 3 }, 2.5),
      repeat: await go({ loop: "repeat", speed: 2 }, 5),
      copies: await go({ copies: 3, gap: 0.25 }),
      filters: {},
    };
    for (const fl of A.FILTERS) if (fl.id !== "none") out.filters[fl.id] = facts(await A.render(decoded, 0, 2, A.plan({ srcLen: 2, afx: { filter: fl.id } }), A.normalize({ filter: fl.id })));
    out.all = await go({ speed: 1.5, dir: "boomerang", pitch: -5, filter: "hall", copies: 2, rising: true, fadeIn: true, fadeOut: true, louder: true });
    return out;
  }).catch((e) => ({ error: String(e && e.stack || e) }));
  if (r.error) { check("sound fx: render", false, r.error); return; }
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  check("sound fx: plain sound is untouched (4 s, 660 Hz)", near(r.plain.len, 4, 0.01) && near(r.plain.hz, 660, 8), JSON.stringify(r.plain));
  check("sound fx: 2× with «keep the voice pitch» is half as long at the same pitch", near(r.fastKeep.len, 2, 0.01) && near(r.fastKeep.hz, 660, 15), JSON.stringify(r.fastKeep));
  check("sound fx: 2× like a tape is half as long and an octave higher", near(r.fastTape.len, 2, 0.01) && near(r.fastTape.hz, 1320, 20), JSON.stringify(r.fastTape));
  check("sound fx: Chipmunk is an octave higher and keeps the length", near(r.chipmunk.len, 4, 0.01) && near(r.chipmunk.hz, 1320, 25), JSON.stringify(r.chipmunk));
  check("sound fx: perfect loop over a 3 s picture snaps the 4 s sound to 3 s", near(r.perfect.len, 3, 0.002) && r.perfect.plan.fits === 1 && near(r.perfect.plan.rate, 4 / 3, 0.001), JSON.stringify(r.perfect));
  const ps = r.perfectShort;
  check("sound fx: perfect loop repeats a short sound a whole number of times over the picture",
    near(ps.len, 2.5, 0.002) && ps.plan.fits >= 2 && near(ps.plan.unit * ps.plan.fits, 2.5, 0.002), JSON.stringify(ps));
  check("sound fx: repeat fills a 5 s picture with a 2 s sound", near(r.repeat.len, 5, 0.002) && near(r.repeat.hz, 1320, 25), JSON.stringify(r.repeat));
  check("sound fx: 3 overlapping copies 25% apart last 1.5× as long", near(r.copies.len, 6, 0.01) && r.copies.peak <= 1, JSON.stringify(r.copies));
  const bad = Object.entries(r.filters).filter(([, v]) => v.nan || !near(v.len, 2, 0.002) || v.peak > 1 || v.peak < 0.005);
  check("sound fx: every effect keeps the length, no silence, no clipping", !bad.length, JSON.stringify(bad.length ? bad : Object.fromEntries(Object.entries(r.filters).map(([k, v]) => [k, v.peak]))));
  check("sound fx: everything at once renders cleanly", !r.all.nan && r.all.peak <= 1 && near(r.all.len, r.all.plan.total, 0.01), JSON.stringify(r.all));

  // Full sticker: a 2 s GIF with the tone on a perfect loop → the sound is a whole number of GIF loops.
  const t0 = Date.now();
  const res = await page.evaluate(async () => {
    const g = await fetchFile("/media/anim.gif", "anim.gif", "image/gif");
    const a = await fetchFile("/media/tone.mp3", "tone.mp3", "audio/mpeg");
    const info = await WAAS.probeAnimation(g);
    const afx = WAAS.afx.normalize({ loop: "perfect", filter: "echo", keepPitch: true });
    const plan = WAAS.afx.plan({ srcLen: 3.3, afx, picture: info.duration });
    const audio = { file: a, start: 0.2, srcDur: 3.3, dur: plan.total, tfx: null, afx, plan };
    const an = await WAAS.analyze({ visual: { kind: "gif", file: g, start: 0, dur: info.duration, disp: info.duration }, audio, fit: "repetir", mode: "ajustar" });
    try {
      const r = await WAAS.create(an, { side: an.auto.side, fps: an.auto.fps, audio });
      return { webp: await b64(r.webp), ogg: await b64(r.ogg), info: r.info, gif: info.duration, plan };
    } finally { WAAS.release(an); }
  }).catch((e) => ({ error: String(e && e.stack || e) }));
  if (res.error) { check("sound fx: GIF + perfect loop sticker", false, res.error); return; }
  const base = path.join(OUT, "sfx-perfect");
  fs.writeFileSync(base + ".webp", Buffer.from(res.webp, "base64"));
  fs.writeFileSync(base + ".ogg", Buffer.from(res.ogg, "base64"));
  const v = JSON.parse(execFileSync("python3", [path.join(__dirname, "validate.py"), base + ".webp", base + ".ogg"]).toString());
  const loops = v.oggDuration / res.gif;
  check("sound fx: GIF + perfect loop sticker: sound lasts a whole number of GIF loops",
    v.ok && Math.abs(loops - Math.round(loops)) < 0.02 && Math.abs(v.webpDuration - v.oggDuration) < 0.12 && /Perfect loop/.test(res.info.efectosSonido.join()),
    JSON.stringify({ gif: res.gif, ogg: v.oggDuration, webp: v.webpDuration, loops: +loops.toFixed(3), plan: { rate: +res.plan.rate.toFixed(3), unit: +res.plan.unit.toFixed(3), picLoops: res.plan.picLoops }, efectos: res.info.efectosSonido, ms: Date.now() - t0, problems: v.problems }));
}

// Panel: GIF preview follows the speed; sound tabs, loop note, playing, and the created sticker.
async function soundUiTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { errors.push(e.message); console.log("pageerror:", e.message); });
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui);
  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "anim.gif"));
  await page.waitForFunction(() => WAAS.ui._state.gif && WAAS.ui._state.gif.idx >= 0, null, { timeout: 30000 });
  // anim.gif has 10 frames per second: count how many different frames get drawn in 1.5 s.
  const draws = (speed) => page.evaluate(async (speed) => {
    WAAS.ui._setFx({ speed });
    await new Promise((r) => setTimeout(r, 300));
    const g = WAAS.ui._state.gif, d0 = g.draws;
    await new Promise((r) => setTimeout(r, 1500));
    return (g.draws - d0) / 1.5;
  }, speed);
  const n1 = await draws(1), n2 = await draws(2), nh = await draws(0.5);
  check("sound ui: the GIF preview plays at the chosen speed", n1 > 7 && n1 < 12 && n2 > 1.6 * n1 && nh < 0.7 * n1, JSON.stringify({ "1x": n1, "2x": n2, "0.5x": nh }));
  await page.evaluate(() => WAAS.ui._setFx({ speed: 1 }));

  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  const snd = page.locator("#waas-root section").nth(1);
  const tabs = await snd.evaluate((el) => [...el.querySelectorAll(".stabs .tab")].filter((b) => b.style.display !== "none").map((b) => b.textContent));
  check("sound ui: a sound file gets Trim, Speed, Loop, Pitch, Effects, Overlap and Volume", tabs.join() === "Trim,Speed,Loop,Pitch,Effects,Overlap,Volume", tabs.join());

  await snd.locator(".stabs .tab", { hasText: "Loop" }).click();
  await snd.locator(".seg button", { hasText: "Perfect loop" }).click();
  await page.waitForTimeout(200);
  const loop = await page.evaluate(() => {
    const t = [...WAAS.ui._root.querySelectorAll(".muted")].map((e) => e.textContent);
    return { note: t.find((x) => /exactly/.test(x)), len: t.find((x) => /Sticker length/.test(x)) };
  });
  // The whole 4 s tone over the 2 s GIF: the picture loops exactly twice, no speed change needed.
  check("sound ui: «Perfect loop» explains the snap and the sticker is a whole number of GIF loops", /exactly/.test(loop.note || "") && /Sticker length: 4\.00 s/.test(loop.len || ""), JSON.stringify(loop));
  await snd.locator(".stabs .tab", { hasText: "Effects" }).click();
  await snd.locator(".chipb", { hasText: "Cathedral" }).click();
  await snd.locator(".stabs .tab", { hasText: "Overlap" }).click();
  // 3 copies 25% apart make the 4 s sound 6 s long: the perfect loop now holds the GIF 3 times.
  await snd.locator(".seg button", { hasText: /^3$/ }).click();
  await page.waitForTimeout(100);
  const bar = await snd.locator(".fxbar").textContent();
  check("sound ui: the sound summary lists the effects", /Cathedral/.test(bar) && /3 overlapping copies/.test(bar) && /Perfect loop/.test(bar), bar);

  await snd.locator(".fxbar .playfab").click();
  await page.waitForFunction(() => WAAS.ui._audio.kind === "sound", null, { timeout: 30000 }).catch(() => {});
  const heard = await page.evaluate(() => ({ kind: WAAS.ui._audio.kind, rendered: !!WAAS.ui._snd.pcm, len: WAAS.ui._snd.pcm && WAAS.ui._snd.pcm.length / 48000 }));
  check("sound ui: ▶ in Sound plays the processed sound", heard.kind === "sound" && heard.rendered && Math.abs(heard.len - 6) < 0.01, JSON.stringify(heard));
  await page.locator("#waas-root section").first().locator(".playfab").click();
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 30000 }).catch(() => {});
  const pv = await page.evaluate(() => ({ playing: WAAS.ui._pv.playing, audio: WAAS.ui._audio.kind, L: WAAS.ui._pv.L }));
  check("sound ui: ▶ under the picture plays picture and sound together (and stops the other ▶)", pv.playing && pv.audio === "preview" && Math.abs(pv.L - 6) < 0.01, JSON.stringify(pv));
  await snd.locator(".stabs .tab", { hasText: "Loop" }).click();
  await page.evaluate(() => WAAS.ui._root.querySelectorAll("section")[1].scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(OUT, "ui-11-sound.png") });
  await snd.locator(".stabs .tab", { hasText: "Overlap" }).click();
  await page.screenshot({ path: path.join(OUT, "ui-12-overlap.png") });
  await snd.locator(".stabs .tab", { hasText: "Effects" }).click();
  await page.screenshot({ path: path.join(OUT, "ui-13-sound-effects.png") });
  await snd.locator(".stabs .tab", { hasText: "Speed" }).click();
  await page.screenshot({ path: path.join(OUT, "ui-14-sound-speed.png") });

  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => /Sticker ready|Error/.test(WAAS.ui._root.querySelector(".status").textContent), null, { timeout: 240000 });
  const res = await page.evaluate(() => ({ status: WAAS.ui._root.querySelector(".status").textContent, info: WAAS.ui._state.result && WAAS.ui._state.result.info, playing: WAAS.ui._pv.playing }));
  check("sound ui: created sticker carries the sound effects", /Sticker ready/.test(res.status) && res.info && Math.abs(res.info.duracion - 6) < 0.05 && /Cathedral/.test(res.info.efectosSonido.join()),
    JSON.stringify({ status: res.status, dur: res.info && res.info.duracion, efectos: res.info && res.info.efectosSonido }));

  // The video's own sound: no Trim or Loop tab, the speed follows the picture.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "clip.mp4"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "video", null, { timeout: 30000 });
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.waitForTimeout(100);
  const ownTabs = await snd.evaluate((el) => [...el.querySelectorAll(".stabs .tab")].filter((b) => b.style.display !== "none").map((b) => b.textContent));
  check("sound ui: the video's own sound gets Speed, Pitch, Effects, Overlap and Volume", ownTabs.join() === "Speed,Pitch,Effects,Overlap,Volume", ownTabs.join());
  check("sound ui: no page errors", !errors.length, errors.join(" | "));
  await ctx.close();
}

// Effects editor in the panel: tabs, live preview, and the created sticker follows.
async function effectsUiTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui);
  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual, null, { timeout: 30000 });
  const tabs = await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".tabs:not(.stabs) .tab")].filter((b) => b.style.display !== "none").map((b) => b.textContent));
  check("effects ui: a photo gets Crop, Cut out, Parts, Filters, Animate and Text tabs", tabs.join() === "Crop,Cut out,Parts,Filters,Animate,Text", tabs.join());

  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Filters" }).click();
  await page.locator("#waas-root .tile", { hasText: "B&W" }).click();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Animate" }).click();
  await page.locator("#waas-root .pane:visible .chipb", { hasText: "Shake" }).click();
  await page.waitForTimeout(300);
  const pv = await page.evaluate(() => { const img = WAAS.ui._root.querySelector(".crop img"); return { filter: img.style.filter, transform: img.style.transform, summary: WAAS.ui._root.querySelector(".fxbar").textContent }; });
  check("effects ui: the square previews the filter and the motion", /grayscale\(1\)/.test(pv.filter) && /translate/.test(pv.transform) && /B&W · Shake/.test(pv.summary), JSON.stringify(pv));
  // «Reset effects» says so, with an Undo button right in the message.
  check("effects ui: picking an option gives a light tick", (await page.evaluate(() => window.__haptics || [])).includes("tick"), "");
  await page.locator("#waas-root .fxbar").first().getByRole("button", { name: "Reset effects" }).click();
  await page.waitForFunction(() => WAAS.ui._state.fx.filter === "none" && WAAS.ui._root.querySelector(".toast.on .tu"), null, { timeout: 5000 });
  await page.locator("#waas-root .toast .tu").click();
  await page.waitForFunction(() => WAAS.ui._state.fx.filter === "bw" && WAAS.ui._state.fx.motion === "shake", null, { timeout: 10000 }).catch(() => {});
  const undone = await page.evaluate(() => ({ filter: WAAS.ui._state.fx.filter, motion: WAAS.ui._state.fx.motion }));
  check("effects ui: Undo in the «Effects reset» message brings them back", undone.filter === "bw" && undone.motion === "shake", JSON.stringify(undone));
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Text" }).click();
  await page.locator('#waas-root input[placeholder="Top text"]').fill("me when");
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._root.querySelector(".crop").scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(OUT, "ui-9-effects.png") });
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => /Sticker ready|Error/.test(WAAS.ui._root.querySelector(".status").textContent), null, { timeout: 240000 });
  const res = await page.evaluate(() => ({ status: WAAS.ui._root.querySelector(".status").textContent, info: WAAS.ui._state.result && WAAS.ui._state.result.info }));
  check("effects ui: created sticker carries the effects", /Sticker ready/.test(res.status) && res.info && res.info.isAnimated && res.info.efectos.join() === "B&W,Shake,Text",
    JSON.stringify({ status: res.status, efectos: res.info && res.info.efectos, fps: res.info && res.info.fps, kb: res.info && Math.round(res.info.webpBytes / 1000) }));
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Filters" }).click();
  await page.locator("#waas-root .tile", { hasText: "Invert" }).click();
  const stale = await page.evaluate(() => WAAS.ui._root.querySelector(".note.stale").style.display !== "none");
  check("effects ui: changing an effect marks the sticker as out of date", stale);

  // Video: speed changes the picture length shown in the sound summary.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "clip.mp4"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "video", null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._vTrim.setRange(1, 3));
  const reset = await page.evaluate(() => WAAS.ui._state.fx.filter);
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Speed" }).click();
  await page.locator("#waas-root section").first().locator(".seg button", { hasText: "Boomerang" }).click();
  await page.locator("#waas-root section").first().locator(".seg button", { hasText: "2×" }).click();
  await page.waitForTimeout(200);
  const sum = await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".muted")].map((e) => e.textContent).find((t) => /Sticker length/.test(t)));
  check("effects ui: new picture resets effects; 2× boomerang of a 2 s clip makes a 2 s sticker", reset === "none" && /Sticker length: 2\.00 s/.test(sum || ""), JSON.stringify({ reset, sum }));
  await page.evaluate(() => WAAS.ui._root.querySelector(".crop").scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(OUT, "ui-10-speed.png") });
  await ctx.close();
}

// Crop editor, «Match picture length» and online sound search.
async function featureTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui);
  await page.evaluate(() => WAAS.ui.show());
  const st = () => page.evaluate(() => JSON.parse(JSON.stringify(WAAS.ui._state.crop)));

  // --- crop: an opaque 800×400 picture, so «fit» leaves transparent bands and «fill» does not.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "wide.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const c0 = await st();
  check("crop: new picture starts at «fit»", Math.abs(c0.z - 1) < 1e-6 && c0.cx === 0.5 && c0.cy === 0.5, JSON.stringify(c0));

  const box = await page.locator("#waas-root .crop").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  // Pinch out (synthetic two-finger gesture): fingers move apart to twice the distance.
  await page.evaluate(({ cx, cy, w }) => {
    const el = WAAS.ui._root.querySelector(".crop");
    const ev = (type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: "touch", isPrimary: id === 1 }));
    const d0 = w * 0.1, d1 = w * 0.2;
    ev("pointerdown", 1, cx - d0, cy); ev("pointerdown", 2, cx + d0, cy);
    for (let i = 1; i <= 5; i++) { const d = d0 + ((d1 - d0) * i) / 5; ev("pointermove", 1, cx - d, cy); ev("pointermove", 2, cx + d, cy); }
    ev("pointerup", 1, cx - d1, cy); ev("pointerup", 2, cx + d1, cy);
  }, { cx, cy, w: box.width });
  const c1 = await st();
  check("crop: pinch zooms ×2 around the fingers", Math.abs(c1.z - 2) < 0.05 && Math.abs(c1.cx - 0.5) < 0.01, JSON.stringify(c1));
  await page.screenshot({ path: path.join(OUT, "ui-6-crop.png") });

  // One-finger drag to the right moves the picture right (centre point moves left in the picture).
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + box.width * 0.2, cy, { steps: 6 }); await page.mouse.up();
  const c2 = await st();
  check("crop: drag pans the picture", c2.cx < c1.cx - 0.03 && Math.abs(c2.z - c1.z) < 1e-6, JSON.stringify(c2));

  // Double-tap toggles between fit and fill.
  const dtap = async () => { await page.mouse.click(cx, cy); await page.waitForTimeout(80); await page.mouse.click(cx, cy); await page.waitForTimeout(150); };
  await dtap();
  const c3 = await st();
  check("crop: double-tap goes to «fit»", Math.abs(c3.z - 1) < 1e-6 && c3.cx === 0.5, JSON.stringify(c3));
  await dtap();
  const c4 = await st();
  check("crop: double-tap again goes to «fill»", Math.abs(c4.z - 2) < 1e-6, JSON.stringify(c4));

  // The crop reaches the sticker: «fill» → top-left pixel opaque red; «fit» → transparent.
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  const corner = async () => {
    await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
    await page.waitForFunction(() => WAAS.ui._state.result && !WAAS.ui._root.querySelector(".big").disabled, null, { timeout: 60000 });
    await page.waitForFunction(() => /Sticker ready/.test(WAAS.ui._root.querySelector(".status").textContent), null, { timeout: 60000 });
    return page.evaluate(async () => {
      const bmp = await createImageBitmap(WAAS.ui._state.result.webp);
      const c = new OffscreenCanvas(bmp.width, bmp.height); const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
      return Array.from(x.getImageData(4, 4, 1, 1).data);
    });
  };
  const pFill = await corner();
  check("crop: «fill» sticker has picture in the corner", pFill[3] > 250 && pFill[0] > 180, JSON.stringify(pFill));
  await page.getByRole("button", { name: "Fit whole picture" }).click();
  const pFit = await corner();
  check("crop: «fit» sticker has transparent corner", pFit[3] < 5, JSON.stringify(pFit));

  // --- match length: video clip 1.0–3.5 s (2.5 s) + 4 s audio file.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "clip.mp4"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "video", null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._vTrim.setRange(1, 3.5));
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => WAAS.ui._aTrim.len);
  await page.getByRole("button", { name: /Match picture length/ }).click();
  await page.waitForTimeout(200);
  const m = await page.evaluate(() => ({ len: WAAS.ui._aTrim.len, start: WAAS.ui._aTrim.start, info: WAAS.ui._root.querySelector(".ok") && WAAS.ui._root.querySelector(".ok").textContent }));
  check("match length: sound clip becomes the video clip's length", Math.abs(before - 4) < 0.01 && Math.abs(m.len - 2.5) < 0.01 && /Same length/.test(m.info || ""), JSON.stringify({ before, ...m }));
  await page.evaluate(() => WAAS.ui._root.querySelector(".track.audio").scrollIntoView({ block: "center" }));
  await page.screenshot({ path: path.join(OUT, "ui-7-match.png") });

  // --- online sounds (mock bridge): popular list, search, use.
  await page.getByRole("button", { name: "Search", exact: true }).first().click();
  await page.waitForFunction(() => WAAS.ui._root.querySelectorAll(".res").length === 3, null, { timeout: 10000 });
  const popular = await page.evaluate(() => ({ names: [...WAAS.ui._root.querySelectorAll(".res .name")].map((e) => e.textContent), info: WAAS.ui._root.querySelector(".results").previousElementSibling?.textContent || "" }));
  check("sound search: the site's page becomes a list of sounds, names as shown on the site", popular.names.join("|") === "Popular one|Popular two|Tom & Jerry's" && popular.info === "Popular sounds", JSON.stringify(popular));
  await page.locator("#waas-root input[type=search]").fill("zzz");
  await page.locator("#waas-root input[type=search]").press("Enter");
  await page.waitForFunction(() => /Nothing found for «zzz»/.test(WAAS.ui._root.querySelector(".results").previousElementSibling.textContent), null, { timeout: 10000 });
  check("sound search: a search with no results says so", await page.evaluate(() => !WAAS.ui._root.querySelectorAll(".res").length));
  await page.locator("#waas-root input[type=search]").fill("bruh");
  await page.locator("#waas-root input[type=search]").press("Enter");
  await page.waitForFunction(() => /bruh one/.test(WAAS.ui._root.querySelector(".results").textContent), null, { timeout: 10000 });
  await page.locator("#waas-root .res .use").first().click();
  await page.waitForFunction(() => WAAS.ui._state.audioMode === "search" && WAAS.ui._state.audioFile && WAAS.ui._state.audioFile.name === "bruh one.mp3", null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const calls = await page.evaluate(() => window.__bridgeCalls.map((c) => c[0] + " " + c[1]));
  const srch = await page.evaluate(() => ({ len: WAAS.ui._aTrim.len, summary: [...WAAS.ui._root.querySelectorAll(".muted")].map((e) => e.textContent).find((t) => /Sticker length/.test(t)) }));
  check("sound search: popular list, search and «Use» work through the bridge",
    calls.some((c) => /^soundsPage https:\/\/www\.myinstants\.com\/en\/index\/us\/$/.test(c)) && calls.some((c) => /^soundsPage https:\/\/www\.myinstants\.com\/en\/search\/\?name=bruh$/.test(c)) && calls.some((c) => /soundDownload .*one\.mp3/.test(c)) && Math.abs(srch.len - 4) < 0.05,
    JSON.stringify({ calls, ...srch }));
  await page.evaluate(() => WAAS.ui._root.querySelector(".results").scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(OUT, "ui-8-search.png") });
  // A short sound over a longer clip keeps the whole clip (automatic length rule).
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 1));
  await page.waitForTimeout(100);
  const auto = await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".muted")].map((e) => e.textContent).find((t) => /Sticker length/.test(t)));
  check("auto length: 1 s sound over a 2.5 s clip keeps the 2.5 s clip", /Sticker length: 2\.50 s/.test(auto || ""), auto);
  await ctx.close();
}

// Regression (1.0.6 bug report): on Android a picked file is a link to the gallery's copy; if it becomes
// unreadable or changes after picking, «Create» failed ("could not be decoded" / MEDIA_ELEMENT_ERROR).
// Simulate by rewriting the picked file on disk before creating.
async function staleFileTests(browser, base) {
  const tmpDir = path.join(OUT, "picked");
  fs.mkdirSync(tmpDir, { recursive: true });
  for (const name of ["face.png", "clip.mp4"]) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
    await page.waitForFunction(() => window.WAAS && WAAS.ui);
    await page.evaluate(() => WAAS.ui.show());
    const tmp = path.join(tmpDir, name);
    fs.copyFileSync(path.join(MEDIA, name), tmp);
    await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(tmp);
    await page.waitForFunction(() => WAAS.ui._state.visual, null, { timeout: 30000 });
    const audio = path.join(tmpDir, "tone-" + name + ".mp3");
    fs.copyFileSync(path.join(MEDIA, "tone.mp3"), audio);
    await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(audio);
    await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
    if (name.endsWith(".mp4")) await page.getByRole("button", { name: "File", exact: true }).click();
    fs.writeFileSync(tmp, "changed after picking");
    fs.writeFileSync(audio, "changed after picking");
    await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
    await page.waitForFunction(() => /Sticker ready|Error/.test(WAAS.ui._root.querySelector(".status").textContent), null, { timeout: 90000 });
    const st = await page.evaluate(() => WAAS.ui._root.querySelector(".status").textContent);
    check(`picked ${name} still works after the gallery file changes`, /Sticker ready/.test(st), st);
    await ctx.close();
  }
}

async function uiTests(browser, base) {
  // Phone-like context: the page is laid out at 760 px (like in the app) and scaled to a 412 px screen.
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui);
  const dims = await page.evaluate(() => ({ iw: innerWidth, sw: screen.width, zoom: document.getElementById("waas-root").style.zoom }));
  check("ui: page is laid out wider than the screen and panel is scaled up", dims.iw === 760 && +dims.zoom > 1.5, JSON.stringify(dims));

  await page.evaluate(() => WAAS.ui.show());
  await page.screenshot({ path: path.join(OUT, "ui-1-empty.png") });
  // First screen: what to do first, nothing that can't be used yet.
  const first = await page.evaluate(() => {
    const R = WAAS.ui._root, secs = [...R.querySelectorAll("section")];
    return { hero: !!R.querySelector(".hero") && R.querySelector(".hero").offsetParent !== null, shown: secs.filter((x) => x.offsetParent !== null).length,
      title: R.querySelector(".hero h2").textContent };
  });
  check("ui: the first screen explains the app and shows only the first step", first.hero && first.shown === 1 && /sticker with sound/.test(first.title), JSON.stringify(first));
  // The panel is a sheet: pulling its top bar down closes it; a short pull springs back.
  await page.waitForFunction(() => !WAAS.ui._root.querySelector(".sheet").getAnimations().length, null, { timeout: 5000 });
  const hb = await page.locator("#waas-root header h1").boundingBox();
  await page.mouse.move(hb.x + 10, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + 10, hb.y + 40, { steps: 4 });
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const short = await page.evaluate(() => ({ visible: WAAS.ui.visible, t: WAAS.ui._root.querySelector(".sheet").style.transform }));
  await page.mouse.move(hb.x + 10, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + 10, hb.y + 700, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => document.getElementById("waas-root").style.display === "none", null, { timeout: 3000 }).catch(() => {});
  const closed = await page.evaluate(() => ({ visible: WAAS.ui.visible, display: document.getElementById("waas-root").style.display }));
  check("ui: pulling the top bar down closes the panel (a short pull springs back)", short.visible && !short.t && !closed.visible && closed.display === "none", JSON.stringify({ short, closed }));
  await page.evaluate(() => WAAS.ui.show());
  await page.waitForTimeout(500);

  // Picture: video with sound
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "clip.mp4"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "video", null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const mode = await page.evaluate(() => WAAS.ui._state.audioMode);
  check("ui: video with sound selects «Video's sound»", mode === "own", mode);
  const steps = await page.evaluate(() => ({ shown: [...WAAS.ui._root.querySelectorAll("section")].map((x) => x.offsetParent !== null), hero: WAAS.ui._root.querySelector(".hero").offsetParent !== null }));
  check("ui: with a picture, Sound and Create appear; Send waits for the sticker", !steps.hero && steps.shown.join() === "true,true,true,false", JSON.stringify(steps));
  await page.screenshot({ path: path.join(OUT, "ui-2-video.png"), fullPage: false });

  // Fake WhatsApp so the send buttons can be exercised.
  await page.evaluate(() => {
    WAAS.waReady = true;
    WAAS.wa.getActiveChat = () => ({ formattedTitle: "Test chat" });
    WAAS.wa.publish = async (r, o) => { window.__published = { dest: o.destino, fwd: o.abrirReenviar, webp: r.webp.size, ogg: r.ogg.size }; };
  });

  const t0 = Date.now();
  await page.locator("#waas-root .body").getByRole("button", { name: "Create sticker" }).click();
  await page.waitForFunction(() => WAAS.ui._state.result, null, { timeout: 240000 });
  check("ui: create from video", true, `${Date.now() - t0} ms`);
  const made = await page.evaluate(() => ({ send: [...WAAS.ui._root.querySelectorAll("section")][3].offsetParent !== null, buzz: (window.__haptics || []).slice(), rows: WAAS.ui._root.querySelectorAll(".slist .srow").length, pack: [...WAAS.ui._root.querySelectorAll(".slist .srow")].some((r) => /Add to a WhatsApp pack/.test(r.textContent)) }));
  check("ui: once created, the Send list appears and the phone confirms with a short vibration", made.send && made.rows === 5 && made.pack && made.buzz.includes("success"), JSON.stringify(made));
  await page.evaluate(() => WAAS.ui._root.querySelector(".result").scrollIntoView());
  await page.screenshot({ path: path.join(OUT, "ui-3-created.png") });

  await page.getByRole("button", { name: /Send to open chat/ }).click();
  await page.waitForFunction(() => window.__published, null, { timeout: 10000 });
  const pub = await page.evaluate(() => ({ p: window.__published, visible: WAAS.ui.visible }));
  check("ui: send to open chat calls publish and closes the panel", pub.p.dest === "abierto" && !pub.p.fwd && !pub.visible, JSON.stringify(pub));

  // Second sticker: photo + audio file, sent to «You» then Forward.
  await page.evaluate(() => { window.__published = null; WAAS.ui.show(); });
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  const mode2 = await page.evaluate(() => WAAS.ui._state.audioMode);
  check("ui: photo switches sound to «Audio file»", mode2 === "file", mode2);
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => WAAS.ui._root.querySelector(".track.audio").scrollIntoView({ block: "center" }));
  await page.screenshot({ path: path.join(OUT, "ui-4-audio.png") });
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker again|Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.info.tipo === "image", null, { timeout: 60000 });
  await page.getByRole("button", { name: /then choose chats/ }).click();
  await page.waitForFunction(() => window.__published, null, { timeout: 10000 });
  const pub2 = await page.evaluate(() => window.__published);
  check("ui: photo + audio, send to «You» and forward", pub2.dest === "propio" && pub2.fwd === true, JSON.stringify(pub2));

  // Dark mode rendering
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => { WAAS.ui.show(); WAAS.ui._root.querySelector(".body").scrollTop = 0; });
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(OUT, "ui-5-dark.png") });
  await ctx.close();
}

// Theme menu, the new trimmer (knobs under the strip, relative drag, hold-to-repeat steppers) and the bottom bar.
async function themeTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.theme);
  await page.evaluate(() => {
    WAAS.ui.show();
    // Listen like WhatsApp Web does, to check it hears about theme changes.
    window.__mm = [];
    const q = matchMedia("(prefers-color-scheme: dark)");
    q.addEventListener("change", (e) => window.__mm.push(e.matches));
  });
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "clip.mp4"));
  await page.waitForFunction(() => WAAS.ui._vTrim.loaded && WAAS.ui._vTrim.thumbsDone, null, { timeout: 30000 });
  const strip = await page.evaluate(() => {
    const c = WAAS.ui._root.querySelector(".track canvas");
    const x = c.getContext("2d"), w = c.width, h = c.height;
    const alpha = (fx) => x.getImageData(Math.floor(w * fx), Math.floor(h / 2), 1, 1).data[3];
    return { w, h, a: [0.05, 0.5, 0.95].map(alpha) };
  });
  check("trim: the video strip is filled with frames from end to end", strip.a.every((a) => a > 200), JSON.stringify(strip));

  // The dock offers «Create sticker» while the Create button is off-screen.
  const dock = await page.evaluate(() => { const d = WAAS.ui._root.querySelector(".dock"); return { shown: d.style.display !== "none", txt: d.textContent }; });
  check("dock: shows «Create sticker» while the button is out of view", dock.shown && /Create sticker/.test(dock.txt), JSON.stringify(dock));

  // Shorten the clip so both cuts are away from the edges.
  await page.evaluate(() => WAAS.ui._vTrim.setRange(1, 4));
  // Below the square, which stays pinned at the top while you scroll the effects.
  // (The panel is zoomed: on-screen sizes are scaled, scroll positions are not.)
  await page.evaluate(() => { const b = WAAS.ui._root.querySelector(".body"), br = b.getBoundingClientRect(), z = br.height / b.clientHeight, r = WAAS.ui._root.querySelector(".track").getBoundingClientRect(); b.scrollTop += (r.top - (br.top + br.height * 0.6)) / z; });
  const knob = page.locator("#waas-root .cut .knob").first();
  const kb = await knob.boundingBox();
  const tb = await page.locator("#waas-root .track").first().boundingBox();
  const trackRect = await page.evaluate(() => { const r = WAAS.ui._root.querySelector(".track").getBoundingClientRect(); return { y: r.top, h: r.height }; });
  // Knob hangs under the strip: it covers none of it.
  check("trim: knobs sit below the strip, not on it", kb.y >= tb.y + tb.height - 1, JSON.stringify({ knobTop: kb.y, trackBottom: tb.y + tb.height }));
  // Grab the knob off-centre: the cut must not jump to the finger.
  const gx = kb.x + kb.width * 0.8, gy = kb.y + kb.height / 2;
  await page.mouse.move(gx, gy);
  await page.mouse.down();
  const afterDown = await page.evaluate(() => WAAS.ui._vTrim.start);
  await page.waitForTimeout(250);
  const bubble = await page.evaluate(() => getComputedStyle(WAAS.ui._root.querySelector(".cut.drag .bubble")).opacity);
  await page.mouse.move(gx + tb.width * 0.1, gy, { steps: 5 });
  await page.mouse.up();
  const afterMove = await page.evaluate(() => WAAS.ui._vTrim.start);
  check("trim: grabbing a knob does not move the cut; dragging moves it by the finger's distance",
    Math.abs(afterDown - 1) < 0.005 && Math.abs(afterMove - 1.6) < 0.03 && +bubble > 0.5, JSON.stringify({ afterDown, afterMove, bubble, trackRect }));
  // A tap in the middle of the strip, away from the cuts, moves the play position only.
  await page.mouse.click(tb.x + tb.width * 0.45, tb.y + tb.height / 2);
  const tap = await page.evaluate(() => ({ s: WAAS.ui._vTrim.start, e: WAAS.ui._vTrim.end, p: WAAS.ui._vTrim.playhead }));
  check("trim: a tap away from the cuts seeks without moving them", Math.abs(tap.s - afterMove) < 0.001 && Math.abs(tap.e - 4) < 0.001 && Math.abs(tap.p - 2.7) < 0.1, JSON.stringify(tap));
  // − / + step by 0.05 s, and keep stepping while held.
  const plus = page.getByRole("button", { name: "End later" }).first();
  await plus.click();
  const e1 = await page.evaluate(() => WAAS.ui._vTrim.end);
  const pb = await plus.boundingBox();
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.up();
  const e2 = await page.evaluate(() => WAAS.ui._vTrim.end);
  check("trim: + moves the end 0.05 s, holding it keeps going", Math.abs(e1 - 4.05) < 0.001 && e2 > e1 + 0.2, JSON.stringify({ e1, e2 }));
  await page.screenshot({ path: path.join(OUT, "ui-15-trim.png") });

  // Theme, on the Settings page.
  await page.getByRole("button", { name: "Settings" }).click();
  const setPage = await page.evaluate(() => ({ title: WAAS.ui._root.querySelector("h1").textContent, groups: [...WAAS.ui._root.querySelectorAll(".set .gh")].map((x) => x.textContent) }));
  check("settings: a page with Appearance, Language, WhatsApp, Help and About", setPage.title === "Settings" && setPage.groups.join() === "Appearance,Language,WhatsApp,Help,About", JSON.stringify(setPage));
  await page.screenshot({ path: path.join(OUT, "ui-16-settings.png") });
  await page.getByRole("button", { name: /Page width/ }).click();
  check("settings: «Page width» asks the app for its width chooser", (await page.evaluate(() => window.__appActions || [])).includes("pageWidth"), "");
  await page.locator("#waas-root .set .seg button", { hasText: "Dark" }).click();
  const dark = await page.evaluate(() => ({
    sheet: WAAS.ui._root.querySelector(".sheet").classList.contains("dark"),
    mm: matchMedia("(prefers-color-scheme: dark)").matches, light: matchMedia("(prefers-color-scheme: light)").matches,
    events: window.__mm.slice(), saved: localStorage.getItem("waas-theme"),
    thumb: WAAS.ui._root.querySelector(".set .seg").style.getPropertyValue("--so"),
  }));
  check("theme: Dark darkens the panel and tells the page (prefers-color-scheme)",
    dark.sheet && dark.mm && !dark.light && dark.events.join() === "true" && dark.saved === '"dark"' && dark.thumb === "1", JSON.stringify(dark));
  await page.evaluate(() => WAAS.ui.back());
  check("settings: back returns to the editor", await page.evaluate(() => WAAS.ui._root.querySelector(".body:not(.lib):not(.set)").style.display !== "none" && WAAS.ui._root.querySelector("h1").textContent === "Audio sticker"), "");
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "ui-17-dark-trim.png") });
  // Light stays light even when the phone is dark; Auto follows it.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => WAAS.theme.set("light"));
  const light = await page.evaluate(() => ({ sheet: WAAS.ui._root.querySelector(".sheet").classList.contains("dark"), mm: matchMedia("(prefers-color-scheme: dark)").matches }));
  await page.evaluate(() => WAAS.theme.set("auto"));
  const auto1 = await page.evaluate(() => ({ sheet: WAAS.ui._root.querySelector(".sheet").classList.contains("dark"), mm: matchMedia("(prefers-color-scheme: dark)").matches }));
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForTimeout(100);
  const auto2 = await page.evaluate(() => ({ sheet: WAAS.ui._root.querySelector(".sheet").classList.contains("dark"), mm: matchMedia("(prefers-color-scheme: dark)").matches, events: window.__mm.slice() }));
  check("theme: Light ignores the phone; Auto follows it live",
    !light.sheet && !light.mm && auto1.sheet && auto1.mm && !auto2.sheet && !auto2.mm && auto2.events.join() === "true,false,true,false",
    JSON.stringify({ light, auto1, auto2 }));
  await ctx.close();
}

// Undo / redo: effects, captions, the picture itself and the sound file.
async function undoTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui);
  await page.evaluate(() => WAAS.ui.show());
  const st = () => page.evaluate(() => {
    const s = WAAS.ui._snapshot();
    return { kind: s.visual && s.visual.kind, filter: s.fx && s.fx.filter, top: s.fx && s.fx.top, audio: !!s.audio, trim: s.audio && s.audio.trim, n: WAAS.ui._history.stack.length, i: WAAS.ui._history.idx };
  });
  // Waits until the undo history has kept the current state (a fixed sleep is too short on a busy machine).
  const settle = async () => {
    await page.waitForTimeout(150);
    await page.waitForFunction(() => { const H = WAAS.ui._history; return !H.restoring && H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 15000 });
  };
  const undo = page.locator("#waas-root header").getByRole("button", { name: "Undo" }), redo = page.locator("#waas-root header").getByRole("button", { name: "Redo" });
  check("undo: nothing to undo at first", await undo.isDisabled(), "");
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await settle();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Filters" }).click();
  await page.locator("#waas-root .tile", { hasText: "B&W" }).click();
  await settle();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Text" }).click();
  await page.locator('#waas-root input[placeholder="Top text"]').fill("HELLO");
  await settle();
  const s0 = await st();
  await undo.click();
  await settle();
  const s1 = await st();
  await undo.click();
  await settle();
  const s2 = await st();
  await redo.click();
  await settle();
  const s3 = await st();
  const caption = await page.locator('#waas-root input[placeholder="Top text"]').inputValue();
  check("undo: steps back through caption and filter, redo brings them back",
    s0.top === "HELLO" && s0.filter === "bw" && s1.top === "" && s1.filter === "bw" && s2.filter === "none" && s3.filter === "bw" && s3.top === "" && caption === "",
    JSON.stringify({ s0, s1, s2, s3, caption }));
  // A new change after undoing drops the redo branch.
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Filters" }).click();
  await page.locator("#waas-root .tile", { hasText: "Noir" }).click();
  await settle();
  check("undo: a new change clears redo", await redo.isDisabled() && (await st()).filter === "noir", "");
  // Picture and sound.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "anim.gif"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "gif", null, { timeout: 30000 });
  await settle();
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await settle();
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0.5, 2));
  await settle();
  const t0 = await st();
  await undo.click(); await settle();
  const t1 = await st();
  await undo.click(); await settle();
  const t2 = await st();
  await undo.click(); await settle();
  const t3 = await st();
  check("undo: sound trim, sound file and picture change are undone in order",
    t0.trim.join() === "0.5,2" && t1.audio && t1.trim[0] === 0 && !t2.audio && t2.kind === "gif" && t3.kind === "image" && t3.filter === "noir",
    JSON.stringify({ t0, t1, t2, t3 }));
  await redo.click(); await settle();
  await redo.click(); await settle();
  await redo.click(); await settle();
  const t4 = await st();
  check("redo: picture, sound and trim come back", t4.kind === "gif" && t4.audio && t4.trim.join() === "0.5,2", JSON.stringify(t4));
  await ctx.close();
}

async function libraryTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.lib);
  // Start from an empty library (the test profile is reused between groups).
  await page.evaluate(async () => { for (const it of await WAAS.lib.list()) await WAAS.lib.remove(it.id); });
  await page.evaluate(() => {
    WAAS.ui.show();
    WAAS.waReady = true;
    WAAS.wa.getActiveChat = () => ({ formattedTitle: "Test chat" });
    WAAS.wa.publish = async (r, o) => { window.__published = { dest: o.destino, fwd: o.abrirReenviar, webp: r.webp.size, ogg: r.ogg.size }; };
  });
  const lib = page.getByRole("button", { name: "My stickers" });
  await lib.click();
  await page.waitForSelector("#waas-root .empty");
  check("library: empty state explains what it is for", /No stickers yet/.test(await page.locator("#waas-root .empty").innerText()), "");
  await page.screenshot({ path: path.join(OUT, "lib-0-empty.png") });
  await page.getByRole("button", { name: "Make a sticker" }).click();

  // Make one: photo + tone, B&W.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._setFx({ filter: "bw" }));
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0.5, 2));
  await page.waitForTimeout(300);
  const createBtn = page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ });
  // Creates, and waits until the new sticker is in My stickers.
  const create = async () => {
    await page.evaluate(() => { window.__prev = WAAS.ui._state.result; });
    await createBtn.click();
    await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result !== window.__prev && WAAS.ui._state.result.libId, null, { timeout: 60000 });
  };
  await create();
  let n = await page.evaluate(async () => (await WAAS.lib.list()).length);
  check("library: a created sticker is kept", n === 1, String(n));
  // A tweak, then create again: the same entry is updated.
  await page.evaluate(() => WAAS.ui._setFx({ filter: "noir" }));
  await page.waitForTimeout(300);
  await create();
  n = await page.evaluate(async () => (await WAAS.lib.list()).length);
  check("library: creating again after a tweak updates the entry (not a copy)", n === 1, String(n));
  // Send it, then change and create again: now a second entry (the sent one is kept as it was).
  await page.getByRole("button", { name: /Only save to/ }).click();
  await page.waitForFunction(() => window.__published, null, { timeout: 10000 });
  await page.evaluate(() => { window.__published = null; WAAS.ui._setFx({ filter: "none" }); });
  await page.waitForTimeout(300);
  await create();
  const list = await page.evaluate(async () => (await WAAS.lib.list()).map((x) => ({ sent: x.sent, editable: x.editable, thumb: !!x.thumb })));
  check("library: after sending, a new version is a new entry", list.length === 2 && list[1].sent === 1 && list[0].sent === 0 && list.every((x) => x.editable && x.thumb), JSON.stringify(list));

  // Grid → detail → send again.
  await lib.click();
  await page.waitForSelector("#waas-root .ltile");
  const tiles = await page.locator("#waas-root .ltile").count();
  const head = await page.locator("#waas-root h1").innerText();
  const undoHidden = await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).isHidden();
  check("library: grid shows every sticker, header becomes «My stickers»", tiles === 2 && head === "My stickers" && undoHidden, JSON.stringify({ tiles, head, undoHidden }));
  await page.screenshot({ path: path.join(OUT, "lib-1-grid.png") });
  await page.locator("#waas-root .ltile").nth(1).click();
  await page.getByRole("button", { name: "Edit again" }).waitFor();
  await page.screenshot({ path: path.join(OUT, "lib-2-detail.png") });
  const meta = await page.locator("#waas-root .lib").innerText();
  check("library: detail shows when it was made and that it was sent", /sent once/.test(meta) && /Today/.test(meta), meta.slice(0, 200));
  // Android back: detail → grid → editor.
  await page.evaluate(() => WAAS.ui.back());
  await page.waitForSelector("#waas-root .ltile");
  check("library: back from a sticker returns to the grid", (await page.locator("#waas-root h1").innerText()) === "My stickers", "");
  await page.locator("#waas-root .ltile").nth(1).click();
  await page.getByRole("button", { name: /Send to open chat/ }).click();
  await page.waitForFunction(() => window.__published, null, { timeout: 10000 });
  const pub = await page.evaluate(() => ({ p: window.__published, visible: WAAS.ui.visible }));
  const sent = await page.evaluate(async () => (await WAAS.lib.list()).map((x) => x.sent));
  check("library: send again from My stickers", pub.p.dest === "abierto" && !pub.visible && sent[0] === 2, JSON.stringify({ pub, sent }));

  // Edit again: puts the project back (B&W was the first version; the sent entry has noir).
  await page.evaluate(() => { window.__published = null; WAAS.ui.show(); });
  await page.waitForSelector("#waas-root .lib .preview");
  // Change the editor first so we can check that undo brings it back.
  await page.evaluate(() => WAAS.ui.back());
  await page.waitForSelector("#waas-root .ltile");
  await page.evaluate(() => WAAS.ui.back());
  await page.evaluate(() => WAAS.ui._setFx({ filter: "sepia" }));
  await page.waitForTimeout(700);
  await lib.click();
  await page.locator("#waas-root .ltile").first().click(); // most recently used: the sent one (noir)
  await page.getByRole("button", { name: "Edit again" }).click();
  await page.waitForFunction(() => !WAAS.ui._lib.open && WAAS.ui._state.fx && WAAS.ui._state.fx.filter === "noir", null, { timeout: 30000 });
  await page.waitForTimeout(700);
  const ed = await page.evaluate(() => {
    const s = WAAS.ui._snapshot();
    return { filter: s.fx.filter, trim: s.audio && s.audio.trim, kind: s.visual.kind, created: [...WAAS.ui._root.querySelectorAll(".body .big")].map((b) => b.textContent).join("|") };
  });
  check("library: edit again restores picture, effects and sound trim, shown as created",
    ed.filter === "noir" && ed.kind === "image" && ed.trim && ed.trim.join() === "0.5,2" && /Created/.test(ed.created), JSON.stringify(ed));
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(700);
  const back = await page.evaluate(() => WAAS.ui._snapshot().fx.filter);
  check("library: undo after «Edit again» brings back what you had", back === "sepia", back);

  // Press and hold a sticker: its quick actions slide up; Android's back puts them away.
  await lib.click();
  const tile = await page.locator("#waas-root .ltile").first().boundingBox();
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2);
  await page.mouse.down();
  await page.waitForFunction(() => WAAS.ui._root.querySelector(".asheet.on"), null, { timeout: 5000 }).catch(() => {});
  await page.mouse.up();
  const qa = await page.evaluate(() => ({ items: [...WAAS.ui._root.querySelectorAll(".asheet .asb")].map((b) => b.textContent), detail: !!WAAS.ui._lib.detail }));
  check("library: press and hold a sticker for Send, Edit again and Delete", qa.items.some((t) => /Edit again/.test(t)) && qa.items.some((t) => /Delete/.test(t)) && qa.items.includes("Cancel") && !qa.detail, JSON.stringify(qa));
  await page.screenshot({ path: path.join(OUT, "lib-2b-quick.png") });
  await page.evaluate(() => WAAS.ui.back());
  await page.waitForTimeout(400);
  check("library: back closes the quick actions and stays in My stickers", await page.evaluate(() => !WAAS.ui._root.querySelector(".asheet.on") && WAAS.ui._lib.open), "");

  // Delete (with a confirmation).
  await page.locator("#waas-root .ltile").first().click();
  await page.getByRole("button", { name: "Delete from My stickers" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "lib-3-delete.png") });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.waitForFunction(() => WAAS.ui._root.querySelectorAll(".ltile").length === 1, null, { timeout: 10000 });
  const files = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("waas-library");
    r.onsuccess = () => { const q = r.result.transaction("files").objectStore("files").count(); q.onsuccess = () => res(q.result); };
  }));
  check("library: delete removes it (source files still used by the other one are kept)", files === 2, String(files));
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: path.join(OUT, "lib-4-dark.png") });
  await ctx.close();
}

// Stickers without sound: a still photo, a moving photo with a chosen length, a slideshow, «None» with a sound loaded.
async function silentTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.lib);
  await page.evaluate(async () => { for (const it of await WAAS.lib.list()) await WAAS.lib.remove(it.id); });
  await page.evaluate(() => {
    WAAS.waReady = true;
    WAAS.wa.getActiveChat = () => ({ formattedTitle: "Test chat" });
    WAAS.wa.publish = async (r, o) => { window.__published = { dest: o.destino, webp: r.webp.size, ogg: r.ogg ? r.ogg.size : null }; };
  });
  const createBtn = page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ });
  const make = async () => {
    await page.evaluate(() => { WAAS.ui._state.result = null; });
    await createBtn.click();
    await page.waitForFunction(() => WAAS.ui._state.result, null, { timeout: 60000 });
    return page.evaluate(async () => {
      const r = WAAS.ui._state.result, b = new Uint8Array(await r.webp.arrayBuffer());
      const txt = new TextDecoder("latin1").decode(b);
      return { ogg: !!r.ogg, dur: r.info.duracion, animated: r.info.isAnimated, anim: txt.includes("ANIM"), info: WAAS.ui._root.querySelector(".result .muted").textContent,
        playShown: getComputedStyle(WAAS.ui._root.querySelector(".result .row")).display !== "none" };
    });
  };
  const silentText = () => page.evaluate(() => { const b = WAAS.ui._root.querySelector(".silent"); return b && getComputedStyle(b).display !== "none" ? b.innerText : null; });

  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const t0 = await silentText();
  check("silent: without a sound, Sound says it's optional and Create works", /Sound is optional/.test(t0 || "") && /still picture/.test(t0) && await createBtn.isEnabled(), t0);
  const r1 = await make();
  check("silent: a still photo becomes a still sticker with no sound", !r1.ogg && r1.animated === false && !r1.anim && /no sound/.test(r1.info) && !r1.playShown, JSON.stringify(r1));
  await page.getByRole("button", { name: /Send to open chat/ }).click();
  await page.waitForFunction(() => window.__published, null, { timeout: 10000 });
  const pub = await page.evaluate(() => window.__published);
  check("silent: sending passes no sound", pub.ogg === null && pub.webp > 0, JSON.stringify(pub));
  const libRec = await page.evaluate(async () => { const l = await WAAS.lib.list(); return l.length ? { ogg: !!l[0].ogg, bytes: l[0].bytes } : null; });
  check("silent: kept in My stickers without a sound", libRec && !libRec.ogg && libRec.bytes > 0, JSON.stringify(libRec));

  // A moving photo: the length chips appear; 6 s makes a 6 s animated sticker.
  await page.evaluate(() => WAAS.ui.show());
  await page.locator("#waas-root .tab", { hasText: "Animate" }).click();
  await page.locator("#waas-root .chips button", { hasText: "Wobble" }).click();
  await page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 10000 });
  const t1 = await silentText();
  check("silent: a moving photo offers a length, Auto 3 s", /How long it lasts/.test(t1 || "") && /Auto \(3 s\)/.test(t1), t1);
  await page.evaluate(() => WAAS.ui._root.querySelector(".silent").scrollIntoView({ block: "center" }));
  await page.screenshot({ path: path.join(OUT, "silent-length.png") });
  await page.locator("#waas-root .silent button", { hasText: "6 s" }).click();
  const pvL = await page.evaluate(() => WAAS.ui._pv.L);
  const r2 = await make();
  check("silent: «6 s» makes a 6 s moving sticker (and the preview follows)", !r2.ogg && r2.animated && r2.anim && Math.abs(r2.dur - 6) < 0.05 && Math.abs(pvL - 6) < 0.01, JSON.stringify({ r2, pvL }));
  await page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 10000 });
  await page.locator("#waas-root header").getByRole("button", { name: "Undo", exact: true }).click();
  await page.waitForTimeout(300);
  const lenUndo = await page.evaluate(() => WAAS.ui._state.silentLen);
  check("silent: undo brings back the previous length", lenUndo === 0, String(lenUndo));

  // «None» with a sound chosen: silent, and the sound comes back with «File».
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const withSound = await silentText();
  await page.locator("#waas-root .srcseg button", { hasText: "None" }).click();
  const t2 = await silentText();
  const r3 = await make();
  await page.locator("#waas-root .srcseg button", { hasText: "File" }).click();
  await page.waitForTimeout(200);
  const back = await page.evaluate(() => !!WAAS.ui._state.audioFile && WAAS.ui._state.audioMode === "file");
  check("silent: «None» makes it silent even with a sound chosen; «File» brings the sound back", withSound === null && /^No sound: the sticker will be silent/.test(t2 || "") && !r3.ogg && back, JSON.stringify({ withSound, t2, r3: r3.ogg, back }));

  // Slideshow without sound: about 1.5 s per photo.
  await page.locator("#waas-root .srcseg button", { hasText: "None" }).click();
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(["face.png", "wide.png", "lr.png"].map((f) => path.join(MEDIA, f)));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "slides", null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const note = await page.evaluate(() => WAAS.ui._root.querySelector(".slnote") ? WAAS.ui._root.querySelector(".slnote").textContent : [...WAAS.ui._root.querySelectorAll(".muted")].map((x) => x.textContent).find((t) => /each photo shows/.test(t)) || "");
  const r4 = await make();
  check("silent: a slideshow without sound lasts about 1.5 s per photo", !r4.ogg && r4.animated && Math.abs(r4.dur - 5) < 0.05 && /No sound: each photo shows/.test(note), JSON.stringify({ r4, note }));
  await page.screenshot({ path: path.join(OUT, "silent-slides.png") });
  await ctx.close();
}

// Moving parts on the photos of a slideshow: each photo keeps its own.
async function slidePartsTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const warns = [];
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  page.on("console", (m) => { if (/slide-parts|parts-draw/.test(m.text())) warns.push(m.text()); });
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.parts);
  const finger = (steps) => page.evaluate(async (steps) => {
    const el = WAAS.ui._root.querySelector(".crop"), r = el.getBoundingClientRect(), k = r.width / el.clientWidth;
    for (const [type, id, x, y] of steps) {
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + x * k, clientY: r.top + y * k, bubbles: true, composed: true, pointerType: "touch", isPrimary: id === 1 }));
      await new Promise((r) => setTimeout(r, 16));
    }
  }, steps);
  const settled = () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 10000 });
  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(["lr.png", "face.png", "wide.png"].map((f) => path.join(MEDIA, f)));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "slides", null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const tab = page.locator("#waas-root .tab", { hasText: "Parts" });
  check("slideparts: a slideshow has the Parts tab", await tab.isVisible(), "");
  await tab.click();
  const note = await page.locator("#waas-root .pane:visible .note").first().innerText();
  const label = await page.locator("#waas-root .sltools").innerText();
  check("slideparts: Parts says which photo it is and that each has its own", /parts of photo 1 of 3/.test(label) && /its own moving parts/.test(note), label + " | " + note);
  const B = await page.evaluate(() => WAAS.ui._root.querySelector(".crop").clientWidth);
  await finger([["pointerdown", 1, B / 2, B / 2], ["pointerup", 1, B / 2, B / 2]]);
  await page.waitForFunction(() => WAAS.ui._state.parts.length === 1, null, { timeout: 10000 });
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 });
  const warpShown = await page.evaluate(() => { const c = WAAS.ui._root.querySelectorAll(".crop canvas.slc"); return [...c].filter((x) => x.style.display !== "none").length; });
  await settled();
  // Photo 2 has none; back on photo 1 the part is there; the strip marks photo 1.
  await page.locator("#waas-root .slth", { hasText: "2" }).first().click();
  await page.waitForTimeout(200);
  const on2 = await page.evaluate(() => ({ n: WAAS.ui._state.parts.length, sel: WAAS.ui._state.visual.sel, marks: [...WAAS.ui._root.querySelectorAll(".slth")].map((b) => !!b.querySelector(".mv")) }));
  await page.locator("#waas-root .slth", { hasText: "1" }).first().click();
  await page.waitForTimeout(200);
  const on1 = await page.evaluate(() => ({ n: WAAS.ui._state.parts.length, sel: WAAS.ui._state.visual.sel }));
  check("slideparts: each photo keeps its own parts, and the strip marks the ones that move", warpShown >= 1 && on2.n === 0 && on2.sel === 1 && on2.marks.slice(0, 3).join() === "true,false,false" && on1.n === 1 && on1.sel === 0,
    JSON.stringify({ warpShown, on2, on1 }));
  await page.evaluate(() => WAAS.ui._root.querySelector(".slstrip").scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(OUT, "slideparts-tab.png") });
  const sum = await page.evaluate(() => WAAS.ui._root.querySelector(".fxbar").textContent);
  check("slideparts: the effects line counts the moving parts", /1 moving part/.test(sum), sum);

  // The whole slideshow plays with the part moving (from the Slides tab).
  await page.locator("#waas-root .tab", { hasText: "Slides" }).click();
  await page.evaluate(() => { if (!WAAS.ui._pv.playing) WAAS.ui._root.querySelector(".fxbar button").click(); });
  await page.waitForTimeout(1500);
  check("slideparts: the slideshow preview plays without errors", warns.length === 0, warns.join(" | "));

  // The sticker (no sound: 5 s, photo 1 until ~1.7 s): photo 1 moves, photo 3 doesn't.
  await page.locator("#waas-root .srcseg button", { hasText: "None" }).click();
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => /Sticker ready|Error/.test(WAAS.ui._root.querySelector(".status").textContent), null, { timeout: 240000 });
  const res = await page.evaluate(async () => {
    const r = WAAS.ui._state.result;
    if (!r) return { status: WAAS.ui._root.querySelector(".status").textContent };
    const d = new ImageDecoder({ data: await r.webp.arrayBuffer(), type: "image/webp" });
    await d.tracks.ready;
    const n = d.tracks.selectedTrack.frameCount, first = new Set();
    let lastLen = 0;
    for (let i = 0; i < n; i++) {
      const { image } = await d.decode({ frameIndex: i });
      const t = image.timestamp / 1e6;
      if (i === n - 1) lastLen = image.duration / 1e6;
      const c = new OffscreenCanvas(64, 64), x = c.getContext("2d"); x.drawImage(image, 0, 0, 64, 64); image.close();
      const sig = Array.from(x.getImageData(24, 24, 16, 16).data.filter((_, k) => k % 7 === 0)).join();
      if (t < 1.1) first.add(sig);
    }
    return { efectos: r.info.efectos, dur: r.info.duracion, frames: n, first: first.size, lastLen };
  });
  check("slideparts: in the sticker photo 1 moves and photo 3 stays still", res.efectos && res.efectos.join() === "1 moving part" && res.first >= 3 && res.lastLen > 1, JSON.stringify(res));
  await settled();
  await page.locator("#waas-root .tab", { hasText: "Parts" }).click();
  await page.getByRole("button", { name: "Remove this part" }).click();
  await settled();
  await page.locator("#waas-root header").getByRole("button", { name: "Undo", exact: true }).click();
  await page.waitForTimeout(400);
  const undone = await page.evaluate(() => ({ n: WAAS.ui._state.parts.length, toast: WAAS.ui._root.querySelector(".toast").textContent }));
  check("slideparts: undo brings back a removed part (as «moving parts»)", undone.n === 1 && /moving parts/.test(undone.toast), JSON.stringify(undone));
  await page.screenshot({ path: path.join(OUT, "slideparts.png") });

  // A cut-out part on a slideshow photo: the slideshow plays it, and the sticker uses the same filled-in gap.
  await page.locator("#waas-root .pane:visible .chipb", { hasText: "Cut out" }).click();
  await page.waitForFunction(() => WAAS.ui._state.parts[0]?.cut && WAAS.ui._parts.fills().some((f) => f.good), null, { timeout: 60000 });
  await settled();
  await page.locator("#waas-root .tab", { hasText: "Slides" }).click();
  await page.evaluate(() => { if (!WAAS.ui._pv.playing) WAAS.ui._root.querySelector(".fxbar button").click(); });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__before = WAAS.entries.length; window.__prev = WAAS.ui._state.result; });
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => /Sticker ready|Error/.test(WAAS.ui._root.querySelector(".status").textContent) && WAAS.ui._state.result !== window.__prev, null, { timeout: 240000 });
  const cutRes = await page.evaluate(() => ({ efectos: WAAS.ui._state.result && WAAS.ui._state.result.info.efectos, logs: WAAS.entries.slice(window.__before).filter((e) => e.event === "convert:cut-parts").map((e) => e.data),
    fills: WAAS.ui._parts.fills().filter((f) => f.good).length }));
  check("slideparts: a cut-out part on a photo plays in the slideshow and the sticker uses the preview's fill",
    warns.length === 0 && cutRes.efectos && cutRes.efectos.join() === "1 moving part" && cutRes.logs.length === 1 && cutRes.logs[0].fill === "panel" && cutRes.fills === 1, JSON.stringify({ cutRes, warns }));
  await ctx.close();
}

async function slideTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.slides);
  // Cut timing: even, and «on the beat» snaps to attacks.
  const cuts = await page.evaluate(() => {
    const curve = new Float32Array(300); // 10 s at 30/s, attacks at 2.2 s, 4.9 s, 7.6 s
    for (const t of [2.2, 4.9, 7.6]) for (let i = 0; i < 6; i++) curve[Math.round(t * 30) + i] = 1 - i * 0.15;
    return { even: WAAS.slides.cuts(4, 10), beat: WAAS.slides.cuts(4, 10, "beat", curve), flat: WAAS.slides.cuts(4, 10, "beat", new Float32Array(300)) };
  });
  check("slides: even cuts, and «on the beat» moves them to the attacks",
    cuts.even.join() === "2.5,5,7.5" && cuts.beat.join() === "2.2,4.9,7.6" && cuts.flat.join() === "2.5,5,7.5", JSON.stringify(cuts));

  await page.evaluate(() => WAAS.ui.show());
  check("slides: the empty panel tells you about slideshows", /several photos/.test(await page.locator("#waas-root section").first().innerText()), "");
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(["face.png", "wide.png", "lr.png"].map((f) => path.join(MEDIA, f)));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "slides", null, { timeout: 30000 });
  await page.waitForTimeout(400);
  const st0 = await page.evaluate(() => ({ n: WAAS.ui._state.visual.slides.length, thumbs: WAAS.ui._root.querySelectorAll(".slth:not(.add)").length, tab: WAAS.ui._state.tab }));
  check("slides: picking three photos makes a slideshow with a strip", st0.n === 3 && st0.thumbs === 3 && st0.tab === "slides", JSON.stringify(st0));
  // Frame photo 2 on its own.
  const before = await page.evaluate(() => WAAS.ui._snapshot().visual.slides.map((x) => x.crop.z));
  await page.getByRole("button", { name: "Photo 2", exact: true }).click();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Crop" }).click();
  await page.getByRole("button", { name: "Fit whole picture" }).click();
  await page.waitForTimeout(300);
  const crops = await page.evaluate(() => WAAS.ui._snapshot().visual.slides.map((x) => x.crop.z));
  check("slides: each photo keeps its own framing", before[1] > 1 && crops[1] === 1 && crops[0] === before[0] && crops[2] === before[2], JSON.stringify({ before, crops }));
  await page.getByRole("button", { name: "Move earlier" }).click();
  await page.waitForTimeout(700);
  const order = await page.evaluate(() => ({ names: WAAS.ui._state.visual.slides.map((x) => x.file.name), sel: WAAS.ui._state.visual.sel, z: WAAS.ui._snapshot().visual.slides.map((x) => x.crop.z) }));
  check("slides: move a photo earlier (its framing goes with it)", order.names.join() === "wide.png,face.png,lr.png" && order.sel === 0 && order.z[0] === 1, JSON.stringify(order));

  // Sound + transition, preview, create.
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Slides" }).click();
  await page.locator("#waas-root .chipb", { hasText: "Slide" }).click();
  await page.waitForTimeout(500);
  const note = await page.locator("#waas-root .pane", { hasText: "Transition" }).innerText();
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const pv = await page.evaluate(() => {
    const c = WAAS.ui._root.querySelector("canvas.slc");
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let filled = 0;
    for (let i = 3; i < d.length; i += 16) if (d[i] > 0) filled++;
    return { shown: c.style.display !== "none", w: c.width, filled };
  });
  check("slides: choosing a transition plays the slideshow in the square", pv.shown && pv.w > 100 && pv.filled > 1000 && /Each photo shows for/.test(note), JSON.stringify(pv) + " " + note.slice(-80));
  await page.locator("#waas-root .crop").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "slides-1-editor.png") });
  await page.getByRole("button", { name: "Preview" }).click(); // pause
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result, null, { timeout: 240000 });
  const res = await page.evaluate(async () => {
    const r = WAAS.ui._state.result;
    const dec = new ImageDecoder({ data: await r.webp.arrayBuffer(), type: "image/webp" });
    await dec.tracks.ready;
    return { tipo: r.info.tipo, frames: dec.tracks.selectedTrack.frameCount, kb: Math.round(r.webp.size / 1000), dur: r.info.duracion };
  });
  check("slides: create makes an animated sticker of the photos", res.tipo === "slides" && res.frames > 3 && res.kb < 1000, JSON.stringify(res));
  await page.waitForFunction(() => WAAS.ui._state.result.libId, null, { timeout: 10000 });
  const files = await page.evaluate(async () => (await WAAS.lib.get(WAAS.ui._state.result.libId)).fileIds.length);
  check("slides: My stickers keeps all the photos and the sound", files === 4, String(files));

  // Remove photos: undo brings one back; down to one photo it is a photo sticker again.
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Slides" }).click();
  await page.getByRole("button", { name: "Remove this photo" }).click();
  await page.waitForTimeout(700);
  const n2 = await page.evaluate(() => WAAS.ui._state.visual.slides.length);
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(700);
  const n3 = await page.evaluate(() => ({ n: WAAS.ui._state.visual.slides.length, names: WAAS.ui._state.visual.slides.map((x) => x.file.name), trans: WAAS.ui._state.slideOpts.trans }));
  check("slides: undo brings a removed photo back in its place", n2 === 2 && n3.n === 3 && n3.names.join() === "wide.png,face.png,lr.png" && n3.trans === "slide", JSON.stringify({ n2, n3 }));
  await page.getByRole("button", { name: "Remove this photo" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Remove this photo" }).click();
  await page.waitForTimeout(500);
  const k = await page.evaluate(() => ({ kind: WAAS.ui._state.visual.kind, link: !!WAAS.ui._root.querySelector(".link") }));
  const linkVis = await page.getByRole("button", { name: /Add more photos for a slideshow/ }).isVisible();
  check("slides: one photo left is a photo sticker, with «add more photos»", k.kind === "image" && linkVis, JSON.stringify(k));
  await page.locator('#waas-root input[accept="image/*"][multiple]').setInputFiles([path.join(MEDIA, "face.png")]);
  await page.waitForFunction(() => WAAS.ui._state.visual.kind === "slides" && WAAS.ui._state.visual.slides.length === 2, null, { timeout: 30000 });
  check("slides: adding a photo to a photo makes a slideshow again", true, "");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.locator("#waas-root .crop").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "slides-2-dark.png") });
  await ctx.close();
}

async function layerTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.renderSound);
  // Mixing: background turned off, a pop at 1 s → silence, then the pop, then silence.
  const mix = await page.evaluate(async () => {
    const get = async (u, n, t) => new File([await (await fetch(u)).blob()], n, { type: t });
    const tone = await get("/media/tone.mp3", "tone.mp3", "audio/mpeg"), pop = await get("/media/pop.wav", "pop.wav", "audio/wav");
    const A = { file: tone, start: 0, srcDur: 2, dur: 2, tfx: null, afx: {} };
    const rms = (pcm, a, b) => { let s = 0; const i0 = Math.round(a * 48000), i1 = Math.round(b * 48000); for (let i = i0; i < i1; i++) s += pcm[i] * pcm[i]; return +Math.sqrt(s / (i1 - i0)).toFixed(4); };
    const plain = await WAAS.renderSound(A);
    const both = await WAAS.renderSound({ ...A, layers: [{ file: pop, at: 1, start: 0.3, len: 0.2, vol: 1 }], bgVol: 0 });
    const loud = await WAAS.renderSound({ ...A, layers: [1, 2, 3].map(() => ({ file: pop, at: 0.5, start: 0.3, len: 0.2, vol: 2 })), bgVol: 1 });
    let peak = 0; for (const x of loud) peak = Math.max(peak, Math.abs(x));
    return { n: [plain.length, both.length], bg: rms(plain, 0.2, 0.8), before: rms(both, 0.1, 0.95), pop: rms(both, 1.02, 1.18), after: rms(both, 1.25, 1.9), peak: +peak.toFixed(3) };
  });
  check("layers: an extra sound plays at its time, the background volume applies, loud mixes are limited",
    mix.n[0] === mix.n[1] && mix.bg > 0.02 && mix.before < 0.001 && mix.pop > 0.1 && mix.after < 0.001 && mix.peak <= 1, JSON.stringify(mix));

  // UI: photo + tone, then an extra sound at the marker.
  // Waits until the undo history has kept the current state.
  const settled = () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 10000 });
  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  const lay = page.locator("#waas-root .lay");
  check("layers: no extra sounds before there is a background sound", await lay.isHidden(), "");
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 3));
  await page.waitForTimeout(400);
  await lay.scrollIntoViewIfNeeded();
  check("layers: the Extra sounds card shows once there is a sound", await lay.isVisible() && /Add short sounds/.test(await lay.innerText()), "");
  const track = page.locator("#waas-root .ltrack");
  const tb = await track.boundingBox();
  await page.mouse.click(tb.x + tb.width * 0.5, tb.y + tb.height / 2);
  await page.waitForTimeout(200);
  const cur = await page.evaluate(() => WAAS.ui._lay.cursor);
  const addTxt = await page.getByRole("button", { name: /Add a sound at/ }).innerText();
  check("layers: tapping the line puts the marker there", Math.abs(cur - 1.5) < 0.1 && addTxt.includes(cur.toFixed(2)), JSON.stringify({ cur, addTxt }));
  await page.getByRole("button", { name: /Add a sound at/ }).click();
  const seg = await page.locator("#waas-root .lay .seg").innerText();
  check("layers: adding offers File, Record and Search", /File/.test(seg) && /Record/.test(seg) && /Search/.test(seg), seg);
  await page.locator("#waas-root .lay").getByRole("button", { name: "Record" }).click();
  const recIn = await page.evaluate(() => !!WAAS.ui._root.querySelector(".lay .rec"));
  check("layers: Record opens the recorder inside Extra sounds", recIn, "");
  await page.locator("#waas-root .lay").getByRole("button", { name: "Cancel" }).click();
  const recBack = await page.evaluate(() => !WAAS.ui._root.querySelector(".lay .rec"));
  check("layers: Cancel puts the recorder back", recBack, "");
  await page.getByRole("button", { name: /Add a sound at/ }).click();
  await page.locator("#waas-root .lay input[type=file]").setInputFiles(path.join(MEDIA, "pop.wav"));
  await page.waitForFunction(() => WAAS.ui._state.layers.length === 1 && !WAAS.ui._lay.adding, null, { timeout: 30000 });
  await settled();
  const l1 = await page.evaluate(() => { const x = WAAS.ui._state.layers[0]; return { at: x.at, start: x.start, len: x.len, name: x.name, clips: WAAS.ui._root.querySelectorAll(".lclip").length, sel: WAAS.ui._lay.sel === x.id, cursor: WAAS.ui._lay.cursor }; });
  check("layers: a file is added at the marker, without its silent start and end",
    Math.abs(l1.at - cur) < 0.011 && Math.abs(l1.start - 0.28) < 0.04 && l1.len > 0.18 && l1.len < 0.35 && l1.clips === 1 && l1.sel && l1.name === "pop", JSON.stringify(l1));
  check("layers: the marker moves to just after it, ready for the next one", Math.abs(l1.cursor - (l1.at + l1.len)) < 0.02, JSON.stringify(l1));
  const selTxt = await page.locator("#waas-root .lay .lsel").last().innerText();
  check("layers: the selected sound shows its start, volume, Hear and Remove", /Starts at/.test(selTxt) && /Volume: 100%/.test(selTxt) && /Hear it/.test(selTxt) && /Remove/.test(selTxt), selTxt);
  await page.screenshot({ path: path.join(OUT, "layers-1.png") });
  const key0 = await page.evaluate(() => WAAS.ui._state.sndKey);
  await page.getByRole("button", { name: "Start this sound later" }).click();
  await settled();
  const at2 = await page.evaluate(() => ({ at: WAAS.ui._state.layers[0].at, key: WAAS.ui._state.sndKey }));
  check("layers: ▶ nudges it later (and the sound changes)", Math.abs(at2.at - l1.at - 0.05) < 0.001 && at2.key !== key0, JSON.stringify(at2));
  // Drag it to the start.
  await page.locator("#waas-root .ltrack").scrollIntoViewIfNeeded();
  const cb = await page.locator("#waas-root .lclip").boundingBox();
  await page.mouse.move(cb.x + 4, cb.y + cb.height / 2);
  await page.mouse.down();
  await page.mouse.move(cb.x - tb.width * 0.25, cb.y + cb.height / 2, { steps: 5 });
  await page.mouse.move(tb.x - 30, cb.y + cb.height / 2, { steps: 5 });
  await page.mouse.up();
  await settled();
  const at3 = await page.evaluate(() => WAAS.ui._state.layers[0].at);
  check("layers: dragging a sound moves it (stops at the start)", at3 === 0, String(at3));
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(700);
  const at4 = await page.evaluate(() => WAAS.ui._state.layers.map((x) => x.at));
  check("layers: undo puts it back where it was", at4.length === 1 && Math.abs(at4[0] - at2.at) < 0.001, JSON.stringify(at4));
  // Volume, background volume.
  await page.evaluate(() => { const r = WAAS.ui._root.querySelector(".lay .lsel input[type=range]"); r.value = "150"; r.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.waitForTimeout(200);
  const bgTxt = await lay.innerText();
  const vol = await page.evaluate(() => WAAS.ui._state.layers[0].vol);
  check("layers: volume per sound, and a background volume once there are extra sounds", vol === 1.5 && /Background volume: 100%/.test(bgTxt), JSON.stringify({ vol }));
  // A second sound that overlaps goes on a second row.
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(() => { WAAS.ui._lay.cursor = WAAS.ui._state.layers[0].at + 0.05; });
  await page.getByRole("button", { name: /Add a sound at/ }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#waas-root .lay").getByRole("button", { name: "File", exact: true }).click();
  await (await chooser).setFiles(path.join(MEDIA, "pop.wav"));
  await page.waitForFunction(() => WAAS.ui._state.layers.length === 2, null, { timeout: 30000 });
  await settled();
  const tops = await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".lclip")].map((e) => e.style.top));
  check("layers: overlapping sounds go on separate rows", tops.length === 2 && tops[0] !== tops[1], JSON.stringify(tops));
  // Remove, then undo.
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await settled();
  const n1 = await page.evaluate(() => WAAS.ui._state.layers.length);
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(700);
  const n2 = await page.evaluate(() => WAAS.ui._state.layers.length);
  check("layers: remove, and undo brings it back", n1 === 1 && n2 === 2, JSON.stringify({ n1, n2 }));
  // A shorter background leaves a sound past the end: say so.
  await page.evaluate(() => { WAAS.ui._state.layers[1].at = 2.9; WAAS.ui._aTrim.setRange(0, 2); });
  await page.waitForTimeout(500);
  const outTxt = await page.locator("#waas-root .lay").innerText();
  check("layers: a sound after the end is flagged", /won't be heard/.test(outTxt), outTxt.slice(0, 300));
  await page.evaluate(() => { WAAS.ui._state.layers[1].at = 1.2; WAAS.ui._aTrim.setRange(0, 3); });
  await page.waitForTimeout(500);
  // Preview playback shows a playhead on the timeline.
  await page.locator("#waas-root .fxbar .playfab").first().click();
  await page.waitForTimeout(900);
  const head = await page.evaluate(() => { const e = WAAS.ui._root.querySelector(".lplay"); return { shown: e.style.display !== "none", left: e.style.left }; });
  check("layers: playing the sound shows where it is on the timeline", head.shown && parseFloat(head.left) > 0, JSON.stringify(head));
  await page.locator("#waas-root .fxbar .playfab").first().click();
  await page.screenshot({ path: path.join(OUT, "layers-2.png") });
  // Create: the sticker's sound has the extra sounds; My stickers keeps their files for editing again.
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const lib = await page.evaluate(async () => { const r = await WAAS.lib.get(WAAS.ui._state.result.libId); return { files: r.fileIds.length, layers: r.project.layers.length }; });
  check("layers: create works and My stickers keeps the extra sounds", lib.files === 4 && lib.layers === 2, JSON.stringify(lib));
  await page.emulateMedia({ colorScheme: "dark" });
  await lay.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "layers-3-dark.png") });
  await ctx.close();
}

async function remixTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  // WhatsApp's media server: serves the encrypted sticker sound the test puts in window.__enc.
  let enc = null, hits = 0;
  await page.route("https://mmg.whatsapp.net/**", (route) => { hits++; route.fulfill({ status: 200, body: enc, headers: { "access-control-allow-origin": "*", "content-type": "application/octet-stream" } }); });
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.wa && WAAS.wa._decryptMedia);
  const crypt = await page.evaluate(async () => {
    const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const plain = crypto.getRandomValues(new Uint8Array(5000));
    const e = await WAAS.wa._encryptMedia(plain, key, "audio");
    const back = await WAAS.wa._decryptMedia(e, key, "audio");
    e[100] ^= 1;
    let bad = "";
    try { await WAAS.wa._decryptMedia(e, key, "audio"); } catch (x) { bad = x.message; }
    return { same: back.length === plain.length && back.every((v, i) => v === plain[i]), bad };
  });
  check("remix: WhatsApp media decryption round-trips and rejects a damaged file", crypt.same && /does not match/.test(crypt.bad), JSON.stringify(crypt));

  // A sticker made here stands in for one someone sent.
  await page.evaluate(() => { WAAS.ui.show(); });
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "anim.gif"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "gif", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 2.5));
  await page.waitForTimeout(300);
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const encArr = await page.evaluate(async () => {
    const r = WAAS.ui._state.result;
    const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const e = await WAAS.wa._encryptMedia(new Uint8Array(await r.ogg.arrayBuffer()), key, "audio");
    const msg = (id, sound) => ({
      id: { _serialized: id, fromMe: false }, type: "sticker", t: Math.floor(Date.now() / 1000) - 60, isAnimated: true,
      mediaData: { mediaBlob: { forceToBlob: async () => r.webp } },
      stickerAudio: sound ? { directPath: "/v/t62.7114-24/sound.enc?ccb=11", mediaKey: key, duration: 3 } : undefined,
    });
    const msgs = [{ id: { _serialized: "t1" }, type: "chat" }, msg("s1", false), msg("s2", true)];
    window.__chat = { formattedTitle: "Test chat", msgs: { getModelsArray: () => msgs } };
    WAAS.waReady = true;
    WAAS.wa.getActiveChat = () => window.__chat;
    return Array.from(e);
  });
  enc = Buffer.from(encArr);
  // Change the editor, so we can check that undo brings it back after a remix.
  await page.evaluate(() => WAAS.ui._setFx({ filter: "sepia" }));
  await page.waitForTimeout(700);

  await page.getByRole("button", { name: "My stickers" }).click();
  await page.locator("#waas-root .ltabs").getByRole("button", { name: "In this chat" }).click();
  await page.waitForFunction(() => WAAS.ui._root.querySelectorAll(".lib .ltile img").length === 2, null, { timeout: 30000 });
  const grid = await page.evaluate(() => ({ title: WAAS.ui._root.querySelector("h1").textContent, badges: WAAS.ui._root.querySelectorAll(".lib .ltile .snd").length, head: WAAS.ui._root.querySelector(".lib .lhead").textContent }));
  check("remix: «In this chat» lists the chat's stickers, newest first, sound ones marked", grid.title === "Stickers in this chat" && grid.badges === 1 && /2 stickers in «Test chat» · 1 with sound/.test(grid.head), JSON.stringify(grid));
  await page.screenshot({ path: path.join(OUT, "remix-1-chat.png") });
  await page.locator("#waas-root .lib .ltile").first().click();
  await page.waitForFunction(() => { const b = [...WAAS.ui._root.querySelectorAll(".lib .big")].find((x) => x.textContent === "Remix it"); return b && !b.disabled; }, null, { timeout: 30000 });
  const det = await page.locator("#waas-root .lib").innerText();
  check("remix: a sound sticker's page downloads its sound (decrypted here)", /Sound sticker · 3\.00 s · Received/.test(det) && hits === 1, det.slice(0, 160) + " hits=" + hits);
  await page.screenshot({ path: path.join(OUT, "remix-2-detail.png") });
  await page.getByRole("button", { name: "Remix it" }).click();
  await page.waitForFunction(() => !WAAS.ui._lib.open && WAAS.ui._state.audioFile && /^remix-/.test(WAAS.ui._state.audioFile.name) && WAAS.ui._state.visual && /^remix-/.test(WAAS.ui._state.visual.file.name), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  const ed = await page.evaluate(() => ({ kind: WAAS.ui._state.visual.kind, filter: WAAS.ui._state.fx.filter, len: +WAAS.ui._aTrim.len.toFixed(2), dur: +WAAS.ui._aTrim.dur.toFixed(2), mode: WAAS.ui._state.audioMode }));
  check("remix: «Remix it» opens its picture and its whole sound, without effects", ed.kind === "gif" && ed.filter === "none" && ed.mode === "file" && Math.abs(ed.len - ed.dur) < 0.02 && ed.dur > 2, JSON.stringify(ed));
  await page.evaluate(() => { window.__prev = WAAS.ui._state.result; });
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result !== window.__prev && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const n = await page.evaluate(async () => (await WAAS.lib.list()).length);
  check("remix: the remix can be created and is kept as a new sticker", n === 2, String(n));
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(900);
  const back = await page.evaluate(() => ({ filter: WAAS.ui._state.fx.filter, name: WAAS.ui._state.visual.file.name }));
  check("remix: undo brings back what you had before", back.filter === "sepia" && back.name === "anim.gif", JSON.stringify(back));
  // Plain sticker: no sound to download.
  await page.getByRole("button", { name: "My stickers" }).click();
  await page.locator("#waas-root .ltabs").getByRole("button", { name: "In this chat" }).click();
  await page.waitForSelector("#waas-root .lib .ltile img");
  await page.locator("#waas-root .lib .ltile").nth(1).click();
  await page.waitForFunction(() => { const b = [...WAAS.ui._root.querySelectorAll(".lib .big")].find((x) => x.textContent === "Remix it"); return b && !b.disabled; }, null, { timeout: 30000 });
  const det2 = await page.locator("#waas-root .lib").innerText();
  check("remix: a sticker without sound says so (and can be given one)", /without sound/.test(det2) && /give it one/.test(det2) && hits === 1, det2.slice(0, 200));
  // No chat open.
  await page.evaluate(() => { WAAS.wa.getActiveChat = () => null; WAAS.ui.back(); });
  await page.locator("#waas-root .ltabs").getByRole("button", { name: "Mine" }).click();
  await page.locator("#waas-root .ltabs").getByRole("button", { name: "In this chat" }).click();
  const none = await page.locator("#waas-root .lib").innerText();
  check("remix: with no chat open it explains what to do", /No chat is open/.test(none), none.slice(0, 120));
  await ctx.close();
}

async function cutoutTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.fx.renderEdge);
  const settled = () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 10000 });
  const toast = () => page.evaluate(() => WAAS.ui._root.querySelector(".toast").textContent);
  const vis = () => page.evaluate(() => { const v = WAAS.ui._state.visual, e = v.edge; return { name: v.file.name, w: v.info.width, h: v.info.height, alpha: v.alpha, isBase: !!e && v.file === e.base, edge: e && { outline: e.outline, shadow: e.shadow, orig: e.orig && e.orig.name, base: e.base.name }, crop: WAAS.ui._state.crop }; });
  // Pixels of the current picture: centre, a corner, white outline pixels and soft dark (shadow) ones.
  const pix = () => page.evaluate(async () => {
    const b = await createImageBitmap(WAAS.ui._state.visual.file);
    const c = new OffscreenCanvas(b.width, b.height), x = c.getContext("2d"); x.drawImage(b, 0, 0);
    const d = x.getImageData(0, 0, b.width, b.height).data;
    let white = 0, shade = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245 && d[i + 3] > 250) white++;
      if (d[i + 3] > 10 && d[i + 3] < 140 && d[i] < 40 && d[i + 1] < 40 && d[i + 2] < 40) shade++;
    }
    const at = (px, py) => Array.from(x.getImageData(Math.round(px), Math.round(py), 1, 1).data);
    return { w: b.width, h: b.height, centre: at(b.width / 2, b.height / 2), corner: at(1, 1), white: +(white / (b.width * b.height)).toFixed(3), shade: +(shade / (b.width * b.height)).toFixed(3) };
  });

  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "wide.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 2));
  await settled();
  const tab = page.locator("#waas-root .tabs").getByRole("button", { name: "Cut out" });
  await tab.click();
  const pane0 = await page.locator("#waas-root .pane:visible").first().innerText();
  check("cut-out: a photo has a «Cut out» tab offering to remove the background", /Remove the background/.test(pane0) && /not uploaded/.test(pane0) && !/White outline/.test(pane0), pane0);
  await page.screenshot({ path: path.join(OUT, "cutout-1-tab.png") });

  await page.getByRole("button", { name: /Remove the background/ }).click();
  await page.waitForFunction(() => { const v = WAAS.ui._state.visual; return v.edge && v.edge.orig && !WAAS.ui._root.querySelector(".big").disabled; }, null, { timeout: 30000 });
  await settled();
  const v1 = await vis(), p1 = await pix(), t1 = await toast();
  const calls = await page.evaluate(() => __bridgeCalls.filter((c) => c[0] === "cutout").length);
  check("cut-out: the photo goes to the app once and comes back cut out, framed whole", calls === 1 && /\(cut out\)\.png$/.test(v1.name) && v1.edge.orig === "wide.png" && v1.crop.z === 1 && /Background removed/.test(t1), JSON.stringify({ v1, t1, calls }));
  check("cut-out: trimmed to the subject, with a white outline and a shadow by default",
    v1.edge.outline === "thin" && v1.edge.shadow && p1.w < 560 && p1.h < 330 && p1.corner[3] === 0 && p1.centre[3] === 255 && p1.centre[2] > 150 && p1.white > 0.03 && p1.shade > 0.005, JSON.stringify(p1));
  const pane1 = await page.locator("#waas-root .pane:visible").first().innerText();
  check("cut-out: then the tab shows outline, shadow and «Back to the original»", /White outline/.test(pane1) && /Shadow/.test(pane1) && /Back to the original photo/.test(pane1) && !/Remove the background/.test(pane1), pane1);
  await page.screenshot({ path: path.join(OUT, "cutout-2-done.png") });

  await page.locator("#waas-root .pane:visible").first().getByRole("button", { name: "Thick" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.edge.outline === "thick" && !WAAS.ui._root.querySelector(".big").disabled, null, { timeout: 30000 });
  await settled();
  const p2 = await pix();
  check("cut-out: «Thick» makes a wider outline", p2.w > p1.w + 10 && p2.white > p1.white, JSON.stringify({ p1: [p1.w, p1.white], p2: [p2.w, p2.white] }));
  await page.locator("#waas-root .pane:visible").first().getByRole("button", { name: "None" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.edge.outline === "none" && !WAAS.ui._root.querySelector(".big").disabled, null, { timeout: 30000 });
  await settled();
  await page.locator("#waas-root .pane:visible").first().getByRole("button", { name: "Shadow" }).click();
  await page.waitForFunction(() => { const e = WAAS.ui._state.visual.edge; return e.outline === "none" && !e.shadow && !WAAS.ui._root.querySelector(".big").disabled; }, null, { timeout: 30000 });
  await settled();
  const v3 = await vis(), p3 = await pix();
  check("cut-out: no outline and no shadow is the bare cut-out", v3.isBase && p3.white < 0.002 && p3.shade < 0.002, JSON.stringify({ v3, p3 }));
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual?.edge?.shadow && !WAAS.ui._history.restoring, null, { timeout: 30000 });
  const v4 = await vis(), t4 = await toast();
  check("cut-out: undo brings the shadow back", v4.edge.outline === "none" && v4.edge.shadow && /Undone: outline and shadow/.test(t4), JSON.stringify({ v4, t4 }));
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual?.edge?.outline === "thick" && !WAAS.ui._history.restoring, null, { timeout: 30000 });
  check("cut-out: and the thick outline", (await pix()).w === p2.w, "");

  // The sticker: transparent around the cut-out.
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const st = await page.evaluate(async () => {
    const r = WAAS.ui._state.result;
    const b = await createImageBitmap(r.webp);
    const c = new OffscreenCanvas(b.width, b.height), x = c.getContext("2d"); x.drawImage(b, 0, 0);
    const at = (px, py) => Array.from(x.getImageData(px, py, 1, 1).data);
    const rec = await WAAS.lib.get(r.libId);
    return { corner: at(3, 3), centre: at(b.width >> 1, b.height >> 1), files: rec.fileIds.length, edge: rec.project.visual.edge };
  });
  check("cut-out: the sticker is see-through around it, and My stickers keeps the photo and the cut-out",
    st.corner[3] === 0 && st.centre[3] === 255 && st.files === 4 && st.edge && st.edge.outline === "thick", JSON.stringify(st));

  await page.getByRole("button", { name: /Back to the original photo/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.file.name === "wide.png" && !WAAS.ui._state.visual.edge, null, { timeout: 30000 });
  await settled();
  const pane5 = await page.locator("#waas-root .pane:visible").first().innerText();
  check("cut-out: «Back to the original photo» puts the photo back", /Remove the background/.test(pane5), pane5.slice(0, 80));
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(() => { const e = WAAS.ui._state.visual?.edge; return e && e.outline === "thick" && !WAAS.ui._history.restoring; }, null, { timeout: 30000 });
  check("cut-out: undo goes back to the cut-out", /Undone: cut-out/.test(await toast()), await toast());
  await page.getByRole("button", { name: /Back to the original photo/ }).click();
  await page.waitForFunction(() => !WAAS.ui._state.visual.edge, null, { timeout: 30000 });

  // Problems are explained in the tab and change nothing.
  await page.evaluate(() => { window.__cutFail = "The background remover is still being downloaded by Google Play services. Try again in a minute."; });
  await page.getByRole("button", { name: /Remove the background/ }).click();
  await page.waitForFunction(() => /Could not remove/.test(WAAS.ui._root.querySelector(".pane .muted.err")?.textContent || ""), null, { timeout: 30000 });
  const err = await page.evaluate(() => ({ msg: WAAS.ui._root.querySelector(".pane .muted.err").textContent, name: WAAS.ui._state.visual.file.name }));
  check("cut-out: an error is shown in the tab and the photo stays", /still being downloaded/.test(err.msg) && err.name === "wide.png", JSON.stringify(err));
  await page.evaluate(() => { window.__cutFail = null; window.__cutEmpty = true; });
  await page.getByRole("button", { name: /Remove the background/ }).click();
  await page.waitForFunction(() => /Nothing stands out/.test(WAAS.ui._root.querySelector(".pane .muted.err")?.textContent || ""), null, { timeout: 30000 });
  check("cut-out: a photo with nothing in front says so", (await vis()).name === "wide.png", "");
  await page.evaluate(() => { window.__cutEmpty = false; });

  // A picture that is already see-through: outline and shadow straight away.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual?.file.name === "face.png" && WAAS.ui._state.visual.alpha, null, { timeout: 30000 });
  await tab.click();
  const pane6 = await page.locator("#waas-root .pane:visible").first().innerText();
  check("cut-out: a see-through picture gets outline and shadow without cutting", /already has a see-through background/.test(pane6) && /White outline/.test(pane6) && !/Remove the background/.test(pane6) && !/Back to the original/.test(pane6), pane6);
  await page.locator("#waas-root .pane:visible").first().getByRole("button", { name: "Thin" }).click();
  await page.waitForFunction(() => { const v = WAAS.ui._state.visual; return v.edge && v.edge.outline === "thin" && v.file !== v.edge.base; }, null, { timeout: 30000 });
  const p7 = await pix();
  await page.locator("#waas-root .pane:visible").first().getByRole("button", { name: "None" }).click();
  await page.waitForFunction(() => !WAAS.ui._state.visual.edge && WAAS.ui._state.visual.file.name === "face.png", null, { timeout: 30000 });
  check("cut-out: outline on a see-through picture, and «None» gives the picture back", p7.white > 0.02 && p7.w > 800, JSON.stringify(p7));
  await page.screenshot({ path: path.join(OUT, "cutout-3-png.png") });

  // Without the app's background remover, an ordinary photo has no «Cut out» tab.
  await page.evaluate(() => { delete window.WAASAndroid.cutout; });
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "lr.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual?.file.name === "lr.png", null, { timeout: 30000 });
  await page.waitForTimeout(200);
  check("cut-out: no tab when it cannot be used", await tab.isHidden(), "");
  await ctx.close();
}

// Sounds from YouTube: search or paste a link, listen at any moment, use the section around it.
async function youtubeTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { errors.push(e.message); console.log("pageerror:", e.message); });
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1&wa=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.youtube);
  const links = await page.evaluate(() => ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtu.be/dQw4w9WgXcQ?si=abc&t=43", "https://m.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ&t=1m5s", "https://youtube.com/shorts/dQw4w9WgXcQ?feature=share", "Look: https://youtu.be/dQw4w9WgXcQ", "bruh", "https://example.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/short"].map((x) => { const l = WAAS.youtube.link(x); return l ? l.id + "@" + l.t : null; }));
  check("youtube: understands every kind of link, with its moment", links.join() === "dQw4w9WgXcQ@0,dQw4w9WgXcQ@43,dQw4w9WgXcQ@65,dQw4w9WgXcQ@0,dQw4w9WgXcQ@0,,,", links.join());
  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "wide.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual, null, { timeout: 30000 });
  await page.getByRole("button", { name: "Search", exact: true }).first().click();
  const box = page.locator("#waas-root input[type=search]").first();
  const yt = (fn, arg) => page.evaluate(`(${fn})(WAAS.ui._yt, ${JSON.stringify(arg ?? null)})`);
  // (Not waitForFunction: with WhatsApp's page rules it can't take a function put together here.)
  const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (!(await yt(fn))) { if (Date.now() - t0 > ms) throw new Error("waited too long for " + fn + ": " + JSON.stringify(await yt((y) => ({ t: y.audio.currentTime, err: y.YT.err, n: y.YT.items.length, want: y.YT.want })))); await page.waitForTimeout(50); } };
  const big = page.locator("#waas-root .ytp .big");
  // The note (Hz) of the sound chosen, d seconds into the clip.
  const note = (d) => page.evaluate(async (d) => {
    const b = await WAAS._internals.decodeAudioFile(WAAS.ui._state.audioFile), x = b.getChannelData(0), s0 = Math.round((WAAS.ui._aTrim.start + d) * b.sampleRate), n = Math.round(b.sampleRate / 2);
    let up = 0; for (let i = s0 + 1; i < s0 + n; i++) if (x[i - 1] < 0 && x[i] >= 0) up++;
    return up * 2;
  }, d);

  await page.locator("#waas-root .seg button", { hasText: "YouTube" }).click();
  check("youtube: the search says what it takes", await box.getAttribute("placeholder") === "Search YouTube, or paste a link", "");
  await box.fill("boom"); await box.press("Enter");
  await until((y) => y.YT.items.length === 3);
  const list = await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".ytlist .res")].map((r) => r.querySelector(".t").textContent + "|" + r.querySelector("small").textContent + "|" + r.querySelector(".badge").textContent));
  check("youtube: results with title, channel and length; live videos are left out", list.join() === "boom one|Channel|1:30,Not available|Channel|0:10,Two|Channel|1:02:03", list.join());
  await page.locator("#waas-root button", { hasText: "More results" }).locator("visible=true").click();
  await until((y) => y.YT.items.length === 4);
  check("youtube: «More results» adds the next page", await page.locator("#waas-root .ytlist").getByText("Another page").isVisible(), "");

  // Tap a video: it opens in place and plays.
  await page.locator("#waas-root .ytopen").first().click();
  await until((y) => y.YT.pos > 1.1);
  check("youtube: tapping a video plays it right there", await yt((y) => y.YT.want && !y.audio.paused) && /^Use from 0:0/.test(await big.textContent()), await big.textContent());
  const client = await page.evaluate(() => __bridgeCalls.filter((c) => c[0] === "youtube" && c[1] === "player").map((c) => [c[2].videoId, c[3]["X-Goog-Visitor-Id"]]));
  check("youtube: asks for the sound once, and never for the whole file", client.length === 1 && client[0][0] === "tonesvideo1" && client[0][1] === "V1" && await page.evaluate(() => __bridgeCalls.filter((c) => c[0] === "youtubeBytes").length < 6 && __bridgeCalls.every((c) => c[0] !== "youtubeBytes" || !/dub/.test(c[1]))), JSON.stringify(client));
  await page.screenshot({ path: path.join(OUT, "youtube-1-playing.png") });
  await yt((y) => y.seek(52));
  await until((y) => y.audio.currentTime > 52.4);
  await page.locator("#waas-root .ytp .play").click();
  check("youtube: jump to any moment, and pause", await yt((y) => y.audio.paused && !y.YT.want), "");
  await yt((y) => y.seek(52));
  check("youtube: the button says from when", await big.textContent() === "Use from 0:52", await big.textContent());
  await big.click();
  await page.waitForFunction(() => WAAS.ui._state.audioFile && !WAAS.ui._yt.YT.taking, null, { timeout: 30000 });
  const u = await page.evaluate(() => ({ name: WAAS.ui._state.audioFile.name, a: WAAS.ui._aTrim.start, len: WAAS.ui._aTrim.len, dur: WAAS.ui._aTrim.dur }));
  const n0 = await note(0.2), n1 = await note(3.2);
  check("youtube: the section starts at that very moment, with room to move it", Math.abs(u.a - 15) < 0.05 && Math.abs(u.len - 10) < 0.05 && Math.abs(u.dur - 53) < 0.3 && u.name === "Tones a test.ogg" && Math.abs(n0 - 1300) < 15 && Math.abs(n1 - 1400) < 15, JSON.stringify({ ...u, n0, n1 }));
  await page.waitForFunction(() => { const r = WAAS.ui._root.querySelector(".track.audio").getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }, null, { timeout: 5000 });
  check("youtube: and the trimmer comes into view, saying what to do", /Choose the exact part/.test(await page.evaluate(() => WAAS.ui._root.querySelector(".toast").textContent)), "");
  await page.screenshot({ path: path.join(OUT, "youtube-2-used.png") });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(18, 20));

  // The sticker, and My stickers.
  const settled = () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 15000 });
  await settled();
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const st = await page.evaluate(async () => {
    const r = WAAS.ui._state.result, b = await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(await r.ogg.arrayBuffer()), x = b.getChannelData(0);
    let up = 0; for (let i = 24001; i < 72000; i++) if (x[i - 1] < 0 && x[i] >= 0) up++;
    const rec = await WAAS.lib.get(r.libId);
    return { dur: b.duration, hz: up, files: rec.fileIds.length };
  });
  check("youtube: the sticker has exactly the part chosen", Math.abs(st.dur - 2) < 0.1 && Math.abs(st.hz - 1400) < 15, JSON.stringify(st));
  await page.reload();
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.lib);
  await page.evaluate(() => WAAS.ui.show());
  await page.locator("#waas-root header").getByRole("button", { name: "My stickers" }).click();
  await page.locator("#waas-root .ltile").first().click();
  await page.getByRole("button", { name: "Edit again" }).click();
  await page.waitForFunction(() => WAAS.ui._state.audioFile && !WAAS.ui._history.restoring, null, { timeout: 30000 });
  await settled();
  check("youtube: «Edit again» brings the section back without asking YouTube", Math.abs(await page.evaluate(() => WAAS.ui._aTrim.start) - 18) < 0.05 && await page.evaluate(() => !__bridgeCalls.some((c) => c[0] === "youtubeBytes")), "");

  // Pasting a link opens it by itself, at its moment. An old link to the sound is renewed.
  await page.evaluate(() => { window.__ytExpired = 1; });
  await box.fill("https://youtu.be/tonesvideo9?t=31");
  await until((y) => y.audio.currentTime > 31.3);
  check("youtube: a pasted link plays from its moment, without pressing Search", await page.locator("#waas-root .ytlist .t").textContent() === "Tones / a test" && await page.evaluate(() => __bridgeCalls.filter((c) => c[0] === "youtube" && c[1] === "player").length) === 2, "");
  await page.evaluate(() => WAAS.ui.hide());
  await page.waitForTimeout(100);
  check("youtube: closing the panel stops it", await yt((y) => y.audio.paused), "");
  await page.evaluate(() => WAAS.ui.show());
  await page.locator("#waas-root .srcseg").getByRole("button", { name: "File" }).click();
  await page.locator("#waas-root .srcseg").getByRole("button", { name: "Search" }).click();
  await page.locator("#waas-root .ytp .play").click();
  await until((y) => !y.audio.paused);
  await page.locator("#waas-root .srcseg").getByRole("button", { name: "File" }).click();
  check("youtube: another sound source stops it too", await yt((y) => y.audio.paused), "");
  await page.locator("#waas-root .srcseg").getByRole("button", { name: "Search" }).click();

  // As an extra sound: just that much of it.
  await page.evaluate(() => { WAAS.ui._yt.seek(61); });
  await page.getByRole("button", { name: /^Add a sound/ }).first().click();
  await page.locator("#waas-root").getByRole("button", { name: "Search", exact: true }).locator("visible=true").nth(1).click().catch(() => {});
  await page.waitForFunction(() => WAAS.ui._lay.adding === "search", null, { timeout: 5000 });
  await page.locator("#waas-root .ytp .seg button", { hasText: /^2 s$/ }).click();
  await big.click();
  await page.waitForFunction(() => WAAS.ui._state.layers.length === 1, null, { timeout: 30000 });
  const ly = await page.evaluate(() => ({ len: WAAS.ui._state.layers[0].len, name: WAAS.ui._state.layers[0].name }));
  check("youtube: as an extra sound, exactly the length chosen", Math.abs(ly.len - 2) < 0.1, JSON.stringify(ly));

  // What can go wrong is explained.
  await box.fill("refused"); await box.press("Enter");
  await until((y) => y.YT.items.length === 3);
  await page.locator("#waas-root .ytopen").nth(1).click();
  await until((y) => !!y.YT.err);
  check("youtube: a refused video says so and what to try", /Try another one/.test(await page.locator("#waas-root .ytp .err").textContent()) && await big.isDisabled(), "");
  await page.locator("#waas-root .ytlist .use").first().click();
  await page.waitForFunction(() => WAAS.ui._state.audioFile && WAAS.ui._aTrim.start === 0 && !WAAS.ui._yt.YT.taking, null, { timeout: 30000 });
  check("youtube: «Use» on a result takes it from the start in one tap", Math.abs(await note(0.2) - 300) < 15, "");
  await box.fill("zzz"); await box.press("Enter");
  await page.getByText("Nothing found for «zzz»").waitFor({ timeout: 5000 });
  await page.evaluate(() => { window.__ytDown = true; });
  await box.fill("down"); await box.press("Enter");
  await page.getByText(/YouTube didn't answer \(error 500\)/).waitFor({ timeout: 5000 });
  check("youtube: nothing found, and YouTube not answering, are told apart", true, "");
  await page.locator("#waas-root .seg button", { hasText: "Meme sounds" }).click();
  await page.waitForFunction(() => WAAS.ui._root.querySelectorAll(".results:not(.ytlist) .res").length === 3, null, { timeout: 5000 });
  check("youtube: meme sounds are one tap away, with the same search", await page.getByText(/results for «down»/).isVisible(), "");
  check("youtube: no errors", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// Adjusting a photo's cut-out: take a person out, keep only one, bring back, brush; one undo step; My stickers.
async function cutAdjustSetup(browser, base, media) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { errors.push(e.message); console.log("pageerror:", e.message); });
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1&wa=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.cutedit);
  await page.evaluate(() => { window.__cutBg = [150, 200, 240]; WAAS.ui.show(); });
  const T = {
    ctx, page, errors,
    settled: () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 15000 }),
    toast: () => page.evaluate(() => WAAS.ui._root.querySelector(".toast").textContent),
    pane: () => page.locator("#waas-root .pane:visible").first(),
    finger: (steps) => page.evaluate(async (steps) => {
      const el = WAAS.ui._root.querySelector(".crop"), r = el.getBoundingClientRect();
      for (const [type, id, x, y] of steps) {
        el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + x * r.width, clientY: r.top + y * r.height, bubbles: true, composed: true, pointerType: "touch", isPrimary: id === 1 }));
        await new Promise((res) => setTimeout(res, 15));
      }
    }, steps),
    // Is this spot of the photo (in its own pixels, 800×600) in the cut-out being adjusted?
    on: (x, y) => page.evaluate(([x, y]) => { const C = WAAS.ui._parts.CE; return C.mask[Math.floor((y / 600) * C.h) * C.w + Math.floor((x / 800) * C.w)] > 127; }, [x, y]),
    // How much of the current picture is each shirt's colour (red, blue).
    shirts: (blob = "WAAS.ui._state.visual.file") => page.evaluate(async (what) => {
      const b = await createImageBitmap((0, eval)(what)), c = new OffscreenCanvas(b.width, b.height), x = c.getContext("2d"); x.drawImage(b, 0, 0);
      const d = x.getImageData(0, 0, b.width, b.height).data;
      let red = 0, blue = 0, sky = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { if (d[i] > 160 && d[i + 1] < 90 && d[i + 2] < 100) red++; if (d[i] < 90 && d[i + 1] < 100 && d[i + 2] > 160) blue++; if (Math.abs(d[i] - 150) < 12 && Math.abs(d[i + 1] - 200) < 12 && Math.abs(d[i + 2] - 240) < 12) sky++; }
      const n = b.width * b.height; return { red: +(red / n).toFixed(3), blue: +(blue / n).toFixed(3), sky: +(sky / n).toFixed(3), w: b.width, h: b.height };
    }, blob),
    ready: () => page.waitForFunction(() => { const C = WAAS.ui._parts.CE; return !WAAS.ui._root.querySelector("#create").disabled && (!C.on || !C.closing); }, null, { timeout: 30000 }),
  };
  // Photo pixels → the square (0..1), the whole photo showing.
  T.at = (x, y) => [x / 800, (y + 100) / 800];
  T.tap = (x, y) => { const p = T.at(x, y); return T.finger([["pointerdown", 1, ...p], ["pointerup", 1, ...p]]); };
  T.open = async () => { await T.pane().getByRole("button", { name: "Take out or bring back parts" }).click(); await page.waitForFunction(() => WAAS.ui._parts.CE.on); await T.ready(); };
  T.done = async () => { await page.locator("#waas-root .pdone").click(); await page.waitForFunction(() => !WAAS.ui._parts.CE.on, null, { timeout: 30000 }); await T.settled(); };
  T.undo = () => page.locator("#waas-root header").getByRole("button", { name: "Undo" });
  T.redo = () => page.locator("#waas-root header").getByRole("button", { name: "Redo" });
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, media));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 2));
  await page.locator("#waas-root .tabs").getByRole("button", { name: "Cut out" }).click();
  await page.getByRole("button", { name: /Remove the background/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.edge && WAAS.ui._state.visual.edge.orig && !WAAS.ui._root.querySelector("#create").disabled, null, { timeout: 30000 });
  await T.settled();
  return T;
}

async function cutAdjustTests(browser, base) {
  const T = await cutAdjustSetup(browser, base, "two.png"), { page } = T;
  const s0 = await T.shirts();
  check("adjust: the automatic cut-out has both people, and the tab offers to adjust it", s0.red > 0.05 && s0.blue > 0.05 && /Take out or bring back parts/.test(await T.pane().innerText()), JSON.stringify(s0));
  // A moving part on the person who stays: it must stay on them.
  const spot = () => page.evaluate(() => { // where the part is, in the original photo's pixels
    const v = WAAS.ui._state.visual, e = v.edge, p = WAAS.ui._state.parts[0], er = WAAS.fx.edgeRect(e.bw, e.bh, e.outline, e.shadow), L = Math.max(v.info.width, v.info.height);
    const ix = 0.5 + ((p.x - 0.5) * L) / v.info.width, iy = 0.5 + ((p.y - 0.5) * L) / v.info.height;
    return [(e.box.x + (er.x + ix * er.w) * e.box.w) * 800, (e.box.y + (er.y + iy * er.h) * e.box.h) * 600].map(Math.round);
  });
  await page.evaluate(() => { const B = WAAS.ui._root.querySelector(".crop").clientWidth; WAAS.ui._parts.addAt(B * 0.75, B * 0.5); });
  await page.locator("#waas-root .tabs").getByRole("button", { name: "Cut out" }).click();
  await T.settled();
  const p0 = await spot();

  await T.open();
  await page.screenshot({ path: path.join(OUT, "adjust-1-open.png") });
  const pane1 = await T.pane().innerText();
  check("adjust: it opens with tap tools, the brush and what to do, and hides the rest", /Take out/.test(pane1) && /Keep only/.test(pane1) && /Bring back/.test(pane1) && /Erase/.test(pane1) && /Restore/.test(pane1) && /tap the one you don't want/.test(pane1) && !/White outline/.test(pane1), pane1);
  await T.tap(220, 320);
  check("adjust: tapping one of two people takes out exactly them (no download needed)",
    !(await T.on(220, 320)) && !(await T.on(220, 150)) && !(await T.on(195, 560)) && (await T.on(580, 320)) && (await T.on(580, 150)) && (await T.on(555, 560)), "");
  await page.screenshot({ path: path.join(OUT, "adjust-2-one.png") });
  await T.tap(220, 320);
  check("adjust: tapping what is already out says so", /already out/.test(await T.toast()), await T.toast());
  await T.undo().click();
  check("adjust: the undo arrow takes back the last tap", (await T.on(220, 320)) && await T.undo().isDisabled(), "");
  await T.redo().click();
  check("adjust: and redo repeats it", !(await T.on(220, 320)), "");
  await T.pane().getByRole("button", { name: "Bring back" }).click();
  await T.tap(220, 320);
  check("adjust: «Bring back» returns a person whole", (await T.on(220, 320)) && (await T.on(220, 100)) && (await T.on(195, 570)), "");
  await T.pane().getByRole("button", { name: "Keep only" }).click();
  await T.tap(580, 320);
  check("adjust: «Keep only» leaves just the one you tap", !(await T.on(220, 320)) && (await T.on(580, 320)), "");
  await T.tap(580, 320);
  check("adjust: with one person left, a tap changes nothing and says what to do", /all one piece/i.test(await T.toast()), await T.toast());

  // The brush: restore a bit of the wall, erase a leg. A pinch that starts as a dab leaves no paint.
  await T.pane().getByRole("button", { name: "Restore" }).click();
  await T.finger([["pointerdown", 1, ...T.at(400, 300)], ["pointermove", 1, ...T.at(430, 300)], ["pointermove", 1, ...T.at(460, 300)], ["pointerup", 1, ...T.at(460, 300)]]);
  check("adjust: «Restore» paints the photo back, even what the phone cut away", (await T.on(400, 300)) && (await T.on(445, 300)) && !(await T.on(400, 400)), "");
  await T.pane().getByRole("button", { name: "Erase" }).click();
  await T.pane().getByRole("button", { name: "Large" }).click();
  await T.finger([["pointerdown", 1, ...T.at(400, 300)], ["pointermove", 1, ...T.at(455, 300)], ["pointerup", 1, ...T.at(455, 300)]]);
  check("adjust: «Erase» paints it away, with the size chosen", !(await T.on(400, 300)) && !(await T.on(455, 300)) && (await T.on(580, 320)), "");
  await T.finger([["pointerdown", 1, 0.7, 0.5], ["pointerdown", 2, 0.75, 0.5], ["pointermove", 2, 0.85, 0.5], ["pointerup", 2, 0.85, 0.5], ["pointerup", 1, 0.7, 0.5]]);
  const z = await page.evaluate(() => WAAS.ui._parts.CE.view.z);
  check("adjust: two fingers zoom in and paint nothing", z > 2 && (await T.on(580, 320)) && (await T.on(560, 300)) && await page.locator("#waas-root .pzoom").isVisible(), String(z));
  await page.locator("#waas-root .pzoom").click();
  await T.finger([["pointerdown", 1, 0, 0.5], ...Array.from({ length: 60 }, (_, i) => ["pointermove", 1, i % 2, 0.1 + i / 70]), ["pointerup", 1, 1, 1]]);
  check("adjust: erasing everything is refused", /leave nothing/.test(await T.toast()) && (await T.on(580, 320)), await T.toast());

  const h0 = await page.evaluate(() => WAAS.ui._history.idx);
  await T.done();
  const s1 = await T.shirts(), p1 = await spot(), h1 = await page.evaluate(() => WAAS.ui._history.idx);
  check("adjust: «Done» makes the picture of just that person, trimmed to them, with its outline", s1.red === 0 && s1.blue > s0.blue * 1.5 && s1.w < s0.w * 0.7 && /Cut-out changed/.test(await T.toast()), JSON.stringify({ s0, s1 }));
  check("adjust: no scraps of the background are left", s1.sky < 0.004, JSON.stringify(s1));
  check("adjust: a moving part stays on the same spot of the photo", Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) < 4, JSON.stringify({ p0, p1 }));
  check("adjust: it is one undo step", h1 === h0 + 1, JSON.stringify({ h0, h1 }));
  await page.screenshot({ path: path.join(OUT, "adjust-3-done.png") });
  await T.undo().click();
  await page.waitForFunction(() => !WAAS.ui._history.restoring && !WAAS.ui._state.visual.edge.auto, null, { timeout: 30000 });
  const s2 = await T.shirts();
  check("adjust: undo brings the other person back", s2.red === s0.red && /Undone: cut-out/.test(await T.toast()), JSON.stringify(s2) + await T.toast());
  await T.redo().click();
  await page.waitForFunction(() => !WAAS.ui._history.restoring && WAAS.ui._state.visual.edge.auto, null, { timeout: 30000 });
  check("adjust: redo takes them out again", (await T.shirts()).red === 0, "");

  // Outline changes keep the adjustment; adjusting again can still bring the person back.
  await T.pane().getByRole("button", { name: "Thick" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.edge.outline === "thick" && !WAAS.ui._root.querySelector("#create").disabled, null, { timeout: 30000 });
  check("adjust: a new outline keeps the adjustment", (await T.shirts()).red === 0, "");
  await T.settled();

  // The sticker and My stickers.
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const st = await T.shirts("WAAS.ui._state.result.webp");
  check("adjust: the sticker has only that person", st.red === 0 && st.blue > 0.05, JSON.stringify(st));
  const libId = await page.evaluate(() => WAAS.ui._state.result.libId);
  await page.reload();
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.lib);
  await page.evaluate(() => WAAS.ui.show());
  await page.locator("#waas-root header").getByRole("button", { name: "My stickers" }).click();
  await page.locator("#waas-root .ltile").first().click();
  await page.getByRole("button", { name: "Edit again" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual?.edge?.auto && !WAAS.ui._history.restoring, null, { timeout: 30000 });
  await T.settled();
  await page.locator("#waas-root .tabs").getByRole("button", { name: "Cut out" }).click();
  await T.open();
  check("adjust: «Edit again» opens it as you left it", !(await T.on(220, 320)) && (await T.on(580, 320)), libId);
  await T.pane().getByRole("button", { name: "Start again" }).click();
  check("adjust: «Start again» goes back to the automatic cut-out", (await T.on(220, 320)) && (await T.on(580, 320)), "");
  // Cancel asks, and changes nothing.
  await T.pane().getByRole("button", { name: "Cancel" }).click();
  await page.locator("#waas-root .asheet").getByRole("button", { name: "Discard changes" }).click();
  await page.waitForFunction(() => !WAAS.ui._parts.CE.on);
  check("adjust: «Cancel» drops the changes", (await T.shirts()).red === 0, "");
  // Another tool, or «Create», while adjusting: what you did counts.
  await T.open();
  await T.pane().getByRole("button", { name: "Start again" }).click();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Filters" }).click();
  await page.waitForFunction(() => !WAAS.ui._parts.CE.on && !WAAS.ui._root.querySelector("#create").disabled, null, { timeout: 30000 });
  check("adjust: going to another tool keeps what you did", (await T.shirts()).red > 0.03, "");
  await page.locator("#waas-root .tabs").getByRole("button", { name: "Cut out" }).click();
  await T.open();
  await T.tap(220, 320);
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const st2 = await T.shirts("WAAS.ui._state.result.webp");
  check("adjust: «Create» while adjusting uses what you did", st2.red === 0 && st2.blue > 0.05, JSON.stringify(st2));
  check("adjust: no errors", T.errors.length === 0, T.errors.join("; "));
  await T.ctx.close();
}

// Two people who touch: smart select tells them apart.
async function cutSmartTests(browser, base) {
  if (!fs.existsSync(path.join(SMART_DIR, "vision_encoder_fp16.onnx_data"))) { check("adjust+smart: model present (run tools/test/get-smart-model.sh)", false, SMART_DIR); return; }
  const T = await cutAdjustSetup(browser, base, "touching.png"), { page } = T;
  await T.open();
  await page.waitForFunction(() => WAAS.ui._parts.SM.st === "absent", null, { timeout: 10000 });
  await T.tap(320, 320);
  check("adjust+smart: people who touch: a tap explains what is needed and changes nothing", /all one piece/.test(await T.toast()) && (await T.on(320, 320)), await T.toast());
  const pane = await T.pane().innerText();
  check("adjust+smart: the download is offered right there", /Smart select/.test(pane) && /even when they touch/.test(pane) && /Download \(20 MB\)/.test(pane), pane);
  await page.screenshot({ path: path.join(OUT, "adjust-4-offer.png") });
  await T.pane().getByRole("button", { name: "Download (20 MB)", exact: true }).click();
  await page.waitForFunction(() => WAAS.ui._parts.SM.st === "ready", null, { timeout: 15000 });
  const idle = () => page.waitForFunction(() => { const s = WAAS.ui._parts.CE.sh; return s && !s.running && s.shapes.length; }, null, { timeout: 90000 });
  const T1 = async (x, y) => { await T.tap(x, y); await idle(); };
  await T1(320, 320);
  for (let i = 0; i < 4 && (await T.on(320, 160)) && await page.locator("#waas-root .psize").getByText("Bigger").isEnabled(); i++) await page.locator("#waas-root .psize").getByText("Bigger").click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(OUT, "adjust-5-smart.png") });
  const got = { shirt: await T.on(320, 320), face: await T.on(320, 160), other: await T.on(490, 320), otherFace: await T.on(465, 160), sh: await page.evaluate(() => { const s = WAAS.ui._parts.CE.sh; return { idx: s.idx, areas: s.shapes.map((x) => [+x.area.toFixed(3), +(x.score || 0).toFixed(2)]) }; }) };
  check("adjust+smart: one tap takes out that person and leaves the other", !got.shirt && !got.face && got.other && got.otherFace, JSON.stringify(got));
  check("adjust+smart: one undo takes back the whole tap, sizes included", await (async () => { await T.undo().click(); return (await T.on(320, 320)) && (await T.on(320, 160)) && T.undo().isDisabled(); })(), "");
  await T.redo().click();
  // Whatever is left of them (the legs, here) goes with a tap too; the other person is untouched.
  for (const [x, y] of [[293, 510], [346, 510]]) if (await T.on(x, y)) { await T.tap(x, y); await idle(); }
  check("adjust+smart: tapping what was left of them takes that out too", !(await T.on(293, 510)) && !(await T.on(346, 510)) && (await T.on(490, 320)) && (await T.on(438, 510)) && (await T.on(491, 510)), "");
  await T.done();
  const s = await T.shirts();
  check("adjust+smart: the picture has just the other person", s.red < 0.004 && s.blue > 0.1, JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, "adjust-6-smart-done.png") });
  check("adjust+smart: no errors", T.errors.length === 0, T.errors.join("; "));
  await T.ctx.close();
}

// Typing in the panel while WhatsApp's page wants the cursor for itself (its dialogs, its message box).
async function typingTests(browser, base) {
  await Promise.all(["nothing", "focusin", "focusout", "poll", "select", "mousedown"].map(async (trap) => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1&wa=1");
    await page.waitForFunction(() => window.WAAS && WAAS.ui);
    await page.evaluate((trap) => {
      const d = document.createElement("div");
      d.id = "wabox"; d.contentEditable = "true"; d.textContent = "message";
      document.body.append(d);
      d.focus();
      if (trap === "focusin") document.addEventListener("focusin", (e) => { if (!d.contains(e.target)) d.focus(); }, true);
      if (trap === "focusout") d.addEventListener("focusout", (e) => { if (!d.contains(e.relatedTarget)) setTimeout(() => d.focus(), 0); });
      if (trap === "poll") setInterval(() => { if (document.activeElement !== d) d.focus(); }, 50);
      if (trap === "select") { let n = 0; const t = setInterval(() => { if (document.activeElement && document.activeElement.id === "waas-root" && n++ < 2) getSelection().collapse(d.firstChild, 0); if (n >= 2) clearInterval(t); }, 30); }
      if (trap === "mousedown") document.addEventListener("mousedown", (e) => { if (!d.contains(e.target)) e.preventDefault(); });
      WAAS.ui.show();
    }, trap);
    await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "wide.png"));
    await page.waitForFunction(() => WAAS.ui._state.visual, null, { timeout: 30000 });
    await page.getByRole("button", { name: "Search", exact: true }).first().click();
    const box = page.locator("#waas-root input[type=search]").first();
    await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await box.tap();
    await page.waitForTimeout(700);
    await page.keyboard.type("bruh");
    const r = await page.evaluate(() => { const a = WAAS.ui._root.activeElement; return { active: a && a.type, wa: document.getElementById("wabox").textContent }; });
    check(`typing: the sound search takes the cursor and the text (page trap: ${trap})`, r.active === "search" && r.wa === "message" && await box.inputValue() === "bruh", JSON.stringify({ ...r, value: await box.inputValue() }));
    if (trap === "nothing") {
      await page.keyboard.press("Enter");
      await page.waitForTimeout(400);
      check("typing: Enter searches and puts the keyboard away", await page.evaluate(() => !WAAS.ui._root.activeElement), "");
      await page.evaluate(() => WAAS.ui.hide());
      await page.waitForTimeout(500);
      await page.evaluate(() => document.getElementById("wabox").focus());
      check("typing: with the panel closed, WhatsApp's own box works as always", await page.evaluate(() => document.activeElement.id === "wabox"), "");
    }
    await ctx.close();
  }));
}

// Cut-out of a GIF or a video: a mask per frame from the app, applied in the preview and the sticker.
async function cutoutMovingTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { errors.push(e.message); console.log("pageerror:", e.message); });
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.matte);
  const settled = () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 10000 });
  const toast = () => page.evaluate(() => WAAS.ui._root.querySelector(".toast").textContent);
  const pane = () => page.locator("#waas-root .pane:visible").first();
  const idle = () => page.waitForFunction(() => !WAAS.ui._root.querySelector(".big").disabled && !WAAS.ui._history.restoring, null, { timeout: 60000 });
  const maskCalls = () => page.evaluate(() => __bridgeCalls.filter((c) => c[0] === "cutoutMasks").reduce((a, c) => a + c[1], 0));
  // The square's picture: alpha at a few spots (fractions of the drawn picture), and what is shown.
  const shown = () => page.evaluate(() => {
    const el = WAAS.ui._picEl(), v = WAAS.ui._state.visual;
    const out = { tag: el.tagName, vis: getComputedStyle(WAAS.ui._vTrim.media).visibility, matte: v.matte && { outline: v.matte.outline, shadow: v.matte.shadow, n: v.matte.M.n, file: v.matte.file.name }, crop: WAAS.ui._state.crop };
    if (el.tagName === "CANVAS") {
      const x = el.getContext("2d"), a = (fx, fy) => x.getImageData(Math.round(fx * (el.width - 1)), Math.round(fy * (el.height - 1)), 1, 1).data[3];
      Object.assign(out, { centre: a(0.5, 0.55), corner: a(0.02, 0.02), side: a(0.95, 0.55) });
    }
    return out;
  });
  const sticker = () => page.evaluate(async () => {
    const r = WAAS.ui._state.result;
    const b = await createImageBitmap(r.webp);
    const c = new OffscreenCanvas(b.width, b.height), x = c.getContext("2d"); x.drawImage(b, 0, 0);
    const a = (fx, fy) => x.getImageData(Math.round(fx * (b.width - 1)), Math.round(fy * (b.height - 1)), 1, 1).data[3];
    const rec = await WAAS.lib.get(r.libId);
    return { centre: a(0.5, 0.5), side: a(0.95, 0.5), corner: a(0.03, 0.03), ogg: r.ogg ? r.ogg.size : 0, dur: r.info.duracion, fx: r.info.efectos, files: rec.fileIds.length, matte: rec.project.visual.matte };
  });

  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "anim.gif"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "gif", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 2));
  await settled();
  const tab = page.locator("#waas-root .tabs").getByRole("button", { name: "Cut out" });
  await tab.click();
  const pane0 = await pane().innerText();
  check("cut-out moving: a GIF has a «Cut out» tab that says how many frames", /Remove the background/.test(pane0) && /every frame/.test(pane0) && /20 frames/.test(pane0) && !/White outline/.test(pane0), pane0);
  await page.getByRole("button", { name: /Remove the background/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.matte, null, { timeout: 60000 });
  await idle(); await settled();
  const g1 = await shown(), t1 = await toast(), n1 = await maskCalls();
  check("cut-out moving: every GIF frame goes to the app, in batches, and the square shows it cut out and framed",
    n1 === 20 && g1.matte.n === 20 && g1.matte.outline === "thin" && g1.matte.shadow && g1.crop.z > 1.3 && Math.abs(g1.crop.cy - 0.55) < 0.03 && g1.centre === 255 && g1.corner === 0 && g1.side === 0 && /Background removed/.test(t1),
    JSON.stringify({ g1, t1, n1 }));
  const pane1 = await pane().innerText();
  check("cut-out moving: then outline, shadow and «Back to the original GIF»", /White outline/.test(pane1) && /Back to the original GIF/.test(pane1) && !/Remove the background/.test(pane1), pane1);
  const dot = await tab.evaluate((b) => b.classList.contains("has"));
  const sum = await page.evaluate(() => WAAS.ui._root.querySelector(".fxbar .grow").textContent);
  check("cut-out moving: the tab gets its dot and the summary says «Cut out»", dot && /^Cut out · Outline · Shadow/.test(sum), sum);
  await page.screenshot({ path: path.join(OUT, "cutmoving-1-gif.png") });

  await pane().getByRole("button", { name: "Thick" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.matte.outline === "thick", null, { timeout: 10000 });
  await settled();
  check("cut-out moving: outline changes at once, without asking the app again", (await maskCalls()) === n1, "");
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual?.matte?.outline === "thin" && !WAAS.ui._history.restoring, null, { timeout: 30000 });
  check("cut-out moving: undo the outline", /Undone: outline and shadow/.test(await toast()), await toast());

  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const s1 = await sticker();
  check("cut-out moving: the GIF sticker is see-through around what is in front, and My stickers keeps the cut-out",
    s1.centre === 255 && s1.side === 0 && s1.corner === 0 && s1.files === 3 && s1.matte && s1.matte.outline === "thin" && /Cut out/.test((s1.fx || []).join()), JSON.stringify(s1));

  await page.getByRole("button", { name: /Back to the original GIF/ }).click();
  await page.waitForFunction(() => !WAAS.ui._state.visual.matte, null, { timeout: 10000 });
  await settled();
  const g2 = await shown();
  check("cut-out moving: «Back to the original GIF» shows it whole again", g2.corner === 255 && g2.side === 255 && g2.crop.z === 1 && /Remove the background/.test(await pane().innerText()), JSON.stringify(g2));
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual?.matte && !WAAS.ui._history.restoring, null, { timeout: 30000 });
  await page.waitForTimeout(200);
  const g3 = await shown();
  check("cut-out moving: undo brings the cut-out back from its file", /Undone: cut-out/.test(await toast()) && g3.matte.n === 20 && g3.corner === 0 && g3.centre === 255, JSON.stringify({ g3, t: await toast() }));

  // The saved file (undo, My stickers) reads back the same masks.
  const rt = await page.evaluate(async () => {
    const mt = WAAS.ui._state.visual.matte, f = mt.file;
    const M = await WAAS.matte.fromFile(new File([await f.arrayBuffer()], "copy.matte"));
    let same = M.n === mt.M.n && M.w === mt.M.w && M.data.length === mt.M.data.length;
    for (let i = 0; same && i < M.data.length; i += 97) same = M.data[i] === mt.M.data[i];
    return { same, kb: Math.round(f.size / 1024), raw: Math.round(mt.M.data.length / 1024), floor: M.floor };
  });
  check("cut-out moving: the masks are saved compressed and read back the same", rt.same && rt.floor && rt.kb < rt.raw / 5, JSON.stringify(rt));

  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "clip.mp4"));
  await page.waitForFunction(() => WAAS.ui._state.visual?.kind === "video" && WAAS.ui._vTrim.loaded, null, { timeout: 30000 });

  // A video: only the trimmed part, and it keeps its own sound.
  await page.evaluate(() => WAAS.ui._vTrim.setRange(1, 3));
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.waitForFunction(() => WAAS.ui._state.audioMode === "own", null, { timeout: 10000 });
  await settled();
  await tab.click();
  const pane3 = await pane().innerText();
  check("cut-out moving: a video offers it for its trimmed part", /Trim first/.test(pane3) && /24 frames/.test(pane3), pane3);
  await page.getByRole("button", { name: /Remove the background/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.matte, null, { timeout: 60000 });
  await idle(); await settled();
  await page.waitForTimeout(300);
  const v1 = await shown();
  check("cut-out moving: the video previews cut out on a canvas, its own sound stays",
    v1.tag === "CANVAS" && v1.vis === "hidden" && v1.matte.n === 24 && v1.centre === 255 && v1.side === 0 && (await page.evaluate(() => WAAS.ui._state.audioMode)) === "own", JSON.stringify(v1));
  await page.screenshot({ path: path.join(OUT, "cutmoving-2-video.png") });
  const pk = await page.evaluate(() => {
    const M = WAAS.ui._state.visual.matte.M, T = M.times;
    return { mid: WAAS.matte.pick(M, (T[3] + T[4]) / 2), on: WAAS.matte.pick(M, T[5]), far: WAAS.matte.pick(M, T[T.length - 1] + 1) };
  });
  check("cut-out moving: between two masks of a video the edge is blended", pk.mid[0] === 3 && pk.mid[1] === 4 && Math.abs(pk.mid[2] - 0.5) < 0.01 && pk.on[2] < 0.01 && pk.far[0] === pk.far[1], JSON.stringify(pk));

  // A longer trim: the new part is not cut out yet; one tap does just that part.
  await page.evaluate(() => WAAS.ui._vTrim.setRange(1, 4));
  await settled();
  await page.locator("#waas-root .tabs").getByRole("button", { name: "Trim" }).click();
  const trimNote = await pane().innerText();
  check("cut-out moving: the Trim tab says when part of the trim is not cut out", /not cut out yet/.test(trimNote) && /Cut out the rest \((0\.9\d|1\.00) s\)/.test(trimNote), trimNote);
  const before = await maskCalls();
  await pane().getByRole("button", { name: /Cut out the rest/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.matte.M.n > 24 && !WAAS.ui._root.querySelector(".big").disabled, null, { timeout: 60000 });
  await settled();
  const extra = (await maskCalls()) - before, rest = await page.evaluate(() => ({ n: WAAS.ui._state.visual.matte.M.n, gap: WAAS.matte.gapLen(WAAS.ui._state.visual.matte.M, 1, 4), note: WAAS.ui._root.querySelector(".pane .note:not(.stale)")?.style.display }));
  check("cut-out moving: «Cut out the rest» does only the new second", extra === 12 && rest.n === 36 && rest.gap < 0.01 && /The rest/.test(await toast()), JSON.stringify({ extra, rest }));

  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId && WAAS.ui._state.result.info.duracion > 2.5, null, { timeout: 180000 });
  const s2 = await sticker();
  check("cut-out moving: the video sticker is cut out and keeps the video's sound",
    s2.centre === 255 && s2.side === 0 && s2.ogg > 1000 && Math.abs(s2.dur - 3) < 0.1, JSON.stringify(s2));

  // Cancel: nothing changes.
  await page.locator("#waas-root .tabs").getByRole("button", { name: "Cut out" }).click();
  await page.getByRole("button", { name: /Back to the original video/ }).click();
  await page.waitForFunction(() => !WAAS.ui._state.visual.matte, null, { timeout: 10000 });
  await settled();
  await page.evaluate(() => { window.__maskDelay = 400; });
  await page.getByRole("button", { name: /Remove the background/ }).click();
  await pane().getByText(/Frame \d+ of 36/).waitFor({ timeout: 30000 });
  const prog = await pane().innerText();
  await pane().getByRole("button", { name: "Cancel" }).click();
  await page.waitForFunction(() => !WAAS.ui._root.querySelector(".big").disabled, null, { timeout: 30000 });
  await page.evaluate(() => { window.__maskDelay = 0; });
  const c1 = await page.evaluate(() => !!WAAS.ui._state.visual.matte);
  check("cut-out moving: shows its progress, and «Cancel» stops it without changing anything", /Frame \d+ of 36/.test(prog) && !c1 && /Stopped/.test(await toast()), JSON.stringify({ prog, c1, t: await toast() }));

  // Nothing in front: said so, nothing changes.
  await page.evaluate(() => { window.__cutEmpty = true; });
  await page.getByRole("button", { name: /Remove the background/ }).click();
  await page.waitForFunction(() => /Nothing in front was found/.test(WAAS.ui._root.querySelector(".pane .muted.err")?.textContent || ""), null, { timeout: 60000 });
  check("cut-out moving: a video with nothing in front says so", !(await page.evaluate(() => WAAS.ui._state.visual.matte)), "");
  await page.evaluate(() => { window.__cutEmpty = false; });

  // A GIF that repeats frames: only the different ones go to the app; the log says where the time went.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "held.gif"));
  await page.waitForFunction(() => WAAS.ui._state.visual?.file.name === "held.gif", null, { timeout: 30000 });
  await tab.click();
  const sentBefore = await maskCalls();
  const guess = await pane().innerText();
  await page.getByRole("button", { name: /Remove the background/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.matte, null, { timeout: 60000 });
  await idle();
  const held = await page.evaluate(() => {
    const e = WAAS.entries.filter((x) => x.event === "ui:cutout-moving").pop();
    return { n: WAAS.ui._state.visual.matte.M.n, stats: e && e.data.stats };
  });
  const sentHeld = (await maskCalls()) - sentBefore;
  check("cut-out moving: a repeated frame reuses the mask (only the 4 different pictures go to the app), with timings in the log",
    held.n === 20 && sentHeld === 4 && held.stats && held.stats.reused === 16 && held.stats.sent === 4 && held.stats.wait >= 0 && "model" in held.stats, JSON.stringify({ held, sentHeld }));
  check("cut-out moving: once it has been timed, the tab says about how long it takes", /20 frames\. About \d+ (s|min)\./.test(guess), guess);

  // Without the app's remover there is no tab for a GIF.
  await page.evaluate(() => { delete window.WAASAndroid.cutoutMasks; });
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "anim.gif"));
  await page.waitForFunction(() => WAAS.ui._state.visual?.kind === "gif", null, { timeout: 30000 });
  await page.waitForTimeout(200);
  check("cut-out moving: no tab when it cannot be used", await tab.isHidden(), "");
  check("cut-out moving: no page errors", !errors.length, errors.join(" | "));
  await ctx.close();
}

// Moving parts: a photo with a part that jiggles, swings, follows the beat or a movement you act out.
async function partsTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.parts);
  const settled = () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 10000 });
  const toast = () => page.evaluate(() => WAAS.ui._root.querySelector(".toast").textContent);
  const parts = () => page.evaluate(() => JSON.parse(JSON.stringify(WAAS.ui._state.parts)));
  const pane = () => page.locator("#waas-root .pane:visible").first();
  // Synthetic finger on the square: points are in square pixels.
  const finger = (steps) => page.evaluate(async (steps) => {
    const el = WAAS.ui._root.querySelector(".crop"), r = el.getBoundingClientRect(), k = r.width / el.clientWidth;
    for (const [type, id, x, y, wait] of steps) {
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + x * k, clientY: r.top + y * k, bubbles: true, composed: true, pointerType: "touch", isPrimary: id === 1 }));
      if (wait) await new Promise((res) => setTimeout(res, wait));
    }
  }, steps);
  const B = () => page.evaluate(() => WAAS.ui._root.querySelector(".crop").clientWidth);
  const geo = (i = 0) => page.evaluate((i) => WAAS.ui._parts.geo(i), i);
  // Colours at a spot of the preview over a second: which ones it showed.
  const watch = (x, y) => page.evaluate(async ({ x, y }) => {
    const c = WAAS.ui._root.querySelector(".crop canvas.slc:not([style*='none'])");
    if (!c) return null;
    const seen = new Set();
    const t = new OffscreenCanvas(c.width, c.height), tx = t.getContext("2d", { willReadFrequently: true });
    const k = c.width / WAAS.ui._root.querySelector(".crop").clientWidth;
    const t0 = performance.now();
    while (performance.now() - t0 < 3500) { // more than a whole loop of the 2 s sticker
      await new Promise((r) => setTimeout(r, 30));
      tx.clearRect(0, 0, t.width, t.height); tx.drawImage(c, 0, 0);
      const d = tx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data;
      seen.add(d[3] < 128 ? "clear" : d[0] > d[2] + 60 ? "red" : d[2] > d[0] + 60 ? "blue" : "mix");
    }
    return [...seen].sort();
  }, { x, y });

  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "lr.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 2));
  await settled();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Parts" }).click();
  const pane0 = await pane().innerText();
  check("parts: the Parts tab explains itself and asks to tap what should move", /Tap what should move/.test(pane0) && /Add a part/.test(pane0) && !/Motion/.test(pane0), pane0);
  const b = await B();
  // Tap on the line between red and blue.
  await finger([["pointerdown", 1, b / 2, b / 2], ["pointerup", 1, b / 2, b / 2]]);
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 });
  const p1 = await parts(), pane1 = await pane().innerText();
  check("parts: a tap adds a jiggling part there, selects it and plays the preview",
    p1.length === 1 && Math.abs(p1[0].x - 0.5) < 0.01 && Math.abs(p1[0].y - 0.5) < 0.01 && p1[0].motion === "jiggle" && p1[0].amt === 1 && /1 · Jiggle/.test(pane1) && /Motion/.test(pane1) && /Amount/.test(pane1),
    JSON.stringify({ p: p1[0] && { x: p1[0].x, y: p1[0].y, m: p1[0].motion }, pane1: pane1.slice(0, 120) }));
  await page.waitForTimeout(300);
  const seen1 = await watch(b / 2 - 3, b / 2);
  const fixed = await watch(b * 0.1, b * 0.1);
  check("parts: the preview bends the picture where the part is, and nothing far from it", seen1 && seen1.includes("red") && seen1.includes("blue") && fixed && fixed.join() === "red", JSON.stringify({ seen1, fixed }));
  // Phones drop the oldest WebGL drawing surface when too many are open: the preview must draw again, not go blank.
  const lostOk = await page.evaluate(async () => {
    const c = WAAS.ui._root.querySelector(".crop canvas.slc:not([style*='none'])");
    const gl = c && (c.getContext("webgl2") || c.getContext("webgl"));
    const x = gl && gl.getExtension("WEBGL_lose_context");
    if (!x) return "no-gl";
    x.loseContext();
    await new Promise((r) => setTimeout(r, 400));
    const n = WAAS.ui._root.querySelector(".crop canvas.slc:not([style*='none'])");
    return n && n !== c ? "new" : "same";
  });
  const seenLost = await watch(b / 2 - 3, b / 2);
  check("parts: the preview keeps drawing after the phone drops its drawing surface", (lostOk === "new" || lostOk === "no-gl") && seenLost && seenLost.includes("red") && !seenLost.includes("clear") && seenLost.length > 1, JSON.stringify({ lostOk, seenLost }));
  const sum1 = await page.evaluate(() => WAAS.ui._root.querySelector(".fxbar").textContent);
  check("parts: the effects line says there is a moving part", /1 moving part/.test(sum1), sum1);
  await page.screenshot({ path: path.join(OUT, "parts-1-jiggle.png") });

  // Handles: drag the part, then the arrow.
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.waitForFunction(() => !WAAS.ui._pv.playing);
  const g0 = await geo();
  await finger([["pointerdown", 1, g0.cx, g0.cy], ["pointermove", 1, g0.cx + 20, g0.cy + 10], ["pointermove", 1, g0.cx + 40, g0.cy + 20], ["pointerup", 1, g0.cx + 40, g0.cy + 20]]);
  const p2 = (await parts())[0], g1 = await geo();
  check("parts: dragging the oval moves the part", Math.abs(g1.cx - g0.cx - 40) < 1 && Math.abs(g1.cy - g0.cy - 20) < 1, JSON.stringify({ g0: [g0.cx, g0.cy], g1: [g1.cx, g1.cy] }));
  await finger([["pointerdown", 1, g1.tip.x, g1.tip.y], ["pointermove", 1, g1.cx, g1.cy + g1.R], ["pointermove", 1, g1.cx, g1.cy + g1.R * 2], ["pointerup", 1, g1.cx, g1.cy + g1.R * 2]]);
  const p3 = (await parts())[0];
  check("parts: the arrow sets the direction and the amount", Math.abs(p3.dir - Math.PI / 2) < 0.01 && Math.abs(p3.amt - 1) < 0.01 && p3.dirSet, JSON.stringify({ dir: p3.dir, amt: p3.amt }));
  // Up to 500%: the slider goes there, the arrow grows with it, and the part moves further.
  const far = await page.evaluate(() => {
    const P = WAAS.parts, base = { x: 0.5, y: 0.5, rx: 0.15, ry: 0.15, motion: "bounce", amt: 1, dir: Math.PI / 2 };
    const peak = (amt) => { const pl = P.plan([P.normalizePart({ ...base, amt })], 1); let m = 0; for (let t = 0; t < 1; t += 0.02) { const X = P.stateAt(pl, t).X; m = Math.max(m, Math.hypot(X[0] * 0.5 + X[1] * 0.5 + X[4] - 0.5, X[2] * 0.5 + X[3] * 0.5 + X[5] - 0.5)); } return m; };
    const amtIn = [...WAAS.ui._root.querySelectorAll("input[type=range]")].find((i) => i.closest(".ptamt") || /Amount/.test(i.parentElement.textContent));
    return { max: P.AMT_MAX, sliderMax: amtIn && +amtIn.max, one: peak(1), five: peak(5) };
  });
  check("parts: Amount goes up to 500% and moves further than 100%", far.max === 5 && far.sliderMax === 500 && far.five > far.one * 2, JSON.stringify(far));
  const g2 = await geo();
  await finger([["pointerdown", 1, g2.wdot.x, g2.wdot.y], ["pointermove", 1, g2.cx + g2.rx * 1.5, g2.cy], ["pointerup", 1, g2.cx + g2.rx * 1.5, g2.cy]]);
  const p4 = (await parts())[0];
  check("parts: the white dot makes it wider", Math.abs(p4.rx / p3.rx - 1.5) < 0.02 && Math.abs(p4.ry - p3.ry) < 1e-6, JSON.stringify({ rx: [p3.rx, p4.rx] }));
  await settled();

  // Pinch-to-zoom for precision: pinching off the part zooms the view only (not the framing, not the part).
  const zoomState = () => page.evaluate(() => {
    const R = WAAS.ui._root, img = R.querySelector(".crop img"), z = R.querySelector(".crop .pzoom");
    return { crop: JSON.stringify(WAAS.ui._state.crop), vz: WAAS.ui._parts.PT.vz && { ...WAAS.ui._parts.PT.vz }, imgW: parseFloat(img.style.width), chip: z.style.display !== "none" ? z.textContent : "",
      hist: WAAS.ui._history.idx };
  });
  const z0 = await zoomState(), gz0 = await geo(), pz0 = (await parts())[0];
  const zx = b * 0.1, zy = b / 2;
  const pinch = [["pointerdown", 1, zx, zy - 40], ["pointerdown", 2, zx, zy + 40]];
  for (let i = 1; i <= 5; i++) { const d = 40 + (40 * i) / 5; pinch.push(["pointermove", 1, zx, zy - d], ["pointermove", 2, zx, zy + d]); }
  pinch.push(["pointerup", 1, zx, zy - 80], ["pointerup", 2, zx, zy + 80]);
  await finger(pinch);
  const z1 = await zoomState(), gz1 = await geo(), pz1 = (await parts())[0];
  check("parts: pinching the picture off the part zooms the view in, around the fingers",
    z1.vz && Math.abs(z1.vz.k - 2) < 0.05 && Math.abs(z1.imgW / z0.imgW - 2) < 0.05 && Math.abs(gz1.cx - (zx + 2 * (gz0.cx - zx))) < 1.5 && Math.abs(gz1.cy - (zy + 2 * (gz0.cy - zy))) < 1.5 && Math.abs(gz1.rx / gz0.rx - 2) < 0.03,
    JSON.stringify({ vz: z1.vz, w: [z0.imgW, z1.imgW], c0: [gz0.cx, gz0.cy], c1: [gz1.cx, gz1.cy] }));
  check("parts: zooming changes neither the sticker's framing nor the part, and isn't an undo step",
    z1.crop === z0.crop && JSON.stringify(pz1) === JSON.stringify(pz0) && /2\.0× · Zoom out/.test(z1.chip), JSON.stringify({ z0: z0.crop, z1: z1.crop, chip: z1.chip }));
  await page.waitForTimeout(700);
  check("parts: zooming adds no undo step", (await zoomState()).hist === z0.hist, "");
  await page.screenshot({ path: path.join(OUT, "parts-1b-zoomed.png") });
  // Zoomed in, a drag moves the part by half as much of the picture: finer control.
  await finger([["pointerdown", 1, gz1.cx, gz1.cy], ["pointermove", 1, gz1.cx + 20, gz1.cy], ["pointermove", 1, gz1.cx + 40, gz1.cy], ["pointerup", 1, gz1.cx + 40, gz1.cy]]);
  const pz2 = (await parts())[0], gz2 = await geo();
  check("parts: zoomed in, the part follows the finger with twice the precision",
    Math.abs(gz2.cx - gz1.cx - 40) < 1 && Math.abs((pz2.x - pz1.x) * b * JSON.parse(z0.crop).z - 20) < 1, JSON.stringify({ dx: pz2.x - pz1.x, gx: [gz1.cx, gz2.cx] }));
  await finger([["pointerdown", 1, gz2.cx, gz2.cy], ["pointermove", 1, gz2.cx - 20, gz2.cy], ["pointermove", 1, gz2.cx - 40, gz2.cy], ["pointerup", 1, gz2.cx - 40, gz2.cy]]);
  // One finger on the picture (off the parts) looks around.
  await finger([["pointerdown", 1, b * 0.9, b * 0.15], ["pointermove", 1, b * 0.8, b * 0.15], ["pointermove", 1, b * 0.7, b * 0.15], ["pointerup", 1, b * 0.7, b * 0.15]]);
  const z3 = await zoomState();
  check("parts: zoomed in, dragging the picture looks around (the framing stays)", z3.vz && z3.vz.cx > z1.vz.cx + 0.02 && z3.crop === z0.crop, JSON.stringify({ vz1: z1.vz, vz3: z3.vz }));
  // «Zoom out» on the square goes back to the whole sticker; leaving the tab does too.
  await page.locator("#waas-root .crop .pzoom").click();
  const z4 = await zoomState();
  check("parts: «Zoom out» shows the whole square again", !z4.vz && Math.abs(z4.imgW - z0.imgW) < 0.5 && !z4.chip, JSON.stringify(z4));
  await finger(pinch);
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Crop" }).click();
  const z5 = await zoomState();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Parts" }).click();
  const z6 = await zoomState();
  check("parts: leaving the Parts tab drops the zoom", !z5.vz && Math.abs(z5.imgW - z0.imgW) < 0.5 && !z6.vz && !z6.chip && z5.crop === z0.crop, JSON.stringify({ z5, z6 }));
  await settled();

  // Swing: the pivot goes to the top of the oval; then it can be moved.
  await pane().locator(".chipb", { hasText: "Swing" }).click();
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 });
  const p5 = (await parts())[0], pane5 = await pane().innerText();
  check("parts: Swing turns around a pivot placed at the top, and says how to move it", p5.motion === "swing" && Math.abs(p5.px - p5.x) < 1e-6 && p5.py < p5.y - p5.ry * 0.9 && /yellow dot/.test(pane5), JSON.stringify({ x: p5.x, y: p5.y, px: p5.px, py: p5.py }));
  await page.waitForTimeout(300);
  const g5 = await geo();
  const seen5 = await watch(b / 2 + 3, g5.cy + g5.ry * 0.5);
  check("parts: the bottom of a swinging part moves", seen5 && seen5.length > 1, JSON.stringify(seen5));
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await finger([["pointerdown", 1, g5.pivot.x, g5.pivot.y], ["pointermove", 1, g5.pivot.x, g5.pivot.y - 30], ["pointerup", 1, g5.pivot.x, g5.pivot.y - 30]]);
  const p6 = (await parts())[0];
  check("parts: the pivot can be dragged", p6.pivotSet && p6.py < p5.py - 0.03, JSON.stringify({ py: [p5.py, p6.py] }));
  await page.screenshot({ path: path.join(OUT, "parts-2-swing.png") });

  // Rhythm: «On the beat» and «With the sound»; «On extra sounds» only with extra sounds.
  const whens = await pane().locator(".chipb:visible").allInnerTexts();
  check("parts: When offers Steady, On the beat and With the sound (extra sounds only once you add some)",
    whens.includes("Steady") && whens.includes("On the beat") && whens.includes("With the sound") && !whens.includes("On extra sounds"), whens.join("|"));
  await pane().locator(".chipb", { hasText: "On the beat" }).click();
  const pl = await page.evaluate(() => { const P = WAAS.ui._parts.plan(); return { beats: P.beats.length, L: P.L, when: P.parts[0].when, cap: P.parts[0].cap }; });
  check("parts: On the beat follows the beats of the sound", pl.when === "beat" && pl.beats >= 1 && Math.abs(pl.L - 2) < 0.05, JSON.stringify(pl));
  const speedShown = await pane().getByText(/^Speed/).isVisible();
  check("parts: Speed only shows when it does something", !speedShown, "");
  await settled();

  // Undo puts the part back as it was.
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(() => WAAS.ui._state.parts[0]?.when === "steady" && !WAAS.ui._history.restoring, null, { timeout: 10000 });
  check("parts: undo brings back the previous timing", /Undone: moving parts/.test(await toast()), await toast());

  // The sticker moves.
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => /Sticker ready|Error/.test(WAAS.ui._root.querySelector(".status").textContent), null, { timeout: 240000 });
  const res = await page.evaluate(async () => {
    const r = WAAS.ui._state.result;
    if (!r) return { status: WAAS.ui._root.querySelector(".status").textContent };
    const d = new ImageDecoder({ data: await r.webp.arrayBuffer(), type: "image/webp" });
    await d.tracks.ready;
    const n = d.tracks.selectedTrack.frameCount, sig = new Set();
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 12))) {
      const { image } = await d.decode({ frameIndex: i });
      const c = new OffscreenCanvas(64, 64), x = c.getContext("2d"); x.drawImage(image, 0, 0, 64, 64); image.close();
      sig.add(Array.from(x.getImageData(0, 0, 64, 64).data.filter((_, k) => k % 37 === 0)).join());
    }
    return { info: { efectos: r.info.efectos, isAnimated: r.info.isAnimated, kb: Math.round(r.info.webpBytes / 1000) }, frames: n, distinct: sig.size };
  });
  check("parts: the sticker is animated with the part moving", res.info && res.info.isAnimated && res.info.efectos.join() === "1 moving part" && res.distinct >= 3 && res.info.kb < 1000, JSON.stringify(res));
  const stale0 = await page.evaluate(() => WAAS.ui._root.querySelector(".note.stale").style.display !== "none");
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Parts" }).click();
  await pane().locator(".chipb", { hasText: "Pulse" }).click();
  const stale1 = await page.evaluate(() => WAAS.ui._root.querySelector(".note.stale").style.display !== "none");
  check("parts: changing a part marks the sticker as out of date", !stale0 && stale1, JSON.stringify({ stale0, stale1 }));

  // Act it out: while it plays, the part follows the finger, and that becomes its motion.
  await pane().locator(".chipb", { hasText: "Act it out" }).click();
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 });
  const ga = await geo();
  const steps = [["pointerdown", 1, ga.cx, ga.cy, 30]];
  for (let i = 1; i <= 20; i++) steps.push(["pointermove", 1, ga.cx + 30 * Math.sin(i / 3), ga.cy, 30]);
  steps.push(["pointerup", 1, ga.cx, ga.cy]);
  const recHint = page.waitForFunction(() => /Recording/.test(WAAS.ui._root.querySelector(".phint").textContent), null, { timeout: 5000 }).then(() => true, () => false);
  await finger(steps);
  const pa = (await parts())[0], paneA = await pane().innerText();
  const moved = pa.path ? pa.path.filter((q) => Math.abs(q[0]) > 0.005).length : 0;
  check("parts: acting it out records the movement as the part's motion", (await recHint) && pa.motion === "acted" && pa.path.length === 60 && moved >= 8 && /Acted/.test(paneA) && /replays your movement/.test(paneA),
    JSON.stringify({ motion: pa.motion, n: pa.path && pa.path.length, moved }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "parts-3-acted.png") });
  await pane().locator(".chipb", { hasText: "Act it out" }).click();

  // Brush: paint more of the picture into the part, then back to the oval.
  await pane().locator(".chipb", { hasText: "Paint more" }).click();
  const gb = await geo();
  const bs = [["pointerdown", 1, gb.cx + gb.rx + 10, gb.cy]];
  for (let i = 1; i <= 10; i++) bs.push(["pointermove", 1, gb.cx + gb.rx + 10 + i * 6, gb.cy]);
  bs.push(["pointerup", 1, gb.cx + gb.rx + 70, gb.cy]);
  await finger(bs);
  const pb = (await parts())[0];
  const wIn = await page.evaluate(({ x, y }) => { const P = WAAS.ui._parts.plan(), b = WAAS.ui._root.querySelector(".crop").clientWidth, G = WAAS.parts.G; return P.parts[0].w[Math.floor((y / b) * G) * G + Math.floor((x / b) * G)]; }, { x: gb.cx + gb.rx + 40, y: gb.cy });
  check("parts: painting adds that area to the part", pb.strokes.length >= 3 && pb.strokes.every((s) => s.add) && wIn > 200 && (await pane().innerText()).includes("Back to the plain oval"), JSON.stringify({ strokes: pb.strokes.length, wIn }));
  await page.screenshot({ path: path.join(OUT, "parts-4-paint.png") });
  await pane().getByRole("button", { name: /Back to the plain oval/ }).click();
  check("parts: «Back to the plain oval» drops the painting", (await parts())[0].strokes.length === 0, "");
  await pane().locator(".chipb", { hasText: "Paint more" }).click();

  // A second part, then removing one.
  await pane().locator(".chipb", { hasText: "Add a part" }).click();
  check("parts: «Add a part» asks to tap the square", /Now tap what should move/.test(await pane().innerText()), "");
  await finger([["pointerdown", 1, b * 0.2, b * 0.8], ["pointerup", 1, b * 0.2, b * 0.8]]);
  const two = await parts(), pane2 = await pane().innerText();
  check("parts: a second part, selected", two.length === 2 && /2 · Jiggle/.test(pane2) && (await page.evaluate(() => WAAS.ui._parts.PT.sel)) === 1, pane2.slice(0, 80));
  await pane().getByRole("button", { name: "Remove this part" }).click();
  check("parts: «Remove this part» removes it", (await parts()).length === 1 && /Part removed/.test(await toast()) && await page.locator("#waas-root .toast .tu").isVisible(), await toast());
  await settled();

  // A see-through picture with an outline: the part stays on the same spot of the picture.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual?.file.name === "face.png", null, { timeout: 30000 });
  check("parts: a new picture starts without parts", (await parts()).length === 0, "");
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Parts" }).click();
  // The left eye of face.png: (310, 230) of 800×600, in the square framed whole.
  const eye = await page.evaluate(() => { const b = WAAS.ui._root.querySelector(".crop").clientWidth; return { x: (0.5 + (310 / 800 - 0.5) * 1) * b, y: (0.5 + (230 / 600 - 0.5) * 0.75) * b }; });
  await finger([["pointerdown", 1, eye.x, eye.y], ["pointerup", 1, eye.x, eye.y]]);
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Cut out" }).click();
  await pane().getByRole("button", { name: "Thick" }).click();
  await page.waitForFunction(() => WAAS.ui._state.visual.edge?.outline === "thick" && !WAAS.ui._root.querySelector(".big")?.disabled && !WAAS.ui._state.busy, null, { timeout: 30000 });
  await page.waitForTimeout(200);
  const re = await page.evaluate(() => {
    const S = WAAS.ui._state, p = S.parts[0], v = S.visual, e = v.edge, d = v.info, u = Math.min(1 / d.width, 1 / d.height);
    const ix = 0.5 + (p.x - 0.5) / (d.width * u), iy = 0.5 + (p.y - 0.5) / (d.height * u);
    const er = WAAS.fx.edgeRect(e.bw, e.bh, e.outline, e.shadow);
    return { x: (er.x + ix * er.w) * 800, y: (er.y + iy * er.h) * 600, n: S.parts.length };
  });
  check("parts: an outline grows the picture and the part stays on the eye", re.n === 1 && Math.abs(re.x - 310) < 3 && Math.abs(re.y - 230) < 3, JSON.stringify(re));
  await ctx.close();
}

// Cut-out parts: the part moves as a piece of its own, the gap behind it filled in from around it.
// figure.png (600×600): a figure waving, right hand at (487, 340), wrist at (465, 328), sky behind.
async function cutPartsTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.parts && WAAS.lib);
  await page.evaluate(async () => { for (const it of await WAAS.lib.list()) await WAAS.lib.remove(it.id); });
  const settled = () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 10000 });
  const toast = () => page.evaluate(() => WAAS.ui._root.querySelector(".toast").textContent);
  const parts = () => page.evaluate(() => JSON.parse(JSON.stringify(WAAS.ui._state.parts)));
  const pane = () => page.locator("#waas-root .pane:visible").first();
  const B = () => page.evaluate(() => WAAS.ui._root.querySelector(".crop").clientWidth);
  // What a spot of the picture (600×600 pixels) shows in the preview over more than a loop.
  const kind = "(d) => d[3] < 128 ? 'clear' : d[2] > d[0] + 40 && d[2] > 190 ? 'sky' : d[0] > 200 && d[1] > 140 && d[2] < 180 ? 'skin' : d[0] > 150 && d[1] < 90 ? 'arm' : 'other'";
  const watch = (spots) => page.evaluate(async ({ spots, kind }) => {
    const K = eval(kind);
    const c = WAAS.ui._root.querySelector(".crop canvas.slc:not([style*='none'])");
    if (!c) return null;
    const seen = spots.map(() => new Set());
    const t = new OffscreenCanvas(c.width, c.height), tx = t.getContext("2d", { willReadFrequently: true });
    const t0 = performance.now();
    while (performance.now() - t0 < 2600) {
      await new Promise((r) => setTimeout(r, 25));
      tx.clearRect(0, 0, t.width, t.height); tx.drawImage(c, 0, 0);
      spots.forEach(([x, y], i) => seen[i].add(K(tx.getImageData(Math.round((x / 600) * c.width), Math.round((y / 600) * c.height), 1, 1).data)));
    }
    return seen.map((s) => [...s].sort());
  }, { spots, kind });
  const HAND = [487, 340], ARM = [400, 280], FAR = [80, 80];

  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "figure.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 2));
  await settled();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Parts" }).click();
  const b = await B();
  await page.evaluate(({ x, y }) => WAAS.ui._parts.addAt(x, y), { x: (HAND[0] / 600) * b, y: (HAND[1] / 600) * b });
  await page.evaluate(() => WAAS.ui._parts.set({ x: 487 / 600, y: 340 / 600, rx: 0.045, ry: 0.045 }));
  await pane().locator(".chipb", { hasText: "Swing" }).click();
  await page.evaluate(() => WAAS.ui._parts.set({ px: 465 / 600, py: 328 / 600, pivotSet: true, amt: 2 }));
  const pane0 = await pane().innerText();
  check("cutparts: a part says the picture around it bends along, and offers «Cut out»",
    /The picture around it/.test(pane0) && /Bends along: the picture around it stretches/.test(pane0) && /Cut out/.test(pane0), pane0.slice(0, 400));
  await settled();

  // Cut it out: the note explains, the chip says so, the gap gets filled in (in the background).
  await pane().locator(".chipb", { hasText: "Cut out" }).click();
  const p1 = (await parts())[0], pane1 = await pane().innerText();
  check("cutparts: «Cut out» cuts the part out and says what it does",
    p1.cut === true && /1 · Swing ✂/.test(pane1) && /like a paper cut-out/.test(pane1) && /filled in from what's around it/.test(pane1) && /How softly the cut-out's edge/.test(pane1),
    JSON.stringify({ cut: p1.cut, pane1: pane1.slice(0, 500) }));
  check("cutparts: an oval cut-out suggests a shape that follows the outline", /Tip: (Smart shape|Paint more)/.test(pane1), pane1.slice(0, 500));
  await page.waitForFunction(() => WAAS.ui._parts.fills().some((f) => f.good), null, { timeout: 60000 });
  const fills = await page.evaluate(() => WAAS.ui._parts.fills());
  const paneF = await pane().innerText();
  const fillLog = await page.evaluate(() => WAAS.entries.filter((e) => e.event === "ui:part-fill").map((e) => e.data));
  check("cutparts: the gap is filled in once, in the background, and logged", fills.filter((f) => f.good).length === 1 && !/Filling in the gap/.test(paneF) && fillLog.length === 1 && fillLog[0].hole > 100 && fillLog[0].ms >= 0,
    JSON.stringify({ fills, fillLog }));
  // The filled-in picture shows sky where the hand was.
  const fillAt = await page.evaluate(({ kind }) => {
    const K = eval(kind), P = WAAS.ui._parts.plan(), F = P.fill;
    if (!F) return null;
    const c = new OffscreenCanvas(F.img.width, F.img.height), x = c.getContext("2d"); x.drawImage(F.img, 0, 0);
    const at = (u, v) => K(x.getImageData(Math.round(u * F.img.width), Math.round(v * F.img.height), 1, 1).data);
    return { hand: at(487 / 600, 340 / 600), wristSide: at(500 / 600, 330 / 600), tf: F.tf };
  }, { kind });
  check("cutparts: the gap behind the hand is filled with the sky around it", fillAt && fillAt.hand === "sky" && fillAt.wristSide === "sky", JSON.stringify(fillAt));

  // The preview: the hand swings as a piece; where it was shows the sky; the arm and the rest stay put.
  if (!(await page.evaluate(() => WAAS.ui._pv.playing))) await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  const seen = await watch([HAND, ARM, FAR]);
  check("cutparts: the preview swings the hand away and shows the filled-in sky behind it", seen && seen[0].includes("sky") && seen[0].includes("skin"), JSON.stringify(seen));
  check("cutparts: the arm and the rest of the picture don't move or stretch", seen && seen[1].join() === "arm" && seen[2].join() === "sky", JSON.stringify(seen));
  await page.screenshot({ path: path.join(OUT, "cutparts-1-preview.png") });

  // Standing still it is exactly the picture; the GPU and the plain drawing agree.
  const exact = await page.evaluate(async () => {
    const P = WAAS.parts, pl = WAAS.ui._parts.plan(), img = WAAS.ui._root.querySelector(".crop img");
    const side = 512, src = new OffscreenCanvas(side, side);
    src.getContext("2d").drawImage(img, 0, 0, side, side);
    const px = (c) => { const t = new OffscreenCanvas(side, side), x = t.getContext("2d"); x.drawImage(c, 0, 0); return x.getImageData(0, 0, side, side).data; };
    const a = px(src);
    const rest = px(P.render(src, pl, P.stateAt(pl, 0), side));
    let max = 0, sum = 0;
    for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - rest[i]); sum += d; if (d > max) max = d; }
    const S = P.stateAt(pl, 0.25);
    const g = px(P.renderer(new OffscreenCanvas(side, side)).draw(src, "t", pl, S));
    P._noGL = true;
    const c = px(P.renderer(new OffscreenCanvas(side, side)).draw(src, "t", pl, S));
    P._noGL = false;
    let gc = 0, big = 0;
    for (let i = 0; i < g.length; i++) { const d = Math.abs(g[i] - c[i]); gc += d; if (d > 48) big++; }
    let moved = 0;
    for (let i = 0; i < g.length; i++) if (Math.abs(g[i] - a[i]) > 48) moved++;
    return { restMax: max, restMean: +(sum / a.length).toFixed(4), gpuCpu: +(gc / g.length).toFixed(3), big, moved };
  });
  check("cutparts: standing still, the cut-out picture is exactly the photo (no seam around the piece)", exact.restMax <= 2 && exact.restMean < 0.01, JSON.stringify(exact));
  check("cutparts: drawing without a GPU gives the same picture", exact.moved > 500 && exact.gpuCpu < 0.5 && exact.big < 200, JSON.stringify(exact));
  await settled();

  // Undo / redo.
  await page.getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(() => WAAS.ui._state.parts[0] && !WAAS.ui._state.parts[0].cut && !WAAS.ui._history.restoring, null, { timeout: 10000 });
  const undoToast = await toast(), paneU = await pane().innerText();
  check("cutparts: undo puts the part back to bending along", /Undone: moving parts/.test(undoToast) && /1 · Swing\n/.test(paneU + "\n") && !/1 · Swing ✂/.test(paneU), JSON.stringify({ undoToast, chips: paneU.slice(0, 40) }));
  await page.getByRole("button", { name: "Redo" }).click();
  await page.waitForFunction(() => WAAS.ui._state.parts[0] && WAAS.ui._state.parts[0].cut && !WAAS.ui._history.restoring, null, { timeout: 10000 });
  check("cutparts: redo cuts it out again (the gap is not filled in twice)", (await page.evaluate(() => WAAS.ui._parts.fills().filter((f) => f.good).length)) === 1, "");
  await settled();

  // The sticker: same motion, the panel's filled-in picture behind it.
  await page.locator("#waas-root .body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => /Sticker ready|Error/.test(WAAS.ui._root.querySelector(".status").textContent) && WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const res = await page.evaluate(async ({ kind }) => {
    const K = eval(kind), r = WAAS.ui._state.result;
    if (!r) return { status: WAAS.ui._root.querySelector(".status").textContent };
    const d = new ImageDecoder({ data: await r.webp.arrayBuffer(), type: "image/webp" });
    await d.tracks.ready;
    const n = d.tracks.selectedTrack.frameCount, seen = [new Set(), new Set(), new Set()];
    for (let i = 0; i < n; i++) {
      const { image } = await d.decode({ frameIndex: i });
      const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), x = c.getContext("2d"); x.drawImage(image, 0, 0); image.close();
      [[487, 340], [400, 280], [80, 80]].forEach(([u, v], k) => seen[k].add(K(x.getImageData(Math.round((u / 600) * c.width), Math.round((v / 600) * c.height), 1, 1).data)));
    }
    const logs = WAAS.entries.filter((e) => e.event === "convert:cut-parts").map((e) => e.data);
    return { efectos: r.info.efectos, frames: n, seen: seen.map((s) => [...s].sort()), logs, kb: Math.round(r.info.webpBytes / 1000) };
  }, { kind });
  check("cutparts: the sticker swings the cut-out hand over the filled-in sky, the rest stays still",
    res.seen && res.seen[0].includes("sky") && res.seen[0].includes("skin") && res.seen[1].join() === "arm" && res.seen[2].join() === "sky" && res.efectos.join() === "1 moving part" && res.kb < 1000, JSON.stringify(res));
  check("cutparts: the sticker uses the very fill the preview shows", res.logs && res.logs.length === 1 && res.logs[0].fill === "panel", JSON.stringify(res.logs));

  // My stickers: «Edit again» brings the cut-out back.
  await pane().locator(".chipb", { hasText: "Bends along" }).click();
  await settled();
  await page.getByRole("button", { name: "My stickers" }).click();
  await page.locator("#waas-root .ltile").first().click();
  await page.getByRole("button", { name: "Edit again" }).click();
  await page.waitForFunction(() => !WAAS.ui._lib.open && WAAS.ui._state.parts.length === 1 && WAAS.ui._state.parts[0].cut, null, { timeout: 30000 });
  check("cutparts: «Edit again» from My stickers brings the cut-out part back", (await parts())[0].cut === true, "");

  // Without a fill from the panel, the converter fills the gap itself.
  const own = await page.evaluate(async () => {
    const file = new File([await (await fetch("/media/figure.png")).blob()], "figure.png", { type: "image/png" });
    const P = WAAS.parts, d = { w: 600, h: 600 }, crop = { z: 1, cx: 0.5, cy: 0.5 };
    const part = P.normalizePart({ x: 487 / 600, y: 340 / 600, rx: 0.045, ry: 0.045, motion: "swing", px: 465 / 600, py: 328 / 600, pivotSet: true, amt: 2, cut: true });
    const before = WAAS.entries.length;
    const an = await WAAS.analyze({ visual: { kind: "image", file }, audio: { silent: true, dur: 1 }, parts: { list: P.toSquare([part], crop, d), curve: null, hits: [] }, mode: crop });
    const logs = WAAS.entries.slice(before).filter((e) => e.event === "convert:cut-parts" || e.event === "parts:fill").map((e) => e.event + ":" + (e.data.fill || e.data.hole));
    return { logs, frames: an.frames.length };
  });
  check("cutparts: without the panel's fill, the sticker maker fills the gap itself", own.logs.some((x) => /^parts:fill:\d+/.test(x)) && own.logs.includes("convert:cut-parts:made here"), JSON.stringify(own));
  await ctx.close();
}

// Smart select (needs the model: tools/test/get-smart-model.sh). Runs under WhatsApp-like headers (COEP, CSP).
// Spanish: every screen of the panel in Spanish, with nothing left in English; the language can be chosen.
// Sticker packs that go straight into WhatsApp (its official API for sticker apps, with sticker sounds).
// The app's side is mocked in harness.html (window.__packs, __packFiles, __packAdded, __waVersion, __packAnswer).
async function packsTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.lib && WAAS.packs);
  await page.evaluate(async () => { for (const it of await WAAS.lib.list()) await WAAS.lib.remove(it.id); });
  // Test stickers straight into My stickers: animated or still, at a size, lasting ms, with a sound of soundSec.
  await page.evaluate(() => {
    window.__mk = async ({ side = 256, n = 12, ms = 100, soundSec = 1.5, still = false, noise = false, hue = 0 }) => {
      const I = WAAS._internals, c = new OffscreenCanvas(side, side), x = c.getContext("2d");
      const frames = [];
      for (let i = 0; i < (still ? 1 : n); i++) {
        x.clearRect(0, 0, side, side);
        if (noise) {
          const img = x.createImageData(side, side);
          for (let k = 0; k < img.data.length; k++) img.data[k] = k % 4 === 3 ? 255 : (Math.random() * 256) | 0;
          x.putImageData(img, 0, 0);
        } else {
          x.fillStyle = `hsl(${hue + i * 20}, 80%, 50%)`;
          x.beginPath(); x.arc(side / 2 + Math.sin(i) * side / 5, side / 2, side / 3, 0, 7); x.fill();
        }
        const blob = await c.convertToBlob({ type: "image/webp", quality: noise ? 1 : 0.8 });
        const parts = I.readChunks(new Uint8Array(await blob.arrayBuffer())).filter((q) => ["ALPH", "VP8 ", "VP8L"].includes(q.fourcc));
        frames.push({ payload: I.concat(parts.map((q) => I.chunk(q.fourcc, q.data))), hasAlpha: true, durationMs: ms });
      }
      const exif = I.exifWhatsApp({ "sticker-pack-id": "test" });
      const webp = new Blob([still ? I.buildStillWebp(frames[0], exif, side) : I.buildAnimatedWebp(frames, exif, side)], { type: "image/webp" });
      let ogg = null;
      if (soundSec) {
        const pcm = new Float32Array(Math.round(48000 * soundSec));
        for (let i = 0; i < pcm.length; i++) pcm[i] = 0.3 * Math.sin(i * 0.05);
        const enc = await I.encodeOpus(pcm);
        ogg = new Blob([I.buildOggOpus(enc.packets, enc.preSkip, pcm.length)], { type: "audio/ogg" });
      }
      const dur = still ? soundSec : (n * ms) / 1000;
      return WAAS.lib.add({ webp, ogg, info: { duracion: dur, lado: side, isAnimated: !still, oggBytes: ogg ? ogg.size : 0 }, project: null });
    };
  });
  const ids = await page.evaluate(async () => ({
    a: await __mk({ side: 256, n: 12, ms: 100, hue: 0 }),
    b: await __mk({ side: 512, n: 8, ms: 125, hue: 120 }),
    still: await __mk({ side: 384, still: true, soundSec: 2 }),
    long: await __mk({ side: 128, n: 6, ms: 2000, soundSec: 1 }),
    big: await __mk({ side: 512, n: 10, ms: 80, noise: true, soundSec: 0 }),
  }));
  const bigKb = await page.evaluate(async (id) => Math.round((await WAAS.lib.get(id)).webp.size / 1000), ids.big);
  await page.evaluate(() => { WAAS.ui.show(); WAAS.waReady = false; window.__bridgeCalls.length = 0; });
  const root = page.locator("#waas-root");
  const libBtn = page.getByRole("button", { name: "My stickers" });
  const toastText = () => page.evaluate(() => WAAS.ui._root.querySelector(".toast").textContent);

  // Only with WhatsApp installed.
  await page.evaluate(() => { window.__waVersion = null; });
  await libBtn.click();
  await page.waitForSelector("#waas-root .ltabs");
  const noTab = await root.locator(".ltabs").getByRole("button", { name: "Packs" }).count();
  await page.evaluate(() => WAAS.ui.back());
  await page.evaluate(() => { window.__waVersion = undefined; }); // the mock's default: a WhatsApp that takes sounds
  await libBtn.click();
  await page.waitForSelector("#waas-root .ltabs");
  const tab = root.locator(".ltabs").getByRole("button", { name: "Packs" });
  check("packs: the Packs tab shows only where WhatsApp is installed", noTab === 0 && (await tab.count()) === 1, JSON.stringify({ noTab }));
  await tab.click();
  await page.waitForSelector("#waas-root .empty");
  const empty = await root.locator(".empty").innerText();
  check("packs: the empty Packs tab says what packs are for", /Your stickers in WhatsApp/.test(empty) && /sounds included/.test(empty), empty.slice(0, 200));
  await page.screenshot({ path: path.join(OUT, "packs-0-empty.png") });

  // A new pack: name it.
  await root.locator(".empty").getByRole("button", { name: "New pack" }).click();
  await page.waitForSelector("#waas-root input.pname");
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "packs-1-name.png") });
  await root.locator("input.pname").fill("Funny noises");
  await root.getByRole("button", { name: "Make the pack" }).click();
  await page.waitForFunction(() => WAAS.ui._lib.detail && WAAS.ui._lib.detail.pack);
  await page.waitForTimeout(300);
  const head1 = await root.locator("h1").innerText();
  const view1 = await root.locator(".body.lib").innerText();
  const main1 = root.locator(".body.lib").getByRole("button", { name: "Add to WhatsApp" });
  check("packs: a new pack opens, named, and says it needs 3 stickers", head1 === "Funny noises" && /Add 3 more stickers/.test(view1) && (await main1.isDisabled()), JSON.stringify({ head1, view1: view1.slice(0, 300) }));

  // Choose stickers: the one longer than 10 s can't go in.
  await root.getByRole("button", { name: "Add stickers" }).click();
  await page.waitForSelector("#waas-root .ltile[data-id]");
  await page.waitForFunction((id) => { const b = WAAS.ui._root.querySelector(`.ltile[data-id="${id}"]`); return b && b.classList.contains("cant"); }, ids.long, { timeout: 15000 });
  await root.locator(`.ltile[data-id="${ids.long}"]`).click();
  const whyLong = await toastText();
  check("packs: a sticker longer than 10 s can't be chosen, and says why", /Longer than 10 seconds/.test(whyLong), whyLong);
  for (const k of ["a", "still", "big"]) await root.locator(`.ltile[data-id="${ids[k]}"]`).click();
  await page.screenshot({ path: path.join(OUT, "packs-2-pick.png") });
  const goBtn = root.getByRole("button", { name: "Add 3 stickers" });
  check("packs: the button says how many stickers are chosen", (await goBtn.count()) === 1, "");
  await goBtn.click();
  await page.waitForFunction(() => WAAS.ui._lib.detail && WAAS.ui._lib.detail.pack);
  await page.waitForTimeout(300);
  const tiles = await root.locator(".body.lib .lgrid .ltile").count();
  const mainAdd = root.locator(".body.lib").getByRole("button", { name: "Add to WhatsApp" });
  check("packs: 3 stickers in, «Add to WhatsApp» is ready", tiles === 3 && !(await mainAdd.isDisabled()), JSON.stringify({ tiles }));
  await page.screenshot({ path: path.join(OUT, "packs-3-pack.png") });

  // Add to WhatsApp: the stickers are made the way WhatsApp takes them, then WhatsApp's dialog.
  await mainAdd.click();
  await page.waitForFunction(() => !WAAS.ui._packs.PK.job && window.__bridgeCalls.some((c) => c[0] === "packAdd"), null, { timeout: 240000 });
  await page.waitForTimeout(400);
  const after = await root.locator(".body.lib").innerText();
  const pk = await page.evaluate(() => window.__packs[0]);
  check("packs: «Add to WhatsApp» opens WhatsApp's dialog and says where to find the pack", /Added to WhatsApp\./.test(after) && /To send one, open a chat in WhatsApp, tap the sticker button/.test(after) && !/Open a chat there/.test(after) && pk.pub && pk.pub.version === 1, after.slice(0, 500));
  await page.screenshot({ path: path.join(OUT, "packs-4-added.png") });
  // Every file as WhatsApp's own checks want it.
  const files = await page.evaluate(async ({ ids }) => {
    const P = window.__packs[0], F = window.__packFiles[P.id], out = [];
    for (const s of P.pub.stickers) {
      const b = F[s.file], w = WAAS.packs.webpInfo(b);
      const dec = new ImageDecoder({ data: b, type: "image/webp" });
      await dec.tracks.ready;
      const fc = dec.tracks.selectedTrack.frameCount;
      dec.close();
      const snd = s.sound ? WAAS.packs.opusInfo(F[s.sound]) : null;
      out.push({ file: s.file, emoji: s.emoji, kb: Math.round(b.length / 1024), w: w.w, h: w.h, animated: w.animated, frames: w.frames.length, fc, ms: w.ms, minMs: Math.min(...w.frames), meta: w.meta, sound: snd, soundKb: s.sound ? F[s.sound].length : 0 });
    }
    const tray = F[P.pub.tray], tb = await createImageBitmap(new Blob([tray]));
    const src = await WAAS.lib.get(ids.a);
    const same = s0 => { const b = F[P.pub.stickers[0].sound]; return b.length === s0.size; };
    return { out, animated: P.pub.animated, tray: { w: tb.width, h: tb.height, kb: Math.round(tray.length / 1024) }, soundKept: same(src.ogg) };
  }, { ids });
  const okFiles = files.animated && files.out.length === 3 && files.out.every((f) => f.w === 512 && f.h === 512 && f.animated && f.frames >= 2 && f.fc >= 2 && f.kb <= 500 && f.minMs >= 8 && f.ms <= 10000 && !f.meta && f.emoji);
  check("packs: every sticker is 512 × 512, animated, ≤ 500 KB, ≤ 10 s, without metadata", okFiles, JSON.stringify(files.out));
  check("packs: a still photo becomes a 2-frame sticker in an animated pack", files.out[1].frames === 2, JSON.stringify(files.out[1]));
  check("packs: a sticker too heavy for a pack is made lighter", bigKb > 500 && files.out[2].kb <= 500, JSON.stringify({ bigKb, packKb: files.out[2].kb }));
  check("packs: sounds are Ogg Opus within 1 MB and 10 s, the sticker's own sound unchanged", files.out[0].sound && files.out[0].sound.ok && files.out[1].sound.ok && !files.out[2].sound && files.soundKept, JSON.stringify(files.out.map((f) => f.sound)));
  check("packs: the tray icon is 96 × 96 and within 50 KB", files.tray.w === 96 && files.tray.h === 96 && files.tray.kb <= 50, JSON.stringify(files.tray));
  const st1 = await root.locator(".body.lib .phead").innerText();
  const inWa = root.locator(".body.lib").getByRole("button", { name: "In WhatsApp" });
  check("packs: then the pack says it's in WhatsApp", /in WhatsApp/.test(st1) && (await inWa.isDisabled()), st1);

  // Change an emoji: «Update in WhatsApp» sends just that (no sticker made again, no dialog).
  const puts0 = await page.evaluate(() => window.__bridgeCalls.filter((c) => c[0] === "packPut").length);
  await root.locator(".body.lib .lgrid .ltile").first().click();
  await root.getByRole("button", { name: /Change emoji/ }).click();
  await page.waitForSelector("#waas-root .egrid");
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, "packs-5-emoji.png") });
  await root.locator(".egrid .eb", { hasText: "🔥" }).click();
  await page.waitForTimeout(400);
  const st2 = await root.locator(".body.lib .phead").innerText();
  const upd = root.locator(".body.lib").getByRole("button", { name: "Update in WhatsApp" });
  check("packs: a change shows «Update in WhatsApp»", /changes not sent yet/.test(st2) && (await upd.count()) === 1, st2);
  const adds0 = await page.evaluate(() => window.__bridgeCalls.filter((c) => c[0] === "packAdd").length);
  await upd.click();
  await page.waitForFunction(() => !WAAS.ui._packs.PK.job && window.__packs[0].pub.version === 2, null, { timeout: 240000 });
  await page.waitForTimeout(300);
  const r2 = await page.evaluate(() => ({ puts: window.__bridgeCalls.filter((c) => c[0] === "packPut").length, adds: window.__bridgeCalls.filter((c) => c[0] === "packAdd").length, emoji: window.__packs[0].pub.stickers[0].emoji }));
  const txt2 = await root.locator(".body.lib").innerText();
  check("packs: updating sends the change without making stickers again or asking WhatsApp again", r2.puts === puts0 && r2.adds === adds0 && r2.emoji === "🔥" && /Updated in WhatsApp/.test(txt2), JSON.stringify({ ...r2, puts0, adds0 }));

  // A pack in WhatsApp keeps at least 3 stickers.
  await root.locator(".body.lib .lgrid .ltile").nth(2).click();
  await root.getByRole("button", { name: "Take it out of the pack" }).click();
  await page.waitForTimeout(300);
  const refuse = await toastText();
  check("packs: a pack in WhatsApp can't go below 3 stickers, and says so", /at least 3 stickers/.test(refuse) && (await page.evaluate(() => window.__packs[0].items.length)) === 3, refuse);

  // A fourth sticker: a pack already in WhatsApp is updated there by itself, making only the new sticker.
  await root.getByRole("button", { name: "Add stickers" }).click();
  await page.waitForSelector("#waas-root .ltile[data-id]");
  const inPackDim = await root.locator(`.ltile[data-id="${ids.a}"]`).evaluate((el) => el.classList.contains("inpack"));
  await root.locator(`.ltile[data-id="${ids.b}"]`).click();
  await root.getByRole("button", { name: "Add 1 sticker" }).click();
  await page.waitForFunction(() => window.__packs[0].pub.version === 3 && !WAAS.ui._packs.PK.job, null, { timeout: 120000 });
  const r3 = await page.evaluate((puts0) => ({ newPuts: window.__bridgeCalls.filter((c) => c[0] === "packPut").slice(puts0).map((c) => c[2]), n: window.__packs[0].pub.stickers.length, fast: WAAS.entries.filter((e) => e.event === "packs:publish").pop().data.made }), puts0);
  check("packs: stickers already in the pack are marked in the chooser", inPackDim, "");
  check("packs: adding to a pack in WhatsApp updates it there, making only the new sticker", r3.n === 4 && r3.newPuts.length === 2 && r3.newPuts.every((x) => x.startsWith(ids.b)), JSON.stringify(r3));
  check("packs: a sticker already right for WhatsApp (512 px, light) only loses its metadata", r3.fast.length === 1 && r3.fast[0].webp.fast === true, JSON.stringify(r3.fast));

  // Take one out, then Undo.
  await root.locator(".body.lib .lgrid .ltile").nth(3).click();
  await root.getByRole("button", { name: "Take it out of the pack" }).click();
  await page.waitForTimeout(300);
  const n4 = await page.evaluate(() => window.__packs[0].items.length);
  await root.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(400);
  const n5 = await page.evaluate(() => window.__packs[0].items.length);
  check("packs: taking a sticker out can be undone", n4 === 3 && n5 === 4 && (await root.locator(".body.lib .lgrid .ltile").count()) === 4, JSON.stringify({ n4, n5 }));

  // Back: chooser → pack → Packs → out.
  await root.getByRole("button", { name: "Add stickers" }).click();
  await page.waitForSelector("#waas-root .ltile[data-id]");
  const steps = [];
  for (let i = 0; i < 3; i++) { await page.evaluate(() => WAAS.ui.back()); await page.waitForTimeout(250); steps.push(await page.evaluate(() => WAAS.ui._lib.open ? (WAAS.ui._lib.detail ? (WAAS.ui._lib.detail.pick ? "pick" : "pack") : "grid:" + WAAS.ui._lib.tab) : "closed")); }
  check("packs: Back goes from choosing stickers to the pack, to Packs, then out", steps.join() === "pack,grid:packs,closed", steps.join());

  // From the Send step (WhatsApp Web not linked): a new sticker straight into the pack.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0.5, 2));
  await page.waitForTimeout(300);
  await root.locator(".body").getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result && WAAS.ui._state.result.libId, null, { timeout: 240000 });
  const packRow = root.locator(".body").getByRole("button", { name: /Add to a WhatsApp pack/ });
  const tipNow = await root.locator(".body section").last().innerText();
  check("packs: the Send step offers «Add to a WhatsApp pack», even without WhatsApp Web linked", (await packRow.isVisible()) && !(await packRow.isDisabled()) && /add it to a WhatsApp pack/.test(tipNow), tipNow.slice(0, 300));
  await packRow.click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "packs-6-send.png") });
  await root.locator(".asheet").getByRole("button", { name: /Funny noises/ }).click();
  await page.waitForFunction(() => window.__packs[0].pub.version === 4 && !WAAS.ui._packs.PK.job, null, { timeout: 120000 });
  await page.waitForTimeout(300);
  const sendSt = await root.locator(".body section").last().locator(".status").innerText();
  check("packs: from the Send step the sticker goes into the pack in WhatsApp, and it says so", /Updated in WhatsApp/.test(sendSt) && (await page.evaluate(() => window.__packs[0].pub.stickers.length)) === 5, sendSt);

  // A second pack from a sticker's page; WhatsApp refuses it: the panel says why and logs it.
  await page.evaluate(() => { window.__packAnswer = { added: false, error: "sticker pack name is empty" }; });
  await libBtn.click();
  await root.locator(".ltabs").getByRole("button", { name: "Mine" }).click();
  await root.locator(`.ltile[data-id="${ids.b}"]`).click();
  await root.getByRole("button", { name: /Add to a WhatsApp pack/ }).click();
  await root.locator(".asheet").getByRole("button", { name: "New pack…" }).click();
  await page.waitForSelector("#waas-root input.pname");
  await root.locator("input.pname").fill("Second");
  await root.getByRole("button", { name: "Make the pack" }).click();
  await page.waitForTimeout(400);
  const say1 = await root.locator(".body.lib .status").first().innerText();
  check("packs: a new pack from a sticker's page says how many more it needs", /Add 2 more stickers/.test(say1) && (await page.evaluate(() => window.__packs.length)) === 2, say1);
  await page.evaluate(async ({ ids }) => {
    const p = window.__packs[1];
    WAAS.packs.save({ id: p.id, items: p.items.concat([{ lib: ids.a, emoji: "😀" }, { lib: ids.still, emoji: "😀" }]) });
  }, { ids });
  await page.evaluate(() => WAAS.ui._packs.open(window.__packs[1].id));
  await page.waitForTimeout(300);
  await root.locator(".body.lib").getByRole("button", { name: "Add to WhatsApp" }).click();
  await page.waitForFunction(() => !WAAS.ui._packs.PK.job && WAAS.entries.some((e) => e.event === "ui:pack-add" && e.data.error), null, { timeout: 120000 });
  await page.waitForTimeout(300);
  const refused = await root.locator(".body.lib .status.err").innerText();
  check("packs: when WhatsApp refuses a pack, the panel says why (and the log has it)", /didn't take the pack: sticker pack name is empty/.test(refused), refused);
  await page.evaluate(() => { window.__packAnswer = null; });

  // Deleting a sticker that is in a pack: it says it stays there.
  await page.evaluate(() => WAAS.ui._openLibrary("mine"));
  await page.waitForSelector("#waas-root .ltile[data-id]");
  await root.locator(`.ltile[data-id="${ids.b}"]`).click();
  await root.getByRole("button", { name: "Delete from My stickers" }).click();
  await page.waitForTimeout(350);
  const delMsg = await root.locator(".asheet").innerText();
  check("packs: deleting a sticker that's in a pack says it stays in the pack", /It stays in your packs/.test(delMsg), delMsg);
  await root.locator(".asheet").getByRole("button", { name: "Cancel" }).click();
  await page.waitForTimeout(300);

  // A WhatsApp too old for sounds: the Packs tab says so and offers the update.
  await page.evaluate(() => { window.__waVersion = "2.26.40.1"; WAAS.ui._openLibrary("packs"); });
  await page.waitForSelector("#waas-root .prow");
  const old = await root.locator(".body.lib .note").first().innerText();
  await root.locator(".body.lib .note").getByRole("button", { name: "Update WhatsApp" }).click();
  check("packs: with an old WhatsApp, the Packs tab says which version it needs and opens the store", /2\.26\.48\.10 or newer/.test(old) && /2\.26\.40\.1/.test(old) && (await page.evaluate(() => (window.__store || []).join())) === "com.whatsapp", old);
  await page.screenshot({ path: path.join(OUT, "packs-7-old.png") });
  await root.locator(".prow").first().click();
  await page.waitForTimeout(300);
  const mainOld = root.locator(".body.lib .big").last();
  check("packs: …and «Add to WhatsApp» waits for the update", await mainOld.isDisabled(), await mainOld.innerText());
  await page.evaluate(() => { window.__waVersion = undefined; WAAS.ui._openLibrary("packs"); });
  await page.waitForSelector("#waas-root .prow");
  await page.screenshot({ path: path.join(OUT, "packs-8-list.png") });

  // Delete a pack.
  await root.locator(".prow").nth(1).click();
  await page.waitForTimeout(300);
  await root.getByRole("button", { name: /Delete pack/ }).click();
  await page.waitForTimeout(300);
  await root.locator(".asheet").getByRole("button", { name: "Delete" }).click();
  await page.waitForTimeout(400);
  const left = await page.evaluate(() => window.__packs.map((p) => p.name));
  check("packs: a pack can be deleted (after asking)", left.join() === "Funny noises" && (await root.locator(".prow").count()) === 1, JSON.stringify(left));
  await ctx.close();

  // In Spanish: every text of the Packs screens is translated.
  const es = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "es-ES" });
  const pe = await es.newPage();
  await pe.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await pe.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.packs);
  await pe.evaluate(async () => {
    WAAS.ui.show();
    const libs = await WAAS.lib.list();
    window.__packs = [{ id: "pes", name: "Prueba", publisher: "x", created: 1, items: libs.slice(0, 2).map((x) => ({ lib: x.id, emoji: "😀" })), pub: null }];
    WAAS.ui._openLibrary("packs");
  });
  await pe.waitForSelector("#waas-root .prow");
  await pe.evaluate(() => WAAS.ui._packs.open("pes"));
  await pe.waitForTimeout(400);
  await pe.evaluate(() => WAAS.ui._packs.pick("pes"));
  await pe.waitForTimeout(800);
  const miss = await pe.evaluate(() => [...WAAS.i18n.missing]);
  const esTab = await pe.evaluate(() => [...WAAS.ui._root.querySelectorAll(".ltabs button")].map((b) => b.textContent).join());
  check("packs: the Packs screens are in Spanish too", !miss.length, JSON.stringify(miss));
  await pe.screenshot({ path: path.join(OUT, "packs-9-es.png") });
  await es.close();
}

async function langTests(browser, base) {
  // T is the translation function in every panel script: a local variable named T would hide it there.
  const shadowed = [];
  for (const f of fs.readdirSync(path.join(ROOT, "android/app/src/main/assets/waas")).filter((x) => x.endsWith(".js"))) {
    fs.readFileSync(path.join(ROOT, "android/app/src/main/assets/waas", f), "utf8").split("\n").forEach((line, i) => {
      if (/\b(const|let|var)\s+T\b|[(,]\s*T\s*[,)]\s*=>/.test(line) && !/const T = WAAS\.T/.test(line)) shadowed.push(`${f}:${i + 1}`);
    });
  }
  check("lang: no script hides the translation function T with a variable of its own", shadowed.length === 0, shadowed.join(", "));
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "es-ES" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui);
  const auto = await page.evaluate(() => ({ mode: WAAS.i18n.mode, lang: WAAS.i18n.lang, title: WAAS.ui._root.querySelector("h1").textContent }));
  check("lang: «Auto» follows the phone's language (Spanish)", auto.mode === "auto" && auto.lang === "es" && auto.title === "Sticker con sonido", JSON.stringify(auto));
  // Visible text of the panel that still looks English (whole words that Spanish does not use).
  const english = () => page.evaluate(() => {
    const out = [], R = WAAS.ui._root;
    const walk = (n) => {
      if (n.nodeType === 3) {
        const t = n.textContent.trim(), el = n.parentElement;
        if (t && el && el.offsetParent !== null && /\b(the|and|your|you|tap|with|this|from|to|of|is|it|or|sound|picture|choose|create|send)\b/i.test(t) && !/\.(png|mp3|wav|gif|mp4)\b|myinstants|WhatsApp Web|WA-audio-stickers|PolyForm|Audio Stickers|vish-4-1|Shirtep/.test(t)) out.push(t);
        return;
      }
      for (const c of n.childNodes) walk(c);
      if (n.shadowRoot) walk(n.shadowRoot);
    };
    walk(R);
    return out;
  });
  const seen = [];
  await page.evaluate(() => WAAS.ui.show());
  seen.push(...await english());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "face.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.waitForTimeout(400);
  // Every picture tool and every sound tool.
  const tabs = await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".tabs:not(.stabs) .tab")].filter((b) => b.style.display !== "none").map((b) => b.textContent));
  check("lang: the tools have Spanish names", tabs.join() === "Encuadre,Recorte,Partes,Filtros,Animar,Texto", tabs.join());
  for (let i = 0; i < tabs.length; i++) {
    await page.evaluate((i) => [...WAAS.ui._root.querySelectorAll(".tabs:not(.stabs) .tab")].filter((b) => b.style.display !== "none")[i].click(), i);
    await page.waitForTimeout(250);
    seen.push(...await english());
  }
  const stabs = await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".stabs .tab")].filter((b) => b.style.display !== "none").length);
  for (let i = 0; i < stabs; i++) {
    await page.evaluate((i) => [...WAAS.ui._root.querySelectorAll(".stabs .tab")].filter((b) => b.style.display !== "none")[i].click(), i);
    await page.waitForTimeout(250);
    seen.push(...await english());
  }
  // A part, smart select's offer, a sticker made and the Send list, My stickers, Settings.
  await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".tabs:not(.stabs) .tab")].find((b) => b.textContent === "Partes").click());
  await page.evaluate(() => WAAS.ui._parts.addAt(0.5, 0.5));
  await page.waitForTimeout(300);
  seen.push(...await english());
  await page.locator("#waas-root .body").getByRole("button", { name: /Crear sticker/ }).click();
  await page.waitForFunction(() => WAAS.ui._state.result || /Error/.test(WAAS.ui._root.querySelector(".status").textContent), null, { timeout: 240000 });
  const made = await page.evaluate(() => ({ ok: !!WAAS.ui._state.result, status: WAAS.ui._root.querySelector(".status").textContent, summary: WAAS.ui._state.result && WAAS.ui._state.result.info.efectos }));
  check("lang: a sticker is made in Spanish, and says so in Spanish", made.ok && /Sticker listo/.test(made.status), JSON.stringify(made));
  seen.push(...await english());
  await page.locator("#waas-root header").getByRole("button", { name: "Mis stickers" }).click();
  await page.waitForTimeout(500);
  seen.push(...await english());
  await page.locator("#waas-root .ltile").first().click();
  await page.waitForTimeout(500);
  seen.push(...await english());
  await page.evaluate(() => { WAAS.ui.back(); WAAS.ui.back(); });
  await page.locator("#waas-root header").getByRole("button", { name: "Ajustes" }).click();
  await page.waitForTimeout(300);
  seen.push(...await english());
  const missing = await page.evaluate(() => [...WAAS.i18n.missing]);
  check("lang: every text asked for has a Spanish translation", missing.length === 0, JSON.stringify(missing));
  const left = [...new Set(seen)];
  check("lang: no English left on the screens visited", left.length === 0, JSON.stringify(left.slice(0, 12)));
  await page.screenshot({ path: path.join(OUT, "lang-1-settings.png") });
  // Choosing English in Settings asks first (a sticker is open), then reloads in English and remembers it.
  await page.locator("#waas-root .set .seg button", { hasText: "English" }).click();
  await page.waitForFunction(() => WAAS.ui._root.querySelector(".asheet.on"), null, { timeout: 5000 });
  await Promise.all([page.waitForNavigation({ timeout: 15000 }), page.locator("#waas-root .asheet").getByRole("button", { name: "Cambiar y recargar" }).click()]);
  await page.waitForFunction(() => window.WAAS && WAAS.ui, null, { timeout: 15000 });
  const en = await page.evaluate(() => ({ mode: WAAS.i18n.mode, lang: WAAS.i18n.lang, title: WAAS.ui._root.querySelector("h1").textContent, saved: localStorage.getItem("waas-lang") }));
  check("lang: choosing English reloads in English and remembers it", en.mode === "en" && en.lang === "en" && en.title === "Audio sticker" && en.saved === '"en"', JSON.stringify(en));
  const pv = await page.evaluate(() => __bridgeCalls.filter((c) => c[0] === "panelVisible"));
  check("lang: after the reload the app is told the panel is closed (its button shows again)", pv.length === 1 && pv[0][1] === false, JSON.stringify(pv));
  await ctx.close();
}

// Linking guide: on WhatsApp Web's login page it walks you through linking, step by step.
async function linkTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.link);
  await page.waitForTimeout(1500);
  check("link: no guide while WhatsApp shows no login page", await page.evaluate(() => WAAS.link.state === "none" && document.getElementById("waas-link").style.display === "none"), "");
  // «Linked» means your own number is known, or there are chats: WhatsApp's code alone loads on the login page too.
  const lk = await page.evaluate(() => {
    const real = WAAS.wa.ns, chats = [];
    const fake = (me) => (name) => name === "WAWebUserPrefsMeUser" ? { getMaybeMePnUser: () => me, getMaybeMeLidUser: () => null }
      : name === "WAWebChatCollection" ? { ChatCollection: { getModelsArray: () => chats } } : real(name);
    try {
      WAAS.wa.ns = fake(null);
      const loggedOut = WAAS.wa.linked();
      WAAS.wa.ns = fake({ user: "34600000000", server: "c.us" });
      const loggedIn = WAAS.wa.linked();
      return { loggedOut, loggedIn };
    } finally { WAAS.wa.ns = real; }
  });
  check("link: WhatsApp's code loaded without a phone number or chats is «not linked»", lk.loggedOut === "" && /^me:/.test(lk.loggedIn), JSON.stringify(lk));
  // Even if the app wrongly thought WhatsApp was ready, the login page on screen brings up the guide.
  await page.evaluate(() => { WAAS.waReady = true; });
  await page.addScriptTag({ path: path.join(ROOT, "tools/test/fake-login.js") });
  await page.evaluate(() => window.__fakeLogin());
  await page.waitForFunction(() => WAAS.link.state === "qr", null, { timeout: 5000 });
  const g1 = await page.evaluate(() => { const R = document.getElementById("waas-link").shadowRoot; return { text: R.textContent, ring: !!R.querySelector(".ring"), fab: window.__fabHidden }; });
  const logged = await page.evaluate(() => (WAAS.entries || []).filter((e) => e.event === "link:step").map((e) => e.data && e.data.page && e.data.page.buttons).filter(Boolean)[0] || []);
  check("link: the debug log says what WhatsApp's login page shows", logged.includes("Log in with phone number"), JSON.stringify(logged));
  await page.evaluate(() => { WAAS.waReady = false; });
  check("link: the login page brings up step 1, pointing at «Log in with phone number»", /Step 1 of 3/.test(g1.text) && /Log in with phone number/.test(g1.text) && g1.ring && g1.fab === true, JSON.stringify(g1));
  await page.screenshot({ path: path.join(OUT, "link-1.png") });
  // WhatsApp's own page stays usable under the guide: a real tap reaches its button (not the guide's layer).
  const reach = await page.locator('#fakewa [role="button"]').click({ trial: true, timeout: 3000 }).then(() => true, (e) => e.message.split("\n")[0]);
  check("link: WhatsApp's page can still be tapped while the guide shows", reach === true, String(reach));
  // The card stays put (no sliding in again on every check while it follows the button).
  await page.evaluate(() => { document.getElementById("waas-link").shadowRoot.querySelector(".card").__mark = 1; });
  await page.waitForTimeout(3000);
  check("link: step 1 stays still (the card isn't redrawn on every check)", await page.evaluate(() => document.getElementById("waas-link").shadowRoot.querySelector(".card").__mark === 1), "");
  // The panel says it is not linked, and «Show me how» brings the guide back.
  await page.evaluate(() => WAAS.ui.show());
  await page.waitForTimeout(300);
  const note = await page.evaluate(() => { const n = WAAS.ui._root.querySelector(".linkhelp"); return n && n.offsetParent !== null ? n.textContent : ""; });
  check("link: the panel says WhatsApp isn't linked yet", /isn't linked yet/.test(note) && /Show me how/.test(note), note);
  await page.locator("#waas-root .linkhelp").getByRole("button", { name: "Show me how" }).click();
  await page.waitForTimeout(400);
  check("link: «Show me how» closes the panel and shows the guide", await page.evaluate(() => !WAAS.ui.visible && document.getElementById("waas-link").style.display === ""), "");
  // Step 2 by itself once the phone-number page shows; «Tap it for me» taps WhatsApp's own link.
  await page.locator("#waas-link").getByRole("button", { name: "Tap it for me" }).click();
  await page.waitForFunction(() => WAAS.link.state === "phone", null, { timeout: 5000 });
  check("link: «Tap it for me» opens the phone-number page; the guide moves to step 2", /Step 2 of 3/.test(await page.evaluate(() => document.getElementById("waas-link").shadowRoot.textContent)), "");
  // Typing your number on WhatsApp's page: real taps and typing; the guide makes way for the keyboard meanwhile.
  await page.locator("#fakewa input").fill("612345678");
  const typing = await page.evaluate(() => ({ pill: !!document.getElementById("waas-link").shadowRoot.querySelector(".pill"), card: !!document.getElementById("waas-link").shadowRoot.querySelector(".card") }));
  check("link: while you type your number, the guide shrinks to its small button", typing.pill && !typing.card, JSON.stringify(typing));
  await page.locator("#fakewa button", { hasText: "Next" }).click({ timeout: 5000 });
  await page.waitForFunction(() => WAAS.link.state === "code", null, { timeout: 5000 });
  await page.waitForTimeout(400);
  const g3 = await page.evaluate(() => { const R = document.getElementById("waas-link").shadowRoot; return { code: [...R.querySelectorAll(".code span")].map((x) => x.textContent).join("-"), text: R.textContent }; });
  check("link: step 3 shows the code and the way to type it in WhatsApp", g3.code === "K7QX-M2PD" && /Linked devices/.test(g3.text) && /Link a device/.test(g3.text), JSON.stringify(g3));
  await page.screenshot({ path: path.join(OUT, "link-3.png") });
  await page.locator("#waas-link").getByRole("button", { name: "Copy code" }).click();
  await page.locator("#waas-link").getByRole("button", { name: "Open WhatsApp" }).click();
  const acts = await page.evaluate(() => ({ copied: window.__copied, opened: window.__openedWA, label: document.getElementById("waas-link").shadowRoot.textContent.includes("Copied") }));
  check("link: «Copy code» copies it and «Open WhatsApp» opens it", acts.copied && acts.copied[0] === "K7QXM2PD" && acts.opened === 1 && acts.label, JSON.stringify(acts));
  // The code didn't work: the QR code way, with a photo from a second phone; «Show the QR code» goes back to it.
  await page.locator("#waas-link").getByRole("button", { name: /Use the QR code/ }).click();
  const qh = await page.evaluate(() => document.getElementById("waas-link").shadowRoot.querySelector(".box").textContent);
  check("link: «Code not working?» explains the QR code way with a second phone", /photo of the QR code/.test(qh) && /changes every few seconds/.test(qh), qh);
  await page.locator("#waas-link").getByRole("button", { name: "Show the QR code" }).click();
  await page.waitForFunction(() => WAAS.link.state === "qr", null, { timeout: 5000 });
  check("link: «Show the QR code» goes back to WhatsApp's QR code", true, "");
  // Hide: a small «How to link WhatsApp» button stays (and the green button comes back).
  await page.locator("#waas-link").getByRole("button", { name: "Hide" }).click();
  await page.waitForTimeout(300);
  const small = await page.evaluate(() => ({ pill: !!document.getElementById("waas-link").shadowRoot.querySelector(".pill"), fab: window.__fabHidden }));
  check("link: hiding the guide leaves a small button to bring it back", small.pill && small.fab === false, JSON.stringify(small));
  // Back to step 3 (a fresh login page): the app is kept awake while you type the code in WhatsApp.
  await page.evaluate(() => { document.getElementById("fakewa").remove(); window.__fakeLogin(); });
  await page.waitForFunction(() => WAAS.link.state === "qr", null, { timeout: 5000 });
  await page.evaluate(() => { document.querySelector('#fakewa [role="button"]').click(); });
  await page.waitForFunction(() => WAAS.link.state === "phone", null, { timeout: 5000 });
  await page.evaluate(() => document.querySelector("#fakewa button").click());
  await page.waitForFunction(() => WAAS.link.state === "code", null, { timeout: 5000 });
  await page.locator("#waas-link .pill").click();
  await page.waitForFunction(() => window.__linking === true, null, { timeout: 5000 }).catch(() => {});
  check("link: during step 3 the app keeps itself awake in the background", await page.evaluate(() => window.__linking === true), "");
  // WhatsApp stays on «Logging in…» after the code: the guide says so and offers to reload.
  await page.evaluate(() => { const b = document.getElementById("fakewa"); b.replaceChildren(Object.assign(document.createElement("h1"), { textContent: "Logging in…" })); });
  await page.waitForFunction(() => WAAS.link._L.goneAt > 0, null, { timeout: 5000 });
  await page.evaluate(() => { WAAS.link._L.goneAt = Date.now() - 41000; });
  await page.waitForFunction(() => WAAS.link._L.stuck, null, { timeout: 5000 }).catch(() => {});
  const stuck = await page.evaluate(() => document.getElementById("waas-link").shadowRoot.textContent);
  check("link: stuck «Logging in» → the guide explains and offers «Reload WhatsApp»", /Still logging in\?/.test(stuck) && /Reload WhatsApp/.test(stuck) && /Linked devices/.test(stuck), stuck.slice(0, 160));
  await page.screenshot({ path: path.join(OUT, "link-4-stuck.png") });
  // Linked: WhatsApp loads, the guide says so, and the app no longer needs to stay awake.
  await page.evaluate(() => { document.getElementById("fakewa").remove(); WAAS.waReady = true; });
  await page.waitForFunction(() => WAAS.link.state === "done", null, { timeout: 5000 });
  const done = await page.evaluate(() => ({ text: document.getElementById("waas-link").shadowRoot.textContent, buzz: (window.__haptics || []).includes("success") }));
  check("link: once linked, the guide says so", /WhatsApp is linked/.test(done.text) && done.buzz, JSON.stringify(done));
  await page.waitForFunction(() => window.__linking === false, null, { timeout: 5000 }).catch(() => {});
  check("link: once linked, the app stops keeping itself awake", await page.evaluate(() => window.__linking === false), "");
  await page.locator("#waas-link").getByRole("button", { name: "OK" }).click();
  await page.waitForTimeout(1500);
  check("link: OK puts the guide away for good", await page.evaluate(() => document.getElementById("waas-link").style.display === "none"), "");
  await ctx.close();
}

// The panel is a phone screen on top of WhatsApp Web: pinching zooms WhatsApp, not the panel.
async function zoomTests(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui);
  const cdp = await ctx.newCDPSession(page);
  const scale = () => page.evaluate(() => +visualViewport.scale.toFixed(3));
  const pinch = async () => { await cdp.send("Input.synthesizePinchGesture", { x: 200, y: 500, scaleFactor: 2.5, relativeSpeed: 800 }); await page.waitForTimeout(400); return scale(); };
  const fit = await scale();
  const waZoom = await pinch();
  check("zoom: WhatsApp's page can be pinch-zoomed", waZoom > fit * 1.5, JSON.stringify({ fit, waZoom }));
  await page.evaluate(() => WAAS.ui.show());
  await page.waitForTimeout(500);
  const opened = await scale(), pinched = await pinch();
  check("zoom: opening the panel shows it at its normal size, and pinching doesn't zoom it", Math.abs(opened - fit) < 0.01 && Math.abs(pinched - fit) < 0.01, JSON.stringify({ fit, opened, pinched }));
  await page.evaluate(() => WAAS.ui.hide());
  await page.waitForTimeout(600);
  const again = await pinch();
  check("zoom: after closing the panel, WhatsApp's page can be zoomed again", again > fit * 1.5, JSON.stringify({ fit, again }));
  await ctx.close();
}

async function smartTests(browser, base) {
  if (!fs.existsSync(path.join(SMART_DIR, "vision_encoder_fp16.onnx_data"))) {
    check("smart: model present (run tools/test/get-smart-model.sh)", false, SMART_DIR);
    return;
  }
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  page.on("console", (m) => { if (/smart|onnx|ort|worker/i.test(m.text())) console.log("console:", m.text().slice(0, 200)); });
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1&wa=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.parts && WAAS.smart);
  const iso = await page.evaluate(() => ({ coi: self.crossOriginIsolated, csp: !!document.querySelector("script") }));
  const settled = () => page.waitForFunction(() => { const H = WAAS.ui._history; return H.idx >= 0 && H.stack[H.idx].key === JSON.stringify(WAAS.ui._snapshot()); }, null, { timeout: 15000 });
  const toast = () => page.evaluate(() => WAAS.ui._root.querySelector(".toast").textContent);
  const parts = () => page.evaluate(() => JSON.parse(JSON.stringify(WAAS.ui._state.parts)));
  const pane = () => page.locator("#waas-root .pane:visible").first();
  const finger = (steps) => page.evaluate(async (steps) => {
    const el = WAAS.ui._root.querySelector(".crop"), r = el.getBoundingClientRect(), k = r.width / el.clientWidth;
    for (const [type, id, x, y, wait] of steps) {
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + x * k, clientY: r.top + y * k, bubbles: true, composed: true, pointerType: "touch", isPrimary: id === 1 }));
      if (wait) await new Promise((res) => setTimeout(res, wait));
    }
  }, steps);
  const tap = (x, y) => finger([["pointerdown", 1, x, y], ["pointerup", 1, x, y]]);
  const sq = () => page.evaluate(() => WAAS.ui._root.querySelector(".crop").clientWidth);
  const hint = () => page.evaluate(() => WAAS.ui._root.querySelector(".phint").textContent);
  const shape = () => page.evaluate(() => { const s = WAAS.ui._parts.PT.shape; return s && { n: s.pts.length, pts: s.pts, idx: s.idx, shapes: s.res ? s.res.shapes.map((x) => x.area) : null, running: s.running }; });
  const idle = () => page.waitForFunction(() => { const s = WAAS.ui._parts.PT.shape; return s && s.res && !s.running; }, null, { timeout: 60000 });
  // Is the figure's point (in figure.png pixels, 600×600 = the fit square) on part i?
  const on = (i, x, y) => page.evaluate(({ i, x, y }) => WAAS.parts.covers(WAAS.ui._state.parts[i], x / 600, y / 600), { i, x, y });

  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "figure.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._aTrim.setRange(0, 2));
  await settled();
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Parts" }).click();
  await page.waitForFunction(() => WAAS.ui._parts.SM.st === "absent", null, { timeout: 10000 });
  await page.waitForTimeout(100);
  const pane0 = await pane().innerText();
  check("smart: the Parts tab offers smart select, with its size and what it does", /Smart select/.test(pane0) && /Download \(20 MB\)/.test(pane0) && /exact shape/.test(pane0) && /Not now/.test(pane0), pane0);
  await page.screenshot({ path: path.join(OUT, "smart-1-offer.png") });
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  const pane0b = await pane().innerText();
  check("smart: «Not now» folds the offer into a small link", !/Download \(20 MB\)/.test(pane0b) && /Smart select: parts that take the exact shape/.test(pane0b), pane0b);
  await page.getByRole("button", { name: /Smart select: parts that take/ }).click();
  // A failed download says why and offers to try again.
  await page.evaluate(() => { window.__smartFail = "No internet connection. Try again when you are online."; });
  await page.getByRole("button", { name: "Download (20 MB)", exact: true }).click();
  await page.waitForFunction(() => /No internet connection/.test(WAAS.ui._root.textContent), null, { timeout: 5000 });
  const paneF = await pane().innerText();
  check("smart: a failed download says why and offers to try again", /No internet connection/.test(paneF) && /Try again/.test(paneF), paneF);
  await page.evaluate(() => { window.__smartFail = ""; });
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await page.waitForFunction(() => /Downloading… [1-9]/.test(WAAS.ui._root.textContent), null, { timeout: 5000 });
  const paneD = await pane().innerText();
  check("smart: the download shows its progress", /Downloading… \d+%/.test(paneD), paneD);
  await page.waitForFunction(() => /Smart select is ready/.test(WAAS.ui._root.querySelector(".toast").textContent), null, { timeout: 10000 });
  const paneR = await pane().innerText();
  check("smart: once downloaded the offer goes away and the app says it is ready", !/Download \(/.test(paneR) && !/Smart select:/.test(paneR), paneR);
  // It looks at the picture right away, so the first tap is quick.
  const t0 = Date.now();
  await page.waitForFunction(() => { const sm = WAAS.ui._parts.smart(); return sm.encodedKey; }, null, { timeout: 90000 });
  const encMs = Date.now() - t0;
  check("smart: the picture is looked at as soon as it is ready (in the background)", encMs < 90000, encMs + " ms, isolated=" + iso.coi);
  check("smart: the worker loads nothing by URL (the page hands it every file)", WORKER_REQUESTS.length === 0, WORKER_REQUESTS.join(", "));

  const b = await sq();
  const k = b / 600;
  const crop = page.locator("#waas-root .crop");
  const shot = async (name) => { await crop.scrollIntoViewIfNeeded(); await crop.screenshot({ path: path.join(OUT, name) }); };
  const n0 = (await parts()).length;
  // The hand at the end of the right arm.
  await tap(487 * k, 340 * k);
  await idle();
  const s1 = await shape(), p1 = await parts();
  await shot("smart-2-hand.png");
  const hi = p1.length - 1, hand = p1[hi];
  check("smart: tapping the hand makes a part in the hand's shape (not the arm or the body)",
    p1.length === n0 + 1 && !!hand.mask && await on(hi, 487, 340) && !(await on(hi, 400, 285)) && !(await on(hi, 300, 300)),
    JSON.stringify({ shapes: s1.shapes, idx: s1.idx, x: hand.x, y: hand.y, rx: hand.rx, ry: hand.ry }));
  check("smart: it finds where the hand joins the arm (the wrist)", !!hand.joint && Math.hypot(hand.joint[0] * 600 - 465, hand.joint[1] * 600 - 330) < 30, JSON.stringify(hand.joint));
  const bar = () => page.evaluate(() => {
    const r = WAAS.ui._root, q = (s) => r.querySelector(s), vis = (e) => !!e && e.offsetParent !== null && getComputedStyle(e).display !== "none";
    const bs = [...q(".crop .psize").querySelectorAll("button")];
    return { bar: vis(q(".crop .psize")), undo: vis(bs[0]) && !bs[0].disabled, smaller: vis(bs[1]) && !bs[1].disabled, bigger: vis(bs[2]) && !bs[2].disabled, done: vis(q(".crop .pdone")), hint: q(".phint").textContent };
  });
  const z1 = await bar();
  check("smart: the square offers Bigger (hand → arm → person), ✓ Done, and says how to fine-tune", z1.bar && z1.bigger && !z1.smaller && !z1.undo && z1.done && /Tap outside it to add more/.test(z1.hint), JSON.stringify(z1));
  const lay = await page.evaluate(() => {
    const r = WAAS.ui._root, a = r.querySelector(".crop .psize").getBoundingClientRect(), d = r.querySelector(".crop .pdone").getBoundingClientRect(), c = r.querySelector(".crop").getBoundingClientRect();
    return { overlap: !(a.right <= d.left || d.right <= a.left || a.bottom <= d.top || d.bottom <= a.top), inside: a.left >= c.left - 1 && a.bottom <= c.bottom + 1 && d.right <= c.right + 1, a: [a.left, a.right, a.top, a.bottom], d: [d.left, d.right, d.top, d.bottom] };
  });
  check("smart: Smaller / Bigger and ✓ Done fit on the square without overlapping", !lay.overlap && lay.inside, JSON.stringify(lay));
  await page.getByRole("button", { name: "Bigger shape" }).click();
  const s2 = await shape();
  check("smart: Bigger takes the next shape (the arm with its hand)", s2.idx === 1 && s2.shapes[1] > s2.shapes[0] && await on(hi, 487, 340) && await on(hi, 455, 319), JSON.stringify(s2));
  await shot("smart-3-bigger.png");
  await page.getByRole("button", { name: "Bigger shape" }).click().catch(() => {});
  await shot("smart-3-biggest.png");
  await page.evaluate(() => WAAS.ui._parts.shapeStep(-9));
  check("smart: Smaller goes back to the hand", (await shape()).idx === 0 && !(await on(hi, 400, 285)) && JSON.stringify((await parts())[hi].mask) === JSON.stringify(hand.mask), "");
  // Tap the arm (outside the hand): it joins the shape. Tap it again (now inside): it is taken away.
  await tap(410 * k, 285 * k);
  await idle();
  const sPlus = await shape(), z2 = await bar();
  check("smart: a tap outside the shape adds that bit (the arm)", sPlus.n === 2 && sPlus.pts[1][2] === 1 && await on(hi, 410, 285) && await on(hi, 487, 340), JSON.stringify(sPlus));
  check("smart: after a second tap, ↶ can take it back", z2.undo, JSON.stringify(z2));
  await tap(395 * k, 275 * k);
  const sMinus = await shape();
  check("smart: a tap inside the shape takes away (a minus tap)", sMinus.n === 3 && sMinus.pts[2][2] === 0, JSON.stringify(sMinus.pts));
  await idle();
  const sM2 = await shape();
  check("smart: …and the arm is gone again (the hand stays)", (sM2.n === 2 || !(await on(hi, 395, 275))) && await on(hi, 487, 340), JSON.stringify(sM2));
  await shot("smart-4-taps.png");
  while ((await shape()).n > 1) { await page.getByRole("button", { name: "Take back the last tap" }).click(); await idle(); }
  check("smart: ↶ takes taps back, down to the first one", (await shape()).n === 1 && !(await bar()).undo && !(await on(hi, 400, 285)) && await on(hi, 487, 340), JSON.stringify(await shape()));
  // ✓ Done: back to the part's settings, playing.
  await page.locator("#waas-root .crop .pdone").click();
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 }).catch(() => {});
  const after = await page.evaluate(() => ({ mode: WAAS.ui._parts.PT.mode, shape: !!WAAS.ui._parts.PT.shape, playing: WAAS.ui._pv.playing }));
  const paneDone = await pane().innerText();
  check("smart: ✓ Done ends choosing, plays it and explains the shaped part", !after.shape && after.mode !== "shape" && after.playing && /Drag the shape/.test(paneDone) && /Back to the plain oval/.test(paneDone), JSON.stringify(after) + " " + paneDone.slice(0, 300));
  await settled();
  check("smart: the shape survives saving and loading the project", await page.evaluate(() => { const p = WAAS.ui._state.parts.at(-1), q = WAAS.parts.normalize([JSON.parse(JSON.stringify(p))])[0]; return !!q.mask && JSON.stringify(q.mask) === JSON.stringify(p.mask) && JSON.stringify(q.joint) === JSON.stringify(p.joint) && JSON.stringify(q.pts) === JSON.stringify(p.pts); }), "");
  // Swing turns around the wrist, and moves the hand but not the body.
  await pane().locator(".chipb", { hasText: "Swing" }).click();
  const sw = (await parts()).at(-1);
  check("smart: Swing turns the hand around the wrist", Math.hypot(sw.px - sw.joint[0], sw.py - sw.joint[1]) < 0.002 && /yellow dot/.test(await pane().innerText()), JSON.stringify({ px: sw.px, py: sw.py, joint: sw.joint }));
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 }).catch(() => {});
  const watch = (x, y) => page.evaluate(async ({ x, y }) => {
    const c = WAAS.ui._root.querySelector(".crop canvas.slc:not([style*='none'])");
    if (!c) return null;
    const seen = new Set(), t = new OffscreenCanvas(c.width, c.height), tx = t.getContext("2d", { willReadFrequently: true });
    const k = c.width / WAAS.ui._root.querySelector(".crop").clientWidth, t0 = performance.now();
    while (performance.now() - t0 < 3500) { // more than a whole loop
      await new Promise((r) => setTimeout(r, 30));
      tx.clearRect(0, 0, t.width, t.height); tx.drawImage(c, 0, 0);
      const d = tx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data;
      seen.add(d[2] > d[0] + 40 ? "sky" : d[0] > d[1] + 100 ? "red" : d[0] > d[2] + 40 ? "skin" : "mix");
    }
    return [...seen].sort();
  }, { x, y });
  const tips = [];
  for (const [x, y] of [[487, 369], [487, 311], [515, 340], [506, 352]]) tips.push(await watch(x * k, y * k));
  const body = await watch(300 * k, 300 * k), swung = tips.some((t) => t && t.length > 1 && (t.includes("skin") || t.includes("mix")) && t.includes("sky"));
  check("smart: the preview swings the hand and leaves the body still", swung && body && body.join() === "red", JSON.stringify({ tips, body }));
  await shot("smart-5-swing.png");
  // ✂ Cut out: the hand swings as a piece of its own; the arm next to the wrist no longer bends with it.
  const armBent = await watch(440 * k, 309 * k);
  await pane().locator(".chipb", { hasText: "Cut out" }).click();
  await page.waitForFunction(() => WAAS.ui._parts.fills().some((f) => f.good), null, { timeout: 60000 });
  await page.waitForFunction(() => WAAS.ui._pv.playing, null, { timeout: 10000 }).catch(() => {});
  const cutTips = [];
  for (const [x, y] of [[487, 369], [487, 311], [515, 340], [506, 352]]) cutTips.push(await watch(x * k, y * k));
  const armCut = await watch(440 * k, 309 * k), cutPane = await pane().innerText();
  check("smart: a cut-out hand swings on its own over the filled-in sky, and the arm stays straight",
    cutTips.some((t) => t && t.includes("skin") && t.includes("sky")) && armCut && armCut.join() === "red" && !/Tip:/.test(cutPane) && /1 · Swing ✂/.test(cutPane),
    JSON.stringify({ cutTips, armCut, armBent }));
  await shot("smart-5b-cut.png");
  await pane().locator(".chipb", { hasText: "Bends along" }).click();
  await settled();
  // Fine-tune later: «✨ Smart shape» goes on from the same taps.
  await pane().locator(".chipb", { hasText: "Smart shape" }).click();
  await idle();
  const sAgain = await shape();
  check("smart: «✨ Smart shape» reopens the shape from its taps", !!sAgain && sAgain.n === 1 && Math.abs(sAgain.pts[0][0] - 487 / 600) < 0.01 && !(await on(hi, 400, 285)), JSON.stringify(sAgain));
  await page.locator("#waas-root .crop .pdone").click();
  await settled();
  // Back to the plain oval, then undo.
  await pane().getByRole("button", { name: "Back to the plain oval" }).click();
  const pOval = (await parts()).at(-1);
  check("smart: «Back to the plain oval» drops the shape", !pOval.mask && !pOval.joint && !pOval.pts, JSON.stringify(pOval).slice(0, 160));
  await settled();
  await page.locator("#waas-root header").getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(200);
  check("smart: undo brings the shape back", !!(await parts()).at(-1).mask, "");
  // The sticker is made with the shaped part.
  await page.locator("#waas-root .body").getByRole("button", { name: "Create sticker" }).click();
  const made = await page.waitForFunction(() => WAAS.ui._state.result, null, { timeout: 240000 }).then(() => true).catch(() => false);
  check("smart: a sticker with a shaped part is made", made, await toast());
  await ctx.close();
  await smartPageTests(browser, base);
}

// Where the worker will not start, smart select runs on the page itself (ort-page.js, run by the app).
async function smartPageTests(browser, base) {
  const { build, file } = require("../make-ort-page.js");
  check("smart: ort-page.js is up to date (node tools/make-ort-page.js)", fs.readFileSync(file, "utf8") === build(), "");
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { window.__smartReady = true; });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(base + "/tools/test/harness.html?android=1&mockbridge=1&wa=1&noworker=1");
  await page.waitForFunction(() => window.WAAS && WAAS.ui && WAAS.parts && WAAS.smart);
  await page.evaluate(() => WAAS.ui.show());
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "figure.png"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "image", null, { timeout: 30000 });
  await page.locator("#waas-root .tabs:not(.stabs) .tab", { hasText: "Parts" }).click();
  const started = await page.waitForFunction(() => WAAS.ui._parts.smart().engine, null, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => null);
  const logs = await page.evaluate(() => WAAS.entries.filter((e) => /^smart:/.test(e.event)).map((e) => e.event + " " + JSON.stringify(e.data)));
  check("smart (no worker): it falls back to the page and logs why the worker failed", started === "page" && logs.some((l) => /smart:worker .*could not start.*blocked by worker-src/.test(l)) && logs.some((l) => /smart:engine/.test(l)), started + " " + logs.join(" | "));
  await page.waitForTimeout(1500);
  check("smart (no worker): nothing is looked at in the background (that would pause the page)", await page.evaluate(() => !WAAS.ui._parts.smart().encodedKey && !WAAS.ui._parts.SM.broken), "");
  const B = await page.evaluate(() => WAAS.ui._root.querySelector(".crop").clientWidth), k = B / 600;
  await page.evaluate(async ({ x, y }) => {
    const el = WAAS.ui._root.querySelector(".crop"), r = el.getBoundingClientRect(), s = r.width / el.clientWidth;
    for (const type of ["pointerdown", "pointerup"]) el.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: r.left + x * s, clientY: r.top + y * s, bubbles: true, composed: true, pointerType: "touch", isPrimary: true }));
  }, { x: 487 * k, y: 340 * k });
  const said = await page.waitForFunction(() => /Looking at the picture/.test(WAAS.ui._root.querySelector(".phint").textContent), null, { timeout: 5000 }).then(() => true).catch(() => false);
  check("smart (no worker): the first tap says it is looking at the picture", said, await page.evaluate(() => WAAS.ui._root.querySelector(".phint").textContent));
  await page.waitForFunction(() => { const s = WAAS.ui._parts.PT.shape; return s && s.res && !s.running; }, null, { timeout: 240000 }).catch(() => {});
  const res = await page.evaluate(() => {
    const p = WAAS.ui._state.parts.at(-1);
    return { mask: !!(p && p.mask), hand: !!p && WAAS.parts.covers(p, 487 / 600, 340 / 600), arm: !!p && WAAS.parts.covers(p, 400 / 600, 285 / 600),
      calls: window.__bridgeCalls.filter((c) => c[0] === "smartModel").map((c) => c[1]) };
  });
  check("smart (no worker): the hand still becomes a part in the hand's shape", res.mask && res.hand && !res.arm, JSON.stringify(res));
  check("smart (no worker): the app was asked to start the model on the page", res.calls.includes("engine"), JSON.stringify(res.calls));
  await ctx.close();
}

(async () => {
  makeMedia();
  const srv = await serve();
  const base = "http://127.0.0.1:" + srv.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.log("pageerror:", e.message));
    await page.goto(base + "/tools/test/harness.html");
    await page.waitForFunction(() => window.WAAS && WAAS.analyze);
    const caps = await page.evaluate(() => WAAS.capabilities());
    check("browser can encode WebP and Opus", caps.webpEncode === "image/webp" && caps.opus === true, JSON.stringify(caps));
    // ONLY=regexp runs just the matching groups (e.g. ONLY=sound).
    const want = (n) => !process.env.ONLY || new RegExp(process.env.ONLY).test(n);
    if (want("pipeline")) await pipelineTests(page);
    if (want("effects")) await effectsTests(page);
    if (want("soundfx")) await soundFxTests(page);
    await page.close();
    if (want("effectsui")) await effectsUiTests(browser, base);
    if (want("soundui")) await soundUiTests(browser, base);
    if (want("ui")) await uiTests(browser, base);
    if (want("feature")) await featureTests(browser, base);
    if (want("stale")) await staleFileTests(browser, base);
    if (want("theme")) await themeTests(browser, base);
    if (want("undo")) await undoTests(browser, base);
    if (want("library")) await libraryTests(browser, base);
    if (want("slides")) await slideTests(browser, base);
    if (want("silent")) await silentTests(browser, base);
    if (want("slideparts")) await slidePartsTests(browser, base);
    if (want("layers")) await layerTests(browser, base);
    if (want("remix")) await remixTests(browser, base);
    if (want("cutout")) await cutoutTests(browser, base);
    if (want("cutadjust")) await cutAdjustTests(browser, base);
    if (want("cutsmart")) await cutSmartTests(browser, base);
    if (want("typing")) await typingTests(browser, base);
    if (want("cutmoving")) await cutoutMovingTests(browser, base);
    if (want("parts")) await partsTests(browser, base);
    if (want("cutparts")) await cutPartsTests(browser, base);
    if (want("smart")) await smartTests(browser, base);
    if (want("youtube")) await youtubeTests(browser, base);
    if (want("packs")) await packsTests(browser, base);
    if (want("lang")) await langTests(browser, base);
    if (want("link")) await linkTests(browser, base);
    if (want("zoom")) await zoomTests(browser, base);
  } catch (e) {
    check("test run", false, e.stack || String(e));
  } finally {
    await browser.close();
    srv.close();
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed. Output in ${OUT}`);
  process.exit(failed ? 1 : 0);
})();
