// The rooks: watchtowers that keep their own watch.
// Dunstan of the Hearth Court is a round beacon tower, heavy jowled, with a corbel moustache and coals in his crown.
// Skerrow of the Tide Court is an eight-sided harbour tower, gaunt, with a carved wave beard and a lamp in his crown.
// Both are stubborn: they never hurry, never hop and never step aside. All baked parts are joined by finish into a few
// skinned meshes. Every stone follows exactly one bone, so nothing bends: joints slide and hinge like masonry.
import * as THREE from 'three';
import { createRig, definePiece } from './rig.js';
import { loadVcm } from '../lib/sculpt-loader.js';
import { material } from '../materials.js';
import { clamp, lerp, smooth, smoother, span, ramp, pulse, key, easeIn, easeOut, settle, wander, blink, hash } from '../math.js';

const { sin, cos, PI, hypot, abs, max, min, atan2, floor } = Math;
const BASE_R = 0.389;
const BONES = ['body', 'torso', 'crown', 'jaw', 'lip', 'lids', 'keys', 'browL', 'browR', 'eyeL', 'eyeR', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR'];

// ------------------------------------------------------------------ finishes that differ from the court's own
const FINISH = {
  hearth: {
    stone: ['limestone', { color: 0xd6b480, detail: 'hammered', scale: 3, toneVar: 0.32, bump: 0.2, cavity: 0x4b341f, cavityMix: 0.72, edge: 0xf0e0c0, edgeMix: 0.5 }],
    eyes: ['bone', { color: 0xd8cba9, bump: 0.04, rough: 0.16, roughVar: 0.04, paint: 0x8a4a12, paintRough: 0.1, cavity: 0x040202, cavityMix: 1, coat: 1, coatRough: 0.04 }],
glow: ['ruby', { color: 0x1a0602, rough: 0.9, coat: 0, emissive: 0xff4a08, emissiveIntensity: 1.1 }],
    coal: ['iron', { color: 0x1b1614, rough: 0.82, metal: 0, detail: 'stone', scale: 5, bump: 0.6, cavity: 0xb8330a, cavityMix: 0.5, edge: 0x7d7064, edgeMix: 0.7 }],
  },
  tide: {
    stone: ['slate', { color: 0x59666c, detail: 'woodOpen', scale: 1.3, toneVar: 0.4, bump: 0.2, cavity: 0x10171a, cavityMix: 0.72, edge: 0xa6b2b5, edgeMix: 0.5 }],
    eyes: ['bone', { color: 0xc4c4b8, bump: 0.04, rough: 0.16, roughVar: 0.04, paint: 0x3f7f86, paintRough: 0.1, cavity: 0x020304, cavityMix: 1, coat: 1, coatRough: 0.04 }],
    glow: ['aquamarine', { color: 0x1d7f86, emissive: 0x4fd6d2, emissiveIntensity: 0.28 }],
  },
};

/** Turned eyeball facing +z, with vertex rings on the pupil and iris borders so the painted edges stay crisp. */
function eyeball(R, lod) {
  const n = [16, 10, 7][lod], P = 0.2, I = 0.5, rows = [[0, 255, 255], [P, 255, 255], [P + 0.004, 90, 255], [0.32, 10, 255], [I - 0.05, 90, 255], [I, 215, 255], [I + 0.004, 60, 0], [0.72, 10, 0], [1.1, 60, 0], [1.7, 200, 0]].filter((_, j) => lod === 0 || (lod === 1 ? ![3, 7].includes(j) : [0, 1, 2, 5, 6, 9].includes(j))), p = [], N = [], b = [], idx = [];
  rows.forEach(([a, cav, paint], j) => { for (let i = 0; i <= n; i++) { const f = i / n * 2 * PI, x = sin(a) * cos(f), y = sin(a) * sin(f), z = cos(a); p.push(x * R, y * R, z * R); N.push(x * 32767, y * 32767, z * 32767, 0); b.push(clamp(0.2 + y * 0.9) * 180, cav, paint, 255); if (j && i) { const c = j * (n + 1) + i, d = c - n - 1; idx.push(d - 1, c - 1, c, d - 1, c, d); } } });
  return { pos: new Float32Array(p), nrm: new Int16Array(N), bake: new Uint8Array(b), idx };
}

/** Upper eyelid: a stone shell around the eyeball, hanging from rest angle `low` (radians above the pupil). */
function lidShell(R, lod, tilt) {
  const n = [14, 9, 6][lod], a0 = 0.36, r1 = R + 0.0095, r0 = R + 0.0012, rows = [[a0 + 0.02, r0, 200, 120], [a0, r0 + 0.002, 90, 40], [a0 - 0.02, r0 + 0.0045, 20, 0], [a0 + 0.015, r1 - 0.0012, 10, 0], [a0 + 0.09, r1, 20, 30], [a0 + 0.16, r1 - 0.0016, 60, 160], [a0 + 0.23, r1, 50, 40], [0.95, r1, 90, 0], [1.4, r1, 160, 0], [2.1, r1 - 0.002, 230, 0]].filter((_, j) => lod === 0 || (lod === 1 ? [1, 3, 4, 7, 9].includes(j) : [1, 3, 9].includes(j))), pts = [], b = [], idx = [];
  rows.forEach(([e, r, occ, cav], j) => { for (let i = 0; i <= n; i++) { const f = (i / n - 0.5) * PI * 1.12, el = e - 0.2 * (1 - cos(f)) + tilt * sin(f); pts.push(sin(f) * cos(el) * r, sin(el) * r, cos(f) * cos(el) * r); b.push(occ, cav, 0, e === a0 + 0.015 ? 90 : 235); if (j && i) { const c = j * (n + 1) + i, d = c - n - 1; idx.push(d - 1, d, c, d - 1, c, c - 1); } } });
  return finishGrid(pts, b, idx);
}
/** Exact turned ring from a [radius, y, occlusion, cavity, wear] profile, ordered bottom to top on the outside. */
function turned(profile, n) {
  const pts = [], b = [], idx = []; profile.forEach(([r, y, occ = 60, cav = 0, wear = 0], j) => { for (let i = 0; i <= n; i++) { const a = i / n * 2 * PI; pts.push(sin(a) * r, y, cos(a) * r); b.push(occ, cav, 0, 255 - wear); if (j && i) { const c = j * (n + 1) + i, d = c - n - 1; idx.push(d - 1, d, c, d - 1, c, c - 1); } } });
  return finishGrid(pts, b, idx, n + 1);
}
function finishGrid(pts, b, idx, seam = 0) {
  const N = new Float32Array(pts.length), out = new Int16Array(pts.length / 3 * 4), P = (i) => [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) { const [A, B, C] = [P(idx[t]), P(idx[t + 1]), P(idx[t + 2])], u = B.map((v, i) => v - A[i]), w = C.map((v, i) => v - A[i]), c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (let q = 0; q < 3; q++) for (let k = 0; k < 3; k++) N[idx[t + q] * 3 + k] += c[k]; }
  if (seam) for (let i = 0; i < N.length / 3; i += seam) for (let k = 0; k < 3; k++) { const a = i * 3 + k, e = (i + seam - 1) * 3 + k; N[a] = N[e] = N[a] + N[e]; }
  for (let i = 0; i < N.length / 3; i++) { const l = hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) out[i * 4 + k] = N[i * 3 + k] / l * 32767; }
  return { pos: new Float32Array(pts), nrm: out, bake: new Uint8Array(b), idx };
}

// ------------------------------------------------------------------ masonry
// Every block is laid separately: a dressed face, a worn arris and a mortar joint, set a little in or out of line.
const octagon = [0, 1, 2, 3].map((i) => [sin(i * PI / 4), cos(i * PI / 4)]);
const planScale = (H) => (H ? () => 1 : (a) => 1 / max(...octagon.map(([s, c]) => abs(sin(a) * s + cos(a) * c))));
/** Collects dressed panels. lod 0 rounded arris, 1 one chamfer, 2 plain faces standing proud of the core. */
function mason(H, lod, seed) {
  const K = planScale(H), pos = [], nrm = [], bake = [], idx = [], fixed = []; let count = 0;
  const shade = (x, y, z) => { const r = hypot(x, z), side = Math.exp(-(((abs(x) - 0.27) / 0.06) ** 2) - (((y - 0.45) / 0.17) ** 2) - ((z / 0.09) ** 2)); return clamp((y < 0.36 ? 0.62 * Math.exp(-(y - 0.142) / 0.035) : 0) + (y > 0.82 && y < 1.03 ? 0.6 * smooth((y - 0.84) / 0.09) : 0) + 0.42 * side + (y > 1.05 && r < 0.27 ? 0.4 * Math.exp(-(y - 1.055) / 0.05) : 0), 0, 0.85); };
  /** map(s, t, d) -> point; s and t run over a w by h panel, d is height above the dressed face. */
  function panel(map, w, h, { fine = true, flat = false, wrap = false, bevel = 0.0088, deep = 0.0115, proud = 0.0055 } = {}) {
    const id = count++, H1 = (k) => hash(id * 13 + k, seed), off = (H1(0) - 0.5) * proud, tone = H1(1), v0 = pos.length / 3, W = w / 2, T = h / 2, b = min(bevel, W * 0.45, T * 0.45), rich = lod === 0 && fine, plain = lod === 2 || (flat && lod === 1);
    const rings = rich ? [[0, -deep], [0.3 * b, -0.42 * deep], [b, 0]] : plain ? [[0.0026, 0]] : [[0, -deep * 0.9], [b * 0.8, 0]], mid = wrap || (rich && w > 0.05);
    let P = 0; rings.forEach(([i, d], q) => {
      const x = W - i, y = T - i, k = min(q ? 0.0055 : 0.003, x * 0.5, y * 0.5), last = q === rings.length - 1, low = !last && q === 0, e = [...(mid ? [[0, -y]] : []), ...(rich ? [[x - k, -y], [x, -y + k], [x, y - k], [x - k, y]] : [[x, -y], [x, y]]), ...(mid ? [[0, y]] : []), ...(rich ? [[-x + k, y], [-x, y - k], [-x, -y + k], [-x + k, -y]] : [[-x, y], [-x, -y]])]; P = e.length;
      e.forEach(([s, t], j) => {
        const chip = q && !plain ? H1(20 + j) ** 3 * 0.0042 : 0, S = s * (1 - chip / W), U = t * (1 - chip / T), D = d + (last ? off - chip * 0.35 : 0), p = map(S, U, D); pos.push(...p);
        if (last) { const z = 0.004, u = map(S + z, U, D).map((v, n) => v - map(S - z, U, D)[n]), v = map(S, U + z, D).map((c, n) => c - map(S, U - z, D)[n]); fixed.push([pos.length / 3 - 1, u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); }
        const o = shade(...p); bake.push(255 * clamp(o + (low ? 0.6 : 0)), 255 * clamp((low ? 0.95 : 0) + max(0, 0.6 - tone) * 0.8), 0, 255 - 255 * clamp((last ? (plain ? 0.1 : 0.34) : low ? 0 : 0.5) + max(0, tone - 0.45) * 0.9));
      });
    });
    for (let q = 1; q < rings.length; q++) for (let j = 0; j < P; j++) { const a = v0 + (q - 1) * P + j, e = v0 + (q - 1) * P + (j + 1) % P; idx.push(a, e, e + P, a, e + P, a + P); }
    const f = v0 + (rings.length - 1) * P; for (let j = 1; j < P - 1; j++) idx.push(f, f + j, f + j + 1);
  }
  const at = (a, r, y) => { const k = r * K(a); return [sin(a) * k, y, cos(a) * k]; };
  /** One block of a course, from angle a0 to a1. radius: number or function of y. */
  const block = (a0, a1, y0, y1, radius, o) => { const ac = (a0 + a1) / 2, rr = typeof radius === 'function' ? radius : () => radius, R = rr((y0 + y1) / 2); panel((s, t, d) => { const y = (y0 + y1) / 2 + t; return at(ac + s / R, rr(y) + d, y); }, (a1 - a0) * R, y1 - y0, o); };
  /** A course over an arc. cuts: joint angles, or a number of blocks with wandering joints. */
  const course = (a0, a1, y0, y1, radius, n, o) => { const J = Array.isArray(n) ? n : Array.from({ length: n + 1 }, (_, i) => a0 + (a1 - a0) * (i + (i && i < n ? (hash(i + n * 7, seed + Math.round(y0 * 900)) - 0.5) * 0.34 : 0)) / n); for (let i = 0; i < J.length - 1; i++) block(J[i], J[i + 1], y0, y1, radius, o); };
  const done = () => { const g = finishGrid(pos, bake, idx); for (const [i, x, y, z] of fixed) { const l = hypot(x, y, z) || 1; g.nrm.set([x / l * 32767, y / l * 32767, z / l * 32767], i * 4); } return g; };
  return { panel, block, course, at, K, done };
}

/** Lays the whole tower. Returns geometry in piece space for the foot, the upper tower and the crown. */
function layTower(H, lod) {
  const TAU = 2 * PI, FA = 0.19 / 0.24, DOOR = 0.262, oct = (k) => (k + 0.5) * PI / 4; // FA: half angle of the sculpted face stones
  // Eight-sided walls: corner stones wrap the arrises, and joints fall on the flats.
  const ring = (m, y0, y1, r, n, turn, o = {}) => { if (H) m.course(turn, turn + TAU, y0, y1, r, n, o); else if (n % 2) for (let i = 0; i < 8; i++) m.block(oct(i) - PI / 8, oct(i) + PI / 8, y0, y1, r, { ...o, wrap: true }); else for (let i = 0; i < 8; i++) { m.block(oct(i) - 0.2, oct(i) + 0.2, y0, y1, r, { ...o, wrap: true }); m.block(oct(i) + 0.2, oct(i) + PI / 4 - 0.2, y0, y1, r, o); } };
  /** Round arc from a0 to a1, or for the octagon the same arc cut at sensible places. */
  const arc = (m, a0, a1, y0, y1, r, n, odd) => { if (H) return m.course(a0, a1, y0, y1, r, n); const J = [a0]; for (let i = -8; i < 16; i++) for (const q of odd ? [oct(i) - 0.2, oct(i) + 0.2] : [oct(i) - PI / 8]) if (q > a0 + 0.13 && q < a1 - 0.13) J.push(q); J.push(a1); J.sort((a, b) => a - b); for (let i = 0; i < J.length - 1; i++) { const corner = [...Array(24).keys()].map((i) => oct(i - 8)).find((c) => c > J[i] + 0.05 && c < J[i + 1] - 0.05); if (corner === undefined) m.block(J[i], J[i + 1], y0, y1, r); else if (abs(corner - (J[i] + J[i + 1]) / 2) < 0.02) m.block(J[i], J[i + 1], y0, y1, r, { wrap: true }); else { m.block(J[i], corner, y0, y1, r); m.block(corner, J[i + 1], y0, y1, r); } } };

  // foot: three battered courses, a doorway at the back
  const F = mason(H, lod, H ? 11 : 47), D = 0.262;
  arc(F, -PI + D, PI - D, 0.139, 0.206, (y) => lerp(0.288, 0.28, (y - 0.142) / 0.064), 12, true); arc(F, -PI + D, PI - D, 0.206, 0.274, (y) => lerp(0.2725, 0.264, (y - 0.206) / 0.068), 11, false);
  { const f = (y) => lerp(0.2625, 0.2545, (y - 0.274) / 0.071); arc(F, -PI + 0.2, PI - 0.2, 0.274, 0.346, f, 12, true); }
  // door surround: jambs and voussoirs standing proud of the wall
  { const z = -DOOR - 0.0215, face = (x, y, d) => [-x, y, z - d - 0.12 * (0.31 - y) + 0.0], w = 0.026, r0 = 0.0475, cy = 0.242, tall = H ? 1 : 1.4;
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const h = 0.0333, y = 0.142 + h * (i + 0.5); F.panel((a, b, d) => face(s * (r0 + w / 2) + a, y + b, d), w, h, { proud: 0.003 }); F.panel((a, b, d) => { const p = face(s * (r0 - d * 0.2), y + b, 0); return [p[0], p[1], p[2] + 0.015 - a * s * 1]; }, 0.03, h, { fine: false, flat: true, proud: 0 }); F.panel((a, b, d) => { const p = face(s * (r0 + w + d * 0.4), y + b, 0); return [p[0], p[1], p[2] + 0.015 + a * s * 1]; }, 0.03, h, { fine: false, flat: true, proud: 0 }); }
    const n = 7; for (let i = 0; i < n; i++) { const c = (i + 0.5) / n * PI, dA = PI / n, up = i === 3 ? 0.007 : 0, pt = (a, r, d) => face(-cos(a) * r, cy + sin(a) * r * (1 + (tall - 1) * (1 - abs(cos(a)))), d); F.panel((a, b, d) => pt(c + a / (r0 + w / 2), r0 + w / 2 + b + (b > 0 ? up : 0), d + up * 0.6), dA * (r0 + w / 2), w, { proud: 0.003, bevel: 0.006 }); if (lod < 1) { F.panel((a, b, d) => { const p = pt(c - a / r0, r0 - d * 0.2, 0); p[2] += 0.015 + b; return p; }, dA * r0, 0.03, { fine: false, flat: true, proud: 0 }); F.panel((a, b, d) => { const p = pt(c + a / (r0 + w), r0 + w + up + d * 0.4, 0); p[2] += 0.015 + b; return p; }, dA * (r0 + w), 0.03, { fine: false, flat: true, proud: 0 }); } } }

  // upper tower: a full course under the belt, four beside and behind the face, one forehead course
  const T = mason(H, lod, H ? 16 : 52), slim = (y) => lerp(0.2478, 0.238, clamp((y - 0.345) / 0.1)), R = 0.2365; ring(T, 0.347, 0.44, slim, H ? 12 : 11, 0.3);
  const loop = (y0, y1, n, odd) => { const j = 0.0095 / R, w = 0.155 / R / 2; arc(T, FA, PI - w, y0, y1, R, n, odd); arc(T, PI + w, TAU - FA, y0, y1, R, n, odd); T.block(PI - w, PI - j, y0, y1, R); T.block(PI + j, PI + w, y0, y1, R); };
  const back = (y0, y1, n, odd) => arc(T, FA, TAU - FA, y0, y1, R, n, odd); back(0.44, 0.546, 10, false); loop(0.546, 0.654, 4, true); back(0.654, 0.767, 9, false); loop(0.767, 0.88, 4, true); ring(T, 0.88, 0.947, R, H ? 11 : 12, H ? 0.27 : 0);

  // crown: parapet, merlons in two halves with an arrow loop between them, coping or swallowtails, corbel table
  const C = mason(H, lod, H ? 20 : 56), N = H ? 6 : 8, CR = H ? 0.328 : 0.318, IN = CR - 0.072, half = (H ? 0.083 : 0.066) / 0.3, slot = 0.0085 / 0.3, soft = { fine: false }, hid = { fine: false, flat: true }, inside = (a0, a1, y0, y1) => { const ac = (a0 + a1) / 2; C.panel((s, t, d) => C.at(ac - s / IN, IN - d, (y0 + y1) / 2 + t), (a1 - a0) * IN, y1 - y0, hid); };
  const end = (a, dir, y0, y1, skew = 0) => C.panel((s, t, d) => C.at(a + dir * d / 0.3, (CR + IN) / 2 - dir * s, (y0 + y1) / 2 + t * (1 + skew)), CR - IN, y1 - y0, hid);
  const top = (a0, a1, y, r0 = IN, r1 = CR, slope = null) => { const ac = (a0 + a1) / 2, rm = (r0 + r1) / 2; C.panel((s, t, d) => { const a = ac + s / rm; return C.at(a, rm - t, (slope ? slope(a) : y) + d); }, (a1 - a0) * rm, r1 - r0, { fine: false, deep: 0.007 }); };
  if (H) C.course(PI / N, PI / N + TAU, 1.061, 1.152, CR, 12); else for (let i = 0; i < 8; i++) { C.block(oct(i) - 0.2, oct(i) + 0.2, 1.061, 1.152, CR, { wrap: true }); C.block(oct(i) + 0.2, oct(i) + PI / 4 - 0.2, 1.061, 1.152, CR); }
  for (let i = 0; i < N; i++) {
    const c = i / N * TAU, a0 = c - half, a1 = c + half, g1 = c + TAU / N - half; top(a1, g1, 1.152); if (lod < 2) inside(a0, a1, 1.056, 1.152); if (lod < 2) inside(a1, g1, 1.056, 1.152);
    const mid = 1.214, hi = H ? 1.274 : 1.226;
    for (const [p, q] of [[a0, c - slot], [c + slot, a1]]) {
      const cs = H ? [[1.152, mid], [mid, hi]] : [[1.152, hi]];
      for (const [y0, y1] of cs) { C.block(p, q, y0, y1, CR, soft); inside(p, q, y0, y1); if (lod < 1) { end(p < c - slot ? c - slot : c + slot, p < c - slot ? 1 : -1, y0, y1); } end(p < c - slot ? a0 : a1, p < c - slot ? -1 : 1, y0, y1); }
      if (!H) { // swallowtail: the horn rises to the outside of the merlon
        const m = p < c ? c - 0.0005 : c + 0.0005, out = p < c ? a0 : a1, lowA = min(m, out), highA = max(m, out), slope = (a) => 1.24 + 0.056 * smooth(abs(a - c) / half) , ac = (lowA + highA) / 2, tall = (a, t) => lerp(hi, slope(a), t + 0.5);
        C.panel((s, t, d) => { const a = ac + s / CR; return C.at(a, CR + d, tall(a, t / 0.05)); }, (highA - lowA) * CR, 0.05, soft); C.panel((s, t, d) => { const a = ac - s / IN; return C.at(a, IN - d, tall(a, t / 0.05)); }, (highA - lowA) * IN, 0.05, hid);
        const dir = p < c ? -1 : 1; C.panel((s, t, d) => C.at(out + dir * d / 0.3, (CR + IN) / 2 - dir * s, lerp(hi, 1.296, t / 0.07 + 0.5)), CR - IN, 0.07, hid); top(lowA, highA, 0, IN, CR, slope);
      }
    }
    if (H) { const x0 = a0 - 0.026, x1 = a1 + 0.026, r0 = IN - 0.008, r1 = CR + 0.009, ac = c, rm = (r0 + r1) / 2; // weathered coping
      C.block(x0, x1, 1.272, 1.287, r1, { fine: false, deep: 0.004 }); C.panel((s, t, d) => C.at(ac - s / r0, r0 - d, 1.2795 + t), (x1 - x0) * r0, 0.015, { fine: false, flat: true, deep: 0.004 });
      for (const [a, dir] of [[x0, -1], [x1, 1]]) C.panel((s, t, d) => C.at(a + dir * d / 0.3, rm - dir * s, lerp(1.272, 1.3005 - abs(s) * 0.36, t / 0.02 + 0.5)), r1 - r0, 0.02, { fine: false, flat: true, wrap: true, deep: 0.004, proud: 0.002 });
      for (const [q0, q1] of [[r0, rm], [rm, r1]]) { const qm = (q0 + q1) / 2; C.panel((s, t, d) => { const r = qm - t; return C.at(ac + s / rm, r, 1.301 - abs(r - rm) * 0.36 + d); }, (x1 - x0) * rm, q1 - q0, { fine: false, deep: 0.003, proud: 0.002, bevel: 0.005 }); }
      if (lod < 1) for (const q of [CR + 0.004, IN - 0.004]) C.panel((s, t, d) => C.at(ac - s / q, q + t, 1.272 - d), (x1 - x0) * q, 0.012, { fine: false, flat: true, deep: 0 }); }
  }
  // mortar cores behind the blocks, necking and roll moulding, and flagstones on the roof
  const S0 = [40, 20, 14][lod], core = (prof, a0 = 0, a1 = TAU, o = 0) => { const seg = H ? S0 : 16, n = Math.ceil(seg * (a1 - a0) / TAU), an = H ? Array.from({ length: n + 1 }, (_, i) => a0 + (a1 - a0) * i / n) : [a0, ...[...Array(8).keys()].flatMap((i) => (lod < 2 ? [oct(i) - 0.035, oct(i) + 0.035] : [oct(i)])).flatMap((a) => [a - TAU, a]).sort((a, b) => a - b).filter((a) => a > a0 + 0.02 && a < a1 - 0.02), a1], pts = [], b = [], ix = [], w = an.length, K8 = (a) => (lod < 2 && !H ? min(C.K(a), 1.0705) : C.K(a)); prof.forEach(([r, y, occ = 110, cav = 90, wear = 0], j) => an.forEach((a, i) => { pts.push(sin(a) * r * K8(a), y, cos(a) * r * K8(a)); b.push(occ, cav, 0, 255 - wear); if (j && i) { const c = j * w + i, d = c - w; ix.push(d - 1, d, c, d - 1, c, c - 1); } })); return finishGrid(pts, b, ix, a1 - a0 > 6.28 ? w : 0); };
  const G = 0.0088, body = [F.done(), core([[0.288 - G, 0.13], [0.2545 - G, 0.346]], -PI + 0.2, PI - 0.2), ...(lod > 1 ? [] : [core([[0.2545 - G, 0.338], [0.2545 - G, 0.347], [0.226, 0.348, 220], [0.226, 0.4, 230, 160], [0.002, 0.4, 230]])])], torso = [T.done(), core([[0.2478 - G, 0.335], [0.238 - G, 0.445]]), ...(lod < 2 ? [core([[R - G, 0.43], [R - G, 0.89]], FA - 0.06, TAU - FA + 0.06), core([[0.186, 0.43, 255, 255], [0.186, 0.89, 255, 255]], -FA - 0.1, FA + 0.1)] : [core([[0.224, 0.43], [0.224, 0.89]])]), core([[0.15, 0.868, 200], [R - G - 0.0006, 0.868], [R - G - 0.0006, 0.955], [0.221, 0.957, 200], [0.221, 1.0, 230, 160], [0.002, 1.0, 230]].slice(lod > 1 ? 1 : 0, lod > 1 ? 3 : 6))];
  const neck = [[0.225, 0.9435, 200, 60], [0.2475, 0.9435, 130, 0], [0.2515, 0.947, 60, 0, 90], [0.2515, 0.9595, 60, 0, 90], [0.247, 0.965, 140, 40], [0.247, 1.0, 170, 50], [0.255, 1.03, 200, 80], [0.302, 1.037, 190, 60], [CR + 0.008, 1.0385, 90, 0], [CR + 0.014, 1.0455, 20, 0, 110], [CR + 0.014, 1.0525, 0, 0, 110], [CR + 0.007, 1.0595, 30, 0, 40], [CR - G, 1.063, 160, 200], [CR - G, 1.146, 90], [IN + G, 1.146, 90], [IN + G, 1.056, 150], [0.002, 1.056, 120, 60]];
  const crown = [C.done(), core(neck.filter((_, j) => lod === 0 || (lod === 1 ? ![1, 5, 8, 11].includes(j) : [0, 7, 10, 12, 13, 14, 15, 16].includes(j))))];
  if (lod === 0) { const f = mason(H, 0, 5); for (let i = 0; i < 10; i++) { const a = (i + 0.3) / 10 * TAU; f.panel((s, t, d) => f.at(a + s / 0.19, 0.185 - t, 1.057 + d), TAU / 10 * 0.19, 0.13, { fine: false, deep: 0.004, proud: 0.003 }); } crown.push(f.done()); }
  // corbels
  if (lod < 2) { const NC = H ? 18 : 16, dr = H ? 0 : -0.006, prof = lod ? [[0.25, 0.958], [0.271, 0.978], [0.303, 1.0], [0.32, 1.041]] : [[0.25, 0.957], [0.264, 0.96], [0.271, 0.967], [0.274, 0.986], [0.292, 0.99], [0.301, 0.997], [0.304, 1.016], [0.315, 1.021], [0.32, 1.041]], w = 0.021, pts = [], b = [], ix = [], cols = lod ? [[-w, 0], [w, 0]] : [[-w, -0.0045], [-w + 0.0045, 0], [w - 0.0045, 0], [w, -0.0045]], nc = cols.length;
    for (let i = 0; i < NC; i++) { const a = (i + (H ? 0 : 0.5)) / NC * TAU, S = sin(a), Q = cos(a), k = C.K(a), jig = 1 + (hash(i, 77) - 0.5) * 0.14, tn = hash(i, 78), v0 = pts.length / 3, put = (x, y, r, occ, cav, wear) => { pts.push(S * r * k + Q * x * jig, y, Q * r * k - S * x * jig); b.push(occ, clamp(cav + max(0, 0.6 - tn) * 0.5) * 255, 0, 255 - 255 * wear); };
      prof.forEach(([r, y], j) => cols.forEach(([x, d]) => put(x, y - d * -0.6, r + dr + d, 20 + 60 * (y - 0.958) / 0.08, 0, d || lod ? 0.35 : 0.1))); for (let j = 1; j < prof.length; j++) for (let c = 1; c < nc; c++) { const q = v0 + j * nc + c, o = q - nc; ix.push(o - 1, o, q, o - 1, q, q - 1); }
      for (const [side, c] of [[-1, 0], [1, nc - 1]]) { const s0 = pts.length / 3; put(side * w, 1.041, 0.24, 230, 0.6, 0); prof.forEach(([r, y]) => put(side * w, y, r + dr + cols[c][1], 90, 0.05, 0)); for (let j = 1; j < prof.length; j++) side < 0 ? ix.push(s0, s0 + j, s0 + j + 1) : ix.push(s0, s0 + j + 1, s0 + j); } }
    crown.push(finishGrid(pts, b, ix)); }
  return { body, torso, crown };
}

const shifted = (g, d) => { for (let i = 0; i < g.pos.length; i++) g.pos[i] += d[i % 3]; return g; };
const joined = new Map();
/** Join parts by finish, in piece space, and bind each part to its bone. Stone gets its block-to-block tone here. */
function assemble(file, lod) {
  const k = `${file.header.name}.${lod}`; if (joined.has(k)) return joined.get(k);
  const { pivots, meta, parts, name } = file.header, groups = {}, H = name.includes('hearth');
  for (const r of parts) { if (r.name.startsWith('core') || (lod && r.name === 'plinth')) continue; // cores only cast occlusion in the bake; far plinths are turned exactly
    const g = file.geometries[r.name]; (groups[r.material] ??= []).push({ pivot: r.pivot, pos: g.attributes.position.array, nrm: g.attributes.normal.data.array, bake: g.attributes.bake.array, idx: g.index.array }); }
  groups.eyes = ['L', 'R'].map((s) => ({ pivot: `eye${s}`, ...eyeball(meta.eyeR, lod) }));
  const seg = [48, 32, 16][lod], put = (role, pivot, g) => (groups[role] ??= []).push({ pivot, ...g }), laid = layTower(H, lod);
  for (const [pivot, list] of Object.entries(laid)) for (const g of list) put('stone', pivot, shifted(g, [0, -pivots[pivot].at[1], 0]));
  for (const s of ['L', 'R']) put('stone', 'lids', shifted(lidShell(meta.eyeR, lod, (s === 'L' ? 1 : -1) * (H ? -0.08 : 0.2)), [(s === 'L' ? 1 : -1) * meta.eye[0], 0, 0]));
  if (lod) put('body', 'body', turned([[0.374, 0.0, 150], [0.389, 0.015, 60, 0, 60], [0.386, 0.036, 40, 0, 60], [0.367, 0.043, 170, 120], [0.367, 0.07, 150, 120], [0.38, 0.08, 40, 0, 60], [0.371, 0.1, 60], [0.355, 0.105, 170, 120], [0.36, 0.132, 40, 0, 90], [0.355, 0.142, 60, 0, 60], [0.24, 0.142, 190, 60]].filter((_, j) => lod === 1 ? ![2, 6].includes(j) : [1, 3, 4, 5, 7, 8, 10].includes(j)), lod === 1 ? 28 : 14));
  for (const s of ['L', 'R']) { // forged wrist bands: a square hoop with raised lips
    const c = lod === 0 ? 3 : 2, hx = 0.0645, hz = 0.0665, q = 0.013, rows = lod === 0 ? [[-0.034, -0.015, 230], [0, -0.019, 60, 90], [0.0025, -0.016, 20, 120], [0.0025, -0.0115, 20, 40], [0, -0.0095, 120], [0, 0.0095, 120], [0.0025, 0.0115, 20, 40], [0.0025, 0.016, 10, 120], [0, 0.019, 30, 90], [-0.034, 0.017, 220]] : [[-0.034, -0.018, 230], [0, -0.018, 60], [0, 0.018, 30], [-0.034, 0.017, 220]].slice(lod - 1, lod === 1 ? 4 : 3), ring = [], pts = [], b = [], idx = [];
    for (let k = 0; k < 4; k++) for (let i = 0; i < c; i++) { const sx = Math.sign(sin((k + 0.5) * PI / 2)), sz = Math.sign(cos((k + 0.5) * PI / 2)), f = (k + i / (c - 1)) * PI / 2; ring.push([sx * (hx - q) + sin(f) * q, sz * (hz - q) + cos(f) * q, sin(f), cos(f)]); }
    ring.push(ring[0]); const tilt = meta.wristTilt, m = s === 'L' ? 1 : -1, W = meta.wrist, at = pivots[`fore${s}`].at;
    rows.forEach(([o, y, occ, wear = 0], j) => ring.forEach(([x, z, nx, nz], i) => { const X = x + nx * o, Z = z + nz * o; pts.push(m * W[0] + X - at[0], W[1] - 0.002 + y * cos(tilt) - Z * sin(tilt) - at[1], W[2] + y * sin(tilt) + Z * cos(tilt) - at[2]); b.push(occ, occ > 100 ? 90 : 0, 0, 255 - wear); if (j && i) { const e = j * ring.length + i, d = e - ring.length; idx.push(d - 1, d, e, d - 1, e, e - 1); } }));
    put('metalDark', `fore${s}`, finishGrid(pts, b, idx, ring.length));
  }
  put('felt', 'body', turned([[0.002, 0, 40], [0.355, 0, 40]], [28, 16, 10][lod]));
  if (lod < 2) put('enamel', 'body', turned(lod ? [[0.3685, 0.044, 200], [0.3685, 0.069, 200]] : [[0.367, 0.0435, 230], [0.3695, 0.0465, 90], [0.3695, 0.0665, 90], [0.367, 0.0695, 230]], seg));
  if (H) put('metalDark', 'torso', shifted(turned([[0.249, 0.329, 200], [0.264, 0.3295, 120], [0.2672, 0.333, 40, 0, 120], [0.2645, 0.3375, 60, 120], [0.2618, 0.3395, 120, 230], [0.2618, 0.3645, 90, 230], [0.2645, 0.3665, 40, 120], [0.2672, 0.371, 10, 0, 160], [0.264, 0.3745, 60], [0.246, 0.375, 220]].filter((_, j) => lod === 0 || (lod === 1 ? [0, 2, 4, 5, 7, 9] : [2, 7, 9]).includes(j)), seg), [0, -0.345, 0]));
  const out = {};
  for (const [role, list] of Object.entries(groups)) {
    const nv = list.reduce((a, q) => a + q.pos.length / 3, 0), ni = list.reduce((a, q) => a + q.idx.length, 0), pos = new Float32Array(nv * 3), nrm = new Int16Array(nv * 4), bake = new Uint8Array(nv * 4), si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, t = 0;
    for (const q of list) {
      const n = q.pos.length / 3, at = pivots[q.pivot].at, bone = BONES.indexOf(q.pivot); if (bone < 0) throw new Error(`rook: no bone for pivot ${q.pivot}`);
      nrm.set(q.nrm, v * 4); bake.set(q.bake, v * 4); for (let i = 0; i < q.idx.length; i++) idx[t + i] = q.idx[i] + v;
      for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) pos[(v + i) * 3 + c] = q.pos[i * 3 + c] + at[c]; si[(v + i) * 4] = bone; sw[(v + i) * 4] = 255; }
      v += n; t += q.idx.length;
    }
    // The bake stores a tone per block in the unused low range of the paint channel: dark blocks take grime, pale ones wear.
    if (role === 'stone') for (let i = 0; i < nv; i++) { const o = i * 4, b = bake[o + 2]; if (b > 97) continue; const f = b / 94; bake[o + 1] = min(255, bake[o + 1] + max(0, 0.6 - f) * 210); bake[o + 3] = max(0, bake[o + 3] - max(0, f - 0.45) * 260); bake[o + 2] = 0; }
    const g = new THREE.BufferGeometry(); g.name = `${k}/${role}`; const set = (n, a, s, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, norm));
    set('position', pos, 3); set('normal', nrm, 4, true); set('bake', bake, 4, true); set('skinIndex', si, 4); set('skinWeight', sw, 4, true); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingBox(); g.computeBoundingSphere(); out[role] = g;
  }
  joined.set(k, out); return out;
}

export async function createRook(opts = {}) {
  const { court = 'hearth', quality = 'high' } = opts, H = court === 'hearth', url = (l) => new URL(`../../assets/rook/rook-${court}.lod${l}.vcm`, import.meta.url).href;
  const first = opts.lod ?? { high: 1, medium: 1, low: 2 }[quality] ?? 1, file = await loadVcm(url(first)), { pivots, meta } = file.header;
  const rig = await createRig({ ...opts, court, type: 'rook', pivots: Object.fromEntries(Object.entries(pivots).map(([k, v]) => [k, { at: v.at, parent: v.parent ?? 'motion' }])), lod: first }), P = rig.pivots, { turn, shift } = rig;
  Object.assign(rig.anchors, file.header.anchors);
  const finish = (role) => { const f = FINISH[court][role]; return f ? material(f[0], { quality, seed: rig.variant % 4, tag: `rook-${court}-${role}`, ...f[1] }) : rig.mats.get(role); };

  rig.root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONES.map((b) => P[b])), swap = (geos) => { for (const [role, g] of Object.entries(geos)) rig.meshes[role].geometry = g; };
  for (const [role, g] of Object.entries(assemble(file, first))) {
    const m = new THREE.SkinnedMesh(g, finish(role)); m.name = role; m.castShadow = m.receiveShadow = true;
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.65, 0), 1.25); m.boundingBox = new THREE.Box3(new THREE.Vector3(-0.41, 0, -0.41), new THREE.Vector3(0.41, 1.3, 0.41));
    P.motion.add(m); m.updateMatrixWorld(true); m.bind(skeleton, m.matrixWorld); rig.meshes[role] = m;
  }
  const setLod0 = rig.setLod; let want = first;
  rig.setLod = async (l) => { l = clamp(Math.round(l), 0, 2); want = l; const f = await loadVcm(url(l)); if (want !== l) return; await setLod0(l); swap(assemble(f, l)); };
  const dispose0 = rig.dispose; rig.dispose = () => { skeleton.dispose(); dispose0(); };

  // ------------------------------------------------------------------ pose helpers
  const seed = rig.variant * 5 + (H ? 2 : 31), beat = (p, at, len, cycles = 2) => (p <= at || p >= at + len ? 0 : settle((p - at) / len, cycles, 3) * min(1, (p - at) / (len * 0.06)));
  /** Side -1 right, 1 left. up: shoulder forward and up. curl: elbow. out: away from the wall. */
  const arm = (side, up, curl = 0, out = 0, wrist = 0) => { const k = side > 0 ? 'L' : 'R'; turn(`arm${k}`, -up, 0, side * out); turn(`fore${k}`, -curl, 0, 0); turn(`hand${k}`, -wrist, 0, 0); };
  const arms = (up, curl, out, wrist) => { arm(1, up, curl, out, wrist); arm(-1, up, curl, out, wrist); };
  /** frown > 0 drives the inner ends of the lintel down, < 0 lifts them in worry. */
  const brows = (frown, lift = 0, skew = 0) => { for (const s of [1, -1]) { turn(`brow${s > 0 ? 'L' : 'R'}`, 0, 0, s * 0.17 * frown); shift(`brow${s > 0 ? 'L' : 'R'}`, -s * 0.004 * max(0, frown), 0.012 * (lift + s * skew) - 0.005 * max(0, frown), 0); } };
  const lids = (shut) => turn('lids', 0.8 * shut, 0, 0);
  const gaze = (yaw, pitch) => { turn('eyeL', pitch, yaw, 0); turn('eyeR', pitch, yaw, 0); turn('lids', pitch * 0.7, 0, 0); };
  const jaw = (open) => { turn('jaw', 0.21 * open, 0, 0); shift('jaw', 0, -0.026 * open, 0.004 * open); };
  const lip = (snarl) => { shift('lip', 0, 0.006 * snarl, 0); turn('lip', -0.05 * snarl, 0, 0); };
  /** The parapet is only bedded on the wall: it hops and rattles when the tower stops hard. */
  const crown = (hop, tiltX = 0, tiltZ = 0, twist = 0) => { shift('crown', 0, hop, 0); turn('crown', tiltX, twist, tiltZ); };
  const keysSwing = (x, z = 0) => turn('keys', min(0, x), 0, z);

  // ---- the lowest point of the posed figure, from points baked on the outside of the stones
  const feel = Object.entries(meta.feelers).map(([b, pts]) => [b, pts.map((q) => new THREE.Vector3(q[0] - pivots[b].at[0], q[1] - pivots[b].at[1], q[2] - pivots[b].at[2]))]), M = new THREE.Matrix4(), tmp = new THREE.Vector3(), axis = new THREE.Vector3(), qt = new THREE.Quaternion();
  function ground() {
    let low = 1e9; for (const [b, pts] of feel) { M.identity(); for (let o = P[b]; o !== rig.root; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); } for (const q of pts) low = min(low, tmp.copy(q).applyMatrix4(M).y); }
    return max(0, -low);
  }
  /** Tip the whole tower towards a root-space direction, resting on the rim of its base. */
  const tip = (ux, uz, a) => { P.motion.quaternion.premultiply(qt.setFromAxisAngle(axis.set(uz, 0, -ux), a)); };
  const stop = 0.86;

  return definePiece(rig, {
    timing: { move: (d) => 1.5 + 0.8 * d, attack: 3.0, attackHit: 0.56, captured: 3.2, celebrate: 3.6 },

    // Stone does not fidget. The eyes sweep the board like a watchman's, the lids fall now and then, the jaw grinds.
    idle(t) {
      const b = sin(t * 2 * PI / 7.5 + seed), n = floor(t / 3.1), look = (i) => (hash(i, seed) - 0.5) * 0.62, m = smoother((t / 3.1 - n) / 0.34), g = lerp(look(n - 1), look(n), m);
      const L = 13, k = floor(t / L), u = t - k * L - 2 - 6 * hash(k, seed + 3), chew = u > 0 && u < 2.2 ? sin(PI * u / 2.2) : 0, wary = hash(k, seed + 4) < 0.6 ? pulse(u, 0, 0.5, 2.6, 3.6) : 0;
      turn('torso', 0.004 * b, 0.05 * wander(t * 0.13, seed + 7) + 0.1 * g, 0.003 * sin(t * 0.41 + seed)); gaze(g * 0.6, 0.05 * wander(t * 0.23, seed + 11));
      lids(max(0.06 * b + 0.04, blink(t * 0.62, seed, 3.4)) - 0.12 * wary); brows(0.12 * b + 0.75 * wary, -0.2 * wary, 0.35 * wander(t * 0.19, seed + 13));
      jaw(0.06 + 0.05 * b + 0.16 * chew * (0.5 + 0.5 * sin(u * 7))); shift('jaw', 0.0035 * chew * sin(u * 3.5), 0, 0); lip(0.3 * chew);
      arm(1, 0.012 * b, 0.02 + 0.02 * b, 0.004); arm(-1, 0.012 * b, 0.02 - 0.02 * b, 0.004); keysSwing(-0.012 + 0.012 * sin(t * 1.3), 0.03 * sin(t * 0.9 + seed));
    },

    // The upper tower turns on its string course; the eyes get there first.
    lookAt(target, amount = 1) {
      const dx = target[0], dz = target[2], dy = target[1] - meta.eye[1], full = clamp(atan2(dx, dz), -2.2, 2.2), yaw = clamp(full * 0.78, -1.25, 1.25), pitch = clamp(-atan2(dy, hypot(dx, dz)), -0.45, 0.5), a = clamp(amount), body = smoother(span(a, 0.12, 1)), eye = smooth(span(a, 0, 0.45));
      turn('torso', clamp(pitch, -0.12, 0.12) * 0.5 * body, yaw * body, 0); gaze(clamp(full - yaw * body, -0.42, 0.42) * eye, clamp(pitch * 0.8, -0.3, 0.34) * eye); brows(0.45 * a, 0.25 * a * (pitch < 0 ? 1 : 0)); keysSwing(0, 0.05 * sin(a * PI));
    },

    // He sets his jaw, faces the line and grinds down it in heavy surges. Nothing slows him until he stops, all at once.
    move(p, { dx = 0, dz = 0 } = {}) {
      const D = hypot(dx, dz); if (!D) return; const h = rig.heading(dx, dz), ux = dx / D, uz = dz / D, n = max(1, Math.round(D / 0.5)), u = span(p, 0.17, stop);
      const w = 0.16, run = u < w ? u * u / (2 * w) : u - w / 2, e0 = run / (1 - w / 2), e = clamp(e0 - 0.62 * sin(2 * PI * n * e0) / (2 * PI * n)), push = pulse(p, 0.13, 0.21, stop - 0.005, stop + 0.03), surge = sin(PI * n * e0) ** 2 * push;
      const face = pulse(p, 0.01, 0.15, 0.88, 1, smoother), ty = clamp(h, -1.35, 1.35) * face, back = pulse(p, 0.05, 0.14, 0.17, 0.24), halt = beat(p, stop, 0.14, 2), rum = sin(p * D * 95) * push, step = sin(PI * n * e0) * push;
      rig.travel(dx, dz, e); const fwd = -0.035 * back + 0.035 * push + 0.03 * surge; turn('torso', cos(h - ty) * fwd, ty + 0.0035 * rum, -sin(h - ty) * fwd); turn('motion', 0, 0.0035 * rum, 0);
      const nose = p > stop ? 0.055 * sin(PI * span(p, stop, stop + 0.07)) - 0.012 * sin(PI * span(p, stop + 0.07, stop + 0.105)) : 0; if (nose) { tip(ux, uz, nose); shift('motion', 0, BASE_R * sin(abs(nose)), 0); }
      const guard = pulse(p, 0.06, 0.18, stop + 0.02, 0.98, smoother); arm(1, 0.3 * guard + 0.17 * step, 0.95 * guard - 0.12 * step, 0.03 * guard, 0.1 * guard); arm(-1, 0.3 * guard - 0.17 * step, 0.95 * guard + 0.12 * step, 0.03 * guard, 0.1 * guard);
      crown(0.0022 * abs(rum) + 0.02 * max(0, sin(PI * span(p, stop + 0.012, stop + 0.075))) + 0.004 * max(0, sin(PI * span(p, stop + 0.075, stop + 0.105))), -cos(h - ty) * 0.02 * push + cos(h - ty) * 0.035 * halt, sin(h - ty) * 0.02 * push - sin(h - ty) * 0.035 * halt, 0.02 * halt);
      brows(1.0 * pulse(p, 0.02, 0.12, 0.87, 1) + 0.25 * surge, 0); lids(0.12 * push + 0.6 * max(0, halt)); gaze(clamp(h - ty, -0.4, 0.4) * pulse(p, 0, 0.05, 0.85, 0.98), 0.02 * push); jaw(0.1 * pulse(p, 0.03, 0.1, 0.13, 0.2) + 0.3 * max(0, halt)); lip(0.8 * push); keysSwing(-0.3 * back - 0.35 * max(0, halt) - 0.06 * surge, 0.1 * rum);
    },

    // Dunstan lifts both fists and brings them down together. Skerrow winds his whole upper tower round behind one.
    attack(p, { dx = 0, dz = 0 } = {}) {
      const D = hypot(dx, dz) || 1e-6, h = rig.heading(dx, dz), hit = 0.56, near = max(0, 1 - 0.8 / D), face = pulse(p, 0.03, 0.2, 0.8, 0.98, smoother), e = key(p, [0, 0], [0.12, 0], [0.4, near * 0.94, smoother], [0.48, near * 0.9], [hit, near, easeIn], [0.67, near], [0.89, 1, smoother], [1, 1]);
      const raise = pulse(p, 0.15, 0.41, 0.47, hit, smoother), blow = key(p, [0.47, 0], [hit, 1, easeIn], [0.66, 0.96], [0.82, 0, smoother]), jar = beat(p, hit, 0.13, 2), grind = pulse(p, 0.14, 0.24, 0.34, 0.42) + pulse(p, 0.69, 0.76, 0.84, 0.9), rum = sin(p * 170) * grind, set = pulse(p, 0.02, 0.14, 0.72, 0.95);
      rig.travel(dx, dz, e); turn('motion', 0, h * face + 0.0035 * rum, 0);
      const lean = -0.05 * raise + 0.075 * blow + 0.012 * jar; turn('body', lean, 0, 0); shift('motion', 0, BASE_R * sin(abs(lean)), 0);
      if (H) { turn('torso', -0.05 * raise + 0.07 * blow, 0, 0); arms(1.72 * raise + 1.12 * blow, 1.12 * raise + 0.18 * blow, 0.07 * raise + 0.03 * blow, 0.2 * raise - 0.15 * blow); }
      else { turn('torso', -0.03 * raise + 0.05 * blow, -0.62 * raise + 0.52 * blow, 0); arm(-1, -0.5 * raise + 1.42 * blow, 1.75 * raise + 0.1 * blow, 0.05 * raise, -0.1 * blow); arm(1, 0.55 * raise + 0.25 * blow, 1.15 * raise + 1.35 * blow, 0.04 * (raise + blow), 0.1 * (raise + blow)); gaze(0.4 * raise - 0.3 * blow, 0); }
      crown(0.002 * abs(rum) + 0.03 * max(0, sin(PI * span(p, hit + 0.005, hit + 0.085))) + 0.007 * max(0, sin(PI * span(p, hit + 0.085, hit + 0.125))), 0.03 * raise - 0.045 * jar, 0, (H ? 0.015 : -0.05) * jar);
      brows(1.35 * set, 0.4 * raise); lids(-0.12 * raise + 0.2 * set + 0.5 * max(0, jar)); gaze(0, H ? -0.08 * raise + 0.16 * blow : 0.03 * set); jaw(0.95 * raise + 0.4 * blow + 0.2 * abs(jar)); lip(1.2 * set); keysSwing(-0.12 * raise - 0.4 * abs(jar) - 0.1 * blow, 0.06 * rum);
    },

    // He refuses to fall. The first shove rocks him and he slams back down; the second takes him over like a wall.
    captured(p, { dx = 0, dz = 0 } = {}) {
      const D = hypot(dx, dz), ux = D ? dx / D : 0.94, uz = D ? dz / D : 0.34, END = 1.6, r1 = 0.15 * key(p, [0, 0], [0.05, 0.7, easeOut], [0.1, 1], [0.19, 0, easeIn]) - 0.022 * sin(PI * span(p, 0.19, 0.24)), slam = beat(p, 0.19, 0.12, 2), r2 = 0.13 * ramp(p, 0.33, 0.45, easeOut) - 0.012 * pulse(p, 0.45, 0.48, 0.5, 0.53), fall = span(p, 0.51, 0.8), down = p > 0.8 ? (p - 0.8) / 0.2 : 0, bounce = down ? 0.05 * abs(sin(down * PI * 2)) * (1 - down) ** 2 : 0;
      const a = r1 + r2 + (END - 0.13) * fall ** 2.4 - bounce, defy = pulse(p, 0.16, 0.23, 0.36, 0.46), fear = ramp(p, 0.44, 0.54), out = ramp(p, 0.8, 0.92), land = beat(p, 0.8, 0.16, 2);
      const brace = 0.05 * (r1 / 0.15 + fear * (1 - out)); turn('torso', -brace * uz, 0, brace * ux); // he leans back against the fall
      brows(1.2 * defy - 1.35 * fear * (1 - 0.35 * out), 1.0 * fear * (1 - out) + 0.5 * pulse(p, 0, 0.04, 0.1, 0.18)); lids(-0.2 * pulse(p, 0, 0.04, 0.12, 0.2) + 0.15 * defy - 0.25 * fear * (1 - out) + 0.97 * out); jaw(0.5 * pulse(p, 0, 0.04, 0.1, 0.17) + 0.9 * fear * (1 - 0.45 * out) + 0.3 * abs(slam)); lip(defy); gaze(0, -0.2 * fear * (1 - out));
      const flail = fear * (1 - out); arms(0.35 * defy + 0.75 * flail + 0.16 * out, 0.8 * defy + 0.6 * flail + 0.12 * out, 0.03 * (defy + flail)); keysSwing(-0.35 * abs(slam) - 0.2 * flail - 0.2 * abs(land), 0.12 * land);
      crown(0.018 * max(0, sin(PI * span(p, 0.195, 0.26))) + 0.021 * ramp(p, 0.79, 0.84, easeOut), 0.045 * out * (H ? 1 : -1), 0.035 * out + 0.03 * slam, 0.16 * out);
      tip(ux, uz, a); const edge = (q) => BASE_R * (1 - cos(q)), s = edge(max(0, a)) - edge(END) * clamp(a / END); rig.travel(dx, dz, 0.12 * ramp(p, 0, 0.12, easeOut) + 0.88 * ramp(p, 0.3, 0.8)); shift('motion', ux * s, 0, uz * s); shift('motion', 0, ground(), 0);
    },

    // Two blows on his own plinth that make the battlements jump, and one short nod.
    celebrate(p) {
      const h1 = 0.3, h2 = 0.55, r1 = key(p, [0.04, 0], [0.22, 1, smoother], [0.25, 1], [h1, 0, easeIn]), r2 = key(p, [0.37, 0], [0.48, 1, smoother], [0.505, 1], [h2, 0, easeIn]), r = r1 + r2, j = beat(p, h1, 0.11) + beat(p, h2, 0.13), up = pulse(p, 0.02, 0.18, 0.86, 0.98), nod = pulse(p, 0.72, 0.79, 0.82, 0.91);
      turn('torso', -0.055 * r + 0.03 * abs(j) + 0.075 * nod, 0.1 * r1 - 0.1 * r2, 0); arms(0.95 * r, 1.15 * r, 0.05 * r, 0.1 * r); const hop = (at, k) => k * max(0, sin(PI * span(p, at + 0.004, at + 0.075))) + k * 0.25 * max(0, sin(PI * span(p, at + 0.075, at + 0.11)));
      crown(hop(h1, 0.032) + hop(h2, 0.045), 0.03 * j, 0.02 * j, 0.03 * j); brows(0.7 * r - 0.5 * nod - 0.2 * up, 0.9 * up); lids(-0.08 * up + 0.55 * max(0, j) + 0.75 * nod); jaw(0.95 * r + 0.25 * up + 0.2 * abs(j)); lip(1.1 * up); gaze(0, 0.1 * nod); keysSwing(-0.35 * abs(j) - 0.1 * r, 0.1 * j);
    },
  });
}
