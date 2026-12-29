// The two kings. One recipe, with costume, props, crown and beard switched by court.
//   Hearth: Aldwin, full spade beard, ermine, fire sceptre and a rolled decree.
//   Tide:   Morcant, forked beard in silver rings, sealskin, planted longsword and a spyglass.
// All parts are baked in piece space; src/pieces/king.js joins them by material and binds them to the skeleton.
import { shape, sphere, ellipsoid, roundCone, box, torus, cylinder, capsule, lathe, extrude, sweep, smoothUnion, union, halfSpace, spline, smoothstep, clamp, lerp, gouges, fbm3, noise3, rng, bake } from '../sculpt/index.mjs';
import { ShapeUtils, Vector2 } from '../../vendor/three/three.module.js';

const { sin, cos, PI, hypot, abs, min, max, atan2, sqrt, exp, floor, round } = Math;
const smax = (a, b, k) => { if (k <= 0) return max(a, b); const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * h * k / 6; };

/** Smooth table: rows of [y, a, b, ...] with rising y -> interpolated [a, b, ...]. */
function table(rows) {
  const n = rows.length, m = rows[0].length - 1;
  return (y) => {
    if (y <= rows[0][0]) return rows[0].slice(1); if (y >= rows[n - 1][0]) return rows[n - 1].slice(1);
    let i = 0; while (y > rows[i + 1][0]) i++;
    const a = rows[max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[min(n - 1, i + 2)], h = c[0] - b[0], t = (y - b[0]) / h, o = new Array(m);
    for (let k = 1; k <= m; k++) { const s0 = i ? (c[k] - a[k]) / (c[0] - a[0]) * h : c[k] - b[k], s1 = i < n - 2 ? (d[k] - b[k]) / (d[0] - b[0]) * h : c[k] - b[k], t2 = t * t, t3 = t2 * t; o[k - 1] = (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * s0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * s1; }
    return o;
  };
}
/** Distance to a draped elliptical surface: prof(y) -> [rx, rz, centreZ], fold(theta, y) -> outward offset. */
const drapeDist = (prof, fold) => (x, y, z) => { const [rx, rz, cz] = prof(y), dz = z - cz, q = hypot(x, dz) || 1e-6, th = atan2(x, dz); return (q - 1 / hypot(x / q / rx, dz / q / rz) - (fold ? fold(th, y) : 0)) * 0.86; };
/** Point on such a surface, pushed out by `off`. */
const onDrape = (prof, th, y, off = 0) => { const [rx, rz, cz] = prof(y), r = 1 / hypot(sin(th) / rx, cos(th) / rz) + off; return [sin(th) * r, y, cos(th) * r + cz]; };
const ridge = (a) => { const s = 0.5 + 0.5 * sin(a); return s * s * (3 - 2 * s) * 2 - 1; }; // broad crests, soft valleys

// ------------------------------------------------------------------ turned, swept and sawn parts as lean structured meshes
// { p: [[x, y, z]...], t: [[a, b, c]...] }. These keep crisp rims for far fewer triangles than a remeshed sculpt.
const joinM = (...ms) => { const o = { p: [], t: [] }; for (const m of ms.flat(3)) { const n = o.p.length; for (const q of m.p) o.p.push(q); for (const q of m.t) o.t.push([q[0] + n, q[1] + n, q[2] + n]); } return o; };
const xf = (m, ...fns) => ({ p: m.p.map((q) => fns.reduce((a, f) => f(a), q)), t: m.t });
const move = (x, y, z) => (q) => [q[0] + x, q[1] + y, q[2] + z];
const rotX = (a) => { const c = cos(a), s = sin(a); return ([x, y, z]) => [x, c * y - s * z, s * y + c * z]; }, rotY = (a) => { const c = cos(a), s = sin(a); return ([x, y, z]) => [c * x + s * z, y, -s * x + c * z]; }, rotZ = (a) => { const c = cos(a), s = sin(a); return ([x, y, z]) => [c * x - s * y, s * x + c * y, z]; };
const round3 = (m, n, ph = 0) => joinM(Array.from({ length: n }, (_, i) => xf(m, rotY(ph + i / n * 2 * PI))));
const gridM = (rows, loop = true) => { const w = rows[0].length, t = []; for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < (loop ? w : w - 1); i++) { const a = j * w + i, b = j * w + (i + 1) % w, c = a + w, d = b + w; t.push([a, b, c], [b, d, c]); } return { p: rows.flat(), t }; };
/** Turned part. profile rises on the outside: [[r, y], ...]. wob(angle, row, r, y) -> added radius. */
const turn = (prof, seg, wob) => gridM(prof.map(([r, y], j) => Array.from({ length: seg }, (_, i) => { const a = i / seg * 2 * PI, q = max(r, 1e-5) + (wob ? wob(a, j, r, y) : 0); return [sin(a) * q, y, cos(a) * q]; })));
/** Turn a sheet so that it faces along dir. */
const facing = (m, dir) => { let d = 0; for (const [a, b, c] of m.t) { const A = m.p[a], u = m.p[b].map((v, k) => v - A[k]), w = m.p[c].map((v, k) => v - A[k]); d += (u[1] * w[2] - u[2] * w[1]) * dir[0] + (u[2] * w[0] - u[0] * w[2]) * dir[1] + (u[0] * w[1] - u[1] * w[0]) * dir[2]; } return d < 0 ? { p: m.p, t: m.t.map(([a, b, c]) => [a, c, b]) } : m; };
/** Close the open ends of a grid whose rows run round an axis, so that thinning cannot eat into the rim. */
const capped = (m, w, lo = true, hi = true) => { const p = m.p.slice(), t = m.t.slice(), n = m.p.length, c = (a) => { const o = [0, 0, 0]; for (let i = 0; i < w; i++) for (let k = 0; k < 3; k++) o[k] += p[a + i][k] / w; return o; }; if (lo) { const id = p.push(c(0)) - 1; for (let i = 0; i < w; i++) t.push([id, (i + 1) % w, i]); } if (hi) { const id = p.push(c(n - w)) - 1; for (let i = 0; i < w; i++) t.push([id, n - w + i, n - w + (i + 1) % w]); } return { p, t }; };
/** Tube along a path. sec: [[across, out], ...] around the axis, counter-clockwise; size(t) scales it; out: direction of 'out'. */
const tubeM = (path, sec, size = () => 1, out = [0, 0, 1], closed = false) => {
  if (sec.reduce((a, q, i) => { const w = sec[(i + 1) % sec.length]; return a + q[0] * w[1] - w[0] * q[1]; }, 0) > 0) sec = sec.slice().reverse();
  const n = path.length, rows = path.map((p, i) => { const a = path[closed ? (i + n - 1) % n : max(0, i - 1)], b = path[closed ? (i + 1) % n : min(n - 1, i + 1)]; let t = b.map((v, k) => v - a[k]); const l = hypot(...t); t = t.map((v) => v / l); const o = typeof out === 'function' ? out(p, i) : out, d = o[0] * t[0] + o[1] * t[1] + o[2] * t[2]; let u = o.map((v, k) => v - t[k] * d); const ul = hypot(...u); u = u.map((v) => v / ul); const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], k = size(i / (n - 1)); return sec.map(([x, y]) => p.map((v, q) => v + (u[q] * y + w[q] * x) * k)); });
  if (closed) rows.push(rows[0]); const g = gridM(rows); if (!closed) { const m = sec.length, L = (n - 1) * m; for (let i = 1; i < m - 1; i++) g.t.push([0, i + 1, i], [L, L + i, L + i + 1]); } return g; };
const ngon = (k, rx, ry = rx, ph = 0) => Array.from({ length: k }, (_, i) => { const a = -(i / k * 2 * PI + ph); return [-sin(a) * -rx, cos(a) * ry]; }).reverse();
const pearl = (r, seg = 6, rows = 4) => turn(Array.from({ length: rows + 1 }, (_, i) => { const a = -PI / 2 + i / rows * PI; return [cos(a) * r, sin(a) * r]; }), seg);
const dome = (rx, ry, h, seg = 8, rows = 3) => { const g = []; for (let j = 0; j <= rows; j++) { const a = j / rows * PI / 2; g.push(Array.from({ length: seg }, (_, i) => { const b = i / seg * 2 * PI; return [cos(b) * cos(a) * rx + 0, sin(b) * cos(a) * ry, sin(a) * h]; })); } return gridM(g); }; // bulges towards +z
/** Carved lock of hair or fur: a flat tapering body with a grooved face. w(t): half width. th: thickness over width. out: the way the face looks. */
const HAIR = [[-1, 0], [-0.62, 0.72], [-0.3, 0.55], [0, 1], [0.3, 0.55], [0.62, 0.72], [1, 0]], FUR = [[-1, 0], [-0.45, 0.55], [0, 1], [0.45, 0.55], [1, 0]], BROW = [[-1, 0], [0, 1], [1, 0]];
const lockM = (pts, w, th, out, sec = HAIR, per = 2) => { const path = per > 1 ? spline(pts, per) : pts, W = Array.isArray(w) ? (t) => { const u = t * (w.length - 1), i = min(w.length - 2, floor(u)); return lerp(w[i], w[i + 1], u - i); } : w; return tubeM(path, sec.map(([x, y]) => [x, y * th]), W, out); };
/** Sawn plate from a counter-clockwise outline, with chamfered edges. */
const plateM = (outline, depth, bev = 0.002, holes = [], puff = 0) => {
  const inset = (P, by = bev) => P.map((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = hypot(...u) || 1, lv = hypot(...v) || 1; let n = [-(u[1] / lu + v[1] / lv), u[0] / lu + v[0] / lv]; const k = max(0.35, (n[0] ** 2 + n[1] ** 2) / 2); return [p[0] + n[0] / 2 / k * by, p[1] + n[1] / 2 / k * by]; });
  const loops = [outline, ...holes.map((h) => h.slice().reverse())], out = [], h = depth / 2, ins = loops.map((P) => inset(P)), in2 = puff ? loops.map((P) => inset(P, bev + puff)) : ins, h2 = h + puff * 0.42, at = (P, z) => P.map((p) => [p[0], p[1], z]);
  loops.forEach((P, i) => out.push(gridM([at(ins[i], -h), at(P, -h + bev), at(P, h - bev), at(ins[i], h), ...(puff ? [at(in2[i], h2)] : [])])));
  const V2 = (P) => P.map((p) => new Vector2(...p)), tri = ShapeUtils.triangulateShape(V2(ins[0]), ins.slice(1).map(V2)), all = ins.flat(), all2 = in2.flat(), area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const cap = tri.map(([a, b, c]) => (area(all[a], all[b], all[c]) > 0 ? [a, b, c] : [a, c, b])); out.push({ p: at(all2, h2), t: cap }, { p: at(all, -h), t: cap.map(([a, b, c]) => [a, c, b]) }); return joinM(out); };
/** To the form bake() wants, with coincident points welded and empty triangles dropped. */
const solid = (...ms) => { const m = joinM(...ms), k = new Map(), p = [], id = m.p.map((q) => { const s = q.map((v) => Math.round(v * 5e4)).join(); if (!k.has(s)) { k.set(s, p.length / 3); p.push(...q); } return k.get(s); }), idx = []; for (const [a, b, c] of m.t) { const A = id[a], B = id[b], C = id[c]; if (A !== B && B !== C && A !== C) idx.push(A, B, C); } return { p: Float64Array.from(p), idx: Uint32Array.from(idx) }; };
const countM = (m) => m.idx.length / 3;

// ------------------------------------------------------------------ pose shared by sculpt and rig
const PLAT = 0.166; // top of the plinth
const S = [0.19, 1.165, 0.0], GR = [-0.238, 0.945, 0.24], GL = [0.165, 0.975, 0.225], UP = 0.215, FORE = 0.205;
const TILT_L = -0.34; // the left prop leans outward
const NECK = [0, 1.32, 0.02], BOW = 0.075;
const bow = (s) => s.at(0, 0.5, 0.06).rotAt(NECK, BOW, 0, 0);
const bowP = ([x, y, z]) => { const Y = y + 0.5 - NECK[1], Z = z + 0.06 - NECK[2], c = cos(BOW), s = sin(BOW); return [x, NECK[1] + c * Y - s * Z, NECK[2] + s * Y + c * Z]; };
/** Two-bone elbow. The same formula runs in src/pieces/king.js. */
function elbow(s, w, a, b, pole) {
  const d = w.map((v, i) => v - s[i]), L = min(hypot(...d), a + b - 1e-3), l = hypot(...d), n = d.map((v) => v / l), p = pole.map((v, i) => v), k = p[0] * n[0] + p[1] * n[1] + p[2] * n[2], q = p.map((v, i) => v - n[i] * k), m = hypot(...q), t = (a * a - b * b + L * L) / (2 * L), h = sqrt(max(0, a * a - t * t));
  return s.map((v, i) => v + n[i] * t + q[i] / m * h);
}
const wristOf = (G, side) => side < 0 ? [G[0] - 0.024, G[1] - 0.012, G[2] - 0.066] : (() => { const v = [0.024, -0.012, -0.066], c = cos(TILT_L), s = sin(TILT_L); return [G[0] + c * v[0] - s * v[1], G[1] + s * v[0] + c * v[1], G[2] + v[2]]; })();
const POLE_R = [-0.62, -0.62, -0.5], POLE_L = [0.62, -0.62, -0.5], SR = [-S[0], S[1], S[2]], SL = S, WR = wristOf(GR, -1), WL = wristOf(GL, 1), ER = elbow(SR, WR, UP, FORE, POLE_R), EL = elbow(SL, WL, UP, FORE, POLE_L);

function recipe(court) {
  const H = court === 'hearth', parts = [], add = (name, shp, material, o) => parts.push({ name, shape: shp, material, ...o });
  // structured mesh part: LOD 0 as built, LOD 1 and 2 thinned
  // occ: a Shape that stands in for the mesh when occlusion is baked. bake() reads a part's own shape once, to choose
  // between sculpt and mesh, and only afterwards collects occluders, so the first read has to come back empty.
  const addM = (name, ms, material, { occ, ...o } = {}) => { const mesh = solid(ms), n = countM(mesh), part = { name, mesh, material, crease: 42, ao: 0.06, ...o, tris: [round(n * (o.l0 ?? 1)), round(n * (o.l1 ?? 0.3) * 0.8), round(n * (o.l2 ?? 0.07) * 0.88)] }; if (occ) { let read = 0; const own = process.argv.includes(`--__part=${name}`); Object.defineProperty(part, 'shape', { enumerable: false, get: () => (own && read++ === 0 ? undefined : occ) }); } parts.push(part); };

  // ---------------------------------------------------------------- plinth
  // Hearth: carved gadroons round the main moulding. Tide: a rolling wave on the same moulding. An inlaid metal ring sits in the cove.
  const swell = (a, j, r, y) => { const k = sin(clamp((y - 0.066) / 0.056) * PI); if (k <= 0.01) return 0; if (H) { const u = abs(((a * 13 / (2 * PI)) % 1 + 1) % 1 - 0.5) * 2; return k * (0.004 - 0.02 * u ** 3); } const u = ((a * 12 / (2 * PI) + (y - 0.094) * 9) % 1 + 1) % 1; return k * (0.005 - 0.017 * (u < 0.72 ? (1 - u / 0.72) ** 1.6 : ((u - 0.72) / 0.28))); };
  addM('plinth', [capped(turn([[0.335, 0.003], [0.375, 0], [0.387, 0.007], [0.388, 0.04], [0.381, 0.052], [0.366, 0.056], [0.366, 0.064], [0.375, 0.07], [0.383, 0.082], [0.384, 0.096], [0.379, 0.11], [0.366, 0.121], [0.35, 0.124], [0.35, 0.146], [0.359, 0.149], [0.3625, 0.156], [0.358, PLAT], [0.26, PLAT]], 52, swell), 52, true, true)], 'body', { ao: 0.12, crease: 75, l1: 0.3, l2: 0.1 });
  addM('plinthRing', [turn([[0.349, 0.129], [0.355, 0.13], [0.3575, 0.135], [0.355, 0.14], [0.349, 0.141]], 40), round3(xf(H ? dome(0.0095, 0.0095, 0.007, 6, 2) : plateM([[0.01, 0], [0, 0.0085], [-0.01, 0], [0, -0.0085]], 0.01, 0.0025), move(0, 0.135, 0.355)), 12)], 'metal', { l1: 0.25, l2: 0.05 });
  addM('baize', [turn([[0.0, 0.0035], [0.338, 0.0035]], 28)].map((m) => ({ p: m.p, t: m.t.map(([a, b, c]) => [a, b, c]) })), 'cloth', { ao: 0, l1: 0.5, l2: 0.3 });

  // ---------------------------------------------------------------- robe: gathered under the belt, folds open towards the hem
  const robeP = table([[0.15, 0.272, 0.268, 0.004], [0.2, 0.27, 0.264, 0.004], [0.3, 0.246, 0.236, 0.004], [0.5, 0.212, 0.194, 0.004], [0.7, 0.182, 0.158, 0.004], [0.82, 0.166, 0.14, 0.004], [0.86, 0.166, 0.14, 0.004], [0.93, 0.186, 0.156, 0.006], [1.05, 0.196, 0.158, 0.004], [1.14, 0.19, 0.144, 0.002], [1.22, 0.15, 0.115, 0.004], [1.29, 0.09, 0.09, 0.012], [1.36, 0.078, 0.08, 0.022]]);
  const robeFold = (ang, y) => {
    const th = atan2(sin(ang), cos(ang)); // the calm front needs the angle near zero from both sides
    const calm = 1 - 0.86 * exp(-((th / 0.6) ** 4)), low = smoothstep(0.84, 0.2, y), w = noise3(sin(th) * 1.8 + 4, y * 2.1, cos(th) * 1.8, 7);
    const skirt = y < 0.86 ? (0.0035 * smoothstep(0.86, 0.8, y) + 0.021 * low) * ridge(th * 13 + w * 1.6 + 0.35 * sin(th * 4)) + 0.007 * low * ridge(th * 24 + y * 5 + w * 3) : 0;
    const chest = y >= 0.86 ? 0.006 * smoothstep(0.86, 0.9, y) * smoothstep(1.12, 0.98, y) * ridge(th * 17 + w * 3 + y * 6) : 0;
    return (skirt + chest) * calm;
  };
  const robeD = drapeDist(robeP, robeFold);
  const robe = shape((x, y, z) => smax(robeD(x, y, z), max(PLAT - 0.004 - y, y - 1.36), 0.006), [-0.31, PLAT - 0.006, -0.31, 0.31, 1.37, 0.31]);
  const TH = 88;
  const onFold = (prof, fold, th, y, off) => onDrape(prof, th, y, fold(th, y) + off);
  addM('robe', [capped(gridM([0.163, 0.205, 0.252, 0.35, 0.48, 0.62, 0.75, 0.835, 0.89, 0.97, 1.06, 1.17].map((y) => Array.from({ length: TH }, (_, i) => onFold(robeP, robeFold, i / TH * 2 * PI, y, 0)))), TH)], 'body', { occ: robe, crease: 0, ao: 0.16, l1: 0.3, l2: 0.1 });
  /** Ribbon of braid laid on a draped surface along (theta, y) points; edges sink into the cloth. */
  const braid = (prof, fold, path, half, lift, loop = false) => { const rows = [[-1, -0.008], [-0.8, lift], [0.8, lift], [1, -0.008]].map(([u, off]) => path.map((q, i) => { const a = path[loop ? (i + path.length - 1) % path.length : max(0, i - 1)], b = path[loop ? (i + 1) % path.length : min(path.length - 1, i + 1)], R = 0.3; const da = abs(b[0] - a[0]) > 3 ? 0.08 : (b[0] - a[0]) * R, dy = b[1] - a[1], l = hypot(da, dy) || 1; return onFold(prof, fold, q[0] - dy / l * half * u / R, q[1] + da / l * half * u, off); })); return gridM(rows, loop); };
  addM('hemTrim', [braid(robeP, robeFold, Array.from({ length: TH }, (_, i) => [i / TH * 2 * PI, 0.252]), 0.0125, 0.0035, true)], 'metal', { l1: 0.42, l2: 0.12 });

  // toes of the boots under the hem
  const boot = smoothUnion(0.02, ellipsoid(0.034, 0.03, 0.078).at(0, 0.024, 0), ellipsoid(0.02, 0.016, 0.04).at(0, 0.014, 0.05)).cut(halfSpace([0, 1, 0], [0, 0.012, 0]).cut(halfSpace([0, 1, 0], [0, 0.0085, 0])).keep(ellipsoid(0.2, 1, 0.2)), 0).add(ellipsoid(0.038, 0.4, 0.088).at(0, 0, 0.004).keep(box(0.2, 0.018, 0.4, 0.003).at(0, 0, 0)), 0.002).groove(shape((x, y, z) => z - 0.034 + x * x * 14, [-1, -1, -1, 1, 1, 1]), 0.0014, 0.0025);
  add('boots', boot.rot(0, 0.2, 0).at(0.074, PLAT, 0.254).keep(halfSpace([0, -1, 0], [0, PLAT - 0.002, 0])).mirrorX(), 'leather', { res: 0.0042, tris: [340, 100, 30], ao: 0.1 });
  // belt with stitched edges, and a hanging tongue
  const beltY = (th) => 0.845 + 0.006 * cos(th), beltAt = (th, y, off) => { const [a, b, c] = robeP(0.845); return [sin(th) / hypot(sin(th) / a, cos(th) / b) + sin(th) * off, y + beltY(th), cos(th) / hypot(sin(th) / a, cos(th) / b) + cos(th) * off + c]; };
  addM('belt', [gridM([[-0.026, 0.004], [-0.026, 0.013], [-0.019, 0.0165], [-0.0165, 0.014], [0.0165, 0.014], [0.019, 0.0165], [0.026, 0.013], [0.026, 0.004]].map(([y, o]) => Array.from({ length: 40 }, (_, i) => beltAt(i / 40 * 2 * PI, y, o))))], 'leather', { l1: 0.3, l2: 0.1 });

  // ---------------------------------------------------------------- front stole with a fringe, laid over the calm front of the robe
  const stoleHalf = (y) => 0.05 + 0.03 * smoothstep(0.82, 0.25, y), stoleY0 = 0.325;
  const calmD = drapeDist(robeP, (th, y) => robeFold(th, y) * 0.6);
  const stole = shape((x, y, z) => z < 0 ? hypot(z, 0) + 0.1 : smax(abs(calmD(x, y, z) - 0.0085 - 0.0035 * smoothstep(0.7, 0.3, y) * sin(x * 60)) - 0.006, max(abs(x) - stoleHalf(y), stoleY0 - y, y - 0.86), 0.005), [-0.09, stoleY0, 0, 0.09, 0.86, 0.32])
    .groove(shape((x, y) => max(abs(x) - stoleHalf(y) + 0.011, stoleY0 + 0.012 - y), [-1, -1, -1, 1, 2, 1]), 0.0014, 0.0024);
  const RY = [0.163, 0.205, 0.252, 0.35, 0.48, 0.62, 0.75, 0.835, 0.89], front = RY.map((y) => Array.from({ length: 41 }, (_, i) => onFold(robeP, robeFold, (i - 20) / TH * 2 * PI, y, 0)));
  const robeZ = (x, y) => { let z = 0; for (let j = 0; j < RY.length - 1; j++) { if (y < RY[j] || y > RY[j + 1]) continue; for (let i = 0; i < 40; i++) { const a = front[j][i], b = front[j][i + 1], c = front[j + 1][i], d = front[j + 1][i + 1]; for (const [A, B, C] of [[a, b, c], [b, d, c]]) { const q = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]) || 1e-9, u = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / q, v = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / q; if (u > -1e-4 && v > -1e-4 && u + v < 1.0002) z = max(z, A[2] + (B[2] - A[2]) * u + (C[2] - A[2]) * v); } } } return z; };
  const overZ = (x, y) => { let hi = 0, sum = 0; for (let k = -1; k <= 1; k++) for (let i = -3; i <= 3; i++) { const z = robeZ(x + i * 0.005, clamp(y + k * 0.03, 0.2, 0.86)) + k * 0.03 * 0.17; hi = max(hi, z); sum += z / 21; } return max(robeZ(x, y), lerp(sum, hi, 0.85)); }; // cloth bridges the valleys between folds
  const stoleAt = (u, y, off) => { const x = u * stoleHalf(y); return [x, y, overZ(x, y) + off]; }, SY = [stoleY0, stoleY0 + 0.012, 0.35, 0.415, 0.48, 0.55, 0.62, 0.685, 0.75, 0.835, 0.86], SU = [[-1, 0], [-1, 0.013], [-0.88, 0.015], [-0.84, 0.0125], [-0.56, 0.0125], [-0.28, 0.0125], [0, 0.0125], [0.28, 0.0125], [0.56, 0.0125], [0.84, 0.0125], [0.88, 0.015], [1, 0.013], [1, 0]];
  addM('stole', [gridM([SY[0], ...SY].map((y, j) => SU.map(([u, o]) => stoleAt(u, y, j ? o : 0))), false)], 'cloth', { occ: stole, crease: 50, ao: 0.12, l1: 0.45, l2: 0.15 });
  // applied metal: emblem, fringe drops and side braid
  const outH = (s, y0) => [[0, 0.098], [0.013, 0.07], [0.03, 0.052], [0.026, 0.03], [0.037, 0.034], [0.043, 0.008], [0.034, -0.022], [0.016, -0.036], [0, -0.04], [-0.016, -0.036], [-0.034, -0.022], [-0.043, 0.004], [-0.033, 0.022], [-0.031, 0.05], [-0.02, 0.04], [-0.013, 0.06]].map(([x, y]) => [x * s, y * s + y0]);
  const flame = (s, y0) => extrude(spline(outH(s, y0), 4, true), 2, 0.001).cut(extrude(spline([[0, 0.045], [0.012, 0.018], [0.016, -0.004], [0.008, -0.02], [-0.008, -0.02], [-0.016, -0.004], [-0.007, 0.012]].map(([x, y]) => [x * s, y * s + y0]), 4, true), 2.2, 0.001));
  const anchor = (s, y0) => union(box(0.013 * s, 0.112 * s, 2, 0.002).at(0, 0.02 * s, 0), box(0.052 * s, 0.012 * s, 2, 0.002).at(0, 0.052 * s, 0), torus(0.016 * s, 0.0052 * s).rot(PI / 2, 0, 0).scale(1, 1, 200).at(0, 0.088 * s, 0),
    sweep([[-0.055 * s, 0.004 * s, 0], [-0.036 * s, -0.03 * s, 0], [0, -0.044 * s, 0], [0.036 * s, -0.03 * s, 0], [0.055 * s, 0.004 * s, 0]], { r: [0.0035 * s, 0.007 * s, 0.008 * s, 0.007 * s, 0.0035 * s] }).scale(1, 1, 200)).at(0, y0, 0);
  const emblem = (s, y0) => (H ? flame(s, y0) : anchor(s, y0));
  const flameM = (k, d) => plateM(spline(outH(k, 0), 2, true), d, 0.0022, [spline([[0, 0.045], [0.0135, 0.016], [0.0165, -0.004], [0.009, -0.02], [-0.009, -0.02], [-0.0165, -0.004], [-0.008, 0.012]].map(([x, y]) => [x * k, y * k]), 2, true)], 0.0035 * k);
  const anchorM = (k, d) => joinM(plateM([[0.0062, -0.04], [0.0052, 0.074], [-0.0052, 0.074], [-0.0062, -0.04]].map(([x, y]) => [x * k, y * k]), d, 0.0018, [], 0.002 * k), plateM([[0.028, 0.0465], [0.028, 0.0575], [-0.028, 0.0575], [-0.028, 0.0465]].map(([x, y]) => [x * k, y * k]), d, 0.0018), xf(tubeM(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 2 * PI; return [cos(a) * 0.0165 * k, (0.09 + sin(a) * 0.0165) * k, 0]; }), ngon(5, 0.0048 * k, d * 0.5), () => 1, [0, 0, 1], true)), plateM(spline([[0, -0.054], [0.026, -0.047], [0.046, -0.026], [0.0535, 0.004], [0.066, 0.002], [0.054, 0.022], [0.0365, 0.006], [0.0455, 0.004], [0.036, -0.019], [0.02, -0.032], [0, -0.037], [-0.02, -0.032], [-0.036, -0.019], [-0.0455, 0.004], [-0.0365, 0.006], [-0.054, 0.022], [-0.066, 0.002], [-0.0535, 0.004], [-0.046, -0.026], [-0.026, -0.047]].map(([x, y]) => [x * k, y * k]), 1, true), d, 0.0018, [], 0.002 * k));
  const badge = H ? flameM : anchorM;
  const relief = (dist, out, lift, th, b) => shape((x, y, z) => max(b[2] - z, z - b[5], smax(abs(dist(x, y, z) - lift) - th, out.f(x, y, 0), 0.0025)), b);
  const fringe = []; for (let i = 0; i < 9; i++) { const x = -0.068 + i * 0.017, z = stoleAt(x / stoleHalf(0.325), 0.325, 0.009)[2]; fringe.push(xf(turn([[0.0025, 0.026], [0.0042, 0.018], [0.0072, 0.004], [0.0055, 0], [0, 0]].reverse(), 5), move(x, 0.3, z))); }
  addM('fringe', fringe, 'metal', { l1: 0.3, l2: 0.05 });
  addM('stoleEmblem', [xf(badge(0.95, 0.011), rotX(-0.19), move(0, 0.45, stoleAt(0, 0.45, 0.015)[2]))], 'metal', { l1: 0.4, l2: 0.08 });

  // ---------------------------------------------------------------- cloak: a thick sheet hung from the shoulders, open for the arms
  const cloakP = table([[0.15, 0.324, 0.33, -0.012], [0.22, 0.322, 0.326, -0.012], [0.45, 0.302, 0.288, -0.018], [0.8, 0.276, 0.236, -0.024], [1.0, 0.256, 0.21, -0.022], [1.06, 0.245, 0.192, -0.016], [1.13, 0.228, 0.172, -0.01], [1.2, 0.18, 0.14, -0.004], [1.27, 0.11, 0.11, 0.004]]);
  const cloakE = table([[0.15, 1.26], [0.4, 1.36], [0.7, 1.66], [0.9, 1.98], [1.02, 2.06], [1.12, 1.85], [1.2, 1.3], [1.27, 1.0]]);
  const cloakFold = (th, y) => { const a = atan2(sin(th - PI), cos(th - PI)), still = lerp(0.22, 1, smoothstep(0.02, 0.55, PI - cloakE(y)[0] - abs(a))), w = noise3(sin(th) * 2.2, y * 1.6, cos(th) * 2.2, 21), k = smoothstep(1.16, 0.3, y); return still * ((0.003 + 0.021 * k) * ridge(a * (H ? 11 : 10) + w * 2.2 + 0.5 * sin(a * 3)) + 0.006 * k * ridge(a * 21 - y * 4 + w * 3)); };
  const cloakD = drapeDist(cloakP, cloakFold), HEM = PLAT + 0.006;
  const hemY = (th) => HEM + 0.006 + 0.006 * sin(th * 5 + 1) + 0.05 * smoothstep(1.75, 1.3, abs(th)); // front corners lift a little
  const border = (x, y, z) => { const th = atan2(x, z + 0.015), q = hypot(x, z + 0.015); return min(y - hemY(th), (abs(th) - cloakE(y)[0]) * q * 0.95); }; // distance in from the open edge
  const T = 0.017;
  const lining = drapeDist(cloakP, (th, y) => cloakFold(th, y) * 0.45 - T - 0.004 * smoothstep(1.1, 0.4, y)); // the lining hangs flatter than the outside
  const cloakF = (x, y, z) => smax(max(cloakD(x, y, z), -lining(x, y, z)), max(-border(x, y, z), y - 1.22), 0.009);
  const NC = 77, thAt = (i, y) => { const e = cloakE(y)[0]; return lerp(e, 2 * PI - e, i / (NC - 1)); }, wrap = (th) => (th > PI ? th - 2 * PI : th);
  const outerP = (i, Y, off = 0, k = 1) => { const y = Y || hemY(wrap(thAt(i, 0.18))), th = thAt(i, max(Y, 0.18)); return onDrape(cloakP, th, y, cloakFold(th, y) * k + off); }, innerQ = (i, Y) => outerP(i, Y, -T - 0.003, lerp(1, 0.45, smoothstep(2, 12, min(i, NC - 1 - i)))), innerP = (i, Y) => (i % 2 && i < NC - 1 ? innerQ(i - 1, Y).map((v, k) => (v + innerQ(i + 1, Y)[k]) / 2) : innerQ(i, Y));
  const cols = Array.from({ length: NC }, (_, i) => i), OY = [0, 0.24, 0.33, 0.45, 0.59, 0.73, 0.87, 0.99, 1.1, 1.2], IY = OY.slice(0, 9), mid = (a, b, d) => a.map((v, k) => (v + b[k]) / 2 + d[k]);
  const outer = gridM(OY.map((Y) => cols.map((i) => outerP(i, Y))), false), inner = gridM(IY.map((Y) => cols.filter((i) => i % 2 === 0).map((i) => innerP(i, Y))).reverse(), false), hemEdge = gridM([cols.map((i) => innerP(i, 0)), cols.map((i) => mid(innerP(i, 0), outerP(i, 0), [0, -0.0035, 0])), cols.map((i) => outerP(i, 0))], false);
  const edgeAt = (i, sgn) => gridM([OY.map((Y) => outerP(i, Y)), OY.map((Y) => mid(outerP(i, Y), innerP(i, Y), [0, 0, 0.004])), OY.map((Y) => innerP(i, Y))].map((q) => (sgn > 0 ? q.reverse() : q)), false);
  addM('cloak', [outer, inner, facing(hemEdge, [0, -1, 0]), ...[[0, 1], [NC - 1, NC - 2]].map(([i, k]) => { const A = outerP(i, 0.45), B = outerP(k, 0.45); return facing(edgeAt(i, 1), A.map((v, q) => v - B[q])); })], 'cloth', { occ: shape(cloakF, [-0.37, HEM - 0.004, -0.38, 0.37, 1.225, 0.25]), crease: 62, ao: 0.18, l1: 0.3, l2: 0.1 });
  // braid runs down one front edge, round the hem and up the other
  // the front bands lie on the very facets of the cloak; the hem band follows its folds
  const onCloak = (f, Y, off) => { const i = min(NC - 2, floor(f)), A = outerP(i, Y), B = outerP(i + 1, Y), q = A.map((v, k) => lerp(v, B[k], f - i)), l = hypot(q[0], q[2] + 0.012) || 1; return [q[0] + q[0] / l * off, q[1], q[2] + (q[2] + 0.012) / l * off]; };
  const COL = [[0.75, -0.004], [0.9, 0.0055], [1, 0.0055], [2, 0.0055], [2.25, 0.0055], [2.4, -0.004]], ROW = OY.slice(1, 8), low = 0.24;
  const band = gridM(ROW.map((Y) => COL.map(([f, o]) => onCloak(f, Y, o))), false), band2 = gridM(ROW.map((Y) => COL.map(([f, o]) => onCloak(NC - 1 - f, Y, o)).reverse()), false);
  const run = []; for (let i = 1; i < NC - 1; i++) { const th = thAt(i, 0.18); run.push([th, hemY(wrap(th)) + 0.027]); }
  addM('cloakTrim', [braid(cloakP, cloakFold, run.reverse(), 0.0115, 0.0055), band, band2], 'metal', { l1: 0.4, l2: 0.02 });
  const halo = Array.from({ length: 34 }, (_, i) => { const a = i / 34 * 2 * PI; return [PI + cos(a) * 0.112 / 0.262, 0.755 + sin(a) * 0.112]; });
  addM('cloakHalo', [braid(cloakP, cloakFold, halo.reverse(), 0.0062, 0.0045, true)], 'metal', { l1: 0.45, l2: 0.1 });
  { let z = 0; for (let i = -8; i <= 8; i++) for (const y of [0.68, 0.73, 0.78, 0.83]) z = min(z, onFold(cloakP, cloakFold, PI + i * 0.03, y, 0)[2] + (y - 0.755) * -0.15 * -1 * -1); addM('cloakEmblem', [xf(badge(1.5, 0.026), rotY(PI), rotX(-0.15 * -1), move(0, 0.74, z + 0.004))], 'metal', { l1: 0.4, l2: 0.08 }); }

  // ---------------------------------------------------------------- fur mantle: rows of carved tufts
  const furP = table([[1.0, 0.292, 0.226, 0.004], [1.06, 0.297, 0.23, 0.004], [1.12, 0.3, 0.226, 0.004], [1.18, 0.284, 0.208, 0.006], [1.24, 0.218, 0.176, 0.01], [1.29, 0.142, 0.14, 0.016], [1.335, 0.122, 0.13, 0.02], [1.36, 0.12, 0.128, 0.022]]);
  const furD = drapeDist(furP, null), fr = rng(H ? 41 : 43), tufts = [shape((x, y, z) => smax(furD(x, y, z) + 0.016, max(1.075 - y, y - 1.335), 0.03), [-0.31, 1.05, -0.25, 0.31, 1.35, 0.27])];
  const furM = [], yoke = [turn([[1, 1.075], [1, 1.12], [1, 1.18], [1, 1.24], [1, 1.29], [1, 1.34]], 22)].map((m) => xf(m, ([x, y, z]) => onDrape(furP, atan2(x, z), y, -0.013))); addM('mantle', yoke, 'fur', { crease: 0, ao: 0.1, l1: 0.6, l2: 0.42 });
  for (const [y, n, len, w] of [[1.11, 24, 0.1, 0.031], [1.165, 21, 0.112, 0.032], [1.225, 18, 0.11, 0.031], [1.285, 15, 0.1, 0.029], [1.34, 12, 0.08, 0.026]]) for (let i = 0; i < n; i++) {
    const th = (i + (fr() - 0.5) * 0.35 + (y * 37 % 1)) / n * 2 * PI, L = len * (0.8 + fr() * 0.42), sw = (fr() - 0.5) * 0.42, q = (t, off) => onDrape(furP, th + sw * t * t, y + 0.012 - (L + 0.012) * t, off), W = w * (0.92 + fr() * 0.16);
    furM.push(lockM([q(0, -0.018), q(0.3, -0.005), q(0.62, 0.003), q(0.86, 0.006), q(1, 0.002)], [W * 0.75, W, W * 0.82, W * 0.46, 0.0015], 0.5, (p) => [p[0], 0.05, p[2]], BROW, 1));
    tufts.push(sweep([q(0, -0.024), q(0.35, -0.014), q(0.7, -0.008), q(1, -0.006)], { r: [W * 0.6, W * 0.85, W * 0.6, 0.004], flat: 0.36, up: [sin(th), 0.1, cos(th)], per: 2 }));
  }
  addM('fur', furM, 'fur', { occ: union(...tufts), crease: 0, ao: 0.1, l1: 0.34, l2: 0.08 });
  if (H) { // ermine tails, laid in two staggered rows
    const tails = []; for (const [y, n, o] of [[1.2, 11, 0.3], [1.115, 14, 0.5]]) for (let i = 0; i < n; i++) { const th = (i + o) / n * 2 * PI + 0.05 * sin(i * 7), a = onDrape(furP, th, y, 0.015), b = onDrape(furP, th, y - 0.022, 0.0225), c = onDrape(furP, th + 0.03, y - 0.05, 0.018); tails.push(sweep([a, b, c], { r: [0.0045, 0.0085, 0.003], flat: 0.7, up: [sin(th), 0, cos(th)], per: 3 })); }
    add('tails', union(...tails), 'dark', { res: 0.0035, tris: [250, 75, 30], ao: 0.04, crumbs: 8 });
  }

  // ---------------------------------------------------------------- arms: fitted sleeve, wide hanging oversleeve with a turned cuff
  for (const s of [-1, 1]) {
    const A = s < 0 ? SR : SL, E = s < 0 ? ER : EL, W = s < 0 ? WR : WL, n = W.map((v, i) => v - E[i]), L = hypot(...n), at = (t, dy = 0) => [E[0] + n[0] * t, E[1] + n[1] * t + dy, E[2] + n[2] * t];
    const inner = roundCone(at(0.3), at(0.98), 0.04, 0.03).displace((x, y, z) => 0.0022 * sin(((x - E[0]) * n[0] + (y - E[1]) * n[1] + (z - E[2]) * n[2]) / L * 210 + 2 * sin(x * 40)), 0.003);
    const along = (x, y, z) => ((x - E[0]) * n[0] + (y - E[1]) * n[1] + (z - E[2]) * n[2]) / L;
    const folds = (x, y, z) => 0.0055 * ridge(along(x, y, z) * 95 + (y - E[1]) * 40) * smoothstep(0.32, 0.12, along(x, y, z)) + 0.004 * smoothstep(0.5, 0.25, along(x, y, z)) * ridge(atan2(x - E[0], y - E[1]) * 6 + 1);
    const upper = roundCone(A, [E[0], E[1] + 0.005, E[2]], 0.06, 0.06);
    const bell = smoothUnion(0.05, roundCone(at(0), at(0.62, -0.012), 0.06, 0.066), roundCone(at(0.1, -0.02), at(0.6, -0.066), 0.045, 0.05));
    const mouth = halfSpace([n[0], n[1] + 0.032, n[2]], at(0.68));
    const hollow = smoothUnion(0.05, roundCone(at(0.45), at(1.0, -0.014), 0.046, 0.058), roundCone(at(0.42, -0.03), at(0.95, -0.07), 0.026, 0.042));
    const outer = smoothUnion(0.035, upper, bell).displace(folds, 0.011);
    const sleeve = outer.keep(mouth, 0.008).cut(hollow, 0.008).add(inner, 0.004);
    add(s < 0 ? 'sleeveR' : 'sleeveL', sleeve, 'cloth', { res: 0.005, tris: [660, 185, 50], ao: 0.12, focus: [{ at: E, r: 0.13, w: 6 }] });
    // turned-back cuff: rings cast outwards from the forearm axis until they meet the sleeve
    const up = [0, 1, 0], nl = n.map((v) => v / L), dot = up[0] * nl[0] + up[1] * nl[1] + up[2] * nl[2], uu = up.map((v, i) => v - nl[i] * dot), ul = hypot(...uu), U = uu.map((v) => v / ul), Q = [nl[1] * U[2] - nl[2] * U[1], nl[2] * U[0] - nl[0] * U[2], nl[0] * U[1] - nl[1] * U[0]];
    const ringOf = (t, off, tip = 0) => Array.from({ length: 18 }, (_, i) => { const a = i / 18 * 2 * PI, c = at(t + tip * -cos(a), -0.018), d = U.map((v, k) => v * cos(a) + Q[k] * sin(a)); let r = 0.02; for (let k = 0; k < 40; k++) { const f = bell.f(c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r); if (abs(f) < 1e-5) break; r -= f * 0.8; } return c.map((v, k) => v + d[k] * (r + off)); });
    addM(s < 0 ? 'cuffR' : 'cuffL', [gridM([ringOf(0.66, -0.014, 0.05), ringOf(0.72, -0.01, 0.05), ringOf(0.735, 0.001, 0.05), ringOf(0.715, 0.0095, 0.05), ringOf(0.63, 0.012, 0.05), ringOf(0.555, 0.0095, 0.05), ringOf(0.535, -0.002, 0.05)].reverse())], 'fur', { crease: 0, ao: 0.08, l1: 0.4, l2: 0.12 });
  }

  // ---------------------------------------------------------------- hands: a fist closed round a vertical rod at the origin (right hand)
  const finger = (y, k, drop) => { const c = (deg, r, dy = 0) => [sin(deg * PI / 180) * r, y + dy, cos(deg * PI / 180) * r]; return smoothUnion(0.004, sweep([c(-118, 0.043, drop), c(-62, 0.041), c(-18, 0.036)], { r: [0.0128 * k, 0.0128 * k, 0.0122 * k] }), sweep([c(-18, 0.036), c(28, 0.0335), c(62, 0.0315)], { r: [0.0124 * k, 0.0108 * k, 0.0112 * k] }), sweep([c(62, 0.0315), c(98, 0.0295), c(128, 0.028)], { r: [0.0112 * k, 0.0102 * k, 0.0085 * k] })); };
  const palm = smoothUnion(0.03, ellipsoid(0.021, 0.046, 0.036).rot(0, 0.75, 0).at(-0.034, 0.002, -0.026), ellipsoid(0.017, 0.043, 0.02).at(-0.037, 0.002, -0.004), ellipsoid(0.021, 0.026, 0.024).at(-0.004, 0.022, -0.036), roundCone([-0.024, -0.012, -0.066], [-0.03, 0.0, -0.03], 0.025, 0.029));
  const thumb = smoothUnion(0.006, sweep([[-0.012, 0.02, -0.04], [0.016, 0.034, -0.032], [0.032, 0.041, -0.01]], { r: [0.017, 0.0145, 0.0128] }), sweep([[0.032, 0.041, -0.01], [0.034, 0.043, 0.012], [0.024, 0.043, 0.03]], { r: [0.0128, 0.0122, 0.009] }));
  const tendon = (y) => roundCone([-0.05, y * 0.7, -0.028], [-0.041, y, -0.012], 0.003, 0.006);
  let fist = smoothUnion(0.006, palm, finger(0.0355, 1, 0.002), finger(0.0115, 1.05, 0), finger(-0.0125, 1, -0.001), finger(-0.0345, 0.88, -0.002), thumb, tendon(0.034), tendon(0.012), tendon(-0.012), tendon(-0.032)).cut(cylinder(0.0165, 0.3, 0.001), 0.003);
  const nail = ellipsoid(0.0045, 0.0075, 0.009).at(0.0375, 0.0445, 0.025); fist = fist.groove(ellipsoid(0.02, 0.0072, 0.0092).at(0.034, 0.0445, 0.0265), 0.0012, 0.0015).displace((x, y, z) => 0.0006 * gouges(x, y, z, 40, 3), 0.001);
  const signet = [xf(turn([[0.0118, -0.0028], [0.0146, -0.002], [0.0146, 0.002], [0.0118, 0.0028]], 10), rotX(PI / 2), rotY(1.0), move(-0.0385, -0.0125, 0.013)), xf(dome(0.0085, 0.0085, 0.0045, 8, 2), rotY(-PI / 2 + 0.32), move(-0.05, -0.0125, 0.0165))], rightP = move(...GR), leftP = (q) => move(...GL)(rotZ(TILT_L)(q));
  const right = (s) => s.at(...GR), left = (s) => s.mirror2().rot(0, 0, TILT_L).at(...GL);
  add('handR', right(fist), 'face', { res: 0.0032, tris: [880, 185, 44], ao: 0.05, edge: 0.008 });
  add('handL', left(fist), 'face', { res: 0.0032, tris: [880, 185, 44], ao: 0.05, edge: 0.008 });
  addM('signet', signet.map((m) => xf(m, rightP)), 'metal', { l1: 0.4, l2: 0.1 });

  // ---------------------------------------------------------------- right prop, modelled along y through the grip
  const R1 = (...m) => m.flat(2).map((q) => xf(q, rightP)), L1 = (...m) => m.flat(2).map((q) => xf(q, leftP)), noOcc = { occlude: false };
  if (H) {
    const y0 = PLAT - GR[1]; // foot on the plinth
    addM('shaft', R1(capped(turn([[0.0145, y0 + 0.05], [0.0165, -0.08], [0.0165, 0.08], [0.0148, 0.34]], 10), 10)), 'trim', { ...noOcc, l1: 0.7, l2: 0.36 });
    const collar = (y) => turn([[0.015, y - 0.014], [0.0185, y - 0.012], [0.0225, y - 0.006], [0.0195, y - 0.002], [0.0262, y + 0.003], [0.0195, y + 0.008], [0.015, y + 0.012]], 10);
    const ferrule = turn([[0, y0], [0.007, y0], [0.0135, y0 + 0.016], [0.0185, y0 + 0.028], [0.0165, y0 + 0.034], [0.018, y0 + 0.07], [0.0215, y0 + 0.075], [0.0215, y0 + 0.082], [0.014, y0 + 0.087]], 12);
    const cup = turn([[0.014, 0.323], [0.0215, 0.333], [0.0182, 0.342], [0.027, 0.351], [0.043, 0.366], [0.05, 0.387], [0.0455, 0.391], [0.036, 0.374], [0, 0.366]], 14);
    const bar = tubeM(spline([[0, 0.374, 0.044], [0, 0.418, 0.056], [0, 0.462, 0.045], [0, 0.498, 0.018], [0, 0.522, 0.006]], 2), [[0.0045, -0.004], [0.0045, 0.0035], [0, 0.0065], [-0.0045, 0.0035], [-0.0045, -0.004]], (t) => 1.12 - 0.4 * t, [0, 0.4, 1]);
    const top = turn([[0.004, 0.498], [0.0135, 0.503], [0.0172, 0.512], [0.0112, 0.52], [0.0142, 0.53], [0.0078, 0.543], [0.0034, 0.562], [0, 0.572]], 10), leaf = xf(turn([[0.0085, 0], [0.0075, 0.014], [0, 0.028]], 4), rotX(0.22), move(0, 0.383, 0.0475));
    addM('propMetal', R1(collar(0.105), collar(-0.105), collar(-0.42), ferrule, cup, round3(bar, 6), top, round3(leaf, 6, PI / 6)), 'metal', { ...noOcc, l0: 0.9, l2: 0.08 });
    addM('propGem', R1(turn([[0.012, 0.366], [0.022, 0.385], [0.027, 0.405], [0.0235, 0.43], [0.0155, 0.456], [0.0085, 0.478], [0.003, 0.494], [0, 0.498]], 15, (a, j) => 0.0055 * sin(a * 3 + j * 0.75) * sin(PI * min(1, (j + 0.6) / 6)))), 'gem', { ...noOcc, l1: 0.45, l2: 0.16 });
  } else {
    const tip = PLAT - GR[1] - 0.004, gy = -0.112; // the point rests in the plinth, crossguard below the fist
    const sect = (w, d, f) => [[w, 0], [w * 0.42, d], [w * 0.24, d - f], [-w * 0.24, d - f], [-w * 0.42, d], [-w, 0], [-w * 0.42, -d], [-w * 0.24, -d + f], [w * 0.24, -d + f], [w * 0.42, -d]];
    const blade = [[tip, 0.0012, 0.001, 0], [tip + 0.02, 0.0125, 0.0035, 0], [tip + 0.06, 0.0225, 0.0052, 0], [tip + 0.16, 0.0258, 0.0062, 0], [tip + 0.2, 0.0265, 0.0064, 0.0028], [tip + 0.42, 0.0285, 0.007, 0.0032], [gy - 0.02, 0.03, 0.0078, 0.0036], [gy + 0.004, 0.03, 0.0078, 0.0036]].map(([y, w, d, f]) => sect(w, d, f).map(([x, z]) => [x, y, z]).reverse());
    addM('blade', R1(gridM(blade)), 'metal', { ...noOcc, crease: 24, l1: 0.6, l2: 0.34 });
    const arm = tubeM(spline([[0.012, gy - 0.003, 0], [0.045, gy - 0.008, 0], [0.074, gy - 0.003, 0], [0.091, gy + 0.014, 0], [0.085, gy + 0.031, 0], [0.071, gy + 0.026, 0]], 2), ngon(7, 0.0105, 0.0095), (t) => 1.12 - 0.72 * t, [0, 0, 1]);
    const guard = [arm, xf({ p: arm.p, t: arm.t }, rotY(PI)), plateM([[0.021, -0.017], [0.024, 0], [0.018, 0.017], [-0.018, 0.017], [-0.024, 0], [-0.021, -0.017], [0, -0.03]].map(([x, y]) => [x, y + gy]), 0.03, 0.004), turn([[0.012, gy + 0.012], [0.0195, gy + 0.015], [0.0205, gy + 0.021], [0.015, gy + 0.027]], 12), turn([[0.013, 0.06], [0.0185, 0.063], [0.022, 0.068], [0.0165, 0.076], [0.011, 0.08]], 12)];
    const pommel = [xf(turn([[0, -0.0135], [0.0185, -0.0145], [0.0245, -0.0135], [0.031, -0.0075], [0.0325, 0], [0.031, 0.0075], [0.0245, 0.0135], [0.0185, 0.0145], [0, 0.0135]], 16), rotX(PI / 2), move(0, 0.105, 0)), turn([[0.0065, 0.134], [0.0095, 0.138], [0.0075, 0.144], [0, 0.147]], 8)];
    addM('hilt', R1(guard, pommel), 'metalDark', { ...noOcc, l0: 0.9, l2: 0.1 });
    addM('grip', R1(turn(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [0.0158 + 0.0022 * sin(t * PI) + (i & 1 ? 0.0011 : 0), gy + 0.022 + t * 0.156]; }), 10)), 'leather', { ...noOcc, l1: 0.35, l2: 0.12 });
    addM('propGem', R1(xf(dome(0.0168, 0.0168, 0.0085, 10, 3), move(0, 0.105, 0.013)), xf(dome(0.0168, 0.0168, 0.0085, 10, 3), rotY(PI), move(0, 0.105, -0.013))), 'gem', { ...noOcc, l1: 0.5, l2: 0.2 });
  }
  // ---------------------------------------------------------------- left prop
  if (H) { // a rolled decree: one long sheet, really rolled, with ribbon and wax seal
    const n = 46, turns = 2.7, ang = (t) => -t * turns * 2 * PI + 1.0, rad = (t) => 0.0105 + 0.0125 * t, ring = (o, y) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), a = ang(t), r = rad(t) + o; return [sin(a) * r, y + 0.0035 * sin(t * 9) * (abs(y) > 0.1 ? 1 : 0), cos(a) * r]; });
    const a = ring(0, -0.165), b = ring(0.0021, -0.165), c = ring(0.0021, 0.165), d = ring(0, 0.165), sheet = gridM([b, a, d, c, b], false), end = [n - 1, 2 * n - 1, 3 * n - 1, 4 * n - 1];
    sheet.t.push([end[0], end[1], end[2]], [end[0], end[2], end[3]]);
    addM('scroll', L1({ p: sheet.p, t: sheet.t.map(([x, y, z]) => [x, z, y]) }, turn([[0, -0.15], [0.0118, -0.15], [0.0118, 0.15], [0, 0.15]], 10)), 'fur', { ao: 0.03, l1: 0.35, l2: 0.12 });
    const strip = (pts) => tubeM(spline(pts, 3), [[0.0075, -0.0008], [0.0075, 0.0008], [-0.0075, 0.0008], [-0.0075, -0.0008]], (t) => 0.9 + 0.25 * t, [0, 0, 1]);
    addM('ribbon', L1(turn([[0.0235, 0.076], [0.0268, 0.0775], [0.0268, 0.0925], [0.0235, 0.094]], 16), strip([[0.002, 0.086, 0.0285], [0.013, 0.058, 0.0365], [0.007, 0.026, 0.041], [0.017, -0.008, 0.049]]), strip([[-0.002, 0.086, 0.0285], [-0.013, 0.066, 0.0345], [-0.012, 0.044, 0.0395], [-0.023, 0.022, 0.0445]])), 'cloth', { l1: 0.35, l2: 0.12 });
    addM('seal', L1(xf(turn([[0.0165, 0], [0.0172, 0.004], [0.0145, 0.0072], [0.0105, 0.0066], [0.0095, 0.0048], [0.004, 0.0048], [0.0025, 0.0072], [0, 0.0074]], 14, (a, j) => (j < 3 ? 0.0013 * sin(a * 5 + 1) + 0.0008 * sin(a * 3) : 0)), rotX(PI / 2), move(0, 0.085, 0.0275))), 'gem', { l1: 0.35, l2: 0.12 });
  } else { // spyglass: three drawn tubes with ferrules, leather on the barrel
    addM('barrel', L1(capped(turn([[0.0238, -0.072], [0.0235, 0], [0.0225, 0.086]], 12), 12)), 'leather', { l1: 0.7, l2: 0.36 });
    addM('spyglass', L1(turn([[0, -0.133], [0.0225, -0.134], [0.0245, -0.143], [0.0302, -0.1395], [0.0312, -0.124], [0.0268, -0.117], [0.0258, -0.078], [0.0285, -0.074], [0.0285, -0.063], [0.0235, -0.059]], 14), turn([[0.022, 0.076], [0.0272, 0.079], [0.0272, 0.09], [0.0188, 0.095], [0.0188, 0.131], [0.0218, 0.134], [0.0218, 0.143], [0.0142, 0.147], [0.0142, 0.175], [0.018, 0.179], [0.0208, 0.19], [0.0182, 0.194], [0.009, 0.189], [0, 0.189]], 14)), 'metal', {});
  }

  // ---------------------------------------------------------------- chain of office over the fur, pendant below the beard
  // a corded chain that never leaves the fur, with seven cast plaques on it
  const chainY = (th) => 1.072 + 0.112 * (1 - cos(min(abs(th), PI))), chainAt = (th, o = 0.021) => onDrape(furP, th, chainY(th), o + 0.004 * smoothstep(1.1, 1.2, chainY(th)));
  const cord = tubeM(Array.from({ length: 36 }, (_, i) => chainAt(i / 36 * 2 * PI - PI, 0.0165)), ngon(5, 0.0058), (t) => 1, (p) => [p[0], 0.02, p[2]], true), plaques = [];
  for (let i = 0; i < 7; i++) { const th = (i - 3) * 0.44, tl = -0.3 * smoothstep(1.08, 1.2, chainY(th)); plaques.push(xf(turn([[0.0195, -0.004], [0.0205, 0.002], [0.0165, 0.0045], [0.0125, 0.0025], [0.0075, 0.0045], [0.005, 0.0085], [0, 0.0095]].slice(0, 6).concat([[0, 0.009]]), 9), rotX(PI / 2), rotX(tl), rotY(th), move(...chainAt(th, 0.0225)))); }
  const PEND = [0, 0.978, 0.256], spike = H ? turn([[0.0062, 0.03], [0.0035, 0.04], [0, 0.0465]], 4) : turn([[0.0048, 0.03], [0.0062, 0.038], [0, 0.0445]], 4);
  const pend = [xf(turn([[0, -0.0065], [0.032, -0.0065], [0.0355, -0.001], [0.0325, 0.0045], [0.0295, 0.0045], [0.0275, 0.0085], [0.0245, 0.0085], [0.0225, 0.004], [0.02, 0.004]], 20), rotX(PI / 2), move(...PEND)), ...Array.from({ length: 8 }, (_, i) => xf(spike, rotZ(i / 8 * 2 * PI), move(...PEND)))];
  const loop = tubeM(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * 2 * PI; return [0, sin(a) * 0.0145 + 1.037, cos(a) * 0.0145 + 0.253]; }), ngon(4, 0.0032), () => 1, [1, 0, 0], true);
  const bz = beltAt(0, 0, 0)[2] + 0.014, sq = (w, h, r) => [[w - r, -h], [w, -h + r], [w, h - r], [w - r, h], [-w + r, h], [-w, h - r], [-w, -h + r], [-w + r, -h]];
  const buckle = [xf(plateM(sq(0.033, 0.031, 0.006), 0.009, 0.0022, [sq(0.02, 0.019, 0.003)]), move(0, 0.851, bz + 0.004)), xf(plateM([[0.021, -0.0032], [0.021, 0.0032], [-0.024, 0.0042], [-0.024, -0.0042]], 0.0055, 0.0012), move(-0.002, 0.851, bz + 0.009))];
  const studs = []; for (const a of [0.42, 0.74, 1.06, 1.38]) for (const s of [-1, 1]) studs.push(xf(H ? dome(0.0105, 0.0105, 0.0065, 8, 2) : plateM([[0.0125, 0], [0, 0.0125], [-0.0125, 0], [0, -0.0125]], 0.012, 0.004), rotY(a * s), move(...beltAt(a * s, 0, 0.013))));
  addM('regalia', [cord, plaques, pend, loop, buckle, studs], 'metal', { l0: 0.97, l1: 0.25, l2: 0.045 });
  addM('pendantGem', [xf(dome(0.0215, 0.0215, 0.0125, 14, 3), move(PEND[0], PEND[1], PEND[2] + 0.0035))], 'gem', { l1: 0.4, l2: 0.2 });

  head(court, add, addM);
  return { parts, H };
}

// ==================================================================== head. Local coordinates: chin y 0.83, crown band y 1.1..1.16
const EYE = [0.0465, 1.018, 0.1105], RE = 0.0238, LID = 0.1; // LID: opening of the upper lid at rest, half shut
function head(court, add, addM) {
  const H = court === 'hearth';
  const cranium = ellipsoid(0.126, 0.142, 0.148).at(0, 1.045, -0.012), jaw = ellipsoid(0.094, 0.12, 0.1).at(0, 0.94, 0.03);
  const side = smoothUnion(0.028,
    ellipsoid(0.034, 0.026, 0.03).rot(0, 0.5, -0.3).at(0.066, 0.978, 0.093),                                                     // high, hollowed cheekbone
    sweep([[0.012, 1.057, 0.139], [0.046, 1.066, 0.141], [0.082, 1.05, 0.117], [0.104, 1.022, 0.084]], { r: [0.0135, 0.0185, 0.0155, 0.009] })); // brow, outer end sagging
  const nose = smoothUnion(0.014, roundCone([0, 1.052, 0.136], [0, 1.022, 0.159], 0.0135, 0.0158), ellipsoid(0.0125, 0.013, 0.011).at(0, 1.017, 0.165), roundCone([0, 1.02, 0.158], [0, 0.976, 0.181], 0.0142, 0.0192), ellipsoid(0.0145, 0.0125, 0.02).at(0.0205, 0.969, 0.16).mirrorX(), ellipsoid(0.007, 0.01, 0.018).at(0, 0.962, 0.166));
  let h = smoothUnion(0.055, cranium, jaw, side.mirrorX())
    .add(roundCone([0, 0.76, -0.045], [0, 0.93, -0.012], 0.078, 0.076), 0.05)
    .cut(ellipsoid(0.036, 0.026, 0.028).rot(0, 0.25, -0.12).at(0.05, 1.017, 0.146).mirrorX(), 0.02)      // sockets
    .cut(ellipsoid(0.022, 0.042, 0.022).rot(0, 0.5, 0.2).at(0.098, 0.925, 0.112).mirrorX(), 0.03)       // sunken cheeks
    .cut(ellipsoid(0.02, 0.04, 0.04).at(0.139, 1.062, 0.06).mirrorX(), 0.03)                             // temples
    .add(nose, 0.018)
    .cut(ellipsoid(0.0052, 0.0045, 0.009).rot(-0.4, 0.2, 0).at(0.0115, 0.9585, 0.174).mirrorX(), 0.004); // nostrils
  // lids: a static lower lid with a bag under it; the upper lid is its own part and closes on a bone
  const ball = sphere(RE + 0.0058).at(...EYE), low = ball.keep(halfSpace([0, cos(0.34), sin(0.34)], EYE), 0.0025).keep(halfSpace([0, 0, -1], [0, 0, EYE[2] - 0.004]));
  h = h.add(low.mirrorX(), 0.006)
    .add(sweep([[0.021, 1.0, 0.134], [0.045, 0.988, 0.142], [0.072, 0.996, 0.121]], { r: [0.0085, 0.0085, 0.004] }).mirrorX(), 0.012)     // bags
    .add(sweep([[0.02, 1.035, 0.139], [0.046, 1.0455, 0.144], [0.074, 1.034, 0.124], [0.083, 1.018, 0.105]], { r: [0.004, 0.0075, 0.0075, 0.004] }).mirrorX(), 0.01) // heavy fold over the lid
    .cut(sphere(RE + 0.0003).at(...EYE).mirrorX(), 0.0015);
  h = h.add(ellipsoid(0.0055, 0.0045, 0.006).at(0.0262, 1.0135, 0.1275).mirrorX(), 0.005);
  // lines cut with a small gouge
  const line = (pts, r) => sweep(pts, { r }).mirrorX();
  h = h.cut(union(
    line([[0.022, 0.99, 0.158], [0.036, 0.972, 0.151], [0.05, 0.948, 0.139]], [0.002, 0.0038, 0.001]),           // nose to mouth
    line([[0.0095, 1.05, 0.156], [0.0085, 1.062, 0.156], [0.0095, 1.073, 0.151]], [0.001, 0.0026, 0.001]),      // frown
    line([[0.034, 0.9865, 0.1495], [0.047, 0.9765, 0.1475], [0.073, 0.984, 0.124]], [0.001, 0.0026, 0.001]),     // under the bag
    line([[0.083, 1.012, 0.112], [0.093, 1.007, 0.1035], [0.102, 0.997, 0.09]], [0.0025, 0.0022, 0.0008]), line([[0.084, 1.02, 0.11], [0.096, 1.022, 0.1], [0.106, 1.019, 0.086]], [0.002, 0.0022, 0.0008]), // crow's feet
    line([[0.0, 1.09, 0.1465], [0.026, 1.0925, 0.1425], [0.05, 1.0915, 0.1325]], [0.0016, 0.002, 0.0008])), 0.004)
    .cut(sweep([[0, 0.93, 0.153], [0.022, 0.931, 0.147], [0.042, 0.924, 0.132]], { r: [0.0045, 0.004, 0.002] }).mirrorX(), 0.008)
    .add(ellipsoid(0.025, 0.0095, 0.013).at(0, 0.918, 0.131), 0.01)
    .displace((x, y, z) => 0.0008 * gouges(x, y, z, 24, 3) + 0.0012 * fbm3(x * 30, y * 30, z * 30, 2, 8), 0.002);
  add('head', bow(h), 'face', { res: 0.0033, tris: [3060, 600, 160], ao: 0.1, edge: 0.01, focus: [{ at: bowP([0, 1.005, 0.15]), r: 0.15, w: 60 }] });
  const lid = ball.cut(sphere(RE + 0.001).at(...EYE), 0).keep(halfSpace([-0.13, -cos(LID), sin(LID)], EYE), 0.0022);
  add('lids', bow(lid.mirrorX()), 'face', { res: 0.0022, tris: [280, 90, 28], ao: 0, edge: 0.006 });

  // ---- hair: two layers of carved locks, parted under the crown and combed back over the ears to the collar
  const r = rng(H ? 11 : 29), BP = (ms) => ms.map((m) => xf(m, bowP)), scalp = table([[0.78, 0.166, 0.172], [0.83, 0.154, 0.16], [0.89, 0.143, 0.15], [0.96, 0.139, 0.15], [1.04, 0.138, 0.152], [1.1, 0.127, 0.14], [1.15, 0.106, 0.118]]);
  const hairM = [], hairS = [];
  for (const [n, a0, y0, y1, w, off] of [[16, 0.98, 1.145, H ? 0.805 : 0.785, 0.034, -0.006], [14, 0.9, 1.15, H ? 0.875 : 0.85, 0.032, 0.0055]]) for (let i = 0; i < n; i++) {
    const a = a0 + i / (n - 1) * (2 * PI - 2 * a0) + (r() - 0.5) * 0.09, end = y1 + (r() - 0.5) * 0.05, ph = r() * 6, wv = 0.035 + r() * 0.05, kick = 0.004 + r() * 0.014;
    const q = (t) => { const y = lerp(y0, end, t), [rx, rz] = scalp(y), b = a + wv * sin(t * 6.5 + ph) * t, k = 1 / hypot(sin(b) / rx, cos(b) / rz) + off + kick * t ** 3 + 0.004 * sin(t * 6.5 + ph + 1.4) * t; return [sin(b) * k, y, cos(b) * k - 0.017]; }, W = w * (0.88 + r() * 0.26), ts = [0, 0.18, 0.38, 0.56, 0.73, 0.88, 1], P = ts.map(q);
    hairM.push(lockM(P, [W * 0.55, W * 0.95, W * 1.05, W, W * 0.8, W * 0.12], 0.46, (p) => [p[0], 0.02 + (p[1] > 1.1 ? 0.06 : 0), p[2] + 0.017], HAIR, 1)); hairS.push(sweep([0, 0.4, 0.75, 1].map((t) => { const p = q(t); return [p[0] * 0.95, p[1], p[2] * 0.95]; }), { r: [W * 0.6, W * 0.9, W * 0.8, 0.005], flat: 0.4, up: [sin(a), 0, cos(a)], per: 2 }));
  }
  addM('hair', BP(hairM), 'hair', { occ: bow(union(ellipsoid(0.122, 0.17, 0.13).at(0, 1.02, -0.03).cut(ellipsoid(0.128, 0.36, 0.16).at(0, 0.98, 0.138), 0.02), ...hairS)), crease: 0, ao: 0.09, l0: 0.98, l1: 0.285, l2: 0.05 });
  // ---- brows: seven coarse hairs a side, sweeping outwards and sagging
  const browM = []; for (let i = 0; i < 7; i++) { const t = i / 6, x = 0.013 + t * 0.066, y = 1.058 + 0.013 * sin(t * 2.5) - 0.013 * t * t, z = 0.1605 - 0.024 * t * t - 0.002 * t; browM.push(lockM([[x - 0.004, y - 0.004, z - 0.004], [x + 0.008, y + 0.0055, z + 0.004], [x + 0.022, y + 0.004 - 0.006 * t, z + 0.001 - 0.012 * t], [x + 0.035, y - 0.005 - 0.013 * t, z - 0.007 - 0.024 * t]], [0.007, 0.0105, 0.0088, 0.0008], 0.95, [0.25, 0.25, 1], BROW, 1)); }
  addM('brows', BP([...browM, ...browM.map((m) => ({ p: m.p.map(([x, y, z]) => [-x, y, z]), t: m.t.map(([a, b, c]) => [a, c, b]) }))]), 'hair', { crease: 0, ao: 0.03, l1: 0.45, l2: 0.12 });
  // ---- beard: rows of locks from the jaw, front rows over the back ones, moustache on top
  const bm = [xf(pearl(1, 10, 6), ([x, y, z]) => [x * 0.086, y * 0.09 + 0.872, z * 0.072 + 0.045])], bs = [ellipsoid(0.086, 0.09, 0.072).at(0, 0.872, 0.045)], q = rng(H ? 5 : 17);
  const lock = (pts, w, th = 0.5) => { bm.push(lockM(pts, [w * 0.42, w * 0.92, w, w * 0.86, w * 0.55, w * 0.06], th, (p) => [p[0] * 1.1, 0.03, max(0.03, p[2] - 0.02)], HAIR, 1)); bs.push(sweep(pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1).map(([x, y, z]) => [x * 0.93, y, z - 0.008]), { r: [w * 0.5, w * 0.85, w * 0.7, 0.003], flat: 0.45, up: [pts[2][0] * 6, 0.1, 1], per: 2 })); };
  const rows = H ? [[11, 1.42, 0.325, 0, 0.034], [8, 1.05, 0.275, 0.014, 0.032], [5, 0.56, 0.2, 0.026, 0.029]] : [[11, 1.42, 0.24, 0, 0.033], [8, 1.0, 0.21, 0.014, 0.03], [4, 0.5, 0.13, 0.024, 0.027]];
  for (const [n, span, len, z0, w] of rows) for (let i = 0; i < n; i++) {
    const u = i / (n - 1) * 2 - 1, a = u * span, L = len * (1 - (H ? 0.5 : 0.42) * u * u * (span / 1.42)) + q() * 0.02, sw = (q() - 0.5) * (H ? 0.02 : 0.014), sx = sin(a), cz = cos(a), y0 = 0.918 + 0.082 * abs(sx) ** 1.5 * (span / 1.42), g = (u >= 0 ? 1 : -1) * 0.036;
    if (H) lock([[sx * 0.09, y0 + 0.014, cz * 0.086 + 0.026], [sx * 0.108, y0 - 0.035, cz * 0.108 + 0.034 + z0], [sx * 0.115 + sw, y0 - L * 0.36, cz * 0.113 + 0.048 + z0], [sx * 0.107 - sw * 0.9, y0 - L * 0.6, cz * 0.1 + 0.067 + z0], [sx * 0.086 + sw * 0.8, y0 - L * 0.82, cz * 0.083 + 0.088 + z0], [sx * 0.06 - sw * 0.4, y0 - L, cz * 0.062 + 0.11 + z0]], w);
    else lock([[sx * 0.09, y0 + 0.014, cz * 0.086 + 0.026], [sx * 0.107, y0 - 0.035, cz * 0.106 + 0.034 + z0], [sx * 0.102 + sw, y0 - L * 0.4, cz * 0.108 + 0.05 + z0], [lerp(sx * 0.08, g, 0.45), y0 - L * 0.66, cz * 0.09 + 0.074 + z0], [lerp(sx * 0.05, g, 0.8), y0 - L * 0.86, cz * 0.05 + 0.112 + z0 * 0.6], [lerp(sx * 0.02, g, 0.85), y0 - L, 0.166 + z0 * 0.4]], w);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const a = s * (0.72 + i * 0.2), sx = sin(a), cz = cos(a), y0 = 0.95 + i * 0.014, l = 0.1 + i * 0.012; lock([[sx * 0.096, y0 + 0.018, cz * 0.082 + 0.036], [sx * 0.108, y0 - 0.006, cz * 0.1 + 0.038], [sx * 0.118, y0 - l * 0.4, cz * 0.112 + 0.042], [sx * 0.119 + s * 0.003, y0 - l * 0.7, cz * 0.116 + 0.048], [sx * 0.114, y0 - l * 0.9, cz * 0.116 + 0.054], [sx * 0.104, y0 - l * 1.15, cz * 0.114 + 0.06]], 0.024, 0.5); } // whiskers over the cheeks
  if (!H) for (const s of [-1, 1]) { // two plaits
    for (let i = 0; i < 9; i++) { const y = 0.722 - i * 0.0155, w = 0.0192 - i * 0.0008, o = (i & 1 ? 1 : -1) * 0.0058; bm.push(xf(pearl(1, 7, 4), ([a, b, c]) => [a * w * 1.08, b * 0.0132, c * w * 0.8], rotZ((i & 1 ? 1 : -1) * 0.72), move(s * (0.037 - i * 0.0004) + o, y, 0.172 + i * 0.0032))); }
    bm.push(lockM([[s * 0.034, 0.59, 0.196], [s * 0.034, 0.565, 0.2], [s * 0.034, 0.545, 0.2], [s * 0.031, 0.522, 0.195]], [0.007, 0.0125, 0.0105, 0.001], 0.8, [0, 0, 1], HAIR, 1)); bs.push(capsule([s * 0.036, 0.72, 0.163], [s * 0.034, 0.55, 0.172], 0.012));
  }
  for (const s of [-1, 1]) for (const [x0, y0, z0, w, d] of [[0.004, 0.9555, 0.17, 0.0135, 0], [0.007, 0.952, 0.1755, 0.015, 1], [0.0125, 0.9535, 0.1785, 0.0135, 2]]) { const P = [[x0 * 0.4, y0 + 0.002, z0 - 0.004], [x0 + 0.018, y0 + 0.001 - d * 0.002, z0 + 0.002], [x0 + 0.038 - d * 0.003, y0 - 0.017 - d * 0.004, z0 - 0.007], [x0 + 0.056 - d * 0.008, y0 - 0.05 - d * 0.005, z0 - 0.022], [x0 + 0.065 - d * 0.013, y0 - 0.088 - d * 0.004, z0 - 0.024], [x0 + 0.076 - d * 0.018, y0 - 0.128 - d * 0.006, z0 - 0.012]].map(([x, y, z]) => [x * s, y, z]); bm.push(lockM(P, [w * 0.55, w, w * 1.12, w, w * 0.62, w * 0.06], 0.85, (p) => [p[0] * 0.8, 0.35, 0.1], HAIR, 1)); bs.push(sweep(P.map(([x, y, z]) => [x, y, z - 0.004]), { r: [0.006, 0.01, 0.008, 0.002], per: 2 })); }
  addM('beard', BP(bm), 'hair', { occ: bow(union(...bs)), crease: 0, ao: 0.08, l0: H ? 1 : 0.92, l1: H ? 0.27 : 0.25, l2: H ? 0.065 : 0.058 });
  if (!H) addM('beardRing', BP([-1, 1].flatMap((s) => [xf(turn([[0.0118, -0.0085], [0.0176, -0.0075], [0.0165, 0], [0.0176, 0.0075], [0.0118, 0.0085]], 12), move(s * 0.036, 0.733, 0.17)), xf(turn([[0.0085, -0.0068], [0.0142, -0.0055], [0.0142, 0.0055], [0.0085, 0.0068]], 10), move(s * 0.034, 0.588, 0.197))])), 'metal', { l1: 0.4, l2: 0.12 });

  // ---------------------------------------------------------------- crown, sitting on the hair. Ellipse a little deeper than wide
  const C = [0, 1.094, -0.014], R = 0.1465, put = (q) => bowP(move(...C)(rotX(-0.1)([q[0], q[1], q[2] * 1.1]))), P = (...m) => m.flat(3).map((q) => xf(q, put)), LEAN = 0.16;
  const flare = (m, y = 0.055) => xf(m, move(0, -y, 0), rotX(LEAN), move(0, y, R + 0.003)), crv = (pts) => spline(pts, 2, true);
  const bandM = turn([[R - 0.004, 0.004], [R - 0.003, 0], [R + 0.007, -0.001], [R + 0.0125, 0.0055], [R + 0.007, 0.012], [R + 0.004, 0.0145], [R + 0.0078, 0.029], [R + 0.0055, 0.0435], [R + 0.0085, 0.046], [R + 0.0145, 0.053], [R + 0.009, 0.0605], [R - 0.003, 0.0605]], 34);
  const bez = (x, y) => xf(turn([[1.0, 0], [1.34, 0.0015], [1.28, 0.005], [0.98, 0.0062]], 8), ([a, b, c]) => [a * x, -c * y, b]);
  const setting = (rx, ry, h, n, ph) => [round3(xf(dome(rx, ry, h, 9, 2), move(0, 0.029, R + 0.0085)), n, ph), round3(xf(bez(rx, ry), move(0, 0.029, R + 0.0068)), n, ph)];
  const orb = [turn([[0.009, 0.166], [0.0155, 0.17], [0.0182, 0.1755], [0.0135, 0.18]], 12), turn([[0.012, 0.169], [0.0205, 0.1775], [0.0238, 0.186], [0.0272, 0.187], [0.0272, 0.191], [0.0238, 0.192], [0.0205, 0.2005], [0.012, 0.209]], 12), turn([[0.0095, 0.205], [0.0138, 0.208], [0.0148, 0.2135], [0.0085, 0.22]], 10)];
  let metal, gems, cross, bezels;
  if (H) {
    const fleur = plateM(crv([[0.011, 0.05], [0.0085, 0.066], [0.029, 0.066], [0.039, 0.082], [0.03, 0.095], [0.0145, 0.088], [0.0185, 0.106], [0, 0.136], [-0.0185, 0.106], [-0.0145, 0.088], [-0.03, 0.095], [-0.039, 0.082], [-0.029, 0.066], [-0.0085, 0.066], [-0.011, 0.05]]), 0.009, 0.0022, [], 0.0048);
    const arch = tubeM(spline([[0, 0.048, R + 0.002], [0, 0.115, R + 0.002], [0, 0.166, 0.106], [0, 0.182, 0.056], [0, 0.174, 0.006]], 2), [[0.0098, -0.004], [0.0098, 0.002], [0.0036, 0.0036], [0, 0.0072], [-0.0036, 0.0036], [-0.0098, 0.002], [-0.0098, -0.004]], () => 1, (p) => [0, p[1] - 0.06, p[2] + 0.001]);
    const pearls = [[0.105, 0.1575], [0.152, 0.13], [0.1815, 0.083]].map(([y, z]) => xf(pearl(0.0095, 6, 4), move(0, y, z)));
    metal = [bandM, round3(flare(fleur), 4), round3(joinM(arch, ...pearls), 4, PI / 4)];
    const [g1, b1] = setting(0.0145, 0.0112, 0.0085, 4, 0), [g2, b2] = setting(0.0088, 0.0088, 0.0065, 8, PI / 8); bezels = [b1, b2];
    gems = [g1, g2, round3(flare(xf(dome(0.0068, 0.0068, 0.0055, 8, 2), move(0, 0.081, 0.0058))), 4)];
    cross = [[0.0095, 0], [0.0082, 0.03], [0.009, 0.0478], [0.026, 0.0455], [0.044, 0.035], [0.044, 0.087], [0.026, 0.0765], [0.009, 0.0742], [0.0115, 0.1], [0.0195, 0.128], [-0.0195, 0.128], [-0.0115, 0.1], [-0.009, 0.0742], [-0.026, 0.0765], [-0.044, 0.087], [-0.044, 0.035], [-0.026, 0.0455], [-0.009, 0.0478], [-0.0082, 0.03], [-0.0095, 0]];
  } else {
    const wave = plateM(crv([[0.03, 0.05], [0.0225, 0.075], [0.0195, 0.1], [0.026, 0.115], [0.037, 0.1135], [0.0385, 0.13], [0.022, 0.1425], [0.002, 0.13], [-0.012, 0.104], [-0.0195, 0.078], [-0.03, 0.05]]), 0.009, 0.0022, [], 0.006);
    const spike = joinM(turn([[0.0125, 0.05], [0.0062, 0.082], [0.0035, 0.106]], 6), xf(pearl(0.0078, 7, 4), move(0, 0.112, 0)));
    const arch = tubeM(spline([[0, 0.05, R + 0.001], [0, 0.112, R - 0.01], [0, 0.148, 0.094], [0, 0.166, 0.045], [0, 0.175, 0.006]], 2), [[0.0105, -0.004], [0.0105, 0.001], [0, 0.0062], [-0.0105, 0.001], [-0.0105, -0.004]], (t) => 1.1 - 0.35 * t, (p) => [0, p[1] - 0.06, p[2] + 0.001]);
    metal = [bandM, round3(flare(wave), 8), round3(flare(spike), 8, PI / 8), round3(arch, 4, PI / 8)];
    const [g1, b1] = setting(0.0108, 0.0132, 0.0085, 8, 0); bezels = [b1]; gems = [g1];
    cross = [[0.0095, 0], [0.0082, 0.03], [0.009, 0.052], [0.024, 0.05], [0.0425, 0.036], [0.05, 0.053], [0.0425, 0.082], [0.024, 0.071], [0.009, 0.069], [0.0095, 0.1], [0.0165, 0.112], [0, 0.138], [-0.0165, 0.112], [-0.0095, 0.1], [-0.009, 0.069], [-0.024, 0.071], [-0.0425, 0.082], [-0.05, 0.053], [-0.0425, 0.036], [-0.024, 0.05], [-0.009, 0.052], [-0.0082, 0.03], [-0.0095, 0]];
    metal.push(tubeM(Array.from({ length: 18 }, (_, i) => { const a = i / 18 * 2 * PI; return [cos(a) * 0.027, 0.27 + sin(a) * 0.027, 0]; }), ngon(4, 0.0045), () => 1, [0, 0, 1], true));
  }
  const finial = [orb, xf(plateM(cross, 0.013, 0.0022, [], 0.0045), move(0, 0.21, 0))]; metal.push( xf(bez(0.0092, 0.0092), move(0, H ? 0.271 : 0.27, 0.009)));
  gems.push(xf(dome(0.0092, 0.0092, 0.007, 8, 3), move(0, H ? 0.271 : 0.27, 0.0095)));
  addM('post', P([turn([[0.008, 0.155], [0.017, 0.186], [0.006, 0.215]], 5)]), 'metal', { ao: 0.07, l1: 1.25, l2: 1.14 }); addM('finial', P(finial), 'metal', { ao: 0.07, l1: 0.54, l2: 0.25 }); addM('bezels', P(bezels), 'metal', { ao: 0.07, l1: 0.2, l2: 0.02 }); addM('crown', P(metal), 'metal', { ao: 0.07, l0: H ? 0.9 : 0.86, l1: 0.215, l2: H ? 0.055 : 0.048 }); addM('crownGems', P(gems), 'gem', { ao: 0.02, l1: 0.4, l2: 0.11 });
  // velvet cap, drawn into eight gores by the arches
  const gore = (a, j) => { const k = sin(PI * min(1, j / 5)); return -0.0085 * k * (1 - abs(sin(a * 4 + (H ? PI / 2 : 0)))) ** 2; };
  addM('cap', P(turn([[0.139, 0.045], [0.1415, 0.075], [0.133, 0.104], [0.112, 0.131], [0.078, 0.15], [0.038, 0.16], [0, 0.163]], 32, (a, j) => gore(a, j))), 'cloth', { crease: 0, ao: 0.08, l1: 0.35, l2: 0.12 });
}

const M = await import('../sculpt/sdf.mjs');
M.Shape.prototype.mirror2 = function () { const f = this.f, b = this.b; return new M.Shape((x, y, z) => f(-x, y, z), [-b[3], b[1], b[2], -b[0], b[4], b[5]]); };

for (const court of ['hearth', 'tide']) {
  const { parts } = recipe(court);
  await bake({ out: 'king', name: `king-${court}`, parts, meta: { arm: { SR, SL, ER, EL, WR, WL, GR, GL, POLE_R, POLE_L, UP, FORE }, eye: bowP(EYE), eyeR: RE, bow: BOW, neck: NECK, plat: PLAT } });
}
