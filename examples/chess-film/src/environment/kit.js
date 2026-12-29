// Geometry kit for the set and the board. Parts are built at final size, then merged into one mesh per
// material. Every part keeps its own grain direction, grain offset and tint, so merged planks never match.
// Pure code: the light bake runs the same functions in Node, so keep DOM calls and Math.random out of here.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export function rng(seed = 1) { let a = (seed * 2654435761) >>> 0; const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.range = (lo, hi) => lo + (hi - lo) * f(); f.pick = (l) => l[Math.floor(f() * l.length)]; return f; }

let thin = 1; // round forms use fewer sides while a low kit is being filled
const sidesOf = (n) => (thin < 1 && n > 7 ? Math.max(6, Math.round(n * thin)) : n);
/** Raw part: p positions, n normals, i indices, b [occlusion, cavity, paint, 1 - wear] 0..1, uv optional. */
export const raw = () => ({ p: [], n: [], i: [], b: [], uv: null });
function vert(g, p, n, cav = 0, wear = 0, uv) { g.p.push(p[0], p[1], p[2]); g.n.push(n[0], n[1], n[2]); g.b.push(0, cav, 0, 1 - wear); if (uv) (g.uv ??= []).push(uv[0], uv[1]); return g.p.length / 3 - 1; }
const quad = (g, a, b, c, d) => g.i.push(a, b, c, a, c, d);
export function join(...parts) {
  const o = raw(); if (parts.some((q) => q.uv)) o.uv = [];
  for (const q of parts) { const k = o.p.length / 3; for (const x of q.p) o.p.push(x); for (const x of q.n) o.n.push(x); for (const x of q.b) o.b.push(x); for (const x of q.i) o.i.push(x + k); if (o.uv) { if (q.uv) for (const x of q.uv) o.uv.push(x); else for (let j = 0; j < q.p.length / 3; j++) o.uv.push(-1, -1); } }
  return o;
}
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _v = V(0, 0, 0);
export function place(g, at = [0, 0, 0], rot = [0, 0, 0]) {
  _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])); const o = { ...g, box: null, p: g.p.slice(), n: g.n.slice() };
  for (let k = 0; k < g.p.length; k += 3) { _v.set(g.p[k], g.p[k + 1], g.p[k + 2]).applyQuaternion(_q); o.p[k] = _v.x + at[0]; o.p[k + 1] = _v.y + at[1]; o.p[k + 2] = _v.z + at[2]; _v.set(g.n[k], g.n[k + 1], g.n[k + 2]).applyQuaternion(_q); o.n[k] = _v.x; o.n[k + 1] = _v.y; o.n[k + 2] = _v.z; }
  return o;
}
export const paint = (g, amount = 1) => { const o = { ...g, box: null, b: g.b.slice() }; for (let k = 2; k < o.b.length; k += 4) o.b[k] = amount; return o; };
/** Move vertices with fn(x, y, z) -> [x, y, z] and rebuild normals by finite differences. */
export function bend(g, fn) {
  const o = { ...g, box: null, p: g.p.slice(), n: g.n.slice() }, e = 1e-3, t = V(0, 0, 0), u = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), n = V(0, 0, 0);
  for (let k = 0; k < g.p.length; k += 3) {
    const p = V(g.p[k], g.p[k + 1], g.p[k + 2]), q = fn(p.x, p.y, p.z); n.set(g.n[k], g.n[k + 1], g.n[k + 2]);
    t.set(Math.abs(n.x) < 0.8 ? 1 : 0, Math.abs(n.x) < 0.8 ? 0 : 1, 0).cross(n).normalize(); u.copy(n).cross(t);
    a.set(...fn(p.x + t.x * e, p.y + t.y * e, p.z + t.z * e)).sub(_v.set(...q)); b.set(...fn(p.x + u.x * e, p.y + u.y * e, p.z + u.z * e)).sub(_v); a.cross(b).normalize();
    o.p[k] = q[0]; o.p[k + 1] = q[1]; o.p[k + 2] = q[2]; o.n[k] = a.x; o.n[k + 1] = a.y; o.n[k + 2] = a.z;
  }
  return o;
}

/** Box with bevelled edges. Bevel faces share the neighbouring face normals, so they shade as rounded edges.
 *  wear 0..1 adds an inner loop on each face and rubs the rim lighter. div: segments per axis. Centred on the origin. */
export function box(w, h, d, b = 0.03, wear = 0, div = [1, 1, 1]) {
  const g = raw(), H = [w / 2, h / 2, d / 2], id = new Map(); b = Math.min(b, Math.min(w, h, d) * 0.45); const loop = wear > 0 ? Math.min(b * 2.5, Math.min(w, h, d) * 0.2) : 0;
  const lines = H.map((q, k) => { const e = q - b, i = e - loop, l = Array.from({ length: div[k] + 1 }, (_, j) => -i + 2 * i * j / div[k]); return loop ? [-e, ...l, e] : l; }), key = (ax, s, u, v) => ax * 1e7 + (s > 0 ? 5e6 : 0) + u * 2000 + v;
  for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, n = [0, 0, 0], U = lines[u], W = lines[v]; n[ax] = s;
    U.forEach((x, i) => W.forEach((y, j) => { const p = [0, 0, 0]; p[ax] = s * H[ax]; p[u] = x; p[v] = y; id.set(key(ax, s, i, j), vert(g, p, n, 0, i === 0 || j === 0 || i === U.length - 1 || j === W.length - 1 ? wear : 0)); }));
    for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < W.length - 1; j++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, c]) => id.get(key(ax, s, a, c))); s > 0 ? quad(g, ...q) : quad(g, ...q.reverse()); }
  }
  const S = [1, -1], end = (k, s) => (s > 0 ? lines[k].length - 1 : 0);
  for (let ax = 0; ax < 3; ax++) { const u = (ax + 1) % 3, v = (ax + 2) % 3, on = (f, sf, so, k) => (f === u ? id.get(key(u, sf, end(v, so), k)) : id.get(key(v, sf, k, end(u, so)))); // face u is laid out (v, ax), face v is (ax, u)
    for (const su of S) for (const sv of S) for (let k = 0; k < lines[ax].length - 1; k++) { const a = on(u, su, sv, k + 1), a2 = on(u, su, sv, k), e = on(v, sv, su, k + 1), e2 = on(v, sv, su, k); su * sv > 0 ? quad(g, a, a2, e2, e) : quad(g, a, e, e2, a2); } }
  for (const x of S) for (const y of S) for (const z of S) { const t = [id.get(key(0, x, end(1, y), end(2, z))), id.get(key(1, y, end(2, z), end(0, x))), id.get(key(2, z, end(0, x), end(1, y)))]; x * y * z > 0 ? g.i.push(...t) : g.i.push(t[2], t[1], t[0]); }
  g.box = [w, h, d, b, wear]; return g;
}
/** Remove faces, with their bevels, that look along dirs: undersides and backs nobody can see. */
export const cull = (g, ...dirs) => ({ ...g, dirs, i: g.i.filter((_, k) => { const t = k - (k % 3); return ![0, 1, 2].some((j) => { const v = g.i[t + j] * 3; return dirs.some((d) => g.n[v] * d[0] + g.n[v + 1] * d[1] + g.n[v + 2] * d[2] > 0.99); }); }) });

/** Normals, creases, cavity and wear along a turned or moulded profile. A row with end = true starts no face. */
export function profileRows(P, { crease = 32, wear = 0.5 } = {}) {
  const rows = [], m = P.length, dir = (a, b) => { const x = P[b][0] - P[a][0], y = P[b][1] - P[a][1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; };
  for (let k = 0; k < m; k++) {
    const n0 = k ? dir(k - 1, k) : null, n1 = k < m - 1 ? dir(k, k + 1) : null; if (!n0 || !n1) { rows.push({ k, n: n0 ?? n1, cav: 0, wear: 0, end: !n1 }); continue; }
    const turn = Math.atan2(n0[0] * n1[1] - n0[1] * n1[0], n0[0] * n1[0] + n0[1] * n1[1]), cav = clamp(-turn * 0.55, 0, 0.75), wr = clamp(turn * 0.55, 0, 1) * wear;
    if (Math.abs(turn) > crease * Math.PI / 180) rows.push({ k, n: n0, cav, wear: wr, end: true }, { k, n: n1, cav, wear: wr, end: false });
    else { const x = n0[0] + n1[0], y = n0[1] + n1[1], l = Math.hypot(x, y) || 1; rows.push({ k, n: [x / l, y / l], cav, wear: wr, end: false }); }
  }
  return rows;
}

/** Turned form. profile: [[r, y], ...] bottom to top on the outside. Creases above `crease` degrees stay sharp;
 *  concave corners collect cavity and convex ones a little wear. arc and start in radians for part turns. */
export function lathe(profile, seg = 24, { crease = 32, arc = Math.PI * 2, start = 0, wear = 0.5, wobble } = {}) {
  seg = sidesOf(seg); const g = raw(), P = profile, rows = profileRows(P, { crease, wear });
  const ids = rows.map(({ k, n, cav, wear: wr }) => Array.from({ length: seg + 1 }, (_, j) => { const a = start + arc * j / seg, c = Math.cos(a), s = Math.sin(a), w = wobble ? wobble(a, P[k][1]) : 1; return vert(g, [P[k][0] * c * w, P[k][1], P[k][0] * s * w], [n[0] * c, n[1], n[0] * s], cav, wr); }));
  for (let r = 0; r < rows.length - 1; r++) { if (rows[r].end) continue; for (let j = 0; j < seg; j++) { const a = ids[r][j], b = ids[r][j + 1], c = ids[r + 1][j + 1], d = ids[r + 1][j]; if (P[rows[r].k][0] > 1e-6) g.i.push(a, d, b); if (P[rows[r + 1].k][0] > 1e-6) g.i.push(b, d, c); } }
  g.turned = true; return g;
}

/** Sweep an elliptical section along points. r: number or t => radius or [rx, ry]. */
export function tube(points, r, sides = 8, { closed = false, caps = true, steps, up = [0, 1, 0], sharp = false } = {}) {
  sides = sidesOf(sides); const c = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed, 'centripetal'), n = steps ?? Math.max(2, (points.length - 1) * 5), g = raw(), R = typeof r === 'function' ? r : () => r, rows = []; let side = null;
  for (let k = 0; k <= n; k++) {
    const t = k / n, p = c.getPoint(t), T = c.getTangent(t); if (!side) { side = V(...up).cross(T); if (side.lengthSq() < 1e-4) side = V(1, 0, 0).cross(T); } side.addScaledVector(T, -side.dot(T)).normalize(); const nrm = T.clone().cross(side), q = R(t), [rx, ry] = Array.isArray(q) ? q : [q, q];
    rows.push(Array.from({ length: sides + 1 }, (_, j) => { const a = j / sides * Math.PI * 2 + (sharp ? Math.PI / sides : 0), x = Math.cos(a), y = Math.sin(a), nn = V(0, 0, 0).addScaledVector(side, x * ry).addScaledVector(nrm, y * rx).normalize(); return vert(g, [p.x + side.x * x * rx + nrm.x * y * ry, p.y + side.y * x * rx + nrm.y * y * ry, p.z + side.z * x * rx + nrm.z * y * ry], [nn.x, nn.y, nn.z]); }));
    if (caps && !closed && (k === 0 || k === n)) { const s = k ? 1 : -1, m = vert(g, [p.x, p.y, p.z], [T.x * s, T.y * s, T.z * s]), l = rows[k].slice(0, sides).map((v) => vert(g, g.p.slice(v * 3, v * 3 + 3), [T.x * s, T.y * s, T.z * s])); for (let j = 0; j < sides; j++) k ? g.i.push(m, l[j], l[(j + 1) % sides]) : g.i.push(m, l[(j + 1) % sides], l[j]); }
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < sides; j++) quad(g, rows[k][j], rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j]);
  return g;
}

/** Flat plate cut to an outline [[x, y], ...] (counter clockwise), thickness along z from 0 to depth, front edge bevelled. */
export function plate(outline, depth, bevel = 0.01, { holes = [], back = false, crease = 40, uv } = {}) {
  const g = raw(), rings = [outline, ...holes].map((r, k) => { const area = THREE.ShapeUtils.area(r.map((p) => new THREE.Vector2(...p))); return (area > 0) === (k === 0) ? r : r.slice().reverse(); });
  const inset = (r, d) => r.map((p, k) => { const a = r[(k + r.length - 1) % r.length], c = r[(k + 1) % r.length], n = (s, e) => { const x = e[0] - s[0], y = e[1] - s[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; }, n0 = n(a, p), n1 = n(p, c), k2 = Math.max(0.35, 1 + n0[0] * n1[0] + n0[1] * n1[1]); return [p[0] + (n0[0] + n1[0]) / k2 * d, p[1] + (n0[1] + n1[1]) / k2 * d]; });
  const face = (rs, z, s) => { const v2 = rs.map((r) => r.map((p) => new THREE.Vector2(...p))), tri = THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1)), ids = rs.flat().map((p) => vert(g, [p[0], p[1], z], [0, 0, s], 0, 0, uv ? uv(p[0], p[1]) : undefined)); for (const t of tri) s > 0 ? g.i.push(ids[t[0]], ids[t[1]], ids[t[2]]) : g.i.push(ids[t[2]], ids[t[1]], ids[t[0]]); return ids; };
  const inner = rings.map((r) => inset(r, bevel)), top = face(inner, depth, 1); if (back) face(rings, 0, -1); let base = 0;
  rings.forEach((r) => {
    const m = r.length, nn = r.map((p, k) => { const c = r[(k + 1) % m], x = c[0] - p[0], y = c[1] - p[1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; });
    for (let k = 0; k < m; k++) { const q = (k + 1) % m, soft = (a, b) => { const d = nn[a][0] * nn[b][0] + nn[a][1] * nn[b][1]; if (d < Math.cos(crease * Math.PI / 180)) return nn[k]; const x = nn[a][0] + nn[b][0], y = nn[a][1] + nn[b][1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }, na = soft((k + m - 1) % m, k), nb = soft(k, q), z = depth - bevel, U = uv ? uv(r[k][0], r[k][1]) : undefined, a = vert(g, [...r[k], 0], [...na, 0], 0.3, 0, U), b = vert(g, [...r[q], 0], [...nb, 0], 0.3, 0, U), c = vert(g, [...r[q], z], [...nb, 0], 0, 0.6, U), d = vert(g, [...r[k], z], [...na, 0], 0, 0.6, U); quad(g, a, b, c, d); quad(g, d, c, top[base + q], top[base + k]); }
    base += m;
  });
  return g;
}

/** Parametric sheet fn(u, v) -> [x, y, z]. thick > 0 closes it into a solid skin. uv: (u, v) -> [s, t] for the chart atlas. */
export function sheet(nu, nv, fn, { thick = 0, uv, cav } = {}) {
  const g = raw(), e = 1e-3, grid = (s) => { const id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = fn(u, v), a = V(...fn(u + e, v)).sub(V(...fn(u - e, v))), b = V(...fn(u, v + e)).sub(V(...fn(u, v - e))), n = a.cross(b).normalize(); id.push(vert(g, [p[0] + n.x * s * thick / 2, p[1] + n.y * s * thick / 2, p[2] + n.z * s * thick / 2], [n.x * s, n.y * s, n.z * s], cav ? cav(u, v) : 0, 0, uv ? (s > 0 ? uv(u, v) : [-1, -1]) : undefined)); } return id; }, W = nu + 1;
  const A = grid(1); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) quad(g, A[j * W + i], A[j * W + i + 1], A[(j + 1) * W + i + 1], A[(j + 1) * W + i]);
  if (thick) {
    const B = grid(-1); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) quad(g, B[(j + 1) * W + i], B[(j + 1) * W + i + 1], B[j * W + i + 1], B[j * W + i]);
    const rim = [...Array.from({ length: nu }, (_, i) => [i, i + 1]), ...Array.from({ length: nv }, (_, j) => [j * W + nu, (j + 1) * W + nu]), ...Array.from({ length: nu }, (_, i) => [nv * W + nu - i, nv * W + nu - i - 1]), ...Array.from({ length: nv }, (_, j) => [(nv - j) * W, (nv - j - 1) * W])];
    for (const [a, b] of rim) { const P = (k) => g.p.slice(k * 3, k * 3 + 3), pa = P(A[a]), pb = P(A[b]), qa = P(B[a]), qb = P(B[b]), n = V(...pb).sub(V(...pa)).cross(V(...pa).sub(V(...qa))).normalize(), N = [n.x, n.y, n.z], U = uv ? [-1, -1] : undefined; quad(g, vert(g, qa, N, 0, 0, U), vert(g, qb, N, 0, 0, U), vert(g, pb, N, 0, 0, U), vert(g, pa, N, 0, 0, U)); }
  }
  return g;
}
export const sphere = (r, seg = 16, rows = 10, sy = 1) => lathe(Array.from({ length: rows + 1 }, (_, k) => { const a = -Math.PI / 2 + Math.PI * k / rows; return [k === 0 || k === rows ? 0 : Math.cos(a) * r, Math.sin(a) * r * sy]; }), seg, { crease: 91 });
/** Ring with a turned section: section points are [dr, y]. */
export const ring = (R, sec, seg = 32) => lathe([...sec, sec[0]].map(([x, y]) => [R + x, y]), seg);
export const torus = (R, r, seg = 32, sides = 8) => { seg = sidesOf(seg); sides = thin < 1 ? Math.min(5, sides) : sides; const g = raw(), id = []; for (let k = 0; k <= seg; k++) for (let j = 0; j <= sides; j++) { const a = k / seg * Math.PI * 2, b = j / sides * Math.PI * 2; id.push(vert(g, [(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)], [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)])); } const W = sides + 1; for (let k = 0; k < seg; k++) for (let j = 0; j < sides; j++) { const a = id[k * W + j], b = id[(k + 1) * W + j]; quad(g, a, a + 1, b + 1, b); } return g; };
/** Slotted countersunk screw head lying in the xz plane, top at y = 0.12 r. */
export const screw = (r = 0.03, turn = 0) => join(lathe([[r, 0], [r * 0.92, r * 0.1], [0, r * 0.16]], 12), dark(place(box(r * 1.7, r * 0.05, r * 0.24, 0.001), [0, r * 0.155, 0], [0, turn, 0])));
export const dark = (g, a = 1) => { const o = { ...g, box: null, b: g.b.slice() }; for (let k = 1; k < o.b.length; k += 4) o.b[k] = a; return o; };

/** Cut a part with evenly spaced planes along each axis longer than `max`, so baked light has enough samples.
 *  The planes run through the whole part, so no cracks open between its faces. */
export function tessellate(g, max) {
  if (g.box) { const [w, h, d, b, wear] = g.box, r = box(w, h, d, b, wear, [w, h, d].map((q) => Math.max(1, Math.ceil(q / max)))); return g.dirs ? cull(r, ...g.dirs) : r; }
  for (const ax of g.turned ? [1] : [0, 1, 2]) {
    let lo = Infinity, hi = -Infinity; for (let k = ax; k < g.p.length; k += 3) { lo = Math.min(lo, g.p[k]); hi = Math.max(hi, g.p[k]); } const n = Math.ceil((hi - lo) / max);
    for (let c = 1; c < n; c++) {
      const at = lo + (hi - lo) * c / n, e = 1e-4 * (hi - lo), side = (v) => { const d = g.p[v * 3 + ax] - at; return Math.abs(d) < e ? 0 : Math.sign(d); }, mid = new Map(), out = [];
      const M = (a, b) => { if (a > b) [a, b] = [b, a]; const k = `${a},${b}`; let m = mid.get(k); if (m !== undefined) return m; const t = (at - g.p[a * 3 + ax]) / (g.p[b * 3 + ax] - g.p[a * 3 + ax]), L = (l, w, o) => l[a * w + o] + (l[b * w + o] - l[a * w + o]) * t; m = g.p.length / 3; g.p.push(L(g.p, 3, 0), L(g.p, 3, 1), L(g.p, 3, 2)); const x = L(g.n, 3, 0), y = L(g.n, 3, 1), z = L(g.n, 3, 2), l = Math.hypot(x, y, z) || 1; g.n.push(x / l, y / l, z / l); g.b.push(L(g.b, 4, 0), L(g.b, 4, 1), L(g.b, 4, 2), L(g.b, 4, 3)); if (g.uv) g.uv.push(L(g.uv, 2, 0), L(g.uv, 2, 1)); mid.set(k, m); return m; };
      for (let k = 0; k < g.i.length; k += 3) {
        let t = [g.i[k], g.i[k + 1], g.i[k + 2]], s = t.map(side); if (s.every((q) => q >= 0) || s.every((q) => q <= 0)) { out.push(...t); continue; }
        const z = s.indexOf(0); if (z >= 0) { const [A, B, C] = [t[z], t[(z + 1) % 3], t[(z + 2) % 3]], m = M(B, C); out.push(A, B, m, A, m, C); continue; }
        const o = s.findIndex((q, j) => s[(j + 1) % 3] !== q && s[(j + 2) % 3] !== q), [A, B, C] = [t[o], t[(o + 1) % 3], t[(o + 2) % 3]], p = M(A, B), q = M(A, C); out.push(A, p, q, p, B, C, p, C, q);
      }
      g.i = out;
    }
  }
  return g;
}

const AXIS = { y: new THREE.Quaternion(), x: new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2), z: new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2) };
/** Collects parts per material key. */
export class Kit {
  constructor({ seed = 1, edge = 3, low = false } = {}) { this.rand = rng(seed); this.edge = edge; this.low = low; this.coarse(false); this.parts = new Map(); this.stack = [new THREE.Matrix4()]; this.skipTiny = false; }
  /** The room behind the bench is always seen from a distance, so it gets fewer sides and wider light samples. */
  coarse(on) { thin = this.low ? (on ? 0.45 : 0.56) : on ? 0.75 : 1; this.wide = on ? 1.5 : 1; }
  /** Segment helper: fewer on the low set. */
  seg(n, min = 6) { return this.low ? Math.max(min, Math.round(n * 0.75)) : n; }
  group(at, rot, fn) { const m = new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(1, 1, 1)); this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m)); fn(this); this.stack.pop(); return this; }
  /** key: material key. tint: number or [r, g, b] multiplier, 0..2. occlude false keeps the part out of the light bake's shadows. */
  add(key, g, { at = [0, 0, 0], rot = [0, 0, 0], grain = 'y', tint = 1, edge = this.edge, occlude = true, glow = 0 } = {}) {
    if (edge) edge = this.low ? Math.max(edge * 2 * this.wide, 3) : edge * this.wide;
    if (this.low && g.box) g = { ...g, box: [...g.box.slice(0, 4), 0], i: null };
    if (edge || (this.low && g.box)) g = tessellate({ ...g, p: g.p.slice(), n: g.n.slice(), b: g.b.slice(), i: g.i, uv: g.uv?.slice(), box: g.box, dirs: g.dirs, turned: g.turned }, edge || 1e3);
    const M = this.stack[this.stack.length - 1].clone().multiply(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(1, 1, 1))), T = V(0, 0, 0), Q = new THREE.Quaternion(), S = V(0, 0, 0); M.decompose(T, Q, S);
    const G = AXIS[grain].clone().multiply(Q.clone().invert()), r = this.rand, off = V(r.range(-0.9, 0.9), r.range(-9, 9), r.range(-0.9, 0.9)).sub(T.clone().applyQuaternion(G)), n = g.p.length / 3, c = (Array.isArray(tint) ? tint : [tint, tint, tint]).map((x) => clamp(Math.round(x * 127.5), 0, 255));
    const o = { p: new Float32Array(n * 3), n: new Int16Array(n * 4), b: new Uint8Array(n * 4), i: g.i, uv: g.uv, q: [G.x, G.y, G.z, G.w].map((x) => Math.round(x * 32767)), off: [off.x, off.y, off.z], tint: [...c, Math.round(clamp(glow) * 255)], count: n, occlude }, v = V(0, 0, 0);
    for (let k = 0; k < n; k++) { v.set(g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2]).applyMatrix4(M); o.p.set([v.x, v.y, v.z], k * 3); v.set(g.n[k * 3], g.n[k * 3 + 1], g.n[k * 3 + 2]).applyQuaternion(Q); o.n.set([v.x * 32767, v.y * 32767, v.z * 32767, 0], k * 4); for (let c2 = 0; c2 < 4; c2++) o.b[k * 4 + c2] = clamp(g.b[k * 4 + c2]) * 255; }
    if (this.low && occlude && this.skipTiny) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = 0; k < n * 3; k++) { lo[k % 3] = Math.min(lo[k % 3], o.p[k]); hi[k % 3] = Math.max(hi[k % 3], o.p[k]); } if (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < (Math.max(Math.abs(lo[0]), Math.abs(lo[2])) > 16 ? 2.2 : 0.3)) return this; } // phones: skip fittings too small to see
    if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(o); return this;
  }
  /** -> { key: BufferGeometry } in insertion order. */
  build() {
    const out = {};
    for (const [key, list] of this.parts) {
      const N = list.reduce((s, o) => s + o.count, 0), I = list.reduce((s, o) => s + o.i.length, 0), p = new Float32Array(N * 3), n = new Int16Array(N * 4), b = new Uint8Array(N * 4), q = new Int16Array(N * 4), f = new Float32Array(N * 3), t = new Uint8Array(N * 4), idx = N > 65535 ? new Uint32Array(I) : new Uint16Array(I), uv = list.some((o) => o.uv) ? new Float32Array(N * 2).fill(-1) : null, occ = new Uint8Array(N); let v = 0, w = 0;
      for (const o of list) { p.set(o.p, v * 3); n.set(o.n, v * 4); b.set(o.b, v * 4); if (uv && o.uv) uv.set(o.uv, v * 2); for (let k = 0; k < o.count; k++) { q.set(o.q, (v + k) * 4); f.set(o.off, (v + k) * 3); t.set(o.tint, (v + k) * 4); occ[v + k] = o.occlude ? 1 : 0; } for (let k = 0; k < o.i.length; k++) idx[w + k] = o.i[k] + v; v += o.count; w += o.i.length; }
      const g = new THREE.BufferGeometry(); g.name = key; g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(n, 4), 3, 0, true)); g.setAttribute('bake', new THREE.BufferAttribute(b, 4, true)); g.setAttribute('gRot', new THREE.BufferAttribute(q, 4, true)); g.setAttribute('gOff', new THREE.BufferAttribute(f, 3)); g.setAttribute('gTint', new THREE.BufferAttribute(t, 4, true)); if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.userData.occlude = occ; g.computeBoundingSphere(); g.computeBoundingBox(); out[key] = g;
    }
    return out;
  }
}
