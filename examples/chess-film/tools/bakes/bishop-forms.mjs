// Structured meshes for the bishop's thin work: piping, cords, bands, rolled paper, turned metal, book boards.
// Thin sculpted tubes lose their section when they are simplified, so these are laid out quad by quad instead.
const { sin, cos, PI, hypot, min, max } = Math, TAU = 2 * PI;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const mesh = (pts, tris) => ({ p: Float64Array.from(pts.flat()), idx: Uint32Array.from(tris.flat()) });
export function join(...ms) {
  ms = ms.flat(3); const p = [], idx = []; for (const m of ms) { const o = p.length / 3; for (const v of m.p) p.push(v); for (const i of m.idx) idx.push(i + o); }
  return { p: Float64Array.from(p), idx: Uint32Array.from(idx) };
}
export const move = (m, fn) => { const p = Float64Array.from(m.p); for (let i = 0; i < p.length; i += 3) { const q = fn([p[i], p[i + 1], p[i + 2]]); p[i] = q[0]; p[i + 1] = q[1]; p[i + 2] = q[2]; } return { p, idx: m.idx }; };
/** Rotate x, then y, then z, then shift: the same order as Shape.rot().at(). */
export const place = (m, at = [0, 0, 0], [rx, ry, rz] = [0, 0, 0]) => move(m, ([x, y, z]) => { let a = y * cos(rx) - z * sin(rx), b = y * sin(rx) + z * cos(rx); y = a; z = b; a = x * cos(ry) + z * sin(ry); b = -x * sin(ry) + z * cos(ry); x = a; z = b; a = x * cos(rz) - y * sin(rz); b = x * sin(rz) + y * cos(rz); return [a + at[0], b + at[1], z + at[2]]; });
/** Quads over nu x nv points. wrapU / wrapV close the sheet. */
export function sheet(nu, nv, fn, { wrapU = false, wrapV = false, flip = false } = {}) {
  const pts = [], t = []; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) pts.push(fn(i, j));
  const U = wrapU ? nu : nu - 1, V = wrapV ? nv : nv - 1; for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * nv + j, b = ((i + 1) % nu) * nv + j, c = ((i + 1) % nu) * nv + (j + 1) % nv, d = i * nv + (j + 1) % nv; t.push(flip ? [a, c, b] : [a, b, c], flip ? [a, d, c] : [a, c, d]); }
  return mesh(pts, t);
}
/**
 * Tube along points. up: outward vector, one or per point. r: number or (t, angle) => radius. flat: thickness along up / width.
 * open: only the outer half is built, for beads that sit on a surface.
 */
export function tube(P, { r = 0.005, sides = 5, flat = 1, up = [0, 1, 0], closed = false, open = false } = {}) {
  const n = P.length, R = typeof r === 'function' ? r : () => r, A = open ? [-1.75, 1.75] : [0, TAU], cols = open ? sides + 1 : sides;
  const f = P.map((p, i) => { const a = P[closed ? (i - 1 + n) % n : max(0, i - 1)], b = P[closed ? (i + 1) % n : min(n - 1, i + 1)], T = unit(sub(b, a)), u = Array.isArray(up[0]) ? up[i] : up, N = unit(sub(u, T.map((v) => v * dot(u, T)))); return { N, B: cross3(T, N) }; });
  return sheet(n, cols, (i, j) => { const a = A[0] + (A[1] - A[0]) * j / sides, q = R(closed ? i / n : i / (n - 1), a), c = cos(a) * q * flat, s = sin(a) * q; return [0, 1, 2].map((k) => P[i][k] + f[i].N[k] * c + f[i].B[k] * s); }, { wrapU: closed, wrapV: !open, flip: true });
}
/** Turned form from [[radius, y]...], bottom to top. */
export const turn = (prof, sides = 12) => sheet(sides, prof.length, (i, j) => [sin(i / sides * TAU) * prof[j][0], prof[j][1], cos(i / sides * TAU) * prof[j][0]], { wrapU: true });
/** Box by full size with a flat chamfer c on every edge. Use crease on the part. */
export function block(w, h, d, c = 0.002) {
  const v = [], id = {}, H = [w / 2, h / 2, d / 2]; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (let k = 0; k < 3; k++) { const s = [x, y, z]; id[`${x}${y}${z}${k}`] = v.length; v.push(s.map((q, i) => q * (H[i] - (i === k ? 0 : c)))); }
  const t = [], tri = (...f) => { for (let i = 1; i < f.length - 1; i++) { const [a, b, e] = [v[f[0]], v[f[i]], v[f[i + 1]]], n = cross3(sub(b, a), sub(e, a)); t.push(dot(n, a.map((q, k) => q + b[k] + e[k])) > 0 ? [f[0], f[i], f[i + 1]] : [f[0], f[i + 1], f[i]]); } };
  const at = (s, k) => id[`${s[0]}${s[1]}${s[2]}${k}`];
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const o = (a, b) => { const q = [0, 0, 0]; q[k] = s; q[(k + 1) % 3] = a; q[(k + 2) % 3] = b; return at(q, k); }; tri(o(-1, -1), o(1, -1), o(1, 1), o(-1, 1)); }
  for (let k = 0; k < 3; k++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const i = (k + 1) % 3, j = (k + 2) % 3, o = (e, f) => { const q = [0, 0, 0]; q[k] = e; q[i] = a; q[j] = b; return at(q, f); }; tri(o(-1, i), o(1, i), o(1, j), o(-1, j)); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(at([x, y, z], 0), at([x, y, z], 1), at([x, y, z], 2));
  return mesh(v, t);
}
/** Straight prism of a closed outline [[x, z]...] from y0 to y1, both ends capped (convex outlines). */
export function prism(out, y0, y1) { const n = out.length, s = sheet(n, 2, (i, j) => [out[i][0], j ? y1 : y0, out[i][1]], { wrapU: true }), cap = (y, f) => mesh(out.map(([x, z]) => [x, y, z]), Array.from({ length: n - 2 }, (_, i) => (f ? [0, i + 2, i + 1] : [0, i + 1, i + 2]))); return join(s, cap(y0, true), cap(y1, false)); }
/** Faceted star with n points facing +z, and the four-point lozenge as its simplest case. */
export function spike(n, R, inner, h) { const p = [[0, 0, h]], t = []; for (let i = 0; i < n * 2; i++) { const a = i / n * PI, r = i % 2 ? inner : Array.isArray(R) ? R[(i / 2) % R.length] : R; p.push([sin(a) * r, cos(a) * r, 0]); } for (let i = 0; i < n * 2; i++) t.push([0, 1 + (i + 1) % (n * 2), 1 + i]); return mesh(p, t); }
export const nail = (w, h, d) => mesh([[0, 0, d], [w, 0, 0], [0, h, 0], [-w, 0, 0], [0, -h, 0]], [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1]]);
/** Low dome facing +z, for studs and buttons. */
export const dome = (r, h, sides = 7) => place(turn([[r, -0.001], [r * 0.8, h * 0.62], [0.00001, h]], sides), [0, 0, 0], [PI / 2, 0, 0]);
/** m indices spread evenly over 0..n-1. Open runs keep both ends. */
export const pickEven = (n, m, wrap = false) => Array.from({ length: m }, (_, i) => (m === n ? i : wrap ? Math.floor(i * n / m) : Math.round(i * (n - 1) / (m - 1))));
/** Drop profile points that lie within tol of the simplified outline. */
export function thin(P, tol) {
  if (!tol || P.length < 3) return P; const keep = new Set([0, P.length - 1]);
  const rec = (a, b) => { let far = 0, at = -1; const ex = P[b][0] - P[a][0], ey = P[b][1] - P[a][1], l2 = ex * ex + ey * ey || 1e-12; for (let i = a + 1; i < b; i++) { const t = max(0, min(1, ((P[i][0] - P[a][0]) * ex + (P[i][1] - P[a][1]) * ey) / l2)), d = hypot(P[i][0] - P[a][0] - ex * t, P[i][1] - P[a][1] - ey * t); if (d > far) { far = d; at = i; } } if (far > tol) { keep.add(at); rec(a, at); rec(at, b); } };
  rec(0, P.length - 1); if (keep.size < 3) keep.add(P.length >> 1); return P.filter((_, i) => keep.has(i));
}
