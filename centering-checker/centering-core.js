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
    const R = rate(C), up = q => ({ x: (q.x + .5) / sc - .5, y: (q.y + .5) / sc - .5 });
    return { c: C, score: best.ms, area: best.area / n, as: best.as, sc: R.sc, ms: R.ms, rate, all: cands.filter(c => c.ms >= .5).map(c => ({ P: order(c.P.map(up)), ms: c.ms, area: c.area / n })) };
  }

  // ---------- 1. Find the card's cut edges in the photo ----------
  // Two independent finders: colour blob (great on plain mats) and straight-edge lines (busy backgrounds, sleeves, dark-on-dark).
  // Each answer is rated by how well all four sides sit on real edges; the better one wins.
  // High-contrast helpers: the photo is redrawn as black-and-white "border maps" — one per border colour family (yellow,
  // silver-grey, blue), with the light evened out — so the card's rim stands out sharply from any background, sleeve or glare.
  // The straight-edge and shape finders then run on those maps; the outline whose rim is most clearly a card border wins.
  function borderMaps(D) {
    const cm = colourMaps(D), { w, h, M } = cm, out = {};
    for (const fam in M) { const A = M[fam], data = new Uint8ClampedArray(w * h * 4); let on = 0;
      for (let i = 0; i < w * h; i++) { const v = A[i] ? 255 : 0; on += A[i]; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255 }
      if (on > w * h * .01 && on < w * h * .85) out[fam] = { width: w, height: h, data } }
    return { cm, maps: out };
  }
  function enhancedCandidates(D, size) {
    const { cm, maps } = borderMaps(D), k = 1 / cm.sc, up = q => ({ x: (q.x + .5) * k - .5, y: (q.y + .5) * k - .5 }), C = [];
    for (const fam in maps) { const m = maps[fam];
      try { const e = findCardEdges(m, size); if (e && e.c) C.push({ c: e.c.map(up), src: 'edges:' + fam }); if (e && e.all) for (const x of e.all.slice().sort((a, b) => b.ms * b.area - a.ms * a.area).slice(0, 6)) C.push({ c: x.P.map(up), src: 'cand:' + fam }) } catch (er) {}
      try { const b = findCardBlob(m, size, {}); if (b && b.c && !b.tight) C.push({ c: b.c.map(up), src: 'blob:' + fam }) } catch (er) {} }
    return { cm, C };
  }
  // local contrast: each pixel against its neighbourhood (≈ 8 % of the photo), so a dark card on a dark mat or a pale card on
  // white still has crisp edges; colour is kept, only light is evened out
  function contrastImage(D, maxSide = 900) {
    const W = D.width, H = D.height, sc = Math.min(1, maxSide / Math.max(W, H)), w = Math.round(W * sc), h = Math.round(H * sc), n = w * h, L = new Float32Array(n), C = new Float32Array(n * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = samp(D, (x + .5) / sc - .5, (y + .5) / sc - .5), i = y * w + x; C[i * 3] = p[0]; C[i * 3 + 1] = p[1]; C[i * 3 + 2] = p[2]; L[i] = .299 * p[0] + .587 * p[1] + .114 * p[2] }
    const r = Math.max(4, Math.round(Math.max(w, h) * .04)), box = A => { const T = new Float32Array(n), O = new Float32Array(n);
      for (let y = 0; y < h; y++) { let acc = 0; for (let x = -r; x <= r; x++) acc += A[y * w + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { T[y * w + x] = acc / (2 * r + 1); acc += A[y * w + Math.min(w - 1, x + r + 1)] - A[y * w + Math.max(0, x - r)] } }
      for (let x = 0; x < w; x++) { let acc = 0; for (let y = -r; y <= r; y++) acc += T[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { O[y * w + x] = acc / (2 * r + 1); acc += T[Math.min(h - 1, y + r + 1) * w + x] - T[Math.max(0, y - r) * w + x] } } return O };
    const m = box(L), sq = new Float32Array(n); for (let i = 0; i < n; i++) sq[i] = L[i] * L[i]; const m2 = box(sq), data = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { const sd = Math.sqrt(Math.max(1, m2[i] - m[i] * m[i])), z = (L[i] - m[i]) / (sd + 8), g = Math.max(.15, Math.min(4, (128 + 60 * z) / Math.max(1, L[i])));
      for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.max(0, Math.min(255, C[i * 3 + c] * g)); data[i * 4 + 3] = 255 }
    return { img: { width: w, height: h, data }, sc };
  }
  // Deep black-and-white maps: what is not background turns white, the rest black. The background is learned from the photo's
  // outer frame; a second map splits light from dark. Card-shaped white regions become candidate outlines.
  function bwCandidates(D, size) {
    const W = D.width, H = D.height, sc = Math.min(1, 640 / Math.max(W, H)), w = Math.round(W * sc), h = Math.round(H * sc), n = w * h, P = new Float32Array(n * 3), out = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = samp(D, (x + .5) / sc - .5, (y + .5) / sc - .5), i = (y * w + x) * 3; P[i] = p[0]; P[i + 1] = p[1]; P[i + 2] = p[2] }
    const fr = []; const m = Math.max(2, Math.round(Math.min(w, h) * .04)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < m || y < m || x >= w - m || y >= h - m) fr.push(y * w + x);
    const bg = [0, 1, 2].map(c => { const v = fr.map(i => P[i * 3 + c]).sort((a, b) => a - b); return v[v.length >> 1] });
    const maps = [], dmap = new Float32Array(n), lmap = new Float32Array(n);
    for (let i = 0; i < n; i++) { dmap[i] = Math.hypot(P[i * 3] - bg[0], P[i * 3 + 1] - bg[1], P[i * 3 + 2] - bg[2]); lmap[i] = .299 * P[i * 3] + .587 * P[i * 3 + 1] + .114 * P[i * 3 + 2] }
    const otsu = A => { const hist = new Float64Array(256); let mx = 1; for (let i = 0; i < n; i++) mx = Math.max(mx, A[i]); for (let i = 0; i < n; i++) hist[Math.min(255, A[i] / mx * 255 | 0)]++;
      let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t]; let sB = 0, wB = 0, best = 0, th = 128; for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t } } return th / 255 * mx };
    const td = otsu(dmap), M1 = new Uint8Array(n); for (let i = 0; i < n; i++) M1[i] = dmap[i] > td ? 1 : 0; maps.push(M1);
    const tl = otsu(lmap), bgl = .299 * bg[0] + .587 * bg[1] + .114 * bg[2], M2 = new Uint8Array(n); for (let i = 0; i < n; i++) M2[i] = (bgl < tl ? lmap[i] > tl : lmap[i] < tl) ? 1 : 0; maps.push(M2);
    for (const M0 of maps) {
      // clean up: close small gaps, fill holes, then split into regions
      const dil = (A, r) => { const B = new Uint8Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (A[y * w + x]) for (let dy = -r; dy <= r; dy++) { const Y = y + dy; if (Y < 0 || Y >= h) continue; for (let dx = -r; dx <= r; dx++) { const X = x + dx; if (X >= 0 && X < w) B[Y * w + X] = 1 } } return B };
      const inv = A => { const B = new Uint8Array(n); for (let i = 0; i < n; i++) B[i] = A[i] ? 0 : 1; return B };
      const M = inv(dil(inv(dil(M0, 2)), 2)), reach = new Uint8Array(n), st = [];
      for (let x = 0; x < w; x++) st.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) st.push(y * w, y * w + w - 1);
      while (st.length) { const i = st.pop(); if (reach[i] || M[i]) continue; reach[i] = 1; const x = i % w, y = (i / w) | 0; if (x > 0) st.push(i - 1); if (x < w - 1) st.push(i + 1); if (y > 0) st.push(i - w); if (y < h - 1) st.push(i + w) }
      const lab = new Int32Array(n).fill(-1);
      for (let i0 = 0; i0 < n; i0++) { if (reach[i0] || lab[i0] >= 0) continue; const pts = [], q = [i0]; lab[i0] = 1;
        while (q.length) { const i = q.pop(); pts.push(i); const x = i % w, y = (i / w) | 0; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !reach[j] && lab[j] < 0) { lab[j] = 1; q.push(j) } }
        if (pts.length < n * .05 || pts.length > n * .95) continue;
        let mx = 0, my = 0; for (const i of pts) { mx += i % w; my += (i / w) | 0 } mx /= pts.length; my /= pts.length; let sxx = 0, syy = 0, sxy = 0;
        for (const i of pts) { const dx = i % w - mx, dy = ((i / w) | 0) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy }
        const th = .5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(th), uy = Math.sin(th), best = [null, null, null, null], bv = [-1e9, -1e9, -1e9, -1e9];
        for (const i of pts) { const x = i % w, y = (i / w) | 0, a = (x - mx) * ux + (y - my) * uy, b = -(x - mx) * uy + (y - my) * ux, v = [a + b, a - b, -a - b, -a + b]; for (let k = 0; k < 4; k++) if (v[k] > bv[k]) { bv[k] = v[k]; best[k] = { x, y } } }
        if (best.some(p => !p)) continue; const C = best.map(p => ({ x: (p.x + .5) / sc - .5, y: (p.y + .5) / sc - .5 })), cc = C.reduce((s, p) => ({ x: s.x + p.x / 4, y: s.y + p.y / 4 }), { x: 0, y: 0 });
        C.sort((a, b) => Math.atan2(a.y - cc.y, a.x - cc.x) - Math.atan2(b.y - cc.y, b.x - cc.x)); let k0 = 0, sm = 1e18; for (let k = 0; k < 4; k++) { const v = C[k].x + C[k].y; if (v < sm) { sm = v; k0 = k } }
        // rounded corners make the extreme points sit a little inside the true corner: fit straight sides instead
        const Q = [0, 1, 2, 3].map(k => C[(k0 + k) % 4]); out.push(Q) } }
    return out;
  }

  // ---------- colour candidates: a card's own border colour traced as a mask (blue on backs, yellow or gold on fronts) ----------
  // each side's outermost mask pixels are fitted with a straight line (trimmed, so bag edges or artwork bumps drop out)
  function hueCandidates(D, size) {
    let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const W = D.width, H = D.height, k = Math.min(1, 480 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), d = D.data, out = [];
    const hsv = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (Math.min(H - 1, Math.round((y + .5) / k)) * W + Math.min(W - 1, Math.round((x + .5) / k))) * 4, r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
      let hh = 0; if (c > 1e-6) hh = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; const o = (y * w + x) * 3; hsv[o] = hh * 60; hsv[o + 1] = mx ? c / mx : 0; hsv[o + 2] = mx }
    const fit = (pts, outer) => { // x = a*t + b: the line most extreme points agree with (RANSAC); ties go to the outer line
      if (pts.length < 8) return null; let best = null; const n = pts.length, tol = 1.6;
      for (let i = 0; i < 400; i++) { const p = pts[(rnd() * n) | 0], q = pts[(rnd() * n) | 0]; if (Math.abs(q[0] - p[0]) < n * .25) continue; const a = (q[1] - p[1]) / (q[0] - p[0]); if (Math.abs(a) > .12) continue; const b = p[1] - a * p[0];
        let inl = 0, sum = 0; for (const [t, v] of pts) if (Math.abs(v - (a * t + b)) <= tol) inl++; else if (outer * (v - (a * t + b)) > 0) sum++;
        const sc = inl - sum * .5; if (!best || sc > best.sc) best = { a, b, sc, inl } }
      if (!best || best.inl < n * .35) return null;
      // refine on the inliers
      const P = pts.filter(([t, v]) => Math.abs(v - (best.a * t + best.b)) <= tol); let st = 0, sv = 0, stt = 0, stv = 0; for (const [t, v] of P) { st += t; sv += v; stt += t * t; stv += t * v } const m = P.length, den = m * stt - st * st; if (!den) return best;
      const a2 = (m * stv - st * sv) / den; return { a: a2, b: (sv - a2 * st) / m } };
    // colour tests by channel differences, so muted or dim borders (a navy back in shade, worn gold) still count, and grey or brown mats don't
    const px = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (Math.min(H - 1, Math.round((y + .5) / k)) * W + Math.min(W - 1, Math.round((x + .5) / k))) * 4, o = (y * w + x) * 3; px[o] = d[i]; px[o + 1] = d[i + 1]; px[o + 2] = d[i + 2] }
    const masks = [(r, g, b) => b - r > 10 && b - g > 4 && b > 30, (r, g, b) => (r + g) / 2 - b > 38 && r > 90 && g > 70];
    const level = [(r, g, b) => b - Math.max(r, g), (r, g, b) => (r + g) / 2 - b];
    for (let mi = 0; mi < 2; mi++) { const inHue = masks[mi], lv = level[mi];
      const M = new Uint8Array(w * h); let cnt = 0; for (let i = 0; i < w * h; i++) { if (inHue(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])) { M[i] = 1; cnt++ } }
      if (cnt < w * h * .03 || cnt > w * h * .7) continue;
      const on = (x, y) => M[y * w + x] && (x + 1 < w && M[y * w + x + 1] || x > 0 && M[y * w + x - 1]) && (y + 1 < h && M[(y + 1) * w + x] || y > 0 && M[(y - 1) * w + x]);
      const rows = [], cols = []; for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (on(x, y)) { if (a < 0) a = x; b = x } if (a >= 0 && b - a > w * .2) rows.push([y, a, b]) }
      for (let x = 0; x < w; x++) { let a = -1, b = -1; for (let y = 0; y < h; y++) if (on(x, y)) { if (a < 0) a = y; b = y } if (a >= 0 && b - a > h * .2) cols.push([x, a, b]) }
      if (rows.length < h * .2 || cols.length < w * .2) continue;
      const mid = (A, f0, f1) => A.slice(Math.floor(A.length * f0), Math.ceil(A.length * f1));
      const R = mid(rows, .08, .92), Cc = mid(cols, .08, .92);
      const L = fit(R.map(r => [r[0], r[1]]), -1), Rt = fit(R.map(r => [r[0], r[2]]), 1), T = fit(Cc.map(c => [c[0], c[1]]), -1), B = fit(Cc.map(c => [c[0], c[2]]), 1);
      if (!L || !Rt || !T || !B) continue;
      // x = aL*y + bL ; y = aT*x + bT  → corner
      const X = (v, hz) => { const y = (hz.a * v.b + hz.b) / (1 - hz.a * v.a); return { x: (v.a * y + v.b + .5) / k - .5, y: (y + .5) / k - .5 } };
      const Q = [X(L, T), X(Rt, T), X(Rt, B), X(L, B)]; if (!Q.every(p => isFinite(p.x) && isFinite(p.y))) continue;
      // ring score: along each side, the colour just inside and none just outside
      const q = Q.map(p => ({ x: (p.x + .5) * k - .5, y: (p.y + .5) * k - .5 })), cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4, cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4, at = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < w && y < h ? M[y * w + x] : 0 };
      let good = 0, tot = 0; for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) % 4]; for (let j = 1; j < 30; j++) { const t = j / 30, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, dx = cx - x, dy = cy - y, dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
        const inn = at(x + ux * 2, y + uy * 2) || at(x + ux * 3, y + uy * 3), outs = !at(x - ux * 2, y - uy * 2) && !at(x - ux * 3, y - uy * 3); tot++; if (inn && outs) good++ } }
      Q.score = good / tot;
      // full-resolution snap: each side moves to the sharpest drop in the border colour within ±1.5 mm
      try { const ppm = dist(Q[0], Q[1]) / size[0], R = Math.max(4, Math.round(1.5 * ppm)), cxF = (Q[0].x + Q[1].x + Q[2].x + Q[3].x) / 4, cyF = (Q[0].y + Q[1].y + Q[2].y + Q[3].y) / 4;
        const val = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return -255; const i = (y * W + x) * 4; return lv(d[i], d[i + 1], d[i + 2]) };
        const lines = []; for (let e = 0; e < 4; e++) { const a = Q[e], b = Q[(e + 1) % 4], pts = [];
          for (let j = 2; j < 38; j++) { const t = j / 40, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, dx = cxF - x, dy = cyF - y, dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
            let bo = 0, bg = -1e9; for (let o = -R; o <= R; o++) { let gi = 0, go = 0; for (let m = 1; m <= 3; m++) { gi += val(x + ux * (o + m), y + uy * (o + m)); go += val(x - ux * (m - o), y - uy * (m - o)) } const g = gi - go; if (g > bg) { bg = g; bo = o } }
            if (bg > 14) pts.push({ x: x + ux * bo, y: y + uy * bo }) }
          if (pts.length < 12) { lines.push(null); continue }
          // robust line through the snapped points (median of pairwise directions, then median offset)
          const ex = b.x - a.x, ey = b.y - a.y, el = Math.hypot(ex, ey), tx = ex / el, ty = ey / el, nx = -ty, ny = tx;
          const pr = pts.map(p => ({ s: (p.x - a.x) * tx + (p.y - a.y) * ty, n: (p.x - a.x) * nx + (p.y - a.y) * ny })), sl = [];
          for (let i = 0; i < pr.length; i++) for (let j = i + 4; j < pr.length; j += 3) sl.push((pr[j].n - pr[i].n) / ((pr[j].s - pr[i].s) || 1));
          sl.sort((u, v) => u - v); const m1 = sl[sl.length >> 1] || 0, off = pr.map(p => p.n - m1 * p.s).sort((u, v) => u - v)[pr.length >> 1];
          lines.push({ p: { x: a.x + nx * off, y: a.y + ny * off }, d: { x: tx + nx * m1, y: ty + ny * m1 } }) }
        if (lines.every(Boolean)) { const I = (l1, l2) => { const den = l1.d.x * l2.d.y - l1.d.y * l2.d.x; if (Math.abs(den) < 1e-9) return null; const t = ((l2.p.x - l1.p.x) * l2.d.y - (l2.p.y - l1.p.y) * l2.d.x) / den; return { x: l1.p.x + l1.d.x * t, y: l1.p.y + l1.d.y * t } };
          const S2 = [I(lines[3], lines[0]), I(lines[0], lines[1]), I(lines[1], lines[2]), I(lines[2], lines[3])];
          if (S2.every(p => p && isFinite(p.x)) && S2.every((p, i) => dist(p, Q[i]) < 3 * ppm)) { S2.score = Q.score; out.push(S2); continue } } } catch (er) {}
      out.push(Q);
    }
    return out;
  }
  // every outline the finders can propose, on the photo and on its high-contrast version
  const quadArea = Q => { let a = 0; for (let k = 0; k < 4; k++) { const p = Q[k], q = Q[(k + 1) % 4]; a += p.x * q.y - q.x * p.y } return Math.abs(a) / 2 };
  function pickClean(D, size, f0) {
    const ca = size[0] / size[1], cands = [], add = (c, src) => { if (c && c.length === 4 && c.every(p => isFinite(p.x) && isFinite(p.y))) cands.push({ c, src }) };
    if (f0 && f0.c && !f0.tight) add(f0.c, 'base');
    const { img, sc } = contrastImage(D), up = q => ({ x: (q.x + .5) / sc - .5, y: (q.y + .5) / sc - .5 });
    try { const e = findCardEdges(img, size); if (e && e.c) add(e.c.map(up), 'contrast-edges'); if (e && e.all) for (const x of e.all.slice().sort((a, b) => b.ms * b.area - a.ms * a.area).slice(0, 5)) add(x.P.map(up), 'contrast-cand') } catch (er) {}
    try { const b = findCardBlob(img, size, {}); if (b && b.c && !b.tight) add(b.c.map(up), 'contrast-blob') } catch (er) {}
    let hueBest = null; try { for (const Q of hueCandidates(D, size)) { add(Q, 'hue'); if (Q.score >= .72 && (!hueBest || Q.score > hueBest.score)) hueBest = Q; try { add(refineCorners(D, Q, Math.max(3, Math.round(dist(Q[0], Q[1]) / size[0] * 2))), 'hue-refined') } catch (e2) {} } } catch (er) {}
    try { for (const Q of bwCandidates(D, size)) { add(Q, 'bw'); try { add(refineCorners(D, Q, Math.max(3, Math.round(dist(Q[0], Q[1]) / size[0] * 2))), 'bw-refined') } catch (e2) {} } } catch (er) {}
    let best = null, base = null;
    for (const q of cands) { const Q = q.c, sl = [0, 1, 2, 3].map(k => dist(Q[k], Q[(k + 1) % 4])), sh = Math.min(sl[0] + sl[2], sl[1] + sl[3]) / Math.max(sl[0] + sl[2], sl[1] + sl[3]); if (Math.abs(sh - ca) > .08) continue;
      const ch = chaseBorder(D, Q, size); if (!ch) { if (q.src === 'base') base = { ...q, sc: 0 }; continue }
      const sc2 = ch.support * Math.exp(-ch.disp / 2.5) * Math.exp(-Math.pow((sh - ca) / .05, 2)), it = { ...q, ch, sc: sc2 };
      if (q.src === 'base') base = it; if (!best || sc2 > best.sc) best = it }
    if (best && best.src !== 'base' && (base ? best.ch.support >= .5 : best.ch.support >= .5 && quadArea(best.c) / (D.width * D.height) >= .45) && (!base || best.sc > base.sc * 1.3 + .05)) return { c: best.c, tight: false, by: best.src, slab: null };
    // a clean colour ring wins when nothing else could be confirmed (dark or muted borders the chase can't read)
    if (hueBest && (!base || !base.ch || base.ch.support < .45) && !(best && best.src !== 'base' && best.ch.support >= .5)) { const sl = [0, 1, 2, 3].map(k => dist(hueBest[k], hueBest[(k + 1) % 4])), sh = Math.min(sl[0] + sl[2], sl[1] + sl[3]) / Math.max(sl[0] + sl[2], sl[1] + sl[3]);
      if (Math.abs(sh - ca) < .06) return { c: hueBest, tight: false, by: 'hue', slab: null } }
    return f0;
  }
  function bestByRim(D, size, cands, cm) {
    const ca = size[0] / size[1]; let best = null;
    for (const q of cands) { if (!q || !q.c || q.c.length !== 4) continue; const Q = q.c, sl = [0, 1, 2, 3].map(k => dist(Q[k], Q[(k + 1) % 4])), sh = Math.min(sl[0] + sl[2], sl[1] + sl[3]) / Math.max(sl[0] + sl[2], sl[1] + sl[3]);
      if (Math.abs(sh - ca) > .08 || Math.min(...sl) < 20) continue; const r = rimScore(cm, Q, size), sc = r.score * Math.exp(-Math.pow((sh - ca) / .06, 2));
      if (!best || sc > best.sc) best = { ...q, rim: r, sc } }
    return best;
  }

  // ---------- outline repair: a straight photo of a card has roughly parallel opposite sides and a 63×88 shape ----------
  // 1) a side tilted >2.5° against its opposite (while the other pair agrees) usually sits on a stand, bag seam or glare:
  //    re-find it parallel to the good side, where the card's shape predicts, on the line with the most consistent edge,
  //    and only take it if that edge is clearly stronger than the tilted one (a bent card's real edge stays)
  function repairQuad(D, Q, size) {
    const lumAt = (x, y) => { const W = D.width, H = D.height, d = D.data; x = Math.max(0, Math.min(W - 1.001, x)); y = Math.max(0, Math.min(H - 1.001, y)); const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * W + x0) * 4, j = i + W * 4, L = k => .299 * d[k] + .587 * d[k + 1] + .114 * d[k + 2]; return (L(i) * (1 - fx) + L(i + 4) * fx) * (1 - fy) + (L(j) * (1 - fx) + L(j + 4) * fx) * fy };
    const S = [[0, 1], [1, 2], [3, 2], [0, 3]], dir = (a, b) => { const v = { x: b.x - a.x, y: b.y - a.y }, l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l } };
    const angD = (u, v) => Math.acos(Math.min(1, Math.abs(u.x * v.x + u.y * v.y))) * 180 / Math.PI;
    const inter = (p1, d1, p2, d2) => { const den = d1.x * d2.y - d1.y * d2.x; if (Math.abs(den) < 1e-9) return null; const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den; return { x: p1.x + d1.x * t, y: p1.y + d1.y * t } };
    let q = Q.map(p => ({ ...p })); const changed = [];
    const line = k => ({ p: q[S[k][0]], d: dir(q[S[k][0]], q[S[k][1]]) });
    // edge score of the line through p with direction d, between the two crossing sides
    const score = (p, d, k, n) => { const c = k === 0 || k === 2 ? [3, 1] : [0, 2], a = line(c[0]), b = line(c[1]), e0 = inter(p, d, a.p, a.d), e1 = inter(p, d, b.p, b.d); if (!e0 || !e1) return null;
      const g = [], sg = []; for (let i = 0; i < 60; i++) { const u = .12 + .76 * i / 59, x = e0.x + (e1.x - e0.x) * u, y = e0.y + (e1.y - e0.y) * u, A = lumAt(x + n.x * 2.5, y + n.y * 2.5), B = lumAt(x - n.x * 2.5, y - n.y * 2.5); g.push(Math.abs(A - B)); sg.push(Math.sign(A - B)) }
      g.sort((x, y) => x - y); return { sc: (g[30] + g[15]) / 2 * (.5 + .5 * Math.abs(sg.reduce((x, y) => x + y, 0)) / 60), e0, e1 } };
    const setSide = (k, e0, e1) => { const c = k === 0 || k === 2 ? [3, 1] : [0, 2], [a, b] = S[k]; const ends = k === 0 || k === 2 ? [e0, e1] : [e0, e1]; q[a] = ends[0]; q[b] = ends[1]; changed.push(k) };
    // outward normal of side k (away from the quad's centre)
    const cen = () => ({ x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 });
    const outN = k => { const { p, d } = line(k), n = { x: -d.y, y: d.x }, c = cen(); return (p.x - c.x) * n.x + (p.y - c.y) * n.y < 0 ? { x: -n.x, y: -n.y } : n };
    // 1) tilt
    for (const [a, b, o1, o2] of [[0, 2, 1, 3], [1, 3, 0, 2]]) {
      const da = angD(line(a).d, line(b).d), dOther = angD(line(o1).d, line(o2).d); if (da < 2.5 || dOther > Math.min(3, da * .65)) continue;
      const perp = line(o1).d, devA = 90 - angD(line(a).d, perp), devB = 90 - angD(line(b).d, perp), bad = devA > devB ? a : b, good = bad === a ? b : a;
      const g = line(good), gl = Math.hypot(q[S[good][1]].x - q[S[good][0]].x, q[S[good][1]].y - q[S[good][0]].y), hz = good === 0 || good === 2, exp = gl * (hz ? size[1] / size[0] : size[0] / size[1]);
      const mid = { x: (q[S[good][0]].x + q[S[good][1]].x) / 2, y: (q[S[good][0]].y + q[S[good][1]].y) / 2 }, n0 = outN(good), n = { x: -n0.x, y: -n0.y };
      let best = null; for (let t = exp * .9; t <= exp * 1.1; t += 1) { const r = score({ x: mid.x + n.x * t, y: mid.y + n.y * t }, g.d, bad, n); if (!r) continue; r.raw = r.sc; r.t = t; r.sc *= Math.exp(-.5 * Math.pow((t / exp - 1) / .03, 2)); if (!best || r.sc > best.sc) best = r }
      if (best) { const ppm = gl / (hz ? size[0] : size[1]); for (let t = best.t - 1.5 * ppm; t <= best.t + 1.5 * ppm; t += .5) { const r = score({ x: mid.x + n.x * t, y: mid.y + n.y * t }, g.d, bad, n); if (r && r.sc > best.raw) { best = { ...r, raw: r.sc, t } } } }
      const cur = score(q[S[bad][0]], line(bad).d, bad, n);
      if (best && best.raw > 6 && (!cur || best.raw > cur.sc * 1.25)) setSide(bad, best.e0, best.e1);
    }
    // 2) shape, only once a side had to be re-found (a hard photo): a side that stopped at the artwork's edge moves out to the
    //    nearest strong edge that brings the outline to the card's 63×88 shape; the side just re-found stays put
    if (changed.length) {
      const dims = () => { const w = (Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y) + Math.hypot(q[2].x - q[3].x, q[2].y - q[3].y)) / 2, h = (Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y) + Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y)) / 2; return { w, h, r: h / w } };
      const want = size[1] / size[0], { w, h, r } = dims(), err = r / want - 1;
      if (Math.abs(err) > .02) {
        const ppm = w / size[0], sides = (err < 0 ? [0, 2] : [1, 3]).filter(k => !changed.includes(k)), opts = [];
        for (const k of sides) { const { p, d } = line(k), n = outN(k), base = score(p, d, k, n); if (!base) continue; const prof = [];
          for (let t = 1; t <= 3.5 * ppm; t += 1) { const r2 = score({ x: p.x + n.x * t, y: p.y + n.y * t }, d, k, n); prof.push({ t, ...(r2 || { sc: 0 }) }) }
          for (let i = 1; i < prof.length - 1; i++) { const c = prof[i]; if (c.sc >= prof[i - 1].sc && c.sc >= prof[i + 1].sc && c.sc >= Math.max(8, .5 * base.sc)) { const nr = err < 0 ? (h + c.t) / w : h / (w + c.t); opts.push({ k, ...c, gain: Math.abs(err) - Math.abs(nr / want - 1) }) } } }
        opts.sort((a, b) => b.gain - a.gain || b.sc - a.sc); const o = opts[0]; if (o && o.gain > .01) setSide(o.k, o.e0, o.e1);
      }
    }
    return changed.length ? q : null;
  }
  // final step for every automatic outline: chase the printed border colour so the edges sit on the card itself
  // (not on a sleeve, a shadow or the plastic), then tidy the corners to sub-pixel
  function findCard(D, size, opt = {}) {
    let f = findCardRaw(D, size, opt); if (opt.live) return f;
    if (!opt.noContrast) try { f = pickClean(D, size, f) } catch (e) {}
    if (f.tight || !f.c) return f;
    let ch = null; try { ch = chaseBorder(D, f.c, size) } catch (e) {}
    if (ch && ch.support >= .45) { let C = refineCorners(D, ch.c, Math.max(2, Math.round(dist(ch.c[0], ch.c[1]) / size[0] * .5))); let rp = null; try { rp = repairQuad(D, C, size) } catch (e) {} if (rp) C = rp; return { ...f, c: C, chased: ch.fam, support: ch.support, repaired: !!rp } }
    let rp = null; try { rp = repairQuad(D, f.c, size) } catch (e) {}
    return { ...f, c: rp || f.c, support: ch ? ch.support : 0, repaired: !!rp };
  }
  function findCardRaw(D, size, opt = {}) {
    let a = findCardBlob(D, size, opt);
    if (opt.live) return a;
    let e; try { e = findCardEdges(D, size) } catch (_) { return a }
    if (!e || !e.c) return a;
    if (a.slab) { if (e.rate(a.slab).ms >= .45) return a; a = { c: a.slab, tight: false } } // a "slab" whose outline isn't on real edges was a sleeve or toploader
    const pa = Math.min(D.width, D.height) / Math.max(D.width, D.height), scanLike = Math.abs(pa - size[0] / size[1]) < .025;
    if (a.tight) { const nest = e.ms >= .6 && e.area >= .5 && nestedCard(D, e.c, e.all || []); if (nest) return { c: refineCorners(D, nest, Math.max(3, Math.round(dist(nest[0], nest[1]) / 63 * .6))), tight: false, by: 'nested' };
      return (e.ms >= .5 && e.area >= .2 && (!scanLike || e.area < .8 && e.ms >= .85)) ? { c: e.c, tight: false, by: 'edges' } : { ...a, hint: e.ms >= .5 && e.area >= .2 && e.area < .85 ? e.c : null, guess: e.ms >= .5 && e.area >= .2 ? e.c : null } }
    const ra = e.rate(a.c);
    if (ra.ms < .75 && e.sc > ra.sc * 1.15 || ra.ms < .3 && e.ms >= .4 || ra.area < e.area * .4 && e.ms >= .9) {
      const sl = [0, 1, 2, 3].map(k => dist(e.c[k], e.c[(k + 1) % 4])), sh = Math.min((sl[0] + sl[2]) / 2, (sl[1] + sl[3]) / 2) / Math.max((sl[0] + sl[2]) / 2, (sl[1] + sl[3]) / 2);
      if (sh > .5 && sh < .675) { const inner = findInSlab(D, e.c, sh, size); if (inner) return { c: inner, tight: false, slab: e.c } }
      return { c: e.c, tight: false, by: 'edges' } }
    return a;
  }
  // A photo cropped to a slab's window or a holder: the outermost full rectangle is the holder, and the card sits just inside it
  // with a thin, even gap. Step in when such a rectangle is there and its inner band (the card's border) is even in colour.
  function nestedCard(D, Q, all) {
    const W = Q => (dist(Q[0], Q[1]) + dist(Q[3], Q[2])) / 2, H = Q => (dist(Q[0], Q[3]) + dist(Q[1], Q[2])) / 2, wq = W(Q), hq = H(Q);
    const ins = (p, Q) => { for (let k = 0; k < 4; k++) { const a = Q[k], b = Q[(k + 1) % 4]; if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) < 0) return false } return true };
    const band = (P, d0, d1) => { // colour samples in a band parallel to the sides; d>0 = inside
      const cx = P.reduce((s, p) => s + p.x, 0) / 4, cy = P.reduce((s, p) => s + p.y, 0) / 4, out = [];
      for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4], L = dist(a, b); let nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L; if (nx * (cx - a.x) + ny * (cy - a.y) < 0) { nx = -nx; ny = -ny }
        const side = []; for (let t = .15; t <= .85; t += .035) for (const d of [d0, (d0 + d1) / 2, d1]) { const x = a.x + (b.x - a.x) * t + nx * d, y = a.y + (b.y - a.y) * t + ny * d; side.push(samp(D, x, y)) } out.push(side) }
      return out };
    const stat = S => { const m = [0, 1, 2].map(c => S.reduce((s, v) => s + v[c], 0) / S.length), sd = Math.sqrt(S.reduce((s, v) => s + [0, 1, 2].reduce((t, c) => t + (v[c] - m[c]) ** 2, 0), 0) / S.length / 3); return { m, sd } };
    let best = null;
    for (const c of all) { const P = c.P; if (!P.every(p => ins(p, Q))) continue; const ra = W(P) * H(P) / (wq * hq); if (ra < .8 || ra > .985) continue;
      const g = [0, 1, 2, 3].map(k => { const a = P[k], b = P[(k + 1) % 4], L = dist(a, b), nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L, A = Q[k], B = Q[(k + 1) % 4]; return Math.abs(((A.x + B.x) / 2 - (a.x + b.x) / 2) * nx + ((A.y + B.y) / 2 - (a.y + b.y) / 2) * ny) });
      const gw = Math.max(...g) / wq; if (gw > .036 || Math.min(...g) < wq * .004) continue;
      const ppm = W(P) / 63, inn = band(P, .5 * ppm, 1.4 * ppm).map(stat), gap = band(P, -Math.max(1, Math.min(...g) * .75), -Math.max(1, Math.min(...g) * .3)).map(stat);
      const even = inn.filter(x => x.sd < 30).length >= 3, differs = inn.filter((x, k) => Math.hypot(...x.m.map((v, j) => v - gap[k].m[j])) > 28).length >= 3;
      if (even && differs && (!best || ra > best.ra)) best = { c: P, ra } }
    return best && best.c;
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
    const r = Object.assign({ version: 2, size, corners, tight: f.tight, hint: f.hint || null, guess: f.guess || null, support: f.support == null ? null : f.support, slab: null, src: { width: D.width, height: D.height } }, rectify(D, corners, size));
    if (f.tight) r.warn.unshift('Treated the whole photo as the card (looks like a cropped scan).');
    if (f.slab) r.slab = f.slab;
    detectLines(r);
    // border guides from the card's own border colour where that reads clearly (the art often fools the edge-only guess)
    try { const cb = colourBorders(r); for (const sd in cb) { const cur = r.lines[sd], c = cb[sd]; if (Math.abs(c.i - cur.i) > .35 * r.ppm || Math.abs(c.o - cur.o) > .6 * r.ppm) { setLine(r, sd, 'o', c.o); setLine(r, sd, 'i', c.i); r.byColour = (r.byColour || 0) + 1 } } } catch (e) {}
    return r;
  }
  // Whitening: chipped ink along the cut edge shows as light, grey-white specks on a coloured border (most visible on blue backs).
  // Looks in a thin band just inside each edge and around each rounded corner, against that border's own colour.
  function whitening(r) {
    const R = r.rect, d = R.data, TW = R.width, TH = R.height, p = r.ppm, L = r.lines;
    const x0 = L.L.o, x1 = L.R.o, y0 = L.T.o, y1 = L.B.o, rad = 3 * p; // card edges as placed (auto or by the user); Pokémon corner radius ≈ 3 mm
    const px = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= TW || y >= TH) return null; const i = (y * TW + x) * 4; return [d[i], d[i + 1], d[i + 2]] };
    const lum = c => .299 * c[0] + .587 * c[1] + .114 * c[2], sat = c => Math.max(...c) - Math.min(...c);
    const inside = (x, y) => { // inside the rounded-corner card outline
      const cx = Math.min(Math.max(x, x0 + rad), x1 - rad), cy = Math.min(Math.max(y, y0 + rad), y1 - rad); return Math.hypot(x - cx, y - cy) <= rad };
    const depth = (x, y) => { const cx = Math.min(Math.max(x, x0 + rad), x1 - rad), cy = Math.min(Math.max(y, y0 + rad), y1 - rad), dc = rad - Math.hypot(x - cx, y - cy); return Math.min(dc, x - x0, x1 - x, y - y0, y1 - y) };
    // reference colour of each printed border: 1.0–1.8 mm in from the edge, middle 60% of the side
    const ref = {}; const sideBand = (s, d0, d1, t0, t1, step) => { const out = []; for (let t = t0; t <= t1; t += step) for (let dd = d0; dd <= d1; dd += .2 * p) {
      const x = s === 'L' ? x0 + dd : s === 'R' ? x1 - dd : x0 + (x1 - x0) * t, y = s === 'T' ? y0 + dd : s === 'B' ? y1 - dd : y0 + (y1 - y0) * t; const c = px(x, y); if (c) out.push(c) } return out };
    for (const s of ['T', 'R', 'B', 'L']) { const S = sideBand(s, 1 * p, 1.8 * p, .2, .8, .01); const m = [0, 1, 2].map(k => { const v = S.map(c => c[k]).sort((a, b) => a - b); return v[v.length >> 1] || 0 }); ref[s] = m }
    // what lies just outside the card on each side: if it is light (white mat, plastic glare, carpet), a slightly-off edge
    // would read as whitening, so that side is left to the AI check
    const bg = {}; for (const s of ['T', 'R', 'B', 'L']) { const S = sideBand(s, -1.6 * p, -.6 * p, .15, .85, .02).filter(c => c); const ls = S.map(lum).sort((a, b) => a - b); bg[s] = ls.length ? ls[Math.floor(ls.length * .75)] : 255 }
    // photo check only on the dark-blue border of a card back: holo, silver and yellow fronts reflect light and fool a pixel test (the AI check covers those)
    let isBack = false; try { isBack = backScore(r).back } catch (e) {}
    const usable = s => { const c = ref[s]; return isBack && c[2] > c[0] + 25 && c[2] >= c[1] && lum(c) < 140 && bg[s] < 120 }; // white/silver border, or light surroundings: can't tell
    const isWhite = (c, s) => { const l = lum(c), rl = lum(ref[s]); return l > Math.max(150, rl + 55) && sat(c) < Math.max(45, sat(ref[s]) * .45) };
    const res = { edges: {}, corners: {}, usable: {} };
    for (const s of ['T', 'R', 'B', 'L']) { res.usable[s] = usable(s); if (!res.usable[s]) continue; let n = 0, w = 0;
      for (let t = .1; t <= .9; t += 1 / (8 * 88)) for (let dd = .2 * p; dd <= .75 * p; dd += .14 * p) {
        const x = s === 'L' ? x0 + dd : s === 'R' ? x1 - dd : x0 + (x1 - x0) * t, y = s === 'T' ? y0 + dd : s === 'B' ? y1 - dd : y0 + (y1 - y0) * t; const c = px(x, y); if (!c) continue; n++; if (isWhite(c, s)) w++ }
      res.edges[s] = n ? w / n : 0 }
    const CS = { TL: ['T', 'L', x0, y0, 1, 1], TR: ['T', 'R', x1, y0, -1, 1], BR: ['B', 'R', x1, y1, -1, -1], BL: ['B', 'L', x0, y1, 1, -1] };
    for (const k in CS) { const [a, b, cx, cy, sx, sy] = CS[k]; const s = res.usable[a] ? a : res.usable[b] ? b : null; if (!s) continue; let n = 0, w = 0;
      for (let u = 0; u <= 4.5 * p; u += .12 * p) for (let v = 0; v <= 4.5 * p; v += .12 * p) { const x = cx + sx * u, y = cy + sy * v; if (!inside(x, y)) continue; const dp = depth(x, y); if (dp < .15 * p || dp > .8 * p) continue; const c = px(x, y); if (!c) continue; n++; if (isWhite(c, s)) w++ }
      res.corners[k] = n ? w / n : 0 }
    const lvl = f => f >= .12 ? 'heavy' : f >= .05 ? 'moderate' : f >= .02 ? 'light' : null;
    res.found = []; const NM = { T: 'top edge', R: 'right edge', B: 'bottom edge', L: 'left edge', TL: 'top-left corner', TR: 'top-right corner', BR: 'bottom-right corner', BL: 'bottom-left corner' };
    for (const [k, f] of [...Object.entries(res.corners), ...Object.entries(res.edges)]) { const l = lvl(f); if (l) res.found.push({ where: k, name: NM[k], level: l, frac: f }) }
    res.found.sort((a, b) => b.frac - a.frac);
    return res;
  }
  // Colour evidence: Pokémon card borders are yellow or silver-grey on the front and dark blue on the back. The photo is evened
  // out first (each channel stretched between its 2nd and 98th percentile, so dim, warm or washed-out photos still match), then
  // each colour family gets its own mask. A candidate outline is judged by its rim: the band just inside should be one border
  // colour all the way round, the band just outside mostly not.
  function colourMaps(D) {
    const W = D.width, H = D.height, sc = 420 / Math.max(W, H), w = Math.max(8, Math.round(W * sc)), h = Math.max(8, Math.round(H * sc)), n = w * h;
    const rgb = new Float32Array(n * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const xa = Math.floor(x / sc), xb = Math.max(xa + 1, Math.floor((x + 1) / sc)), ya = Math.floor(y / sc), yb = Math.max(ya + 1, Math.floor((y + 1) / sc)); let r = 0, g = 0, b = 0, k = 0;
      for (let yy = ya; yy < yb && yy < H; yy += Math.max(1, (yb - ya) >> 2)) for (let xx = xa; xx < xb && xx < W; xx += Math.max(1, (xb - xa) >> 2)) { const i = (yy * W + xx) * 4; r += D.data[i]; g += D.data[i + 1]; b += D.data[i + 2]; k++ }
      const o = (y * w + x) * 3; rgb[o] = r / k; rgb[o + 1] = g / k; rgb[o + 2] = b / k }
    for (let c = 0; c < 3; c++) { const v = []; for (let i = c; i < n * 3; i += 9) v.push(rgb[i]); v.sort((a, b) => a - b); const lo = v[Math.floor(v.length * .02)], hi = v[Math.floor(v.length * .98)], k = 255 / Math.max(30, hi - lo); for (let i = c; i < n * 3; i += 3) rgb[i] = Math.max(0, Math.min(255, (rgb[i] - lo) * k)) }
    const M = { yellow: new Uint8Array(n), silver: new Uint8Array(n), blue: new Uint8Array(n) };
    for (let i = 0; i < n; i++) { const r = rgb[i * 3] / 255, g = rgb[i * 3 + 1] / 255, b = rgb[i * 3 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, ss = mx ? d / mx : 0; let hh = 0;
      if (d > 1e-6) { hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360 }
      if (hh >= 28 && hh <= 68 && ss > .3 && mx > .35) M.yellow[i] = 1;
      if (ss < .22 && mx > .4 && mx < .985) M.silver[i] = 1;
      if (hh >= 200 && hh <= 268 && ss > .25 && mx > .08 && mx < .8) M.blue[i] = 1 }
    return { w, h, sc, M };
  }
  function rimScore(maps, Q, size) {
    const { w, h, sc, M } = maps, Qs = Q.map(p => ({ x: (p.x + .5) * sc - .5, y: (p.y + .5) * sc - .5 })), cs = Qs.reduce((s, p) => ({ x: s.x + p.x / 4, y: s.y + p.y / 4 }), { x: 0, y: 0 });
    const sl = [0, 1, 2, 3].map(k => dist(Qs[k], Qs[(k + 1) % 4])), ppm = Math.min((sl[0] + sl[2]) / 2 / size[0], (sl[1] + sl[3]) / 2 / size[1]); let best = null;
    for (const fam in M) { const A = M[fam]; const inS = [0, 0, 0, 0], inN = [0, 0, 0, 0]; let outS = 0, outN = 0;
      for (let k = 0; k < 4; k++) { const a = Qs[k], b = Qs[(k + 1) % 4], Ls = dist(a, b); let nx = -(b.y - a.y) / Ls, ny = (b.x - a.x) / Ls; if (nx * (cs.x - a.x) + ny * (cs.y - a.y) < 0) { nx = -nx; ny = -ny }
        for (let t = .12; t <= .88; t += .015) { for (const dd of [.7, 1.2, 1.8]) { const x = Math.round(a.x + (b.x - a.x) * t + nx * dd * ppm), y = Math.round(a.y + (b.y - a.y) * t + ny * dd * ppm); if (x < 0 || y < 0 || x >= w || y >= h) continue; inN[k]++; if (A[y * w + x]) inS[k]++ }
          for (const dd of [1, 2]) { const x = Math.round(a.x + (b.x - a.x) * t - nx * dd * ppm), y = Math.round(a.y + (b.y - a.y) * t - ny * dd * ppm); if (x < 0 || y < 0 || x >= w || y >= h) continue; outN++; if (A[y * w + x]) outS++ } } }
      const sides = inS.map((v, k) => inN[k] ? v / inN[k] : 0), rim = Math.min(...sides), avg = sides.reduce((a, b) => a + b, 0) / 4, out = outN ? outS / outN : 1, sc2 = (rim * .6 + avg * .4) * (1 - out);
      if (!best || sc2 > best.score) best = { fam, rim, avg, out, sides, score: sc2 } }
    return best;
  }
  // Chase the border colour: walk in from outside each side of a rough outline and stop where the printed border colour starts
  // (and the outside isn't that colour). Fit a straight line through those points on every side; the corners are where they meet.
  // Works at full resolution on a light-evened copy of the pixels, so dim or tinted photos and sleeves don't fool it.
  function chaseBorder(D, Q, size) {
    const cs = Q.reduce((s, p) => ({ x: s.x + p.x / 4, y: s.y + p.y / 4 }), { x: 0, y: 0 }), sl = [0, 1, 2, 3].map(k => dist(Q[k], Q[(k + 1) % 4])), ppm = Math.min((sl[0] + sl[2]) / 2 / size[0], (sl[1] + sl[3]) / 2 / size[1]);
    const side = k => { const a = Q[k], b = Q[(k + 1) % 4], L = dist(a, b); let nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L; if (nx * (cs.x - a.x) + ny * (cs.y - a.y) < 0) { nx = -nx; ny = -ny } return { a, b, nx, ny } };
    const band = (d0, d1, dstep) => { const out = []; for (let k = 0; k < 4; k++) { const { a, b, nx, ny } = side(k); for (let t = .12; t <= .88; t += .02) for (let dd = d0; dd <= d1; dd += dstep) out.push(samp(D, a.x + (b.x - a.x) * t + nx * dd * ppm, a.y + (b.y - a.y) * t + ny * dd * ppm)) } return out };
    const med = A => [0, 1, 2].map(c => { const v = A.map(p => p[c]).sort((a, b) => a - b); return v[v.length >> 1] }), cd = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    // the colour just outside (mat, sleeve, slab) and the commonest colour just inside that isn't that: the printed border
    const bgc = med(band(-3.5, -1, .5)), inn = band(.4, 5, .4), bins = new Map();
    for (const p of inn) { if (cd(p, bgc) < 30) continue; const key = (p[0] >> 5) * 64 + (p[1] >> 5) * 8 + (p[2] >> 5); bins.set(key, (bins.get(key) || 0) + 1) }
    if (!bins.size) return null;
    const lum = c => .299 * c[0] + .587 * c[1] + .114 * c[2], sat = c => Math.max(...c) - Math.min(...c);
    const step = .15 * ppm, win = Math.round(1.2 / .15), wout = Math.round(1.5 / .15);
    // try the few commonest inside colours as "the border"; keep the one whose edge is found cleanly on all four sides
    let best = null;
    for (const [key] of [...bins.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
      const seed = [((key >> 6) & 7) * 32 + 16, ((key >> 3) & 7) * 32 + 16, (key & 7) * 32 + 16], near = inn.filter(p => cd(p, seed) < 40); if (near.length < inn.length * .08) continue;
      const bc = med(near), gap = cd(bc, bgc); if (gap < 28) continue; const tau = Math.max(22, Math.min(60, gap * .45)), isB = (x, y) => cd(samp(D, x, y), bc) < tau;
      const lines = [], got = [];
      for (let k = 0; k < 4; k++) { const { a, b, nx, ny } = side(k), pts = [];
        for (let t = .1; t <= .9; t += .016) { const px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t, m = [];
          for (let dd = -7 * ppm; dd <= 4 * ppm; dd += step) m.push(isB(px + nx * dd, py + ny * dd) ? 1 : 0);
          const S = [0]; for (const v of m) S.push(S[S.length - 1] + v); const mean = (i0, i1) => { i0 = Math.max(0, i0); i1 = Math.min(m.length, i1); return i1 > i0 ? (S[i1] - S[i0]) / (i1 - i0) : 0 };
          for (let i = wout; i < m.length - win; i++) if (m[i] && mean(i, i + win) >= .65 && mean(i - wout, i) <= .3) { const dd = -7 * ppm + i * step - step / 2; pts.push({ x: px + nx * dd, y: py + ny * dd }); break } }
        const hz = k % 2 === 0 ? 1 : 0, orig = fitLine([0, .25, .5, .75, 1].map(t => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })), hz);
        let Lk = pts.length >= 15 ? fitLine(pts, hz) : null;
        // a side whose chased line tilts away from the rough outline was pulled by glare or art: keep the rough side there
        if (Lk && (Math.abs(Math.atan(Lk.a) - Math.atan(orig.a)) > 1.2 * Math.PI / 180)) { Lk = orig; got.push(.5) } else got.push(pts.length / 50);
        lines.push(Lk) }
      const sup = Math.min(...got); if (lines.some(l => !l || !isFinite(l.a)) || sup < .3) continue;
      const N = [meet(lines[0], lines[3]), meet(lines[0], lines[1]), meet(lines[2], lines[1]), meet(lines[2], lines[3])];
      if (N.some((p, k) => !isFinite(p.x) || dist(p, Q[k]) > 8 * ppm)) continue;
      const fam = sat(bc) < 40 ? 'silver' : bc[2] > bc[0] + 20 ? 'blue' : bc[0] > bc[2] + 40 && bc[1] > bc[2] + 20 ? 'yellow' : 'other';
      const disp = N.reduce((t, p, k) => t + dist(p, Q[k]), 0) / 4 / ppm; // mm
      // several colours can make a clean rim (a grey sleeve around a silver border): the one nearest the rough outline is the card
      const rank = sup >= .45 ? disp : 100 + (1 - sup) * 50;
      if (!best || rank < best.rank) best = { c: N, fam, colour: bc, support: sup, disp, rank } }
    return best;
  }
  // Pokémon card back: deep-blue border all round and a blue swirl body, with the red/white Poké Ball in the middle.
  // ---------- is this the back of a Pokémon card? ----------
  // Every English back has the same printed design, so the card is shrunk to 24 × 34 cells, each colour channel is normalised
  // (which removes tint, brightness, sleeves and bags) and it is correlated with a reference back built from five real back photos
  // (also turned 180°). Backs score 0.5–1, fronts stay under ~0.25.
  const BACK_TPL = (() => { const b = typeof atob === 'function' ? atob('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') : Buffer.from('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', 'base64').toString('binary'); const o = new Float32Array(b.length); for (let i = 0; i < b.length; i++) { let v = b.charCodeAt(i); if (v > 127) v -= 256; o[i] = v / 40 } return o })();
  function backMatch(r) {
    const GW = 24, GH = 34, R = r.rect, d = R.data, TW = R.width, x0 = r.pad, y0 = r.pad, W = r.W, H = r.H, f = new Float32Array(GW * GH * 3);
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) { const s = [0, 0, 0]; let n = 0; const xa = x0 + gx * W / GW, xb = x0 + (gx + 1) * W / GW, ya = y0 + gy * H / GH, yb = y0 + (gy + 1) * H / GH;
      for (let y = ya | 0; y < yb; y += 2) for (let x = xa | 0; x < xb; x += 2) { const i = (y * TW + x) * 4; s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++ }
      for (let c = 0; c < 3; c++) f[(gy * GW + gx) * 3 + c] = s[c] / Math.max(1, n) }
    for (let c = 0; c < 3; c++) { let m = 0, v = 0; const N = f.length / 3; for (let k = c; k < f.length; k += 3) m += f[k]; m /= N; for (let k = c; k < f.length; k += 3) v += (f[k] - m) ** 2; v = Math.sqrt(v / N) || 1; for (let k = c; k < f.length; k += 3) f[k] = (f[k] - m) / v }
    let a = 0, b = 0; for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) for (let c = 0; c < 3; c++) { const t = (gy * GW + gx) * 3 + c; a += f[t] * BACK_TPL[t]; b += f[((GH - 1 - gy) * GW + (GW - 1 - gx)) * 3 + c] * BACK_TPL[t] }
    return Math.max(a, b) / f.length;
  }
  function backScore(r) {
    const R = r.rect, d = R.data, TW = R.width, x0 = r.pad, y0 = r.pad, W = r.W, H = r.H;
    const blue = (x, y) => { const i = ((Math.round(y) * TW) + Math.round(x)) * 4, R0 = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R0, G, B), mn = Math.min(R0, G, B); return B === mx && B - R0 > 25 && B - G > 5 && mx - mn > 30 };
    let rb = 0, rn = 0, bb = 0, bn = 0;
    for (let t = .04; t < .97; t += .02) for (const e of [.025, .04]) { // ring just inside the cut edge (the printed border)
      for (const [x, y] of [[x0 + W * t, y0 + H * e], [x0 + W * t, y0 + H * (1 - e)], [x0 + W * e, y0 + H * t], [x0 + W * (1 - e), y0 + H * t]]) { rn++; if (blue(x, y)) rb++ } }
    for (let v = .12; v < .9; v += .03) for (let u = .1; u < .9; u += .03) { bn++; if (blue(x0 + W * u, y0 + H * v)) bb++ }
    let red = 0, wh = 0, cn = 0; // the Poké Ball: red and white in the middle of the card
    for (let v = .3; v < .7; v += .01) for (let u = .3; u < .7; u += .01) { const i = ((Math.round(y0 + H * v) * TW) + Math.round(x0 + W * u)) * 4, a = d[i], g = d[i + 1], b = d[i + 2]; cn++; if (a > 140 && a - g > 60 && a - b > 50) red++; else if (a > 170 && g > 170 && b > 170) wh++ }
    const ring = rb / rn, body = bb / bn; red /= cn; wh /= cn;
    const yel = (v0, v1) => { let y = 0, k = 0; for (let v = v0; v < v1; v += .01) for (let u = .15; u < .85; u += .01) { const i = ((Math.round(y0 + H * v) * TW) + Math.round(x0 + W * u)) * 4, a = d[i], g = d[i + 1], b = d[i + 2]; k++; if (a > 180 && g > 120 && b < 110 && a - b > 90) y++ } return y / k };
    const logoT = yel(.08, .3), logoB = yel(.7, .92); // the yellow "Pokémon" logo, once upright and once upside down
    let tpl = 0; try { tpl = backMatch(r) } catch (e) {}
    const colour = body > .12 && red > .05 && wh > .1 && (ring > .6 || logoT > .12 && logoB > .12);
    return { ring, body, red, white: wh, logoT, logoB, tpl, back: tpl >= .42 || colour && tpl >= .25, front: tpl < .25 && !colour };
  }
  const rotate = (D, r, opts = {}) => analyze(D, { ...opts, corners: [r.corners[3], r.corners[0], r.corners[1], r.corners[2]] });
  const wholeImage = (D, opts = {}) => { const W = D.width, H = D.height; return analyze(D, { ...opts, corners: orientPortrait([{ x: 0, y: 0 }, { x: W - 1, y: 0 }, { x: W - 1, y: H - 1 }, { x: 0, y: H - 1 }]) }) };
  // Border guides from colour: keep the outline as it is and, on each side, find where the printed border colour (yellow, silver,
  // blue — learned from this card) starts at the cut edge and where it ends against the art. Only the guides move.
  function colourBorders(r) {
    const R = r.rect, d = R.data, TW = R.width, TH = R.height, p = r.ppm, out = {};
    const px = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= TW || y >= TH) return null; const i = (y * TW + x) * 4; return [d[i], d[i + 1], d[i + 2]] };
    const cd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), med = A => [0, 1, 2].map(c => { const v = A.map(q => q[c]).sort((a, b) => a - b); return v[v.length >> 1] });
    const X0 = r.pad, Y0 = r.pad, X1 = r.pad + r.W, Y1 = r.pad + r.H;
    for (const s of ['L', 'R', 'T', 'B']) {
      const vert = s === 'L' || s === 'R', inw = s === 'L' || s === 'T' ? 1 : -1, edge = s === 'L' ? X0 : s === 'R' ? X1 : s === 'T' ? Y0 : Y1, len = vert ? r.H : r.W, o0 = vert ? Y0 : X0;
      const at = (t, dmm) => { const u = edge + inw * dmm * p, v = o0 + len * t; return vert ? px(u, v) : px(v, u) };
      // the border colour of this side, and what lies outside it
      const bs = [], os = []; for (let t = .12; t <= .88; t += .01) { for (const dd of [.7, 1, 1.3]) { const c = at(t, dd); if (c) bs.push(c) } for (const dd of [-2.5, -1.8]) { const c = at(t, dd); if (c) os.push(c) } }
      if (bs.length < 20) continue; const bc = med(bs), oc = med(os), spread = med(bs.map(c => [cd(c, bc), 0, 0]))[0];
      const tau = Math.max(26, Math.min(60, spread * 2.6)); if (cd(bc, oc) < tau * .8) { /* edge colour = background: can't place the outer guide by colour */ }
      const os2 = [], is2 = [];
      for (let t = .1; t <= .9; t += .012) { const m = []; for (let dd = -2.5; dd <= 7; dd += .1) { const c = at(t, dd); m.push(c ? (cd(c, bc) < tau ? 1 : 0) : 0) }
        const run = (i, n, v) => { for (let k = 0; k < n; k++) if (m[i + k] !== v) return false; return true };
        let oi = -1; for (let i = 0; i < 40; i++) if (run(i, 6, 1)) { oi = i; break } if (oi < 0) continue;
        let ii = -1; for (let i = oi + 4; i < m.length - 5; i++) if (run(i, 5, 0)) { ii = i; break } if (ii < 0) continue;
        os2.push(-2.5 + oi * .1); is2.push(-2.5 + ii * .1) }
      if (os2.length < 20) continue; os2.sort((a, b) => a - b); is2.sort((a, b) => a - b);
      const om = os2[os2.length >> 1], im = is2[is2.length >> 1]; if (im - om < .4 || im - om > 7) continue;
      out[s] = { o: edge + inw * (cd(bc, oc) >= tau * .8 && Math.abs(om) >= .6 ? om : 0) * p, i: edge + inw * im * p } }
    return out;
  }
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
    // what is shown is what is graded: each axis as a whole-percent share, signed by which side is wider
    // (sl = left border's share, st = top border's share), built from the same values grade() uses
    m.sl = m.pl >= 50 ? m.ax[0] : 100 - m.ax[0]; m.st = m.pt >= 50 ? m.ax[1] : 100 - m.ax[1];
    m.gax = m.ax.map(v => Math.round(v));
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
    // grade on whole-percent ratios, exactly as they are shown (55.4 shows and grades as 55/45; 55.6 as 56/44)
    const rd = a => a && a.map(v => Math.round(v)), ax = m => m && (m.gax || rd(m.ax));
    const opt = m => m && rd(m.ax.map(v => Math.max(50, v - m.u))), pes = m => m && rd(m.ax.map(v => Math.min(100, v + m.u)));
    const comb = (a, b) => a === -2 && b === -2 ? -2 : a === -2 ? b : b === -2 ? a : (a < 0 || b < 0) ? -1 : Math.max(a, b);
    return GRADERS.filter(g => !ids || ids.includes(g.id)).map(gr => {
      const fi = gradeIdx(gr, ax(mf), 'f', ct), bi = gradeIdx(gr, ax(mb), 'b', ct), fl = gradeIdx(gr, ax(mf), 'f', ct, 1);
      const cap = comb(fi, bi), capBest = comb(gradeIdx(gr, opt(mf), 'f', ct), gradeIdx(gr, opt(mb), 'b', ct)), capWorst = comb(gradeIdx(gr, pes(mf), 'f', ct), gradeIdx(gr, pes(mb), 'b', ct));
      return { id: gr.id, name: gr.name, front: label(gr, fi), back: label(gr, bi), best: label(gr, cap), bestIdx: cap, top: cap === 0, withLeeway: fl < fi && fl >= 0 ? label(gr, fl) : null, borderlineUp: capBest !== cap && capBest >= 0 ? label(gr, capBest) : null, borderlineDown: capWorst !== cap ? label(gr, capWorst) : null, limitedBy: fi === -2 || bi === -2 ? null : (fi >= bi ? 'front' : 'back') };
    });
  }

  // ---------- overall grade per company: centering (from that company's own limits) + corners, edges, surface ----------
  // PSA and SGC give one grade with no subgrades: the weakest area caps it, a second weak area takes it lower.
  // BGS, CGC, TAG and ACE score subgrades: the overall is the average to the nearest half grade, never more than one
  // grade above the lowest subgrade; top tiers need every area at 10 (BGS Pristine: three 10s and a 9.5 at worst).
  function companyGrade(id, cent, subs) {
    const c = subs.filter(v => v != null), all = cent == null ? c : [cent, ...c];
    if (!all.length) return null;
    const lo = Math.min(...all), avg = all.reduce((a, b) => a + b, 0) / all.length, allTen = all.every(v => v >= 10);
    if (id === 'psa') return { v: overall(all, false), pristine: false };
    if (id === 'sgc' || id === 'edge') return { v: overall(all, true), pristine: allTen };
    if (id === 'ace') { const v = Math.max(1, Math.min(Math.floor(avg + 1e-9), Math.floor(lo) + 1, allTen ? 10 : 9)); return { v, pristine: allTen } }
    // bgs, cgc, tag
    const tens = all.filter(v => v >= 10).length;
    if (id === 'bgs' && lo >= 9.5 && tens >= Math.min(3, all.length)) return { v: 10, pristine: true }; // BGS Pristine: three 10s and a 9.5 at worst
    let v = Math.min(Math.round(avg * 2 - 1e-9) / 2, lo + 1); if (v >= 10 && !allTen) v = 9.5; if (lo < 9 && v > 9) v = 9;
    return { v: Math.max(1, v), pristine: allTen };
  }
  // grade boundaries along one axis for a grader (for drawing gauges): [{grade, max}] front or back
  function zones(id, side = 'f', ct = 'tcg') {
    const gr = GRADERS.find(g => g.id === id); if (!gr) return [];
    const out = []; for (const row of gr.g) { let r = side === 'f' ? row[2] : backReq(row[3], ct); if (r == null) continue; if (Array.isArray(r)) r = r[1]; const max = eff(r); if (!out.length || max > out[out.length - 1].max) out.push({ grade: row[0] + (row[1] ? ' ' + row[1] : ''), short: row[0], max }) }
    return out;
  }

  // ---------- photo quality: is this photo good enough to judge corners and edges? ----------
  // sharpness = how wide the cut edge's light-to-dark step is (a sharp photo steps within a few tenths of a mm),
  // glare = share of the card's face that is blown out to white, resolution = source pixels per mm
  function photoQuality(r) {
    const R = r.rect, d = R.data, TW = R.width, TH = R.height, p = r.ppm, L = r.lines;
    const lum = (x, y) => { x = Math.max(0, Math.min(TW - 1, Math.round(x))); y = Math.max(0, Math.min(TH - 1, Math.round(y))); const i = (y * TW + x) * 4; return .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2] };
    const widths = [];
    for (const s of ['T', 'R', 'B', 'L']) {
      const o = L[s].o, hz = s === 'T' || s === 'B', a0 = hz ? L.L.o : L.T.o, a1 = hz ? L.R.o : L.B.o;
      for (let k = 0; k < 14; k++) {
        const t = a0 + (a1 - a0) * (.25 + .5 * k / 13), prof = [];
        for (let u = -1.6 * p; u <= 1.6 * p; u += 1) prof.push(hz ? lum(t, o + u) : lum(o + u, t));
        const n = Math.max(2, Math.round(.4 * p)), m0 = prof.slice(0, n).reduce((a, b) => a + b, 0) / n, m1 = prof.slice(-n).reduce((a, b) => a + b, 0) / n, ct = Math.abs(m1 - m0);
        if (ct < 30) continue;
        let g = 0; for (let i = 1; i < prof.length; i++) g = Math.max(g, Math.abs(prof[i] - prof[i - 1]));
        if (g > 0) widths.push(ct / g / p);
      }
    }
    widths.sort((a, b) => a - b);
    const edgeMm = widths.length >= 6 ? widths[widths.length >> 1] : null;
    let n = 0, blown = 0;
    const x0 = L.L.o + 1.5 * p, x1 = L.R.o - 1.5 * p, y0 = L.T.o + 1.5 * p, y1 = L.B.o - 1.5 * p, st = Math.max(1, Math.round(p / 3));
    for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) { const i = ((y | 0) * TW + (x | 0)) * 4; n++; if (d[i] > 246 && d[i + 1] > 246 && d[i + 2] > 246) blown++ }
    const glare = n ? blown / n : 0, res = r.srcppm || p;
    // camera angle: the card's plane recovered from its four corners (focal length taken as a typical phone's, ~0.85 × the long side)
    let angle = null;
    try { const C = r.corners, sw = r.src && r.src.width, sh = r.src && r.src.height; if (C && C.length === 4 && sw && sh) {
      const f = .85 * Math.max(sw, sh), cx = sw / 2, cy = sh / 2, [cw, ch] = r.size && SIZES[r.size] || SIZES.std;
      const h = homog([{ x: 0, y: 0 }, { x: cw, y: 0 }, { x: cw, y: ch }, { x: 0, y: ch }], C.map(q => ({ x: q.x - cx, y: q.y - cy })));
      const r1 = [h[0] / f, h[3] / f, h[6]], r2 = [h[1] / f, h[4] / f, h[7]], nz = r1[0] * r2[1] - r1[1] * r2[0], nn = Math.hypot(r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], nz);
      // normalise for the two columns' different scales
      const s1 = Math.hypot(...r1), s2 = Math.hypot(...r2); if (s1 > 0 && s2 > 0 && nn > 0) angle = Math.acos(Math.min(1, Math.abs(nz) / nn)) * 180 / Math.PI } } catch (e) {}
    const issues = [];
    if (edgeMm != null && edgeMm > .55) issues.push({ k: 'blur', t: 'Slightly blurry', tip: 'Hold steady or tap to focus' });
    if (glare > .03) issues.push({ k: 'glare', t: 'Glare on the card', tip: 'Tilt the card away from the light' });
    if (res < 9) issues.push({ k: 'res', t: 'Low resolution', tip: 'Move closer so the card fills the frame' });
    if (angle != null && angle > 18) issues.push({ k: 'angle', t: `Taken at a ${Math.round(angle)}° angle`, tip: 'Hold the phone flat above the card' });
    return { edgeMm, glare, ppm: res, angle, issues, ok: !issues.length };
  }
  // ---------- condition subgrades from defect levels ----------
  // levels: array of 'none' | 'light' | 'moderate' | 'heavy' for one category (corners, edges or surface), or null if not checked
  function subgrade(levels) {
    if (!levels) return null; const n = { light: 0, moderate: 0, heavy: 0 }; for (const l of levels) if (n[l] != null) n[l]++;
    if (n.heavy) return n.heavy > 1 ? 5 : 6;
    if (n.moderate) return n.moderate > 1 ? 7 : 8;
    if (n.light) return n.light > 2 ? 8.5 : n.light > 1 ? 9 : 9.5;
    return 10;
  }
  // overall estimate: graders cap the grade at the weakest category; a second weak category pulls it half a grade lower
  function overall(subs, half = true) {
    const v = subs.filter(x => x != null); if (!v.length) return null; v.sort((a, b) => a - b);
    let g = v[0]; if (v.length > 1 && v[1] < 10 && v[1] - v[0] <= .5 && v[0] < 10) g -= .5;
    g = Math.max(1, g); return half ? Math.floor(g * 2) / 2 : Math.floor(g);
  }
  // a compact, storable summary (no pixels): what a watcher app would save per listing photo
  function summary(r, m) { return { size: r.size, corners: r.corners, ppm: r.ppm, pad: r.pad, lines: r.lines, segs: r.segs, mm: m.mm, ratioLR: [Math.round(m.sl ?? m.pl), 100 - Math.round(m.sl ?? m.pl)], ratioTB: [Math.round(m.st ?? m.pt), 100 - Math.round(m.st ?? m.pt)], worstLR: +m.wl.toFixed(1), worstTB: +m.wt.toFixed(1), uncertainty: +m.u.toFixed(1), pxPerMm: +m.pxPerMm.toFixed(1), warnings: m.warn } }

  const api = { hueCandidates, companyGrade, version: '2.0.0', SIZES, SIDES, GRADERS, analyze, rotate, wholeImage, setLine, nextEdge, useCandidate, measure, grade, zones, summary, width, findCard, findCardEdges, findCardBlob, chaseBorder, colourBorders, contrastImage, colourMaps, rimScore, backScore, whitening, photoQuality, subgrade, overall };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CenteringCore = api;
})(typeof self !== 'undefined' ? self : this);
