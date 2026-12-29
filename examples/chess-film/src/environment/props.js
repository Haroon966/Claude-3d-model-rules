// Everything that stands on the workbench. Sizes follow one board square = 5.5 cm.
import * as THREE from 'three';
import { box, cull, lathe, tube, plate, sheet, sphere, ring, torus, screw, join, place, paint, dark, bend } from './kit.js';

const PI = Math.PI, lin = (h) => new THREE.Color(h);
/** Tint that turns a neutral base colour into the wanted one. */
export const tintTo = (hex, base = 0x8c8c8c) => { const a = lin(hex), b = lin(base); return [a.r / b.r, a.g / b.g, a.b / b.b].map((x) => Math.min(2, x)); };
export const LEATHERS = [0x5a2018, 0x2c3b2c, 0x24364a, 0x4a3220, 0x6b4a2a, 0x3a2430, 0x2b2622, 0x74553a, 0x4d1f1d, 0x364238];
const circle = (r, n, cx = 0, cy = 0, a0 = 0, a1 = PI * 2) => Array.from({ length: n }, (_, k) => { const a = a0 + (a1 - a0) * k / (a1 - a0 >= PI * 2 - 1e-6 ? n : n - 1); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });

/** Bound book. Spine at x = 0 facing -x, height along y, thickness along z. fine: raised bands, labels, worn boards. */
export function book(K, w, h, t, { color = 0x5a2018, fine = true, bands = 4, label = 0x2a1410, edge, block = false } = {}) {
  const tint = tintTo(color), bt = Math.min(0.11, t * 0.14), o = { tint, edge }, sp = 0.16 * t + 0.03, seg = fine ? 10 : K.low ? 4 : 6;
  for (const s of [-1, 1]) K.add('book', fine ? box(w - 0.14, h, bt, 0.03, 0.7) : cull(box(w - 0.14, h, bt, 0.03), [0, 0, -s], [1, 0, 0], [0, -1, 0]), { ...o, at: [w / 2 + 0.07, 0, s * (t - bt) / 2] });
  const arc = (u, off = 0) => { const a = -PI / 2 + PI * u; return [0.12 - Math.cos(a) * (sp + 0.1 + off), Math.sin(a) * (t / 2 + off)]; };
  K.add('book', sheet(seg, 1, (u, v) => { const [x, z] = arc(u); return [x, (v - 0.5) * (h - 0.03), z]; }), o);
  const strip = (y, hh, off, n = seg) => sheet(n, 1, (u, v) => { const [x, z] = arc(0.04 + 0.92 * u, off); return [x, y + (v - 0.5) * hh, z]; });
  if (fine || !K.low) for (let k = 0; k < bands; k++) { const y = -h / 2 + h * (k + 1) / (bands + 1); K.add('book', tube(Array.from({ length: 5 }, (_, i) => { const [x, z] = arc(0.02 + 0.96 * i / 4, 0.01); return [x, y, z]; }), [0.045, 0.05], fine ? (K.low ? 4 : 7) : 3, { steps: fine && !K.low ? seg : K.low ? 6 : 4, caps: false }), o); if (fine) for (const d of [-0.085, 0.085]) K.add('book', paint(strip(y + d, 0.022, 0.012)), o); }
  if (fine || !K.low) for (const s of [-1, 1]) K.add('book', paint(strip(s * (h / 2 - 0.13), 0.035, 0.008)), o);
  if (label) { const y = -h / 2 + h * 3.5 / (bands + 1); K.add('book', strip(y, h / (bands + 1) * 0.68, 0.012), { tint: tintTo(label), edge }); if (fine) for (const d of [0.2, 0, -0.18]) K.add('book', paint(sheet(4, 1, (u, v) => { const [x, z] = arc(0.24 + (d ? 0.52 : 0.4) * u + (d ? 0 : 0.06), 0.02); return [x, y + d * h / (bands + 1) + (v - 0.5) * 0.045, z]; })), o); }
  const pw = w - 0.12, pt = t - bt * 2; // page block with a hollow fore edge
  if (block) { K.add('pages', box(pw, h - 0.18, pt, 0.005), { at: [pw / 2 + 0.02, 0, 0], edge: 0 }); return; }
  if (!fine) { K.add('pages', sheet(1, 1, (u, v) => [0.02 + pw * u, h / 2 - 0.09, (0.5 - v) * pt]), { edge: 0 }); return; }
  K.add('pages', bend(box(pw, h - 0.18, pt, 0.012), (x, y, z) => [x + (x > pw * 0.4 ? -0.08 * (1 - (2 * z / pt) ** 2) : 0), y, z]), { at: [pw / 2 + 0.02, 0, 0], edge: edge ?? 1.6 });
}
/** Lay a book flat: cover up, spine towards -x before turning. */
export const layBook = (K, at, turn, w, h, t, opt) => K.group([at[0], at[1] + t / 2, at[2]], [PI / 2, 0, 0], (k) => k.group([0, 0, 0], [0, 0, turn], () => k.group([-w / 2, 0, 0], [0, 0, 0], () => book(k, w, h, t, opt))));

/** Rolled chart along x with a visible spiral at the ends. */
// The visible outer turn gets most of the segments.
export function roll(K, L, r, { turns = 3.2, ribbon = 0x5a1512, tint = 1, key = 'parchment', open = 0.25, far = false } = {}) {
  const n = far ? (K.low ? 20 : 24) : K.low ? 38 : 58, gap = Math.min(0.045, r * 0.16), even = (q) => (far ? q : q < 0.4 ? q / 0.4 * (1 - 1 / turns) : 1 - (1 - q) / 0.6 / turns), th = (u) => u * turns * PI * 2, rr = (u) => r - (1 - u) * turns * gap + (u > 0.94 ? (u - 0.94) * open : 0);
  const skin = far && K.low; // one skin on low, wound so that it faces out
  K.add(key, sheet(n, far || K.low ? 1 : 3, (q, v) => { const u = skin ? 1 - q : even(q); return [(v - 0.5) * L + (u - 0.5) * 0.12, Math.sin(th(u)) * rr(u), Math.cos(th(u)) * rr(u)]; }, { thick: skin ? 0 : 0.012 }), { tint, edge: 0 });
  if (ribbon) for (const x of [-0.06]) { const w = K.low ? 0.055 : 0.03; K.add('cloth', lathe([[r + 0.005, -0.16], [r + w, -0.15], [r + w, 0.15], [r + 0.005, 0.16]], K.low ? 22 : 30, { crease: 60 }), { at: [x * L, 0, 0], rot: [0, 0, PI / 2], tint: tintTo(ribbon, 0x808080) }); for (const s of [-1, 1]) K.add('cloth', tube([[0, r + 0.02, 0], [0.16, r + 0.13, s * 0.18], [0.02, r + 0.09, s * 0.34], [-0.08, r - 0.02, s * 0.46]], [0.075, 0.012], 6, { steps: K.low ? 5 : 9 }), { at: [x * L, 0, 0], tint: tintTo(ribbon, 0x808080) }); }
}

/** Drafting dividers lying flat: brass shoulders, steel points, hinge drum. */
export function dividers(K, L = 3.8, spread = 0.34) {
  for (const s of [-1, 1]) K.group([0, 0, 0], [0, s * spread / 2, 0], (k) => {
    k.add('brass', bend(box(0.2, 0.12, L * 0.55, 0.035, 0.5), (x, y, z) => { const t = (z + L * 0.275) / (L * 0.55); return [x * (1 - 0.35 * t) + s * 0.11 * Math.sin(t * PI) * 0.6, y * (1 - 0.2 * t), z]; }), { at: [s * 0.09, 0.09, L * 0.33], edge: 0.7 });
    k.add('brass', lathe([[0.075, 0], [0.1, 0.02], [0.1, 0.09], [0.075, 0.11]], 14), { at: [s * 0.09, 0.09, L * 0.59], rot: [PI / 2, 0, 0], edge: 0 });
    k.add('iron', lathe([[0.062, 0], [0.055, L * 0.2], [0.006, L * 0.42], [0, L * 0.43]], 10), { at: [s * 0.09, 0.09, L * 0.61], rot: [PI / 2 + 0.018, 0, 0], tint: 1.8, edge: 0.8 });
  });
  K.add('brass', lathe([[0, 0], [0.24, 0], [0.26, 0.02], [0.26, 0.17], [0.235, 0.2], [0.12, 0.2], [0.11, 0.225], [0, 0.23]], 26), { edge: 0 });
  K.add('iron', screw(0.09, 0.6), { at: [0, 0.225, 0], edge: 0 });
  K.add('brass', lathe([[0.05, 0], [0.05, 0.12], [0.1, 0.16], [0.13, 0.26], [0.1, 0.36], [0, 0.38]], 14), { at: [0, 0.1, -0.24], rot: [-PI / 2, 0, 0], edge: 0 });
}

/** Folding boxwood rule with engraved divisions. */
export function rule(K, L = 7) {
  for (const s of [-1, 1]) { K.add('wood', box(L / 2 - 0.02, 0.09, 0.52, 0.012, 0.5), { at: [s * L / 4, 0.045, 0], grain: 'x', tint: tintTo(0xd9ae6c, 0x7a5638), edge: 1 }); K.add('brass', box(0.16, 0.094, 0.524, 0.008), { at: [s * (L / 2 - 0.08), 0.046, 0], edge: 0 }); K.add('brass', box(0.36, 0.096, 0.2, 0.008), { at: [s * 0.2, 0.046, 0], edge: 0 }); K.add('brass', screw(0.035, s), { at: [s * 0.28, 0.095, 0], edge: 0 }); }
  K.add('brass', lathe([[0, 0], [0.15, 0], [0.15, 0.1], [0.13, 0.112], [0, 0.115]], 20), { edge: 0 });
  const n = K.low ? 28 : 56; for (let k = 2; k < n - 1; k++) { if (Math.abs(k - n / 2) < 2.5) continue; const l = k % 8 === 0 ? 0.3 : k % 4 === 0 ? 0.2 : 0.12; K.add('ink', sheet(1, 1, (u, v) => [(k / n - 0.5) * L + (u - 0.5) * 0.014, 0.092, 0.25 - l * v]), { edge: 0 }); }
}

export function magnifier(K) {
  K.add('brass', ring(1.02, [[-0.09, 0], [0.05, 0], [0.09, 0.05], [0.09, 0.15], [0.05, 0.2], [-0.09, 0.2], [-0.05, 0.1]], K.seg(44, 20)), { edge: 0.6 });
  K.add('glass', lathe([[0.97, 0.05], [0.7, 0.03], [0, 0.015]].reverse(), 32), { edge: 0 }); K.add('glass', lathe([[0.97, 0.13], [0.7, 0.17], [0.35, 0.19], [0, 0.195]], K.seg(36, 16)), { edge: 0 });
  K.add('brass', lathe([[0.09, 0], [0.09, 0.3], [0.13, 0.34], [0.15, 0.42], [0.12, 0.5], [0.16, 0.56], [0.16, 0.72]], 16), { at: [1.08, 0.12, 0], rot: [0, 0, -PI / 2], edge: 0 });
  K.add('wood', lathe([[0.13, 0], [0.17, 0.06], [0.2, 0.4], [0.15, 0.95], [0.17, 1.5], [0.24, 1.95], [0.2, 2.16], [0.08, 2.24], [0, 2.25]], 18), { at: [1.8, 0.19, 0], rot: [0, 0, -PI / 2 - 0.02], tint: tintTo(0x38241a, 0x7a5638), edge: 0.6 });
}

/** Three-draw telescope along x with leather grip. */
export function telescope(K, s = 1) {
  const n = K.seg(30, 14), at = (x) => ({ at: [x * s, 0, 0], rot: [0, 0, -PI / 2], edge: 1 }), P = (l) => l.map(([r, y]) => [r * s, y * s]);
  const collar = (r, w = 0.24) => [[r - 0.05, 0], [r + 0.04, 0.01], [r + 0.06, 0.05], [r + 0.02, 0.09], [r + 0.02, w - 0.09], [r + 0.06, w - 0.05], [r + 0.04, w - 0.01], [r - 0.05, w]];
  K.add('brass', lathe(P([[0.3, 0.05], [0.34, 0], [0.5, 0], [0.54, 0.04], [0.54, 0.5], [0.5, 0.56], [0.47, 0.6]]), n), at(0)); K.add('glass', lathe(P([[0, 0.17], [0.2, 0.15], [0.42, 0.1]]).reverse(), 24), { ...at(0), edge: 0 }); K.add('ink', lathe(P([[0.46, 0.03], [0.46, 0.5], [0, 0.5]]).reverse(), 20), { ...at(0), edge: 0 });
  K.add('book', lathe(P([[0.455, 0.58], [0.475, 0.62], [0.475, 2.9], [0.455, 2.94]]), n), { ...at(0), tint: tintTo(0x4a2414) }); if (!K.low) for (let k = 0; k < 9; k++) K.add('ink', torus(0.476 * s, 0.006 * s, 16, 3), { at: [(0.8 + k * 0.245) * s, 0, 0], rot: [0, 0, PI / 2], edge: 0 });
  K.add('brass', lathe(P(collar(0.46)), n), at(2.9)); K.add('brass', lathe(P([[0.385, 0], [0.385, 1.6]]), n), at(3.1)); K.add('brass', lathe(P(collar(0.385, 0.2)), n), at(4.7)); K.add('brass', lathe(P([[0.31, 0], [0.31, 1.45]]), n), at(4.88)); K.add('brass', lathe(P(collar(0.31, 0.18)), n), at(6.32));
  K.add('brass', lathe(P([[0.24, 0], [0.24, 0.5], [0.3, 0.56], [0.36, 0.7], [0.36, 0.78], [0.3, 0.84], [0.12, 0.8]]), n), at(6.48));
}

export function inkwell(K) {
  K.add('iron', lathe([[0, 0], [1.05, 0], [1.1, 0.04], [1.1, 0.12], [1.02, 0.18], [0.7, 0.16], [0.68, 0.12], [0, 0.12]], K.seg(32, 16)), { tint: 1.5 });
  K.add('glass', lathe([[0.52, 0.13], [0.62, 0.2], [0.62, 0.74], [0.5, 0.92], [0.27, 0.98], [0.27, 1.16], [0.36, 1.2], [0.36, 1.3], [0.24, 1.32]], 8, { crease: 20 }), { edge: 0 }); K.add('ink', lathe([[0, 0.17], [0.55, 0.2], [0.55, 0.62], [0, 0.63]], 8), { edge: 0 });
  // quill
  const C = [[0.04, 0.35, 0], [0.35, 1.6, 0.08], [0.85, 3.0, 0.1], [1.7, 4.2, 0], [2.5, 4.9, -0.12]], c = new THREE.CatmullRomCurve3(C.map((p) => new THREE.Vector3(...p)));
  K.add('pages', tube(C, (t) => 0.045 * (1 - t * 0.85), 6, { steps: 16 }), { tint: 1.3 });
  for (const s of [-1, 1]) K.add('pages', sheet(K.seg(34, 16), K.low ? 1 : 3, (u, v) => { const t = 0.34 + 0.65 * u, p = c.getPoint(t), T = c.getTangent(t), w = Math.max(0, Math.sin(Math.min(1, u * 1.02) * PI)) ** 0.6 * (s > 0 ? 0.42 : 0.26) * (1 + 0.09 * Math.sin(u * 37 + s) + (Math.sin(u * 11 + s * 2) > 0.92 ? -0.35 : 0)), q = v * w; return [p.x + T.y * -s * q * 0.75 + T.x * q * 0.8, p.y + T.x * s * q * 0.75 + T.y * q * 0.8, p.z + s * q * 0.35 - v * v * 0.05]; }, { thick: 0.01 }), { tint: [1.25, 1.3, 1.4], edge: 0 });
}

/** Turned candlestick with a dripping candle. Returns the flame position in local space. */
export function candlestick(K, h = 2.6, candle = 2.2, seed = 1) {
  const n = K.seg(32, 14);
  K.add('brass', lathe([[0, 0], [1.0, 0], [1.06, 0.05], [1.02, 0.13], [0.86, 0.17], [0.8, 0.24], [0.5, 0.36], [0.3, 0.5], [0.24, 0.62], [0.36, 0.7], [0.36, 0.76], [0.22, 0.82], [0.16, Math.max(0.95, h * 0.45)], [0.2, h * 0.62], [0.33, h * 0.7], [0.33, h * 0.75], [0.17, h * 0.8], [0.2, h * 0.86], [0.62, h * 0.93], [0.7, h * 0.97], [0.68, h], [0.38, h - 0.05], [0.36, h + 0.3], [0.31, h + 0.32], [0.3, h + 0.05], [0, h + 0.05]], n), { edge: 1 });
  const top = h + 0.05 + candle, w = (a, y) => 1 + 0.05 * Math.sin(a * 3 + seed) * (0.4 + 0.6 * Math.min(1, (y - h) / candle)) + 0.02 * Math.sin(a * 7 + y * 2 + seed);
  K.add('wax', lathe([[0.29, h + 0.06], [0.3, h + 0.4], [0.28, top - 0.25], [0.3, top - 0.06], [0.26, top], [0.15, top - 0.07], [0, top - 0.09]], K.seg(24, 12), { wobble: w, crease: 60 }), { edge: 0.35, glow: 0.12 });
  for (let k = 0; k < (K.low ? 1 : 4); k++) { const a = seed * 2 + k * 1.7, l = 0.5 + ((k * 7 + seed * 3) % 5) * 0.22; K.add('wax', tube([[Math.cos(a) * 0.25, top - 0.04, Math.sin(a) * 0.25], [Math.cos(a) * 0.3, top - 0.18, Math.sin(a) * 0.3], [Math.cos(a) * 0.29, top - l, Math.sin(a) * 0.29]], (t) => 0.045 + 0.035 * t ** 3, 6, { steps: 6 }), { edge: 0.35, glow: 0.06 }); }
  K.add('ink', tube([[0, top - 0.1, 0], [0.01, top + 0.05, 0], [0.04, top + 0.16, 0]], 0.018, 5, { steps: 4 }), { edge: 0 });
  flame(K, [0.03, top + 0.07, 0], 0.62); return [0.03, top + 0.4, 0];
}
export const flame = (K, at, h = 0.6) => K.add('flame', lathe([[0, 0], [0.07, 0.03], [0.13, 0.14], [0.145, 0.26], [0.11, 0.45], [0.055, 0.7], [0.015, 0.92], [0, 1]].map(([r, y]) => [r * h * 1.1, y * h]), 14, { crease: 80 }), { at, edge: 0, glow: 1, occlude: false });

/** Brass table globe with meridian ring, horizon ring and turned legs. Ball radius r. */
export function globe(K, r = 2.6, uvRect = [0, 0, 1, 1]) {
  const cy = r + 1.75, n = K.seg(52, 24), tilt = 0.41, [u0, v0, u1, v1] = uvRect;
  K.group([0, cy, 0], [0, 0.5, 0], (k) => {
    k.group([0, 0, 0], [0, 0, tilt], () => { const m = K.low ? 32 : 48, q = K.low ? 12 : 26; k.add('globe', sheet(m, q, (u, v) => { const a = -u * PI * 2, b = (v - 0.5) * PI * 0.9995; return [Math.cos(b) * Math.cos(a) * r, Math.sin(b) * r, Math.cos(b) * Math.sin(a) * r]; }, { uv: (u, v) => [u0 + (u1 - u0) * u, v0 + (v1 - v0) * v] }), { edge: 0 }); for (const s of [-1, 1]) k.add('brass', lathe([[0.17, 0], [0.17, 0.12], [0.08, 0.16], [0.08, 0.34], [0.13, 0.38], [0.11, 0.48], [0, 0.52]], 12), { at: [0, s * r * 0.995, 0], rot: s > 0 ? [0, 0, 0] : [PI, 0, 0], edge: 0 }); });
    k.add('brass', ring(r + 0.24, [[-0.13, -0.06], [0.13, -0.06], [0.15, -0.04], [0.15, 0.04], [0.13, 0.06], [-0.13, 0.06], [-0.15, 0.04], [-0.15, -0.04]], n), { rot: [PI / 2, 0, 0], edge: 1.2 });
    for (let j = 0; j < (K.low ? 24 : 72); j++) { const a = j / (K.low ? 24 : 72) * PI * 2, l = j % 6 === 0 ? 0.18 : 0.08; k.add('ink', sheet(1, 1, (u, v) => { const R = r + 0.36 - l * v, b = a + (u - 0.5) * 0.007; return [Math.cos(b) * R, Math.sin(b) * R, 0.0625]; }), { edge: 0 }); }
  });
  K.add('wood', ring(r + 0.78, [[-0.36, -0.1], [0.3, -0.12], [0.4, -0.05], [0.4, 0.05], [0.34, 0.1], [-0.36, 0.1]], n), { at: [0, cy, 0], tint: tintTo(0x53351f, 0x7a5638), edge: 1 });
  K.add('parchment', lathe([[r + 0.46, 0.105], [r + 1.04, 0.105]].reverse(), n), { at: [0, cy, 0], edge: 1 });
  const leg = [[0.12, 0], [0.24, 0.1], [0.27, 0.22], [0.16, 0.38], [0.2, 0.5], [0.3, 0.9], [0.24, 1.5], [0.15, 1.75], [0.24, 1.86], [0.15, 1.98], [0.2, 2.6], [0.26, 3.2], [0.16, 3.45], [0.24, 3.55], [0.24, 3.72], [0.17, cy - 0.3], [0.3, cy - 0.18], [0.3, cy - 0.1]];
  for (let j = 0; j < 4; j++) { const a = PI / 4 + j * PI / 2, R = r + 0.75; K.add('wood', lathe(leg, K.seg(18, 10)), { at: [Math.cos(a) * R, 0, Math.sin(a) * R], tint: tintTo(0x483020, 0x7a5638), edge: 1 }); K.add('wood', box(R, 0.24, 0.3, 0.04, 0.4), { at: [Math.cos(a) * R / 2, 0.95, Math.sin(a) * R / 2], rot: [0, -a, 0], grain: 'x', tint: tintTo(0x483020, 0x7a5638), edge: 1 }); }
  K.add('wood', lathe([[0, 0.72], [0.3, 0.74], [0.46, 0.85], [0.46, 1.06], [0.3, 1.16], [0.2, 1.3], [0.26, 1.42], [0, 1.44]], 20), { tint: tintTo(0x483020, 0x7a5638), edge: 0 }); K.add('brass', lathe([[0.2, 1.4], [0.24, 1.46], [0.12, 1.56], [0.1, cy - r - 0.35]], 14), { edge: 0 });
}

export function hourglass(K, h = 3) {
  const n = K.seg(28, 14), wood = { tint: tintTo(0x432c1e, 0x7a5638), edge: 0.8 }, m = h / 2;
  for (const y of [0, h - 0.24]) K.add('wood', lathe([[0, 0], [0.92, 0], [0.98, 0.05], [0.98, 0.1], [0.9, 0.14], [0.88, 0.24], [0, 0.24]], n), { ...wood, at: [0, y, 0] });
  for (let j = 0; j < 3; j++) { const a = j * PI * 2 / 3 + 0.3; K.add('brass', lathe([[0.07, 0.2], [0.12, 0.3], [0.06, 0.42], [0.06, m - 0.2], [0.11, m - 0.1], [0.11, m + 0.1], [0.06, m + 0.2], [0.06, h - 0.42], [0.12, h - 0.3], [0.07, h - 0.2]], 10), { at: [Math.cos(a) * 0.76, 0, Math.sin(a) * 0.76], edge: 0.8 }); }
  K.add('glass', lathe([[0.4, 0.24], [0.54, 0.4], [0.56, 0.75], [0.42, m - 0.35], [0.1, m - 0.08], [0.07, m], [0.1, m + 0.08], [0.42, m + 0.35], [0.56, h - 0.75], [0.54, h - 0.4], [0.4, h - 0.24]], n, { crease: 80 }), { edge: 0 });
  K.add('pages', lathe([[0, 0.26], [0.48, 0.3], [0.52, 0.56], [0.3, 0.78], [0, 0.95]], 20, { crease: 60 }), { tint: [1.3, 1.1, 0.8], edge: 0.3 }); K.add('pages', lathe([[0, m + 0.02], [0.08, m + 0.08], [0.36, m + 0.36], [0.4, m + 0.42], [0.18, m + 0.38], [0, m + 0.3]], 20, { crease: 60 }), { tint: [1.3, 1.1, 0.8], edge: 0.3 });
  K.add('brass', torus(0.1, 0.035, 16, 6), { at: [0, m, 0], edge: 0 });
}

/** Box compass: brass bowl on gimbals in a dovetailed box, lid leaning open. */
export function boxCompass(K, cardUv) {
  const s = 2.3, wall = 0.14, h = 1.0, wood = { tint: tintTo(0x5c3c24, 0x7a5638), edge: 1 };
  for (const k of [-1, 1]) { K.add('wood', box(s, h, wall, 0.02, 0.5), { ...wood, at: [0, h / 2, k * (s - wall) / 2], grain: 'x' }); K.add('wood', box(wall, h, s - wall * 2, 0.02, 0.5), { ...wood, at: [k * (s - wall) / 2, h / 2, 0], grain: 'z' }); }
  K.add('wood', box(s - 0.2, 0.1, s - 0.2, 0.02), { ...wood, at: [0, 0.07, 0], grain: 'x' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.add('brass', join(box(0.34, 0.16, 0.02, 0.006), place(box(0.02, 0.16, 0.34, 0.006), [0.17, 0, -0.17])), { at: [sx * (s / 2 - 0.16), h - 0.09, sz * (s / 2 + 0.004)], rot: sx > 0 ? (sz > 0 ? [0, 0, 0] : [PI, 0, 0]) : (sz > 0 ? [0, 0, PI] : [0, PI, 0]), edge: 0 });
  const n = K.seg(36, 18); K.add('brass', ring(0.92, [[-0.04, -0.05], [0.04, -0.05], [0.04, 0.05], [-0.04, 0.05]], n), { at: [0, 0.74, 0], edge: 0.8 }); for (const k of [-1, 1]) K.add('brass', lathe([[0.04, 0], [0.04, 0.16], [0, 0.17]], 8), { at: [k * 1.02, 0.74, 0], rot: [0, 0, k * PI / 2], edge: 0 });
  K.add('brass', lathe([[0, 0.2], [0.5, 0.24], [0.78, 0.45], [0.82, 0.8], [0.86, 0.84], [0.84, 0.92], [0.76, 0.94], [0.74, 0.82], [0.74, 0.6]], n), { edge: 0.8 });
  const [u0, v0, u1, v1] = cardUv; K.add('parchment', plate(circle(0.73, n), 0.02, 0.002, { uv: (x, y) => [u0 + (u1 - u0) * (x / 1.46 + 0.5), v0 + (v1 - v0) * (y / 1.46 + 0.5)] }), { at: [0, 0.68, 0], rot: [-PI / 2, 0, 0.7], edge: 0 });
  K.add('brass', lathe([[0.05, 0], [0.03, 0.1], [0, 0.13]], 10), { at: [0, 0.7, 0], edge: 0 }); K.add('glass', lathe([[0.75, 0], [0.4, 0.03], [0, 0.04]], n), { at: [0, 0.87, 0], edge: 0 });
  K.group([0, h, -s / 2 - 0.02], [-1.75, 0, 0], (k) => { k.add('wood', box(s, 0.12, s, 0.03, 0.5), { ...wood, at: [0, 0.06, s / 2], grain: 'x' }); for (const x of [-0.7, 0.7]) k.add('brass', box(0.3, 0.14, 0.3, 0.01), { at: [x, 0.06, 0.1], edge: 0 }); });
}

/** Sextant lying on its legs. */
export function sextant(K) {
  const R = 2.5, a0 = -PI / 2 - 0.56, a1 = -PI / 2 + 0.56, y = 0.42, flat = { at: [0, y, 0], rot: [-PI / 2, 0, 0], edge: 1 }, n = K.seg(26, 14), pt = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  const out = [...circle(R, n, 0, 0, a0 - 0.05, a1 + 0.05), ...circle(0.24, 8, 0, 0, a1 + 0.5, a0 + PI * 2 - 0.5)]; // sector
  const hole = (r0, r1, b0, b1) => [...circle(r1, 9, 0, 0, b0, b1), ...circle(r0, 7, 0, 0, b1, b0)].reverse();
  const w = 0.075, H = []; for (const [r0, r1, k] of [[0.75, 1.32, 2], [1.46, 2.1, 3]]) for (let j = 0; j < k; j++) { const q = (a1 - a0 - 0.12) / k, b = a0 + 0.06 + j * q; H.push(hole(r0, r1, b + w / r0 / 2, b + q - w / r0 / 2)); }
  K.add('iron', plate(out, 0.1, 0.02, { holes: H, back: true }), { ...flat, tint: [1.1, 1, 0.9] });
  K.add('brass', plate([...circle(R + 0.02, n, 0, 0, a0 - 0.06, a1 + 0.06), ...circle(R - 0.27, n, 0, 0, a1 + 0.06, a0 - 0.06)], 0.03, 0.006), { ...flat, at: [0, y + 0.1, 0] });
  const ticks = K.low ? 30 : 60; for (let j = 0; j <= ticks; j++) { const a = a0 + (a1 - a0) * j / ticks, l = j % 5 ? 0.07 : 0.14; K.add('ink', sheet(1, 1, (u, v) => { const [x, z] = pt(R - 0.03 - l * v, a + (u - 0.5) * 0.004); return [x, y + 0.1325, -z]; }), { edge: 0 }); }
  K.group([0, y + 0.13, 0], [0, 0.24, 0], (k) => { k.add('brass', plate([[-0.16, 0.2], [-0.2, 0], [-0.1, -0.3], [-0.07, -2.1], [-0.24, -2.25], [-0.24, -2.62], [0.24, -2.62], [0.24, -2.25], [0.07, -2.1], [0.1, -0.3], [0.2, 0], [0.16, 0.2]], 0.05, 0.012), { rot: [-PI / 2, 0, 0], edge: 1 }); k.add('brass', lathe([[0, 0], [0.2, 0], [0.22, 0.03], [0.22, 0.08], [0.1, 0.12], [0, 0.13]], 18), { at: [0, 0.05, 0], edge: 0 }); k.add('brass', box(0.62, 0.52, 0.05, 0.012), { at: [0, 0.32, -0.04], edge: 0 }); k.add('glass', box(0.52, 0.42, 0.01, 0.003), { at: [0, 0.33, -0.01], edge: 0 }); k.add('brass', lathe([[0.1, 0], [0.13, 0.03], [0.13, 0.2], [0.1, 0.23], [0, 0.24]], 14), { at: [0.24, 0, 2.45], rot: [0, 0, -PI / 2], edge: 0 }); });
  K.group([0.85, y + 0.55, 1.1], [0, 0.55, 0], (k) => { k.add('brass', lathe([[0.17, 0], [0.24, 0.02], [0.24, 0.16], [0.17, 0.2], [0.17, 1.3], [0.2, 1.34], [0.2, 1.42], [0.13, 1.46], [0.13, 1.7], [0.18, 1.74], [0.18, 1.84], [0.08, 1.86]], 18), { at: [0, 0, -0.8], rot: [PI / 2, 0, 0], edge: 0 }); k.add('brass', box(0.12, 0.5, 0.16, 0.02), { at: [0, -0.26, 0], edge: 0 }); });
  K.add('brass', box(0.5, 0.44, 0.05, 0.012), { at: [-0.72, y + 0.34, 0.95], rot: [0, 0.8, 0], edge: 0 });
  for (const [x, z] of [[-1.2, 2], [1.2, 2], [0, 0.1]]) K.add('brass', lathe([[0, 0], [0.09, 0], [0.11, 0.04], [0.06, 0.1], [0.06, y - 0.06], [0.1, y]], 12), { at: [x, 0, z], edge: 0 });
  K.add('wood', tube([[-0.7, 0, 0], [-0.62, 0.05, 0], [0, 0.09, 0], [0.62, 0.05, 0], [0.7, 0, 0]], (t) => 0.1 + 0.05 * Math.sin(t * PI), 10), { at: [0, y - 0.18, 1.3], tint: tintTo(0x2a1610, 0x7a5638), edge: 0 });
}

/** Open book with printed pages. */
export function openBook(K, uvL, uvR) {
  const W = 3.0, D = 4.0, col = tintTo(0x4a3220); for (const s of [-1, 1]) {
    K.add('book', box(W + 0.12, 0.1, D + 0.24, 0.03, 0.7), { at: [s * (W / 2 + 0.12), 0.05, 0], tint: col, edge: 1.4 });
    const top = (t) => 0.1 + 0.46 * Math.sin(Math.min(1, t * 5.5) * PI / 2) * (1 - 0.35 * t) * (s > 0 ? 0.8 : 1.15), r = s > 0 ? uvR : uvL;
    K.add('parchment', sheet(K.seg(20, 10), 6, (u, v) => { const t = s > 0 ? u : 1 - u; return [s * t * W, top(t) + 0.012 * Math.sin(v * 5 + t * 6), (0.5 - v) * D]; }, { uv: (u, v) => [r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v] }), { edge: 0, tint: 1.12 });
    for (const e of [-1, 1]) K.add('pages', sheet(14, 3, (u, v) => { const t = s * e < 0 ? u : 1 - u; return [s * t * W, 0.1 + (top(t) - 0.092) * v, e * D / 2]; }), { edge: 0, grain: 'x' });
    K.add('pages', sheet(6, 3, (u, v) => [s * W, 0.1 + (top(1) - 0.1) * v, (s > 0 ? 0.5 - u : u - 0.5) * D]), { edge: 0, grain: 'z' });
  }
  K.add('book', box(0.5, 0.06, D + 0.24, 0.02), { at: [0, 0.03, 0], tint: col }); K.add('cloth', tube([[0.02, 0.2, -1.95], [0.06, 0.34, -0.4], [0.1, 0.3, 1.4], [0.16, 0.12, 2.1], [0.32, 0.02, 2.9], [0.2, 0.02, 3.3]], [0.07, 0.01], 5, { steps: 20 }), { tint: tintTo(0x5a1512, 0x808080), edge: 0 });
}

/** Cup and saucer with a painted band. */
export function cup(K) {
  const n = K.seg(36, 16); K.add('porcelain', lathe([[0, 0.03], [0.6, 0.0], [0.66, 0.06], [0.7, 0.1], [1.2, 0.2], [1.42, 0.32], [1.44, 0.36], [1.38, 0.37], [1.15, 0.27], [0.7, 0.17], [0, 0.17]], n), { edge: 0.6 }); K.add('porcelain', paint(lathe([[1.3, 0.341], [1.21, 0.302]], n)), { edge: 0 });
  K.add('porcelain', lathe([[0, 0.2], [0.42, 0.18], [0.45, 0.28], [0.62, 0.42], [0.8, 0.75], [0.86, 1.2], [0.92, 1.42], [0.9, 1.45], [0.86, 1.43], [0.8, 1.2], [0.74, 0.8], [0.5, 0.45], [0, 0.4]], n), { edge: 0.5 }); K.add('porcelain', paint(lathe([[0.868, 1.18], [0.905, 1.32]], n)), { edge: 0 });
  K.add('porcelain', tube([[0.82, 1.16, 0], [1.1, 1.28, 0], [1.3, 1.08, 0], [1.2, 0.76, 0], [0.76, 0.58, 0]], [0.075, 0.05], 8, { steps: 16 }), { edge: 0 }); K.add('ink', lathe([[0.79, 1.06], [0, 1.06]], n), { tint: [4, 2, 1].map((x) => x / 2), edge: 0 });
}

export function weight(K) { K.add('brass', lathe([[0, 0], [0.5, 0], [0.55, 0.05], [0.55, 0.42], [0.5, 0.5], [0.24, 0.54], [0.13, 0.64], [0.12, 0.74], [0.25, 0.86], [0.26, 0.98], [0.16, 1.08], [0, 1.1]], K.seg(28, 14)), { edge: 0.6 }); if (!K.low) K.add('ink', torus(0.552, 0.012, 24, 4), { at: [0, 0.14, 0], edge: 0 }); if (!K.low) K.add('ink', torus(0.552, 0.012, 24, 4), { at: [0, 0.34, 0], edge: 0 }); }
export function pencil(K, L = 2.6, color = 0x7a2a1c) { K.add('wood', lathe([[0.075, 0], [0.075, L]], 6, { crease: 20 }), { rot: [0, 0, -PI / 2], at: [0, 0.066, 0], tint: tintTo(color, 0x7a5638), grain: 'y', edge: 0 }); K.add('wood', lathe([[0.074, 0], [0.02, 0.26]], 10), { at: [L, 0.066, 0], rot: [0, 0, -PI / 2], tint: tintTo(0xc99a62, 0x7a5638), edge: 0 }); K.add('ink', lathe([[0.02, 0], [0, 0.09]], 8), { at: [L + 0.26, 0.066, 0], rot: [0, 0, -PI / 2], edge: 0 }); }

/** Oil reading lamp: weighted foot, rod, sliding cross arm, font, burner and opal shade.
 *  Local origin at the foot. head: light position relative to the foot. */
export function studentLamp(K, head) {
  const [hx, hy, hz] = head, n = K.seg(44, 20), H = hy + 3.4, ang = Math.atan2(-hz, hx), reach = Math.hypot(hx, hz);
  K.add('brass', lathe([[0, 0], [1.75, 0], [1.85, 0.06], [1.85, 0.16], [1.72, 0.24], [1.6, 0.26], [1.5, 0.36], [0.95, 0.62], [0.55, 0.95], [0.4, 1.3], [0.52, 1.42], [0.52, 1.56], [0.36, 1.66], [0.24, 1.9], [0.2, 2.1]], n), { edge: 1 });
  K.add('brass', lathe([[0.17, 0], [0.17, H - 2]], K.seg(16, 10)), { at: [0, 2, 0], edge: 1.6 }); K.add('brass', lathe([[0.17, 0], [0.3, 0.08], [0.3, 0.16], [0.16, 0.22], [0.12, 0.32]], 16), { at: [0, H, 0], edge: 0 }); K.add('brass', torus(0.34, 0.06, 22, 8), { at: [0, H + 0.62, 0], rot: [PI / 2, 0, 0], edge: 0 });
  K.group([0, 0, 0], [0, ang, 0], (k) => {
    const y = hy + 0.2; k.add('brass', lathe([[0.2, 0], [0.34, 0.03], [0.34, 0.5], [0.2, 0.53]], 18), { at: [0, y - 0.25, 0], edge: 0 }); k.add('brass', tube([[0, y + 0.22, 0.32], [0, y + 0.22, 0.62]], 0.05, 8, { steps: 1 }), { edge: 0 }); k.add('brass', torus(0.13, 0.035, 14, 6), { at: [0, y + 0.22, 0.72], rot: [PI / 2, 0, PI / 2], edge: 0 });
    k.add('brass', tube([[0.25, y, 0], [reach * 0.45, y + 0.05, 0], [reach - 1.1, y - 0.2, 0], [reach - 0.42, y - 0.42, 0]], 0.105, 10, { steps: 14 }), { edge: 0 }); k.add('brass', tube([[-0.25, y, 0], [-1.0, y + 0.02, 0], [-1.65, y - 0.22, 0]], 0.105, 10, { steps: 8 }), { edge: 0 });
    // font: the oil tank balances the burner
    k.add('brass', lathe([[0, -1.5], [0.5, -1.48], [0.68, -1.36], [0.74, -1.2], [0.74, 0.7], [0.8, 0.74], [0.8, 0.84], [0.7, 0.92], [0.4, 1.12], [0.16, 1.2], [0.14, 1.34], [0.2, 1.4], [0.12, 1.5], [0, 1.52]], K.seg(30, 14)), { at: [-2.35, y, 0], edge: 1 });
    k.group([reach, hy, 0], [0, 0, 0], () => {
      k.add('brass', lathe([[0, -1.25], [0.12, -1.22], [0.16, -1.1], [0.1, -1.0], [0.28, -0.85], [0.42, -0.6], [0.42, -0.3], [0.5, -0.24], [0.5, -0.12], [0.36, -0.04], [0.3, 0.1]], K.seg(26, 14)), { edge: 0, occlude: false });
      k.add('glass', lathe([[0.3, 0.05], [0.42, 0.3], [0.4, 0.6], [0.24, 1.0], [0.2, 1.6], [0.19, 3.1]], K.seg(24, 12), { crease: 80 }), { edge: 0, occlude: false });
      flame(k, [0, 0.1, 0], 0.75);
      const sh = [[2.5, -0.62], [2.56, -0.58], [2.5, -0.35], [2.32, 0.28], [1.95, 0.95], [1.4, 1.5], [0.86, 1.85], [0.66, 2.0], [0.62, 2.12]]; // opal shade, 8 cm deep, open at both ends
      k.add('shade', lathe(sh, n, { crease: 60 }), { edge: 0.6, glow: 0.42, occlude: false }); k.add('shade', lathe(sh.map(([r, h]) => [r - 0.07, h]).reverse(), n, { crease: 60 }), { edge: 0.6, glow: 1, occlude: false });
      k.add('brass', ring(2.52, [[-0.06, -0.09], [0.07, -0.09], [0.09, 0], [0.05, 0.07], [-0.06, 0.05]], n), { at: [0, -0.6, 0], edge: 0, occlude: false }); k.add('brass', ring(0.64, [[-0.06, -0.06], [0.07, -0.04], [0.07, 0.1], [-0.06, 0.1]], 26), { at: [0, 2.08, 0], edge: 0, occlude: false });
      for (let j = 0; j < 3; j++) { const a = j * PI * 2 / 3 + 0.5; k.add('brass', tube([[Math.cos(a) * 0.45, -0.2, Math.sin(a) * 0.45], [Math.cos(a) * 1.4, -0.75, Math.sin(a) * 1.4], [Math.cos(a) * 2.48, -0.62, Math.sin(a) * 2.48]], 0.045, 6, { steps: 8 }), { edge: 0, occlude: false }); }
    });
  });
}
