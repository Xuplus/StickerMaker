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
  if (!fs.existsSync(path.join(MEDIA, "anim.gif")))
    ff(["-f", "lavfi", "-i", "testsrc=size=480x480:rate=10", "-t", "2", "anim.gif"]);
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
  if (!fs.existsSync(path.join(MEDIA, "face.png")))
    execFileSync("python3", ["-c", `
from PIL import Image, ImageDraw
im = Image.new('RGBA', (800, 600), (0,0,0,0)); d = ImageDraw.Draw(im)
d.ellipse((150,50,650,550), fill=(255,200,0,255)); d.ellipse((280,200,340,260), fill=(0,0,0,255))
d.ellipse((460,200,520,260), fill=(0,0,0,255)); d.arc((260,280,540,460), 0, 180, fill=(0,0,0,255), width=14)
im.save(${JSON.stringify(path.join(MEDIA, "face.png"))})`]);
}

function serve() {
  const types = { ".html": "text/html", ".js": "text/javascript", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".gif": "image/gif", ".png": "image/png", ".webm": "video/webm", ".ttf": "font/ttf" };
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
    // Like the Android app: bundled assets are served under /__waas_shared__/asset/.
    const file = u.startsWith("/media/") ? path.join(MEDIA, u.slice(7))
      : u.startsWith("/__waas_shared__/asset/") ? path.join(ROOT, "android/app/src/main/assets/waas/fonts", u.slice(23)) : path.join(ROOT, u);
    if (!file.startsWith(ROOT) && !file.startsWith(MEDIA)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end("not found"); }
      res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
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
  const tabs = await page.evaluate(() => [...WAAS.ui._root.querySelectorAll(".tab")].filter((b) => b.style.display !== "none").map((b) => b.textContent));
  check("effects ui: a photo gets Crop, Filters, Animate and Text tabs", tabs.join() === "Crop,Filters,Animate,Text", tabs.join());

  await page.locator("#waas-root .tab", { hasText: "Filters" }).click();
  await page.locator("#waas-root .tile", { hasText: "B&W" }).click();
  await page.locator("#waas-root .tab", { hasText: "Animate" }).click();
  await page.locator("#waas-root .chipb", { hasText: "Shake" }).click();
  await page.waitForTimeout(300);
  const pv = await page.evaluate(() => { const img = WAAS.ui._root.querySelector(".crop img"); return { filter: img.style.filter, transform: img.style.transform, summary: WAAS.ui._root.querySelector(".fxbar").textContent }; });
  check("effects ui: the square previews the filter and the motion", /grayscale\(1\)/.test(pv.filter) && /translate/.test(pv.transform) && /B&W · Shake/.test(pv.summary), JSON.stringify(pv));
  await page.locator("#waas-root .tab", { hasText: "Text" }).click();
  await page.locator('#waas-root input[placeholder="Top text"]').fill("me when");
  await page.locator('#waas-root input[accept="audio/*,video/*"]').setInputFiles(path.join(MEDIA, "tone.mp3"));
  await page.waitForFunction(() => WAAS.ui._state.audioFile, null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._root.querySelector(".crop").scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(OUT, "ui-9-effects.png") });
  await page.getByRole("button", { name: /Create sticker/ }).click();
  await page.waitForFunction(() => /Sticker ready|Error/.test(WAAS.ui._root.querySelector(".status").textContent), null, { timeout: 120000 });
  const res = await page.evaluate(() => ({ status: WAAS.ui._root.querySelector(".status").textContent, info: WAAS.ui._state.result && WAAS.ui._state.result.info }));
  check("effects ui: created sticker carries the effects", /Sticker ready/.test(res.status) && res.info && res.info.isAnimated && res.info.efectos.join() === "B&W,Shake,Text",
    JSON.stringify({ status: res.status, efectos: res.info && res.info.efectos, fps: res.info && res.info.fps, kb: res.info && Math.round(res.info.webpBytes / 1000) }));
  await page.locator("#waas-root .tab", { hasText: "Filters" }).click();
  await page.locator("#waas-root .tile", { hasText: "Invert" }).click();
  const stale = await page.evaluate(() => WAAS.ui._root.querySelector(".note").style.display !== "none");
  check("effects ui: changing an effect marks the sticker as out of date", stale);

  // Video: speed changes the picture length shown in the sound summary.
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "clip.mp4"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "video", null, { timeout: 30000 });
  await page.evaluate(() => WAAS.ui._vTrim.setRange(1, 3));
  const reset = await page.evaluate(() => WAAS.ui._state.fx.filter);
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.locator("#waas-root .tab", { hasText: "Speed" }).click();
  await page.locator("#waas-root .seg button", { hasText: "Boomerang" }).click();
  await page.locator("#waas-root .seg button", { hasText: "2×" }).click();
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
    await page.getByRole("button", { name: /Create sticker/ }).click();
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
  await page.waitForFunction(() => WAAS.ui._root.querySelectorAll(".res").length === 2, null, { timeout: 10000 });
  await page.locator("#waas-root input[type=search]").fill("bruh");
  await page.locator("#waas-root input[type=search]").press("Enter");
  await page.waitForFunction(() => /bruh one/.test(WAAS.ui._root.querySelector(".results").textContent), null, { timeout: 10000 });
  await page.locator("#waas-root .res .use").first().click();
  await page.waitForFunction(() => WAAS.ui._state.audioMode === "search" && WAAS.ui._state.audioFile && WAAS.ui._state.audioFile.name === "bruh one.mp3", null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const calls = await page.evaluate(() => window.__bridgeCalls.map((c) => c[0] + " " + c[1]));
  const srch = await page.evaluate(() => ({ len: WAAS.ui._aTrim.len, summary: [...WAAS.ui._root.querySelectorAll(".muted")].map((e) => e.textContent).find((t) => /Sticker length/.test(t)) }));
  check("sound search: popular list, search and «Use» work through the bridge",
    calls.some((c) => /soundsApi .*page=1$/.test(c)) && calls.some((c) => /name=bruh/.test(c)) && calls.some((c) => /soundDownload .*one\.mp3/.test(c)) && Math.abs(srch.len - 4) < 0.05,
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
    await page.getByRole("button", { name: /Create sticker/ }).click();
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

  // Picture: video with sound
  await page.locator('#waas-root input[accept="image/*,video/*"]').setInputFiles(path.join(MEDIA, "clip.mp4"));
  await page.waitForFunction(() => WAAS.ui._state.visual && WAAS.ui._state.visual.kind === "video", null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const mode = await page.evaluate(() => WAAS.ui._state.audioMode);
  check("ui: video with sound selects «Video's sound»", mode === "own", mode);
  await page.screenshot({ path: path.join(OUT, "ui-2-video.png"), fullPage: false });

  // Fake WhatsApp so the send buttons can be exercised.
  await page.evaluate(() => {
    WAAS.waReady = true;
    WAAS.wa.getActiveChat = () => ({ formattedTitle: "Test chat" });
    WAAS.wa.publish = async (r, o) => { window.__published = { dest: o.destino, fwd: o.abrirReenviar, webp: r.webp.size, ogg: r.ogg.size }; };
  });

  const t0 = Date.now();
  await page.getByRole("button", { name: "Create sticker" }).click();
  await page.waitForFunction(() => WAAS.ui._state.result, null, { timeout: 120000 });
  check("ui: create from video", true, `${Date.now() - t0} ms`);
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
  await page.getByRole("button", { name: /Create sticker again|Create sticker/ }).click();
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
    await pipelineTests(page);
    await effectsTests(page);
    await page.close();
    await effectsUiTests(browser, base);
    await uiTests(browser, base);
    await featureTests(browser, base);
    await staleFileTests(browser, base);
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
