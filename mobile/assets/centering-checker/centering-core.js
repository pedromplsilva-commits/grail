/*!
 * centering-core.js: trading card centering measurement, no dependencies.
 * Works in the browser, a Web Worker or Node. Input: any {width, height, data: RGBA Uint8(Clamped)Array}.
 *
 *   const r = CenteringCore.analyze(imageData, { size: 'std' });
 *   const m = CenteringCore.measure(r);                    // ratios, mm, worst point, ± margin
 *   const g = CenteringCore.grade(mFront, mBack, { cardType: 'tcg' }); // per grader
 *
 * Coordinates: r.lines are positions in r.rect (the straightened card plus a margin), measured on
 * pixel boundaries. L/R are x, T/B are y. Each side has an outer line (cut edge) and an inner line
 * (printed border). Border width = distance between them.
 */
(function (root) {
  'use strict';
  const SIZES = { std: [63, 88], small: [59, 86] };
  const SIDES = ['L', 'R', 'T', 'B'];
  const PAD_MM = 6;

  // ---------- small maths ----------
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function solve(A, b) { const n = b.length; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;[A[i], A[p]] = [A[p], A[i]];[b[i], b[p]] = [b[p], b[i]]; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i] } } const x = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i] } return x }
  function homog(P, Q) { const A = [], b = []; for (let i = 0; i < 4; i++) { const { x, y } = P[i], u = Q[i].x, v = Q[i].y; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v) } return solve(A, b) }
  function fitLine(pts, hz) {
    const f = p => { let n = p.length, sx = 0, sy = 0, sxx = 0, sxy = 0; for (const q of p) { const u = hz ? q.x : q.y, v = hz ? q.y : q.x; sx += u; sy += v; sxx += u * u; sxy += u * v } const d = n * sxx - sx * sx; const a = d ? (n * sxy - sx * sy) / d : 0; return { a, b: (sy - a * sx) / n } };
    if (pts.length < 3) return null; let L = f(pts);
    for (let it = 0; it < 2; it++) { const r = pts.map(q => ({ q, e: Math.abs((hz ? q.y : q.x) - (L.a * (hz ? q.x : q.y) + L.b)) })).sort((m, n) => m.e - n.e); L = f(r.slice(0, Math.max(3, Math.floor(r.length * .75))).map(o => o.q)) }
    return L;
  }
  const meet = (h, v) => { const x = (v.a * h.b + v.b) / (1 - h.a * v.a); return { x, y: h.a * x + h.b } };
  function otsu(h, n) { let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i]; let sB = 0, wB = 0, best = 0, t = 0; for (let i = 0; i < 256; i++) { wB += h[i]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += i * h[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; t = i } } return t }
  function morph(m, w, h, dil) { const o = new Uint8Array(m.length); for (let y = 0; y < h; y++)for (let x = 0; x < w; x++) { let v = dil ? 0 : 1; for (let dy = -1; dy <= 1; dy++)for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; const p = (yy < 0 || xx < 0 || yy >= h || xx >= w) ? 0 : m[yy * w + xx]; if (dil) v |= p; else v &= p } o[y * w + x] = v } return o }
  function samp(D, x, y) { const W = D.width, H = D.height, d = D.data; x = Math.max(0, Math.min(W - 1.001, x)); y = Math.max(0, Math.min(H - 1.001, y)); const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * W + x0) * 4, j = i + W * 4, o = [0, 0, 0]; for (let c = 0; c < 3; c++)o[c] = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[j + c] * (1 - fx) + d[j + 4 + c] * fx) * fy; return o }
  const cdiff = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  function sub(P, k) { const a = P[k - 1], b = P[k], c = P[k + 1], d = a - 2 * b + c; return d ? Math.max(-.5, Math.min(.5, .5 * (a - c) / d)) : 0 }
  function shrink(D, w, h) { // area-average downscale
    const W = D.width, H = D.height, s = D.data, o = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) { const y0 = Math.floor(y * H / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / h)); for (let x = 0; x < w; x++) { const x0 = Math.floor(x * W / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / w)); let r = 0, g = 0, b = 0, n = 0; for (let yy = y0; yy < y1; yy++)for (let xx = x0; xx < x1; xx++) { const i = (yy * W + xx) * 4; r += s[i]; g += s[i + 1]; b += s[i + 2]; n++ } const q = (y * w + x) * 4; o[q] = r / n; o[q + 1] = g / n; o[q + 2] = b / n; o[q + 3] = 255 } }
    return { width: w, height: h, data: o };
  }


  // ---------- 1b. Edge-based card finder (robust to dark borders, busy backgrounds, sleeves and holders) ----------
  // Straight edges are collected with an orientation-aware Hough transform; pairs of near-parallel lines are combined into
  // quadrilaterals; each is scored by how much of its perimeter is backed by real edges. The best card-shaped one wins.
  function findCardEdges(D, size) {
    const W = D.width, H = D.height, sc = Math.min(1, 520 / Math.max(W, H)), w = Math.max(16, Math.round(W * sc)), h = Math.max(16, Math.round(H * sc));
    const sm = shrink(D, w, h).data, n = w * h, bl = new Float32Array(n * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let t = 0, k = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx)); t += sm[(yy * w + xx) * 4 + c]; k++ } bl[(y * w + x) * 3 + c] = t / k }
    const mag = new Float32Array(n), gxA = new Float32Array(n), gyA = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let bm = 0, bx = 0, by = 0;
      for (let c = 0; c < 3; c++) { const p = (i, j) => bl[((y + j) * w + x + i) * 3 + c];
        const gx = (p(1, -1) + 2 * p(1, 0) + p(1, 1)) - (p(-1, -1) + 2 * p(-1, 0) + p(-1, 1)), gy = (p(-1, 1) + 2 * p(0, 1) + p(1, 1)) - (p(-1, -1) + 2 * p(0, -1) + p(1, -1)), m = gx * gx + gy * gy;
        if (m > bm) { bm = m; bx = gx; by = gy } }
      const i = y * w + x; mag[i] = Math.sqrt(bm); gxA[i] = bx; gyA[i] = by }
    const srt = Array.from(mag).filter(v => v > 0).sort((a, b) => a - b), thr = Math.max(40, srt[Math.floor(srt.length * .86)] || 40);
    // Hough with orientation voting
    const diag = Math.ceil(Math.hypot(w, h)), NR = 2 * diag + 1, NT = 180, acc = new Float32Array(NT * NR), cs = [], sn = [];
    for (let t = 0; t < NT; t++) { cs.push(Math.cos(t * Math.PI / NT)); sn.push(Math.sin(t * Math.PI / NT)) }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, m = mag[i]; if (m < thr) continue;
      let t0 = Math.round(Math.atan2(gyA[i], gxA[i]) * NT / Math.PI); t0 = ((t0 % NT) + NT) % NT;
      for (let d = -3; d <= 3; d++) { const t = (t0 + d + NT) % NT, r = Math.round(x * cs[t] + y * sn[t]) + diag; acc[t * NR + r] += Math.min(m, thr * 3) } }
    const lines = [], A = acc.slice();
    for (let k = 0; k < 70; k++) { let bi = 0, bv = 0; for (let i = 0; i < A.length; i++) if (A[i] > bv) { bv = A[i]; bi = i }
      if (!bv || (lines.length && bv < lines[0].v * .03)) break; const t = Math.floor(bi / NR), r = bi % NR - diag; lines.push({ t, r, v: bv, nx: cs[t], ny: sn[t] });
      for (let dt = -6; dt <= 6; dt++) { const tt = (t + dt + NT) % NT, flip = (t + dt < 0 || t + dt >= NT) ? -1 : 1; for (let dr = -7; dr <= 7; dr++) { const rr = flip * r + dr + diag; if (rr >= 0 && rr < NR) A[tt * NR + rr] = 0 } } }
    // parallel pairs
    const pairs = [], minSep = Math.min(w, h) * .1;
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const a = lines[i], b = lines[j], dot = a.nx * b.nx + a.ny * b.ny;
      if (Math.abs(dot) < Math.cos(12 * Math.PI / 180)) continue; const sep = Math.abs(a.r - Math.sign(dot) * b.r); if (sep < minSep) continue; pairs.push([a, b]) }
    const meetL = (a, b) => { const det = a.nx * b.ny - a.ny * b.nx; if (Math.abs(det) < 1e-6) return null; return { x: (a.r * b.ny - a.ny * b.r) / det, y: (a.nx * b.r - a.r * b.nx) / det } };
    const ca = size[0] / size[1], cands = [];
    const supp = (P, Q) => { const L = Math.hypot(Q.x - P.x, Q.y - P.y), nx = -(Q.y - P.y) / L, ny = (Q.x - P.x) / L; let hit = 0, N = 0;
      for (let k = 0; k < 36; k++) { const t = .12 + .76 * k / 35, px = P.x + (Q.x - P.x) * t, py = P.y + (Q.y - P.y) * t; N++;
        for (let o = -2; o <= 2; o++) { const x = Math.round(px + nx * o), y = Math.round(py + ny * o); if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue; const i = y * w + x;
          if (mag[i] >= thr * .4 && Math.abs(gxA[i] * nx + gyA[i] * ny) / (mag[i] || 1) > .9) { hit++; break } } }
      return hit / N };
    for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) { const [a, b] = pairs[i], [c, d] = pairs[j], cosAng = Math.abs(a.nx * c.nx + a.ny * c.ny);
      if (cosAng > Math.cos(65 * Math.PI / 180)) continue; // roughly perpendicular
      const P = [meetL(a, c), meetL(c, b), meetL(b, d), meetL(d, a)]; if (P.some(p => !p)) continue;
      if (P.some(p => p.x < -w * .04 || p.y < -h * .04 || p.x > w * 1.04 || p.y > h * 1.04)) continue;
      const cx = P.reduce((s, p) => s + p.x, 0) / 4, cy = P.reduce((s, p) => s + p.y, 0) / 4; P.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
      let area = 0; for (let k = 0; k < 4; k++) { const p = P[k], q = P[(k + 1) % 4]; area += p.x * q.y - q.x * p.y } area = Math.abs(area) / 2; if (area < n * .04) continue;
      const sl = [0, 1, 2, 3].map(k => dist(P[k], P[(k + 1) % 4])), as = Math.min(sl[0] + sl[2], sl[1] + sl[3]) / Math.max(sl[0] + sl[2], sl[1] + sl[3]);
      if (as < .5 || as > .86 || Math.max(sl[0] / sl[2], sl[2] / sl[0], sl[1] / sl[3], sl[3] / sl[1]) > 1.45) continue;
      let badAng = false; for (let k = 0; k < 4; k++) { const a0 = P[(k + 3) % 4], b0 = P[k], c0 = P[(k + 1) % 4], v1x = a0.x - b0.x, v1y = a0.y - b0.y, v2x = c0.x - b0.x, v2y = c0.y - b0.y, cA = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y)); if (Math.abs(cA) > Math.cos(70 * Math.PI / 180)) badAng = true } if (badAng) continue;
      const sup = [0, 1, 2, 3].map(k => supp(P[k], P[(k + 1) % 4])), ms = Math.min(...sup);
      if (ms < .25) continue; cands.push({ P, area, as, ms, avg: sup.reduce((s, v) => s + v, 0) / 4 }) }
    const rate = Q => { const P = Q.map(p => ({ x: (p.x + .5) * sc - .5, y: (p.y + .5) * sc - .5 })); let area = 0; for (let k = 0; k < 4; k++) { const p = P[k], q = P[(k + 1) % 4]; area += p.x * q.y - q.x * p.y } area = Math.abs(area) / 2;
      const sl = [0, 1, 2, 3].map(k => dist(P[k], P[(k + 1) % 4])), as = Math.min(sl[0] + sl[2], sl[1] + sl[3]) / Math.max(sl[0] + sl[2], sl[1] + sl[3]), sup = [0, 1, 2, 3].map(k => supp(P[k], P[(k + 1) % 4])), ms = Math.min(...sup);
      return { ms, area: area / n, as, sc: ms * area * Math.exp(-Math.pow((as - ca) / .1, 2)) * (.5 + .5 * sup.reduce((s, v) => s + v, 0) / 4) / n } };
    if (!cands.length) return { c: null, rate };
    const inside = (p, Q) => { let s = 0; for (let k = 0; k < 4; k++) { const a = Q[k], b = Q[(k + 1) % 4], cr = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); if (cr !== 0) { if (s && Math.sign(cr) !== s) return false; s = Math.sign(cr) } } return true };
    // score: all four sides must be backed by edges (min support), bigger is better, card proportions preferred
    for (const c of cands) c.sc = c.ms * c.area * Math.exp(-Math.pow((c.as - ca) / .1, 2)) * (.5 + .5 * c.avg);
    const strong = cands.filter(c => c.ms >= .3);
    let best = (strong.length ? strong : cands).sort((p, q) => q.sc - p.sc)[0];
    // a holder around the card (toploader, sleeve, bag): prefer a centred, more card-shaped quad inside it
    const cen = Q => ({ x: Q.reduce((s, p) => s + p.x, 0) / 4, y: Q.reduce((s, p) => s + p.y, 0) / 4 });
    for (let it = 0; it < 2; it++) { const bc = cen(best.P), inner = (strong.length ? strong : cands).filter(c => c !== best && c.area / best.area > .42 && c.area / best.area < .86 && c.P.every(p => inside(p, best.P)) && dist(cen(c.P), bc) < Math.sqrt(best.area) * .12 && Math.abs(c.as - ca) + .02 <= Math.abs(best.as - ca) && c.ms >= .4).sort((p, q) => q.area - p.area)[0]; if (inner) best = inner; else break }
    const order = Q => { let TL, TR, BR, BL, a = 1e9, b = -1e9, c = -1e9, d = 1e9; for (const p of Q) { const s = p.x + p.y, df = p.x - p.y; if (s < a) { a = s; TL = p } if (s > b) { b = s; BR = p } if (df > c) { c = df; TR = p } if (df < d) { d = df; BL = p } } return [TL, TR, BR, BL] };
    let C = order(best.P); if (new Set(C).size < 4) C = best.P;
    C = C.map(p => ({ x: (p.x + .5) / sc - .5, y: (p.y + .5) / sc - .5 }));
    for (let it = 0; it < 2; it++) C = refineCorners(D, C, Math.ceil(2.5 / sc) + 3 - it * Math.ceil(1.2 / sc));
    const R = rate(C); return { c: C, score: best.ms, area: best.area / n, as: best.as, sc: R.sc, ms: R.ms, rate };
  }

  // ---------- 1. Find the card's cut edges in the photo ----------
  // Two independent finders: colour blob (great on plain mats) and straight-edge lines (busy backgrounds, sleeves, dark-on-dark).
  // Each answer is rated by how well all four sides sit on real edges; the better one wins.
  function findCard(D, size, opt = {}) {
    let a = findCardBlob(D, size, opt);
    if (opt.live) return a;
    let e; try { e = findCardEdges(D, size) } catch (_) { return a }
    if (!e || !e.c) return a;
    if (a.slab) { if (e.rate(a.slab).ms >= .45) return a; a = { c: a.slab, tight: false } } // a "slab" whose outline isn't on real edges was a sleeve or toploader
    const pa = Math.min(D.width, D.height) / Math.max(D.width, D.height), scanLike = Math.abs(pa - size[0] / size[1]) < .025;
    if (a.tight) return (e.ms >= .5 && e.area >= .2 && (!scanLike || e.area < .8 && e.ms >= .85)) ? { c: e.c, tight: false, by: 'edges' } : { ...a, hint: e.ms >= .5 && e.area >= .2 && e.area < .85 ? e.c : null };
    const ra = e.rate(a.c);
    if (ra.ms < .75 && e.sc > ra.sc * 1.15 || ra.ms < .3 && e.ms >= .4 || ra.area < e.area * .4 && e.ms >= .9) {
      const sl = [0, 1, 2, 3].map(k => dist(e.c[k], e.c[(k + 1) % 4])), sh = Math.min((sl[0] + sl[2]) / 2, (sl[1] + sl[3]) / 2) / Math.max((sl[0] + sl[2]) / 2, (sl[1] + sl[3]) / 2);
      if (sh > .5 && sh < .675) { const inner = findInSlab(D, e.c, sh, size); if (inner) return { c: inner, tight: false, slab: e.c } }
      return { c: e.c, tight: false, by: 'edges' } }
    return a;
  }
  function findCardBlob(D, size, opt = {}) {
    const W = D.width, H = D.height, full = [{ x: 0, y: 0 }, { x: W - 1, y: 0 }, { x: W - 1, y: H - 1 }, { x: 0, y: H - 1 }];
    const sc = Math.min(1, 480 / Math.max(W, H)), w = Math.max(8, Math.round(W * sc)), h = Math.max(8, Math.round(H * sc));
    const d = shrink(D, w, h).data, n = w * h;
    const fb = Math.max(2, Math.round(Math.min(w, h) * .03)), R = [], G = [], B = [];
    for (let y = 0; y < h; y++)for (let x = 0; x < w; x++)if (x < fb || y < fb || x >= w - fb || y >= h - fb) { const i = (y * w + x) * 4; R.push(d[i]); G.push(d[i + 1]); B.push(d[i + 2]) }
    const med = a => { a.sort((p, q) => p - q); return a[a.length >> 1] }; const br = med(R), bg = med(G), bb = med(B);
    const dv = new Float32Array(n), hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) { const r = d[i * 4] - br, g = d[i * 4 + 1] - bg, b = d[i * 4 + 2] - bb, v = Math.sqrt(r * r + g * g + b * b); dv[i] = v; hist[Math.min(255, v * 255 / 442 | 0)]++ }
    function blob(thr, r = 1) {
      let m = new Uint8Array(n); for (let i = 0; i < n; i++)m[i] = dv[i] > thr ? 1 : 0;
      for (let i = 0; i < r; i++)m = morph(m, w, h, 0); for (let i = 0; i < r; i++)m = morph(m, w, h, 1);
      const lab = new Int32Array(n), st = new Int32Array(n); let id = 0, best = 0, bestN = 0;
      for (let i = 0; i < n; i++) {
        if (!m[i] || lab[i]) continue; id++; let sp = 0, cnt = 0; st[sp++] = i; lab[i] = id;
        while (sp) {
          const p = st[--sp]; cnt++; const x = p % w;
          if (x > 0 && m[p - 1] && !lab[p - 1]) { lab[p - 1] = id; st[sp++] = p - 1 }
          if (x < w - 1 && m[p + 1] && !lab[p + 1]) { lab[p + 1] = id; st[sp++] = p + 1 }
          if (p >= w && m[p - w] && !lab[p - w]) { lab[p - w] = id; st[sp++] = p - w }
          if (p < n - w && m[p + w] && !lab[p + w]) { lab[p + w] = id; st[sp++] = p + w }
        }
        if (cnt > bestN) { bestN = cnt; best = id }
      }
      let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let y = 0; y < h; y++)for (let x = 0; x < w; x++)if (lab[y * w + x] === best) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
      return { lab, best, bestN, x0, x1, y0, y1 };
    }
    let thr = Math.max(28, otsu(hist, n) * 442 / 255), B1 = blob(thr);
    if (B1.bestN < n * .04) return { c: full, tight: true };
    { // light card on a light surface: a faint uniform band around the first find means the card is bigger
      const { x0, x1, y0, y1 } = B1, rw = Math.max(3, Math.round((x1 - x0) * .05)), ring = [];
      for (let y = Math.max(fb, y0 - rw); y <= Math.min(h - 1 - fb, y1 + rw); y++)for (let x = Math.max(fb, x0 - rw); x <= Math.min(w - 1 - fb, x1 + rw); x++)if (x < x0 || x > x1 || y < y0 || y > y1) ring.push(dv[y * w + x]);
      if (ring.length > 50) {
        ring.sort((p, q) => p - q); const md = ring[ring.length >> 1];
        if (md > 10 && md < thr * .85) { const B2 = blob(Math.max(9, md * .55), 2), g = B2.bestN / B1.bestN, touch = B2.x0 <= fb || B2.y0 <= fb || B2.x1 >= w - 1 - fb || B2.y1 >= h - 1 - fb; if (g > 1.03 && g < 1.7 && !touch) B1 = B2 }
      }
    }
    const { lab, best, bestN, x0, x1, y0, y1 } = B1;
    const rmin = new Int32Array(h).fill(-1), rmax = new Int32Array(h).fill(-1), cmin = new Int32Array(w).fill(-1), cmax = new Int32Array(w).fill(-1);
    for (let y = 0; y < h; y++)for (let x = 0; x < w; x++)if (lab[y * w + x] === best) { if (rmin[y] < 0) rmin[y] = x; rmax[y] = x; if (cmin[x] < 0) cmin[x] = y; cmax[x] = y }
    const ia = w / h, ca = size[0] / size[1], asp = Math.min(Math.abs(ia / ca - 1), Math.abs(ia * ca - 1));
    const mg = Math.max(x0 / w, (w - 1 - x1) / w, y0 / h, (h - 1 - y1) / h);
    if (!opt.live && (bestN > n * .9 || (asp < .06 && mg < .085))) return { c: full, tight: true };
    let TL, TR, BR, BL, a = 1e9, b2 = -1e9, c2 = -1e9, d2 = 1e9;
    for (let y = 0; y < h; y++) { if (rmin[y] < 0) continue; for (const x of [rmin[y], rmax[y]]) { const s = x + y, df = x - y; if (s < a) { a = s; TL = { x, y } } if (s > b2) { b2 = s; BR = { x, y } } if (df > c2) { c2 = df; TR = { x, y } } if (df < d2) { d2 = df; BL = { x, y } } } }
    const lerp = (p, q, t) => p + (q - p) * t, P = { t: [], b: [], l: [], r: [] };
    for (let x = Math.ceil(lerp(TL.x, TR.x, .15)); x <= lerp(TL.x, TR.x, .85); x++)if (cmin[x] >= 0) P.t.push({ x, y: cmin[x] - .5 });
    for (let x = Math.ceil(lerp(BL.x, BR.x, .15)); x <= lerp(BL.x, BR.x, .85); x++)if (cmax[x] >= 0) P.b.push({ x, y: cmax[x] + .5 });
    for (let y = Math.ceil(lerp(TL.y, BL.y, .15)); y <= lerp(TL.y, BL.y, .85); y++)if (rmin[y] >= 0) P.l.push({ x: rmin[y] - .5, y });
    for (let y = Math.ceil(lerp(TR.y, BR.y, .15)); y <= lerp(TR.y, BR.y, .85); y++)if (rmax[y] >= 0) P.r.push({ x: rmax[y] + .5, y });
    const lt = fitLine(P.t, 1), lb = fitLine(P.b, 1), ll = fitLine(P.l, 0), lr = fitLine(P.r, 0);
    let C = lt && lb && ll && lr ? [meet(lt, ll), meet(lt, lr), meet(lb, lr), meet(lb, ll)] : [TL, TR, BR, BL];
    C = C.map(p => ({ x: (p.x + .5) / sc - .5, y: (p.y + .5) / sc - .5 }));
    for (let it = 0; it < 2; it++)C = refineCorners(D, C, Math.ceil(2.5 / sc) + 3 - it * Math.ceil(1.2 / sc));
    // not card-shaped while the photo itself is card-shaped: a cropped scan
    const sl = [dist(C[0], C[1]), dist(C[1], C[2]), dist(C[3], C[2]), dist(C[0], C[3])], qa = (sl[0] + sl[2]) / (sl[1] + sl[3]);
    const qerr = Math.min(Math.abs(qa / ca - 1), Math.abs(qa * ca - 1)), par = Math.max(sl[0] / sl[2], sl[2] / sl[0], sl[1] / sl[3], sl[3] / sl[1]);
    let ar = 0; for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4]; ar += p.x * q.y - q.x * p.y } ar = Math.abs(ar) / 2 / (W * H);
    if (opt.live ? (qerr > .25 || par > 1.4) : (asp < .04 && (qerr > .1 || par > 1.2 || ar > .75))) return { c: full, tight: true };
    // a graded slab is taller and narrower than a card: find the card inside the plastic
    if (!opt.live) { const sl2 = sl.slice(), sh = Math.min((sl2[0] + sl2[2]) / 2, (sl2[1] + sl2[3]) / 2) / Math.max((sl2[0] + sl2[2]) / 2, (sl2[1] + sl2[3]) / 2);
      if (sh > .5 && sh < .675) { const inner = findInSlab(D, C, sh, size); if (inner) return { c: inner, tight: false, slab: C }; } }
    return { c: C, tight: false };
  }
  // Straighten the slab, then look for the pair of straight vertical and horizontal edges that are exactly one card apart.
  function findInSlab(D, S, aspect, size) {
    const P = dist(S[0], S[1]) > dist(S[0], S[3]) ? [S[3], S[0], S[1], S[2]] : S; // portrait slab
    const Ws = 600, Hs = Math.round(Ws / aspect), h = homog([{ x: 0, y: 0 }, { x: Ws, y: 0 }, { x: Ws, y: Hs }, { x: 0, y: Hs }], P);
    const g = new Float32Array(Ws * Hs * 3);
    for (let y = 0; y < Hs; y++) for (let x = 0; x < Ws; x++) { const z = h[6] * x + h[7] * y + 1, c = samp(D, (h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z), q = (y * Ws + x) * 3; g[q] = c[0]; g[q + 1] = c[1]; g[q + 2] = c[2] }
    // step(i): mean colour just before vs just after position i along the axis — high for a real edge between two regions, low for a thin line or texture
    const step = (vertEdge, i, a0, a1, o = 4) => { const s0 = [0, 0, 0], s1 = [0, 0, 0]; let n = 0;
      for (let j = Math.floor(a0); j < a1; j += 2) { const p = vertEdge ? (j * Ws + i - o) * 3 : ((i - o) * Ws + j) * 3, q = vertEdge ? (j * Ws + i + o) * 3 : ((i + o) * Ws + j) * 3; for (let c = 0; c < 3; c++) { s0[c] += g[p + c]; s1[c] += g[q + c] } n++ }
      return n ? (Math.abs(s0[0] - s1[0]) + Math.abs(s0[1] - s1[1]) + Math.abs(s0[2] - s1[2])) / n : 0 };
    const prof = (vertEdge, a0, a1) => { const n = vertEdge ? Ws : Hs, P = new Float32Array(n); for (let i = 6; i < n - 6; i++) P[i] = step(vertEdge, i, a0, a1, 3); return P };
    const peaks = (P, a, b) => { const o = []; for (let i = Math.max(6, a | 0); i < Math.min(P.length - 6, b); i++) if (P[i] >= P[i - 1] && P[i] > P[i + 1] && P[i] > 12) o.push(i); return o.sort((p, q) => P[q] - P[p]).slice(0, 12) };
    const Pv = prof(true, Hs * .35, Hs * .9), ca = size[0] / size[1];
    let best = null, pairs = [];
    for (const x1 of peaks(Pv, Ws * .02, Ws * .3)) for (const x2 of peaks(Pv, Ws * .65, Ws * .98)) { const w = x2 - x1; if (w < Ws * .66 || w > Ws * .86) continue; pairs.push({ x1, x2, sc: Math.min(Pv[x1], Pv[x2]) }) }
    if (!pairs.length) return null;
    const top = Math.max(...pairs.map(p => p.sc));
    best = pairs.filter(p => p.sc >= top * .45).sort((p, q) => (q.x2 - q.x1) - (p.x2 - p.x1))[0]; // outermost strong pair = the cut edges
    const w = best.x2 - best.x1, hh = w / ca, Ph = prof(false, best.x1 + w * .15, best.x2 - w * .15);
    // the colour just inside the card's left edge is the card's border colour; the top and bottom edges must show the same colour inside
    const mean = (x0, x1, y0, y1) => { const m = [0, 0, 0]; let n = 0; for (let y = Math.max(0, y0 | 0); y < Math.min(Hs, y1); y += 1) for (let x = Math.max(0, x0 | 0); x < Math.min(Ws, x1); x += 2) { const q = (y * Ws + x) * 3; m[0] += g[q]; m[1] += g[q + 1]; m[2] += g[q + 2]; n++ } return n ? m.map(v => v / n) : m };
    const cd = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
    const ref = mean(best.x1 + 4, best.x1 + 9, Hs * .4, Hs * .85), xa = best.x1 + w * .2, xb = best.x2 - w * .2;
    let bh = null; const yp = peaks(Ph, Hs * .08, Hs * .99), cand = [];
    for (const y1 of yp) for (const y2 of yp) { const d = y2 - y1; if (d < hh * .85 || d > hh * 1.15) continue;
      const mt = cd(mean(xa, xb, y1 + 4, y1 + 9), ref), mb = cd(mean(xa, xb, y2 - 8, y2 - 3), ref);
      cand.push({ y1, y2, sc: Math.min(Ph[y1], Ph[y2]), cost: Math.abs(d / hh - 1) + (mt + mb) / 120 }) }
    if (cand.length) { const tp = Math.max(...cand.map(c => c.sc)); bh = cand.filter(c => c.sc >= tp * .2).sort((p, q) => p.cost - q.cost)[0] }
    if (!bh) return null;
    const map = (x, y) => { const z = h[6] * x + h[7] * y + 1; return { x: (h[0] * x + h[1] * y + h[2]) / z, y: (h[3] * x + h[4] * y + h[5]) / z } };
    let C = [map(best.x1, bh.y1), map(best.x2, bh.y1), map(best.x2, bh.y2), map(best.x1, bh.y2)];
    const R = Math.max(4, Math.round(dist(P[0], P[1]) / Ws * 3));
    for (let it = 0; it < 2; it++) C = refineCorners(D, C, it ? Math.max(3, R >> 1) : R);
    const sl = [dist(C[0], C[1]), dist(C[1], C[2]), dist(C[3], C[2]), dist(C[0], C[3])], qa = (sl[0] + sl[2]) / (sl[1] + sl[3]);
    return Math.abs(qa / ca - 1) < .08 ? C : null;
  }
  function refineCorners(D, C, R) {
    const sd = [[0, 1, 1], [1, 2, 0], [3, 2, 1], [0, 3, 0]], L = [];
    for (const [ia, ib, hz] of sd) {
      const A = C[ia], B = C[ib], dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len, pts = [];
      for (let j = 0; j < 60; j++) {
        const t = .12 + .76 * j / 59, px = A.x + dx * t, py = A.y + dy * t, pr = [];
        for (let k = -R - 1; k <= R + 1; k++)pr.push(samp(D, px + nx * k, py + ny * k));
        const g = [0]; for (let k = 1; k < pr.length - 1; k++)g.push(cdiff(pr[k - 1], pr[k + 1])); g.push(0);
        let bi = 1; for (let k = 2; k < g.length - 1; k++)if (g[k] > g[bi]) bi = k;
        if (g[bi] < 20) continue; const off = bi - (R + 1) + sub(g, bi); pts.push({ x: px + nx * off, y: py + ny * off })
      }
      L.push(fitLine(pts, hz))
    }
    if (L.some(l => !l || !isFinite(l.a))) return C;
    const N = [meet(L[0], L[3]), meet(L[0], L[1]), meet(L[2], L[1]), meet(L[2], L[3])];
    return N.every(p => isFinite(p.x) && isFinite(p.y)) && N.every((p, i) => dist(p, C[i]) < R * 2 + 4) ? N : C;
  }
  // reorder detected corners to match the user's order (same card orientation)
  function orderLike(G, C0) { let best = G, bd = 1e18; for (let k = 0; k < 4; k++) { const R = [0, 1, 2, 3].map(i => G[(i + k) % 4]), d = R.reduce((a, p, i) => a + dist(p, C0[i]), 0); if (d < bd) { bd = d; best = R } } return best }
  function orientPortrait(C) { return dist(C[0], C[1]) > dist(C[0], C[3]) * 1.05 ? [C[3], C[0], C[1], C[2]] : C }

  // ---------- 2. Straighten: card + margin, true mm scale ----------
  function rectify(D, C, size) {
    const [cw, ch] = size, top = dist(C[0], C[1]), bot = dist(C[3], C[2]), lef = dist(C[0], C[3]), rig = dist(C[1], C[2]);
    const srcppm = ((top + bot) / 2 / cw + (lef + rig) / 2 / ch) / 2;
    const ppm = Math.max(6, Math.min(16, srcppm)), W = Math.round(cw * ppm), H = Math.round(ch * ppm), pad = Math.round(PAD_MM * ppm), TW = W + 2 * pad, TH = H + 2 * pad;
    const h = homog([{ x: pad - .5, y: pad - .5 }, { x: pad + W - .5, y: pad - .5 }, { x: pad + W - .5, y: pad + H - .5 }, { x: pad - .5, y: pad + H - .5 }], C);
    const o = new Uint8ClampedArray(TW * TH * 4), s = D.data, sw = D.width, sh = D.height;
    for (let y = 0; y < TH; y++)for (let x = 0; x < TW; x++) {
      const z = h[6] * x + h[7] * y + 1; let u = (h[0] * x + h[1] * y + h[2]) / z, v = (h[3] * x + h[4] * y + h[5]) / z; const q = (y * TW + x) * 4;
      const out = u < -1 || v < -1 || u > sw || v > sh; u = Math.max(0, Math.min(sw - 1.001, u)); v = Math.max(0, Math.min(sh - 1.001, v));
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4;
      for (let c = 0; c < 3; c++)o[q + c] = (s[i + c] * (1 - fx) + s[i + 4 + c] * fx) * (1 - fy) + (s[j + c] * (1 - fx) + s[j + 4 + c] * fx) * fy;
      o[q + 3] = out ? 90 : 255;
    }
    const warn = [];
    if (Math.abs(((top + bot) / (lef + rig)) / (cw / ch) - 1) > .13) warn.push('Card shape looks off. Check the corners.');
    if (srcppm < 9) warn.push(`Low resolution (${srcppm.toFixed(1)} px/mm). Treat as a rough guide.`);
    return { rect: { width: TW, height: TH, data: o }, ppm, srcppm, pad, W, H, warn };
  }

  // ---------- 3. Lines: outer (cut edge) and inner (printed border) ----------
  // k = distance in px from the card's cut edge, inward (negative = outside the card)
  function idxFn(r, side) { const { rect, pad, W, H } = r, TW = rect.width; return side === 'L' ? (k, s) => (s * TW + pad + k) * 4 : side === 'R' ? (k, s) => (s * TW + pad + W - 1 - k) * 4 : side === 'T' ? (k, s) => ((pad + k) * TW + s) * 4 : (k, s) => ((pad + H - 1 - k) * TW + s) * 4 }
  function prof(r, side, a, b, k0, k1) {
    const d = r.rect.data, vert = side === 'L' || side === 'R', along = vert ? r.H : r.W, idx = idxFn(r, side);
    const s0 = r.pad + Math.floor(a * along), s1 = r.pad + Math.floor(b * along), step = Math.max(1, Math.floor((s1 - s0) / 260)), n = k1 - k0, P = new Float32Array(n);
    for (let s = s0; s < s1; s += step)for (let k = k0 + 1; k < k1 - 1; k++) { const i = idx(k - 1, s), j = idx(k + 1, s); P[k - k0] += Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]) }
    const Q = new Float32Array(n); for (let k = 2; k < n - 2; k++)Q[k] = (P[k - 2] + 4 * P[k - 1] + 6 * P[k] + 4 * P[k + 1] + P[k + 2]) / 16;
    return Q;
  }
  const across = (r, side) => side === 'L' || side === 'R' ? r.W : r.H;
  const kmaxOf = (r, side) => Math.floor(across(r, side) * .3);
  const posOf = (r, side, k) => side === 'L' ? r.pad + k + .5 : side === 'T' ? r.pad + k + .5 : side === 'R' ? r.pad + r.W - (k + .5) : r.pad + r.H - (k + .5);
  const kOf = (r, side, p) => side === 'L' || side === 'T' ? p - r.pad - .5 : (side === 'R' ? r.pad + r.W : r.pad + r.H) - p - .5;
  function stepMag(r, side, k) {
    const d = r.rect.data, along = side === 'L' || side === 'R' ? r.H : r.W, o = Math.max(2, Math.round(.15 * r.ppm)), idx = idxFn(r, side);
    const a = [0, 0, 0], b = [0, 0, 0]; let n = 0; if (k - o < 0) return 0;
    for (let s = r.pad + Math.floor(along * .15); s < r.pad + along * .85; s += 2) { const i = idx(k - o, s), j = idx(k + o, s); for (let c = 0; c < 3; c++) { a[c] += d[i + c]; b[c] += d[j + c] } n++ }
    return n ? (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / n : 0;
  }
  function innerCands(r, side) {
    const km = kmaxOf(r, side), P = prof(r, side, .15, .85, 0, km), k0 = Math.max(3, Math.round(.4 * r.ppm)), tol = Math.max(2, Math.round(.25 * r.ppm)); let mx = 0;
    for (let k = k0; k < km - 2; k++)mx = Math.max(mx, P[k]); const c = []; if (!mx) return c;
    const SP = []; for (let j = 0; j < 5; j++) { const q = prof(r, side, .15 + .7 * j / 5, .15 + .7 * (j + 1) / 5, 0, km), a = Array.from(q.slice(k0, km - 2)).sort((x, y) => x - y); SP.push({ q, md: Math.max(a[a.length >> 1] || 0, 1e-6) }) }
    for (let k = k0; k < km - 2; k++)if (P[k] >= P[k - 1] && P[k] > P[k + 1] && P[k] >= .06 * mx) {
      let coh = 0; for (const { q, md } of SP) { let mv = 0; for (let i = Math.max(2, k - tol); i <= Math.min(km - 3, k + tol); i++)mv = Math.max(mv, q[i]); if (mv >= 3.5 * md) coh++ }
      c.push({ k: k + sub(P, k), v: P[k] / mx, coh, st: stepMag(r, side, k) })
    }
    return c;
  }
  const strong = c => c.filter(q => q.v >= .08 && (q.coh >= 4 && q.st >= 24 || q.coh >= 3 && q.st >= 60));
  function pickPair(A, B) {
    let sa = strong(A), sb = strong(B); if (!sa.length) sa = A.filter(c => c.v >= .4); if (!sb.length) sb = B.filter(c => c.v >= .4); let best = null;
    for (const a of sa) for (const b of sb) { if (Math.max(a.k, b.k) / Math.min(a.k, b.k) > 4) continue; const s = a.k + b.k; if (!best || s < best.s) best = { a, b, s } }
    return best ? [best.a, best.b] : [sa[0] || A[0], sb[0] || B[0]];
  }
  function outerK(r, side) { // sharpen the cut edge inside the straightened image
    const R = Math.max(3, Math.round(.35 * r.ppm)), P = prof(r, side, .15, .85, -R - 2, R + 3); let bi = -1, bv = 0;
    for (let i = 2; i < P.length - 2; i++)if (P[i] > bv) { bv = P[i]; bi = i }
    if (bi < 0 || bv < 30 * 130) return -.5; // no edge (cropped scan): keep geometric edge
    return bi + sub(P, bi) - R - 2;
  }
  function segsAt(r, side, k) {
    const n = 5, w = Math.max(2, Math.round(.3 * r.ppm)), km = kmaxOf(r, side), out = [];
    for (let j = 0; j < n; j++) {
      const P = prof(r, side, .15 + .7 * j / n, .15 + .7 * (j + 1) / n, 0, km), c = Math.round(k); let bk = -1, bv = -1;
      for (let q = Math.max(2, c - w); q <= Math.min(km - 3, c + w); q++)if (P[q] > bv) { bv = P[q]; bk = q }
      out.push(posOf(r, side, bk < 0 ? k : bk + sub(P, bk)))
    }
    return out;
  }
  function detectLines(r) {
    const c = {}; for (const s of SIDES) c[s] = innerCands(r, s);
    const [l, rr] = pickPair(c.L, c.R), [t, b] = pickPair(c.T, c.B), pick = { L: l, R: rr, T: t, B: b };
    r.cands = {}; r.lines = {}; r.segs = {};
    for (const s of SIDES) {
      const ki = pick[s] ? pick[s].k : across(r, s) * .06;
      r.cands[s] = c[s].map(q => ({ ...q, pos: posOf(r, s, q.k), strong: strong([q]).length > 0 }));
      r.lines[s] = { o: posOf(r, s, outerK(r, s)), i: posOf(r, s, ki) };
      r.segs[s] = segsAt(r, s, ki);
    }
    if (SIDES.some(s => !pick[s])) r.warn.push('No clear printed border on one side (full-art card?). Place the lines by hand.');
    return r;
  }

  // ---------- public: analyse / re-straighten / edit ----------
  function analyze(D, opts = {}) {
    const size = SIZES[opts.size || 'std'] || opts.size;
    let f = opts.corners ? { c: opts.corners, tight: false } : findCard(D, size, { live: opts.live });
    if (opts.corners && opts.snap) { // user-placed corners are a hint: snap each side onto the real cut edge nearby
      const C0 = opts.corners, ppm0 = ((dist(C0[0], C0[1]) + dist(C0[3], C0[2])) / 2 / size[0] + (dist(C0[0], C0[3]) + dist(C0[1], C0[2])) / 2 / size[1]) / 2;
      let C = null;
      { // 1) detect the card again inside the area the user outlined; keep it only if it agrees with their corners
        const xs = C0.map(p => p.x), ys = C0.map(p => p.y), mx = (Math.max(...xs) - Math.min(...xs)) * .2, my = (Math.max(...ys) - Math.min(...ys)) * .2;
        const x0 = Math.max(0, Math.floor(Math.min(...xs) - mx)), y0 = Math.max(0, Math.floor(Math.min(...ys) - my)), x1 = Math.min(D.width, Math.ceil(Math.max(...xs) + mx)), y1 = Math.min(D.height, Math.ceil(Math.max(...ys) + my));
        const cw = x1 - x0, ch = y1 - y0, cd = new Uint8ClampedArray(cw * ch * 4);
        for (let y = 0; y < ch; y++) cd.set(D.data.subarray(((y + y0) * D.width + x0) * 4, ((y + y0) * D.width + x1) * 4), y * cw * 4);
        const g = findCard({ width: cw, height: ch, data: cd }, size, { live: true });
        if (!g.tight) { const G = orderLike(g.c.map(p => ({ x: p.x + x0, y: p.y + y0 })), C0); const dd = G.map((p, i) => dist(p, C0[i]) / ppm0); if (dd.every(d => d < 15) && dd.filter(d => d < 4).length >= 2) C = G; }
      }
      if (!C) { // 2) no background around it (a cropped scan): a corner close to the photo's edge goes onto the edge; others snap locally
        const e = 3 * ppm0, W1 = D.width - 1, H1 = D.height - 1;
        C = C0.map(p => ({ x: p.x < e ? 0 : p.x > W1 - e ? W1 : p.x, y: p.y < e ? 0 : p.y > H1 - e ? H1 : p.y }));
        if (!C.every(p => p.x === 0 || p.x === W1 || p.y === 0 || p.y === H1)) for (const mm of [1.8, .8]) C = refineCorners(D, C, Math.max(3, Math.round(mm * ppm0))); }
      if (!C.every(p => p.x === 0 || p.x === D.width - 1 || p.y === 0 || p.y === D.height - 1)) C = refineCorners(D, C, Math.max(3, Math.round(.4 * ppm0)));
      if (Number.isInteger(opts.only)) { // only the corner the user moved may change; the other three stay exactly where they were
        const k = opts.only, lim = opts.snapMm == null ? 1.2 : opts.snapMm, mine = C && dist(C[k], C0[k]) < lim * ppm0 ? C[k] : null;
        let q = mine; if (!q) { let L = C0.slice(); for (const mm of [1.8, .8, .4]) L = refineCorners(D, L, Math.max(3, Math.round(mm * ppm0))); q = dist(L[k], C0[k]) < lim * ppm0 ? L[k] : C0[k] }
        C = C0.map((p, i) => i === k ? q : p); }
      f = { c: C, tight: false }; }
    const corners = opts.corners ? f.c : orientPortrait(f.c);
    const r = Object.assign({ version: 2, size, corners, tight: f.tight, hint: f.hint || null, slab: null, src: { width: D.width, height: D.height } }, rectify(D, corners, size));
    if (f.tight) r.warn.unshift('Treated the whole photo as the card (looks like a cropped scan).');
    if (f.slab) r.slab = f.slab;
    return detectLines(r);
  }
  const rotate = (D, r, opts = {}) => analyze(D, { ...opts, corners: [r.corners[3], r.corners[0], r.corners[1], r.corners[2]] });
  const wholeImage = (D, opts = {}) => { const W = D.width, H = D.height; return analyze(D, { ...opts, corners: orientPortrait([{ x: 0, y: 0 }, { x: W - 1, y: 0 }, { x: W - 1, y: H - 1 }, { x: 0, y: H - 1 }]) }) };
  function setLine(r, side, which, pos) { // which: 'o' | 'i'
    if (which === 'i') { const d = pos - r.lines[side].i; r.segs[side] = r.segs[side].map(v => v + d) }
    r.lines[side][which] = pos; return r;
  }
  // put the inner line on a given candidate edge (e.g. one an AI check picked)
  function useCandidate(r, side, c) { r.lines[side].i = c.pos; r.segs[side] = segsAt(r, side, c.k); return r; }
  function nextEdge(r, side) {
    const all = r.cands[side], st = all.filter(c => c.strong), list = st.length > 1 ? st : all; if (!list.length) return r;
    const cur = kOf(r, side, r.lines[side].i); let c = list.find(q => q.k > cur + .6) || list[0];
    r.lines[side].i = c.pos; r.segs[side] = segsAt(r, side, c.k); return r;
  }

  // ---------- measure ----------
  const width = (r, s, inner) => { const o = r.lines[s].o, i = inner ?? r.lines[s].i; return s === 'L' || s === 'T' ? i - o : o - i };
  const share = (a, b) => 100 * Math.max(a, b) / (a + b);
  function measure(r, method = 'worst') {
    const w = {}; for (const s of SIDES) w[s] = Math.max(.01, width(r, s));
    const p = r.ppm; let wl = 0, wt = 0;
    for (let j = 0; j < 5; j++) { wl = Math.max(wl, share(width(r, 'L', r.segs.L[j]), width(r, 'R', r.segs.R[j]))); wt = Math.max(wt, share(width(r, 'T', r.segs.T[j]), width(r, 'B', r.segs.B[j]))) }
    const e = Math.max(.5, p / Math.max(r.srcppm, .1)), u = (a, b) => 100 * Math.hypot(a, b) * e / ((a + b) ** 2);
    const lr = share(w.L, w.R), tb = share(w.T, w.B);
    const tilt = Math.max(...SIDES.map(s => Math.max(...r.segs[s]) - Math.min(...r.segs[s]))) / p;
    const m = { mm: { L: w.L / p, R: w.R / p, T: w.T / p, B: w.B / p }, pl: 100 * w.L / (w.L + w.R), pt: 100 * w.T / (w.T + w.B), lr, tb, wl: Math.max(wl, lr), wt: Math.max(wt, tb), ul: u(w.L, w.R), ut: u(w.T, w.B), tilt, pxPerMm: r.srcppm, warn: r.warn.slice() };
    m.ax = method === 'worst' ? [m.wl, m.wt] : [lr, tb]; m.u = Math.max(m.ul, m.ut); m.method = method;
    return m;
  }

  // ---------- grading standards ----------
  // row: [grade, name, front, back, frontWithLeeway]; front: n = worst axis ≤ n/…, [a,b] = one axis ≤ a and the other ≤ b; back: n | {tcg,sports} | null (no figure)
  const GRADERS = [
    { id: 'psa', name: 'PSA', src: 'https://www.psacard.com/resources/cardgradingstandards', note: 'PSA gives a range for grades 7–10, such as "55/45 to 60/40" for a 10. The first figure is used; the looser one is shown as possible with leeway.', g: [['10', 'Gem Mint', 55, 75, 60], ['9', 'Mint', 60, 90, 65], ['8', 'NM-MT', 65, 90, 70], ['7', 'NM', 70, 90, 75], ['6', 'EX-MT', 80, 90], ['5', 'EX', 85, 90], ['4', 'VG-EX', 85, 90], ['3', 'VG', 90, 90], ['2', 'Good', 90, 90]] },
    { id: 'bgs', name: 'BGS', src: 'https://www.beckett.com/grading/scale', note: 'Centering subgrade. 9.5 needs 50/50 one way and 55/45 the other.', g: [['10', 'Pristine', [50, 50], 60], ['9.5', 'Gem Mint', [50, 55], 60], ['9', 'Mint', 55, 70], ['8', 'NM-MT', 60, 80], ['7', 'NM', 65, 90], ['6', 'EX-MT', 70, 95], ['5', 'EX', 75, 95], ['4', 'VG-EX', 80, 100], ['3', 'VG', 85, 100], ['2', 'Good', 90, 100]] },
    { id: 'sgc', name: 'SGC', src: 'https://gosgc.com/card-grading-scale', note: 'SGC publishes no back centering figures.', g: [['10', 'Pristine', 50, null], ['10', 'Gem Mint', 55, null], ['9', 'Mint', 60, null], ['8', 'NM-MT', 65, null], ['7', 'NM', 70, null], ['6', 'EX-NM', 75, null], ['5', 'EX', 80, null], ['4', 'VG-EX', 85, null], ['3', 'VG', 90, null]] },
    { id: 'cgc', name: 'CGC', src: 'https://www.cgccards.com/card-grading/grading-scale/', note: 'Pristine 10 sets no back figure. Below 10, figures are published for sports and non-sports cards; CGC gives none for TCG there.', g: [['10', 'Pristine', 50, null], ['10', 'Gem Mint', 55, 75], ['9', 'Mint', 60, 90], ['8', 'NM-MT', 65, null], ['7', 'NM', 70, null], ['6', 'EX-NM', 75, null], ['4.5', 'VG-EX+', 85, null]] },
    { id: 'tag', name: 'TAG', src: 'https://taggrading.com/pages/rubric', note: 'TAG sets different back tolerances for TCG and sports cards. Below 8 the back only needs a sliver of border.', g: [['10', 'Pristine', 51, { tcg: 52, sports: 54.5 }], ['10', 'Gem Mint', 55, { tcg: 65, sports: 70 }], ['9', 'Mint', 60, { tcg: 75, sports: 90 }], ['8.5', '', 62.5, { tcg: 85, sports: 95 }], ['8', '', 65, { tcg: 95, sports: 99 }], ['7.5', '', 67.5, 99], ['7', '', 70, 99], ['6', '', 75, 99], ['5', '', 80, 99], ['4', '', 85, 99], ['3', '', 90, 99]] },
    { id: 'ace', name: 'ACE', src: 'https://acegrading.com/grading-scale', note: 'ACE words its limits as "better than", so a card at exactly the figure misses.', strict: true, g: [['10', '', 60, null], ['9', '', 65, 70], ['8', '', 70, 75], ['7', '', 75, 80], ['6', '', 80, 80], ['3', '', 85, 85]] },
    { id: 'edge', name: 'Edge', src: 'https://edgegrading.com/centering/', note: "EdgeGrading's own scale.", g: [['10+', 'Ultramint', 52, 60], ['10', '', 55, 70], ['9', '', 60, 80], ['8', '', 70, 90], ['7', '', 75, 90]] }
  ];
  const eff = t => t === 50 ? 51 : t;
  const backReq = (r, ct) => r == null ? null : typeof r === 'object' ? r[ct] : r;
  function okF(req, ax, strict) { const hi = Math.max(...ax), lo = Math.min(...ax), le = (v, t) => strict ? v < t : v <= t + 1e-6; return Array.isArray(req) ? le(lo, eff(req[0])) && le(hi, eff(req[1])) : le(hi, eff(req)) }
  function gradeIdx(gr, ax, side, ct, lee) {
    if (!ax) return -2;
    for (let i = 0; i < gr.g.length; i++) { const row = gr.g[i]; if (side === 'f') { if (okF(lee && row[4] ? row[4] : row[2], ax, gr.strict)) return i } else { const r = backReq(row[3], ct); if (r == null || okF(r, ax, gr.strict)) return i } }
    return -1;
  }
  // worse than the last listed grade: the grade below it (e.g. PSA 1)
  const FLOOR = { psa: '1 Poor', bgs: '1 Poor', sgc: '1 Poor', cgc: '1 Poor', tag: '1', ace: '1', edge: '6' };
  const label = (gr, i) => i === -2 ? null : i < 0 ? FLOOR[gr.id] || '1' : gr.g[i][0] + (gr.g[i][1] ? ' ' + gr.g[i][1] : '');
  function grade(mf, mb, opts = {}) {
    const ct = opts.cardType || 'tcg', ids = opts.graders;
    const opt = m => m && m.ax.map(v => Math.max(50, v - m.u)), pes = m => m && m.ax.map(v => Math.min(100, v + m.u));
    const comb = (a, b) => a === -2 && b === -2 ? -2 : a === -2 ? b : b === -2 ? a : (a < 0 || b < 0) ? -1 : Math.max(a, b);
    return GRADERS.filter(g => !ids || ids.includes(g.id)).map(gr => {
      const fi = gradeIdx(gr, mf && mf.ax, 'f', ct), bi = gradeIdx(gr, mb && mb.ax, 'b', ct), fl = gradeIdx(gr, mf && mf.ax, 'f', ct, 1);
      const cap = comb(fi, bi), capBest = comb(gradeIdx(gr, opt(mf), 'f', ct), gradeIdx(gr, opt(mb), 'b', ct)), capWorst = comb(gradeIdx(gr, pes(mf), 'f', ct), gradeIdx(gr, pes(mb), 'b', ct));
      return { id: gr.id, name: gr.name, front: label(gr, fi), back: label(gr, bi), best: label(gr, cap), bestIdx: cap, top: cap === 0, withLeeway: fl < fi && fl >= 0 ? label(gr, fl) : null, borderlineUp: capBest !== cap && capBest >= 0 ? label(gr, capBest) : null, borderlineDown: capWorst !== cap ? label(gr, capWorst) : null, limitedBy: fi === -2 || bi === -2 ? null : (fi >= bi ? 'front' : 'back') };
    });
  }
  // grade boundaries along one axis for a grader (for drawing gauges): [{grade, max}] front or back
  function zones(id, side = 'f', ct = 'tcg') {
    const gr = GRADERS.find(g => g.id === id); if (!gr) return [];
    const out = []; for (const row of gr.g) { let r = side === 'f' ? row[2] : backReq(row[3], ct); if (r == null) continue; if (Array.isArray(r)) r = r[1]; const max = eff(r); if (!out.length || max > out[out.length - 1].max) out.push({ grade: row[0] + (row[1] ? ' ' + row[1] : ''), short: row[0], max }) }
    return out;
  }
  // a compact, storable summary (no pixels): what a watcher app would save per listing photo
  function summary(r, m) { return { size: r.size, corners: r.corners, ppm: r.ppm, pad: r.pad, lines: r.lines, segs: r.segs, mm: m.mm, ratioLR: [+m.pl.toFixed(1), +(100 - m.pl).toFixed(1)], ratioTB: [+m.pt.toFixed(1), +(100 - m.pt).toFixed(1)], worstLR: +m.wl.toFixed(1), worstTB: +m.wt.toFixed(1), uncertainty: +m.u.toFixed(1), pxPerMm: +m.pxPerMm.toFixed(1), warnings: m.warn } }

  const api = { version: '2.0.0', SIZES, SIDES, GRADERS, analyze, rotate, wholeImage, setLine, nextEdge, useCandidate, measure, grade, zones, summary, width, findCard, findCardEdges, findCardBlob };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CenteringCore = api;
})(typeof self !== 'undefined' ? self : this);
