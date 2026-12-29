// Knight: a horse's chest, arched neck and head rising from a turned base. Sculpted as one continuous body;
// src/pieces/knight.js skins it to a small skeleton, so every part here sits on the 'body' pivot in piece space.
// The head is modelled in its own frame: poll at the origin, +z down the face to the muzzle, +y up out of the forehead.
import { ellipsoid, sphere, roundCone, box, torus, cylinder, capsule, lathe, extrude, sweep, smoothUnion, union, spline, shape, smoothstep, clamp, lerp, gouges, fbm3, noise3, rng, bake } from '../sculpt/index.mjs';
import { smax } from '../sculpt/sdf.mjs';
import { rmSync } from 'node:fs';

const { sin, cos, abs, sqrt, hypot, PI, max, min, atan2 } = Math;
// Shared with src/pieces/knight.js: keep in step.
export const POLL = [0, 1.235, 0.085], PITCH = 0.76;
const S = sin(PITCH), C = cos(PITCH);
const toHead = (y, z) => { const Y = y - POLL[1], Z = z - POLL[2]; return [C * Y + S * Z, -S * Y + C * Z]; }; // piece -> head (y, z)
const fromHead = (p) => [p[0], POLL[1] + C * p[1] - S * p[2], POLL[2] + S * p[1] + C * p[2]];
const onHead = (s) => s.rot(PITCH, 0, 0).at(...POLL);

/** 1D curve through [t, value] knots. */
const curve = (knots) => { const N = 96, a = knots[0][0], b = knots[knots.length - 1][0], v = new Float64Array(N + 1); for (let i = 0; i <= N; i++) { const t = a + (b - a) * i / N; let k = 0; while (k < knots.length - 2 && t > knots[k + 1][0]) k++; const g = (q) => knots[clamp(q, 0, knots.length - 1)], p1 = g(k), p2 = g(k + 1), p0 = g(k - 1), p3 = g(k + 2), h = p2[0] - p1[0], u = (t - p1[0]) / h, m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * h, m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * h; v[i] = (2 * u ** 3 - 3 * u * u + 1) * p1[1] + (u ** 3 - 2 * u * u + u) * m1 + (-2 * u ** 3 + 3 * u * u) * p2[1] + (u ** 3 - u * u) * m2; } return (t) => { const q = clamp((t - a) / (b - a)) * N, i = min(N - 1, q | 0); return v[i] + (v[i + 1] - v[i]) * (q - i); }; };
/** Superellipse distance: half widths a, b, exponent n. */
const superE = (x, y, a, b, n) => { const u = abs(x) / a, v = abs(y) / b, k = (u ** n + v ** n) ** (1 / n); if (k < 1e-4) return -min(a, b); const q = k ** (1 - n), gx = q * u ** (n - 1) / a, gy = q * v ** (n - 1) / b, g = hypot(gx, gy); return (k - 1) / max(g, 1e-3) * (k < 1 ? max(k, 0.35) : 1); };

// ---------------------------------------------------------------- structured meshes for repeated and turned detail
/** rows x cols grid closed around the columns. fn(row, col) -> point; rows run upwards, columns anticlockwise from above. */
const grid = (rows, cols, fn) => { const p = [], idx = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) p.push(...fn(r, c)); for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) { const a = r * cols + c, b = r * cols + (c + 1) % cols; idx.push(a, b, b + cols, a, b + cols, a + cols); } return { p: Float64Array.from(p), idx: Uint32Array.from(idx) }; };
/** Close a grid into a tube by joining its last row back to its first (the hidden back of a shell). */
const closed = (g, cols) => { const rows = g.p.length / 3 / cols, t = []; for (let c = 0; c < cols; c++) { const a = (rows - 1) * cols + c, b = (rows - 1) * cols + (c + 1) % cols, d = (c + 1) % cols; t.push(a, b, d, a, d, c); } return { p: g.p, idx: Uint32Array.from([...g.idx, ...t]) }; };
const join = (...ms) => { const p = [], idx = []; for (const m of ms.flat()) { const o = p.length / 3; p.push(...m.p); idx.push(...Array.from(m.idx, (v) => v + o)); } return { p: Float64Array.from(p), idx: Uint32Array.from(idx) }; };
const frame = (n) => { const u = abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], a = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]], l = hypot(...a), e = a.map((v) => v / l); return [e, [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]]]; };
/** Turned button on a surface: prof is [[radius, height], ...] from the rim inwards, ending at the centre point. */
const button = ({ p, n }, prof, seg = 8) => { const [e, g] = frame(n), P = [], idx = []; prof.forEach(([r, h], i) => { if (i === prof.length - 1) { P.push(...p.map((v, k) => v + n[k] * h)); return; } for (let c = 0; c < seg; c++) { const a = c / seg * 2 * PI; P.push(...p.map((v, k) => v + n[k] * h + (e[k] * cos(a) + g[k] * sin(a)) * r)); } }); const R = prof.length - 1; for (let i = 0; i < R; i++) for (let c = 0; c < seg; c++) { const a = i * seg + c, b = i * seg + (c + 1) % seg; if (i === R - 1) idx.push(a, b, R * seg); else idx.push(a, b, b + seg, a, b + seg, a + seg); } return { p: Float64Array.from(P), idx: Uint32Array.from(idx) }; };
/** Flat-faced stud: outline [[u, v], ...] in the surface plane, rising to a point. up: which way v runs. */
const facet = (p, n, outline, h, back = 0.003) => { const [, ] = [0], u = [n[2], 0, -n[0]], l = hypot(...u), e = u.map((v) => v / l), g = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]], P = [], idx = [], m = outline.length; for (const d of [-back, h * 0.35]) for (const [a, b] of outline) { const k = d < 0 ? 1 : 0.9; P.push(...p.map((v, q) => v + e[q] * a * k + g[q] * b * k + n[q] * d)); } P.push(...p.map((v, q) => v + n[q] * h)); for (let i = 0; i < m; i++) { const j = (i + 1) % m; idx.push(i, j, j + m, i, j + m, i + m, i + m, j + m, 2 * m); } return { p: Float64Array.from(P), idx: Uint32Array.from(idx) }; };
const DOME = (r, h) => [[r, -0.002], [r, h * 0.3], [r * 0.72, h * 0.78], [0, h]];

// ---------------------------------------------------------------- neck and chest: sections along an arched spine
// y, z, half width, throat reach, crest reach, tilt of the section. Sections never cross inside the form.
const spineK = spline([[0.16, -0.01, 0.232, 0.235, 0.25, 0], [0.32, -0.012, 0.236, 0.252, 0.25, 0], [0.46, -0.03, 0.214, 0.246, 0.24, 0], [0.6, -0.066, 0.172, 0.222, 0.214, 0], [0.74, -0.104, 0.138, 0.19, 0.186, 0.05], [0.87, -0.124, 0.117, 0.16, 0.166, 0.18], [0.99, -0.116, 0.102, 0.13, 0.15, 0.36], [1.1, -0.068, 0.088, 0.106, 0.128, 0.58], [1.19, 0.015, 0.07, 0.088, 0.09, 0.8]], 8);
const NK = spineK.length - 1, side = (q, y, z) => (y - q[0]) * cos(q[5]) + (z - q[1]) * sin(q[5]);
const rowAt = (t) => { const v = clamp(t) * NK, i = min(NK - 1, v | 0), u = v - i; return spineK[i].map((q, k) => lerp(q, spineK[i + 1][k], u)); };
function onSpine(y, z) { // the section through a point: [t, signed offset (+ to the throat), w, f, b, overshoot]
  let lo = 0, hi = NK; while (hi - lo > 1) { const m = (lo + hi) >> 1; side(spineK[m], y, z) > 0 ? (lo = m) : (hi = m); }
  const g0 = side(spineK[lo], y, z), g1 = side(spineK[lo + 1], y, z), u = clamp(g0 / (g0 - g1 || 1)), q = rowAt((lo + u) / NK), o = side(q, y, z);
  return [(lo + u) / NK, -(y - q[0]) * sin(q[5]) + (z - q[1]) * cos(q[5]), q[2], q[3], q[4], abs(o) > 1e-4 ? o : 0];
}
/** Point on the neck surface. a: angle from the crest (0) over the side (PI/2) to the throat (PI). off: distance out. */
function neckAt(t, a, off = 0) { const q = rowAt(t), d = -cos(a) * ((cos(a) > 0 ? q[4] : q[3]) + off); return [sin(a) * (q[2] + off), q[0] - d * sin(q[5]), q[1] + d * cos(q[5])]; }
const neckLoft = shape((x, y, z) => { const [t, off, w, f, b, along] = onSpine(y, z), d = superE(x, off, w * (off < 0 ? 1 - 0.34 * smoothstep(0, 1, -off / b) * smoothstep(0.2, 0.5, t) : 1 - 0.16 * smoothstep(0.2, 1, off / f) * smoothstep(0.3, 0.5, t)), off > 0 ? f : b, 2.2); return along ? hypot(max(d, 0), along) + min(d, 0) * 0.5 : d * 0.94; }, [-0.26, 0.1, -0.33, 0.26, 1.3, 0.28]);

// muscles: long overlapping straps under the skin, with the jugular groove left between them
const muscle = (pts, r, flat = 0.5, up = [1, 0, 0]) => sweep(pts, { r, flat, up, per: 6 });
const muscles = smoothUnion(0.016,
  muscle([neckAt(0.95, 1.75, -0.018), neckAt(0.8, 1.92, -0.012), neckAt(0.62, 1.98, -0.01), neckAt(0.46, 1.9, -0.012), neckAt(0.3, 1.72, -0.012)], [0.026, 0.038, 0.05, 0.06, 0.056], 0.5), // brachiocephalic
  muscle([neckAt(0.93, 2.5, -0.014), neckAt(0.74, 2.62, -0.008), neckAt(0.52, 2.62, -0.01), neckAt(0.36, 2.7, -0.012)], [0.016, 0.024, 0.03, 0.03], 0.7), // sternocephalic
  muscle([neckAt(0.97, 0.98, -0.014), neckAt(0.82, 0.95, -0.01), neckAt(0.64, 1.0, -0.01), neckAt(0.48, 1.06, -0.014)], [0.026, 0.044, 0.056, 0.052], 0.42), // splenius
  muscle([neckAt(0.56, 0.42, -0.014), neckAt(0.45, 0.7, -0.01), neckAt(0.33, 1.05, -0.012)], [0.028, 0.046, 0.05], 0.5), // trapezius
);
const chest = smoothUnion(0.05,
  ellipsoid(0.105, 0.15, 0.06).rot(-0.18, 0.42, -0.1).at(0.094, 0.45, 0.158),      // pectoral
  ellipsoid(0.06, 0.12, 0.085).rot(0.1, 0, 0.12).at(0.178, 0.44, 0.075),          // point of shoulder
);
const crestRidge = sweep([1, 0.9, 0.76, 0.62, 0.48].map((t) => neckAt(t, 0, -0.012)), { r: [0.02, 0.028, 0.034, 0.036, 0.03] });

// ---------------------------------------------------------------- head, in its own frame
const top = curve([[-0.06, -0.05], [-0.02, -0.004], [0.04, 0.022], [0.11, 0.035], [0.18, 0.031], [0.26, 0.015], [0.34, 0.004], [0.42, 0.002], [0.47, -0.004], [0.503, -0.02], [0.53, -0.05]]);
const bot = curve([[-0.06, -0.11], [0.06, -0.125], [0.18, -0.112], [0.3, -0.094], [0.4, -0.088], [0.47, -0.088], [0.53, -0.068]]);
const wid = curve([[-0.06, 0.045], [0.0, 0.062], [0.07, 0.078], [0.13, 0.09], [0.18, 0.088], [0.23, 0.074], [0.29, 0.058], [0.35, 0.05], [0.41, 0.05], [0.46, 0.053], [0.5, 0.047], [0.535, 0.03]]);
const skull = shape((x, y, z) => { const q = clamp(z, -0.06, 0.532), t = top(q), b = bot(q), h = (t - b) / 2, c = (t + b) / 2 - 0.01, dy = y - c, up = dy > 0, w = wid(q) * (up ? 1 : 1 - 0.3 * clamp(-dy / h)), d = superE(x, dy, w, up ? h + 0.01 : max(h - 0.01, 0.006), up ? 2.7 : 2.2), e = z - q; return e ? hypot(max(d + 0.01, 0), e) - 0.01 : d; }, [-0.1, -0.13, -0.075, 0.1, 0.045, 0.55]);
const mandible = smoothUnion(0.028,
  sweep([[0.05, -0.1, 0.005], [0.054, -0.158, 0.035], [0.054, -0.182, 0.1], [0.046, -0.163, 0.18], [0.034, -0.134, 0.27], [0.024, -0.122, 0.36], [0.017, -0.122, 0.43]], { r: [0.024, 0.026, 0.028, 0.025, 0.022, 0.021, 0.02] }),
  ellipsoid(0.03, 0.074, 0.088).rot(0.12, 0.08, 0).at(0.058, -0.112, 0.095), // masseter, the big round cheek
).mirrorX();
const EYE = [0.064, -0.014, 0.168], EYE_R = 0.0265;
const NOSTRIL = [0.041, -0.036, 0.482];
const facialCrest = sweep([[0.078, -0.052, 0.17], [0.072, -0.058, 0.215], [0.058, -0.058, 0.275], [0.049, -0.056, 0.33]], { r: [0.014, 0.0135, 0.011, 0.007] }).mirrorX();
const nasalBones = sweep([[0.021, 0.022, 0.2], [0.018, 0.004, 0.29], [0.013, -0.001, 0.38], [0.008, -0.004, 0.44]], { r: [0.014, 0.012, 0.011, 0.007] }).mirrorX();
const orbit = smoothUnion(0.012, sweep([[0.062, 0.002, 0.112], [0.0675, 0.0145, 0.14], [0.069, 0.0165, 0.168], [0.064, 0.009, 0.206]], { r: [0.004, 0.0125, 0.0125, 0.003] }), sweep([[0.071, -0.036, 0.138], [0.073, -0.0425, 0.166], [0.067, -0.037, 0.2]], { r: [0.003, 0.008, 0.002] })).mirrorX();
const mouthY = (z) => lerp(-0.094, -0.0885, clamp((z - 0.38) / 0.14)) + 0.004 * sin((z - 0.38) * 30); // lip line in the head frame
const lips = smoothUnion(0.016,
  ellipsoid(0.042, 0.037, 0.044).at(0, -0.049, 0.484),                                            // upper lip
  ellipsoid(0.036, 0.0185, 0.046).at(0, -0.112, 0.479), ellipsoid(0.027, 0.023, 0.034).at(0, -0.129, 0.45), // lower lip, chin
);
const nostrilRim = sweep([[0.03, -0.018, 0.47], [0.0415, -0.012, 0.488], [0.0435, -0.026, 0.508], [0.0385, -0.047, 0.509], [0.0405, -0.056, 0.49], [0.047, -0.049, 0.472]], { r: [0.007, 0.0105, 0.0095, 0.009, 0.0085, 0.005] }).mirrorX();
const nostrilHole = smoothUnion(0.006, ellipsoid(0.0165, 0.0165, 0.0135).rot(0.2, 0.55, 0).at(0.0455, -0.034, 0.4915), sweep([[0.05, -0.03, 0.487], [0.05, -0.019, 0.477], [0.047, -0.014, 0.464]], { r: [0.009, 0.006, 0.002] })).mirrorX();
const mouthGap = shape((x, y, z) => { const e = 0.004 + 0.002 * smoothstep(0.42, 0.5, z), inside = 0.018 * (1 - smoothstep(0.018, 0.03, abs(x))) * (1 - smoothstep(0.47, 0.5, z)); return max(abs(y - mouthY(z)) - e - inside * 0.35, 0.392 - z + abs(x) * 0.1) * 0.8; }, [-0.08, -0.12, 0.38, 0.08, -0.07, 0.56]);
const wrinkle = (pts, r) => sweep(pts, { r }).mirrorX();

let head = smoothUnion(0.03, skull, mandible, ellipsoid(0.042, 0.03, 0.12).at(0, -0.108, 0.24))
  .add(facialCrest, 0.018).add(nasalBones, 0.014)
  .cut(ellipsoid(0.018, 0.018, 0.034).rot(0.1, 0.1, 0).at(0.08, 0.036, 0.096).mirrorX(), 0.026)     // hollow above the eye
  .cut(ellipsoid(0.02, 0.022, 0.07).rot(0.02, -0.16, 0).at(0.079, -0.09, 0.285).mirrorX(), 0.03)   // hollow cheek below the crest
  .cut(ellipsoid(0.013, 0.012, 0.075).rot(-0.02, -0.13, 0).at(0.062, -0.022, 0.31).mirrorX(), 0.03) // groove beside the nasal bone
  .add(lips, 0.02)
  .cut(ellipsoid(0.028, 0.0265, 0.033).at(0.087, EYE[1], EYE[2]).mirrorX(), 0.014)
  .add(orbit, 0.02);
const eyeball = ellipsoid(EYE_R, EYE_R, EYE_R).at(...EYE);
// lids: a rim around the ball, opened by an almond slit that drops towards the nose
const almondAt = shape((x, y, z) => almondF(x, y, z), [0, -0.1, 0.1, 0.16, 0.06, 0.24]);
function almondF(x, y, z) { const u = z - EYE[2], v = y - EYE[1]; return almond2(u, v); }
const almondPoly = spline([[-0.0235, -0.001], [-0.013, 0.0118], [0.003, 0.0145], [0.0175, 0.007], [0.0255, -0.006], [0.0125, -0.0118], [-0.007, -0.0122]], 5, true), almondSh = extrude(almondPoly, 10, 0.0001);
function almond2(u, v) { return almondSh.f(u, v, 0); }
const lids = sphere(EYE_R + 0.0062).at(...EYE).cut(almondAt, 0.003);
head = head.add(lids.mirrorX(), 0.011)
  .add(nostrilRim, 0.012).cut(nostrilHole, 0.005)
  .cut(mouthGap, 0.009)
  .cut(wrinkle([[0.052, -0.088, 0.372], [0.049, -0.077, 0.362], [0.045, -0.066, 0.36]], [0.0022, 0.0028, 0.001]), 0.006)
  .cut(wrinkle([[0.058, 0.0, 0.445], [0.053, -0.02, 0.44], [0.052, -0.045, 0.438]], [0.001, 0.0024, 0.001]), 0.007)
  .cut(wrinkle([[0.069, 0.0245, 0.126], [0.0765, 0.0275, 0.15], [0.0755, 0.026, 0.18]], [0.001, 0.0022, 0.001]), 0.006);

// ears: cupped leaves, separate from the head so they can turn
const ear = (() => { // own frame: root at the origin, tip up, opening towards +z
  const out = shape((x, y, z) => { const t = clamp(y / 0.178), w = 0.0345 * max(0, sin(PI * (0.2 + 0.8 * t ** 1.05))) ** 0.75 * (1 - 0.55 * t ** 7) + 0.0018, d = (0.022 * (1 - 0.6 * t) + 0.002) * (1 - 0.7 * t ** 6), cx = 0.012 * sin(t * 2.6), cz = -0.013 * sin(t * PI) , e = y - clamp(y, 0, 0.176); return hypot(max(superE(x + cx * 0.5 - 0.01 * t * t, z - cz, w, d, 2) + 0.002, 0), e) - 0.002; }, [-0.05, -0.01, -0.05, 0.05, 0.185, 0.04]);
  const cup = shape((x, y, z) => { const t = clamp((y - 0.022) / 0.142), w = 0.0235 * max(0, sin(PI * (0.1 + 0.88 * t))) ** 0.7 + 0.0004, cz = 0.0145 - 0.02 * sin(t * PI * 0.92); return max(superE(x - 0.002 - 0.004 * t, z - cz - 0.008, w, 0.0215, 2), 0.02 - y, y - 0.166); }, [-0.04, 0.02, -0.04, 0.04, 0.168, 0.05]);
  return out.cut(cup, 0.005);
})();
const earAt = (s) => s.rot(-0.05, 0.42, -0.2).at(0.047, 1.236, 0.052);
const earR = earAt(ear), earL = earR.scale(1, 1, 1).mirrorX().keep(box(0.4, 3, 2, 0.0001).at(-0.2, 1, 0), 0), ears = earAt(ear).mirrorX();

const carve = (amp) => (x, y, z) => amp * (gouges(x, y, z, 15, 3) - 0.4);
const headP = onHead(head);
const veins = smoothUnion(0.004, ...[[[0.058, -0.075, 0.25], [0.055, -0.088, 0.215], [0.066, -0.098, 0.185], [0.076, -0.108, 0.15]], [[0.055, -0.088, 0.215], [0.053, -0.105, 0.235], [0.047, -0.12, 0.25]]].map((p) => sweep(p, { r: [0.002, 0.0032, 0.0022] }))).mirrorX();
const horseSmooth = smoothUnion(0.045, neckLoft.add(muscles.mirrorX(), 0.02).add(chest.mirrorX(), 0.06).add(crestRidge, 0.04), headP)
  .cut(sweep([[0, 0.62, 0.17], [0, 0.5, 0.232], [0, 0.4, 0.262]], { r: [0.003, 0.009, 0.01] }), 0.035)   // breastbone groove
  .add(onHead(veins), 0.006);
const horse = horseSmooth.displace((x, y, z) => { const [hy, hz] = toHead(y, z), face = smoothstep(0.0, 0.12, hz); return lerp(0.0021, 0.0007, face) * (gouges(x, y, z, lerp(13, 24, face), 3) - 0.4); }, 0.0025);

// ---------------------------------------------------------------- mane
/** A lock with chisel-cut strands running along it. w: half widths, th: thickness ratio, up: thin axis. */
function lock(pts, w, { th = 0.5, up = [1, 0, 0], strands = 3, depth = 0.16, seed = 0 } = {}) {
  const P = spline(pts, 6), n = P.length, L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + hypot(...P[i].map((v, k) => v - P[i - 1][k])));
  const wd = (t) => { const u = t * (w.length - 1), i = min(w.length - 2, u | 0); return lerp(w[i], w[i + 1], smoothstep(0, 1, u - i) * 0.5 + (u - i) * 0.5); }, seg = [], ups = Array.isArray(up[0]) ? spline(up, 6) : null;
  for (let i = 0; i < n - 1; i++) { const a = P[i], e = P[i + 1].map((v, k) => v - a[k]), l = hypot(...e), t = e.map((v) => v / l), U = ups ? ups[min(ups.length - 1, Math.round(i / (n - 2) * (ups.length - 1)))] : up, d = U[0] * t[0] + U[1] * t[1] + U[2] * t[2]; let u = U.map((v, k) => v - t[k] * d); const ul = hypot(...u) || 1; u = u.map((v) => v / ul); seg.push({ a, e, l2: l * l, u, s: [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]] }); }
  const W = max(...w), b = [0, 1, 2].map((k) => min(...P.map((p) => p[k])) - W).concat([0, 1, 2].map((k) => max(...P.map((p) => p[k])) + W));
  return shape((x, y, z) => {
    let d = 1e9, bi = 0, bt = 0; for (let i = 0; i < n - 1; i++) { const s = seg[i], px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2], t = clamp((px * s.e[0] + py * s.e[1] + pz * s.e[2]) / s.l2), q = (px - s.e[0] * t) ** 2 + (py - s.e[1] * t) ** 2 + (pz - s.e[2] * t) ** 2; if (q < d) { d = q; bi = i; bt = t; } }
    const s = seg[bi], nb = seg[clamp(bt > 0.5 ? bi + 1 : bi - 1, 0, n - 2)], m = abs(bt - 0.5), g = lerp(L[bi], L[bi + 1], bt) / L[n - 1], W = wd(g), px = x - s.a[0] - s.e[0] * bt, py = y - s.a[1] - s.e[1] * bt, pz = z - s.a[2] - s.e[2] * bt, dt = (A, B) => px * lerp(A[0], B[0], m) + py * lerp(A[1], B[1], m) + pz * lerp(A[2], B[2], m);
    const v = dt(s.u, nb.u), h = dt(s.s, nb.s), rest = sqrt(max(0, d - v * v - h * h)), hh = hypot(h, rest), T = W * th, k0 = hypot(hh / W, v / T), k1 = hypot(hh / (W * W), v / (T * T)); if (k1 < 1e-9) return -T;
    const q = clamp(h / W, -1, 1), cut = depth * W * (0.5 - 0.5 * cos((q + 0.12 * sin(g * 5 + seed)) * PI * strands + seed)) * smoothstep(0, 0.12, g) * (1 - smoothstep(0.85, 1, g));
    return k0 * (k0 - 1) / k1 + cut;
  }, b);
}
const nudge = (p, dx = 0, dy = 0, dz = 0) => [p[0] + dx, p[1] + dy, p[2] + dz];

// Hearth: heavy flame-like locks that pour down from the crest and lie over one side of the neck.
function hearthMane() {
  const r = rng(41), L = [];
  const row = (n, t0, t1, len, lift, w0, reach) => { for (let i = 0; i < n; i++) {
    const u = i / (n - 1), t = lerp(t0, t1, u) + (r() - 0.5) * 0.02, l = min(len * (0.85 + r() * 0.3), t - 0.2), w = w0 * (0.88 + r() * 0.28), wave = 0.1 + r() * 0.16, o = lift + r() * 0.008, R = reach * (0.85 + r() * 0.3);
    const a = [-0.35, -0.02, 0.32 + wave, 0.72, 1.0 + wave, 1.02, 1.22 + wave], dn = [-0.01, 0.03, 0.16, 0.36, 0.58, 0.8, 1.0], up = [-0.012, 0.016, 0.017, 0.012, 0.018, 0.024, 0.036 + r() * 0.01];
    const pts = a.map((q, j) => neckAt(clamp(t - dn[j] * l, 0.16, 1), j < 2 ? q : q * R, o + up[j])), ups = pts.map((p, j) => { const q = a[j] * (j < 2 ? 1 : R); return [sin(q), 0.25, -cos(q)]; });
    L.push(lock(pts, [w * 0.5, w * 0.9, w * 1.12, w * 1.05, w * 0.9, w * 0.62, 0.003], { th: 0.52, up: ups, strands: 3 + (i % 2), depth: 0.2, seed: i * 2.1 }));
  } };
  row(14, 0.985, 0.5, 0.4, 0.002, 0.036, 1.25); row(13, 0.99, 0.55, 0.3, 0.018, 0.031, 0.85); row(11, 0.975, 0.52, 0.24, 0.01, 0.027, -0.36);
  // the forelock gathers into one main tip and two shorter ones, like hair combed by hand
  const fore = [[-0.024, 0.74, -0.014], [-0.014, 1.0, 0.008], [-0.003, 1.2, 0.0165], [0.008, 1.1, 0.021], [0.018, 0.95, 0.029], [0.028, 0.7, 0.05], [0.004, 0.62, 0.002]].map(([x, l, end], i) => { const o = i === 6 ? 0.007 : (i % 2) * 0.004, X = (t) => lerp(x, end, smoothstep(0.15, 1, t)) + 0.006 * sin(t * 5.2 + i * 0.35), up = [0.036, 0.0505, 0.051, 0.0455, 0.0425, 0.0425]; return lock([[x * 0.6, -0.006, -0.045], ...[0, 0.24, 0.48, 0.72, 0.9, 1].map((t, j) => [X(t), up[j] + o * (1 - t), 0.2 * l * t])].map(fromHead), [0.01, 0.0135, 0.015, 0.014, 0.0115, 0.0075, 0.0016], { th: 0.62, up: [0, C, S], strands: 2, depth: 0.24, seed: i * 1.7 }); });
  return smoothUnion(0.005, ...L, ...fore);
}
// Tide: a clipped crest carved as a run of breaking waves, each one curling over the back of the next.
function tideMane() {
  const L = [], n = 9, fin = sweep(Array.from({ length: 9 }, (_, i) => neckAt(lerp(1, 0.42, i / 8), 0, 0.012)), { r: [0.02, 0.042, 0.05, 0.05, 0.048, 0.045, 0.04, 0.034, 0.02], flat: 0.42, up: [1, 0, 0] });
  for (let i = 0; i < n; i++) { const u = i / (n - 1), t = lerp(1.0, 0.47, u), h = lerp(0.1, 0.125, sin(PI * min(1, u * 0.8 + 0.12))) * lerp(1, 0.72, u), k = i % 2 ? 1 : -1;
    const q = (dt, out, x) => { const p = neckAt(clamp(t + dt, 0, 1), 0, out); return [x, p[1], p[2]]; };
    L.push(lock([q(0.03, -0.03, 0), q(0.022, 0.012, k * 0.004), q(0.012, h * 0.55, k * 0.007), q(-0.012, h * 0.9, k * 0.009), q(-0.05, h * 1.02, k * 0.01), q(-0.085, h * 0.92, k * 0.01), q(-0.1, h * 0.72, k * 0.01)], [0.036, 0.047, 0.05, 0.043, 0.031, 0.016, 0.002], { th: 0.52, up: [1, 0, 0], strands: 3, depth: 0.17, seed: i }));
    for (const s of [1, -1]) L.push(lock([neckAt(clamp(t + 0.035, 0, 1), 0.08 * s, 0.0), neckAt(clamp(t + 0.004, 0, 1), 0.4 * s, 0.004), neckAt(t - 0.05, 0.6 * s, 0.007), neckAt(t - 0.1, 0.62 * s, 0.016)], [0.024, 0.031, 0.021, 0.002], { th: 0.5, up: [s, 0.2, -0.6], strands: 2, depth: 0.2, seed: i }));
  }
  L.push(...[[0, 0], [0.017, 1], [-0.017, 2]].map(([x, i]) => lock([[x, -0.01, 0.035], [x, 0.045, 0.03], [x * 1.2, 0.085, 0.0], [x * 1.4, 0.1, -0.045], [x * 1.5, 0.084, -0.095 - i * 0.01]].map(fromHead), [0.018, 0.022, 0.02, 0.014, 0.002], { th: 0.6, up: [1, 0, 0], strands: 3, seed: i })));
  return smoothUnion(0.005, fin, ...L);
}

// ---------------------------------------------------------------- tack: straps that follow the carved surface
const body = horseSmooth.f;
const skinHead = (x, hy, hz) => { const [, y, z] = fromHead([0, hy, hz]); return body(x, y, z); };
/** Leather section: [across -1..1, height]. Raised edges with a stitched channel between them. */
const LEATHER = [[-1, -0.003], [-1, 0.0032], [-0.8, 0.0056], [-0.52, 0.0044], [0.52, 0.0044], [0.8, 0.0056], [1, 0.0032], [1, -0.003]];
const strip = (n, closed, fn) => { const p = [], idx = [], m = LEATHER.length; for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) p.push(...fn(i, LEATHER[k][0], LEATHER[k][1])); for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < m; k++) { const a = i * m, b = ((i + 1) % n) * m, k1 = (k + 1) % m; idx.push(a + k, b + k, b + k1, a + k, b + k1, a + k1); } return { p, idx }; };
/** Strap round the head in a plane: centre c and first axis u in the head's (y, z), second axis x. Pulled tight over hollows. */
function band(c, u, half, n, from = -PI, to = PI) {
  const l = hypot(...u), U = u.map((v) => v / l), V = [-U[1], U[0]], closed = to - from > 6.2, R = [-1, 0, 1].map((k) => { const q = Array.from({ length: n }, (_, i) => { const a = from + (to - from) * i / (closed ? n : n - 1), O = [c[0] + V[0] * k * half, c[1] + V[1] * k * half]; let d = 0.2; for (let j = 0; j < 70; j++) { const v = skinHead(sin(a) * d, O[0] + U[0] * cos(a) * d, O[1] + U[1] * cos(a) * d); if (v < 2e-5 || d < 0.03) break; d -= min(v, 0.05) * 0.7; } return d; }); for (let j = 0; j < 60; j++) for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) q[i] = max(q[i], (q[(i + n - 1) % n] + q[(i + 1) % n]) / 2 * cos((to - from) / n)); return q; });
  const m = strip(n, closed, (i, s, h) => { const a = from + (to - from) * i / (closed ? n : n - 1), k = s < 0 ? lerp(R[1][i], R[0][i], -s) : lerp(R[1][i], R[2][i], s), d = k + h; return fromHead([sin(a) * d, c[0] + V[0] * s * half + U[0] * cos(a) * d, c[1] + V[1] * s * half + U[1] * cos(a) * d]); }); for (let i = 0; i < m.idx.length; i += 3) [m.idx[i], m.idx[i + 1]] = [m.idx[i + 1], m.idx[i]]; return m;
}
/** Strap down the cheek along a side-view path in the head's (y, z), both sides. */
function cheekStrap(path, half, per = 4) {
  const P = spline(path, per), n = P.length, press = (hy, hz) => { let x = 0.16; for (let j = 0; j < 70; j++) { const v = skinHead(x, hy, hz); if (v < 2e-5 || x < 0.02) break; x -= min(v, 0.05) * 0.7; } return max(x, 0.02); };
  const make = (sd) => { const q = P.map((p, i) => { const a = P[max(0, i - 1)], b = P[min(n - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { p, v: [-t[1], t[0]] }; }), X = [-1, 0, 1].map((s) => { const x = q.map(({ p, v }) => press(p[0] + v[0] * s * half, p[1] + v[1] * s * half)); for (let j = 0; j < 12; j++) for (let i = 1; i < n - 1; i++) x[i] = max(x[i], (x[i - 1] + x[i + 1]) / 2); return x; });
    const m = strip(n, false, (i, s, h) => { const { p, v } = q[i], x = (s < 0 ? lerp(X[1][i], X[0][i], -s) : lerp(X[1][i], X[2][i], s)) + h, o = fromHead([x, p[0] + v[0] * s * half, p[1] + v[1] * s * half]); return [o[0] * sd, o[1], o[2]]; }); if (sd < 0) for (let i = 0; i < m.idx.length; i += 3) [m.idx[i], m.idx[i + 1]] = [m.idx[i + 1], m.idx[i]]; return m; };
  return [make(1), make(-1)];
}
const cheekPath = [[0.02, -0.03], [-0.022, 0.035], [-0.066, 0.1], [-0.085, 0.19], [-0.092, 0.29], [-0.0945, 0.372]];
const straps = { cheek: cheekStrap(cheekPath, 0.0092), nose: band([-0.045, 0.302], [1, -0.12], 0.0105, 34), brow: band([-0.05, 0.06], [1, 0.05], 0.009, 17, -1.35, 1.35), throat: band([-0.08, -0.005], [-0.12, 0.145], 0.0075, 36) };

/** Put a flat disc (axis +y) on the skin at a head-frame side point, facing outwards. */
function onSkin(s, hy, hz, out = 0.006, side = 1) { const [, y, z] = fromHead([0, hy, hz]); let x = 0.16; for (let i = 0; i < 60; i++) { const d = body(x, y, z); if (d < 1e-4) break; x -= d * 0.7; } const e = 0.003, g = [body(x + e, y, z) - body(x - e, y, z), body(x, y + e, z) - body(x, y - e, z), body(x, y, z + e) - body(x, y, z - e)], l = hypot(...g), n = g.map((v) => v / l); const p = [x + n[0] * out, y + n[1] * out, z + n[2] * out]; return { p, n, s: orient(s, n).at(...p) }; }
/** Rotate +y onto n. */
const orient = (s, n) => s.rot(0, 0, -Math.acos(clamp(n[1], -1, 1))).rot(0, atan2(-n[2], n[0]), 0);
const rosetteMesh = ({ p, n }, R, petals) => { const [e, g] = frame(n), seg = petals * 3, prof = [[1, -0.003], [1, 0.0022], [0.86, 0.0048], [0.62, 0.0036], [0.42, 0.0062], [0.24, 0.0088]], P = [], idx = []; for (const [k, h] of prof) for (let c = 0; c < seg; c++) { const a = c / seg * 2 * PI, w = k > 0.5 && k <= 1 ? 1 - 0.13 * (c % 3 === 0) : 1, H = h - (k > 0.5 && k < 0.9 && c % 3 === 0 ? 0.0022 : 0); P.push(...p.map((v, q) => v + n[q] * H + (e[q] * cos(a) + g[q] * sin(a)) * R * k * w)); } P.push(...p.map((v, q) => v + n[q] * 0.0098)); const m = prof.length; for (let i = 0; i < m; i++) for (let c = 0; c < seg; c++) { const a = i * seg + c, b = i * seg + (c + 1) % seg; if (i === m - 1) idx.push(a, b, m * seg); else idx.push(a, b, b + seg, a, b + seg, a + seg); } return { p: P, idx }; };
const flip = ({ p, n }) => ({ p: [-p[0], p[1], p[2]], n: [-n[0], n[1], n[2]] });
const buckle = (w, h) => box(w, 0.0065, h, 0.0028).cut(box(w - 0.0125, 0.02, h - 0.0125, 0.0015), 0.001).add(capsule([-w / 2 + 0.002, 0.0035, 0], [w / 2 - 0.001, 0.0035, 0], 0.0022), 0);

// bit: ring at the corner of the mouth, mouthpiece through the gap
const bitAt = [0.0, -0.0945, 0.394];
const looseRing = torus(0.0235, 0.0042).rot(0, 0, PI / 2 + 0.12).at(0.057, bitAt[1] - 0.008, bitAt[2] + 0.004), mouthpiece = capsule([-0.06, bitAt[1], bitAt[2]], [0.06, bitAt[1], bitAt[2]], 0.0042);
const hearthBit = onHead(union(looseRing.mirrorX(), mouthpiece));
const shank = smoothUnion(0.004, sweep([[0.056, -0.066, 0.386], [0.058, -0.095, 0.394], [0.061, -0.13, 0.388], [0.066, -0.158, 0.402], [0.069, -0.172, 0.424]], { r: [0.0045, 0.0062, 0.0048, 0.0042, 0.0036] }), torus(0.0085, 0.003).rot(0, 0, PI / 2).at(0.0695, -0.18, 0.43), cylinder(0.0125, 0.006, 0.002).rot(0, 0, PI / 2).at(0.0615, -0.096, 0.394));
const tideBit = onHead(union(shank.mirrorX(), mouthpiece, capsule([-0.067, -0.172, 0.424], [0.067, -0.172, 0.424], 0.0026)));

// ---------------------------------------------------------------- dressing over the chest
// heights are measured in a frame that tips up towards the withers, so collars sit like tack and hems stay level
const tipped = (y, z) => y + 0.3 * (z + 0.02) * smoothstep(0.24, 0.45, y);
const bodyR = (y) => { const k = clamp((y - 0.18) / 0.4); return [lerp(0.236, 0.2, k * k), lerp(0.25, 0.215, k * k)]; };
/** Distance to a draped shell of the chest: out(a, h) is extra width at angle a (0 = front) and height h. */
const drape = (out) => (x, y, z) => { const h = tipped(y, z), d = body(x, max(y, 0.3), z), a = atan2(x, z + 0.012); return max(d, hypot(x / 1.0, (z + 0.012) / 1.045) - 0.262) - out(a, h); };
const collarSide = (x, y, z) => tipped(y, z) - 0.5;

// Hearth: a dagged red saddle cloth, and over it a studded breast collar with hanging tabs
const N_DAG = 14, dagPhase = (a) => a / (2 * PI) * N_DAG, dagHem = (a) => 0.262 - 0.04 * sqrt(abs(cos(dagPhase(a) * PI)));
const clothOut = (a, h) => { const k = smoothstep(0.47, 0.25, h); return 0.012 + 0.034 * k + k * (0.0075 * cos(dagPhase(a) * 2 * PI) + 0.004 * sin(a * 9 + h * 14) + 0.004 * fbm3(a * 3, h * 9, 1.7, 2, 5)); };
const marchOut = (a, y, fn) => { let R = 0.42; for (let i = 0; i < 80; i++) { const d = fn(sin(a) * R, y, cos(a) * R - 0.012); if (d < 2e-5) break; R -= d * 0.7; } return [sin(a) * R, y, cos(a) * R - 0.012]; };
const clothRows = [-0.5, -0.12, 0, 0.0065, 0.0135, 0.016, 0.034, 0.066, 0.1, 0.14, 0.19];
const makeCloth = (per, rows) => closed(grid(rows.length, N_DAG * per, (r, c) => { const a = c / (N_DAG * per) * 2 * PI, hem = dagHem(a), h = rows[r], roll = h >= 0 && h < 0.014 ? 0.003 : 0, tuck = h < 0 ? h * 0.03 : 0; let y = hem + max(h, 0) + (h === -0.12 ? 0.001 : 0); if (h > 0.04) { const top = 0.49; let q = lerp(hem + 0.034, top, smoothstep(0, 1, (h - 0.034) / 0.156) * 0.35 + (h - 0.034) / 0.156 * 0.65); y = q; for (let k = 0; k < 10; k++) { const p = marchOut(a, y, drape(clothOut)); y += (q - tipped(p[1], p[2])) * 0.9; } } const p = marchOut(a, y, drape((A, H) => clothOut(A, H) + roll + tuck)); return p; }), N_DAG * per);
const cloth = makeCloth(8, clothRows), clothPaint = (edge) => (x, y, z) => (y - dagHem(atan2(x, z + 0.012)) < edge ? 1 : 0);
const lining = shape((x, y, z) => { const d = drape((a, h) => 0.008 * smoothstep(0.46, 0.27, h))(x, y, z); return smax(smax(d, 0.196 - y, 0.003), tipped(y, z) - 0.45, 0.004); }, [-0.32, 0.19, -0.34, 0.32, 0.6, 0.34]);
const collarBand = (c, w, t, lift, bounds = [-0.32, 0.36, -0.36, 0.32, 0.66, 0.34]) => shape((x, y, z) => { const s = tipped(y, z) - c, q = abs(s), d = body(x, y, z) - lift, crease = 0.002 * smoothstep(0.002, 0, abs(w / 2 - q - 0.0065)); return smax(smax(d - t + crease, -d - 0.008, 0.002), q - w / 2, 0.004); }, bounds);
const hearthCollar = collarBand(0.487, 0.052, 0.013, 0.006);
/** Points on the collar surface: angle a from the front. */
function collarPoint(a, c, out) { const dir = [sin(a), cos(a)]; let R = 0.4, x, y, z; for (let i = 0; i < 90; i++) { x = dir[0] * R; z = dir[1] * R - 0.02; y = c; for (let k = 0; k < 12; k++) y += c - tipped(y, z); const d = body(x, y, z) - out; if (d < 1e-4) break; R -= d * 0.6; } const e = 0.004, g = [body(x + e, y, z) - body(x - e, y, z), body(x, y + e, z) - body(x, y - e, z), body(x, y, z + e) - body(x, y, z - e)], l = hypot(...g); return { p: [x, y, z], n: g.map((v) => v / l) }; }
const dome = (r, h) => ellipsoid(r, h, r);
const hearthStuds = Array.from({ length: 18 }, (_, i) => (i + 0.5) / 18 * 2 * PI).filter((a) => abs(atan2(sin(a), cos(a))) > 0.3).map((a) => { const { p, n } = collarPoint(a, 0.487, 0.018); return button({ p: p.map((v, k) => v - n[k] * 0.001), n }, DOME(0.0095, 0.0075)); });
const medal = (() => { const { p, n } = collarPoint(0, 0.462, 0.027), put = (s) => orient(s.rot(0, 0, 0), n).at(...p); return { put, p, n }; })();
const sun = (() => { const R = 0.046, pts = []; for (let i = 0; i < 32; i++) { const a = i / 32 * 2 * PI, r = i % 2 ? R * 0.8 : R * (i % 4 ? 1.02 : 1.2); pts.push([sin(a) * r, cos(a) * r]); } return extrude(pts, 0.009, 0.0016).rot(PI / 2, 0, 0).cut(lathe([[0, 0.0005], [0.0315, 0.0005], [0.0315, 0.02], [0, 0.02]]), 0.0008).add(torus(0.0315, 0.0032).at(0, 0.0045, 0), 0.001).add(torus(0.0135, 0.0028).at(0, 0.0045, 0), 0); })();
const sunEnamel = lathe([[0, -0.001], [0.031, -0.001], [0.031, 0.0036], [0.016, 0.0052], [0, 0.0052]], 0.0004), cab = ellipsoid(0.0125, 0.0085, 0.0125).at(0, 0.0055, 0);
const tabs = [-1.05, -0.7, -0.38, 0.38, 0.7, 1.05, 1.75, 2.35, -1.75, -2.35, 3.14].map((a) => { const A = collarPoint(a, 0.463, 0.016), B = collarPoint(a, 0.395, 0.03), D = collarPoint(a, 0.37, 0.034); return { strap: sweep([A.p, collarPoint(a, 0.43, 0.026).p, B.p], { r: [0.0125, 0.0125, 0.013], flat: 0.3, up: A.n }), tip: smoothUnion(0.003, orient(cylinder(0.0145, 0.009, 0.003), B.n).at(...B.p), roundCone(B.p, D.p, 0.0085, 0.0035)) }; });

const clothDiscs = Array.from({ length: N_DAG }, (_, i) => { const a = i / N_DAG * 2 * PI, e = 0.02, y = dagHem(a) + 0.033, at = (A, Y) => marchOut(A, Y, drape(clothOut)), p = at(a, y), u = at(a + e, y).map((v, k) => v - p[k]), v = at(a, y + 0.008).map((q, k) => q - p[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...n); return button({ p, n: n.map((q) => q / l) }, [[0.0115, -0.001], [0.0115, 0.0025], [0.0085, 0.0035], [0.0062, 0.0015], [0, 0.0055]], 8); });

// Tide: three overlapping steel lames with a keel at the breast, edged in silver
const keel = (a) => 0.016 * Math.exp(-abs(a) / 0.16);
const lameA = (c, n) => { const u = c / n * 2 * PI; return u - 0.5 * sin(u); };
/** Point of a dressed shell at angle a and tipped height q, found by marching in from outside. */
const shellAt = (a, q, out) => { let y = q, p; for (let k = 0; k < 14; k++) { p = marchOut(a, y, drape(out)); y += (q - tipped(p[1], p[2])) * 0.9; } return p; };
const lame = (h0, h1, base, LC = 64, rows = [[0.012, -0.012], [0, -0.0085], [0, 0], [0.013, 0.0005], [0.0165, -0.0025], [0.45, -0.0015], [1, 0]]) => { const out = (a, h) => base + 0.014 * smoothstep(h1, h0, h) + keel(a) * smoothstep(0.5, 0.45, h), lo = (a) => { const b = atan2(sin(a), cos(a)); return h0 - 0.02 * Math.exp(-abs(b) / 0.3) + 0.006 * cos(b * 10) * smoothstep(0.35, 0.6, abs(b)); };
  return { lo, plate: closed(grid(rows.length, LC, (i, c) => { const a = lameA(c, LC), l = lo(a), [k, o] = rows[i]; return shellAt(a, k >= 0.4 ? lerp(l + 0.0165, h1, (k - 0.4) / 0.6) : l + k, (A, h) => out(A, h) + o); }), LC),
    edge: closed(grid(4, LC, (i, c) => { const a = lameA(c, LC), th = [-1.9, -0.6, 0.6, 1.9][i], w = 0.0052; return shellAt(a, lo(a) + 0.003 + sin(th) * w, (A, h) => out(A, h) + cos(th) * w * 0.9); }), LC) }; };
const makeLames = (...o) => [lame(0.27, 0.36, 0.03, ...o), lame(0.34, 0.43, 0.022, ...o), lame(0.412, 0.5, 0.0105, ...o)], lames = makeLames();
const lameRivets = lames.flatMap((l, i) => [0.55, 1.15, 1.75, 2.35, 2.95].flatMap((a) => [a, -a]).map((a) => { const c = [0.345, 0.415, 0.485][i], { p, n } = collarPoint(a, c, [0.0375, 0.0295, 0.0205][i]); return button({ p, n }, DOME(0.0072, 0.0052), 6); }));
const tideCollar = collarBand(0.51, 0.03, 0.014, 0.004);
const shield = (() => { const o = spline([[0, 0.05], [0.03, 0.043], [0.043, 0.02], [0.034, -0.022], [0, -0.062], [-0.034, -0.022], [-0.043, 0.02], [-0.03, 0.043]], 4, true); return { rim: extrude(o, 0.011, 0.002).cut(extrude(o.map(([x, y]) => [x * 0.82, y * 0.84]), 0.02, 0.0005).at(0, 0, 0.0095), 0.001), field: extrude(o.map(([x, y]) => [x * 0.84, y * 0.86]), 0.006, 0.001).at(0, 0, 0.0005) }; })();
const upright = (s, { p, n }, out = 0) => s.rot(-Math.asin(clamp(n[1], -1, 1)), atan2(n[0], n[2]), 0).at(p[0] + n[0] * out, p[1] + n[1] * out, p[2] + n[2] * out);
const tShield = collarPoint(0, 0.448, 0.043);
const waveMark = union(sweep([[-0.03, -0.014, 0], [-0.017, -0.008, 0.001], [-0.004, 0.012, 0.0015], [0.012, 0.018, 0.0015], [0.021, 0.008, 0.001], [0.0135, -0.0005, 0.001], [0.0075, 0.005, 0.001]], { r: [0.0018, 0.0042, 0.005, 0.0045, 0.0036, 0.003, 0.0022] }), sweep([[-0.022, -0.026, 0], [-0.006, -0.02, 0.001], [0.01, -0.024, 0.001], [0.022, -0.018, 0]], { r: [0.0016, 0.0034, 0.0034, 0.0016] }));
// chamfron: a shaped plate over the forehead and nose, cut away around the eyes
const cham = (x, hy, hz) => { const w = 0.034 + 0.026 * smoothstep(0.2, 0.09, hz) * smoothstep(-0.01, 0.05, hz) - 0.013 * smoothstep(0.2, 0.36, hz); return max((abs(x) - w) * 0.95, 0.018 - hz, hz - 0.372 + abs(x) * 0.9); };
const chamPlate = shape((x, y, z) => { const [hy, hz] = toHead(y, z), m = cham(x, hy, hz), d = body(x, y, z) - 0.0035 - 0.0065 * Math.exp(-abs(x) / 0.007); return hy < -0.05 ? max(0.02, d) : smax(smax(d - 0.0055 , -d - 0.004, 0.001), m, 0.003); }, [-0.09, 0.9, 0.08, 0.09, 1.33, 0.44]);
const chamEdge = shape((x, y, z) => { const [hy, hz] = toHead(y, z), m = cham(x, hy, hz), d = body(x, y, z) - 0.0085; return hy < -0.05 ? 0.03 : hypot(m + 0.001, d) - 0.0036; }, [-0.09, 0.9, 0.08, 0.09, 1.34, 0.44]);
const spike = (() => { const a = 0.32, n = [0, cos(a), sin(a)], o = fromHead([0, 0, 0]), t = fromHead(n), p = fromHead([0, 0.047, 0.1]); return button({ p, n: t.map((v, k) => v - o[k]) }, [[0.021, -0.004], [0.021, 0.003], [0.0175, 0.0065], [0.0125, 0.008], [0.0105, 0.0125], [0.0085, 0.0145], [0.0062, 0.036], [0.0034, 0.058], [0, 0.07]], 10); })();

// ---------------------------------------------------------------- bases
const ringAt = (n, r, y, make, phase = 0) => union(...Array.from({ length: n }, (_, i) => make(i).rot(PI / 2, 0, 0).at(0, 0, 0).rot(0, 0, 0).at(0, y, r).rot(0, (i + phase) / n * 2 * PI, 0)));
const turned = (prof, cols, mod) => { const g = grid(prof.length, cols, (i, c) => { const a = c / cols * 2 * PI, [q, y] = prof[i], R = q + (mod ? mod(a, y) : 0); return [sin(a) * R, y, cos(a) * R]; }); const cap = (row, up) => { const o = row * cols, c = g.p.length / 3; g.p = Float64Array.from([...g.p, 0, prof[row][1], 0]); const t = []; for (let i = 0; i < cols; i++) t.push(...(up ? [o + i, o + (i + 1) % cols, c] : [o + (i + 1) % cols, o + i, c])); g.idx = Uint32Array.from([...g.idx, ...t]); }; cap(0, false); cap(prof.length - 1, true); return g; };
const hearthProf = [[0.345, 0], [0.356, 0.0025], [0.36, 0.009], [0.36, 0.034], [0.355, 0.041], [0.333, 0.044], [0.333, 0.09], [0.335, 0.0935], [0.33, 0.097], [0.336, 0.104], [0.341, 0.118], [0.336, 0.137], [0.32, 0.156], [0.298, 0.168], [0.294, 0.174], [0.3, 0.179], [0.302, 0.188], [0.298, 0.197], [0.24, 0.2015]], gadroon = (a, y) => { const k = smoothstep(0.099, 0.106, y) * smoothstep(0.17, 0.156, y); return k * (0.014 * abs(cos(a * 12)) ** 0.65 - 0.0105); };
const hearthBase = turned(hearthProf, 96, gadroon);
const inlayBand = (R, y0, y1, n = 60) => closed(grid(3, n, (i, c) => { const a = c / n * 2 * PI, q = i ? R : R - 0.012; return [sin(a) * q, i < 2 ? y0 : y1, cos(a) * q]; }), n);
const hearthInlay = inlayBand(0.3368, 0.05, 0.087);
const ropeMesh = (R, y, r, strands, cols, sides = 6) => closed(grid(sides + 1, cols, (i, c) => { const a = c / cols * 2 * PI, th = -PI / 2 + i / sides * PI * 1.1 - 0.1, q = r * (0.8 + 0.32 * abs(cos(th * 0.9 + a * strands / 2))); return [sin(a) * (R + cos(th) * q), y + sin(th) * q, cos(a) * (R + cos(th) * q)]; }), cols);
const beadMesh = (R, y, r, cols) => closed(grid(4, cols, (i, c) => { const a = c / cols * 2 * PI, th = [-1.5, -0.5, 0.5, 1.5][i]; return [sin(a) * (R + cos(th) * r), y + sin(th) * r, cos(a) * (R + cos(th) * r)]; }), cols);
const around = (n, R, y, fn) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * PI; return fn([sin(a) * R, y, cos(a) * R], [sin(a), 0, cos(a)]); });
const hearthRope = join(ropeMesh(0.344, 0.049, 0.0088, 48, 144, 5), beadMesh(0.335, 0.0855, 0.0042, 72));
const hearthLoz = join(around(20, 0.3365, 0.0685, (p, n) => facet(p, n, [[0.021, 0], [0, 0.0115], [-0.021, 0], [0, -0.0115]], 0.0062)), around(20, 0.3365, 0.0685, (p, n) => p).map((p, i) => { const a = (i + 0.5) / 20 * 2 * PI, n = [sin(a), 0, cos(a)]; return button({ p: [n[0] * 0.3365, 0.0685, n[2] * 0.3365], n }, DOME(0.0052, 0.0045), 6); }));
const tideProf = [[0.33, 0.004], [0.349, 0.036], [0.345, 0.042], [0.338, 0.056], [0.331, 0.061], [0.32, 0.063], [0.32, 0.11], [0.331, 0.1125], [0.335, 0.118], [0.335, 0.128], [0.33, 0.134], [0.314, 0.142], [0.298, 0.153], [0.289, 0.168], [0.288, 0.181], [0.297, 0.185], [0.3, 0.191], [0.298, 0.199], [0.24, 0.203]], flute = (a, y) => -smoothstep(0.133, 0.142, y) * smoothstep(0.184, 0.174, y) * 0.012 * (1 - abs(sin(a * 10))) ** 0.8;
const tideBase = turned(tideProf, 80, flute);
const footProf = [[0.345, 0], [0.356, 0.002], [0.36, 0.007], [0.36, 0.029], [0.355, 0.035], [0.334, 0.0375]], tideFoot = turned(footProf, 64), tideFootRivets = around(16, 0.3595, 0.0185, (p, n) => button({ p, n }, DOME(0.0095, 0.0065), 8));
const tideInlay = inlayBand(0.3238, 0.064, 0.109);
const bentWave = (() => { const R = 0.3235, n = 12, W = 2 * PI * R / n, P = spline([[-W * 0.6, -0.013], [-W * 0.3, -0.0095], [-W * 0.1, 0.001], [W * 0.06, 0.0125], [W * 0.21, 0.0115], [W * 0.265, 0.002], [W * 0.19, -0.0045], [W * 0.115, 0.0]], 2), m = P.length - 1, out = [];
  for (let j = 0; j < n; j++) { const p = [], idx = []; P.forEach(([x, y], i) => { const q = P[min(i + 1, m)], o = P[max(i - 1, 0)], tx = q[0] - o[0], ty = q[1] - o[1], l = hypot(tx, ty), t = i / m, w = 0.0062 * sin(PI * (0.12 + 0.78 * t)) ** 0.7; for (const [k, h] of [[-1, -0.001], [-0.75, 0.0035], [0, 0.0062], [0.75, 0.0035], [1, -0.001]]) { const u = x - ty / l * w * k, v = y + tx / l * w * k, a = (u / R) + j / n * 2 * PI, r = R + h; p.push(sin(a) * r, 0.0865 + v, cos(a) * r); } }); for (let i = 0; i < m; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k; idx.push(a, a + 5, a + 6, a, a + 6, a + 1); } out.push({ p, idx }); }
  return join(out); })();
const tideRims = join(beadMesh(0.3215, 0.0665, 0.0046, 72), beadMesh(0.3215, 0.1065, 0.0046, 72));

// ---------------------------------------------------------------- small parts
const eyes = onHead(eyeball.mirrorX());
const pupil = (x, y, z) => { const [hy, hz] = toHead(y, z), u = hz - EYE[2] - 0.001, v = hy - EYE[1] - 0.0015; return smoothstep(1.12, 0.88, hypot(u / 0.0118, v / 0.0068)); };
const lidCap = onHead(sphere(EYE_R + 0.0024).at(...EYE).cut(sphere(EYE_R + 0.0006).at(...EYE), 0).cut(box(0.2, 0.1, 0.2, 0.0001).rot(0, 0, 0.35).at(EYE[0], EYE[1] - 0.05 + 0.0165, EYE[2]), 0.0006).mirrorX());
const inner = (x, y, z) => { const [hy, hz] = toHead(y, z), mouth = (1 - smoothstep(0.004, 0.0065, abs(hy - mouthY(hz)))) * smoothstep(0.395, 0.41, hz) * smoothstep(0.045, 0.036, abs(x)), nose = nostrilHole.f(x, hy, hz) < 0.0006 && headShellDepth(x, hy, hz) ? 1 : 0; return max(mouth, nose); };
const headShellDepth = (x, hy, hz) => hypot((abs(x) - 0.052) / 0.02, (hy + 0.03) / 0.03, (hz - 0.497) / 0.03) > 0.62 || abs(x) < 0.042;
const teethArc = (y, dir) => union(...[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((i) => box(0.0088, 0.014, 0.007, 0.002).rot(dir * 0.25, i * 0.22, 0).at(i * 0.0084, y, 0.508 - i * i * 0.0021)));
const teethU = onHead(teethArc(-0.082, 1)), teethLo = onHead(teethArc(-0.1005, -1).at(0, 0, -0.01));

const rosAt = onSkin(dome(0.005, 0.005), -0.028, 0.05, 0.0065), rosettes = (k) => join(rosetteMesh(rosAt, 0.0185, k), rosetteMesh(flip(rosAt), 0.0185, k)), buck = onSkin(buckle(0.03, 0.028), -0.0872, 0.22, 0.0105), noseAt = onSkin(dome(0.005, 0.005), -0.0915, 0.309, 0.0065), noseStuds = join([1, -1].map((k) => button({ p: [noseAt.p[0] * k, noseAt.p[1], noseAt.p[2]], n: [noseAt.n[0] * k, noseAt.n[1], noseAt.n[2]] }, DOME(0.0095, 0.007))));

const focusFace = [{ at: fromHead([0.075, -0.014, 0.17]), r: 0.05, w: 16 }, { at: fromHead([-0.075, -0.014, 0.17]), r: 0.05, w: 16 }, { at: fromHead([0, -0.06, 0.48]), r: 0.09, w: 8 }, { at: fromHead([0, -0.05, 0.25]), r: 0.26, w: 2.4 }];
const common = [
  { name: 'horse', shape: horse, material: 'body', res: 0.0034, tris: [10900, 2700, 800], focus: focusFace, paint: inner, lipschitz: 2 },
  { name: 'ears', shape: ears, material: 'body', res: 0.003, tris: [1100, 330, 100], paint: (x, y, z) => 0 },
  { name: 'eyes', shape: eyes, material: 'eye', res: 0.003, tris: [620, 190, 60], paint: pupil, ao: 0.03, focus: [1, -1].map((s) => ({ at: fromHead([0.1 * s, -0.014, 0.169]), r: 0.02, w: 5 })) },
  { name: 'lids', shape: lidCap, material: 'body', res: 0.0018, tris: [300, 80, 24], ao: 0.03, crumbs: 10 },
  { name: 'teethUpper', shape: teethU, material: 'bone', res: 0.0025, tris: [200, 56, 10], ao: 0.03 },
  { name: 'teethLower', shape: teethLo, material: 'bone', res: 0.0025, tris: [200, 56, 10], ao: 0.03 },
];
await bake({ out: 'knight', name: 'knight-hearth', parts: [...common,
  { name: 'mane', shape: hearthMane(), material: 'trim', res: 0.0045, tris: [5900, 1500, 440], focus: [{ at: fromHead([0.01, 0.045, 0.14]), r: 0.12, w: 4 }], lipschitz: 2 },
  { name: 'base', mesh: hearthBase, material: 'trim', crease: 38, tris: [3900, 680, 190] },
  { name: 'cloth', mesh: cloth, material: 'cloth', tris: [2464, 60, 20], paint: clothPaint(0.0148) },
  { name: 'lining', shape: lining, material: 'cloth', res: 0.008, tris: [180, 70, 30] },
  { name: 'bridle', mesh: join(straps.cheek, straps.nose, straps.brow, straps.throat), material: 'leather', tris: [2600, 480, 130], ao: 0.04 },
  { name: 'collar', shape: union(hearthCollar, ...tabs.map((t) => t.strap)), material: 'leather', res: 0.0045, tris: [900, 260, 80] },
  { name: 'fittings', shape: union(buck.s.mirrorX(), hearthBit), material: 'metal', res: 0.0024, tris: [760, 160, 44], ao: 0.05 },
  { name: 'medal', shape: union(medal.put(sun), ...tabs.map((t) => t.tip)), material: 'metal', res: 0.0025, tris: [950, 190, 40], ao: 0.06 },
  { name: 'studs', mesh: join(hearthStuds, noseStuds, clothDiscs, rosettes(8)), material: 'metal', tris: [2300, 240, 40], ao: 0.03 },
  { name: 'ring', mesh: hearthRope, material: 'metal', tris: [2700, 400, 130], ao: 0.03 },
  { name: 'lozenges', mesh: hearthLoz, material: 'metal', tris: [1200, 160, 50], crease: 32, ao: 0.03 },
  { name: 'inlay', mesh: hearthInlay, material: 'enamel', crease: 40, tris: [360, 110, 48], ao: 0.03 },
  { name: 'device', shape: medal.put(sunEnamel), material: 'enamel', res: 0.003, tris: [140, 40, 16], ao: 0.03 },
  { name: 'gem', shape: medal.put(cab), material: 'gem', res: 0.0025, tris: [180, 50, 16], ao: 0.04 },
] });
await bake({ out: 'knight', name: 'knight-tide', parts: [...common,
  { name: 'mane', shape: tideMane(), material: 'trim', res: 0.0045, tris: [4690, 1180, 360], lipschitz: 2 },
  { name: 'base', mesh: tideBase, material: 'body', crease: 38, tris: [3300, 600, 180] },
  { name: 'cloth', shape: lining, material: 'cloth', res: 0.008, tris: [150, 90, 46] },
  { name: 'lames', mesh: join(lames.map((l) => l.plate)), material: 'metalDark', tris: [2688, 600, 190] },
  { name: 'chamfron', shape: chamPlate, material: 'metalDark', res: 0.0034, tris: [760, 240, 90] },
  { name: 'foot', mesh: tideFoot, material: 'metalDark', crease: 38, ao: 0.04, tris: [800, 170, 60] },
  { name: 'bridle', mesh: join(straps.cheek, straps.nose, straps.throat), material: 'leather', tris: [2600, 430, 110], ao: 0.04 },
  { name: 'collar', shape: tideCollar, material: 'leather', res: 0.0045, tris: [500, 170, 54] },
  { name: 'fittings', shape: union(buck.s.mirrorX(), tideBit, chamEdge), material: 'metal', res: 0.0024, tris: [1060, 270, 80], ao: 0.05 },
  { name: 'edges', mesh: join(lames.map((l) => l.edge)), material: 'metal', tris: [1536, 300, 110], ao: 0.03 },
  { name: 'shield', shape: union(upright(shield.rim, tShield), upright(waveMark, tShield, 0.0042)), material: 'metal', res: 0.0024, tris: [560, 150, 34], ao: 0.04 },
  { name: 'ring', mesh: bentWave, material: 'metal', tris: [1344, 240, 60], ao: 0.05 },
  { name: 'rims', mesh: tideRims, material: 'metal', tris: [1200, 170, 70], ao: 0.03 },
  { name: 'studs', mesh: join(lameRivets, tideFootRivets, noseStuds, rosettes(6), spike), material: 'metal', tris: [2400, 260, 46], ao: 0.03 },
  { name: 'inlay', mesh: tideInlay, material: 'enamel', crease: 40, tris: [360, 110, 48], ao: 0.03 },
  { name: 'device', shape: upright(shield.field, tShield), material: 'enamel', res: 0.003, tris: [140, 40, 16], ao: 0.03 },
] });

// ---------------------------------------------------------------- turned and draped parts for the smaller sizes
// Rings, lames and scalloped cloth fall apart when a simplifier thins them, so the board and phone sizes get their own
// clean meshes. knight.js swaps these in by name; the leftovers of the same parts in the main files are ignored.
const thin = (prof, keep) => prof.filter((_, i) => keep.includes(i)), notChild = !process.argv.some((a) => a.startsWith('--__')), partial = process.argv.some((a) => a.startsWith('--only'));
const same = (n) => [n, n, n], lameEdge = (L) => (x, y, z) => { const a = atan2(x, z + 0.012), h = tipped(y, z); return L.some((l) => abs(h - l.lo(a)) < 0.0045) ? 1 : 0; };
for (const [size, D] of Object.entries({
  mid: { per: 4, cloth: [-0.12, 0, 0.0135, 0.016, 0.066, 0.19], hearth: 48, hp: [0, 2, 3, 5, 6, 9, 10, 11, 13, 15, 18], tide: 40, tp: [0, 2, 5, 6, 8, 9, 11, 13, 16, 18], foot: [0, 2, 3, 5], fc: 40, lc: 30, bead: 38, inlay: [38, 38] },
  far: { per: 2, cloth: [-0.12, 0, 0.0165, 0.19], hearth: 24, hp: [0, 3, 5, 6, 10, 13, 15, 18], tide: 20, tp: [2, 5, 6, 9, 13, 16, 18], foot: [0, 3, 5], fc: 17, lc: 14, bead: 16, inlay: [24, 20] },
})) {
  if (partial) break;
  const lamesD = makeLames(D.lc, [[0.012, -0.009], [0, 0], [0.0165, 0], [1, 0]]), line = (R, y, r) => closed(grid(3, D.bead, (i, c) => { const a = c / D.bead * 2 * PI, q = [R - r, R + r, R - r][i]; return [sin(a) * q, y + (i - 1) * r, cos(a) * q]; }), D.bead);
  await bake({ out: 'knight', name: `knight-hearth-${size}`, parts: [
    { name: 'lining', shape: lining, material: 'cloth', res: 0.012, tris: same(size === 'mid' ? 80 : 36) },
    { name: 'cloth', mesh: makeCloth(D.per, D.cloth), material: 'cloth', tris: same(9e3), paint: clothPaint(size === 'mid' ? 0.0148 : 0.008) },
    { name: 'base', mesh: turned(thin(hearthProf, D.hp), D.hearth, gadroon), material: 'trim', tris: same(9e3), crease: 38 },
    { name: 'ring', mesh: join([line(0.344, 0.049, 0.0085), ...(size === 'mid' ? [line(0.335, 0.0855, 0.0045)] : [])]), material: 'metal', tris: same(9e3), ao: 0.03 },
    { name: 'inlay', mesh: inlayBand(0.3368, 0.05, 0.087, D.inlay[0]), material: 'enamel', tris: same(9e3), crease: 40, ao: 0.03 },
  ] });
  await bake({ out: 'knight', name: `knight-tide-${size}`, parts: [
    { name: 'cloth', shape: lining, material: 'cloth', res: 0.012, tris: same(size === 'mid' ? 90 : 40) },
    { name: 'base', mesh: turned(thin(tideProf, D.tp), D.tide, flute), material: 'body', tris: same(9e3), crease: 38 },
    { name: 'foot', mesh: turned(thin(footProf, D.foot), D.fc), material: 'metalDark', tris: same(9e3), crease: 38, ao: 0.04 },
    { name: 'lames', mesh: join(lamesD.map((l) => l.plate)), material: 'metalDark', tris: same(9e3), paint: lameEdge(lamesD), ao: 0.08 },
    { name: 'rims', mesh: join([line(0.3215, 0.1065, 0.0048), ...(size === 'mid' ? [line(0.3215, 0.0665, 0.0048)] : [])]), material: 'metal', tris: same(9e3), ao: 0.03 },
    { name: 'inlay', mesh: inlayBand(0.3238, 0.064, 0.109, D.inlay[1]), material: 'enamel', tris: same(9e3), crease: 40, ao: 0.03 },
  ] });
  if (notChild) for (const c of ['hearth', 'tide']) for (const l of [1, 2]) rmSync(new URL(`../../assets/knight/knight-${c}-${size}.lod${l}.vcm`, import.meta.url), { force: true });
}
