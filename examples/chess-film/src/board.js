// The board: 64 separate blocks let into a dark ground, a marquetry band between brass strings, and a mitred,
// moulded frame with inlaid coordinates, compass corners, screwed corner guards and turned feet.
//
//   const board = await createBoard({ renderer, quality });
//   board.highlight(file, rank, amount, 'move' | 'capture' | 'from'), board.clearHighlights()
//   board.setContacts([[x, z, lift = 0, radius = 0.36, strength = 1, turn = 0, stretch = 1], ...])   contact shade under up to 96 places, round, or
//       stretched along a direction. Call it once a
//       frame with the pieces' positions, or once if nothing moves. Without it there is none.
import * as THREE from 'three';
import { Kit, box, cull, lathe, plate, screw, ring, profileRows, raw } from './environment/kit.js';
import { setMaterial } from './environment/set-material.js';
import { GLYPHS, FLAME, WAVES } from './environment/strokes.js';
import { squareToWorld, isDark } from './constants.js';

const KEYS = { light: ['boardLight', { rough: 0.58, coat: 0.12, coatRough: 0.38, scale: 2.6, fine: 9, bump: 0.3, toneVar: 0.14, rings: 21, ringMix: 0.36, spec: 0.6 }], dark: ['boardDark', { color: 0x56341f, color2: 0x311b0f, rough: 0.58, coat: 0.1, coatRough: 0.38, scale: 2.8, fine: 8, bump: 0.3, toneVar: 0.16, rings: 23, ringMix: 0.4, spec: 0.35 }], frame: ['boardFrame', { rough: 0.46, coat: 0.28, coatRough: 0.3, scale: 2.4, fine: 7, rings: 18, ringMix: 0.4, toneVar: 0.2, bump: 0.3, spec: 0.6 }], brass: ['brass', { scale: 1.2 }], red: ['enamelRed', {}], teal: ['enamelTeal', {}], felt: ['felt', {}] };
const PI = Math.PI, FLAT = [-PI / 2, 0, 0];

function build(low) {
  const K = new Kit({ seed: 5, edge: 0, low }), r = K.rand;
  // Raised brass keeps its bevels on high and medium; on low only the front faces are drawn.
  const relief = (...a) => { const g = plate(...a); return low ? { ...g, i: g.i.filter((_, k) => { const t = k - (k % 3); return [0, 1, 2].every((j) => g.n[g.i[t + j] * 3 + 2] > 0.99); }) } : g; };
  // Ground the blocks are glued to. It shows only as the thin dark line between them.
  K.add('frame', cull(box(9.2, 0.3, 9.2, 0.01), [0, -1, 0]), { at: [0, -0.17, 0], grain: 'x', tint: 0.35 });
  const tile = cull(box(0.988, 0.06, 0.988, 0.011, low ? 0 : 0.3), [0, -1, 0]); for (let f = 0; f < 8; f++) for (let k = 0; k < 8; k++) { const d = isDark(f, k), [x, , z] = squareToWorld(f, k), s = r.range(0.9, 1.1); K.add(d ? 'dark' : 'light', tile, { at: [x, -0.03, z], grain: d ? 'z' : 'x', tint: [s, s * r.range(0.97, 1.02), s * r.range(0.93, 1.03)] }); }
  // Marquetry: saw-tooth slips in both woods between two brass strings
  for (let s = 0; s < 4; s++) K.group([0, 0, 0], [0, s * PI / 2, 0], () => {
    for (const [u, w] of [[4.018, 0.022], [4.152, 0.022]]) K.add('brass', cull(box(u * 2 + w, 0.03, w, 0.004), [0, -1, 0]), { at: [0, -0.0128, u], grain: 'x' });
    const n = 48, a = 4.029, b = 4.141, L = raw(), D = raw(), put = (g, ...p) => { const k = g.p.length / 3; for (const [x, z] of p) { g.p.push(x, 0, z); g.n.push(0, 1, 0); g.b.push(0, 0, 0, 1); } g.i.push(k, k + 1, k + 2); };
    for (let k = 0; k < n; k++) { const xa = (q) => (q / n * 2 - 1) * a, xb = (q) => (q / n * 2 - 1) * b; put(L, [xa(k), a], [xb(k), b], [xb(k + 1), b]); put(D, [xa(k), a], [xb(k + 1), b], [xa(k + 1), a]); } // both counter-clockwise seen from above
    K.add('light', L, { grain: 'z', tint: 1.08 }); K.add('dark', D, { grain: 'x', tint: 0.8 });
  });
  // Mitred rails. Profile runs from the foot moulding up the outside and in across the top.
  const prof = [[4.55, -0.435], [4.735, -0.435], [4.75, -0.42], [4.75, -0.385], [4.738, -0.362], [4.71, -0.34], [4.69, -0.318], [4.685, -0.3], [4.668, -0.297], [4.668, -0.142], [4.7, -0.138], [4.7, -0.118], [4.686, -0.112], [4.684, -0.085], [4.672, -0.056], [4.648, -0.03], [4.622, -0.018], [4.6, -0.014], [4.6, 0.004], [4.588, 0.016], [4.572, 0.02], [4.196, 0.02], [4.18, 0.014], [4.168, -0.002], [4.164, -0.03]];
  const rows = profileRows(prof, { crease: 34, wear: 0.7 }), rail = raw(); rows.forEach(({ k, n, cav, wear, end }, j) => { const [u, y] = prof[k], e = u - 0.0025; for (const s of [-1, 1]) { rail.p.push(s * e, y, u); rail.n.push(0, n[1], n[0]); rail.b.push(0, cav, 0, 1 - wear); } if (j && !rows[j - 1].end) { const a = j * 2; rail.i.push(a - 2, a - 1, a + 1, a - 2, a + 1, a); } });
  for (let s = 0; s < 4; s++) K.add('frame', rail, { rot: [0, s * PI / 2, 0], grain: 'x', tint: r.range(0.94, 1.06), edge: 1.6 });
  // Coordinates, let in flush and readable from each player's side
  const glyph = (c, x, z, turn) => K.group([x, 0.0125, z], [0, turn, 0], () => { for (const o of GLYPHS[c]) K.add('brass', relief(o.map(([a, b]) => [a * 0.2, (b - 0.5) * 0.2]), 0.01, 0.003), { rot: FLAT }); });
  for (let k = 0; k < 8; k++) { const f = 'ABCDEFGH'[k], n = `${k + 1}`; glyph(f, k - 3.5, 4.385, 0); glyph(f, k - 3.5, -4.385, PI); glyph(n, -4.385, 3.5 - k, 0); glyph(n, 4.385, 3.5 - k, PI); }
  // Corners: compass star in a brass ring; red enamel on the Hearth side, teal on the Tide side
  const star = (n, R, q, a0 = 0) => Array.from({ length: n * 2 }, (_, k) => { const a = a0 + k * PI / n, l = k % 2 ? q : R; return [Math.sin(a) * l, Math.cos(a) * l].reverse(); });
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const en = z > 0 ? 'red' : 'teal'; K.group([x * 4.385, 0.02, z * 4.385], [0, 0, 0], () => { K.add('brass', ring(0.152, [[-0.007, -0.004], [0.007, -0.004], [0.007, 0.003], [-0.007, 0.003]], K.seg(40, 24))); K.add(en, lathe([[0.146, -0.002], [0.1455, 0.0008], [0, 0.0012]], K.seg(36, 20)), {}); K.add('brass', relief(star(4, 0.1, 0.03, PI / 4), 0.004, 0.0015), { rot: FLAT, at: [0, 0.001, 0] }); K.add('brass', relief(star(4, 0.14, 0.034), 0.009, 0.003), { rot: FLAT, at: [0, 0.001, 0] }); K.add(en, lathe([[0.022, 0], [0.02, 0.008], [0.011, 0.014], [0, 0.016]], 16), { at: [0, 0.007, 0] }); }); }
  // Frieze on each side: string line, plaque, corner guards with screws
  for (let s = 0; s < 4; s++) K.group([0, 0, 0], [0, s * PI / 2, 0], () => {
    const z = 4.668, y = -0.219; for (const e of [-1, 1]) { for (const q of [-1, 1]) K.add('brass', cull(box(3.52, 0.007, 0.006, 0.0015), [0, 0, -1]), { at: [e * 2.33, y + q * 0.045, z], grain: 'x' }); for (const q of [0.57, 4.09]) K.add('brass', cull(box(0.007, 0.097, 0.006, 0.0015), [0, 0, -1]), { at: [e * q, y, z] }); }
    const el = (a, b, n) => Array.from({ length: n }, (_, k) => { const t = k / n * PI * 2; return [Math.cos(t) * a, Math.sin(t) * b]; }); K.add('brass', relief(el(0.42, 0.074, K.seg(44, 26)), 0.016, 0.006), { at: [0, y, z] }); const court = s === 0 ? 'red' : s === 2 ? 'teal' : 'frame'; K.add(court, relief(el(0.385, 0.058, K.seg(40, 24)), 0.003, 0.001), { at: [0, y, z + 0.0155], grain: 'x' });
    const motif = s === 0 ? FLAME : s === 2 ? WAVES : null; if (motif) for (const e of s === 0 ? [-0.18, 0, 0.18] : [0]) for (const o of motif) K.add('brass', relief(o.map(([a, b]) => (s === 0 ? [e + a * 0.09, (b - 0.5) * (e ? 0.07 : 0.092)] : [a * 0.38, (b - 0.5) * 0.095])), 0.005, 0.0018), { at: [0, y, z + 0.018] }); else K.add('brass', relief(star(4, 0.05, 0.013), 0.006, 0.002), { at: [0, y, z + 0.018] });
    for (const e of [-1, 1]) { const w = 0.44; K.add('brass', relief([[0, -0.07], [w - 0.09, -0.07], [w - 0.045, -0.045], [w, 0], [w - 0.045, 0.045], [w - 0.09, 0.07], [0, 0.07]].map(([a, b]) => [e * (4.68 - a), b]), 0.012, 0.004), { at: [0, y, z] }); for (const q of [0.09, 0.3]) K.add('brass', screw(0.021, r.range(0, 3)), { at: [e * (4.68 - q), y, z + 0.0125], rot: [PI / 2, 0, 0] }); }
  });
  // Turned feet with felt pads
  for (const x of [-4.2, 0, 4.2]) for (const z of [-4.2, 0, 4.2]) if (x || z) { K.add('brass', lathe([[0.2, -0.488], [0.235, -0.478], [0.25, -0.462], [0.235, -0.446], [0.2, -0.434]], K.seg(28, 16)), { at: [x, 0, z] }); K.add('felt', lathe([[0.19, -0.5], [0.205, -0.498], [0.205, -0.484]], 20), { at: [x, 0, z] }); }
  return K.build();
}

const MARKS = { // flat shapes, [outline, holes, strength]
  move: { color: 0xffb02e, power: 1.7, shapes: () => [ringShape(0.385, 0.425), ringShape(0.0, 0.385, 0.3), ...[0, 1, 2, 3].map((k) => tri(k * PI / 2, 0.386, 0.3, 0.05))] },
  capture: { color: 0xff5038, power: 1.5, shapes: () => [ringShape(0.42, 0.45), ringShape(0.375, 0.387), ringShape(0.0, 0.415, 0.2), ...[0, 1, 2, 3].map((k) => tri(k * PI / 2 + PI / 4, 0.42, 0.56, 0.06))] },
  from: { color: 0x9fd0e8, power: 1.15, shapes: () => [squareShape(0.435, 0.465), squareShape(0, 0.435, 0.2)] },
};
const ringShape = (a, b, q = 1) => { const n = 56, o = { p: [], a: [], i: [] }; for (let k = 0; k <= n; k++) { const t = k / n * PI * 2; for (const [R, s] of [[a, a ? q : q * 0.25], [b, q]]) { o.p.push(Math.cos(t) * R, 0, Math.sin(t) * R); o.a.push(s); } if (k < n) { const v = k * 2; o.i.push(v, v + 3, v + 1, v, v + 2, v + 3); } } return o; };
const squareShape = (a, b, q = 1) => { const o = { p: [], a: [], i: [] }; for (let k = 0; k <= 4; k++) { const t = k * PI / 2 + PI / 4; for (const R of [a, b]) { o.p.push(Math.cos(t) * R * Math.SQRT2, 0, Math.sin(t) * R * Math.SQRT2); o.a.push(a || R ? q : q * 0.25); } if (k < 4) { const v = k * 2; o.i.push(v, v + 3, v + 1, v, v + 2, v + 3); } } return o; };
const tri = (t, r0, r1, w) => { const c = Math.cos(t), s = Math.sin(t), p = [[r0, -w], [r1, 0], [r0, w]].map(([x, z]) => [x * c - z * s, 0, x * s + z * c]), up = (r1 > r0); return { p: (up ? p.reverse() : p).flat(), a: [1, 1, 1], i: [0, 1, 2] }; };
function flatMesh(shapes, color, power, count, dark) {
  const g = new THREE.BufferGeometry(), p = [], a = [], i = []; for (const s of shapes) { const k = p.length / 3; p.push(...s.p); a.push(...s.a); i.push(...s.i.map((x) => x + k)); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(a, 1)); g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(count), 1)); g.setIndex(i);
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: true, fog: false });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aA; attribute float iA; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA * iA;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vA;'); }; m.customProgramCacheKey = () => 'board-flat';
  const o = new THREE.InstancedMesh(g, m, count); o.frustumCulled = false; o.visible = false; o.renderOrder = dark ? 3 : 4; o.count = 0; return o;
}

export async function createBoard({ quality = 'high' } = {}) {
  const root = new THREE.Group(), geometries = build(quality === 'low'), M = new THREE.Matrix4(), S3 = new THREE.Vector3(); root.name = 'board';
  for (const [key, g] of Object.entries(geometries)) { const [name, over] = KEYS[key], m = new THREE.Mesh(g, setMaterial(name, { mode: 'dynamic', quality, ...over })); m.name = `board-${key}`; m.receiveShadow = true; m.castShadow = key === 'frame'; root.add(m); }
  const marks = {}, state = new Map(); for (const [k, d] of Object.entries(MARKS)) { marks[k] = flatMesh(d.shapes(), d.color, d.power, 64); root.add(marks[k]); }
  const radii = [[0, 1], [0.86, 1], [0.97, 0.86], [1.07, 0.5], [1.2, 0.24], [1.45, 0.09], [1.95, 0]], n = 28, blob = { p: [], a: [], i: [] }; for (let j = 0; j < radii.length; j++) for (let k = 0; k <= n; k++) { const t = k / n * PI * 2; blob.p.push(Math.cos(t) * radii[j][0], 0, Math.sin(t) * radii[j][0]); blob.a.push(radii[j][1]); if (j && k < n) { const v = j * (n + 1) + k, u = v - n - 1; blob.i.push(u, v + 1, v, u, u + 1, v + 1); } }
  const contacts = flatMesh([blob], 0x050302, 1, 96, true); contacts.name = 'board-contacts'; root.add(contacts);
  const refresh = () => { for (const [k, m] of Object.entries(marks)) { let c = 0; for (const [sq, s] of state) if (s.style === k && s.amount > 0) { const [x, , z] = squareToWorld(sq & 7, sq >> 3); m.setMatrixAt(c, M.makeTranslation(x, 0.0025, z)); m.geometry.attributes.iA.setX(c++, s.amount); } m.count = c; m.visible = c > 0; m.instanceMatrix.needsUpdate = m.geometry.attributes.iA.needsUpdate = true; } };
  return {
    root,
    /** amount 0..1; 0 removes the mark. style: 'move' | 'capture' | 'from'. */
    highlight(file, rank, amount = 1, style = 'move') { const k = rank * 8 + file; if (amount > 0) state.set(k, { amount: Math.min(1, amount), style }); else state.delete(k); refresh(); },
    clearHighlights() { state.clear(); refresh(); },
    setContacts(list = []) { let c = 0; for (const [x, z, lift = 0, radius = 0.36, strength = 1, turn = 0, stretch = 1] of list) { const a = strength * Math.max(0, 1 - lift * 2.4) ** 1.5; if (a <= 0.004 || c >= 96) continue; const s = radius * (1 + lift * 1.1); contacts.setMatrixAt(c, M.makeRotationY(turn).scale(S3.set(s, 1, s * stretch)).setPosition(x, 0.0015, z)); contacts.geometry.attributes.iA.setX(c++, a * 0.8); } contacts.count = c; contacts.visible = c > 0; contacts.instanceMatrix.needsUpdate = contacts.geometry.attributes.iA.needsUpdate = true; },
    dispose() { root.removeFromParent(); root.traverse((o) => o.geometry?.dispose()); for (const m of [...Object.values(marks), contacts]) m.material.dispose(); },
  };
}
