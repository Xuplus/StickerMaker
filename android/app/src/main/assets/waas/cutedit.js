// Adjusting a photo's cut-out: taking a person out, keeping only one, bringing something back.
// The mask is the photo's own alpha (w × h bytes, 255 = stays). Shapes are bitmaps of the fit square (N × N:
// the photo centred in a square, as in parts.js and smart.js), so they are coarser than the mask: they only
// decide what goes, and the edges the phone cut stay as fine as they were.
//
//   grid(mask, w, h, N)          what stays, as an N × N bitmap
//   pieces(bits, N)              its separate pieces: { lab, list: [{ id, area }] } big → small
//   apply(mask, w, h, shape, N, op, start)   a new mask. op: "remove" the shape, keep "only" it, "bring" it
//                                back (start: a mask whose finer edges are used where it has the shape)
//   share(mask)                  how much of the photo stays (0..1)
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  if (WAAS.cutedit) return;

  // Where the photo sits in the fit square.
  const place = (w, h) => { const L = Math.max(w, h); return { L, x: (L - w) / 2, y: (L - h) / 2 }; };

  function grid(mask, w, h, N) {
    const { L, x: ox, y: oy } = place(w, h), out = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = Math.floor(((i + 0.5) / N) * L - ox), y = Math.floor(((j + 0.5) / N) * L - oy);
      if (x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] >= 128) out[j * N + i] = 1;
    }
    return out;
  }

  function pieces(bits, N) {
    const lab = new Int32Array(N * N), stack = [], list = [];
    for (let q0 = 0; q0 < N * N; q0++) {
      if (!bits[q0] || lab[q0]) continue;
      const id = list.length + 1;
      let area = 0;
      lab[q0] = id; stack.push(q0);
      while (stack.length) {
        const q = stack.pop(), x = q % N, y = (q - x) / N;
        area++;
        for (let v = Math.max(0, y - 1); v <= Math.min(N - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(N - 1, x + 1); u++) {
          const t = v * N + u;
          if (bits[t] && !lab[t]) { lab[t] = id; stack.push(t); }
        }
      }
      list.push({ id, area });
    }
    list.sort((a, b) => b.area - a.area);
    return { lab, list };
  }

  // Cells within r of a set cell.
  function near(bits, N, r) {
    const g = new Float64Array(N * N);
    for (let q = 0; q < N * N; q++) g[q] = bits[q] ? 0 : 1e20;
    WAAS.fx.distance(g, N, N);
    const out = new Uint8Array(N * N);
    for (let q = 0; q < N * N; q++) out[q] = g[q] <= r * r ? 1 : 0;
    return out;
  }
  // Without anything thinner than about 2r: the rim a shape leaves behind is thin, a person is not.
  function open(bits, N, r) {
    const inv = bits.map((b) => (b ? 0 : 1)), rim = near(inv, N, r);
    return near(rim.map((b) => (b ? 0 : 1)), N, r + 0.5).map((b, q) => (b && bits[q] ? 1 : 0));
  }

  // An N × N bitmap as smooth w × h alpha.
  function up(bits, N, w, h) {
    let a = Float32Array.from(bits);
    for (let pass = 0; pass < 2; pass++) {
      const b = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let s = 0;
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) s += a[Math.min(N - 1, Math.max(0, y + v)) * N + Math.min(N - 1, Math.max(0, x + u))];
        b[y * N + x] = s / 9;
      }
      a = b;
    }
    const { L, x: ox, y: oy } = place(w, h), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(N - 1, Math.max(0, ((y + 0.5 + oy) / L) * N - 0.5)), y0 = Math.floor(fy), y1 = Math.min(N - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.min(N - 1, Math.max(0, ((x + 0.5 + ox) / L) * N - 0.5)), x0 = Math.floor(fx), x1 = Math.min(N - 1, x0 + 1), tx = fx - x0;
        const v = (a[y0 * N + x0] * (1 - tx) + a[y0 * N + x1] * tx) * (1 - ty) + (a[y1 * N + x0] * (1 - tx) + a[y1 * N + x1] * tx) * ty;
        const t = Math.min(1, Math.max(0, (v - 0.35) / 0.3));
        out[y * w + x] = Math.round(255 * t * t * (3 - 2 * t));
      }
    }
    return out;
  }

  function apply(mask, w, h, shape, N, op, start) {
    const P = N * N, r = Math.max(2, Math.round(N * 0.016)), kept = grid(mask, w, h, N), out = Uint8Array.from(mask);
    const by = near(shape, N, r);
    if (op === "bring") {
      // The shape, and the thin gap between it and what is already there.
      const gap = near(kept, N, r), bg = open(kept.map((b, q) => (b || shape[q] ? 0 : 1)), N, r), add = new Uint8Array(P);
      for (let q = 0; q < P; q++) add[q] = shape[q] || (by[q] && gap[q] && !kept[q] && !bg[q]) ? 1 : 0;
      const A = up(add, N, w, h), S = start && up(near(add, N, r), N, w, h);
      for (let q = 0; q < out.length; q++) out[q] = Math.max(out[q], A[q], S ? Math.min(S[q], start[q]) : 0);
      return out;
    }
    const rest = open(kept.map((b, q) => (b && !shape[q] ? 1 : 0)), N, r), go = new Uint8Array(P);
    for (let q = 0; q < P; q++) {
      if (!kept[q]) continue;
      const mine = shape[q] || (by[q] && !rest[q]); // the shape and its thin rim (hair, a soft edge)
      go[q] = (op === "remove" ? mine : !mine) ? 1 : 0;
    }
    // Crumbs left next to what went go too.
    let total = 0;
    const stay = new Uint8Array(P);
    for (let q = 0; q < P; q++) if (kept[q]) { total++; if (!go[q]) stay[q] = 1; }
    const pc = pieces(stay, N), edge = near(go, N, 1.5), touch = new Set();
    for (let q = 0; q < P; q++) if (stay[q] && edge[q]) touch.add(pc.lab[q]);
    const crumbs = new Set(pc.list.filter((p) => p.area < total * 0.005 && touch.has(p.id)).map((p) => p.id));
    if (crumbs.size) for (let q = 0; q < P; q++) if (crumbs.has(pc.lab[q])) { go[q] = 1; stay[q] = 0; }
    // Past the edge of what goes (its soft border), never into what stays.
    const wide = near(go, N, 3), R = up(wide.map((b, q) => (b && !stay[q] ? 1 : 0)), N, w, h);
    for (let q = 0; q < out.length; q++) out[q] = Math.min(out[q], 255 - R[q]);
    return out;
  }

  function share(mask) {
    let n = 0;
    for (let q = 0; q < mask.length; q++) if (mask[q] > 127) n++;
    return n / mask.length;
  }

  WAAS.cutedit = { grid, pieces, apply, share };
})();
