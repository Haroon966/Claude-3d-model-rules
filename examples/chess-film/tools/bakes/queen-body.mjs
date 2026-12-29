// Queen's gown, bodice, arms, regalia, hair and base, in piece space. a = atan2(x, z): 0 is the front, +x is her left.
import { shape, sphere, ellipsoid, box, cylinder, torus, roundCone, sweep, extrude, lathe, smoothUnion, union, spline, smoothstep, lerp, clamp, fbm3, noise3, rng, halfSpace } from '../sculpt/index.mjs';

const { sin, cos, hypot, atan2, abs, sqrt, PI, max, min } = Math;
const norm = (v) => { const l = hypot(...v); return v.map((q) => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add3 = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
/** Place a shape modelled along +y at `at`, its y axis along `y`, its z axis as near `z` as possible. */
export function frame(s, at, y, z) {
  const Y = norm(y), d = dot(z, Y), Z = norm(z.map((v, i) => v - Y[i] * d)), X = cross(Y, Z), b = s.b, f = s.f, lo = [1e3, 1e3, 1e3], hi = [-1e3, -1e3, -1e3];
  for (let i = 0; i < 8; i++) { const c = [b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]; for (let k = 0; k < 3; k++) { const v = at[k] + X[k] * c[0] + Y[k] * c[1] + Z[k] * c[2]; lo[k] = min(lo[k], v); hi[k] = max(hi[k], v); } }
  return shape((x, y2, z2) => { const p = x - at[0], q = y2 - at[1], r = z2 - at[2]; return f(X[0] * p + X[1] * q + X[2] * r, Y[0] * p + Y[1] * q + Y[2] * r, Z[0] * p + Z[1] * q + Z[2] * r); }, [...lo, ...hi]);
}
export const frameAxes = (y, z) => { const Y = norm(y), d = dot(z, Y), Z = norm(z.map((v, i) => v - Y[i] * d)); return { X: cross(Y, Z), Y, Z }; };
/** Smooth curve through [x, y] knots, as a function of x. */
const curve = (...k) => (x) => { if (x <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (x <= k[i][0]) { const p0 = k[max(0, i - 2)], p1 = k[i - 1], p2 = k[i], p3 = k[min(k.length - 1, i + 1)], h = p2[0] - p1[0], t = (x - p1[0]) / h, m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * h, m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * h; return (2 * t ** 3 - 3 * t * t + 1) * p1[1] + (t ** 3 - 2 * t * t + t) * m1 + (3 * t * t - 2 * t ** 3) * p2[1] + (t ** 3 - t * t) * m2; } return k[k.length - 1][1]; };
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));

/** Raw mesh from a grid of points: rows[i][k]. closed wraps k. */
export function gridMesh(rows, closed = false) { const m = rows[0].length, p = [], idx = []; rows.forEach((r) => r.forEach((q) => p.push(...q))); for (let i = 1; i < rows.length; i++) for (let k = closed ? 0 : 1; k < m; k++) { const a = (i - 1) * m + (k + m - 1) % m, b = (i - 1) * m + k, c = i * m + (k + m - 1) % m, d = i * m + k; idx.push(a, b, d, a, d, c); } return { p: Float64Array.from(p), idx: Uint32Array.from(idx) }; }
export function joinMesh(list) { const p = [], idx = []; for (const m of list) { const o = p.length / 3; for (const v of m.p) p.push(v); for (const v of m.idx) idx.push(v + o); } return { p: Float64Array.from(p), idx: Uint32Array.from(idx) }; }
/** Join the last row of a grid mesh to its first: a ring with a closed section. */
const wrapRows = (g, m) => { const n = g.p.length / 3, idx = [...g.idx]; for (let k = 0; k < m; k++) { const a = n - m + (k + m - 1) % m, b = n - m + k, c = (k + m - 1) % m, d = k; idx.push(a, b, d, a, d, c); } return { p: g.p, idx: Uint32Array.from(idx) }; };
/** Cords and wires as light tube meshes. list: { pts, r: number | t => number, sides, closed, flat } */
export function tubes(list) {
  return joinMesh(list.map(({ pts, r, sides = 5, closed = false }) => {
    const n = pts.length, R = typeof r === 'function' ? r : () => r, rows = []; let U = null;
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i + n - 1) % n : max(0, i - 1)], b = pts[closed ? (i + 1) % n : min(n - 1, i + 1)], T = norm(b.map((v, d) => v - a[d]));
      if (!U) U = abs(T[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]; U = norm(U.map((v, d) => v - T[d] * dot(U, T))); const W = cross(T, U), q = R(i / (n - 1));
      rows.push(Array.from({ length: sides }, (_, k) => { const g = k / sides * 2 * PI; return pts[i].map((v, d) => v + (U[d] * cos(g) + W[d] * sin(g)) * q); }));
    }
    if (closed) rows.push(rows[0].map((v) => [...v])); else { rows.unshift(rows[0].map((v) => v.map((c, d) => lerp(pts[0][d], c, 0.05)))); rows.push(rows[rows.length - 1].map((v) => v.map((c, d) => lerp(pts[n - 1][d], c, 0.05)))); }
    return gridMesh(rows, true);
  }));
}
/** Turned ring or knob as a light mesh, along +y of a frame. profile: [[r, y], ...] */
export function turned(profile, seg, at = [0, 0, 0], y = [0, 1, 0], z = [0, 0, 1], sx = 1, sz = 1) { const A = frameAxes(y, z); return gridMesh(profile.map(([r, h]) => Array.from({ length: seg }, (_, k) => { const g = k / seg * 2 * PI, X = sin(g) * r * sx, Z = cos(g) * r * sz; return at.map((v, d) => v + A.X[d] * X + A.Y[d] * h + A.Z[d] * Z); })), true); }
/** Close every open edge loop with a fan. Simplification eats open edges, so thin parts must be closed solids. */
export function capped(m) {
  const next = new Map(), key2 = (a, b) => a * 1e6 + b, have = new Set(); for (let i = 0; i < m.idx.length; i += 3) for (let e = 0; e < 3; e++) have.add(key2(m.idx[i + e], m.idx[i + (e + 1) % 3]));
  for (let i = 0; i < m.idx.length; i += 3) for (let e = 0; e < 3; e++) { const a = m.idx[i + e], b = m.idx[i + (e + 1) % 3]; if (!have.has(key2(b, a))) next.set(b, a); }
  const p = [...m.p], idx = [...m.idx]; while (next.size) { const loop = []; let v = next.keys().next().value; while (next.has(v)) { loop.push(v); const w = next.get(v); next.delete(v); v = w; } const c = p.length / 3, mid = [0, 0, 0]; for (const q of loop) for (let d = 0; d < 3; d++) mid[d] += p[q * 3 + d] / loop.length; p.push(...mid); loop.forEach((q, i) => idx.push(q, loop[(i + 1) % loop.length], c)); }
  return { p: Float64Array.from(p), idx: Uint32Array.from(idx) };
}
/** Many small beads: light meshes with exact normals. list: [at, r, squash?, axis?] */
export function beads(list, seg = 6, rings = 2, full = false) {
  const S = union(...list.map(([at, r]) => sphere(r).at(...at)));
  return { shape: S, mesh: joinMesh(list.map(([at, r]) => { // half domes facing away from the axis: the back is sunk in the surface
    const ax = full ? [0, 1, 0] : norm([at[0], 0, at[2]]), A = frameAxes(ax, [0.03, 1, 0.02]), end = full ? PI : 1.75, rows = [];
    for (let i = 0; i <= rings; i++) { const t = max(0.02, min(PI - 0.02, i / rings * end)), row = []; for (let k = 0; k < seg; k++) { const g = (k + (i & 1) / 2) / seg * 2 * PI, X = sin(t) * cos(g) * 1.05, Z = sin(t) * sin(g) * 1.05, Y = cos(t); row.push(at.map((v, d) => v + r * (A.X[d] * X + A.Y[d] * Y + A.Z[d] * Z))); } rows.push(row); }
    return facing(gridMesh(rows, true), (q) => q.map((v, d) => v - at[d]));
  })) };
}
/** Flip the winding if most triangles look against out(point). */
export function facing(m, out) { let s = 0; const P = (i) => [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]]; for (let i = 0; i < m.idx.length; i += 3) { const a = P(m.idx[i]), b = P(m.idx[i + 1]), c = P(m.idx[i + 2]); s += dot(cross(b.map((v, d) => v - a[d]), c.map((v, d) => v - a[d])), out(a)); } if (s < 0) for (let i = 0; i < m.idx.length; i += 3) { const t = m.idx[i]; m.idx[i] = m.idx[i + 1]; m.idx[i + 1] = t; } return m; }
/** First surface hit along a horizontal ray, seen from outside. */
export const castFrom = (g, far = 0.25) => { let lo = 0, hi = far; for (let r = far; r > 0; r -= 0.002) if (g(r) < 0) { lo = r; hi = r + 0.002; break; } for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (g(m) < 0) lo = m; else hi = m; } return hi; };

// ---- joints, shared with the pose code through the bake header
export function joints(tide) {
  return {
    shR: [-0.122, 1.2, -0.012], elR: [-0.205, 0.985, -0.05], wrR: [-0.243, 0.802, 0.02],
    shL: [0.122, 1.2, -0.012], elL: tide ? [0.212, 0.992, -0.04] : [0.3, 1.04, -0.095], wrL: tide ? [0.282, 0.925, 0.13] : [0.165, 0.918, -0.02],
    handR: { y: [-0.15, -0.96, 0.12], z: [0.96, -0.15, -0.05] }, blade: norm([-0.24, -0.66, 0.71]),
    handL: tide ? { y: [0.22, -0.06, 0.97], z: [-0.15, -1, 0] } : { y: [-0.3, -0.42, 0.85], z: [-0.93, -0.1, -0.34] },
  };
}

// ---- base: turned foot, carved ring, metal band
export function buildBase(tide) {
  // one closed mesh from the underside over foot, carved ring and top step
  const N = tide ? 18 : 20, out = (q) => [q[0], 0, q[2]], footP = [[0.337, 0.003], [0.348, 0.004], [0.36, 0.013], [0.36, 0.03], [0.35, 0.04], [0.341, 0.042], [0.341, 0.051]], topP = [[0.312, 0.104], [0.318, 0.107], [0.318, 0.118], [0.3235, 0.121], [0.3235, 0.133], [0.314, 0.142], [0.285, 0.1495], [0.18, 0.151], [0.001, 0.151]];
  const rows = [[0.338, 0.0505, 0], [0.348, 0.056, 0.7], [0.3535, 0.068, 1], [0.351, 0.08, 1], [0.34, 0.095, 0.8], [0.324, 0.1055, 0]].map(([r, y, k], j) => Array.from({ length: N * 4 }, (_, i) => {
    const u = i / 4 + (tide ? 1.1 * ((y - 0.05) / 0.055) ** 1.4 : 0.35 * (y - 0.05) / 0.055), f = (i % 4) / 4, a = u / N * 2 * PI, lift = tide ? [-0.95, -0.35, 0.2, 0.45][i % 4] : [-1.25, 0.1, 0.45, 0.1][i % 4], q = r + 0.0105 * k * lift; return [sin(a) * q, y, cos(a) * q]; }));
  const round = (list, off) => list.map(([r, y]) => Array.from({ length: N * 4 }, (_, i) => { const a = (i / 4 + off) / N * 2 * PI; return [sin(a) * r, y, cos(a) * r]; }));
  const wood = facing(capped(gridMesh([...round([[0.02, 0.003], ...footP.slice(0, -1)], 0), ...rows, ...round([...topP.slice(1, -1), [0.02, 0.151]], tide ? 1.1 : 0.35)], true)), out), solid = union(lathe([[0, 0.003], ...footP, [0, 0.051]]), lathe([[0, 0.104], ...topP]));
  const band = facing(wrapRows(turned([[0.31, 0.1055], [0.3215, 0.1055], [0.3255, 0.109], [0.3255, 0.116], [0.3215, 0.1195], [0.31, 0.1195]], 48), 48), out);
  const n = 24, bd = beads(Array.from({ length: n }, (_, i) => { const a = i / n * 2 * PI; return [[sin(a) * 0.3255, 0.1125, cos(a) * 0.3255], 0.0066]; }), 7, 2);
  return { wood, solid, band, beads: bd, felt: turned([[0.0005, -0.0], [0.17, 0], [0.335, 0], [0.341, 0.002], [0.341, 0.012]].map(([r, y]) => [r, y]), 40) };
}

// ---- gown. Radius as a function of angle and height, so folds can swell, split and die out like cloth.
export function buildGown(tide) {
  const prof = tide ? curve([0.14, 0.292], [0.2, 0.256], [0.3, 0.206], [0.42, 0.168], [0.56, 0.146], [0.7, 0.14], [0.82, 0.13], [0.885, 0.108], [0.935, 0.085], [0.975, 0.07], [1.03, 0.07]) : curve([0.14, 0.298], [0.2, 0.284], [0.32, 0.248], [0.48, 0.213], [0.62, 0.187], [0.75, 0.163], [0.84, 0.136], [0.895, 0.11], [0.94, 0.085], [0.975, 0.07], [1.03, 0.07]);
  const ridge = (u) => { const c = abs(sin(u)); return 1 - (1 - c) ** 1.7; }; // rounded crests, narrow valleys
  const deep = tide ? 0.038 : 0.043;
  const folds = (a, y) => {
    const k = smoothstep(0.94, 0.3, y), w = a + 0.16 * sin(a * 2 + 0.6) + 0.07 * sin(a * 5 + 2) + (tide ? 0.9 * (0.6 - y) * smoothstep(0.75, 0.15, y) : 0.12 * sin(y * 7 + a * 2)), lo = smoothstep(0.62, 0.22, y);
    return deep * (k * (ridge(w * 5) - 0.72) + 0.42 * lo * (ridge(w * 10 + 0.8) - 0.7)) + 0.0045 * k * sin(a * 23 + y * 11 + 2 * sin(a * 3));
  };
  const openW = tide ? curve([0.14, 0.12], [0.3, 0.082], [0.5, 0.055], [0.7, 0.03], [0.93, 0.004]) : curve([0.14, 0.158], [0.3, 0.128], [0.5, 0.092], [0.7, 0.055], [0.93, 0.008]);
  const openC = tide ? (y) => -0.1 * smoothstep(0.85, 0.15, y) + 0.02 * sin(y * 9) : () => 0; // Tide's slit swings to her right
  const calm = (a, y) => (cos(a) < 0 ? 1 : 0.3 + 0.7 * smoothstep(0.0, 0.085, abs(sin(a) * prof(y) - openC(y)) - openW(y))); // cloth hangs straighter beside the opening
  const oval = (a) => 1 - 0.13 * cos(a) ** 2;
  const back = (a, y) => 0.016 * smoothstep(-0.2, -1, cos(a)) * smoothstep(0.6, 0.15, y);
  const R = (a, y) => prof(y) * lerp(1, oval(a), smoothstep(0.55, 0.9, y)) + calm(a, y) * folds(a, y) + back(a, y);
  // Tide: the gown is cut in three wave tiers that lap over each other
  const tier = tide ? (a, y) => { let d = 0; for (const [h, amp, ph] of [[0.66, 0.05, 0.5], [0.42, 0.045, 2.4]]) { const e = y - h - amp * sin(a * 3 + ph) - 0.012 * sin(a * 9 + ph * 3); d += e > 0 ? 0.021 * Math.exp(-e / 0.11) * smoothstep(-0.001, 0.008, e) : 0; } return d; } : () => 0;
  const Rt = (a, y) => R(a, y) + tier(a, y);
  const solid = (rf, y0, y1, k = 0.72) => shape((x, y, z) => max((hypot(x, z) - rf(atan2(x, z), clamp(y, y0, y1))) * k, y - y1, y0 - y), [-0.37, y0, -0.37, 0.37, y1, 0.37]);
  const kirtleR = (a, y) => { const q = (prof(y) - 0.02) * lerp(1, oval(a), smoothstep(0.55, 0.9, y)), out = smoothstep(0.004, 0.03, abs(sin(a) * q - openC(y)) - openW(y)); return lerp(q, min(q, Rt(a, y) - 0.014), out); };
  const mouth = shape((x, y, z) => z < 0 ? 0.2 : max(abs(x - openC(y)) - openW(y), y - 0.94), [-0.3, 0.1, 0, 0.3, 0.95, 0.4]);
  const over = solid(Rt, 0.147, 0.955).cut(mouth, 0.014);
  // front panel. Hearth: buttoned quilting. Tide: ogee scales, each with a raised lower lip. The mesh follows the pattern.
  const NA = tide ? 6.2 : 6.6, NY = tide ? 9 : 8.5, a0 = tide ? -0.22 : 0, near1 = (u) => abs(u - Math.round(u));
  const toUV = (a, y) => { let A = (a - a0) * NA / 2; const Y = (y - 0.12) * NY; if (tide) A += 0.13 * sin(2 * PI * Y) * cos(2 * PI * A); return [Y + A, Y - A]; };
  const puff = (a, y) => { const [u, v] = toUV(a, y), e = min(near1(u), near1(v)) * 2, rise = 1 - (1 - min(1, e * 1.25)) ** 2.2; if (!tide) return 0.0085 * rise - 0.004; const f = (u - Math.floor(u) + v - Math.floor(v)) / 2; return 0.0085 * rise * (1.25 - f) - 0.003; };
  const kR = (a, y) => kirtleR(a, y) + puff(a, y);
  const kirtle = shape((x, y, z) => max((hypot(x, z) - kR(atan2(x, z), y)) * 0.6, 0.1 - y, y - 0.97), [-0.3, 0.13, 0, 0.3, 0.97, 0.32]);
  const kirtleMesh = (() => { // lattice cells split 4 x 4 and clipped to the panel
    const D = tide ? 5 : 4, id = new Map(), p = [], idx = [], vert = (i, k) => { const key2 = i * 4096 + k; if (!id.has(key2)) { const u = i / D, v = k / D, y = (u + v) / 2 / NY + 0.12; let A = (u - v) / 2; if (tide) for (let q = 0, A0 = A; q < 12; q++) A = A0 - 0.13 * sin(2 * PI * (u + v) / 2) * cos(2 * PI * A); const a = A * 2 / NA + a0, yy = clamp(y, 0.146, 0.955), r = kR(a, yy); id.set(key2, p.length / 3); p.push(sin(a) * r, yy, cos(a) * r); vert.a = a; } return id.get(key2); };
    const ok = (i, k) => { const u = (i + 0.5) / D, v = (k + 0.5) / D, y = (u + v) / 2 / NY + 0.12, a = (u - v) / NA + a0, r = kirtleR(a, clamp(y, 0.146, 0.95)), x = sin(a) * r; return y > 0.095 && y < 0.955 && abs(a) < 1.1 && abs(x - openC(y)) < openW(y) + 0.02; };
    const M = Math.ceil(0.9 * NY * D) + 40; for (let i = -40; i < M; i++) for (let k = -40; k < M; k++) if (ok(i, k)) { const a = vert(i, k), b = vert(i + 1, k), c = vert(i + 1, k + 1), d = vert(i, k + 1), f = ((i % D + D) % D < D / 2) === ((k % D + D) % D < D / 2); if (f) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d); }
    return { p: Float64Array.from(p), idx: Uint32Array.from(idx) };
  })();
  const studs = [];
  if (!tide) for (let i = -12; i < 24; i++) for (let k = -12; k < 24; k++) { const y = (i + k) / 2 / NY + 0.12, a = (i - k) / NA; if (y < 0.17 || y > 0.86 || abs(a) > 1) continue; const r = kirtleR(a, y), x = sin(a) * r; if (abs(x) > openW(y) - 0.012) continue; studs.push([[x, y, cos(a) * (r - 0.001)], 0.0066]); }
  const at = (rf, a, y, o = 0) => [sin(a) * (rf(a, y) + o), y, cos(a) * (rf(a, y) + o)];
  const edgeAt = (s, y, o = 0) => { const x = openC(y) + s * openW(y); let lo = -1.45, hi = 1.45; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (sin(m) * Rt(m, y) < x) lo = m; else hi = m; } const a = (lo + hi) / 2; return at(Rt, a, y, o); };
  const ys = Array.from({ length: 30 }, (_, i) => lerp(0.165, 0.925, i / 29));
  const cords = tubes([-1, 1].map((s) => ({ pts: ys.map((y) => edgeAt(s, y, -0.001)), r: 0.0068, sides: 6 })));
  // hem: a cast metal border that follows every fold, its upper edge cut in flames or waves
  const edgeA = (sgn) => { const p = edgeAt(sgn, 0.17); return atan2(p[0], p[2]); }, a0h = edgeA(1), a1h = edgeA(-1) + 2 * PI, M = tide ? 21 : 26, per = 5, cols = M * per, hemPt = (i, k) => {
    const a = lerp(a0h, a1h, i / cols), f = (i % per) / per, h = tide ? [0, 0.006, 0.014, 0.025, 0.02][i % per] : [0, 0.009, 0.027, 0.012, 0.002][i % per];
    const [y, o] = [[0.156, -0.004], [0.156, 0.005], [0.161, 0.0075], [0.167, 0.005], [0.172, 0.005], [0.177, 0.0068], [0.182, 0.0048], [0.188 + h, 0.0042], [0.189 + h, -0.003]][k]; return at(Rt, a, y, o); };
  const hem = facing(capped(gridMesh(Array.from({ length: cols + 1 }, (_, i) => Array.from({ length: 9 }, (_, k) => hemPt(i, k))), true)), (q) => [q[0], 0, q[2]]);
  return { over, kirtle, kirtleMesh, studs: studs.length ? beads(studs, 6, 2) : null, trim: hem, cords, Rt, at, kirtleR, openW, openC };
}

// ---- bodice, skin above the neckline, stomacher, girdle
export function buildTorso(tide, G) {
  const bust = ellipsoid(0.044, 0.044, 0.04).at(0.043, 1.128, 0.052).mirrorX();
  const form = smoothUnion(0.05,
    ellipsoid(0.103, 0.1, 0.074).at(0, 1.125, -0.004), ellipsoid(0.083, 0.085, 0.069).at(0, 0.995, 0), bust,
    roundCone([0.085, 1.203, -0.012], [0.122, 1.194, -0.012], 0.043, 0.038).mirrorX(), roundCone([0, 1.19, -0.015], [0, 1.235, -0.014], 0.075, 0.05));
  const skin = form.round(-0.007).keep(box(0.3, 0.16, 0.24, 0.01).at(0, 1.2, 0))
    .cut(sweep([[0.02, 1.214, 0.056], [0.05, 1.222, 0.046], [0.09, 1.232, 0.02]], { r: 0.003 }).mirrorX(), 0.016); // collarbones
  const low = (x, z) => 0.93 - (z > 0 ? 0.058 * smoothstep(0.075, 0, abs(x)) : 0) - (z < 0 ? 0.03 * smoothstep(0.06, 0, abs(x)) : 0);
  const flare = shape((x, y, z) => { const a = atan2(x, z); return (hypot(x, z) - G.Rt(a, clamp(y, 0.8, 1.0)) - 0.0085 + 0.045 * smoothstep(0.935, 0.985, y)) * 0.7; }, [-0.3, 0.84, -0.3, 0.3, 1.0, 0.3]).keep(box(0.5, 0.16, 0.5, 0.001).at(0, 0.91, 0));
  const neckline = tide
    ? shape((x, y, z) => { const v = 1.105 + 1.15 * abs(x) + 0; return z > 0 ? max((v - y) * 0.65, abs(x) - 0.088) : max(hypot(x, z + 0.014) - 0.062, 1.17 - y); }, [-1, 0, -1, 1, 2, 1])                  // deep V
    : shape((x, y, z) => z > 0 ? max((1.158 + 0.1 * abs(x) * abs(x) * 20 - y), abs(x) - 0.083) : max(hypot(x, z + 0.014) - 0.062, 1.17 - y), [-1, 0, -1, 1, 2, 1]); // square
  const whole = smoothUnion(0.03, form, flare);
  let bodice = whole.cut(shape((x, y, z) => (y - low(x, z)) * 0.7, [-1, 0, -1, 1, 2, 1]), 0.004).cut(neckline, 0.006);
  const lowCord = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * 2 * PI; let y = 0.93, q = [0, 0, 0]; for (let k = 0; k < 6; k++) { const r = castFrom((v) => whole.f(sin(a) * v, y, cos(a) * v)); q = [sin(a) * r, y, cos(a) * r]; y = low(q[0], q[2]) + 0.002; } return q; }); lowCord.push(lowCord[0]);
  const seam = (x0, x1) => shape((x, y, z) => abs(x) - lerp(x0, x1, clamp((y - 0.93) / 0.22)), [-1, 0, -1, 1, 2, 1]);
  bodice = bodice.groove(seam(0.052, 0.078), 0.0022, 0.0022);
  const stomLine = (y) => 0.004 + 0.05 * smoothstep(0.86, 1.17, y);
  const stom = form.round(0.0035).add(flare.round(0.004), 0.03).keep(shape((x, y, z) => max((abs(x) - (tide ? 0.02 + 0.012 * sin(y * 40) * 0 : stomLine(y))) * 0.9, z > 0 ? -1 : 0.1, low(0, 1) + 0.006 - y, y - 1.2), [-0.1, 0.86, 0, 0.1, 1.2, 0.2]), 0.002).cut(neckline.round(0.001), 0.003);
  const cast = castFrom;
  const onForm = (x, y, o = 0) => [x, y, cast((z) => whole.f(x, y, z)) + o];
  const onAny = (ax, y, o = 0) => { const d = [sin(ax), cos(ax)], r = cast((q) => whole.f(d[0] * q, y, d[1] * q)); return [d[0] * (r + o), y, d[1] * (r + o)]; };
  const metal = [], T = [], line = (pts, r, per = 4) => T.push({ pts: spline(pts, per), r });
  if (!tide) {
    for (const s of [-1, 1]) line(Array.from({ length: 14 }, (_, i) => { const y = lerp(0.885, 1.157, i / 13); return onForm(s * (stomLine(y) + 0.003), y, 0.001); }), 0.0042, 1);
    for (let i = 0; i < 5; i++) { const y = 0.935 + i * 0.045, p = onForm(0, y, 0.004); // a flame-shaped mount on each row, growing toward the neckline
      const k = 0.75 + i * 0.16; metal.push(extrude(spline([[0, 0.017], [0.004, 0.006], [0.012, 0.004], [0.007, -0.006], [0, -0.011], [-0.007, -0.006], [-0.012, 0.004], [-0.004, 0.006]], 3, true).map(([a, b]) => [a * k, b * k]), 0.008, 0.002).rot(-0.12 + 0.12 * i, 0, 0).at(...p)); }
    line([onForm(-0.082, 1.2, 0.002), onForm(-0.08, 1.165, 0.002), onForm(-0.04, 1.159, 0.002), onForm(0, 1.158, 0.003), onForm(0.04, 1.159, 0.002), onForm(0.08, 1.165, 0.002), onForm(0.082, 1.2, 0.002)], 0.0046);
  } else {
    for (const s of [-1, 1]) line([0.0, 0.018, 0.04, 0.062, 0.084].map((x) => onForm(s * x, 1.103 + 1.15 * x, 0.001)), 0.0046, 3);
    for (let i = 0; i < 6; i++) { const y = 0.905 + i * 0.034, w = 0.016 + i * 0.006; for (const s of [-1, 1]) line([onForm(s * w, y + 0.02, 0.001), onForm(s * w * 0.5, y + 0.004, 0.003), onForm(0, y, 0.004)], (t) => 0.0024 + 0.0014 * t, 3); }
  }
  // girdle that sits on the hips and drops to a point in front, with a hanging pendant
  const gird = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 2 * PI, y = 0.905 - 0.052 * max(0, cos(a)) ** 3 - (tide ? 0.02 * sin(a) : 0); return onAny(a, y, 0.003); }); gird.push(gird[0]);
  const girdle = []; T.push({ pts: lowCord.slice(0, -1), r: 0.0036, sides: 4, closed: true }, { pts: gird.slice(0, -1), r: 0.005, closed: true });
  const pearls = []; for (let i = 0; i < 40; i += 2) pearls.push([add3(gird[i], norm([gird[i][0], 0, gird[i][2]]), 0.003), tide ? 0.0092 : 0.0088]);
  const drop = gird[0];
  const medal = cylinder(0.019, 0.009, 0.003).rot(PI / 2 - 0.12, 0, 0).at(drop[0], drop[1] - 0.008, drop[2] + 0.004), gem = ellipsoid(0.011, 0.012, 0.007).at(drop[0], drop[1] - 0.008, drop[2] + 0.0095);
  const chain = []; { let p = [drop[0], drop[1] - 0.03, 0]; for (let i = 0; i < 9; i++) { const y = p[1] - i * 0.018, x = G.openC(y) * 0.5 * (tide ? 1 : 0), z = max(G.Rt(0, y), G.kirtleR(0, y)) * 0 + G.kirtleR(atan2(x, 0.2), y) + 0.007; chain.push(i === 8 ? ellipsoid(0.0095, 0.016, 0.0075).at(x, y - 0.006, z) : (i % 2 ? sphere(0.0052) : torus(0.0062, 0.0021).rot(PI / 2, 0, 0)).at(x, y, z)); } }
  return { bodice, skin, stom, metal: union(...metal, ...girdle, medal, ...chain), cords: tubes(T), pearls: beads(pearls, 8, 2), gem, form, onForm, onAny };
}

// ---- hands: wrist at the origin, fingers along +y, palm facing +z, thumb on +x (right hand)
function hand(curls, { spread = 0.05, thumb = [0.5, 0.35, 0.3], ring = false } = {}) {
  const palm = smoothUnion(0.014, roundCone([-0.012, 0.022, 0], [-0.017, 0.058, 0.001], 0.0125, 0.0095), roundCone([0.01, 0.022, 0.001], [0.0165, 0.06, 0], 0.0135, 0.0098), roundCone([0, -0.02, 0], [0, 0.012, 0], 0.0145, 0.0135), ellipsoid(0.011, 0.018, 0.0105).rot(0, 0, -0.4).at(0.0165, 0.028, 0.0075));
  const f = [], root = [[0.0185, 0.062, 0], [0.0065, 0.066, -0.001], [-0.0055, 0.064, -0.001], [-0.0165, 0.057, 0.001]], len = [[0.027, 0.018, 0.0145], [0.03, 0.0205, 0.0155], [0.0285, 0.019, 0.015], [0.022, 0.0145, 0.013]], rad = [0.0074, 0.0076, 0.0072, 0.0064];
  for (let i = 0; i < 4; i++) { const sp = (1.5 - i) * spread; let p = root[i], g = 0; const pts = [p], c = curls[i]; for (let k = 0; k < 3; k++) { g += c[k]; const d = [sin(sp) * cos(g), cos(sp) * cos(g), sin(g)]; p = add3(p, d, len[i][k]); pts.push(p); } const r = rad[i]; f.push(smoothUnion(0.004, roundCone(pts[0], pts[1], r, r * 0.92), roundCone(pts[1], pts[2], r * 0.94, r * 0.82), roundCone(pts[2], pts[3], r * 0.84, r * 0.66))); }
  if (Array.isArray(thumb[0])) { const [a, b, c, d] = thumb; f.push(smoothUnion(0.005, roundCone(a, b, 0.0108, 0.0086), roundCone(b, c, 0.0084, 0.0076), roundCone(c, d, 0.0078, 0.006))); } else { const [out, bend, tip] = thumb; const a = [0.0165, 0.018, 0.006], b = add3(a, [sin(out) , cos(out), bend * 0.8], 0.025), c = add3(b, norm([sin(out - tip * 0.6), cos(out - tip * 0.6), bend * 1.6]), 0.021), d = add3(c, norm([sin(out - tip * 1.6), cos(out - tip * 1.6), bend * 2]), 0.017); f.push(smoothUnion(0.005, roundCone(a, b, 0.0105, 0.0085), roundCone(b, c, 0.0084, 0.0076), roundCone(c, d, 0.0078, 0.0058))); }
  const s = smoothUnion(0.0045, palm, ...f);
  return s;
}

export function buildArms(tide) {
  const J = joints(tide), out = { J };
  const limb = (a, b, mk) => { const d = b.map((v, i) => v - a[i]), L = hypot(...d); return frame(mk(L), a, d, [0, 0, 1]); };
  const fistR = hand([[1.25, 1.5, 0.75], [1.3, 1.5, 0.8], [1.3, 1.5, 0.8], [1.25, 1.45, 0.8]], { spread: 0.03, thumb: [[0.0155, 0.018, 0.007], [0.0265, 0.038, 0.021], [0.0215, 0.053, 0.037], [0.0065, 0.058, 0.0425]] });
  const softL = tide ? hand([[-0.08, 0.12, 0.1], [0.12, 0.22, 0.16], [0.2, 0.3, 0.2], [0.05, 0.25, 0.2]], { spread: 0.13, thumb: [0.85, 0.3, 0.15] })
    : hand([[0.22, 0.3, 0.18], [0.24, 0.34, 0.2], [0.26, 0.36, 0.2], [0.24, 0.36, 0.2]], { spread: 0.1, thumb: [1.0, 0.2, 0.2] });
  out.handR = frame(fistR, J.wrR, J.handR.y, J.handR.z);
  const m = softL.f, b = softL.b; // left hand: mirror the thumb side
  out.handL = frame(shape((x, y, z) => m(-x, y, z), [-b[3], b[1], b[2], -b[0], b[4], b[5]]), J.wrL, J.handL.y, J.handL.z);
  const A = frameAxes(J.handR.y, J.handR.z); out.grip = add3(add3(add3(J.wrR, A.Y, 0.052), A.Z, 0.0215), A.X, 0.004);
  const cuffs = [], lining = [], sleeve = (sh, el, wr) => {
    const elbow = sphere(0.03).at(...el);
    if (!tide) {
      // puffed upper sleeve, slashed into panes, gathered by a band above the elbow; close-fitting forearm
      const puff = limb(sh, el, (L) => shape((x, y, z) => { const t = clamp(y / L, -0.25, 1), r = curve([-0.25, 0.024], [-0.08, 0.05], [0.14, 0.064], [0.42, 0.06], [0.68, 0.043], [0.84, 0.031], [1, 0.029])(t), a = atan2(x, z), k = smoothstep(-0.15, 0.15, t) * smoothstep(0.82, 0.55, t), c = abs(sin(a * 3 + 0.5)); return max((hypot(x, z) - r + k * 0.0105 * (1 - c) ** 1.6 - k * 0.0045 * c) * 0.72, y - L, -0.22 * L - y); }, [-0.08, -0.06, -0.08, 0.08, L, 0.08]));
      const fore = limb(el, wr, (L) => shape((x, y, z) => { const t = clamp(y / L), r = curve([0, 0.03], [0.25, 0.031], [0.6, 0.026], [0.88, 0.022], [1, 0.024])(t), w = 0.0014 * sin(y * 330 + 2 * sin(atan2(x, z))) * smoothstep(0.55, 0.15, t); return max((hypot(x, z) - r - w) * 0.85, y - L * 0.97, -y); }, [-0.05, 0, -0.05, 0.05, L, 0.05]));
      const du = el.map((v, i) => v - sh[i]), Lu = hypot(...du), df = wr.map((v, i) => v - el[i]), Lf = hypot(...df), h = Lf * 0.9, ring = (r, y, w) => [0, 1, 2, 3, 4, 5, 6].map((k) => { const g = k / 6 * PI; return [r + sin(g) * 0.0075, y - cos(g) * w]; });
      cuffs.push(joinMesh([turned(ring(0.027, Lu * 0.8, 0.008), 14, sh, du), turned([[0.02, h - 0.014], [0.027, h - 0.014], [0.0305, h - 0.009], [0.0275, h - 0.003], [0.0275, h + 0.004], [0.0305, h + 0.009], [0.034, h + 0.016], [0.0325, h + 0.0185], [0.02, h + 0.0165]], 16, el, df)]));
      lining.push(limb(sh, el, (L) => shape((x, y, z) => { const t = clamp(y / L, 0, 1), r = curve([0, 0.05], [0.14, 0.0555], [0.42, 0.0515], [0.62, 0.036], [0.7, 0.026])(t); return max((hypot(x, z) - r) * 0.8, y - L * 0.66, -y); }, [-0.07, 0, -0.07, 0.07, L * 0.66, 0.07])));
      return smoothUnion(0.012, puff, fore, elbow);
    }
    // Tide: tight ribbed upper sleeve, then a long bell that drops below the wrist
    const up = limb(sh, el, (L) => shape((x, y, z) => { const t = clamp(y / L, -0.2, 1), r = curve([-0.2, 0.02], [0, 0.0405], [0.25, 0.04], [0.7, 0.033], [1, 0.03])(t), a = atan2(x, z); return max((hypot(x, z) - r - 0.0022 * (abs(sin((a + y * 14) * 5)) - 0.6)) * 0.8, y - L, -0.2 * L - y); }, [-0.06, -0.06, -0.06, 0.06, L, 0.06]));
    const d = norm(wr.map((v, i) => v - el[i])), L = hypot(...wr.map((v, i) => v - el[i]));
    const D = norm([0, -1, -0.45].map((v, i) => v - d[i] * dot([0, -1, -0.45], d))), E = cross(d, D); // hang direction, across
    const bellAt = (off) => shape((x, y, z) => { const p = [x - el[0], y - el[1], z - el[2]], s = dot(p, d), t = clamp(s / L, 0, 1), r = curve([0, 0.031], [0.35, 0.031], [0.7, 0.037], [1, 0.046])(t) + off, sag = 0.075 * smoothstep(0.3, 1, t) ** 1.5; let h = dot(p, D); const w = dot(p, E), len = r + sag; if (h > 0) h *= r / len; const a = atan2(w, h); return (hypot(w, h) - r - 0.0024 * sin(a * 8) * smoothstep(0.35, 0.9, t)) * lerp(1, r / len, 0.75); }, [min(el[0], wr[0]) - 0.13, min(el[1], wr[1]) - 0.15, min(el[2], wr[2]) - 0.13, max(el[0], wr[0]) + 0.13, max(el[1], wr[1]) + 0.13, max(el[2], wr[2]) + 0.13]);
    const slice = (s0, s1) => shape((x, y, z) => { const p = [x - el[0], y - el[1], z - el[2]], s = dot(p, d) + 0.18 * dot(p, D); return max(s - s1, s0 - s); }, [-1, 0, -1, 1, 2, 1]);
    const bell = bellAt(0).keep(slice(0, L * 0.95), 0.003), cut = bellAt(-0.0095).keep(slice(L * 0.5, L * 1.2), 0.01);
    const inner = limb(el, wr, (l) => roundCone([0, 0, 0], [0, l * 0.95, 0], 0.026, 0.0165));
    const rim = (k, off) => { const B = bellAt(off); return Array.from({ length: 22 }, (_, i) => { const g = i / 22 * 2 * PI, u = D.map((v, q) => v * cos(g) + E[q] * sin(g)), at0 = (r) => { const h = r * cos(g), s = k * L - 0.18 * h; return el.map((v, q) => v + d[q] * s + u[q] * r); }, r = castFrom((r2) => B.f(...at0(r2)), 0.2); return at0(r); }); };
    cuffs.push(tubes([{ pts: rim(0.94, 0), r: 0.0042, closed: true }, { pts: rim(0.86, 0.0004), r: 0.0026, sides: 4, closed: true }]));
    return smoothUnion(0.02, up, elbow, sphere(0.0415).at(...sh), bell.cut(cut, 0.003)).add(inner, 0.002);
  };
  out.sleeveR = sleeve(J.shR, J.elR, J.wrR); out.sleeveL = sleeve(J.shL, J.elL, J.wrL); out.cuffR = cuffs[0]; out.cuffL = cuffs[1]; out.liningR = lining[0]; out.liningL = lining[1];
  return out;
}

// ---- swords, modelled along +y from the grip centre: pommel below, blade above
export function buildSword(tide, J, grip) {
  const wrapG = shape((x, y, z) => max(hypot(x, z) - 0.0088 - 0.001 * sin(y * 900 + atan2(x, z)), abs(y) - 0.036) * 0.7, [-0.012, -0.036, -0.012, 0.012, 0.036, 0.012]);
  let hilt; const bars = [], bar = (pts, r, sides = 6) => bars.push({ pts: spline(pts, 4), r: Array.isArray(r) ? curve(...r.map((v, i) => [i / (r.length - 1), v])) : r, sides }), N = 16, rows = [];
  if (!tide) {
    const pommel = lathe([[0, -0.066], [0.007, -0.064], [0.0125, -0.055], [0.0125, -0.049], [0.007, -0.041], [0.0085, -0.034], [0, -0.034]], 0.001);
    bar([[0, 0.044, -0.062], [0, 0.039, -0.04], [0, 0.04, 0], [0, 0.043, 0.04], [0, 0.052, 0.06]], [0.0066, 0.0042, 0.006, 0.0042, 0.0066]);
    bar([[0, 0.042, -0.02], [0, 0.03, -0.044], [0, -0.01, -0.047], [0, -0.045, -0.026], [0, -0.056, -0.008]], 0.0037);
    for (const s of [-1, 1]) { bar([[0, 0.042, -0.03], [s * 0.026, 0.05, -0.012], [s * 0.028, 0.054, 0.012], [0, 0.044, 0.034]], 0.0035, 5); bar([[0, 0.046, s * 0.02], [0, 0.06, s * 0.022], [0, 0.068, s * 0.0205]], 0.003, 4); }
    bars.push({ pts: Array.from({ length: 14 }, (_, i) => [sin(i / 7 * PI) * 0.021, 0.066, cos(i / 7 * PI) * 0.021]), r: 0.0032, closed: true });
    hilt = pommel;
    for (let i = 0; i <= N; i++) { const t = i / N, y = 0.036 + 0.53 * t, w = lerp(0.0115, 0.0062, t) * (t > 0.93 ? (1.005 - t) / 0.075 : 1), th = lerp(0.0054, 0.0034, t) * (t > 0.93 ? (1.005 - t) / 0.075 : 1), g = t < 0.55 ? 0.55 : 0.98; rows.push([[0, y, w], [th * 0.8, y, w * 0.32], [th * g, y, 0], [th * 0.8, y, -w * 0.32], [0, y, -w], [-th * 0.8, y, -w * 0.32], [-th * g, y, 0], [-th * 0.8, y, w * 0.32]]); }
  } else {
    const cx = (y) => -0.085 * smoothstep(0, 1, 1) * ((y - 0.04) / 0.5) ** 2; // curve toward the back edge
    const pommel = sweep([[0, -0.032, 0], [0, -0.046, -0.002], [0, -0.058, -0.012], [0, -0.058, -0.024], [0, -0.049, -0.027]], { r: [0.0085, 0.0095, 0.008, 0.006, 0.004] });
    const shell = ellipsoid(0.034, 0.03, 0.036).at(0, 0.026, 0.004).shell(0.004).keep(halfSpace([0, -1, 0], [0, 0.034, 0]), 0.002).displace((x, y, z) => 0.0016 * abs(sin(atan2(x, z) * 7)), 0.002).cut(cylinder(0.006, 0.1).at(0, 0.05, 0));
    bar([[0, 0.032, -0.05], [0, 0.04, -0.03], [0, 0.036, 0], [0, 0.026, 0.034], [0, -0.004, 0.047], [0, -0.034, 0.036], [0, -0.047, 0.012]], [0.0055, 0.0042, 0.006, 0.0045, 0.0042, 0.004, 0.0045]);
    hilt = union(pommel, shell, lathe([[0, 0.05], [0.012, 0.05], [0.0095, 0.066], [0, 0.068]], 0.0015));
    for (let i = 0; i <= N; i++) { const t = i / N, y = 0.036 + 0.52 * t, w = lerp(0.0125, 0.0175, smoothstep(0.35, 0.72, t)) * (1 - smoothstep(0.7, 1.0, t) ** 1.5 * 0.97), th = 0.005 * (1 - 0.5 * t) * (t > 0.95 ? 0.4 : 1), c = cx(max(y, 0.04)) - 0.35 * (0.0145 - w), g = t < 0.68 ? 0.62 : 1; rows.push([[0, y, c + w], [th * 0.5, y, c + w * 0.45], [th, y, c - w * 0.05], [th * g, y, c - w * 0.42], [th, y, c - w * 0.8], [0, y, c - w], [-th, y, c - w * 0.8], [-th * g, y, c - w * 0.42], [-th, y, c - w * 0.05], [-th * 0.5, y, c + w * 0.45]]); }
  }
  const edge = [0, 1, 0.1], pl = (s) => frame(s, grip, J.blade, edge.map((v, i) => [0.1, 0.75, 0.66][i]));
  const ax = frameAxes(J.blade, [0.1, 0.75, 0.66]), m = capped(gridMesh(rows, true)), mb = tubes(bars); for (const m2 of [m, mb]) for (let i = 0; i < m2.p.length; i += 3) { const [x, y, z] = [m2.p[i], m2.p[i + 1], m2.p[i + 2]]; for (let k = 0; k < 3; k++) m2.p[i + k] = grip[k] + ax.X[k] * x + ax.Y[k] * y + ax.Z[k] * z; }
  return { bars: mb, hilt: pl(union(hilt)), grip: pl(wrapG), blade: m };
}

// ---- crown, collar, shoulder pieces and hair. Head centre is HEAD_AT; the crown tips back a little.
export function buildRegalia(tide, T) {
  const tip = (s) => s.rotAt([0, 1.57, -0.01], -0.14, 0, 0);
  const metal = [], gems = [], cap = []; let finial = null;
  const Y = 1.556, C = [0, 0, -0.014], n = tide ? 9 : 8;
  if (!tide) {
    const band = lathe([[0.078, Y], [0.1, Y], [0.1025, Y + 0.003], [0.1, Y + 0.008], [0.0985, Y + 0.012], [0.1, Y + 0.026], [0.103, Y + 0.031], [0.1015, Y + 0.036], [0.08, Y + 0.036]], 0.001).scale(0.98, 1, 1.13).at(...C); metal.push(band);
    for (let i = 0; i < n; i++) { // flame-shaped rays, leaning outward, tall and short in turn
      const a = i / n * 2 * PI, tall = i % 2 === 0, h = tall ? 0.125 : 0.078;
      const out = spline([[-0.017, 0], [-0.022, h * 0.22], [-0.0165, h * 0.45], [-0.0055, h * 0.72], [0.001, h], [0.007, h * 0.74], [0.0185, h * 0.42], [0.022, h * 0.2], [0.017, 0]], 4);
      let ray = extrude(out, 0.0068, 0.0022); const inn = extrude(out.map(([x, y]) => [x * 0.55, h * 0.12 + y * 0.6]), 0.02, 0.001).at(0, 0, 0.0115); ray = ray.cut(inn, 0.0015);
      metal.push(union(ray, sphere(tall ? 0.0092 : 0.0068).at(0.001, h + 0.003, 0)).rot(0.27, 0, 0).at(0, Y + 0.03, 0.1015).rot(0, a, 0).scale(0.98, 1, 1.13).at(...C));
      gems.push(ellipsoid(0.0085, 0.0078, 0.005).at(0, Y + 0.0185, 0.0995).rot(0, a, 0).scale(0.98, 1, 1.13).at(...C));
      metal.push(torus(0.0095, 0.0018).rot(PI / 2, 0, 0).at(0, Y + 0.0185, 0.0995).rot(0, a, 0).scale(0.98, 1, 1.13).at(...C));
    }
    // velvet-red cap gathered under a turned finial: the ball every queen carries
    cap.push(shape((x, y, z) => { const a = atan2(x, z), r = hypot(x, z), q = curve([0, 0.09], [0.03, 0.093], [0.06, 0.082], [0.085, 0.055], [0.1, 0.02], [0.108, 0.0])(y); return max((r - q - 0.003 * (abs(sin(a * 8)) - 0.5) * smoothstep(0.1, 0.07, y)) * 0.6, -y, y - 0.106); }, [-0.1, 0, -0.1, 0.1, 0.108, 0.1]).at(0, Y + 0.02, C[2]));
    finial = turned([[0.03, 0.089], [0.032, 0.095], [0.02, 0.103], [0.0085, 0.112], [0.0068, 0.13], [0.012, 0.136], [0.012, 0.141], [0.0075, 0.1445], [0.016, 0.1488], [0.0225, 0.158], [0.0238, 0.1635], [0.0262, 0.1645], [0.0262, 0.1675], [0.0238, 0.1685], [0.0225, 0.174], [0.016, 0.1832], [0.006, 0.1876], [0.0052, 0.1905], [0.0068, 0.195], [0.0045, 0.1995], [0.0004, 0.201]].map(([r, y]) => [r, y]), 14, [0, Y + 0.02, C[2]]);
    { const c = Math.cos(-0.14), q = Math.sin(-0.14); for (let i = 0; i < finial.p.length; i += 3) { const y = finial.p[i + 1] - 1.57, z = finial.p[i + 2] + 0.01; finial.p[i + 1] = 1.57 + y * c - z * q; finial.p[i + 2] = -0.01 + y * q + z * c; } }
  } else {
    // a low circlet that rises to a point in front, with curling wave crests all bending the same way
    const rise = (a) => 0.02 * max(0, cos(a)) ** 6;
    metal.push(shape((x, y, z) => { const a = atan2(x, z), r = hypot(x, z), m = Y + 0.013 + rise(a) * 0.5, h = 0.013 + rise(a) * 0.5; return max(abs(r - 0.1) - 0.0035 - 0.0015 * smoothstep(h * 0.55, h * 0.85, abs(y - m)), abs(y - m) - h) * 0.8; }, [-0.108, Y - 0.01, -0.108, 0.108, Y + 0.06, 0.108]).scale(0.98, 1, 1.13).at(...C));
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * PI, f = 0.5 + 0.5 * cos(a), h = lerp(0.1, 0.165, f);
      const crest = sweep([[-0.014, 0.0, 0], [-0.012, h * 0.35, 0.006], [-0.001, h * 0.68, 0.016], [0.014, h * 0.92, 0.024], [0.025, h * 0.97, 0.028], [0.029, h * 0.86, 0.029], [0.022, h * 0.8, 0.028]], { r: [0.0215, 0.019, 0.0145, 0.0105, 0.0085, 0.0068, 0.005], flat: 0.45, up: [0, 0.12, 1], per: 4 });
      metal.push(crest.at(0, Y + 0.02 + rise(a) * 0.6, 0.0985).rot(0, a, 0).scale(0.98, 1, 1.13).at(...C));
      metal.push(sweep([[0.016, 0, 0], [0.014, h * 0.2, 0.004], [0.007, h * 0.4, 0.011]], { r: [0.0085, 0.0065, 0.0025] }).at(0, Y + 0.02, 0.0985).rot(0, a, 0).scale(0.98, 1, 1.13).at(...C));
      const b = a + PI / n; metal.push(sphere(0.0082).at(0, Y + 0.036 + rise(b), 0.1025).rot(0, b, 0).scale(0.98, 1, 1.13).at(...C));
    }
    gems.push(ellipsoid(0.0125, 0.0185, 0.008).at(0, Y + 0.028, 0.1115).scale(1, 1, 1.08).at(...C));
  }
  const ears = [-1, 1].map((s) => tide ? beads([0, 1, 2].map((k) => [[s * 0.0885, 1.43 - k * 0.0165, 0.004 + k * 0.001], 0.0064 + k * 0.0014]), 7, 4, true).mesh
    : joinMesh([tubes([{ pts: Array.from({ length: 9 }, (_, i) => [s * 0.0875, 1.427 + sin(i / 4.5 * PI) * 0.0078, 0.006 + cos(i / 4.5 * PI) * 0.0078]), r: 0.002, sides: 4, closed: true }]), turned([[0.0004, -0.006], [0.003, -0.011], [0.0066, -0.021], [0.0056, -0.03], [0.0004, -0.036]].reverse(), 8, [s * 0.0875, 1.427, 0.006])]));
  // collar
  let collar, wires;
  if (!tide) { // standing fan of nine flame tongues on brass wires
    const span = 2.05, N = 9, y0 = 1.212;
    const H = (b) => { const u = (b / span * 0.5 + 0.5) * N, f = u - Math.floor(u), e = 1 - (abs(b) / span) ** 2; return (0.095 + 0.15 * e) * (0.8 + 0.2 * (1 - abs(f * 2 - 1)) ** 0.75); };
    const rad = (b, y) => { const t = (y - y0) / 0.25; return (0.092 + 0.1 * t ** 1.25 + 0.012 * t) * (1 + 0.16 * smoothstep(1.2, 0.2, abs(abs(b) - 1.4))); };
    const sheet = (th) => shape((x, y, z) => { const b = atan2(x, -(z + 0.012)), r = hypot(x, z + 0.012), u = (b / span * 0.5 + 0.5) * N, f = u - Math.floor(u); return max((abs(r - rad(b, clamp(y, y0, 1.5)) - 0.006 * (1 - (2 * f - 1) ** 2) * smoothstep(y0, y0 + 0.08, y)) - th) * 0.7, (y - y0 - H(clamp(b, -span, span))) * 0.6, y0 - 0.012 - y, (abs(b) - span) * 0.1); }, [-0.25, y0 - 0.02, -0.27, 0.25, y0 + 0.27, 0.15]);
    collar = sheet(0.0038);
    const P = (b, y, o = 0) => [sin(b) * (rad(b, y) + o), y, -cos(b) * (rad(b, y) + o) - 0.012], w = [];
    for (let i = 0; i <= N; i++) { const b = (i / N * 2 - 1) * span * 0.995, h = H(b * 0.9999); w.push({ pts: [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => P(b, y0 + h * t * 0.97)), r: (t) => 0.0072 - 0.0022 * t }); }
    const rimP = []; for (let i = 0; i <= N * 6; i++) { const b = (i / (N * 6) * 2 - 1) * span * 0.998, f = (i % 6) / 6; rimP.push(P(b, y0 + H(b) - 0.002, 0.006 * (1 - (2 * f - 1) ** 2))); } w.push({ pts: rimP, r: 0.0038, sides: 4 }); const tipBalls = [];
    for (let i = 0; i < N; i++) { const b = ((i + 0.5) / N * 2 - 1) * span; tipBalls.push([P(b, y0 + H(b) + 0.003, 0.006), 0.0078]); }
    wires = joinMesh([tubes(w), beads(tipBalls, 8, 4, true).mesh]);
  } else { // two shoulder fins, like breaking waves, ribbed
    const fin = (s) => { const pts = [[0.07, 1.225, -0.035], [0.12, 1.245, -0.04], [0.17, 1.285, -0.05], [0.2, 1.345, -0.065], [0.195, 1.405, -0.08]].map((p) => [p[0] * s, p[1], p[2]]); return pts; };
    const blade = shape((x, y, z) => { const X = abs(x), t = clamp((y - 1.2) / 0.21), xc = 0.105 + 0.1 * t ** 0.7 - 0.012 * smoothstep(0.8, 1, t), zc = -0.03 - 0.055 * t, w = lerp(0.075, 0.006, t ** 1.5), u = (z - zc) / w, q = xc + 0.022 * u * u * (1 - t); return max((abs(X - q) - 0.0045 - 0.0016 * abs(sin((u + t * 0.8) * 7))) * 0.55, (abs(u) - 1) * w * 0.7, y - 1.41, 1.185 - y); }, [-0.24, 1.185, -0.14, 0.24, 1.41, 0.08]);
    collar = blade;
    const w = []; for (const s of [-1, 1]) for (const e of [-1, 1]) { const p = []; for (let i = 0; i <= 10; i++) { const t = i / 10, y = 1.197 + 0.21 * t, wd = lerp(0.075, 0.006, t ** 1.5), xc = 0.105 + 0.1 * t ** 0.7 - 0.012 * smoothstep(0.8, 1, t) + 0.022 * (1 - t); p.push([s * xc, y, -0.03 - 0.055 * t + e * wd]); } w.push({ pts: p, r: 0.0054, sides: 6 }); }
    wires = joinMesh([tubes(w), beads([-1, 1].map((s) => [[s * 0.195, 1.412, -0.086], 0.0098]), 10, 5, true).mesh]);
  }
  const list = [], NN = tide ? 26 : 22; for (let i = 0; i < NN; i++) { const a = i / NN * 2 * PI; if (cos(a) < -0.25) continue; const y = 1.246 - (tide ? 0.03 : 0.024) * max(0, cos(a)) ** 2, r = castFrom((q) => T.skinAll.f(sin(a) * q, y, cos(a) * q - 0.014)); list.push([[sin(a) * (r + 0.002), y, cos(a) * (r + 0.002) - 0.014], (tide ? 0.0056 : 0.0048) * (1 + 0.35 * max(0, cos(a)) ** 6)]); }
  const p0 = list[0][0]; if (tide) list.push([[p0[0], p0[1] - 0.0135, p0[2] + 0.0045], 0.0068], [[p0[0], p0[1] - 0.026, p0[2] + 0.008], 0.005]);
  else T.pendant = (ellipsoid(0.0075, 0.0105, 0.0055).at(p0[0], p0[1] - 0.015, p0[2] + 0.0055));
  return { crown: tip(union(...metal)), ears: joinMesh(ears), finial, gems: tip(union(...gems)), cap: cap.length ? tip(cap[0]) : null, collar, wires, necklace: beads(list, 8, 3) };
}

export function buildHair(tide) {
  const C = [0, 1.505, -0.008], r = rng(tide ? 23 : 7), locks = [];
  const S = (a, e, o = 0) => [C[0] + sin(a) * cos(e) * (0.09 + o), C[1] + sin(e) * (0.1 + o), C[2] - 0.009 + cos(a) * cos(e) * (0.109 + o)]; // point on the scalp
  // skull cap; the hairline is an arch from the parting down past the temples
  const face = shape((x, y, z) => { const X = abs(x), top = 1.57 - 7.5 * x * x; return max(-(z - 0.02 + 0.25 * max(0, 1.44 - y)), y - top, X - 0.0765) * 0.7; }, [-0.1, 1.3, -0.02, 0.1, 1.6, 0.2]);
  const cap = ellipsoid(0.0945, 0.103, 0.115).at(0, 1.508, -0.0165).cut(face, 0.02).cut(halfSpace([0, 1, 0.35], [0, 1.425, -0.02]), 0.02);
  /** A lock is three strands lying side by side, crossing slowly, so its grooves run along the flow of the hair. */
  const lock = (pts, rad, { up, flat = 0.6, cross: X = 0.8, per = 4 }) => {
    const P = spline(pts, per), n = P.length, R = (t) => { const u = t * (rad.length - 1), i = min(rad.length - 2, Math.floor(u)); return lerp(rad[i], rad[i + 1], u - i); }, ph = r() * 6;
    for (let k = 0; k < 3; k++) { const q = P.map((p, i) => { const a = P[max(0, i - 1)], b = P[min(n - 1, i + 1)], T = norm(b.map((v, d) => v - a[d])), side = norm(cross(T, up)), U = cross(side, T), t = i / (n - 1), w = R(t), s = (k - 1) + 0.25 * sin(ph + t * 5 * X + k * 2.1), lift = 0.18 * sin(ph + t * 7 * X + k * 2.1) + (k === 1 ? 0.18 : 0); return p.map((v, d) => v + side[d] * s * w * 0.54 + U[d] * lift * w); }); locks.push(sweep(q, { r: (t) => max(0.0016, R(t) * 0.52), flat: flat + 0.12, up, per: 1 })); }
  };
  const part = 0, N = 11;
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    const t = i / (N - 1), z0 = lerp(0.094, -0.07, t), top = [part + s * 0.005, C[1] + 0.1 * sqrt(max(0, 1 - ((z0 + 0.017) / 0.118) ** 2)) + 0.002, z0], w = 0.0165 + r() * 0.003, j = 0.004 * r();
    const m1 = S(s * lerp(0.5, 2.6, t), lerp(0.62, 0.78, t), 0.004 + j), m2 = S(s * lerp(0.98, 2.9, t), lerp(0.3, 0.2, t), 0.006 + j), m3 = S(s * lerp(1.42, 3.05, t), lerp(-0.12, -0.28, t), 0.007 + j);
    if (tide) lock([top, m1, m2, m3, [s * lerp(0.082, 0.015, t), 1.41, -0.075 - 0.03 * t]], [w * 0.5, w, w * 1.05, w, w * 0.6], { up: [s * 0.8, 0.45, 0.1] });
    else lock([top, m1, m2, m3, t < 0.45 ? [s * 0.097, 1.468, -0.036] : [s * 0.03, 1.43, -0.11]], [w * 0.5, w, w, w * 0.9, w * 0.55], { up: [s * 0.8, 0.45, 0.1] });
  }
  if (!tide) {
    // plaits coiled over the ears and a plaited knot low at the back: rings carved with crossing strands
    const plait = (R, q, n) => shape((x, y, z) => { const a = hypot(x, y) - R, phi = atan2(y, x), psi = atan2(z, a), d = hypot(a, z) - q, c = abs(sin(n * phi / 2 + 0.95 * abs(psi - PI / 2) * (abs(psi) < 4 ? 1 : 1))); return (d - 0.24 * q * (c ** 0.6 - 0.75)) * 0.75; }, [-R - q * 1.3, -R - q * 1.3, -q * 1.3, R + q * 1.3, R + q * 1.3, q * 1.3]);
    const coil = (R, q, n) => union(plait(R, q, n), plait(R - q * 1.75, q * 0.9, Math.round(n * 0.55)).at(0, 0, q * 0.55), sphere(q * 1.05).at(0, 0, q * 0.9));
    for (const s of [-1, 1]) locks.push(coil(0.027, 0.0125, 16).rot(0, s * PI / 2 - s * 0.12, 0).at(s * 0.1, 1.466, -0.05));
    locks.push(coil(0.034, 0.0155, 18).rot(-0.15, PI, 0).at(0, 1.46, -0.135));
    for (const s of [-1, 1]) lock([[s * 0.08, 1.553, 0.03], [s * 0.0845, 1.505, 0.047], [s * 0.0825, 1.455, 0.05], [s * 0.09, 1.42, 0.042], [s * 0.084, 1.388, 0.047], [s * 0.09, 1.362, 0.042]], [0.0055, 0.007, 0.0065, 0.006, 0.005, 0.0025], { up: [s, 0, 0.6], cross: 2.2 }); // one loose tendril each side
  } else {
    // long sea-worn hair: heavy waved locks down the back, one over her left shoulder
    for (let i = 0; i < 13; i++) { const u = i / 12 * 2 - 1, x0 = u * 0.08, len = 0.43 - 0.1 * abs(u) + r() * 0.06, ph = r() * 1.4 + i * 0.5, w = 0.0185 + r() * 0.005, p = []; for (let k = 0; k <= 8; k++) { const t = k / 8, y = 1.455 - len * t, bow = 0.1 + 0.028 * sin(t * 3.1), xx = x0 * (1 + 0.55 * smoothstep(0, 0.45, t) - 0.4 * smoothstep(0.5, 1, t)) + 0.013 * sin(t * 8 + ph) * smoothstep(0.05, 0.4, t); p.push([xx, y, -(bow + 0.02 * smoothstep(0.2, 0.5, t) - 0.042 * u * u + 0.009 * sin(t * 8 + ph + 1.2) + (i % 2) * 0.008)]); } lock(p, [w * 0.8, w, w * 1.1, w * 1.1, w, w * 0.9, w * 0.75, w * 0.5, 0.003], { up: [u * 0.5, 0, -1], per: 3 }); }
    for (let i = 0; i < 3; i++) { const o = i * 0.013; lock([[0.084, 1.47, -0.02 - o], [0.096, 1.4, -0.012 - o * 0.6], [0.094, 1.31, 0.02 - o * 0.3], [0.089 - o * 0.4, 1.24, 0.06 + o * 0.1], [0.078 + o * 0.4, 1.165, 0.098], [0.09 - o * 0.5, 1.09, 0.097], [0.075 + o * 0.3, 1.01 + o, 0.09]], [0.011, 0.015, 0.0155, 0.0145, 0.013, 0.01, 0.0025], { up: [0.5, 0, 1], cross: 1.3 }); }
    lock([[-0.07, 1.53, 0.06], [-0.092, 1.47, 0.04], [-0.099, 1.39, 0.008], [-0.103, 1.31, -0.03], [-0.085, 1.23, -0.08]], [0.006, 0.0125, 0.0145, 0.013, 0.005], { up: [-1, 0, 0.2] });
  }
  const under = shape((x, y, z) => min(y - 1.553, hypot(x / 0.98, (z + 0.014) / 1.13) - 0.0915) * 0.8, [-0.3, 0.8, -0.3, 0.3, 1.7, 0.3]).rotAt([0, 1.57, -0.01], -0.14, 0, 0); // tucked inside the crown band
  return smoothUnion(0.005, cap, ...locks).keep(under, 0.01).displace((x, y, z) => 0.0006 * noise3(x * 90, y * 30, z * 90, 4), 0.0007);
}
