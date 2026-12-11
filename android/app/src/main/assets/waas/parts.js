// Moving parts of a still picture: a wobbling belly, a talking jaw, a waving arm, a head that bobs.
// Each part is a soft region (an oval, or the exact shape found by smart select, refined with a brush)
// with a motion and a rhythm. The picture
// is bent smoothly around the parts (a warp, drawn on the GPU when it can), so nothing tears.
// A part can also be cut out instead: it moves as a piece of its own, like a paper cut-out, over the
// picture with the gap behind it filled in from what is around it (fill()).
// The panel's preview and the converter both use this module: what the square shows is the sticker.
//
// Coordinates: a part is stored in "fit" units, the square of the picture framed with «Fit» (0..1).
// That keeps parts on the same spot of the picture when the framing changes. view() converts to the
// sticker square of the current framing, which is where the motion and the warp work.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const T = WAAS.T || ((s) => s); // translation (i18n.js)
  if (WAAS.parts) return;
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));

  const MAX = 6;
  // Amount goes up to 500%: 100% is the old full strength.
  const AMT_MAX = 5;
  // arrow: the direction (and size) is set with an arrow; pivot: it moves around a dot you place.
  const MOTIONS = [
    { id: "jiggle", label: T("Jiggle"), icon: "〰", arrow: true, desc: T("Wobbles back and forth like jelly, along the arrow.") },
    { id: "bounce", label: T("Bounce"), icon: "⤒", arrow: true, desc: T("Hops along the arrow and squashes a little when it lands.") },
    { id: "swing", label: T("Swing"), icon: "↶", pivot: true, desc: T("Turns around the dot: put the dot on the joint (shoulder, neck, base of the tail).") },
    { id: "pulse", label: T("Pulse"), icon: "◉", desc: T("Grows and shrinks: bulging eyes, breathing, puffed cheeks.") },
    { id: "stretch", label: T("Stretch"), icon: "↕", arrow: true, pivot: true, desc: T("Gets longer along the arrow, from the dot. «Shorter» squashes it instead: a jaw, a blink, a long neck.") },
    { id: "shake", label: T("Shake"), icon: "≋", desc: T("Trembles: rage, cold, fear.") },
    { id: "wave", label: T("Wave"), icon: "≈", arrow: true, pivot: true, desc: T("A wave runs from the dot along the arrow: hair, a flag, a tail, noodle arms.") },
    { id: "acted", label: T("Acted"), icon: "✋", hidden: true, desc: T("Moves the way you moved it with your finger.") },
  ];
  const WHENS = [
    { id: "steady", label: T("Steady") },
    { id: "beat", label: T("On the beat") },
    { id: "sound", label: T("With the sound") },
    { id: "hits", label: T("On extra sounds") },
  ];
  const SPEED_MIN = 0.5, SPEED_MAX = 4;
  const PATH_FPS = 30;
  const G = 128; // weight map resolution
  const CURVE_FPS = 30;

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const clamp01 = (x) => clamp(x, 0, 1);
  const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const r4 = (x) => Math.round(x * 10000) / 10000;
  const num = (v, d, a, b) => (Number.isFinite(+v) ? clamp(+v, a, b) : d);
  const motionOf = (id) => MOTIONS.find((m) => m.id === id) || MOTIONS[0];

  // A new part at (x, y) of the fit square, sized `size` there (radius).
  function make(x, y, size) {
    return { x, y, rx: size, ry: size, a: 0, soft: 0.6, motion: "jiggle", when: "steady", speed: 1, amt: 0.5, dir: 0,
      px: x, py: y, pivotSet: false, dirSet: false, opp: false, squash: false, strokes: [], path: null, pathL: 0,
      mask: null, pts: null, joint: null, cut: false };
  }
  function normalizePart(p) {
    const o = make(num(p && p.x, 0.5, -1, 2), num(p && p.y, 0.5, -1, 2), 0.1);
    if (!p) return o;
    o.rx = num(p.rx, 0.1, 0.01, 2); o.ry = num(p.ry, 0.1, 0.01, 2);
    o.a = num(p.a, 0, -20, 20);
    o.soft = num(p.soft, 0.6, 0.1, 1);
    o.motion = MOTIONS.some((m) => m.id === p.motion) ? p.motion : "jiggle";
    if (o.motion === "acted" && !(Array.isArray(p.path) && p.path.length)) o.motion = "jiggle";
    o.when = WHENS.some((w) => w.id === p.when) ? p.when : "steady";
    o.speed = num(p.speed, 1, SPEED_MIN, SPEED_MAX);
    o.amt = num(p.amt, 0.5, 0, AMT_MAX);
    o.dir = num(p.dir, 0, -20, 20);
    o.px = num(p.px, o.x, -1, 2); o.py = num(p.py, o.y, -1, 2);
    o.pivotSet = !!p.pivotSet; o.dirSet = !!p.dirSet; o.opp = !!p.opp; o.squash = !!p.squash; o.cut = !!p.cut;
    o.strokes = Array.isArray(p.strokes) ? p.strokes.slice(0, 600).map((s) => ({ x: num(s.x, 0, -2, 2), y: num(s.y, 0, -2, 2), r: num(s.r, 0.05, 0.005, 1), add: !!s.add })) : [];
    o.path = Array.isArray(p.path) && p.path.length ? p.path.slice(0, 30 * 60).map((q) => [num(q && q[0], 0, -2, 2), num(q && q[1], 0, -2, 2)]) : null;
    o.pathL = o.path ? num(p.pathL, o.path.length / PATH_FPS, 0.1, 60) : 0;
    o.mask = validMask(p.mask);
    o.pts = o.mask && Array.isArray(p.pts) && p.pts.length ? p.pts.slice(0, 24).map((q) => [num(q && q[0], 0.5, -1, 2), num(q && q[1], 0.5, -1, 2), q && q[2] ? 1 : 0]) : null;
    o.joint = o.mask && Array.isArray(p.joint) ? [num(p.joint[0], o.x, -1, 2), num(p.joint[1], o.y, -1, 2)] : null;
    return o;
  }
  const normalize = (list) => (Array.isArray(list) ? list.slice(0, MAX).map(normalizePart) : []);
  const active = (list) => Array.isArray(list) && list.some((p) => p.amt > 0.001 || p.motion === "acted");
  const summary = (list) => (active(list) ? [list.length === 1 ? T("1 moving part") : T("{0} moving parts", list.length)] : []);

  // ------------------------------------------------------------------ framing
  // The sticker square of a framing { z, cx, cy } (see the panel's crop) is the fit square zoomed by z
  // around the picture point at its centre, so points, sizes and angles convert simply.
  function view(crop, dims) {
    const z = crop && crop.z > 0 ? crop.z : 1;
    let W1 = 1, H1 = 1;
    if (dims && dims.w > 0 && dims.h > 0) { const u = Math.min(1 / dims.w, 1 / dims.h); W1 = dims.w * u; H1 = dims.h * u; }
    const pcx = 0.5 + ((crop && Number.isFinite(crop.cx) ? crop.cx : 0.5) - 0.5) * W1;
    const pcy = 0.5 + ((crop && Number.isFinite(crop.cy) ? crop.cy : 0.5) - 0.5) * H1;
    return {
      z, pcx, pcy,
      // Where the picture is in the fit square.
      pic: { x0: 0.5 - W1 / 2, y0: 0.5 - H1 / 2, w: W1, h: H1 },
      toSq: (x, y) => ({ x: 0.5 + z * (x - pcx), y: 0.5 + z * (y - pcy) }),
      toFit: (x, y) => ({ x: pcx + (x - 0.5) / z, y: pcy + (y - 0.5) / z }),
    };
  }
  // The parts in sticker-square units.
  function toSquare(list, crop, dims) {
    const v = view(crop, dims), z = v.z;
    return normalize(list).map((p) => {
      const c = v.toSq(p.x, p.y), pv = v.toSq(p.px, p.py);
      return { ...p, x: c.x, y: c.y, rx: p.rx * z, ry: p.ry * z, px: pv.x, py: pv.y, zs: z,
        strokes: p.strokes.map((s) => ({ x: s.x * z, y: s.y * z, r: s.r * z, add: s.add })),
        path: p.path ? p.path.map((q) => [q[0] * z, q[1] * z]) : null,
        pts: p.pts ? p.pts.map((q) => { const t = v.toSq(q[0], q[1]); return [t.x, t.y, q[2]]; }) : null,
        joint: p.joint ? (({ x, y }) => [x, y])(v.toSq(p.joint[0], p.joint[1])) : null };
    });
  }

  // ------------------------------------------------------------------ shapes (smart select)
  // A shape is a bitmap of n×n cells over the part's own frame: the box from -1 to 1 along the part's
  // axes (rx, ry, turned by a), so moving, sizing and turning the part carries the shape along.
  // Stored as runs of empty/full cells (base 36, comma-separated, starting with an empty run).
  const MASK_N = 64;
  function validMask(m) {
    if (!m || typeof m.d !== "string" || !(m.n >= 8 && m.n <= 128) || m.d.length > 20000 || !/^[0-9a-z,]*$/.test(m.d)) return null;
    const bits = maskBits(m);
    return bits && bits.some((b) => b) ? { n: m.n | 0, d: m.d } : null;
  }
  const bitCache = new Map();
  function maskBits(m) {
    const key = m.n + ":" + m.d;
    if (bitCache.has(key)) return bitCache.get(key);
    const n = m.n | 0, out = new Uint8Array(n * n);
    let q = 0, v = 0;
    for (const t of m.d ? m.d.split(",") : []) {
      const r = parseInt(t, 36);
      if (!(r >= 0) || q + r > n * n) return null;
      if (v) out.fill(1, q, q + r);
      q += r; v ^= 1;
    }
    if (bitCache.size > 40) bitCache.delete(bitCache.keys().next().value);
    bitCache.set(key, out);
    return out;
  }
  function encodeBits(bits) {
    const runs = [];
    let v = 0, r = 0;
    for (let i = 0; i < bits.length; i++) {
      if ((bits[i] ? 1 : 0) === v) { r++; continue; }
      runs.push(r.toString(36)); v ^= 1; r = 1;
    }
    runs.push(r.toString(36));
    return runs.join(",");
  }
  // Keeps the pieces that matter (touching a "this" tap, or big) and fills small holes, in place.
  function cleanMask(bin, N, seeds) {
    const lab = new Int32Array(N * N), sizes = [0], stack = [];
    const comps = (want, fn) => {
      lab.fill(0); sizes.length = 1;
      for (let s0 = 0; s0 < N * N; s0++) {
        if (lab[s0] || bin[s0] !== want) continue;
        const id = sizes.length; let n = 0, edge = false;
        lab[s0] = id; stack.push(s0);
        while (stack.length) {
          const q = stack.pop(), x = q % N, y = (q - x) / N; n++;
          if (x === 0 || y === 0 || x === N - 1 || y === N - 1) edge = true;
          for (const nq of [x > 0 ? q - 1 : -1, x < N - 1 ? q + 1 : -1, y > 0 ? q - N : -1, y < N - 1 ? q + N : -1])
            if (nq >= 0 && !lab[nq] && bin[nq] === want) { lab[nq] = id; stack.push(nq); }
        }
        sizes.push(n); fn && fn(id, n, edge);
      }
    };
    comps(1);
    const big = Math.max(0, ...sizes.slice(1));
    const keep = new Set();
    for (const [x, y] of seeds) {
      const i = Math.round(x * N - 0.5), j = Math.round(y * N - 0.5);
      if (i >= 0 && j >= 0 && i < N && j < N && lab[j * N + i]) keep.add(lab[j * N + i]);
    }
    for (let id = 1; id < sizes.length; id++) if (sizes[id] >= 0.15 * big) keep.add(id);
    let area = 0;
    for (let q = 0; q < N * N; q++) { bin[q] = keep.has(lab[q]) ? 1 : 0; area += bin[q]; }
    const holes = [];
    comps(0, (id, n, edge) => { if (!edge && n < 0.1 * area) holes.push(id); });
    if (holes.length) { const hs = new Set(holes); for (let q = 0; q < N * N; q++) if (hs.has(lab[q])) { bin[q] = 1; area++; } }
    return area;
  }
  // A part (frame + shape) from a bitmap of the fit square (N×N, 1 = in the part). seeds: [x, y] of the
  // taps that should be in it (fit units). Null when nothing is left.
  function fromMask(bin0, N, seeds = []) {
    const bin = Uint8Array.from(bin0);
    const area = cleanMask(bin, N, seeds);
    if (area < 4) return null;
    let sx = 0, sy = 0;
    for (let q = 0; q < N * N; q++) if (bin[q]) { sx += q % N; sy += (q / N) | 0; }
    const mx = sx / area, my = sy / area;
    let xx = 0, yy = 0, xy = 0;
    for (let q = 0; q < N * N; q++) if (bin[q]) { const dx = (q % N) - mx, dy = ((q / N) | 0) - my; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
    // Along the long side: the arrow, the stretch and the wave follow the shape.
    const a = 0.5 * Math.atan2(2 * xy, xx - yy), c = Math.cos(a), s = Math.sin(a);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (let q = 0; q < N * N; q++) if (bin[q]) {
      const x = (q % N) + 0.5, y = ((q / N) | 0) + 0.5;
      for (const [ox, oy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const u = (x + ox) * c + (y + oy) * s, v = -(x + ox) * s + (y + oy) * c;
        if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
      }
    }
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
    const rx = Math.max(0.01, ((u1 - u0) / 2 / N) * 1.04), ry = Math.max(0.01, ((v1 - v0) / 2 / N) * 1.04);
    const x = (uc * c - vc * s) / N, y = (uc * s + vc * c) / N;
    // A cell per cell of the bitmap (at least MASK_N, at most 128), so a big shape keeps a clean outline.
    const n = Math.max(MASK_N, Math.min(128, Math.ceil(Math.max(u1 - u0, v1 - v0) * 1.04))), bits = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      // 2×2 samples per cell: thin bits (fingers) survive.
      let hit = 0;
      for (const [oi, oj] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const u = ((i + oi) / n) * 2 - 1, v = ((j + oj) / n) * 2 - 1;
        const fx = x + u * rx * c - v * ry * s, fy = y + u * rx * s + v * ry * c;
        const X = Math.floor(fx * N), Y = Math.floor(fy * N);
        if (X >= 0 && Y >= 0 && X < N && Y < N && bin[Y * N + X]) hit++;
      }
      bits[j * n + i] = hit >= 2 ? 1 : 0;
    }
    if (!bits.some((b) => b)) return null;
    return { x, y, rx, ry, a, mask: { n, d: encodeBits(bits) }, area: area / (N * N) };
  }
  // Where a shape joins the bigger shape it belongs to (a hand at the wrist, an arm at the shoulder, a head
  // at the neck): the middle of the border they share. Null when it is not clearly attached at one place.
  function jointOf(small, big, N) {
    let border = 0, sx = 0, sy = 0, n = 0, inside = 0, sa = 0;
    const tc = [];
    for (let q = 0; q < N * N; q++) {
      if (!small[q]) continue;
      sa++; if (big[q]) inside++;
      const x = q % N, y = (q - x) / N;
      let edge = false, touch = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= N || Y >= N || small[Y * N + X]) continue;
        edge = true;
        // The neighbour (or the one beyond it) belongs to the bigger shape only.
        for (const k of [1, 2, 3]) { const X2 = x + dx * k, Y2 = y + dy * k; if (X2 >= 0 && Y2 >= 0 && X2 < N && Y2 < N && big[Y2 * N + X2] && !small[Y2 * N + X2]) { touch = true; break; } }
      }
      if (!edge) continue;
      border++;
      if (touch) { sx += x + 0.5; sy += y + 0.5; n++; tc.push([x + 0.5, y + 0.5]); }
    }
    if (!sa || inside < 0.8 * sa || n < 2 || n > 0.45 * border) return null;
    // The middle of the shared border, moved onto the nearest border cell (a curved border's middle is off it).
    const cx = sx / n, cy = sy / n;
    let best = tc[0], bd = 1e9;
    for (const t of tc) { const dd = (t[0] - cx) ** 2 + (t[1] - cy) ** 2; if (dd < bd) { bd = dd; best = t; } }
    return [best[0] / N, best[1] / N];
  }
  // A shape's bitmap smoothed a little, with a cell of margin all round: (n + 2)² values, 0.5 on its edge.
  // Cell i of it sits at u = (i - 0.5) / n * 2 - 1 of the part's frame.
  const fieldCache = new Map();
  function maskField(m) {
    const key = m.n + ":" + m.d;
    if (fieldCache.has(key)) return fieldCache.get(key);
    const n = m.n, b = maskBits(m) || new Uint8Array(n * n), M = n + 2;
    const v = new Float32Array(M * M);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      let s = 0, w = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const x = i - 1 + di, y = j - 1 + dj, k = di || dj ? (di && dj ? 0.5 : 1) : 2;
        if (x >= 0 && y >= 0 && x < n && y < n) s += b[y * n + x] * k;
        w += k;
      }
      v[j * M + i] = s / w;
    }
    if (fieldCache.size > 40) fieldCache.delete(fieldCache.keys().next().value);
    fieldCache.set(key, v);
    return v;
  }
  // The outline of a shape as line segments in its frame (-1..1), smoothed a little.
  const lineCache = new Map();
  function outline(m) {
    const key = m.n + ":" + m.d;
    if (lineCache.has(key)) return lineCache.get(key);
    const n = m.n, M = n + 2, v = maskField(m);
    // Marching squares at 0.5 over cell centres (cell i of the padded grid sits at u = (i - 0.5) / n * 2 - 1).
    const segs = [], P = (i, j) => [((i - 0.5) / n) * 2 - 1, ((j - 0.5) / n) * 2 - 1];
    const lerp = (i0, j0, i1, j1) => {
      const a = v[j0 * M + i0], c = v[j1 * M + i1], t = Math.abs(c - a) < 1e-6 ? 0.5 : (0.5 - a) / (c - a);
      const p0 = P(i0, j0), p1 = P(i1, j1);
      return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
    };
    for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) {
      const c = (v[j * M + i] > 0.5 ? 1 : 0) | (v[j * M + i + 1] > 0.5 ? 2 : 0) | (v[(j + 1) * M + i + 1] > 0.5 ? 4 : 0) | (v[(j + 1) * M + i] > 0.5 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const TOP = () => lerp(i, j, i + 1, j), R = () => lerp(i + 1, j, i + 1, j + 1), B = () => lerp(i, j + 1, i + 1, j + 1), L = () => lerp(i, j, i, j + 1);
      const add = (a, b2) => segs.push([a(), b2()]);
      switch (c) {
        case 1: case 14: add(L, TOP); break;
        case 2: case 13: add(TOP, R); break;
        case 3: case 12: add(L, R); break;
        case 4: case 11: add(R, B); break;
        case 6: case 9: add(TOP, B); break;
        case 7: case 8: add(L, B); break;
        case 5: add(L, TOP); add(R, B); break;
        case 10: add(TOP, R); add(L, B); break;
      }
    }
    if (lineCache.size > 40) lineCache.delete(lineCache.keys().next().value);
    lineCache.set(key, segs);
    return segs;
  }
  // Is the point (x, y) of the part's space (fit or square units) on the shape (or in the oval)?
  function covers(p, x, y, extra = 0) {
    const c = Math.cos(-p.a), s = Math.sin(-p.a), dx = x - p.x, dy = y - p.y;
    const u = (dx * c - dy * s) / (p.rx + extra), v = (dx * s + dy * c) / (p.ry + extra);
    if (!p.mask) return u * u + v * v <= 1;
    if (Math.abs(u) > 1 || Math.abs(v) > 1) return false;
    const n = p.mask.n, b = maskBits(p.mask);
    if (!b) return false;
    // A little slack (a cell around) so thin bits are easy to hit.
    const i = Math.floor(((u + 1) / 2) * n), j = Math.floor(((v + 1) / 2) * n);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const I = i + di, J = j + dj;
      if (I >= 0 && J >= 0 && I < n && J < n && b[J * n + I]) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ region (weight map)
  // How much each point of the square belongs to the part: 1 inside, fading to 0 across the soft edge.
  // Above 100% the picture around a part bends over a wider area (in step with the amount), so the
  // part can move further without tearing it.
  const spreadOf = (p) => Math.max(1, Math.min(AMT_MAX, p.amt || 0));
  function ovalWeight(p, x, y) {
    const c = Math.cos(-p.a), s = Math.sin(-p.a);
    const dx = x - p.x, dy = y - p.y;
    const u = (dx * c - dy * s) / p.rx, v = (dx * s + dy * c) / p.ry;
    const r = Math.sqrt(u * u + v * v);
    const k = 0.6 * p.soft;
    return 1 - smooth((r - (1 - k)) / (2 * k * spreadOf(p)));
  }
  const wCache = new Map();
  function weightMap(p) {
    const key = [p.x, p.y, p.rx, p.ry, p.a, p.soft, spreadOf(p)].map(r4).join() + "|" + p.strokes.map((s) => [r4(s.x), r4(s.y), r4(s.r), s.add ? 1 : 0].join()).join(";")
      + (p.mask ? "|" + p.mask.n + ":" + p.mask.d : "");
    const hit = wCache.get(key);
    if (hit) return hit;
    const out = new Uint8Array(G * G);
    const f = p.mask ? shapeWeight(p) : new Float32Array(G * G);
    if (!p.mask) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) f[j * G + i] = ovalWeight(p, (i + 0.5) / G, (j + 0.5) / G);
    // Strokes only matter near them: each is applied to its own box.
    for (const s of p.strokes) {
      const cx = p.x + s.x, cy = p.y + s.y, R = s.r * 1.2;
      const i0 = Math.max(0, Math.floor((cx - R) * G)), i1 = Math.min(G - 1, Math.ceil((cx + R) * G));
      const j0 = Math.max(0, Math.floor((cy - R) * G)), j1 = Math.min(G - 1, Math.ceil((cy + R) * G));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = Math.hypot((i + 0.5) / G - cx, (j + 0.5) / G - cy);
        const wd = 1 - smooth((d - 0.5 * s.r) / (0.7 * s.r));
        if (wd <= 0) continue;
        const q = j * G + i;
        f[q] = s.add ? Math.max(f[q], wd) : Math.min(f[q], 1 - wd);
      }
    }
    for (let q = 0; q < G * G; q++) out[q] = Math.round(clamp01(f[q]) * 255);
    if (wCache.size > 24) wCache.delete(wCache.keys().next().value);
    wCache.set(key, out);
    return out;
  }
  // A shape's weights: 1 on the shape, fading out around it over a distance set by the soft edge (so the
  // picture next to it bends along instead of tearing).
  function shapeWeight(p) {
    const f = new Float32Array(G * G), b = maskBits(p.mask), n = p.mask.n;
    if (!b) return f;
    const c = Math.cos(-p.a), s = Math.sin(-p.a);
    const INF = 1e9, d = new Float32Array(G * G).fill(INF);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const dx = (i + 0.5) / G - p.x, dy = (j + 0.5) / G - p.y;
      const u = (dx * c - dy * s) / p.rx, v = (dx * s + dy * c) / p.ry;
      if (Math.abs(u) >= 1 || Math.abs(v) >= 1) continue;
      if (b[Math.floor(((v + 1) / 2) * n) * n + Math.floor(((u + 1) / 2) * n)]) d[j * G + i] = 0;
    }
    // Distance to the shape, in cells (two-pass chamfer).
    const D1 = 1, D2 = Math.SQRT2;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const q = j * G + i; let v = d[q];
      if (i > 0) v = Math.min(v, d[q - 1] + D1);
      if (j > 0) { v = Math.min(v, d[q - G] + D1); if (i > 0) v = Math.min(v, d[q - G - 1] + D2); if (i < G - 1) v = Math.min(v, d[q - G + 1] + D2); }
      d[q] = v;
    }
    for (let j = G - 1; j >= 0; j--) for (let i = G - 1; i >= 0; i--) {
      const q = j * G + i; let v = d[q];
      if (i < G - 1) v = Math.min(v, d[q + 1] + D1);
      if (j < G - 1) { v = Math.min(v, d[q + G] + D1); if (i < G - 1) v = Math.min(v, d[q + G + 1] + D2); if (i > 0) v = Math.min(v, d[q + G - 1] + D2); }
      d[q] = v;
    }
    const F = (0.5 * p.soft * Math.sqrt(p.rx * p.ry) * G + 1.5) * spreadOf(p);
    for (let q = 0; q < G * G; q++) f[q] = d[q] >= INF ? 0 : 1 - smooth((d[q] - 0.5) / F);
    return f;
  }
  // Bilinear lookup with texel centres, like the GPU's.
  function sampleW(w, x, y) {
    const fx = clamp(x * G - 0.5, 0, G - 1), fy = clamp(y * G - 0.5, 0, G - 1);
    const i = Math.min(G - 2, Math.floor(fx)), j = Math.min(G - 2, Math.floor(fy));
    const ax = fx - i, ay = fy - j, q = j * G + i;
    return ((w[q] * (1 - ax) + w[q + 1] * ax) * (1 - ay) + (w[q + G] * (1 - ax) + w[q + G + 1] * ax) * ay) / 255;
  }

  // ------------------------------------------------------------------ cut-out parts
  // A cut-out part is drawn as a piece of the picture that moves on its own, over the picture with the
  // gap behind it filled in. cutMaps() says which pixels are the piece and which are filled in behind it.
  // The piece is the shape plus a thin margin (so no rim of the shape is left behind when it moves), fading
  // out beyond that; the gap is filled only where the piece is solid, so standing still it is exactly the
  // picture (nothing shows around it, even where it joins the rest: a wrist, a neck).
  const CUT_N = 512, FILL_N = 512;
  const isCut = (p) => !!(p && p.cut && (p.amt > 0.001 || p.motion === "acted"));
  // The sizes of a cut-out's edge, in its space's units (zs: how much that space is zoomed over the fit
  // square, so they stay the same on the picture): gap, the margin the piece takes around the shape;
  // f, how far beyond that it fades out (the «soft edge»).
  function cutEdge(p) {
    const z = p.zs || 1, R = Math.sqrt(p.rx * p.ry);
    return { gap: Math.max(0.005 * z, 0.03 * R), f: Math.max(0.002 * z, 0.06 * p.soft * R) };
  }
  // Over a grid of w×h cells whose cell (i, j) is the point (x0 + (i + .5)·sx, y0 + (j + .5)·sy) of the part's
  // space: a, how much of each cell is the piece (0..255); h, how much is filled in behind it (0..255).
  const cutCache = new Map();
  function cutMaps(p, g) {
    const { w, h, x0, y0, sx, sy } = g;
    const key = [p.x, p.y, p.rx, p.ry, p.a, p.soft, p.zs || 1].map(r4).join() + "|" + p.strokes.map((s) => [r4(s.x), r4(s.y), r4(s.r), s.add ? 1 : 0].join()).join(";")
      + (p.mask ? "|" + p.mask.n + ":" + p.mask.d : "") + "|" + [w, h, x0, y0, sx, sy].map((v) => +v.toFixed(6)).join();
    const hit = cutCache.get(key);
    if (hit) return hit;
    const t0 = performance.now();
    // 1. On a grid twice as fine: inside the shape or not.
    const W2 = w * 2, H2 = h * 2, inside = new Uint8Array(W2 * H2);
    const X = (i) => x0 + ((i + 0.5) / 2) * sx, Y = (j) => y0 + ((j + 0.5) / 2) * sy;
    const col = (x) => clamp(Math.floor(((x - x0) / sx) * 2 - 0.5), 0, W2 - 1), row = (y) => clamp(Math.floor(((y - y0) / sy) * 2 - 0.5), 0, H2 - 1);
    const c = Math.cos(-p.a), s = Math.sin(-p.a);
    const ex = Math.abs(p.rx * Math.cos(p.a)) + Math.abs(p.ry * Math.sin(p.a)), ey = Math.abs(p.rx * Math.sin(p.a)) + Math.abs(p.ry * Math.cos(p.a));
    const V = p.mask ? maskField(p.mask) : null, n = p.mask ? p.mask.n : 0, M = n + 2;
    for (let j = row(p.y - ey); j <= row(p.y + ey); j++) for (let i = col(p.x - ex); i <= col(p.x + ex); i++) {
      const dx = X(i) - p.x, dy = Y(j) - p.y;
      const u = (dx * c - dy * s) / p.rx, v = (dx * s + dy * c) / p.ry;
      if (!V) { if (u * u + v * v <= 1) inside[j * W2 + i] = 1; continue; }
      if (Math.abs(u) >= 1 || Math.abs(v) >= 1) continue;
      const fx = ((u + 1) / 2) * n + 0.5, fy = ((v + 1) / 2) * n + 0.5;
      const a = Math.min(M - 2, Math.floor(fx)), b = Math.min(M - 2, Math.floor(fy)), ax = fx - a, ay = fy - b, q = b * M + a;
      if ((V[q] * (1 - ax) + V[q + 1] * ax) * (1 - ay) + (V[q + M] * (1 - ax) + V[q + M + 1] * ax) * ay > 0.5) inside[j * W2 + i] = 1;
    }
    // The brush, in order (as in weightMap: where its weight is over a half).
    for (const st of p.strokes) {
      const cx = p.x + st.x, cy = p.y + st.y, R = 0.85 * st.r;
      for (let j = row(cy - R); j <= row(cy + R); j++) for (let i = col(cx - R); i <= col(cx + R); i++)
        if ((X(i) - cx) ** 2 + (Y(j) - cy) ** 2 <= R * R) inside[j * W2 + i] = st.add ? 1 : 0;
    }
    // 2. Per cell: how many of its 4 samples are inside; and the box around them.
    const cov = new Uint8Array(w * h);
    let bx0 = w, bx1 = -1, by0 = h, by1 = -1;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = 2 * j * W2 + 2 * i, k = inside[q] + inside[q + 1] + inside[q + W2] + inside[q + W2 + 1];
      if (!k) continue;
      cov[j * w + i] = k;
      if (i < bx0) bx0 = i; if (i > bx1) bx1 = i; if (j < by0) by0 = j; if (j > by1) by1 = j;
    }
    const a = new Uint8Array(w * h), hm = new Uint8Array(w * h);
    const out = { a, h: hm, area: 0 };
    if (bx1 < 0) { cutCache.set(key, out); return out; }
    // 3. How far each cell is from the edge (chamfer distances, in cells), near the shape only.
    const { f, gap } = cutEdge(p), su = Math.sqrt(sx * sy);
    const m = Math.ceil((gap + f) / su) + 3;
    const i0 = Math.max(0, bx0 - m), i1 = Math.min(w - 1, bx1 + m), j0 = Math.max(0, by0 - m), j1 = Math.min(h - 1, by1 + m);
    const bw = i1 - i0 + 1, bh = j1 - j0 + 1, INF = 1e6;
    const dIn = new Float32Array(bw * bh), dOut = new Float32Array(bw * bh);
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const isIn = cov[(j + j0) * w + i + i0] >= 2, q = j * bw + i;
      dIn[q] = isIn ? INF : 0; dOut[q] = isIn ? 0 : INF;
    }
    chamfer(dIn, bw, bh); chamfer(dOut, bw, bh);
    // 4. The piece: solid up to gap beyond the shape's edge, then fading out over f. The gap behind it:
    // filled where the piece is solid, blending back to the picture before the piece starts to fade.
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const q = j * bw + i, Q = (j + j0) * w + i + i0, k = cov[Q];
      // Signed distance to the edge (negative inside), in picture units; partly covered cells say exactly.
      const sd = (k > 0 && k < 4 ? 0.5 - k / 4 : k ? -(dIn[q] - 0.5) : dOut[q] - 0.5) * su;
      const av = sd <= gap ? 1 : 1 - smooth((sd - gap) / f);
      a[Q] = Math.round(av * 255);
      if (sd <= 0) out.area++;
      hm[Q] = sd <= gap / 2 ? 255 : sd >= gap ? 0 : Math.round((1 - smooth((sd - gap / 2) / (gap / 2))) * 255);
    }
    out.ms = Math.round(performance.now() - t0);
    if (cutCache.size > 16) cutCache.delete(cutCache.keys().next().value);
    cutCache.set(key, out);
    return out;
  }
  // Two-pass chamfer distance (1, √2) in place: cells at 0 are the source.
  function chamfer(d, w, h) {
    const D2 = Math.SQRT2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = j * w + i; let v = d[q];
      if (!v) continue;
      if (i > 0) v = Math.min(v, d[q - 1] + 1);
      if (j > 0) { v = Math.min(v, d[q - w] + 1); if (i > 0) v = Math.min(v, d[q - w - 1] + D2); if (i < w - 1) v = Math.min(v, d[q - w + 1] + D2); }
      d[q] = v;
    }
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
      const q = j * w + i; let v = d[q];
      if (!v) continue;
      if (i < w - 1) v = Math.min(v, d[q + 1] + 1);
      if (j < h - 1) { v = Math.min(v, d[q + w] + 1); if (i < w - 1) v = Math.min(v, d[q + w + 1] + D2); if (i > 0) v = Math.min(v, d[q + w - 1] + D2); }
      d[q] = v;
    }
  }
  // What decides the gap of a list of parts (equal keys → equal gaps).
  const holeKey = (list) => list.filter(isCut).map((p) => [p.x, p.y, p.rx, p.ry, p.a, p.soft].map(r4).join() + ";" + p.strokes.map((s) => [r4(s.x), r4(s.y), r4(s.r), s.add ? 1 : 0].join()).join(";")
    + (p.mask ? ":" + p.mask.n + ":" + p.mask.d : "")).join("|");

  // ------------------------------------------------------------------ filling in the gap
  // Fills the gap (hole[q] = 1) of a W×H picture (rgba bytes, changed in place) from what is around it.
  // First a smooth blend of the colours at its edge (push-pull); unless quick, then patches of the picture
  // nearby are copied in and blended, coarse to fine (PatchMatch, as in «content-aware fill»), so the gap
  // takes the texture around it instead of a smear. A generator: it yields its progress (0..1) now and then,
  // so the caller can let the page breathe. Returns some numbers for the log.
  function* inpaint(rgba, hole, W, H, quick) {
    const I = new Float32Array(W * H * 4), K = new Uint8Array(W * H);
    let holeN = 0;
    for (let q = 0; q < W * H; q++) {
      const a = rgba[q * 4 + 3] / 255;
      I[q * 4] = rgba[q * 4] * a; I[q * 4 + 1] = rgba[q * 4 + 1] * a; I[q * 4 + 2] = rgba[q * 4 + 2] * a; I[q * 4 + 3] = rgba[q * 4 + 3];
      K[q] = hole[q] ? 0 : 1;
      if (hole[q]) holeN++;
    }
    const stats = { w: W, h: H, hole: holeN, levels: 0, sources: 0 };
    const finish = () => {
      for (let q = 0; q < W * H; q++) {
        if (K[q]) continue;
        const a = I[q * 4 + 3];
        rgba[q * 4 + 3] = Math.round(a);
        for (let k = 0; k < 3; k++) rgba[q * 4 + k] = a > 0.5 ? Math.round(clamp((I[q * 4 + k] * 255) / a, 0, 255)) : 0;
      }
      return stats;
    };
    if (!holeN) return finish();
    if (quick || holeN === W * H) { pushPull(I, K, W, H); return finish(); }
    // The pyramid: each level half the size; a cell is known when all four below it are.
    const lv = [{ w: W, h: H, I, K }];
    {
      const d = new Float32Array(W * H);
      for (let q = 0; q < W * H; q++) d[q] = K[q] ? 0 : 1e6;
      chamfer(d, W, H);
      let far = 0;
      for (let q = 0; q < W * H; q++) if (!K[q] && d[q] > far) far = d[q];
      // Coarse enough that the gap is a few cells across (or the picture is small).
      while (far / 2 ** (lv.length - 1) > 2.5 && Math.min(W, H) / 2 ** lv.length >= 16) {
        const a = lv[lv.length - 1], w2 = Math.ceil(a.w / 2), h2 = Math.ceil(a.h / 2);
        const I2 = new Float32Array(w2 * h2 * 4), K2 = new Uint8Array(w2 * h2);
        for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
          let n = 0, tot = 0;
          const acc = [0, 0, 0, 0];
          for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
            const X = 2 * x + dx, Y = 2 * y + dy;
            if (X >= a.w || Y >= a.h) continue;
            tot++;
            const q = Y * a.w + X;
            if (!a.K[q]) continue;
            n++;
            for (let k = 0; k < 4; k++) acc[k] += a.I[q * 4 + k];
          }
          const q2 = y * w2 + x;
          if (n) for (let k = 0; k < 4; k++) I2[q2 * 4 + k] = acc[k] / n;
          K2[q2] = n === tot ? 1 : 0;
        }
        lv.push({ w: w2, h: h2, I: I2, K: K2 });
      }
    }
    stats.levels = lv.length;
    const rand = rng(12345);
    // Work estimate, for the progress: gap size × passes, per level.
    const passes = (L) => (L === lv.length - 1 ? 5 : L === 0 ? 2 : 3);
    let total = 0, done = 0;
    for (let L = 0; L < lv.length; L++) { let n = 0; for (let q = 0; q < lv[L].w * lv[L].h; q++) if (!lv[L].K[q]) n++; lv[L].holeN = n; total += n * passes(L) * 3; }
    let prev = null;
    for (let L = lv.length - 1; L >= 0; L--) {
      const { w, h, I: J, K: KK } = lv[L];
      if (L === lv.length - 1) pushPull(J, KK, w, h);
      else {
        // The coarser result, enlarged into the gap.
        const p = lv[L + 1];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const q = y * w + x;
          if (KK[q]) continue;
          const fx = clamp((x + 0.5) / 2 - 0.5, 0, p.w - 1), fy = clamp((y + 0.5) / 2 - 0.5, 0, p.h - 1);
          const x0 = Math.min(p.w - 2, Math.floor(fx)), y0 = Math.min(p.h - 2, Math.floor(fy));
          const ax = p.w > 1 ? fx - x0 : 0, ay = p.h > 1 ? fy - y0 : 0, Q = Math.max(0, y0) * p.w + Math.max(0, x0);
          for (let k = 0; k < 4; k++) {
            const v00 = p.I[Q * 4 + k], v10 = p.I[(Q + (p.w > 1 ? 1 : 0)) * 4 + k], v01 = p.I[(Q + (p.h > 1 ? p.w : 0)) * 4 + k], v11 = p.I[(Q + (p.w > 1 ? 1 : 0) + (p.h > 1 ? p.w : 0)) * 4 + k];
            J[q * 4 + k] = (v00 * (1 - ax) + v10 * ax) * (1 - ay) + (v01 * (1 - ax) + v11 * ax) * ay;
          }
        }
      }
      const r = w >= 200 ? 3 : 2;
      const res = yield* patchLevel(lv[L], r, prev, rand, passes(L), (n) => { done += n; return Math.min(0.99, done / total); }, L === 0);
      if (L === 0) stats.sources = res ? res.sources : 0;
      prev = res;
    }
    return finish();
  }
  // Fills the gap of one level with patches from around it: a few rounds of «find the best matching patch
  // for every spot» (PatchMatch) and «each pixel of the gap = the blend of the patches over it».
  function* patchLevel(lvl, r, coarse, rand, rounds, tick, sharp) {
    const { w, h, I, K } = lvl;
    // Count of gap pixels in any box (summed-area table), to tell where whole patches fit.
    const S = new Int32Array((w + 1) * (h + 1));
    let gx0 = w, gx1 = -1, gy0 = h, gy1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const g = K[y * w + x] ? 0 : 1;
      if (g) { if (x < gx0) gx0 = x; if (x > gx1) gx1 = x; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y; }
      S[(y + 1) * (w + 1) + x + 1] = g + S[y * (w + 1) + x + 1] + S[(y + 1) * (w + 1) + x] - S[y * (w + 1) + x];
    }
    if (gx1 < 0) return null;
    const box = (x0, y0, x1, y1) => S[(y1 + 1) * (w + 1) + x1 + 1] - S[y0 * (w + 1) + x1 + 1] - S[(y1 + 1) * (w + 1) + x0] + S[y0 * (w + 1) + x0];
    // Sources: whole patches of the picture near the gap (its own surroundings look most like what is behind).
    let reach = Math.max(gx1 - gx0, gy1 - gy0, Math.round(0.15 * Math.max(w, h))) + 2 * r;
    let sx0, sx1, sy0, sy1, valid, nValid;
    for (let tries = 0; tries < 2; tries++) {
      sx0 = Math.max(r, gx0 - reach); sx1 = Math.min(w - 1 - r, gx1 + reach); sy0 = Math.max(r, gy0 - reach); sy1 = Math.min(h - 1 - r, gy1 + reach);
      valid = new Uint8Array(w * h); nValid = 0;
      for (let y = sy0; y <= sy1; y++) for (let x = sx0; x <= sx1; x++) if (!box(x - r, y - r, x + r, y + r)) { valid[y * w + x] = 1; nValid++; }
      if (nValid >= 64) break;
      reach = Math.max(w, h);
    }
    if (nValid < 8) return null;
    const vlist = new Int32Array(nValid);
    for (let q = 0, k = 0; q < w * h; q++) if (valid[q]) vlist[k++] = q;
    // Targets: every spot whose patch covers some of the gap.
    const tlist = [];
    for (let y = Math.max(0, gy0 - r); y <= Math.min(h - 1, gy1 + r); y++) for (let x = Math.max(0, gx0 - r); x <= Math.min(w - 1, gx1 + r); x++)
      if (box(Math.max(0, x - r), Math.max(0, y - r), Math.min(w - 1, x + r), Math.min(h - 1, y + r))) tlist.push(y * w + x);
    const nT = tlist.length, nnf = new Int32Array(w * h).fill(-1), cost = new Float32Array(w * h);
    // Patch distance (sum of squared differences), giving up once over `best`.
    const dist = (p, q, best) => {
      const px = p % w, py = (p - px) / w, qx = q % w, qy = (q - qx) / w;
      let d = 0;
      for (let oy = -r; oy <= r; oy++) {
        const y = py + oy;
        if (y < 0 || y >= h) continue;
        for (let ox = -r; ox <= r; ox++) {
          const x = px + ox;
          if (x < 0 || x >= w) continue;
          const i = (y * w + x) * 4, j = ((qy + oy) * w + qx + ox) * 4;
          const a = I[i] - I[j], b = I[i + 1] - I[j + 1], c = I[i + 2] - I[j + 2], e = I[i + 3] - I[j + 3];
          d += a * a + b * b + c * c + e * e;
        }
        if (d > best) return d;
      }
      return d;
    };
    const randValid = () => vlist[Math.floor(rand() * nValid)];
    // Start from the coarser level's matches (twice as far), else anywhere.
    for (const p of tlist) {
      let q = -1;
      if (coarse) {
        const x = p % w, y = (p - x) / w, cq = coarse.nnf[Math.min(coarse.h - 1, y >> 1) * coarse.w + Math.min(coarse.w - 1, x >> 1)];
        if (cq >= 0) {
          const cx = cq % coarse.w, cy = (cq - cx) / coarse.w, X = 2 * cx + (x & 1), Y = 2 * cy + (y & 1);
          if (X < w && Y < h && valid[Y * w + X]) q = Y * w + X;
        }
      }
      nnf[p] = q >= 0 ? q : randValid();
    }
    const R0 = Math.max(sx1 - sx0, sy1 - sy0);
    const acc = new Float32Array(w * h * 4), wsum = new Float32Array(w * h);
    let left = 0;
    for (let round = 0; round < rounds; round++) {
      for (const p of tlist) cost[p] = dist(p, nnf[p], Infinity);
      for (let it = 0; it < 2; it++) {
        const fw = it % 2 === 0, dd = fw ? 1 : -1;
        for (let k = 0; k < nT; k++) {
          const p = tlist[fw ? k : nT - 1 - k], x = p % w, y = (p - x) / w;
          let best = nnf[p], bc = cost[p];
          // Neighbours' matches, shifted by one: good matches spread.
          for (const [nx, ny] of [[x - dd, y], [x, y - dd]]) {
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const nq = nnf[ny * w + nx];
            if (nq < 0) continue;
            const qx = (nq % w) + (x - nx), qy = ((nq - (nq % w)) / w) + (y - ny);
            if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
            const q = qy * w + qx;
            if (q === best || !valid[q]) continue;
            const c = dist(p, q, bc);
            if (c < bc) { bc = c; best = q; }
          }
          // Random tries around the best so far, closer and closer.
          const bx = best % w, by = (best - bx) / w;
          for (let rad = R0; rad >= 1; rad = Math.floor(rad / 2)) {
            const qx = clamp(Math.round(bx + (2 * rand() - 1) * rad), sx0, sx1), qy = clamp(Math.round(by + (2 * rand() - 1) * rad), sy0, sy1);
            const q = qy * w + qx;
            if (q === best || !valid[q]) continue;
            const c = dist(p, q, bc);
            if (c < bc) { bc = c; best = q; }
          }
          nnf[p] = best; cost[p] = bc;
          if (++left >= 512) { const f = tick(left); left = 0; yield f; }
        }
      }
      // Vote: each gap pixel is the blend of the patches over it, the better matches counting more.
      const sorted = Float32Array.from(tlist, (p) => cost[p]).sort();
      const s2 = Math.max(1, sorted[Math.floor(0.75 * (nT - 1))] / ((2 * r + 1) ** 2)) * 2;
      acc.fill(0); wsum.fill(0);
      for (const p of tlist) {
        const px = p % w, py = (p - px) / w, q = nnf[p], qx = q % w, qy = (q - qx) / w;
        const wt = Math.exp(-cost[p] / ((2 * r + 1) ** 2) / s2) + 1e-6;
        for (let oy = -r; oy <= r; oy++) {
          const y = py + oy;
          if (y < 0 || y >= h) continue;
          for (let ox = -r; ox <= r; ox++) {
            const x = px + ox;
            if (x < 0 || x >= w || K[y * w + x]) continue;
            const t = y * w + x, j = ((qy + oy) * w + qx + ox) * 4;
            acc[t * 4] += wt * I[j]; acc[t * 4 + 1] += wt * I[j + 1]; acc[t * 4 + 2] += wt * I[j + 2]; acc[t * 4 + 3] += wt * I[j + 3];
            wsum[t] += wt;
          }
        }
      }
      // The very last time, each pixel takes the middle of its own best patch (blended a little with the
      // vote where neighbouring matches disagree), which keeps the texture crisp.
      const last = sharp && round === rounds - 1;
      for (let y = gy0; y <= gy1; y++) for (let x = gx0; x <= gx1; x++) {
        const t = y * w + x;
        if (K[t] || !wsum[t]) continue;
        if (last && nnf[t] >= 0) {
          const j = nnf[t] * 4;
          for (let k = 0; k < 4; k++) I[t * 4 + k] = 0.75 * I[j + k] + 0.25 * (acc[t * 4 + k] / wsum[t]);
          continue;
        }
        for (let k = 0; k < 4; k++) I[t * 4 + k] = acc[t * 4 + k] / wsum[t];
      }
      const f = tick(left + T); left = 0;
      yield f;
    }
    return { w, h, nnf, sources: nValid };
  }
  // Smooth fill (push-pull): the gap takes the colours at its edge, blended across.
  function pushPull(I, K, w, h) {
    const lv = [{ w, h, C: I, Wt: Float32Array.from(K) }];
    while (lv[lv.length - 1].w > 1 || lv[lv.length - 1].h > 1) {
      const a = lv[lv.length - 1], w2 = Math.ceil(a.w / 2), h2 = Math.ceil(a.h / 2);
      const C = new Float32Array(w2 * h2 * 4), Wt = new Float32Array(w2 * h2);
      let all = true;
      for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
        let ws = 0;
        const q2 = y * w2 + x;
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
          const X = 2 * x + dx, Y = 2 * y + dy;
          if (X >= a.w || Y >= a.h) continue;
          const q = Y * a.w + X, wt = a.Wt[q];
          if (!wt) continue;
          ws += wt;
          for (let k = 0; k < 4; k++) C[q2 * 4 + k] += wt * a.C[q * 4 + k];
        }
        if (ws) for (let k = 0; k < 4; k++) C[q2 * 4 + k] /= ws;
        Wt[q2] = Math.min(1, ws);
        if (Wt[q2] < 1) all = false;
      }
      lv.push({ w: w2, h: h2, C, Wt });
      if (all) break;
    }
    for (let L = lv.length - 2; L >= 0; L--) {
      const a = lv[L], p = lv[L + 1];
      for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
        const q = y * a.w + x, wt = L === 0 ? (K[q] ? 1 : 0) : a.Wt[q];
        if (wt >= 1) continue;
        const fx = clamp((x + 0.5) / 2 - 0.5, 0, p.w - 1), fy = clamp((y + 0.5) / 2 - 0.5, 0, p.h - 1);
        const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(p.w - 1, x0 + 1), y1 = Math.min(p.h - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
        for (let k = 0; k < 4; k++) {
          const up = (p.C[(y0 * p.w + x0) * 4 + k] * (1 - ax) + p.C[(y0 * p.w + x1) * 4 + k] * ax) * (1 - ay) + (p.C[(y1 * p.w + x0) * 4 + k] * (1 - ax) + p.C[(y1 * p.w + x1) * 4 + k] * ax) * ay;
          a.C[q * 4 + k] = wt * a.C[q * 4 + k] + (1 - wt) * up;
        }
      }
    }
  }
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // The picture with the gaps behind its cut-out parts filled in. src: the picture (any drawable); rect:
  // where it is in the parts' space ({ x0, y0, w, h }: view().pic for parts in fit units, or the whole square
  // for parts in sticker units). → { img: a canvas of the picture, filled in; rect, key, quick, stats }, or null
  // without cut-out parts. quick: just a smooth blend, at once (while the real one is made). Otherwise
  // it takes a moment: it lets the page breathe and says how far it got (onProgress(0..1)); signal stops it.
  // A big gap is filled in at a lower resolution (the time goes with its size; behind a big piece the fill
  // matters less than its overall look).
  const HOLE_BUDGET = 24000;
  function fillSetup(src, rect, list, n) {
    const cuts = list.filter(isCut);
    if (!cuts.length) return null;
    const holeAt = (n) => {
      const k = n / Math.max(rect.w, rect.h), W = Math.max(8, Math.round(rect.w * k)), H = Math.max(8, Math.round(rect.h * k));
      const hole = new Uint8Array(W * H), g = { w: W, h: H, x0: rect.x0, y0: rect.y0, sx: rect.w / W, sy: rect.h / H };
      let count = 0;
      for (const p of cuts) { const mp = cutMaps(p, g); for (let q = 0; q < W * H; q++) if (mp.h[q] && !hole[q]) { hole[q] = 1; count++; } }
      return { W, H, hole, count };
    };
    let hs = holeAt(n);
    if (hs.count > HOLE_BUDGET) hs = holeAt(Math.max(192, Math.round(n * Math.sqrt(HOLE_BUDGET / hs.count))));
    const { W, H, hole } = hs;
    const cv = new OffscreenCanvas(W, H), ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(src, 0, 0, W, H);
    return { cv, ctx, im: ctx.getImageData(0, 0, W, H), hole, W, H };
  }
  function fillDone(F, rect, list, quick, stats, t0) {
    F.ctx.putImageData(F.im, 0, 0);
    stats.ms = Math.round(performance.now() - t0);
    stats.quick = !!quick;
    if (!quick) log("info", "parts:fill", stats);
    return { img: F.cv, rect: { ...rect }, key: holeKey(list) + (quick ? "|q" : "|g") + ":" + ++fillIds, quick: !!quick, stats };
  }
  let fillIds = 0;
  function fillNow(src, rect, list, quick = true, n = quick ? 256 : FILL_N) {
    const t0 = performance.now(), F = fillSetup(src, rect, list, n);
    if (!F) return null;
    const it = inpaint(F.im.data, F.hole, F.W, F.H, quick);
    let r = it.next();
    while (!r.done) r = it.next();
    return fillDone(F, rect, list, quick, r.value, t0);
  }
  async function fill(src, rect, list, { n = FILL_N, onProgress, signal } = {}) {
    const t0 = performance.now(), F = fillSetup(src, rect, list, n);
    if (!F) return null;
    const it = inpaint(F.im.data, F.hole, F.W, F.H, false);
    let r = { done: false }, last = 0;
    while (!r.done) {
      const s0 = performance.now();
      while (!r.done && performance.now() - s0 < 14) { r = it.next(); if (!r.done) last = r.value; }
      if (r.done) break;
      if (onProgress) onProgress(last);
      await new Promise((res) => setTimeout(res, 0));
      if (signal && signal.aborted) throw new DOMException("Stopped", "AbortError");
    }
    return fillDone(F, rect, list, false, r.value, t0);
  }
  // Where a filled-in picture made in fit units is, seen from the sticker square of a framing:
  // fill coordinates = square coordinates × [kx, ky] + [ox, oy].
  function fillTf(F, crop, dims) {
    const v = view(crop, dims), r = F.rect;
    return [1 / (v.z * r.w), 1 / (v.z * r.h), (v.pcx - 0.5 / v.z - r.x0) / r.w, (v.pcy - 0.5 / v.z - r.y0) / r.h];
  }

  // ------------------------------------------------------------------ motion
  const rnd = (n, k) => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  // Smooth random value in -1..1 that repeats every N steps.
  function noise(x, k, N) {
    const i = Math.floor(x), f = x - i;
    const a = 2 * rnd(((i % N) + N) % N, k) - 1, b = 2 * rnd((((i + 1) % N) + N) % N, k) - 1;
    return a + (b - a) * smooth(f);
  }
  const WOBBLE_HZ = 4.5, WOBBLE_TAU = 0.22, WOBBLE_PEAK = Math.exp(-1 / (4 * WOBBLE_HZ * WOBBLE_TAU));
  // A kick that wobbles and dies out (jelly), and one that goes out and comes back.
  const hOsc = (tau) => (tau < 0 ? 0 : (Math.exp(-tau / WOBBLE_TAU) * Math.sin(2 * Math.PI * WOBBLE_HZ * tau)) / WOBBLE_PEAK);
  const hOne = (tau, decay = 0.18) => (tau < 0 ? 0 : tau < 0.07 ? smooth(tau / 0.07) : Math.exp(-(tau - 0.07) / decay));

  // Moments where the sound hits: attacks in its loudness curve (sampled CURVE_FPS times a second).
  function onsets(curve, L) {
    if (!curve || curve.length < 4) return null;
    const n = Math.min(curve.length, Math.ceil(L * CURVE_FPS));
    const on = new Float32Array(n);
    let top = 0;
    for (let i = 1; i < n; i++) {
      const before = Math.max(curve[i - 1], i > 1 ? curve[i - 2] : 0, i > 2 ? curve[i - 3] : 0);
      on[i] = Math.max(0, curve[i] - before);
      top = Math.max(top, on[i]);
    }
    if (top < 0.03) return [];
    const out = [];
    let last = -1;
    for (let i = 1; i < n; i++) {
      if (on[i] < Math.max(0.03, 0.3 * top)) continue;
      if (on[i] < on[i - 1] || (i + 1 < n && on[i] < on[i + 1])) continue;
      const t = i / CURVE_FPS;
      if (last >= 0 && t - last < 0.16) continue;
      out.push(t);
      last = t;
    }
    return out;
  }

  // The rhythm of a part at time t: y is the main movement (-1..1 for back-and-forth motions, 0..1 for
  // the others), q the landing squash (Bounce), n a random tremble (Shake), ph the wave's travel.
  function drive(pp, t, P) {
    const L = P.L, m = pp.motion;
    const cyc = Math.max(1, Math.round(pp.speed * L)), f = cyc / L;
    const opp = pp.opp;
    let ph = (t * f + (opp ? 0.5 : 0)) % 1;
    const out = { y: 0, q: 0, nx: 0, ny: 0, nr: 0, ph };
    const sign = opp ? -1 : 1;
    const shakeN = () => {
      const rate = Math.max(4, 8 * pp.speed), N = Math.max(2, Math.round(rate * L));
      const x = (t / L) * N;
      out.nx = noise(x, 1, N); out.ny = noise(x, 2, N); out.nr = noise(x, 3, N);
    };
    if (pp.when === "steady") {
      switch (m) {
        case "jiggle": { let y = 0; for (let j = 0; j < 6; j++) y += hOsc(ph / f + j / f); out.y = sign * y; break; }
        case "bounce": out.y = Math.sin(Math.PI * ph); out.q = Math.pow(1 - out.y, 8); break;
        case "swing": out.y = sign * Math.sin(2 * Math.PI * ph); break;
        case "pulse": case "stretch": out.y = 0.5 - 0.5 * Math.cos(2 * Math.PI * ph); break;
        case "shake": out.y = 1; shakeN(); if (opp) { out.nx = -out.nx; out.ny = -out.ny; out.nr = -out.nr; } break;
        case "wave": out.y = 1; break;
      }
      return out;
    }
    if (pp.when === "sound") {
      const e = curveAt(P.curve, t);
      switch (m) {
        case "jiggle": { const c2 = Math.max(1, Math.round(WOBBLE_HZ * L)); out.y = sign * e * Math.sin((2 * Math.PI * c2 * t) / L); break; }
        case "swing": out.y = sign * e; break;
        case "shake": out.y = e; shakeN(); break;
        default: out.y = e;
      }
      return out;
    }
    // On the beat / on the extra sounds: a kick at each hit (the loop's last hits carry over to its start).
    let K = pp.when === "hits" ? P.hits : P.beats;
    if (opp && (m === "pulse" || m === "stretch" || m === "bounce")) K = K.filter((_, i) => i % 2 === 1);
    let y = 0, q = 0;
    for (const k0 of K) for (const k of [k0, k0 - L]) {
      const tau = t - k;
      if (tau < 0 || tau > 2.5) continue;
      if (m === "jiggle") y += hOsc(tau);
      else if (m === "bounce") {
        const H = 0.32;
        if (tau < H) y = Math.max(y, Math.sin((Math.PI * tau) / H));
        else if (tau < H + 0.12) q = Math.max(q, Math.sin((Math.PI * (tau - H)) / 0.12));
      } else y = Math.max(y, hOne(tau, m === "shake" ? 0.3 : 0.18));
    }
    out.y = m === "jiggle" || m === "swing" ? sign * clamp(y, -1.3, 1.3) : y;
    out.q = q;
    if (m === "shake") shakeN();
    return out;
  }
  function curveAt(curve, t) {
    if (!curve || !curve.length) return 0.5 + 0.5 * Math.sin(2 * Math.PI * 2 * t); // no sound yet: a stand-in
    const i = Math.floor(t * CURVE_FPS);
    if (i >= curve.length) return 0;
    return clamp01(0.6 * curve[Math.max(0, i)] + 0.4 * curve[Math.max(0, i - 1)]);
  }

  // The part's movement as an affine map A(s) = M s + b (plus a wave), for drive d and strength k.
  // Returns [m00, m01, m10, m11, bx, by, waveAmp, wavePhase, ox, oy, ex/len, ey/len].
  function xform(pp, d, k, t) {
    const R = Math.sqrt(pp.rx * pp.ry), amt = pp.amt * k;
    const ex = Math.cos(pp.dir), ey = Math.sin(pp.dir);
    let ox = pp.x, oy = pp.y, th = 0, us = 1, sa = 1, sp = 1, tx = 0, ty = 0, wa = 0, wp = 0, wex = 0, wey = 0;
    switch (pp.motion) {
      case "jiggle": tx = ex * d.y * amt * 0.5 * R; ty = ey * d.y * amt * 0.5 * R; sa = 1 + 0.1 * amt * d.y; break;
      case "bounce":
        tx = ex * d.y * amt * 0.6 * R; ty = ey * d.y * amt * 0.6 * R;
        sa = 1 - 0.3 * amt * d.q; sp = 1 + 0.2 * amt * d.q;
        if (pp.cut) sa = Math.max(0.25, sa); // nothing holds a cut-out back: don't let it squash to nothing
        break;
      case "swing": ox = pp.px; oy = pp.py; th = d.y * Math.min(amt * 0.7, 1.75); break; // at most ~100° each way
      case "pulse": ox = pp.px; oy = pp.py; us = 1 + d.y * amt * 0.5; break;
      case "stretch": {
        ox = pp.px; oy = pp.py;
        const g = d.y * amt * 0.6;
        if (pp.squash) { sa = Math.max(0.3, 1 - g); sp = 1 + 0.15 * g; } else { sa = 1 + g; sp = 1 - 0.2 * g; }
        break;
      }
      case "shake":
        tx = d.nx * d.y * amt * 0.18 * R; ty = d.ny * d.y * amt * 0.18 * R; th = d.nr * d.y * amt * 0.12; break;
      case "wave": {
        // From the dot to the far end of the region along the arrow.
        const c = Math.cos(pp.dir - pp.a), s = Math.sin(pp.dir - pp.a);
        const half = Math.sqrt((pp.rx * c) ** 2 + (pp.ry * s) ** 2);
        const len = Math.max(0.02, (pp.x - pp.px) * ex + (pp.y - pp.py) * ey + half);
        ox = pp.px; oy = pp.py; wa = d.y * amt * 0.3 * R; wp = 2 * Math.PI * d.ph; wex = ex / len; wey = ey / len;
        break;
      }
      case "acted": {
        const pth = pp.path || [];
        const i = Math.floor(((t % pp.pathL) + pp.pathL) % pp.pathL * PATH_FPS);
        const q = pth[Math.min(pth.length - 1, i)] || [0, 0];
        tx = q[0] * k; ty = q[1] * k; break;
      }
    }
    // M = rotate(th) · scale along the arrow (sa) and across it (sp) · uniform scale (us)
    const c = Math.cos(pp.dir), s = Math.sin(pp.dir);
    const a00 = (sa * c * c + sp * s * s) * us, a01 = (sa - sp) * c * s * us, a11 = (sa * s * s + sp * c * c) * us;
    const ct = Math.cos(th), st = Math.sin(th);
    const m00 = ct * a00 - st * a01, m01 = ct * a01 - st * a11, m10 = st * a00 + ct * a01, m11 = st * a01 + ct * a11;
    const bx = ox - (m00 * ox + m01 * oy) + tx, by = oy - (m10 * ox + m11 * oy) + ty;
    return [m00, m01, m10, m11, bx, by, wa, wp, ox, oy, wex, wey];
  }
  // How far point (x, y) is moved by one part's map (without its weight).
  function moveOf(X, x, y) {
    let dx = X[0] * x + X[1] * y + X[4] - x, dy = X[2] * x + X[3] * y + X[5] - y;
    if (X[6]) {
      const l = (x - X[8]) * X[10] + (y - X[9]) * X[11];
      const n = Math.hypot(X[10], X[11]) || 1;
      const v = X[6] * Math.sin(2 * Math.PI * l - X[7]) * clamp01(l);
      dx += (-X[11] / n) * v; dy += (X[10] / n) * v;
    }
    return [dx, dy];
  }

  // Biggest move a part can make before the picture would fold over itself: the steepness of the
  // movement field (weight × move) must stay under 1. Returned as a factor (≤ 1) on its strength.
  function capFor(pp, w) {
    const states = pp.motion === "acted" ? [null]
      : pp.motion === "bounce" ? [{ y: 1, q: 0 }, { y: 0, q: 1 }]
      : pp.motion === "wave" ? [{ y: 1, ph: 0 }, { y: 1, ph: 0.25 }]
      : pp.motion === "shake" ? [{ y: 1, nx: 1, ny: 1, nr: 1 }]
      : pp.motion === "jiggle" || pp.motion === "swing" ? [{ y: 1 }, { y: -1 }] : [{ y: 1 }];
    const N = 48, h = 1 / N;
    let worst = 0;
    for (const st0 of states) {
      let Xs;
      if (st0) Xs = [xform(pp, { y: 0, q: 0, nx: 0, ny: 0, nr: 0, ph: 0, ...st0 }, 1, 0)];
      else {
        // Acted: the frames where the part is furthest from home.
        const pth = pp.path || [];
        let best = 0, bi = 0;
        for (let i = 0; i < pth.length; i++) { const m = Math.hypot(pth[i][0], pth[i][1]); if (m > best) { best = m; bi = i; } }
        Xs = [xform(pp, {}, 1, bi / PATH_FPS)];
      }
      for (const X of Xs) {
        const D = new Float32Array((N + 1) * (N + 1) * 2);
        for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
          const x = i * h, y = j * h, ww = sampleW(w, x, y), mv = moveOf(X, x, y), q = (j * (N + 1) + i) * 2;
          D[q] = ww * mv[0]; D[q + 1] = ww * mv[1];
        }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const q = (j * (N + 1) + i) * 2, qx = q + 2, qy = q + (N + 1) * 2;
          const a = (D[qx] - D[q]) / h, b = (D[qy] - D[q]) / h, c = (D[qx + 1] - D[q + 1]) / h, d = (D[qy + 1] - D[q + 1]) / h;
          worst = Math.max(worst, Math.abs(a) + Math.abs(b), Math.abs(c) + Math.abs(d));
        }
      }
    }
    return worst > 0.9 ? 0.9 / worst : 1;
  }

  // ------------------------------------------------------------------ plan and state
  let planIds = 0;
  const NO_W = new Uint8Array(G * G);
  const SQ_GRID = { w: CUT_N, h: CUT_N, x0: 0, y0: 0, sx: 1 / CUT_N, sy: 1 / CUT_N };
  // Everything that doesn't change from frame to frame. input: { curve: loudness at 30/s or null,
  // hits: times (s) when the extra sounds start, fill: the picture with the gaps behind cut-out parts filled
  // in (from fill(), with tf: its coordinates from the square's, see fillTf; without it the renderer makes a
  // quick one) }.
  function plan(sqParts, L, input = {}) {
    L = L > 0 ? L : 1;
    const curve = input.curve || null;
    const found = onsets(curve, L);
    const beats = found && found.length ? found : Array.from({ length: Math.max(1, Math.round(L * 2)) }, (_, i) => i / 2);
    const hits = (input.hits || []).filter((x) => x >= 0 && x < L);
    let hole = null, cuts = 0;
    const parts = sqParts.slice(0, MAX).map((pp) => {
      // A cut-out doesn't bend the picture (no weights) and can move as far as it likes.
      if (isCut(pp)) {
        const mp = cutMaps(pp, SQ_GRID);
        if (!hole) hole = new Uint8Array(CUT_N * CUT_N);
        for (let q = 0; q < hole.length; q++) if (mp.h[q] > hole[q]) hole[q] = mp.h[q];
        cuts++;
        return { ...pp, cut: true, w: NO_W, ca: mp.a, cap: 1 };
      }
      const w = weightMap(pp);
      return { ...pp, cut: false, w, cap: pp.amt > 0.001 || pp.motion === "acted" ? capFor(pp, w) : 0 };
    });
    const fill = cuts && input.fill && input.fill.img ? { img: input.fill.img, tf: input.fill.tf || [1, 1, 0, 0], key: input.fill.key || "" } : null;
    return { id: ++planIds, L, curve, beats, hits: hits.length ? hits : beats, parts, cuts, hole, fill, holeKey: cuts ? holeKey(sqParts) : "" };
  }
  // The warp at time t: 12 numbers per part, and a key (equal keys → equal pictures).
  function stateAt(P, t) {
    const X = new Float32Array(MAX * 12);
    const keys = [];
    P.parts.forEach((pp, k) => {
      const x = pp.cap > 0 ? xform(pp, drive(pp, t, P), pp.cap, t) : [1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 12; i++) X[k * 12 + i] = r4(x[i]);
      keys.push(Array.from(X.subarray(k * 12, k * 12 + 8)).join(","));
    });
    return { X, n: P.parts.length, key: P.id + ":" + keys.join("|") };
  }
  // Where the picture point shown at (x, y) comes from: solves s + move(s) = (x, y).
  function sourceOf(P, S, x, y) {
    let sx = x, sy = y;
    for (let it = 0; it < 12; it++) {
      let dx = 0, dy = 0;
      for (let k = 0; k < S.n; k++) {
        const ww = sampleW(P.parts[k].w, sx, sy);
        if (ww <= 0) continue;
        const mv = moveOf(S.X.subarray(k * 12, k * 12 + 12), sx, sy);
        dx += ww * mv[0]; dy += ww * mv[1];
      }
      sx = x - dx; sy = y - dy;
    }
    return [sx, sy];
  }

  // ------------------------------------------------------------------ drawing (GPU)
  const VS = "attribute vec2 p; varying vec2 uv; void main(){ uv = vec2((p.x + 1.0) * 0.5, (1.0 - p.y) * 0.5); gl_Position = vec4(p, 0.0, 1.0); }";
  // The picture is bent by the parts (disp); then, if there are cut-out parts, the gaps behind them show the
  // filled-in picture (fil, where the hole map c1.b says) and each piece is laid on top where it has moved.
  const FS = `precision highp float;
varying vec2 uv;
uniform sampler2D img, w0, w1, c0, c1, fil;
uniform vec4 M[${MAX}], T[${MAX}], V[${MAX}];
uniform float cut[${MAX}];
uniform vec4 ftf;
uniform int n, ncut;
vec2 wave(vec2 s, vec4 t, vec4 v) {
  if (t.z == 0.0) return vec2(0.0);
  float l = dot(s - v.xy, v.zw);
  return normalize(vec2(-v.w, v.z)) * (t.z * sin(6.28318530718 * l - t.w) * clamp(l, 0.0, 1.0));
}
vec2 disp(vec2 s) {
  vec4 a = texture2D(w0, s), b = texture2D(w1, s);
  vec2 d = vec2(0.0);
  for (int k = 0; k < ${MAX}; k++) {
    if (k >= n) break;
    float ww = k == 0 ? a.r : k == 1 ? a.g : k == 2 ? a.b : k == 3 ? a.a : k == 4 ? b.r : b.g;
    if (ww <= 0.0) continue;
    vec4 m = M[k], t = T[k], v = V[k];
    vec2 mv = vec2(m.x * s.x + m.y * s.y, m.z * s.x + m.w * s.y) + t.xy - s + wave(s, t, v);
    d += ww * mv;
  }
  return d;
}
void main() {
  vec2 s = uv;
  for (int i = 0; i < 12; i++) s = uv - disp(s);
  vec4 col = vec4(0.0);
  if (s.x >= 0.0 && s.y >= 0.0 && s.x <= 1.0 && s.y <= 1.0) {
    col = texture2D(img, s);
    if (ncut > 0) {
      float hh = texture2D(c1, s).b;
      if (hh > 0.0) {
        vec2 f = s * ftf.xy + ftf.zw;
        vec4 fc = f.x >= 0.0 && f.y >= 0.0 && f.x <= 1.0 && f.y <= 1.0 ? texture2D(fil, f) : vec4(0.0);
        col = mix(col, fc, hh);
      }
    }
  }
  if (ncut > 0) for (int k = 0; k < ${MAX}; k++) {
    if (k >= n) break;
    if (cut[k] < 0.5) continue;
    vec4 m = M[k], t = T[k], v = V[k];
    float det = m.x * m.w - m.y * m.z;
    if (abs(det) < 1e-5) continue;
    vec4 mi = vec4(m.w, -m.y, -m.z, m.x) / det;
    vec2 r = uv - t.xy;
    vec2 q = vec2(mi.x * r.x + mi.y * r.y, mi.z * r.x + mi.w * r.y);
    if (t.z != 0.0) for (int i = 0; i < 6; i++) { r = uv - t.xy - wave(q, t, v); q = vec2(mi.x * r.x + mi.y * r.y, mi.z * r.x + mi.w * r.y); }
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) continue;
    vec4 ca = texture2D(c0, q), cb = texture2D(c1, q);
    float al = k == 0 ? ca.r : k == 1 ? ca.g : k == 2 ? ca.b : k == 3 ? ca.a : k == 4 ? cb.r : cb.g;
    if (al <= 0.0) continue;
    vec4 pc = texture2D(img, q) * al;
    col = pc + col * (1.0 - pc.a);
  }
  gl_FragColor = col;
}`;
  function glSetup(canvas) {
    let gl = null;
    if (!WAAS.parts || !WAAS.parts._noGL) {
      try { gl = canvas.getContext("webgl", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, alpha: true }); } catch (e) { gl = null; }
    }
    if (!gl) return null;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("shader: " + gl.getShaderInfoLog(s));
      return s;
    };
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "p");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const tex = () => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      };
      const u = (name) => gl.getUniformLocation(prog, name);
      const R = { gl, prog, img: tex(), w0: tex(), w1: tex(), c0: tex(), c1: tex(), fil: tex(), uM: u("M"), uT: u("T"), uV: u("V"), uN: u("n"),
        uCut: u("cut"), uNcut: u("ncut"), uFtf: u("ftf"), lastImg: null, lastImgKey: null, lastPlan: 0, lastFill: null };
      gl.uniform1i(u("img"), 0); gl.uniform1i(u("w0"), 1); gl.uniform1i(u("w1"), 2);
      gl.uniform1i(u("c0"), 3); gl.uniform1i(u("c1"), 4); gl.uniform1i(u("fil"), 5);
      // Until there are cut-out parts, their units hold a blank pixel (never an empty unit).
      [[3, R.c0], [4, R.c1], [5, R.fil]].forEach(([k, t]) => {
        gl.activeTexture(gl.TEXTURE0 + k);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      });
      gl.activeTexture(gl.TEXTURE0);
      return R;
    } catch (e) {
      log("warn", "parts:gl", String(e && e.message || e));
      return null;
    }
  }
  function glDraw(R, img, imgKey, P, S, F) {
    const gl = R.gl;
    if (R.lastImg !== img || R.lastImgKey !== imgKey) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, R.img);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      R.lastImg = img; R.lastImgKey = imgKey;
    }
    if (R.lastPlan !== P.id) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      for (let t = 0; t < 2; t++) {
        const data = new Uint8Array(G * G * 4);
        for (let c = 0; c < 4; c++) {
          const pp = P.parts[t * 4 + c];
          if (!pp) continue;
          for (let q = 0; q < G * G; q++) data[q * 4 + c] = pp.w[q];
        }
        gl.activeTexture(t ? gl.TEXTURE2 : gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, t ? R.w1 : R.w0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, G, G, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      }
      // Cut-out pieces (parts 0-3, 4-5) and the gap behind them (c1.b).
      if (P.cuts) {
        for (let t = 0; t < 2; t++) {
          const data = new Uint8Array(CUT_N * CUT_N * 4);
          for (let c = 0; c < 4; c++) {
            const k = t * 4 + c, src = k < MAX ? (P.parts[k] && P.parts[k].cut ? P.parts[k].ca : null) : null;
            if (src) for (let q = 0; q < src.length; q++) data[q * 4 + c] = src[q];
          }
          if (t === 1) for (let q = 0; q < P.hole.length; q++) data[q * 4 + 2] = P.hole[q];
          gl.activeTexture(t ? gl.TEXTURE4 : gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, t ? R.c1 : R.c0);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, CUT_N, CUT_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        }
      }
      R.lastPlan = P.id;
    }
    if (P.cuts && F && R.lastFill !== F.img) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, R.fil);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, F.img);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      R.lastFill = F.img;
    }
    const M = new Float32Array(MAX * 4), T = new Float32Array(MAX * 4), V = new Float32Array(MAX * 4);
    for (let k = 0; k < MAX; k++) for (let i = 0; i < 4; i++) {
      M[k * 4 + i] = S.X[k * 12 + i]; T[k * 4 + i] = S.X[k * 12 + 4 + i]; V[k * 4 + i] = S.X[k * 12 + 8 + i];
    }
    gl.uniform4fv(R.uM, M); gl.uniform4fv(R.uT, T); gl.uniform4fv(R.uV, V);
    gl.uniform1i(R.uN, S.n);
    gl.uniform1i(R.uNcut, P.cuts || 0);
    gl.uniform1fv(R.uCut, new Float32Array(MAX).map((_, k) => (P.parts[k] && P.parts[k].cut ? 1 : 0)));
    gl.uniform4fv(R.uFtf, new Float32Array(F ? F.tf : [1, 1, 0, 0]));
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ------------------------------------------------------------------ drawing (without a GPU)
  // Same maths on the processor: the source point is solved on a coarse grid and interpolated.
  // Bilinear lookup (texel centres) in an rgba byte image, premultiplied, into c (0..255).
  function sampleRGBA(d, w, h, x, y, c) {
    const fx = clamp(x * w - 0.5, 0, w - 1), fy = clamp(y * h - 0.5, 0, h - 1);
    const x0 = Math.min(w - 2, Math.floor(fx)), y0 = Math.min(h - 2, Math.floor(fy)), bx = fx - x0, by = fy - y0;
    const p0 = (y0 * w + x0) * 4, p1 = p0 + 4, p2 = p0 + w * 4, p3 = p2 + 4;
    const k0 = ((1 - bx) * (1 - by) * d[p0 + 3]) / 255, k1 = ((bx * (1 - by)) * d[p1 + 3]) / 255, k2 = (((1 - bx) * by) * d[p2 + 3]) / 255, k3 = ((bx * by) * d[p3 + 3]) / 255;
    c[0] = d[p0] * k0 + d[p1] * k1 + d[p2] * k2 + d[p3] * k3;
    c[1] = d[p0 + 1] * k0 + d[p1 + 1] * k1 + d[p2 + 1] * k2 + d[p3 + 1] * k3;
    c[2] = d[p0 + 2] * k0 + d[p1 + 2] * k1 + d[p2 + 2] * k2 + d[p3 + 2] * k3;
    c[3] = (k0 + k1 + k2 + k3) * 255;
  }
  // Bilinear lookup in a one-channel map of n×n bytes, as 0..1.
  function sampleMap(m, n, x, y) {
    const fx = clamp(x * n - 0.5, 0, n - 1), fy = clamp(y * n - 0.5, 0, n - 1);
    const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fy)), ax = fx - i, ay = fy - j, q = j * n + i;
    return ((m[q] * (1 - ax) + m[q + 1] * ax) * (1 - ay) + (m[q + n] * (1 - ax) + m[q + n + 1] * ax) * ay) / 255;
  }
  function cpuDraw(ctx, img, P, S, side, F) {
    const src = new OffscreenCanvas(side, side), sctx = src.getContext("2d", { willReadFrequently: true });
    sctx.drawImage(img, 0, 0, side, side);
    const sd = sctx.getImageData(0, 0, side, side).data;
    const out = ctx.createImageData(side, side), od = out.data;
    const step = Math.max(2, Math.round(side / 96)), GN = Math.ceil(side / step) + 1;
    const gx = new Float32Array(GN * GN), gy = new Float32Array(GN * GN);
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const s = sourceOf(P, S, Math.min(1, (i * step) / side), Math.min(1, (j * step) / side));
      gx[j * GN + i] = s[0]; gy[j * GN + i] = s[1];
    }
    // Cut-out parts: the filled-in picture, and each piece's way back from where it is shown (inverse map).
    let fp = null;
    const pieces = [];
    if (P.cuts && F && F.img) {
      if (!F.px) { const c = F.img.getContext("2d", { willReadFrequently: true }); F.px = { d: c.getImageData(0, 0, F.img.width, F.img.height).data, w: F.img.width, h: F.img.height }; }
      fp = F.px;
      P.parts.forEach((pp, k) => {
        if (!pp.cut || k >= S.n) return;
        const X = S.X.subarray(k * 12, k * 12 + 12), det = X[0] * X[3] - X[1] * X[2];
        if (Math.abs(det) < 1e-5) return;
        const en = Math.hypot(X[10], X[11]) || 1;
        pieces.push({ a: pp.ca, X, i00: X[3] / det, i01: -X[1] / det, i10: -X[2] / det, i11: X[0] / det, nx: -X[11] / en, ny: X[10] / en });
      });
    }
    const c = [0, 0, 0, 0], e = [0, 0, 0, 0];
    for (let y = 0; y < side; y++) {
      const fj = (y + 0.5) / step, j = Math.min(GN - 2, Math.floor(fj)), ay = fj - j;
      for (let x = 0; x < side; x++) {
        const fi = (x + 0.5) / step, i = Math.min(GN - 2, Math.floor(fi)), ax = fi - i, q = j * GN + i;
        const sx = (gx[q] * (1 - ax) + gx[q + 1] * ax) * (1 - ay) + (gx[q + GN] * (1 - ax) + gx[q + GN + 1] * ax) * ay;
        const sy = (gy[q] * (1 - ax) + gy[q + 1] * ax) * (1 - ay) + (gy[q + GN] * (1 - ax) + gy[q + GN + 1] * ax) * ay;
        c[0] = c[1] = c[2] = c[3] = 0;
        if (sx >= 0 && sy >= 0 && sx <= 1 && sy <= 1) {
          // Bilinear, weighted by alpha so see-through edges don't darken.
          sampleRGBA(sd, side, side, sx, sy, c);
          if (fp) {
            const hh = sampleMap(P.hole, CUT_N, sx, sy);
            if (hh > 0) {
              const u = sx * F.tf[0] + F.tf[2], v = sy * F.tf[1] + F.tf[3];
              if (u >= 0 && v >= 0 && u <= 1 && v <= 1) sampleRGBA(fp.d, fp.w, fp.h, u, v, e); else e[0] = e[1] = e[2] = e[3] = 0;
              for (let k = 0; k < 4; k++) c[k] += (e[k] - c[k]) * hh;
            }
          }
        }
        if (pieces.length) {
          const ux = (x + 0.5) / side, uy = (y + 0.5) / side;
          for (const pc of pieces) {
            const X = pc.X;
            let rx = ux - X[4], ry = uy - X[5];
            let qx = pc.i00 * rx + pc.i01 * ry, qy = pc.i10 * rx + pc.i11 * ry;
            if (X[6]) for (let it = 0; it < 6; it++) {
              const l = (qx - X[8]) * X[10] + (qy - X[9]) * X[11], wv = X[6] * Math.sin(2 * Math.PI * l - X[7]) * clamp01(l);
              rx = ux - X[4] - pc.nx * wv; ry = uy - X[5] - pc.ny * wv;
              qx = pc.i00 * rx + pc.i01 * ry; qy = pc.i10 * rx + pc.i11 * ry;
            }
            if (qx < 0 || qy < 0 || qx > 1 || qy > 1) continue;
            const al = sampleMap(pc.a, CUT_N, qx, qy);
            if (al <= 0) continue;
            sampleRGBA(sd, side, side, qx, qy, e);
            const k = 1 - (e[3] * al) / 255;
            for (let t = 0; t < 4; t++) c[t] = e[t] * al + c[t] * k;
          }
        }
        if (c[3] > 0.5) {
          const o = (y * side + x) * 4;
          od[o] = (c[0] * 255) / c[3]; od[o + 1] = (c[1] * 255) / c[3]; od[o + 2] = (c[2] * 255) / c[3]; od[o + 3] = c[3];
        }
      }
    }
    ctx.putImageData(out, 0, 0);
  }

  // ------------------------------------------------------------------ renderers
  // A renderer draws the bent picture on its own canvas (a page canvas for the preview, or offscreen).
  // A phone keeps only a few GPU contexts: when it drops one (the oldest, often the preview's), lost() says so
  // and the caller makes a new renderer. release() frees the context at once.
  function renderer(canvas) {
    let R, cpuCtx = null, lost = false, qf = null;
    // The filled-in picture behind cut-out parts: the plan's, or a quick one of this picture meanwhile.
    const fillOf = (img, imgKey, P) => {
      if (!P.cuts) return null;
      if (P.fill) return P.fill;
      if (qf && qf.img === img && qf.imgKey === imgKey && qf.hk === P.holeKey) return qf.F;
      const f = fillNow(img, { x0: 0, y0: 0, w: 1, h: 1 }, P.parts, true);
      qf = { img, imgKey, hk: P.holeKey, F: f && { img: f.img, tf: [1, 1, 0, 0], key: f.key } };
      return qf.F;
    };
    if (canvas.addEventListener) canvas.addEventListener("webglcontextlost", () => { lost = true; log("warn", "parts:gl-lost", { side: canvas.width }); });
    const self = {
      canvas,
      gpu: () => (R === undefined ? (R = glSetup(canvas)) : R) !== null,
      lost: () => lost || !!(R && R.gl.isContextLost()),
      // img: the square picture (any drawable); imgKey: changes when its content does. null: the context is lost.
      draw(img, imgKey, P, S) {
        if (R === undefined) R = glSetup(canvas);
        if (R) {
          if (self.lost()) return null;
          glDraw(R, img, imgKey, P, S, fillOf(img, imgKey, P));
          return canvas;
        }
        if (!cpuCtx) cpuCtx = canvas.getContext("2d");
        cpuDraw(cpuCtx, img, P, S, canvas.width, fillOf(img, imgKey, P));
        return canvas;
      },
      release() {
        if (R && !self.lost()) { const x = R.gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); }
        lost = true;
      },
    };
    return self;
  }
  // For the converter: one offscreen renderer per size, reused (and released, not left to pile up).
  const offs = new Map();
  function render(img, P, S, side) {
    let r = offs.get(side);
    if (r && r.rd.lost()) { offs.delete(side); r = null; }
    if (!r) {
      if (offs.size > 2) { for (const o of offs.values()) o.rd.release(); offs.clear(); }
      r = { rd: renderer(new OffscreenCanvas(side, side)), key: null };
      offs.set(side, r);
    }
    if (r.key !== S.key || r.img !== img) {
      if (!r.rd.draw(img, null, P, S)) {
        // Lost meanwhile: once more on a new one.
        offs.delete(side);
        r = { rd: renderer(new OffscreenCanvas(side, side)), key: null };
        offs.set(side, r);
        r.rd.draw(img, null, P, S);
      }
      r.key = S.key; r.img = img;
    }
    return r.rd.canvas;
  }

  WAAS.parts = {
    MAX, AMT_MAX, MOTIONS, WHENS, SPEED_MIN, SPEED_MAX, PATH_FPS, CURVE_FPS, G,
    make, normalize, normalizePart, active, summary, motionOf, view, toSquare,
    fromMask, jointOf, outline, covers, maskBits, MASK_N,
    weightMap, ovalWeight, onsets, plan, stateAt, sourceOf, renderer, render,
    CUT_N, FILL_N, isCut, cutMaps, holeKey, fill, fillNow, fillTf, inpaint,
    _noGL: false,
  };
})();
