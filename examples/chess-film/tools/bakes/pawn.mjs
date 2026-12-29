// The two pawns. One recipe, with costume, helmet and arms switched by court.
//   Hearth: Wick, quilted maple coat, ribbed cap helmet, leaf sword or hatchet, sunburst buckler.
//   Tide:   Cockle, lapped oilskin coat, round diver's helmet, cutlass or boathook, porthole buckler.
// Everything is baked in piece space. src/pieces/pawn.js joins the parts by finish and binds them to one skeleton.
// Sculpted parts are thinned for the lower levels. Turned, bent and sawn parts are built again for each level instead,
// because thinning breaks rings and ribbons; finish() sorts them into the right files. So always bake the whole pawn.
// Parts named gear_* are options: each variant wears a few of them, and all variants use the same remaining parts.
import { shape, sphere, ellipsoid, roundCone, box, torus, cylinder, lathe, sweep, smoothUnion, union, halfSpace, spline, smoothstep, clamp, lerp, gouges, fbm3, bake } from '../sculpt/index.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { ShapeUtils, Vector2 } from '../../vendor/three/three.module.js';

const { sin, cos, PI, hypot, abs, min, max, atan2, sqrt, floor } = Math, TAU = PI * 2;

// ------------------------------------------------------------------ detail level being built, and a value for each level
let D = 0; const lv = (...v) => v[min(D, v.length - 1)];

// ------------------------------------------------------------------ structured meshes for turned, bent and sawn parts
// { p: [[x, y, z]...], t: [[a, b, c]...] }
const join = (...ms) => { const o = { p: [], t: [] }; for (const m of ms.flat(3)) { const n = o.p.length; for (const q of m.p) o.p.push(q); for (const q of m.t) o.t.push([q[0] + n, q[1] + n, q[2] + n]); } return o; };
const xf = (m, ...fns) => ({ p: m.p.map((q) => fns.reduce((a, f) => f(a), q)), t: m.t });
const mv = (x, y, z) => (q) => [q[0] + x, q[1] + y, q[2] + z];
const rX = (a) => { const c = cos(a), s = sin(a); return ([x, y, z]) => [x, c * y - s * z, s * y + c * z]; }, rY = (a) => { const c = cos(a), s = sin(a); return ([x, y, z]) => [c * x + s * z, y, -s * x + c * z]; }, rZ = (a) => { const c = cos(a), s = sin(a); return ([x, y, z]) => [c * x - s * y, s * x + c * y, z]; };
const R3 = (x, y, z) => { const a = rX(x), b = rY(y), c = rZ(z); return (q) => c(b(a(q))); };
const grid = (rows, loop = true) => { const w = rows[0].length, t = []; for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < (loop ? w : w - 1); i++) { const a = j * w + i, b = j * w + (i + 1) % w, c = a + w, d = b + w; t.push([a, b, c], [b, d, c]); } return { p: rows.flat(), t }; };
/** Flip a closed mesh whose faces point inwards. */
const out = (m) => { let v = 0; for (const [a, b, c] of m.t) { const A = m.p[a], B = m.p[b], C = m.p[c]; v += A[0] * (B[1] * C[2] - B[2] * C[1]) + A[1] * (B[2] * C[0] - B[0] * C[2]) + A[2] * (B[0] * C[1] - B[1] * C[0]); } return v < 0 ? { p: m.p, t: m.t.map(([a, b, c]) => [a, c, b]) } : m; };
/** Face an open shell away from the origin. */
const orient = (m) => { let v = 0; for (const [a, b, c] of m.t) { const A = m.p[a], B = m.p[b], C = m.p[c], u = B.map((q, i) => q - A[i]), w = C.map((q, i) => q - A[i]); v += (u[1] * w[2] - u[2] * w[1]) * A[0] + (u[2] * w[0] - u[0] * w[2]) * A[1] + (u[0] * w[1] - u[1] * w[0]) * A[2]; } return v < 0 ? { p: m.p, t: m.t.map(([a, b, c]) => [a, c, b]) } : m; };
/** Turned part. profile: [[r, y], ...]. Start and end at r = 0 for a solid, or repeat the first point for a ring. */
const turn = (prof, seg, wob) => out(grid(prof.map(([r, y], j) => Array.from({ length: seg }, (_, i) => { const a = i / seg * TAU, q = max(r, 1e-5) + (wob ? wob(a, j, r, y) : 0); return [sin(a) * q, y, cos(a) * q]; }))));
/** Bar along a path. sec: closed section [[across, up], ...]; up: direction of the section's second axis at each point. */
const bar = (path, sec, { up = [0, 1, 0], size = () => 1, closed = false } = {}) => {
  const n = path.length, rows = path.map((p, i) => {
    const a = path[closed ? (i + n - 1) % n : max(0, i - 1)], b = path[closed ? (i + 1) % n : min(n - 1, i + 1)]; let t = b.map((v, k) => v - a[k]); const l = hypot(...t) || 1; t = t.map((v) => v / l);
    const o = typeof up === 'function' ? up(p, i) : up, d = o[0] * t[0] + o[1] * t[1] + o[2] * t[2]; let u = o.map((v, k) => v - t[k] * d); const ul = hypot(...u) || 1; u = u.map((v) => v / ul);
    const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], k = size(closed ? i / n : i / (n - 1)); return sec.map(([x, y]) => p.map((v, q) => v + (u[q] * y + w[q] * x) * k));
  });
  if (closed) rows.push(rows[0]); const g = grid(rows); if (!closed) { const m = sec.length, L = (n - 1) * m; for (let i = 1; i < m - 1; i++) g.t.push([0, i + 1, i], [L, L + i, L + i + 1]); } return out(g);
};
const ngon = (k, rx, ry = rx, ph = 0) => Array.from({ length: k }, (_, i) => { const a = i / k * TAU + ph; return [cos(a) * rx, sin(a) * ry]; });
const flatBar = (w, h, b = 0.25) => { const B = min(w, h) * b; return [[-w + B, -h], [w - B, -h], [w, -h + B], [w, h - B], [w - B, h], [-w + B, h], [-w, h - B], [-w, -h + B]]; };
const RIB = [[-0.0085, -0.004], [0.0085, -0.004], [0.0085, 0.0008], [0.0048, 0.0038], [-0.0048, 0.0038], [-0.0085, 0.0008]];
/** Level ring; the section is given as [outward, up]. */
const ring = (R, sec, seg, Rz = R) => bar(Array.from({ length: seg }, (_, i) => [sin(i / seg * TAU) * R, 0, cos(i / seg * TAU) * Rz]), sec.map(([o, u]) => [u, o]), { closed: true, up: (p) => [p[0] / R, 0, p[2] / Rz] });
/** Sawn panel in the xy plane with chamfered edges and an optional crowned face. */
const plate = (outline, depth, bev = 0.0015, crown = 0) => {
  if (outline.reduce((a, p, i) => { const q = outline[(i + 1) % outline.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) outline = outline.slice().reverse();
  const inset = (P, by) => P.map((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = hypot(...u) || 1, lv = hypot(...v) || 1, m = [-(u[1] / lu + v[1] / lv), u[0] / lu + v[0] / lv], k = max(0.35, (m[0] ** 2 + m[1] ** 2) / 2); return [p[0] + m[0] / 2 / k * by, p[1] + m[1] / 2 / k * by]; });
  const h = depth / 2, I = inset(outline, bev), at = (P, z) => P.map((p) => [p[0], p[1], z]), g = grid([at(I, -h), at(outline, -h + bev), at(outline, h - bev), at(I, h)]), n = outline.length, cap = ShapeUtils.triangulateShape(I.map((p) => new Vector2(...p)), []);
  for (const [a, b, c] of cap) g.t.push([a, c, b], [a + 3 * n, b + 3 * n, c + 3 * n]); if (crown) for (let i = 3 * n; i < 4 * n; i++) g.p[i][2] += crown; return out(g);
};
/** Low domed rivet facing +z; a small pyramid at the middle level. */
const rivet = (r, h, seg = 6) => { if (D) return { p: [...[0, 1, 2].map((i) => [cos(i / 3 * TAU + 0.5) * r * 1.15, sin(i / 3 * TAU + 0.5) * r * 1.15, 0]), [0, 0, h * 1.3]], t: [[0, 1, 3], [1, 2, 3], [2, 0, 3]] }; const g = grid([[r, 0], [r * 0.92, h * 0.55], [r * 0.45, h]].map(([q, z]) => Array.from({ length: seg }, (_, i) => { const a = i / seg * TAU; return [cos(a) * q, sin(a) * q, z]; }))), n = g.p.push([0, 0, h * 1.08]) - 1; for (let i = 0; i < seg; i++) g.t.push([2 * seg + i, 2 * seg + (i + 1) % seg, n]); return g; };
/** Open ribbon of quads through rows of points, facing away from an axis point. */
const skin = (rows, loop, from = [0, null, 0]) => { const g = grid(rows, loop); let v = 0; for (const [a, b, c] of g.t) { const A = g.p[a], u = g.p[b].map((q, i) => q - A[i]), w = g.p[c].map((q, i) => q - A[i]); v += (u[1] * w[2] - u[2] * w[1]) * (A[0] - from[0]) + (from[1] === null ? 0 : (u[2] * w[0] - u[0] * w[2]) * (A[1] - from[1])) + (u[0] * w[1] - u[1] * w[0]) * (A[2] - from[2]); } return v < 0 ? { p: g.p, t: g.t.map(([a, b, c]) => [a, c, b]) } : g; };
/** Open turned skin, for the lower levels. */
const hoop = (prof, seg, wob) => skin(prof.map(([r, y], j) => Array.from({ length: seg }, (_, i) => { const a = i / seg * TAU, q = max(r, 1e-5) + (wob ? wob(a, j, r, y) : 0); return [sin(a) * q, y, cos(a) * q]; })), true);
/** Front face of a sawn outline only. */
const cutout = (outline, z) => { if (outline.reduce((a, p, i) => { const q = outline[(i + 1) % outline.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) outline = outline.slice().reverse(); return { p: outline.map(([x, y]) => [x, y, z]), t: ShapeUtils.triangulateShape(outline.map((q) => new Vector2(...q)), []) }; };
/** Faceted stud: an outline rising to one point. */
const facet = (outline, h, c = [0, 0]) => { const f = cutout(outline, 0), n = outline.length, o = f.p; return { p: [...o, [c[0], c[1], h]], t: o.map((_, i) => [i, (i + 1) % n, n]) }; };
/** A sawn plate without the back nobody sees. */
const front = (outline, depth, bev = 0.0015, crown = 0) => { const m = plate(outline, depth, bev, crown), n = outline.length; return { p: m.p, t: m.t.filter((q) => !q.some((i) => i < n)) }; };
/** Turn +z to a direction, then move to a point. */
const aim = (d, at) => { const l = hypot(...d), yaw = atan2(d[0], d[2]), pit = -Math.asin(clamp(d[1] / l, -1, 1)), a = rX(pit), b = rY(yaw), c = mv(...at); return (q) => c(b(a(q))); };
/** Turn +y to a direction, then move to a point. */
const stand = (d, at) => { const f = aim(d, at); return ([x, y, z]) => f([x, -z, y]); };
/** To the form bake() wants, with coincident points welded so that thinning cannot open a seam. */
const flatten = (m) => { const k = new Map(), p = [], id = m.p.map((q) => { const s = q.map((v) => Math.round(v * 5e4)).join(); if (!k.has(s)) { k.set(s, p.length / 3); p.push(...q); } return k.get(s); }), idx = []; for (const [a, b, c] of m.t) { const A = id[a], B = id[b], C = id[c]; if (A !== B && B !== C && A !== C) idx.push(A, B, C); } return { p: Float64Array.from(p), idx: Uint32Array.from(idx) }; };
/** Flat stone or board lying in the xz plane: top face, chamfer and sides, no underside. outline: [[x, z], ...] */
const slab = (outline, y0, y1, bev) => { const m = plate(outline.map(([x, z]) => [x, -z]), y1 - y0, bev), n = outline.length, t = m.t.filter((q) => !q.every((i) => i < n)); return xf({ p: m.p, t }, rX(-PI / 2), mv(0, (y0 + y1) / 2, 0)); };
/** Panel that lies on a surface: at(u, v) -> point at u -1..1 across and v 0..1 down, given an offset outwards. */
const panel = (at, us, vs, off, thick) => {
  const sheet = (o) => grid(vs.map((v) => us.map((u) => at(u, v, o))), false), g = sheet(off + thick), b = sheet(off), n = g.p.length, W = us.length, N = vs.length; g.p.push(...b.p); for (const [a, c, d] of b.t) g.t.push([a + n, d + n, c + n]);
  const rim = []; for (let i = 0; i < W; i++) rim.push(i); for (let j = 1; j < N; j++) rim.push(j * W + W - 1); for (let i = W - 2; i >= 0; i--) rim.push((N - 1) * W + i); for (let j = N - 2; j > 0; j--) rim.push(j * W);
  rim.forEach((a, i) => { const c = rim[(i + 1) % rim.length]; g.t.push([a, a + n, c], [c, a + n, c + n]); }); return out(g);
};

// ------------------------------------------------------------------ figure measurements (rest pose, piece space)
const TOP = 0.117; // where the boots stand
const TOR = [0, 0.43, 0], NECK = [0, 0.645, -0.012], EYE = [0.051, 0.777, 0.0915], RE = 0.0285, MOUTH = 0.707, LID = 0.54;
const SR = [-0.138, 0.562, 0], SL = [0.138, 0.562, 0], UP = 0.112, FORE = 0.108;
const GR = [-0.208, 0.412, 0.115], ROTR = [0.42, 0, 0.2], GL = [0.168, 0.438, 0.158], ROTL = [-0.05, 0.42, 0];
const POLE_R = [-0.75, -0.35, -0.6], POLE_L = [0.8, -0.35, -0.5];
const wristOf = (G, R) => { const w = R3(...R)([0, -0.004, -0.036]); return G.map((v, i) => v + w[i]); };
const WR = wristOf(GR, ROTR), WL = wristOf(GL, ROTL);
const elbow = (S, W, pole) => { let d = W.map((v, i) => v - S[i]); const l = hypot(...d), L = min(l, UP + FORE - 1e-3); d = d.map((v) => v / l); const k = pole[0] * d[0] + pole[1] * d[1] + pole[2] * d[2]; let q = pole.map((v, i) => v - d[i] * k); const ql = hypot(...q); q = q.map((v) => v / ql); const t = (UP * UP - FORE * FORE + L * L) / (2 * L), h = sqrt(max(0, UP * UP - t * t)); return S.map((v, i) => v + d[i] * t + q[i] * h); };
const ER = elbow(SR, WR, POLE_R), EL = elbow(SL, WL, POLE_L);
const CHARM = [0.142, 0.392, -0.05], TAIL = [0.075, 0.628, -0.085], PLUME = [-0.158, 0.872, -0.02];

// ---- the coat surface: half widths and centre by height
const PROF = [[0.13, 0.212, 0.2, 0.004], [0.165, 0.207, 0.195, 0.005], [0.25, 0.182, 0.17, 0.008], [0.34, 0.156, 0.146, 0.011], [0.412, 0.141, 0.131, 0.013], [0.47, 0.147, 0.131, 0.01], [0.53, 0.153, 0.124, 0.003], [0.575, 0.142, 0.104, -0.003], [0.605, 0.106, 0.084, -0.006], [0.64, 0.07, 0.066, -0.01]];
const prof = (y) => { let i = 0; while (i < PROF.length - 2 && y > PROF[i + 1][0]) i++; const a = PROF[max(0, i - 1)], b = PROF[i], c = PROF[i + 1], d = PROF[min(PROF.length - 1, i + 2)], h = c[0] - b[0], t = clamp((y - b[0]) / h), t2 = t * t, t3 = t2 * t; return [1, 2, 3].map((k) => { const s0 = i ? (c[k] - a[k]) / (c[0] - a[0]) * h : c[k] - b[k], s1 = i < PROF.length - 2 ? (d[k] - b[k]) / (d[0] - b[0]) * h : c[k] - b[k]; return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * s0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * s1; }); };
const onCoat = (th, y, off = 0) => { const [rx, rz, cz] = prof(y), r = 1 / hypot(sin(th) / rx, cos(th) / rz) + off; return [sin(th) * r, y, cos(th) * r + cz]; };
const coatDist = (fold, extra = 0) => (x, y, z) => { const [rx, rz, cz] = prof(y), dz = z - cz, q = hypot(x, dz) || 1e-6; return (q - 1 / hypot(x / q / rx, dz / q / rz) - extra - (fold ? fold(atan2(x, dz), y) : 0)) * 0.88; };
/** Loop round the coat at a height; tilt lowers the front. */
const girdle = (y, off, n, tilt = 0) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return onCoat(a, y - cos(a) * tilt, off); });
const frac = (v) => ((v % 1) + 1) % 1;

// Triangle budget at each level for the sculpted parts. The built parts decide for themselves.
const TRIS = {
  boots: [620, 90, 26], pouch: [200, 26, 0], sleeveR: [490, 96, 40], sleeveL: [490, 96, 40], handR: [550, 84, 22], handL: [350, 52, 12],
  head: [2370, 1040, 0], lids: [220, 56, 0], browR: [110, 30, 8], browL: [110, 30, 8], hair: [300, 50, 0], gear_scarf: [610, 120, 30], gear_moustache: [340, 72, 16],
};

function build(court) {
  const H = court === 'hearth', parts = [];
  const add = (name, s, material, o) => { if (!D) parts.push({ name, shape: s, material, ...o, tris: TRIS[name] }); };
  // `like` is a plain stand-in shape that lets a mesh part darken its neighbours; res keeps it from moving the mesh
  const addM = (name, ms, material, { like, shape: own, ...o } = {}) => { const mesh = flatten(join(ms)), n = mesh.idx.length / 3, f = like ?? own; if (n) parts.push({ name: `${name}_${D}`, mesh, material, crease: 40, ao: 0.07, ...(f && { shape: f, res: 1e-5, edge: 0.006, occlude: !D }), ...o, tris: [n, D ? n : 0, D > 1 ? n : 0] }); };
  for (D = 0; D < 3; D++) {
    base(H, add, addM); boots(add); coat(H, add, addM); trappings(H, add, addM); arms(H, add, addM); weapons(H, addM); buckler(H, addM); head(H, add, addM, parts);
    (H ? capHelmet : diverHelmet)(add, addM); gear(H, add, addM);
  }
  D = 0; return parts;
}
/** Keep in each file only the parts built for its level, under their plain names. */
function finish(name) {
  for (let l = 0; l < 3; l++) {
    const file = new URL(`../../assets/pawn/${name}.lod${l}.vcm`, import.meta.url), b = readFileSync(file), n = b.readUInt32LE(4), head = JSON.parse(b.subarray(8, 8 + n)), data = b.subarray(8 + (n + 3 & ~3)), out = []; let off = 0;
    if (!head.parts.some((q) => /_\d$/.test(q.name))) return;
    head.parts = head.parts.filter((q) => q.count && (!/_\d$/.test(q.name) || q.name.endsWith(`_${l}`))).map((q) => {
      const o = { ...q, name: q.name.replace(/_\d$/, '') }; for (const [k, size] of [['pos', q.verts * 8], ['nrm', q.verts * 4], ['bake', q.verts * 4], ['idx', q.count * (q.wide ? 4 : 2)]]) { const c = Buffer.alloc(size + 3 & ~3); data.copy(c, 0, q[k], q[k] + size); o[k] = off; off += c.length; out.push(c); } return o; });
    const j = Buffer.from(JSON.stringify(head)), h = Buffer.alloc(8); h.write('VCM1'); h.writeUInt32LE(j.length, 4); const all = Buffer.concat([h, j, Buffer.alloc((j.length + 3 & ~3) - j.length), ...out]); writeFileSync(file, all);
    console.log(`${name} lod${l}: ${head.parts.reduce((a, q) => a + q.count / 3, 0)} tris with all gear, ${(all.length / 1024).toFixed(0)} KB`);
  }
}

// ================= turned base with an enamelled band; Hearth stands on flagstones, Tide on boards with pegs
function base(H, add, addM) {
  const profile = H
    ? [[0, 0], [0.318, 0], [0.33, 0.006], [0.335, 0.016], [0.335, 0.03], [0.329, 0.038], [0.318, 0.041], [0.312, 0.046], [0.307, 0.049], [0.307, 0.077], [0.312, 0.08], [0.316, 0.087], [0.314, 0.097], [0.306, 0.103], [0.291, 0.106], [0.286, 0.103], [0, 0.103]]
    : [[0, 0], [0.32, 0], [0.335, 0.008], [0.335, 0.026], [0.326, 0.035], [0.318, 0.037], [0.31, 0.043], [0.307, 0.049], [0.307, 0.077], [0.311, 0.08], [0.318, 0.084], [0.318, 0.095], [0.309, 0.104], [0.291, 0.107], [0.286, 0.103], [0, 0.103]];
  const seg = lv(34, 28, 18), R = 0.3095, pts = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1))), R0 = 0.17, R1 = 0.284;
  if (D) { // the enamel line is painted from vertex to vertex: the edge falls half way between
    addM('base', turn(D > 1 ? [[0, 0], [0.335, 0.004], [0.335, 0.033], [0.311, 0.052], [0.311, 0.101], [0, 0.112]] : [[0, 0], [0.335, 0.008], [0.335, 0.031], [0.309, 0.047], [0.309, 0.079], [0.317, 0.089], [0.291, 0.1065], [0, 0.104]], seg), 'body', { crease: 32, ao: 0.1 });
    if (D > 1) { addM('baseBand', hoop([[0.3145, 0.054], [0.3145, 0.078]], seg), 'metal', { paint: () => 1 }); return; }
    addM('baseBand', hoop([[0.314, 0.0465], [0.3105, 0.0555], [0.3105, 0.0705], [0.314, 0.0795]], seg), 'metal', { paint: (x, y) => (y > 0.052 && y < 0.074 ? 1 : 0) });
    const top = 0.1165, face = H ? Array.from({ length: 13 }, (_, i) => { const a = 0.2 + (i + 0.08) / 13 * TAU, b = 0.2 + (i + 0.92) / 13 * TAU, m = (a + b) / 2; return [[a, R0], [a, R1], [m, R1], [b, R1], [b, R0]].map(([q, r]) => [sin(q) * r, -cos(q) * r]); }) : Array.from({ length: 8 }, (_, i) => { const x0 = -0.284 + i * 0.071 + 0.0026, x1 = x0 + 0.0658, z = (x) => sqrt(max(0.0009, R1 * R1 - x * x)), m = (x0 + x1) / 2; return [[x0, z(x0)], [m, z(m)], [x1, z(x1)], [x1, -z(x1)], [m, -z(m)], [x0, -z(x0)]]; });
    addM('ground', [...face.map((o) => xf(cutout(o, 0), rX(-PI / 2), mv(0, top, 0)))], 'body', { ao: 0.12 }); return;
  }
  addM('base', turn(profile, 36), 'body', { crease: 32, like: lathe(profile), ao: 0.1 });
  addM('baseBand', hoop([[0.305, 0.05], [R, 0.0502], [R, 0.0758], [0.305, 0.076], [0.305, 0.05]].slice(1, 3), seg), 'metal', { paint: () => 1 });
  addM('baseBeads', [0.0495, 0.0765].map((y) => hoop([[0.309, y - 0.0034], [0.3142, y], [0.309, y + 0.0034]], seg)), 'metal', { crease: 70 });
  addM('baseMarks', H
    ? Array.from({ length: 16 }, (_, i) => xf(facet([[0, -0.0085], [0.0055, -0.003], [0.004, 0.003], [0, 0.0095], [-0.0045, 0.002], [-0.0055, -0.004]], 0.0032, [0, -0.002]), mv(0, 0.063, R - 0.0004), rY(i / 16 * TAU)))
    : skin([[-0.0018, 0.0002], [0, 0.0026], [0.0018, 0.0002]].map(([h, o]) => Array.from({ length: 96 }, (_, i) => { const a = i / 96 * TAU, q = R + o; return [sin(a) * q, 0.063 + 0.0052 * sin(a * 16) + h, cos(a) * q]; })), true), 'metal');
  // only the ring outside the coat is ever seen, so the paving is laid there on a plain bed
  const bed = turn([[0, 0.098], [0.285, 0.098], [0.285, 0.1105], [0, 0.1105]], 24);
  const stones = H
    ? (() => { const w = [1, 1.25, 0.85, 1.1, 0.95, 1.3, 0.8, 1.15, 1, 1.2, 0.9, 1.1, 0.85], sum = w.reduce((a, b) => a + b); let a = 0.2; return w.map((v, i) => { const b = a + v / sum * TAU, g = 0.0032, y = 0.1165 + 0.0014 * sin(i * 2.7), o = [...pts(4, (t) => { const q = lerp(a + g / R1, b - g / R1, t); return [sin(q) * R1, cos(q) * R1]; }), ...pts(3, (t) => { const q = lerp(b - g / R0, a + g / R0, t), r = R0 + 0.006 * sin(i * 5.1); return [sin(q) * r, cos(q) * r]; })]; a = b; return xf(slab(o, 0.104, y, 0.0032), rX(0.004 * sin(i * 3.3)), rZ(0.004 * sin(i * 1.9))); }); })()
    : Array.from({ length: 8 }, (_, i) => { const x0 = -0.284 + i * 0.071 + 0.0018, x1 = x0 + 0.071 - 0.0036, z = (x) => sqrt(max(0.0009, R1 * R1 - x * x)), y = 0.1165 + 0.0012 * sin(i * 5.3); return slab([...pts(4, (t) => { const x = lerp(x0, x1, t); return [x, z(x)]; }), ...pts(4, (t) => { const x = lerp(x1, x0, t); return [x, -z(x)]; })], 0.104, y, 0.0026); });
  addM('ground', [bed, ...stones], 'body', { crease: 30, like: cylinder(0.286, 0.0185, 0.001).at(0, 0.1073, 0), ao: 0.14 });
  if (!H) addM('nails', Array.from({ length: 8 }, (_, i) => { const x = -0.284 + (i + 0.5) * 0.071, z = sqrt(max(0, 0.262 ** 2 - x * x)) - 0.012; return [z, -z].map((q) => xf(facet(ngon(5, 0.0058), 0.0026), rX(-PI / 2), mv(x, 0.1165, q))); }), 'metal');
}

// ================= boots: welted soles, instep straps, blunt toes turned a little inwards
function boots(add) {
  const foot = (s) => {
    const upper = smoothUnion(0.03, ellipsoid(0.043, 0.036, 0.06).at(0, 0.034, 0.168), ellipsoid(0.036, 0.036, 0.05).at(0, 0.036, 0.1), roundCone([0, 0.05, 0.075], [0, 0.16, 0.055], 0.04, 0.046)).keep(halfSpace([0, -1, 0], [0, 0.006, 0]), 0.001)
      .displace((x, y, z) => 0.0018 * sin(y * 190 + fbm3(x * 20, 1, z * 20, 2, 3) * 4) * smoothstep(0.06, 0.09, y), 0.002).groove(shape((x, y, z) => z - 0.186 - 6.4 * x * x, [-0.1, 0, 0.1, 0.1, 0.1, 0.3]), 0.002, 0.002);
    const sole = shape((x, y, z) => { const w = lerp(0.034, 0.046, smoothstep(0.067, 0.177, z)); return max((hypot(x / w, (z - 0.134) / 0.1) - 1) * 0.034, abs(y - 0.008) - 0.008) * 0.9; }, [-0.06, -0.002, 0.02, 0.06, 0.02, 0.25]);
    const cuff = torus(0.046, 0.009, 0.012).rot(0.12, 0, 0).at(0, 0.115, 0.063);
    const straps = [0.142, 0.163].map((z, i) => sweep([[-0.045, 0.024, z], [-0.03, 0.058 - i * 0.004, z - 0.004], [0, 0.072 - i * 0.004, z - 0.006], [0.03, 0.058 - i * 0.004, z - 0.004], [0.045, 0.024, z]], { r: 0.0075, flat: 0.45, up: [0, 1, 0.15] }));
    return union(upper, sole, cuff).add(union(...straps), 0.002).at(0, 0, -0.03).rot(0, s * -0.1, 0).at(s * 0.071, TOP, 0);
  };
  add('boots', union(foot(1), foot(-1)), 'leather', { res: 0.0045, ao: 0.12, edge: 0.01 });
}

// ================= coat: quilted and hemmed for Hearth, lapped oilskin tiers for Tide, buttoned down the front
function coat(H, add, addM) {
  const skirt = (y) => smoothstep(0.41, 0.16, y), CH = 16, LAP = 0.0615, LAP0 = 0.138, stitch = (y) => abs(frac((y - 0.0125) / 0.045 + 0.5) - 0.5) * 0.045;
  const fold = H
    ? (th, y) => { const k = skirt(y), ch = abs(sin(th * CH / 2)), pad = 0.0125 * ch ** 0.75; return pad * lerp(1, 0.6, k) - 0.0045 * (1 - smoothstep(0.001, 0.012, stitch(y))) * ch * smoothstep(0.425, 0.44, y) + 0.011 * k * sin(th * 6 + 0.5 + 0.5 * sin(th * 3)); }
    : (th, y) => { const k = skirt(y), q = (y - LAP0) / LAP, t = frac(q), n = floor(q); return (n >= 0 && n < 4 ? (0.0125 + 0.0022 * sin(th * 12 + n * 2.4)) * (1 - t) : 0) + 0.009 * k * sin(th * 5 + 0.9) + (y > 0.42 ? 0.0024 * sin(th * 8 + y * 22) : 0); };
  let c = shape(coatDist(fold), [-0.25, 0.13, -0.24, 0.25, 0.64, 0.25]).keep(halfSpace([0, -1, 0], [0, H ? 0.152 : 0.142, 0]), 0.003).keep(halfSpace([0, 1, 0], [0, 0.632, 0]), 0.003);
  c = c.cut(shape(coatDist(fold, -0.012), [-0.25, 0.1, -0.24, 0.25, 0.24, 0.25]).keep(halfSpace([0, 1, 0], [0, 0.235, 0]), 0.02), 0.002).displace((x, y, z) => 0.0007 * gouges(x, y, z, 20, 7), 0.001);
  // the mesh follows the stitching, so channels and laps stay crisp with few triangles
  const laps = (f) => (D > 1 ? [3, 1] : [3, 2, 1, 0]).flatMap((n) => f(LAP0 + LAP * n)), CP = lv(3, 2, 1), cols = H ? CH * CP : lv(44, 22, 10), share = lv([0, 0.27, 0.73], [0, 0.5], [0.5]);
  const outer = H
    ? lv([0.631, 0.608, 0.5975, 0.575, 0.5525, 0.53, 0.5075, 0.485, 0.4625, 0.44, 0.412, 0.375, 0.335, 0.295, 0.255, 0.215, 0.182, 0.1805, 0.164, 0.1535], [0.631, 0.56, 0.485, 0.412, 0.3, 0.192, 0.169, 0.1535], [0.631, 0.412, 0.2, 0.161])
    : [...lv([0.631, 0.6, 0.565, 0.53, 0.495, 0.455, 0.412], [0.631, 0.54, 0.412], [0.631, 0.5]), ...laps((y) => lv([y + LAP - 0.0012, y + LAP / 2, y + 0.0035], [y + LAP - 0.0012, y + 0.0035], [y + 0.0035 + LAP * 1.2, y + 0.0035]))];
  const row = (y, off) => Array.from({ length: cols }, (_, i) => { const th = H ? (floor(i / CP) + share[i % CP]) / CH * TAU : i / cols * TAU; return onCoat(th, y, fold(th, y) + off); });
  const lip = outer[outer.length - 1];
  addM('coat', skin([...outer.map((y) => row(y, 0)), ...(D > 1 ? [] : [row(lip + 0.0005, -0.0115)]), ...lv([row(0.2, -0.0125), row(0.234, -0.0125)], [row(0.2, -0.0125)], [])].reverse(), true), 'body', { shape: c, ...(D ? {} : { res: 0.004, crease: 0 }), ...(D && { crease: H ? 0 : 60 }), edge: H ? 0.01 : 0.006, ao: H ? 0.16 : 0.1, paint: H ? (x, y) => (y < 0.181 ? 1 : 0) : undefined });
  // buttoned front: a narrow placket with toggles, or a double-breasted storm flap
  const xl = (y) => (H ? -0.017 : lerp(-0.05, -0.034, (y - 0.42) / 0.2)), xr = (y) => (H ? 0.017 : lerp(0.05, 0.072, (y - 0.42) / 0.2)), top = 0.618, low = 0.415;
  const at = (u, v, off) => { const y = lerp(top, low, v), x = lerp(xl(y), xr(y), u * 0.5 + 0.5), th = Math.asin(clamp(x / prof(y)[0], -0.9, 0.9)); return onCoat(th, y, off); };
  if (D < 2) addM('placket', panel(at, lv(H ? [-1, -0.72, 0.72, 1] : [-1, -0.9, -0.45, 0, 0.45, 0.9, 1], [-1, 1]), lv([0, 0.17, 0.34, 0.5, 0.67, 0.84, 1], [0, 0.33, 0.66, 1], [0, 1]), H ? 0.006 : 0.001, H ? 0.009 : 0.0065), 'body', { crease: 30 });
  if (D < 2) addM('buttons', H ? [0.455, 0.5, 0.545, 0.587].map((y) => { const p = at(0, (top - y) / (top - low), 0.0165); return [D ? xf(rivet(0.011, 0.007), aim([0, 0, 1], p)) : xf(turn([[0, -0.0145], [0.0038, -0.0135], [0.0056, -0.006], [0.0042, 0], [0.0056, 0.006], [0.0038, 0.0135], [0, 0.0145]], 7), rZ(PI / 2 + 0.08 * sin(y * 90)), mv(p[0], p[1], p[2] + 0.004))]; })
    : [0.462, 0.508, 0.554].flatMap((y) => [-0.62, 0.62].map((u) => { const p = at(u, (top - y) / (top - low), 0.0072); return xf(rivet(0.0082, 0.0062, 8), aim([p[0] * 0.9, 0.012, p[2]], p)); })), 'metal');
}

// ================= tabard, emblem, belt, buckle, pouch, gorget
function trappings(H, add, addM) {
  const y0 = 0.408, y1 = 0.205, half = (y) => lerp(0.05, 0.068, (y0 - y) / (y0 - y1)), cols = lv([-1, -0.87, -0.86, -0.4, 0, 0.4, 0.86, 0.87, 1], [-1, -0.73, 0, 0.73, 1], [-1, -0.73, 0.73, 1]), flare = (y) => (H ? 0.013 : 0.012) * smoothstep(0.41, 0.16, y), BASE = H ? 0.0135 : 0.0165;
  const tongue = (back) => { // front and back tongues that hang from under the belt; Hearth's is pointed, Tide's swallow-tailed
    const at = (u, v, off) => { const drop = (H ? (1 - abs(u)) * 0.03 : abs(u) * 0.028) * smoothstep(0.3, 1, v), y = lerp(y0, y1, v) - drop, x = u * half(y), th = Math.asin(clamp(x / prof(y)[0], -0.9, 0.9)) + (back ? PI : 0); return onCoat(th, y, 0.018 * v * v + BASE + flare(y) + off); };
    return D ? skin(lv(0, [0, 0.35, 0.7, 1], [0, 1]).map((v) => cols.map((u) => at(u, v, 0.0035))), false) : panel(at, cols, [0, 0.2, 0.4, 0.6, 0.8, 0.9, 1], -0.0035, 0.007);
  };
  const trim = D ? 0.96 : 0.865; // paint is read after the level loop, so the limit is fixed here
  addM('tabard', [tongue(false), tongue(true)], 'cloth', { crease: 55, paint: (x, y) => (abs(x) / half(y) > trim ? 1 : 0) });
  const at = (back, y, off) => { const v = (y0 - y) / (y0 - y1), a = back ? PI : 0, p = onCoat(a, y, off + 0.018 * v * v + flare(y)), q = onCoat(a, y - 0.02, off + 0.018 * (v + 0.1) ** 2 + flare(y - 0.02)), dz = (q[2] - p[2]) * (back ? -1 : 1); return aim([0, dz, (back ? -1 : 1) * 0.02], p); };
  const flame = spline([[0, -0.031], [0.017, -0.024], [0.0215, -0.008], [0.014, 0.008], [0.012, 0.018], [0.004, 0.012], [0.004, 0.034], [-0.008, 0.02], [-0.013, 0.006], [-0.0205, -0.006], [-0.016, -0.024]], 2, true), shell = spline([[0, -0.027], [0.012, -0.024], [0.027, -0.002], [0.023, 0.016], [0.012, 0.025], [0, 0.028], [-0.012, 0.025], [-0.023, 0.016], [-0.027, -0.002], [-0.012, -0.024]], 2, true);
  const mark = D ? [cutout(H ? lv(0, flame.filter((_, i) => i % 2 === 0), [[0, -0.031], [0.0215, -0.008], [0, 0.034], [-0.0205, -0.006]]) : shell.filter((_, i) => i % (2 * D) === 0), 0.0015)] : H ? [front(flame, 0.004, 0.0013), xf(front(spline([[0, -0.02], [0.009, -0.013], [0.004, 0.004], [-0.002, 0.012], [-0.008, -0.01]], 2, true), 0.003, 0.001), mv(0, 0, 0.0025))]
    : [front(shell, 0.004, 0.0013), ...[-0.72, -0.36, 0, 0.36, 0.72].map((a) => bar([[0, -0.022, 0.002], [sin(a) * 0.024, -0.022 + cos(a) * 0.024, 0.0045], [sin(a) * 0.044, -0.022 + cos(a) * 0.044, 0.002]], [[-0.0021, -0.001], [0.0021, -0.001], [0, 0.0022]], { up: [0, 0, 1] })), xf(plate([[-0.011, -0.004], [0.011, -0.004], [0.008, 0.004], [-0.008, 0.004]], 0.005, 0.001), mv(0, -0.026, 0.001))];
  addM('emblem', [false, true].map((b) => xf(join(mark), at(b, 0.292, BASE + 0.0052))), 'metal');

  const radial = (p) => [p[0], 0, p[2] - 0.012];
  const strap = (rows, n) => skin(rows.map(([up, off]) => girdle(0.413, off, n, 0.006).map(([x, y, z]) => [x, y + up, z])), true);
  if (D) addM('belt', strap(lv(0, [[-0.0165, 0.0135], [0, 0.0205], [0.0165, 0.0135]], [[-0.0165, 0.016], [0.0165, 0.016]]), lv(0, 18, 11)), 'leather');
  else addM('belt', [bar(girdle(0.413, 0.0145, 32, 0.006), [[-0.0165, -0.004], [0.0165, -0.004], [0.0165, 0.002], [0.0125, 0.005], [-0.0125, 0.005], [-0.0165, 0.002]], { closed: true, up: radial }),
    bar([-0.1, 0.05, 0.2, 0.34, 0.42].map((a, i) => onCoat(a - 0.02, 0.408 - i * i * 0.0022, 0.024)), [[-0.012, -0.0025], [0.012, -0.0025], [0.012, 0.0025], [-0.012, 0.0025]], { up: radial })], 'leather');
  const f = aim([-0.02, 0.02, 1], onCoat(-0.03, 0.407, 0.024)), bk = H ? ngon(4, 0.027, 0.027, PI / 4) : ngon(10, 0.0225, 0.0225);
  if (D === 1) addM('buckle', xf(bar(ngon(H ? 4 : 6, 0.026, 0.026, PI / 4).map(([x, y]) => [x, y, 0]), ngon(3, 0.0042), { closed: true, up: [0, 0, 1] }), f), 'metal');
  if (!D) addM('buckle', [xf(bar(bk.map(([x, y]) => [x, y, 0]), flatBar(0.0035, 0.003, 0.4), { closed: true, up: [0, 0, 1] }), f), xf(bar([[-0.019, 0, 0.004], [0, 0, 0.006], [0.021, 0, 0.003]], ngon(5, 0.0026), { up: [0, 0, 1] }), f), ...[0.75, -0.75, 1.6, -1.6].map((a) => xf(rivet(0.006, 0.0035, 6), aim([sin(a), 0, cos(a)], onCoat(a, 0.413 - cos(a) * 0.006, 0.019))))], 'metal');
  const a = -2.05, p = onCoat(a, 0.372, 0.031); // behind the hip, clear of the sword hand
  add('pouch', smoothUnion(0.012, box(0.062, 0.058, 0.03, 0.013).displace((x, y) => 0.0018 * sin(x * 150) * smoothstep(0.004, -0.02, y), 0.002), box(0.066, 0.034, 0.038, 0.011).at(0, 0.016, 0.001)).groove(shape((x, y) => y + 0.001 - 0.012 * (x / 0.03) ** 2, [-0.05, -0.05, 0, 0.05, 0.05, 0.05]), 0.0018, 0.0022).rot(0.12, a, 0).at(...p), 'leather', { res: 0.0035, edge: 0.008, ao: 0.08 });
  if (!D) addM('pouchStud', xf(rivet(0.006, 0.005, 7), aim([sin(a), 0, cos(a)], [p[0] + sin(a) * 0.02, p[1] + 0.008, p[2] + cos(a) * 0.02])), 'metal');

  if (D) { addM('liner', D > 1 ? hoop([[0.105, 0.632], [0.045, 0.69]], 7) : hoop([[0.063, 0.644], [0.077, 0.6515], [0.084, 0.638]], 10), 'cloth'); } else addM('liner', turn([[0.061, 0.625], [0.064, 0.644], [0.071, 0.6515], [0.079, 0.6505], [0.0835, 0.643], [0.082, 0.63]], 20, (q, j) => (j > 0 && j < 5 ? 0.0022 * abs(sin(q * 6)) : 0)), 'cloth'); // padded collar of the coat inside the gorget
  // the collar of the classic pawn: a rolled metal gorget with an enamel line and studs
  const oval = (q, r) => (sin(q) ** 2 - 0.5) * 0.014 * smoothstep(0.09, 0.15, r);
  const collar = [[0.076, 0.632], [0.088, 0.646], [0.096, 0.645], [0.106, 0.633], [0.1165, 0.6245], [0.1172, 0.624], [0.139, 0.6135], [0.1397, 0.613], [0.156, 0.601], [0.164, 0.598], [0.1645, 0.5915], [0.158, 0.589], [0.12, 0.606], [0.076, 0.622], [0.076, 0.632]];
  if (D) addM('gorget', hoop(lv(0, [[0.078, 0.636], [0.09, 0.646], [0.108, 0.6315], [0.125, 0.6202], [0.131, 0.6173], [0.148, 0.606], [0.1645, 0.5965], [0.15, 0.5905]].filter((_, i) => i), [[0.103, 0.6355], [0.133, 0.6165], [0.1645, 0.594]]), lv(0, 18, 11), (q, j, r) => oval(q, r)), 'metal', { paint: (x, y) => (y < 0.6243 && y > 0.6132 ? 1 : 0) });
  else addM('gorget', turn(collar, 32, (q, j, r) => oval(q, r) + (!H && j >= 8 && j <= 11 ? 0.004 * cos(q * 8) : 0)), 'metal', { like: lathe(collar.slice(0, -1).map(([r, y]) => [r, y]), 0), paint: (x, y, z) => { const r = hypot(x, z); return y < 0.6243 && y > 0.6132 && r > 0.1 ? 1 : 0; } });
  if (!D) addM('gorgetStuds', Array.from({ length: 12 }, (_, i) => { const q = (i + 0.5) / 12 * TAU, r = 0.151 + oval(q, 0.151) + (H ? 0 : 0.003 * cos(q * 8)); return xf(rivet(0.0052, 0.0045, 5), aim([sin(q) * 0.55, 0.8, cos(q) * 0.55], [sin(q) * r, 0.6055, cos(q) * r])); }), 'metal');
}

// ================= sleeves, cuffs, shoulder rondels, fists
function arms(H, add, addM) {
  for (const [s, S, E, W, G, ROT] of [['R', SR, ER, WR, GR, ROTR], ['L', SL, EL, WL, GL, ROTL]]) {
    const k = s === 'R' ? -1 : 1, d = W.map((v, i) => v - E[i]), l = hypot(...d), wr = W.map((v, i) => v - d[i] / l * 0.012);
    const sleeve = smoothUnion(0.03, ellipsoid(0.058, 0.056, 0.06).at(S[0] + k * 0.006, S[1] - 0.006, S[2]), roundCone([S[0] * 0.8, S[1] - 0.005, S[2]], S, 0.055, 0.052), roundCone(S, E, 0.053, 0.043), roundCone(E, wr, 0.043, 0.03))
      .displace((x, y, z) => { const t = clamp(((x - E[0]) * d[0] + (y - E[1]) * d[1] + (z - E[2]) * d[2]) / (l * l)), q = hypot(x - E[0], y - E[1], z - E[2]); return 0.0046 * sin(q * 160 + fbm3(x * 22, y * 22, z * 22, 2, 5 + k) * 5) * smoothstep(0.085, 0.02, q) + 0.0022 * sin(t * 26) * smoothstep(0.3, 0.5, t) * smoothstep(0.85, 0.6, t) + (H ? 0.0052 * abs(sin(atan2(x - S[0], z - S[2]) * 4)) - 0.002 : 0.0034 * sin(y * 150)) * smoothstep(0.03, 0.06, q); }, 0.0085);
    add(`sleeve${s}`, sleeve, 'cloth', { res: 0.005, edge: 0.01, ao: 0.12 });
    if (D) addM(`cuff${s}`, xf(hoop(lv(0, [[0.0415, -0.0245], [0.038, -0.002], [0.0405, 0.013]], [[0.041, -0.0255], [0.04, 0.0135]]), lv(0, 9, 5)), stand(d, wr)), 'leather'); else addM(`cuff${s}`, xf(turn([[0.03, -0.026], [0.0415, -0.026], [0.0415, -0.021], [0.038, -0.0175], [0.0365, 0.004], [0.0405, 0.0085], [0.0405, 0.0135], [0.031, 0.0135], [0.03, -0.026]], 14), stand(d, wr)), 'leather');
    const n = [k * 0.84, 0.51, 0.18], at = [S[0] + k * 0.054, S[1] + 0.036, S[2] + 0.012];
    if (D < 2) addM(`rondel${s}`, xf(D ? hoop(lv(0, [[0.041, -0.008], [0.0275, 0.003], [0.0095, 0.013], [0, 0.0145]], [[0.041, -0.006], [0, 0.012]]), lv(0, 8, 6)) : turn([[0, -0.004], [0.036, -0.012], [0.041, -0.008], [0.0415, -0.003], [0.036, 0.0005], [0.0345, 0.0002], [0.018, 0.0055], [0.0172, 0.0056], [0.012, 0.0125], [0, 0.0145]], 16, (a, j) => (j > 1 && j < 5 ? 0.0022 * cos(a * 8) : 0)), stand(n, at)), 'metal', { paint: (x, y, z) => { const v = [x - at[0], y - at[1], z - at[2]], nn = hypot(...n), h = (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) / nn, q = sqrt(max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - h * h)); return q < 0.0347 && q > 0.0177 && h > -0.002 ? 1 : 0; } });
    // fist closed round a bar that runs along local y; knuckles forward, back of the hand outwards
    const fingers = [0.0225, 0.0075, -0.0075, -0.0215].map((y, i) => { const L = [1, 1.06, 1.02, 0.9][i]; return sweep([[k * 0.019, y, -0.012], [k * 0.0245, y, 0.008 * L], [k * 0.012, y - 0.0005, 0.0245 * L], [k * -0.009, y - 0.001, 0.0215 * L], [k * -0.0195, y - 0.001, 0.006]], { r: [0.0085, 0.0092, 0.0088, 0.0083, 0.0072] }); });
    const hand = smoothUnion(0.0045, ...fingers).add(smoothUnion(0.02, ellipsoid(0.0165, 0.029, 0.021).at(k * 0.0125, 0.0005, -0.0155), roundCone([k * 0.003, -0.004, -0.024], [0, -0.004, -0.056], 0.02, 0.0215)), 0.008)
      .add(sweep([[k * -0.004, 0.012, -0.026], [k * -0.0185, 0.0225, -0.008], [k * -0.0185, 0.026, 0.0105], [k * -0.0055, 0.0265, 0.0245]], { r: [0.011, 0.0105, 0.0092, 0.0078] }), 0.004)
      .cut(ellipsoid(0.0042, 0.0045, 0.002).at(k * -0.002, 0.0265, 0.0325), 0.001).displace((x, y, z) => 0.0005 * gouges(x, y, z, 46, 3), 0.001);
    add(`hand${s}`, hand.rot(...ROT).at(...G), 'face', { res: 0.0026, ao: 0.05, edge: 0.006 });
  }
}

// ================= weapons, modelled along local y through the right grip
function weapons(H, addM) {
  const toR = (m, twist = 0.8) => xf(m, rY(twist), R3(...ROTR), mv(...GR)), SIDE = -1.15, wrap = (a, b, r) => turn([[0, a], [r * 0.92, a], ...Array.from({ length: 9 }, (_, i) => [r * (i % 2 ? 0.93 : 1.06), lerp(a, b, (i + 0.5) / 9)]), [r * 0.92, b], [0, b]], 8);
  const blade = (rows) => { const g = grid(rows.map(([y, w, th, dx = 0, f = 0.35]) => [[-w, 0], [-w * f, th], [0, th * 0.62], [w * f, th], [w, 0], [w * f, -th], [0, -th * 0.62], [-w * f, -th]].map(([x, z]) => [z, y, x + dx]))), n = rows.length - 1; for (let i = 1; i < 7; i++) g.t.push([0, i + 1, i], [n * 8, n * 8 + i, n * 8 + i + 1]); return out(g); };
  const stud = (x) => xf(rivet(0.0045, 0.003, 6), rY(Math.sign(x) * PI / 2), mv(x, 0.166, 0));
  if (D) {
    const edge = H ? lv(0, [[0.036, 0.0125], [0.075, 0.0165], [0.15, 0.0245], [0.21, 0.0185], [0.256, 0.001]], [[0.036, 0.0135], [0.16, 0.0245], [0.256, 0.001]]) : lv(0, [[0.034, 0.0115], [0.11, 0.014], [0.185, 0.019], [0.225, 0.017], [0.262, 0.001]], [[0.034, 0.012], [0.185, 0.019], [0.262, 0.001]]), bow = (y) => (H ? 0 : -0.034 * ((y - 0.036) / 0.23) ** 2);
    const lean4 = (m, h) => [[-m, 0], [0, h], [m, 0], [0, -h]], bl = grid(edge.map(([y, w]) => lean4(w, 0.0042).map(([x, z]) => [z, y, x + bow(y)]))), rod = (a, b, q, n) => turn([[0, a], [q, a], [q, b], [0, b]], n);
    addM('gear_sword', toR(join(out(bl), H ? bar([[0, 0.046, -0.056], [0, 0.0395, 0], [0, 0.046, 0.056]], ngon(lv(0, 4, 3), 0.0075), { up: [0, 1, 0] }) : hoop([[0.008, 0.04], [0.034, 0.0255], [0.008, 0.032]], lv(0, 8, 4)), D > 1 ? { p: [], t: [] } : rod(H ? -0.064 : -0.059, -0.038, 0.0125, 6))), 'metal');
    if (D < 2) addM('gear_swordGrip', toR(rod(-0.039, 0.036, 0.0098, lv(0, 6, 3))), 'leather');
    const hook = D < 2 ? bar([[0, 0.182, 0.006], [0, 0.188, 0.028], [0, 0.166, 0.05], [0, 0.143, 0.031]], ngon(4, 0.0062), { up: [1, 0, 0], size: (t) => 1 - 0.75 * t * t }) : bar([[0, 0.183, 0.006], [0, 0.178, 0.046], [0, 0.145, 0.034]], ngon(3, 0.007), { up: [1, 0, 0], size: (t) => 1 - 0.7 * t });
    const bit = [[-0.022, 0.006], [0.012, 0.01], [0.055, 0.034], [0.063, 0], [0.046, -0.046], [0.012, -0.012], [-0.022, -0.01]], wedge = out((() => { const g = grid([1, -1].map((k) => bit.map(([x, y]) => [k * 0.0085 * lerp(1, 0.12, smoothstep(0, 0.058, x)), y + 0.168, x]))), c = ShapeUtils.triangulateShape(bit.map((q) => new Vector2(...q)), []); for (const [a, b, e] of c) g.t.push([a, b, e], [a + 7, e + 7, b + 7]); return g; })());
    addM('gear_axe', toR(H ? wedge : join(turn([[0, 0.262], [0.0085, 0.212], [0.0135, 0.196], [0.0135, 0.15], [0, 0.15]], lv(0, 6, 4)), hook), SIDE), 'metal');
    addM('gear_axeHaft', toR(rod(-0.072, H ? 0.198 : 0.152, 0.0102, lv(0, 6, 4))), 'body'); return;
  }
  if (H) {
    addM('gear_sword', toR(join( // leaf blade, the outline of a candle flame
      blade([[0.036, 0.0125, 0.0042], [0.05, 0.0135, 0.0042], [0.075, 0.0165, 0.0042], [0.115, 0.022, 0.0042], [0.15, 0.0245, 0.0041], [0.18, 0.0235, 0.0038], [0.21, 0.0185, 0.0033], [0.238, 0.0095, 0.0025], [0.256, 0.0012, 0.0008]]),
      bar(spline([[0, 0.0475, -0.05], [0, 0.0425, -0.028], [0, 0.0385, 0], [0, 0.0425, 0.028], [0, 0.0475, 0.05]], 2), flatBar(0.0062, 0.0048, 0.4), { size: (t) => 1.05 - 0.22 * sin(t * PI) }), ...[-0.052, 0.052].map((z) => xf(turn([[0, -0.0085], [0.006, -0.006], [0.0085, 0], [0.006, 0.006], [0, 0.0085]], 7), mv(0, 0.048, z))),
      turn([[0, -0.066], [0.0055, -0.0645], [0.0125, -0.0565], [0.0145, -0.05], [0.0105, -0.0435], [0.0075, -0.041], [0.0095, -0.0385], [0.0095, -0.036], [0, -0.036]], 12))), 'metal');
    addM('gear_swordGrip', toR(wrap(-0.037, 0.037, 0.0095)), 'leather');
    const bit = xf(plate(spline([[-0.016, 0.006], [0.012, 0.01], [0.042, 0.024], [0.055, 0.034], [0.062, 0.008], [0.058, -0.022], [0.046, -0.046], [0.036, -0.026], [0.012, -0.012], [-0.016, -0.01], [-0.024, -0.002]], 2, true), 0.017, 0.002), ([x, y, z]) => [z * lerp(1, 0.12, smoothstep(0, 0.058, x)), y + 0.168, x]);
    addM('gear_axe', toR(join(bit, xf(turn([[0.0122, -0.013], [0.0142, -0.011], [0.0142, 0.011], [0.0122, 0.013], [0.009, 0.013], [0.009, -0.013], [0.0122, -0.013]], 10), mv(0, 0.1855, 0)), xf(turn([[0, -0.012], [0.0115, -0.0115], [0.0135, -0.004], [0.0115, 0.006], [0, 0.007]], 10), mv(0, -0.067, 0)), stud(0.0078), stud(-0.0078)), SIDE), 'metal');
    addM('gear_axeHaft', toR(turn([[0, -0.072], [0.0105, -0.07], [0.0112, -0.05], [0.0095, 0], [0.0092, 0.06], [0.0098, 0.13], [0.0105, 0.165], [0.0095, 0.197], [0, 0.2]], 10, (a, j) => (j > 0 && j < 8 ? 0.0014 * cos(a * 2 + PI) : 0))), 'body');
  } else {
    const curve = (y) => -0.034 * ((y - 0.036) / 0.23) ** 2, cut = [[0.034, 0.0115, 0.0045], [0.07, 0.0125, 0.0044], [0.11, 0.014, 0.0042], [0.15, 0.0165, 0.004], [0.185, 0.019, 0.0038], [0.215, 0.0185, 0.0034], [0.24, 0.012, 0.0026], [0.262, 0.0012, 0.0008]].map(([y, w, t]) => [y, w, t, curve(y), 0.1]);
    addM('gear_sword', toR(join(blade(cut), // cutlass with a scalloped cup and knuckle bow
      xf(turn([[0.0075, 0.03], [0.012, 0.0325], [0.029, 0.028], [0.0345, 0.0225], [0.036, 0.0245], [0.031, 0.031], [0.013, 0.0385], [0.0075, 0.0385], [0.0075, 0.03]], 16, (a, j) => (j > 1 && j < 6 ? 0.0028 * cos(a * 8) : 0)), mv(0, 0.004, 0.005)),
      bar(spline([[0, 0.028, 0.036], [0, 0.012, 0.0465], [0, -0.012, 0.046], [0, -0.034, 0.032], [0, -0.045, 0.008]], 2), flatBar(0.0052, 0.0022, 0.4), { up: (p) => [0, p[1], p[2]] }),
      turn([[0, -0.06], [0.009, -0.057], [0.0125, -0.05], [0.0105, -0.043], [0.0095, -0.037], [0, -0.037]], 10, (a, j) => (j > 0 && j < 5 ? 0.0012 * cos(a * 5) : 0)))), 'metal');
    addM('gear_swordGrip', toR(wrap(-0.038, 0.034, 0.0095)), 'leather');
    addM('gear_axe', toR(join(turn([[0, 0.262], [0.0025, 0.252], [0.0072, 0.222], [0.0095, 0.208], [0.0135, 0.2], [0.0135, 0.193], [0.0112, 0.188], [0.0118, 0.16], [0.0138, 0.156], [0.0138, 0.15], [0, 0.15]], 10),
      bar(spline([[0, 0.182, 0.006], [0, 0.189, 0.024], [0, 0.182, 0.043], [0, 0.162, 0.05], [0, 0.146, 0.04], [0, 0.142, 0.029]], 3), flatBar(0.0052, 0.0062, 0.4), { up: [1, 0, 0], size: (t) => 1 - 0.78 * t * t }), xf(turn([[0, -0.012], [0.0115, -0.0115], [0.0125, -0.004], [0.0105, 0.007], [0, 0.008]], 10), mv(0, -0.068, 0))), SIDE), 'metal');
    addM('gear_axeHaft', toR(turn([[0, -0.073], [0.0098, -0.071], [0.0098, 0.06], [0.0092, 0.152], [0, 0.152]], 9)), 'body');
  }
}

// ================= buckler, built along local +z in front of the left grip
function buckler(H, addM) {
  const toL = (m) => xf(m, mv(0, 0, 0.034), R3(...ROTL), mv(...GL)), dish = (pr, seg, wob) => xf(turn(pr, seg, wob), rX(PI / 2)), R = 0.103;
  if (D) {
    const f = (pr, n, wob) => xf(hoop(pr, n, wob), rX(PI / 2)), n = lv(0, 22, 14), back = { p: [[0, 0, -0.008], ...ngon(n, 0.1).map(([x, y]) => [x, y, -0.0165])], t: Array.from({ length: n }, (_, i) => [0, (i + 1) % n + 1, i + 1]) };
    addM('shieldBack', [toL(back), ...(D < 2 ? [toL(bar([[0, 0.05, -0.012], [0, 0.028, -0.034], [0, -0.028, -0.034], [0, -0.05, -0.012]], ngon(4, 0.0095), { up: [1, 0, 0] }))] : [])], 'body');
    addM('shieldFace', toL(f([[0.0935, -0.0105], [0.05, 0.0005], [0, 0.0045]], n)), 'metal', { paint: () => 1, ao: 0.025 });
    const rays = Array.from({ length: 12 }, (_, i) => { const k = i % 2, a = k ? 0.066 : 0.091, w = k ? 0.0065 : 0.0088, z = k ? 0.0045 : 0.0035; return xf({ p: [[-w, 0.03, 0.0045], [w, 0.03, 0.0045], [0, a, k ? -0.002 : -0.0085], [0, 0.034, z + 0.004]], t: [[1, 2, 3], [2, 0, 3]] }, rZ(i / 12 * TAU)); });
    const wave = skin([-0.0028, 0.0028].map((o) => Array.from({ length: 24 }, (_, i) => { const a = i / 24 * TAU, q = 0.063 + 0.006 * sin(a * 8) + o; return [sin(a) * q, cos(a) * q, 0.0008]; })), true, [0, 0, -9]);
    addM('shieldMetal', [f(lv(0, [[R - 0.012, -0.0105], [R - 0.006, -0.0065], [R, -0.0115], [R - 0.003, -0.02]], [[R - 0.013, -0.007], [R, -0.0125]]), n, H ? null : (a, j) => (j === 1 ? 0.0012 * cos(a * n / 2) : 0)), f(lv(0, [[0.033, 0.002], [0.0275, 0.0085], [0.021, 0.0185], [0.0085, 0.0265], [0, 0.034]], [[0.034, 0.003], [0.021, 0.0185], [0, 0.033]]), lv(0, 9, 5)), ...(D > 1 ? [] : H ? rays : [wave])].map(toL), 'metal'); return;
  }
  addM('shieldBack', [dish([[0, -0.006], [0.05, -0.009], [0.096, -0.019], [0.099, -0.017], [0.099, -0.0125], [0, 0]], 28), bar([[0, 0.052, -0.012], [0, 0.036, -0.026], [0, 0.026, -0.034], [0, -0.026, -0.034], [0, -0.036, -0.026], [0, -0.052, -0.012]], ngon(6, 0.0085), { up: [1, 0, 0] })].map(toL), 'body', { like: cylinder(R, 0.022, 0.004).rot(PI / 2, 0, 0).at(0, 0, 0.024).rot(...ROTL).at(...GL) });
  addM('shieldFace', toL(dish([[0, -0.001], [0.0925, -0.0145], [0.0925, -0.0105], [0.075, -0.0055], [0.05, 0.0005], [0.03, 0.0035], [0, 0.0045]], 28)), 'metal', { paint: () => 1, ao: 0.025 });
  const rim = dish([[R - 0.012, -0.0115], [R - 0.0105, -0.0075], [R - 0.004, -0.0068], [R, -0.0115], [R, -0.0175], [R - 0.004, -0.0215], [R - 0.0105, -0.0195], [R - 0.012, -0.0115]], 32, H ? null : (a, j) => (j > 1 && j < 6 ? 0.002 * cos(a * 16) : 0));
  const boss = dish([[0, 0.002], [0.032, 0.002], [0.033, 0.0055], [0.0275, 0.0085], [0.0245, 0.009], [0.022, 0.0175], [0.0145, 0.0245], [0.0085, 0.0265], [0.006, 0.0325], [0, 0.034]], 18);
  const fieldZ = (r) => (r < 0.03 ? 0.0035 : r < 0.05 ? lerp(0.0035, 0.0005, (r - 0.03) / 0.02) : r < 0.075 ? lerp(0.0005, -0.0055, (r - 0.05) / 0.025) : lerp(-0.0055, -0.0105, (r - 0.075) / 0.0175)), onF = (m) => xf(m, ([x, y, z]) => [x, y, z + fieldZ(hypot(x, y))]);
  const deco = H
    ? Array.from({ length: 12 }, (_, i) => { const big = i % 2 === 0; return xf(onF(bar(big ? [[0, 0.033, 0], [0.004, 0.05, 0.001], [-0.004, 0.068, 0.001], [0.003, 0.088, 0]] : [[0, 0.033, 0], [0, 0.048, 0.001], [0, 0.064, 0]], [[-0.0062, -0.001], [0.0062, -0.001], [0, 0.0032]], { up: [0, 0, 1], size: (t) => (big ? 1.1 : 0.85) * (1 - 0.88 * t) })), rZ(i / 12 * TAU)); })
    : [0.052, 0.073].map((r, k) => onF(skin([[-0.0024, 0], [0, 0.0028], [0.0024, 0]].map(([o, h]) => Array.from({ length: 48 }, (_, i) => { const a = i / 48 * TAU, q = r + 0.0045 * sin(a * 8 + k * PI) + o; return [sin(a) * q, cos(a) * q, h]; })), true, [0, 0, -9])));
  const bolts = Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) / 8 * TAU, r = R - 0.0065; return xf(rivet(0.0042, 0.0034, 5), mv(sin(a) * r, cos(a) * r, -0.0075)); });
  addM('shieldMetal', [rim, boss, ...deco, ...bolts].map(toL), 'metal');
}

// ================= head: big eyes, button nose, a slot between the lips that the jaw bone opens
function head(H, add, addM, parts) {
  const cranium = ellipsoid(0.127, 0.13, 0.13).at(0, 0.812, -0.012), jaw = ellipsoid(H ? 0.107 : 0.103, 0.083, 0.098).at(0, 0.733, 0.017);
  const side = smoothUnion(0.02, ellipsoid(0.037, 0.03, 0.026).rot(0, 0.5, -0.15).at(0.069, 0.731, 0.0865), sweep([[0.014, 0.823, 0.1155], [0.05, 0.832, 0.111], [0.088, 0.817, 0.083]], { r: [0.011, 0.014, 0.01] }));
  const nose = H ? smoothUnion(0.012, roundCone([0, 0.782, 0.114], [0, 0.754, 0.1365], 0.0095, 0.0165), ellipsoid(0.0115, 0.0095, 0.0125).at(0.0145, 0.7485, 0.1275).mirrorX())
    : smoothUnion(0.012, roundCone([0, 0.786, 0.115], [0, 0.753, 0.139], 0.0115, 0.0145), ellipsoid(0.0165, 0.0135, 0.015).at(0, 0.7475, 0.1455), ellipsoid(0.0115, 0.01, 0.0135).at(0.0155, 0.7445, 0.1285).mirrorX());
  let h = smoothUnion(0.05, cranium, jaw, side.mirrorX()).add(ellipsoid(H ? 0.036 : 0.042, 0.024, 0.026).at(0, 0.668, 0.07), 0.035).add(roundCone([0, 0.565, -0.02], [0, 0.72, -0.012], 0.062, 0.064), 0.03)
    .cut(ellipsoid(0.04, 0.031, 0.028).rot(0, 0.32, -0.06).at(0.053, 0.778, 0.1235).mirrorX(), 0.02).add(nose, 0.014), plain = h;
  h = h.cut(ellipsoid(0.0042, 0.0035, 0.007).rot(-0.4, 0.2, 0).at(0.0085, 0.734, 0.1405).mirrorX(), 0.003);
  const ball = sphere(RE + 0.005).at(...EYE), low = sphere(RE + 0.0046).at(...EYE).keep(halfSpace([0, cos(0.42), sin(0.42)], EYE), 0.0025).keep(halfSpace([0, 0, -1], [0, 0, EYE[2] - 0.004]));
  h = h.add(low.mirrorX(), 0.006).add(sweep([[0.021, 0.797, 0.121], [0.05, 0.8145, 0.1225], [0.083, 0.798, 0.0975]], { r: [0.0035, 0.0068, 0.004] }).mirrorX(), 0.009).cut(sphere(RE + 0.0004).at(...EYE).mirrorX(), 0.0015);
  // Far away the slot between the lips is only a crease, so level 2 has its own, closed head.
  const far = plain.keep(halfSpace([0, 1, 0], [0, 0.9, 0]), 0.02).add(ellipsoid(0.034, 0.018, 0.02).at(0, MOUTH, 0.101), 0.012);
  if (!D) parts.push({ name: 'head_2', shape: far, material: 'face', res: 0.004, ao: 0.1, edge: 0.009, occlude: false, tris: [900, 600, 330], focus: [{ at: [0, 0.755, 0.12], r: 0.1, w: 25 }], paint: () => 0 });
  if (D > 1) { const row = (dy) => [-0.03, 0, 0.03].map((x) => [x, MOUTH + dy + 3.5 * x * x, 0.1235 - 9 * x * x]); addM('teeth', out(grid([row(0.0028), row(-0.0028)], false)), 'face', { ao: 0, paint: () => 1 }); }
  h = h.add(sweep([[0, MOUTH + 0.0095, 0.1185], [0.018, MOUTH + 0.0085, 0.1155], [0.036, MOUTH + 0.002, 0.1045]], { r: [0.0062, 0.0062, 0.0032] }).mirrorX(), 0.008).add(sweep([[0, MOUTH - 0.0095, 0.1165], [0.018, MOUTH - 0.0085, 0.1135], [0.035, MOUTH - 0.001, 0.104]], { r: [0.0078, 0.0068, 0.003] }).mirrorX(), 0.009)
    .cut(ellipsoid(0.0345, 0.0036, 0.045).at(0, MOUTH, 0.0955).warp((x, y, z) => [x, y - 4.1 * x * x, z], 0.01), 0.002).cut(ellipsoid(0.027, 0.012, 0.028).at(0, MOUTH, 0.0745), 0.006)
    .cut(ellipsoid(0.004, 0.006, 0.004).at(0, MOUTH + 0.0235, 0.1255), 0.006);
  const line = (pts, r) => sweep(pts, { r }).mirrorX();
  h = h.cut(line([[0.026, 0.737, 0.13], [0.0395, 0.722, 0.1235], [0.0465, 0.703, 0.111]], [0.001, 0.0032, 0.001]), 0.006);
  if (H) h = h.add(ellipsoid(0.014, 0.03, 0.021).rot(0.1, 0.5, -0.22).at(0.13, 0.768, -0.012).cut(ellipsoid(0.008, 0.019, 0.013).rot(0.1, 0.5, -0.22).at(0.139, 0.77, -0.002), 0.006).mirrorX(), 0.008);
  h = h.keep(halfSpace([0, 1, 0], [0, 0.9, 0]), 0.02).displace((x, y, z) => 0.0006 * gouges(x, y, z, 26, 3), 0.001);
  add('head', h, 'face', { res: 0.003, ao: 0.1, edge: 0.009, focus: [{ at: [0, 0.75, 0.115], r: 0.12, w: 30 }, { at: [0, 0.752, 0.135], r: 0.035, w: 70 }, { at: [0, MOUTH, 0.12], r: 0.036, w: 60 }], paint: (x, y, z) => (z > 0.03 && abs(y - MOUTH) < 0.013 && abs(x) < 0.033 ? smoothstep(0.1115, 0.1075, z + x * x * 9) : 0) });
  add('lids', ball.cut(sphere(RE + 0.001).at(...EYE), 0).keep(halfSpace([-0.1, -cos(LID), sin(LID)], EYE), 0.0022).keep(halfSpace([0, 0, -1], [0, 0, EYE[2] - 0.012])).mirrorX(), 'face', { res: 0.0022, ao: 0, edge: 0.006, paint: (x, y, z) => (sin(LID) * (z - EYE[2]) - cos(LID) * (y - EYE[1]) - 0.1 * (abs(x) - EYE[0]) > -0.0042 ? 1 : 0) }); // a dark lash line, so shut eyes read as shut
  for (const [s, k] of [['R', -1], ['L', 1]]) add(`brow${s}`, sweep([[k * 0.021, 0.8225, 0.1265], [k * 0.043, 0.8325, 0.1275], [k * 0.066, 0.8315, 0.1165], [k * 0.087, 0.819, 0.0965]], { r: [0.0068, 0.0092, 0.0084, 0.0036], flat: 0.62, up: [k * 0.35, 0.25, 1] }).displace((x, y) => 0.0011 * sin(k * x * 330 + y * 260), 0.0012), 'face', { res: 0.0021, ao: 0, edge: 0.005, paint: () => 1 });
  const locks = H // hair that escapes from under the helmet
    ? [...[[-0.052, 0.026, 0.01], [-0.024, 0.036, 0.02], [0.014, 0.028, 0.012]].map(([x, drop, sw]) => sweep([[x, 0.885, 0.118 - x * x * 4], [x + sw * 0.4, 0.868, 0.1275 - x * x * 5], [x + sw, 0.868 - drop, 0.13 - x * x * 5]], { r: [0.012, 0.013, 0.0022], flat: 0.55, up: [x * 4, 0.3, 1] })), ...[-1, 1].flatMap((k) => [0, 1].map((i) => sweep([[k * 0.129, 0.84, 0.03 - i * 0.02], [k * 0.1335, 0.8, 0.034 - i * 0.014], [k * (0.13 - i * 0.002), 0.758 + i * 0.012, 0.042 - i * 0.014]], { r: [0.012, 0.011, 0.002], flat: 0.5, up: [k, 0, 0.3] })))]
    : [-0.075, -0.045, -0.014, 0.018, 0.05, 0.078].map((x, i) => sweep([[x * 0.8, 0.905, 0.086 - x * x * 4], [x * 0.95 - 0.004, 0.883, 0.1135 - x * x * 5.5], [x - 0.016, 0.856 + 0.005 * (i % 2) - x * x * 1.6, 0.126 - x * x * 6.4]], { r: [0.015, 0.0155, 0.0024], flat: 0.5, up: [x * 5, 0.5, 1] }));
  add('hair', smoothUnion(0.003, ...locks).displace((x, y, z) => 0.0009 * sin(x * 700 + y * 150 + z * 300), 0.001), 'face', { res: 0.0026, ao: 0.05, edge: 0.005, paint: () => 1 });
  if (D < 2) addM('teeth', [-1.5, -0.5, 0.5, 1.5].map((i) => xf((D ? (o) => cutout(o, 0.003) : plate)([[-0.0048, -0.0045], [0.0048, -0.0045], [0.0052, 0.004], [-0.0052, 0.004]], 0.006, 0.001), mv(i * 0.0102, MOUTH + 0.0075 - i * i * 0.0004, 0.1 - i * i * 0.0011))), 'bone');
}

// ================= Hearth helmet: gadrooned wooden cap, riveted brow band, four ribs, ball finial, neck lames, chin strap
function capHelmet(add, addM) {
  const C = [0, 0.84, -0.01], tilt = -0.17, put = (m) => xf(m, rX(tilt), mv(...C)), RX = 0.164, RZ = 0.171, top = 0.158;
  const cap = shape((x, y, z) => (hypot(x / RX, max(0, y - 0.012) / (top - 0.012), z / RZ) - 1) * 0.15, [-0.18, -0.01, -0.18, 0.18, 0.165, 0.18]).keep(halfSpace([0, -1, 0], [0, -0.004, 0]), 0.003)
    .displace((x, y, z) => smoothstep(0.152, 0.13, y) * smoothstep(0.02, 0.05, y) * 0.0032 * abs(sin(atan2(x, z) * 10)), 0.004).cut(ellipsoid(0.147, 0.138, 0.154), 0.002);
  if (D) {
    const n = lv(0, 28, 18), wall = (t, off = 0) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return [sin(a) * cos(t) * (RX + off), t ? 0.012 + sin(t) * (top - 0.012 + off) : -0.003, cos(a) * cos(t) * (RZ + off)]; }), shellL = skin([...lv(0, [wall(0.25, -0.016)], []), wall(0, -0.016), wall(0), ...lv(0, [0.32, 0.68, 1.05], [0.45, 0.95]).map((t) => wall(t)), Array.from({ length: n }, () => [0, top, 0])], true, [0, 0, 0]);
    addM('helm', put(shellL), 'body', { crease: 60, ao: 0.12 });
    const ribL = (a) => { const N = lv(0, 6, 4), at = (i, w, h) => { const t = lerp(0.02, 0.97, i / (N - 1)) * PI / 2, k = lerp(1.1, 0.65, i / (N - 1)) * w, x = sin(a) * cos(t) * (RX + h), z = cos(a) * cos(t) * (RZ + h); return [x + cos(a) * k, 0.012 + sin(t) * (top - 0.012 + h), z - sin(a) * k]; }; return skin(lv(0, [[-0.0085, 0.001], [-0.0045, 0.0072], [0.0045, 0.0072], [0.0085, 0.001]], [[-0.0095, 0.0055], [0.0095, 0.0055]]).map(([w, h]) => Array.from({ length: N }, (_, i) => at(i, w, h))), false, [0, 0, 0]); };
    const browL = skin(lv(0, [[-0.001, -0.016], [0.0075, -0.0125], [0.0068, 0.012], [-0.002, 0.0165]], [[0, -0.016], [0.008, -0.011], [0.002, 0.0165]]).map(([o, y]) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return [sin(a) * (RX + 0.002 + o), y, cos(a) * (RZ + 0.002 + o)]; })), true);
    const knob = xf(hoop(lv(0, [[0.03, -0.001], [0.0075, 0.0125], [0.0165, 0.0305], [0.0095, 0.0455], [0, 0.05]], [[0.012, 0], [0.017, 0.032], [0, 0.05]]), lv(0, 7, 4)), mv(0, top, 0));
    addM('helmMetal', [browL, knob, ...[1, 3, 5, 7].map((i) => ribL(i * PI / 4))].map(put), 'metal');
    const bad = xf(cutout([[0, -0.018], [0.0145, -0.008], [0.0095, 0.018], [0.002, 0.033], [-0.0145, 0.005], [-0.0125, -0.012]], 0.003), rX(-0.12), mv(0, 0.017, RZ + 0.0065));
    addM('helmRivets', [bad, ...(D < 2 ? Array.from({ length: lv(16, 12, 0) }, (_, i) => { const a = (i + 0.5) / lv(16, 12, 0) * TAU; return xf(rivet(0.0052, 0.0048), aim([sin(a), 0, cos(a)], [sin(a) * (RX + 0.009), 0, cos(a) * (RZ + 0.009)])); }) : [])].map(put), 'metal');
    const lameL = (y, q, w) => { const N = lv(0, 7, 3), P = (i, up, o) => { const t = i / (N - 1), a = lerp(-w, w, t), k = up * (0.5 + 0.5 * max(0, sin(t * PI)) ** 0.45); return [sin(PI + a) * (0.15 + q + o), y + 0.006 * a * a + k, cos(PI + a) * (0.157 + q + o) - 0.004]; }; return skin(lv(0, [[0.019, 0.003], [-0.019, 0.0045], [-0.019, -0.0035]], [[0.019, 0.003], [-0.019, 0.0045]]).map(([up, o]) => Array.from({ length: N }, (_, i) => P(i, up, o))), false); };
    addM('neckGuard', lv(0, [lameL(0.79, 0, 1.28), lameL(0.763, 0.006, 1.16), lameL(0.737, 0.013, 1.02)], [lameL(0.785, 0, 1.2), lameL(0.745, 0.01, 1.05)]), 'leather');
    if (D < 2) { const st = [[0, 0.6385, 0.063], [0.045, 0.6485, 0.061], [0.088, 0.683, 0.054], [0.121, 0.735, 0.041], [0.139, 0.79, 0.024], [0.147, 0.835, 0.012]], both = [...st.slice(1).reverse().map(([x, y, z]) => [-x, y, z]), ...st]; addM('strap', bar(both, [[-0.009, -0.002], [0.009, -0.002], [0, 0.0035]], { up: (p) => [p[0], p[1] - 0.77, 0.02] }), 'leather'); }
    return;
  }
  const seg = 48, lobe = (a, y) => smoothstep(0.152, 0.13, y) * smoothstep(0.018, 0.04, y) * 0.006 * abs(sin(a * 8)), wall = (t, off, lob) => Array.from({ length: seg }, (_, i) => { const a = i / seg * TAU, y = 0.012 + sin(t) * (top - 0.012 + off), k = cos(t); return [sin(a) * k * (RX + off) + sin(a) * (lob ? lobe(a, y) : 0), y, cos(a) * k * (RZ + off) + cos(a) * (lob ? lobe(a, y) : 0)]; });
  const rimAt = (off) => wall(0, off).map(([x, , z]) => [x, -0.003, z]), shellM = grid([wall(1.5, 0, true), ...[1.32, 1.05, 0.78, 0.5, 0.26, 0.06].map((t) => wall(t, 0, true)), rimAt(0), rimAt(-0.016), wall(0.35, -0.016)].reverse()); shellM.t.push(...Array.from({ length: seg - 2 }, (_, i) => { const b = 9 * seg; return [b, b + i + 1, b + i + 2]; }));
  add('helm', cap.rot(tilt, 0, 0).at(...C), 'body', { mesh: flatten(put(out(shellM))), res: 1e-5, ao: 0.12, edge: 0.01, crease: 50 });
  const rib = (a) => bar(Array.from({ length: 9 }, (_, i) => { const t = lerp(0.02, 0.97, i / 8) * PI / 2; return [sin(a) * cos(t) * (RX + 0.0035), 0.012 + sin(t) * (top - 0.0085), cos(a) * cos(t) * (RZ + 0.0035)]; }), RIB, { up: (p) => p, size: (t) => 1.1 - 0.45 * t });
  const brow = ring(RX + 0.002, [[-0.004, -0.014], [0.001, -0.017], [0.0065, -0.0125], [0.0045, -0.007], [0.0045, 0.0085], [0.0065, 0.0125], [-0.004, 0.0165]], 36, RZ + 0.002);
  const finial = xf(turn([[0, -0.006], [0.028, -0.004], [0.03, 0.0005], [0.022, 0.0045], [0.0105, 0.0075], [0.0075, 0.0125], [0.0115, 0.0155], [0.0075, 0.019], [0.0135, 0.0255], [0.0165, 0.0335], [0.013, 0.0425], [0.006, 0.048], [0, 0.05]], 16), mv(0, top, 0));
  addM('helmMetal', [brow, finial, ...[1, 3, 5, 7].map((i) => rib(i * PI / 4))].map(put), 'metal');
  const badge = xf(plate(spline([[0, -0.018], [0.013, -0.012], [0.0165, 0], [0.01, 0.013], [0.0095, 0.021], [0.003, 0.016], [0.002, 0.033], [-0.008, 0.018], [-0.0155, 0.003], [-0.0125, -0.012]], 2, true), 0.0055, 0.0015), rX(-0.12), mv(0, 0.017, RZ + 0.0065));
  addM('helmRivets', [...Array.from({ length: 16 }, (_, i) => { const a = (i + 0.5) / 16 * TAU; return xf(rivet(0.0052, 0.0048, 5), aim([sin(a), 0, cos(a)], [sin(a) * (RX + 0.0055), 0.001, cos(a) * (RZ + 0.0055)])); }), badge].map(put), 'metal');
  const lame = (y, r, w) => bar(Array.from({ length: 13 }, (_, i) => { const a = lerp(-w, w, i / 12); return [sin(PI + a) * (0.15 + r), y + 0.006 * a * a, cos(PI + a) * (0.157 + r) - 0.004]; }), [[-0.019, -0.0035], [0.019, -0.0035], [0.019, 0.0025], [0.013, 0.0045], [-0.019, 0.0045]], { up: (p) => [p[0], -0.03, p[2]], size: (t) => 0.5 + 0.5 * max(0, sin(t * PI)) ** 0.45 });
  addM('neckGuard', [lame(0.79, 0, 1.28), lame(0.763, 0.006, 1.16), lame(0.737, 0.013, 1.02)], 'leather');
  const st = [[0, 0.6385, 0.063], [0.045, 0.6485, 0.061], [0.088, 0.683, 0.054], [0.121, 0.735, 0.041], [0.139, 0.79, 0.024], [0.147, 0.835, 0.012]], both = [...st.slice(1).reverse().map(([x, y, z]) => [-x, y, z]), ...st];
  addM('strap', bar(spline(both, 2), [[-0.0085, -0.0025], [0.0085, -0.0025], [0.0085, 0.0025], [-0.0085, 0.0025]], { up: (p) => [p[0], p[1] - 0.77, 0.02] }), 'leather');
  addM('strapBuckle', xf(bar(ngon(4, 0.015, 0.015, PI / 4).map(([x, y]) => [x, y, 0]), flatBar(0.0025, 0.0025, 0.4), { closed: true, up: [0, 0, 1] }), aim([0.93, 0.1, 0.42], [0.1245, 0.737, 0.044])), 'metal');
}

// ================= Tide helmet: a round diver's shell of four plates, bolted face ring, ear ports, lifting knob
function diverHelmet(add, addM) {
  const C = [0, 0.803, -0.008], RO = 0.176, OY = -0.021, OR = 0.121, zr = sqrt(RO * RO - OR * OR) + 0.002, put = (m) => xf(m, mv(...C));
  const seam = (d) => -0.0032 * (1 - smoothstep(0.0012, 0.0036, abs(d)));
  const cap = sphere(RO).displace((x, y, z) => seam(y - 0.02) + 0.0009 * fbm3(x * 16, y * 16, z * 16, 2, 3), 0.0045).keep(halfSpace([0, -1, 0], [0, -0.133, 0]), 0.003).cut(sphere(RO - 0.013), 0.001).cut(cylinder(OR, 0.4, 0.001).rot(PI / 2, 0, 0).at(0, OY, 0.23), 0.002);
  if (D) {
    const n = lv(0, 28, 18), q0 = Math.asin(OR / RO), flatten2 = ([x, y, z], f) => (y < f ? [x, f, z] : [x, y, z]);
    const wallL = (q, R, f = -0.133) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, t = (PI - q) / (PI - q0), k = sin(q) * RO, v = [sin(a) * k, cos(a) * k + OY * t ** 0.8, cos(q) * RO], l = hypot(...v); return flatten2(v.map((c) => c / l * R), f); });
    const outer = lv(0, [0, 0.16, 0.34, 0.54, 0.74, 0.9, 1], [0, 0.22, 0.5, 0.8, 1]).map((t) => wallL(lerp(q0, PI, t), RO)), inner = lv(0, [1.7, 0.03], [1.2]).map((d) => wallL(q0 + d, RO - 0.013, -0.12)), g = grid([...inner, ...outer]); for (let i = 1; i < n - 1; i++) g.t.push([0, i + 1, i]);
    addM('helm', put(orient(g)), 'body', { crease: 60, ao: 0.1 });
    const bez = xf(hoop(lv(0, [[OR - 0.006, -0.01], [OR - 0.004, 0.0095], [OR + 0.006, 0.0095], [OR + 0.018, 0]], [[OR - 0.007, 0.002], [OR + 0.018, 0.004]]), n), rX(PI / 2), mv(0, OY, zr)), nk = xf(hoop(lv(0, [[0.114, -0.0085], [0.1245, 0], [0.112, 0.0095]], [[0.12, -0.0085], [0.121, 0.0095]]), lv(0, 12, 9)), mv(0, -0.1345, 0));
    const fix = (m, axis) => { let v = 0; for (const [a, b, c] of m.t) { const A = m.p[a], u = m.p[b].map((k, i) => k - A[i]), w = m.p[c].map((k, i) => k - A[i]); v += (u[0] * w[1] - u[1] * w[0]) * axis[2] + (u[1] * w[2] - u[2] * w[1]) * axis[0]; } return v < 0 ? { p: m.p, t: m.t.map(([a, b, c]) => [a, c, b]) } : m; };
    const N = lv(0, 9, 6), arcL = (t) => lerp(0.75, PI + 0.8, t), comb = skin(lv(0, [[-0.0085, 0.001], [-0.0048, 0.0052], [0.0048, 0.0052], [0.0085, 0.001]], [[-0.0095, 0.0045], [0.0095, 0.0045]]).map(([x, h]) => Array.from({ length: N }, (_, i) => { const q = arcL(i / (N - 1)); return [x, sin(q) * (RO + h), cos(q) * (RO + h)]; })), false, [0, 0, 0]);
    const ports = [-1, 1].map((k) => xf(hoop(lv(0, [[0.0385, -0.002], [0.0335, 0.0085], [0.0165, 0.0045], [0, 0.0045]], [[0.0385, 0.001], [0, 0.009]]), lv(0, 10, 7)), rZ(k * -PI / 2), mv(k * (RO - 0.001), OY + 0.012, -0.012)));
    const knob = xf(hoop(lv(0, [[0.031, 0], [0.0085, 0.015], [0.0185, 0.035], [0.0105, 0.0515], [0, 0.0555]], [[0.013, 0], [0.019, 0.036], [0, 0.0555]]), lv(0, 7, 4)), mv(0, RO - 0.001, 0));
    addM('helmMetal', [fix(bez, [0, 0, 1]), ...(D < 2 ? [nk] : []), comb, ...ports, knob].map(put), 'metal', { paint: (x, y, z) => (D < 2 && abs(x) > RO - 0.001 && hypot(y - C[1] - OY - 0.012, z - C[2] + 0.012) < 0.0195 ? 1 : 0) });
    if (D < 2) addM('helmRivets', Array.from({ length: lv(12, 8, 0) }, (_, i) => { const a = (i + 0.5) / lv(12, 8, 0) * TAU; return put(xf(rivet(0.0058, 0.0052), mv(sin(a) * (OR + 0.0095), OY + cos(a) * (OR + 0.0095), zr + 0.0062))); }), 'metal'); return;
  }
  const seg = 34, q0 = Math.asin(OR / RO), eye = OY; // rows run from the rim of the face opening round to the back
  const wall = (q, R) => Array.from({ length: seg }, (_, i) => { const a = i / seg * TAU, t = (PI - q) / (PI - q0), r = sin(q) * R; return [sin(a) * r, max(-0.133, cos(a) * r + eye * max(0, t) ** 0.8), cos(q) * R]; });
  const onSphere = (row, R) => row.map(([x, y, z]) => { const l = hypot(x, y, z), f = R < RO ? -0.12 : -0.133, Y = y / l * R; if (Y > f && y > -0.1329) return [x / l * R, Y, z / l * R]; const k = min(1, sqrt(R * R - f * f) / (hypot(x, z) || 1)); return [x * k, f, z * k]; });
  const qs = [0, 0.09, 0.19, 0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 0.985].map((t) => lerp(q0, PI, t)), shellM = grid([...[2.35, 1.8, 1.3, 0.85, 0.4].map((d) => onSphere(wall(q0 + d, RO), RO - 0.013)), onSphere(wall(q0 + 0.03, RO), RO - 0.013), ...qs.map((q) => onSphere(wall(q, RO), RO))]), last = shellM.p.length - seg;
  for (let i = 1; i < seg - 1; i++) shellM.t.push([0, i + 1, i]);
  for (let i = 1; i < seg - 1; i++) shellM.t.push([last, last + i, last + i + 1]);
  add('helm', cap.at(...C), 'body', { mesh: flatten(put(orient(shellM))), res: 0.0004, ao: 0.1, edge: 0.012, crease: 50 });
  const bezel = xf(turn([[OR - 0.006, -0.012], [OR - 0.0065, 0.006], [OR - 0.003, 0.0105], [OR + 0.0035, 0.0105], [OR + 0.0045, 0.0085], [OR + 0.0145, 0.0065], [OR + 0.0185, 0.001], [OR + 0.017, -0.006], [OR - 0.006, -0.012]], 30), rX(PI / 2), mv(0, OY, zr));
  const neck = xf(turn([[0.104, -0.006], [0.117, -0.0085], [0.1235, -0.004], [0.1245, 0.004], [0.1195, 0.0085], [0.104, 0.0095], [0.104, -0.006]], 24), mv(0, -0.1345, 0));
  const arc = (t) => lerp(0.75, PI + 0.8, t), comb = bar(Array.from({ length: 13 }, (_, i) => { const q = arc(i / 12); return [0, sin(q) * (RO + 0.0015), cos(q) * (RO + 0.0015)]; }), RIB, { up: (p) => p });
  const ports = [-1, 1].map((s) => xf(turn([[0.035, -0.006], [0.0385, 0.001], [0.036, 0.0065], [0.03, 0.0085], [0.026, 0.0075], [0.0255, 0.0035], [0.0085, 0.0045], [0.008, 0.0085], [0, 0.0095]], 12), rZ(s * -PI / 2), mv(s * (RO - 0.001), OY + 0.012, -0.012)));
  const knob = xf(turn([[0, -0.005], [0.03, -0.0045], [0.0315, 0.0005], [0.022, 0.005], [0.0125, 0.0075], [0.009, 0.0125], [0.012, 0.016], [0.0095, 0.0205], [0.0155, 0.028], [0.0185, 0.037], [0.016, 0.0465], [0.009, 0.0535], [0, 0.0555]], 10, (a, j) => (j > 6 && j < 12 ? 0.0011 * cos(a * 5) : 0)), mv(0, RO - 0.001, 0));
  addM('helmMetal', [bezel, neck, comb, ...ports, knob].map(put), 'metal', { paint: (x, y, z) => { const r = hypot(y - C[1] - OY - 0.012, z - C[2] + 0.012); return abs(x) > RO - 0.003 && r < 0.0258 && r > 0.0083 ? 1 : 0; } });
  addM('helmRivets', [...Array.from({ length: 12 }, (_, i) => { const a = (i + 0.5) / 12 * TAU; return xf(rivet(0.0058, 0.0052, 6), mv(sin(a) * (OR + 0.0095), OY + cos(a) * (OR + 0.0095), zr + 0.0068)); }), ...Array.from({ length: 10 }, (_, i) => { const a = lerp(1, TAU - 1, i / 9); return xf(rivet(0.0045, 0.004, 5), aim([sin(a), 0.12, cos(a)], [sin(a) * RO * 0.982, 0.033, cos(a) * RO * 0.982])); }), ...[0.2, 0.35, 0.65, 0.85].map((t) => { const q = arc(t); return xf(rivet(0.004, 0.0032, 5), aim([0, sin(q), cos(q)], [0, sin(q) * (RO + 0.005), cos(q) * (RO + 0.005)])); })].map(put), 'metal');
}

// ================= optional gear
function gear(H, add, addM) {
  // scarf wound twice, knotted behind the left shoulder
  const loop = (R0, y, r, n) => sweep(Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU + 0.6; return [sin(a) * R0 * 1.04, y + 0.005 * sin(a * 2 + 1), cos(a) * R0 - 0.004]; }), { r, flat: 0.8, up: [0, 1, 0], per: 2 });
  const T = TAIL, tail = sweep([[T[0] - 0.015, T[1] + 0.004, T[2] + 0.004], [T[0] + 0.004, T[1] - 0.03, T[2] - 0.042], [T[0] + 0.002, T[1] - 0.09, T[2] - 0.062], [T[0] + 0.008, T[1] - 0.155, T[2] - 0.072], [T[0] + 0.004, T[1] - 0.195, T[2] - 0.083]], { r: [0.018, 0.024, 0.027, 0.031, 0.029], flat: 0.3, up: [0.1, 0.25, -1] });
  add('gear_scarf', smoothUnion(0.008, loop(0.099, 0.638, 0.0195, 14), loop(0.108, 0.624, 0.0185, 14), ellipsoid(0.021, 0.022, 0.018).at(T[0], T[1] + 0.003, T[2] - 0.008), tail).displace((x, y, z) => (y > 0.6 ? 0.0024 * sin(atan2(x, z) * 17 + y * 170) : 0.0016 * sin(x * 260 + y * 20) + (y < 0.44 ? 0.001 * sin(x * 700) : 0)), 0.003), 'cloth', { res: 0.0048, ao: 0.08, edge: 0.01, occlude: false, paint: (x, y) => (y < 0.462 && y > 0.45 ? 1 : 0) });
  // leather bedroll with metal bands across the back, no wider than the shoulders so its ends do not read as an arm
  const by = 0.47, bz = -0.178, short = (q) => [q[0] * 0.76, q[1], q[2]], spiral = [-1, 1].map((s) => bar(Array.from({ length: 26 }, (_, i) => { const a = i / 25 * TAU * 2.4, r = lerp(0.006, 0.037, i / 25); return [s * 0.1295 * 0.76, by + cos(a) * r, bz + sin(a) * r]; }), [[-0.0028, -0.0022], [0.0028, -0.0022], [0, 0.0026]], { up: [s, 0, 0] }));
  if (D) { addM('gear_roll', xf(turn(lv(0, [[0, -0.13], [0.0405, -0.128], [0.0425, -0.09], [0.0385, -0.07], [0.0432, -0.045], [0.0432, 0.045], [0.0385, 0.07], [0.0425, 0.09], [0.0405, 0.128], [0, 0.13]], [[0, -0.13], [0.041, -0.128], [0.0432, 0], [0.041, 0.128], [0, 0.13]]), lv(0, 9, 6)), rZ(PI / 2), short, mv(0, by, bz)), 'leather'); if (D < 2) addM('gear_rollStraps', [-0.053, 0.053].map((x) => xf(hoop([[0.0385, -0.0085], [0.0435, 0], [0.0385, 0.0085]], 9), rZ(PI / 2), mv(x, by, bz))), 'metal'); }
  else addM('gear_roll', [xf(turn([[0, -0.13], [0.036, -0.13], [0.0405, -0.126], [0.0425, -0.1], [0.041, -0.078], [0.0385, -0.07], [0.041, -0.062], [0.0435, -0.03], [0.0435, 0.03], [0.041, 0.062], [0.0385, 0.07], [0.041, 0.078], [0.0425, 0.1], [0.0405, 0.126], [0.036, 0.13], [0, 0.13]], 16, (a, j) => (j > 0 && j < 15 ? 0.0014 * sin(a * 3 + j) : 0)), rZ(PI / 2), short, mv(0, by, bz)), ...spiral], 'leather');
  if (!D) addM('gear_rollStraps', [-0.053, 0.053].map((x) => bar(Array.from({ length: 14 }, (_, i) => { const a = i / 14 * TAU; return [x, by + cos(a) * 0.0415, bz + sin(a) * 0.0415 + (sin(a) > 0.6 ? 0.006 : 0)]; }), [[-0.0075, -0.0024], [0.0075, -0.0024], [0.0065, 0.0024], [-0.0065, 0.0024]], { closed: true, up: (p) => [0, p[1] - by, p[2] - bz] })), 'metal');
  // chart case on a cross strap
  const tube = (m) => xf(m, stand([0.62, 0.78, -0.02], [0.01, 0.475, -0.168]));
  const sling = (n, rows) => skin(rows.map(([up, o]) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, p = onCoat(a, 0.515 + 0.06 * sin(a + 0.15), (H ? 0.0185 : 0.0135) + o); return [p[0], p[1] + up, p[2]]; })), true);
  if (D) { addM('gear_tube', [tube(turn([[0, -0.115], [0.0228, -0.115], [0.0228, 0.115], [0, 0.115]], lv(0, 8, 5))), sling(lv(0, 12, 8), lv(0, [[-0.0095, 0.001], [0, 0.003], [0.0095, 0.001]], [[-0.0095, 0.002], [0.0095, 0.002]]))], 'leather'); if (D < 2) addM('gear_tubeCaps', [-1, 1].map((k) => tube(turn(lv(0, [[0, k * 0.098], [0.0255, k * 0.098], [0.0255, k * 0.118], [0, k * 0.131]], [[0, k * 0.098], [0.026, k * 0.108], [0, k * 0.128]]), lv(0, 8, 5)))), 'metal'); }
  else addM('gear_tube', [tube(turn([[0, -0.115], [0.0225, -0.115], [0.0225, -0.04], [0.0232, -0.036], [0.0225, -0.032], [0.0225, 0.045], [0.0232, 0.049], [0.0225, 0.053], [0.0225, 0.115], [0, 0.115]], 14)), bar(Array.from({ length: 20 }, (_, i) => { const a = i / 20 * TAU; return onCoat(a, 0.515 + 0.06 * sin(a + 0.15), H ? 0.0185 : 0.0135); }), [[-0.0095, -0.0024], [0.0095, -0.0024], [0.0082, 0.0024], [-0.0082, 0.0024]], { closed: true, up: (p) => [p[0], 0, p[2]] })], 'leather');
  if (!D) addM('gear_tubeCaps', [-1, 1].map((s) => tube(turn([[0.0235, 0.098], [0.0255, 0.1], [0.0255, 0.118], [0.0215, 0.124], [0.0095, 0.1265], [0.0065, 0.132], [0, 0.133], [0, 0.098], [0.0235, 0.098]].map(([r, y]) => [r, s * y]), 14))), 'metal');
  // feather in the helmet band
  const P = PLUME, sp = spline(H ? [[0, 0, 0], [-0.012, 0.03, -0.02], [-0.018, 0.062, -0.058], [-0.016, 0.078, -0.105], [-0.01, 0.072, -0.15]] : [[-0.004, 0, 0], [-0.02, 0.026, -0.024], [-0.027, 0.05, -0.062], [-0.024, 0.06, -0.107], [-0.016, 0.052, -0.148]], lv(3, 2, 1)), width = (t) => 0.004 + 0.024 * max(0, sin(min(1, t * 1.05) * PI)) ** 0.7;
  const vane = [1, -1].map((s) => { const rows = sp.map((p, i) => { const t = i / (sp.length - 1), a = sp[max(0, i - 1)], b = sp[min(sp.length - 1, i + 1)], T2 = b.map((v, k) => v - a[k]), l = hypot(T2[1], T2[2]), n = [0, -T2[2] / l * s, T2[1] / l * s], w = width(t) * lv(0.86 + 0.14 * (i % 2), 0.95); return lv([[0.0025, 0, 0], [0.007, 0.6, -0.004], [0.001, 1, -0.012], [-0.0015, 0.6, -0.004], [-0.0025, 0, 0]], [[0.003, 0, 0], [0.002, 1, -0.012], [-0.003, 0, 0]]).map(([x, k, z]) => [p[0] + x, p[1] + n[1] * w * k, p[2] + n[2] * w * k + z]); }), g = grid(rows), W = rows[0].length, L = (rows.length - 1) * W; for (let i = 1; i < W - 1; i++) g.t.push([0, i + 1, i], [L, L + i, L + i + 1]); return out(g); });
  addM('gear_plume', xf(join(vane, D ? [] : bar(sp, ngon(5, 0.0032), { up: [1, 0, 0], size: (t) => 1 - 0.6 * t })), mv(...P)), 'cloth', { crease: 60 });
  if (!D) addM('gear_plumeSocket', xf(turn([[0, -0.018], [0.0055, -0.016], [0.0085, -0.004], [0.0065, 0.004], [0.0095, 0.008], [0.0075, 0.0115], [0, 0.0115]], 9), rZ(0.2), mv(P[0], P[1] - 0.003, P[2] + 0.002)), 'metal');
  add('gear_moustache', smoothUnion(0.004, ...[0, 1, 2].map((i) => sweep([[0.004, 0.7255 - i * 0.002, 0.129], [0.021, 0.7235 - i * 0.004, 0.1305], [0.042 + i * 0.002, 0.7145 - i * 0.005, 0.1185], [0.058 + i * 0.001, (H ? 0.7185 : 0.697) - i * 0.006, 0.102]], { r: [0.0062, 0.0085, 0.0065, 0.0022] }).mirrorX())).displace((x, y) => 0.0008 * sin(y * 900 + abs(x) * 260), 0.001), 'face', { res: 0.0023, ao: 0.05, edge: 0.005, occlude: false, paint: () => 1 });
  // riveted repair on the helmet
  const pn = H ? [0.6, 0.55, 0.6] : [0.42, 0.78, 0.36], pc = H ? [0.0985, 0.9345, 0.083] : [0.0772, 0.946, 0.0585], bent = (m) => xf(m, ([x, y, z]) => [x, y, z - (x * x + y * y) * 2.9], rZ(0.3), aim(pn, pc));
  if (D) addM('gear_patch', bent(cutout([[-0.027, -0.02], [0.025, -0.022], [0.027, 0], [0.024, 0.021], [-0.025, 0.019], [-0.027, 0]], 0.0035)), 'metal'); else addM('gear_patch', [bent(plate([[-0.027, -0.02], [0, -0.0215], [0.025, -0.022], [0.027, 0], [0.024, 0.021], [0, 0.0205], [-0.025, 0.019], [-0.027, 0]], 0.005, 0.0014)), ...[[-0.019, -0.0135], [0.018, -0.0145], [0.0175, 0.014], [-0.018, 0.0125]].map(([x, y]) => bent(xf(rivet(0.0042, 0.003, 6), mv(x, y, 0.0023))))], 'metal');
  // hanging on the left hip: a watch lantern for Hearth, a small bell for Tide
  const Q = CHARM, hang = mv(Q[0] + 0.022, Q[1] - 0.052, Q[2] - 0.008), eye = bar(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU; return [sin(a) * 0.0135, 0.0405 + cos(a) * 0.0135, 0]; }), ngon(5, 0.0022), { closed: true, up: [0, 0, 1] });
  const lantern = () => D ? [turn(lv(0, [[0, -0.034], [0.026, -0.031], [0.0195, -0.0225], [0.0195, 0.0105], [0.026, 0.016], [0.011, 0.0265], [0, 0.0275]], [[0, -0.034], [0.024, -0.026], [0.022, 0.014], [0, 0.0275]]), lv(0, 8, 5))] : [turn([[0, -0.034], [0.0245, -0.034], [0.026, -0.029], [0.021, -0.0245], [0.0195, -0.0243], [0.0195, 0.0123], [0.0212, 0.0125], [0.0265, 0.0145], [0.0245, 0.019], [0.012, 0.0265], [0.007, 0.0275], [0, 0.0275]], 12), ...Array.from({ length: 6 }, (_, i) => xf(bar([[0, -0.026, 0.0215], [0, 0.0145, 0.0215]], ngon(4, 0.0024), { up: [0, 0, 1] }), rY(i / 6 * TAU)))];
  const bell = () => D ? [turn(lv(0, [[0, -0.021], [0.0285, -0.0245], [0.019, 0.004], [0.0145, 0.018], [0, 0.0285]], [[0, -0.021], [0.0285, -0.0245], [0.016, 0.014], [0, 0.0285]]), lv(0, 8, 5))] : [turn([[0, -0.021], [0.021, -0.0235], [0.0265, -0.0265], [0.0285, -0.0235], [0.0225, -0.012], [0.019, 0.006], [0.016, 0.0165], [0.009, 0.0225], [0.0065, 0.0275], [0, 0.0285]], 14), turn([[0, -0.0375], [0.0058, -0.034], [0.0058, -0.0285], [0.0025, -0.0245], [0, -0.0245]], 7)];
  if (D < 2) addM('gear_charm', [...(H ? lantern() : bell()), ...(D > 1 ? [] : D ? [xf(bar(ngon(5, 0.0135).map(([x, y]) => [x, 0.0405 + y, 0]), ngon(3, 0.0028), { closed: true, up: [0, 0, 1] }))] : [eye])].map((m) => xf(m, hang)), 'metal', { paint: H ? (x, y, z) => { const r = hypot(x - Q[0] - 0.022, z - Q[2] + 0.008); return r < 0.0203 && y > Q[1] - 0.0767 && y < Q[1] - 0.0393 ? 1 : 0; } : undefined });
}

for (const court of ['hearth', 'tide']) {
  await bake({ out: 'pawn', name: `pawn-${court}`, parts: build(court), meta: { arm: { SR, SL, ER, EL, WR, WL, GR, GL, POLE_R, POLE_L, UP, FORE }, eye: EYE, eyeR: RE, neck: NECK, torso: TOR, mouth: MOUTH, tail: TAIL, plume: PLUME, charm: CHARM } });
  if (!process.argv.some((a) => a.startsWith('--__'))) finish(`pawn-${court}`);
}
