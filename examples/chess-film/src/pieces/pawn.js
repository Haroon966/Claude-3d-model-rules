// The pawns. Wick of the Hearth Court and Cockle of the Tide Court: small, eager, brave and badly frightened.
// Sculpted by tools/bakes/pawn.mjs. Baked parts are joined by finish and bound to one skeleton, so a whole pawn costs
// six draw calls. The eight variants share the figure and differ in arms, luggage, posture, expression and nerves.
// Hands always hold the weapon and the buckler: poses move the two grips, and two-bone arms follow.
import * as THREE from 'three';
import { createRig, definePiece } from './rig.js';
import { loadVcm } from '../lib/sculpt-loader.js';
import { material } from '../materials.js';
import { clamp, lerp, smooth, smoother, span, ramp, pulse, key, easeIn, easeOut, settle, wander, blink, hash } from '../math.js';

const { sin, cos, PI, hypot, abs, max, min, atan2, floor } = Math;
const step = (a, b, x) => smooth((x - a) / (b - a));
const BASE_R = 0.335, SHUT = 0.92; // SHUT: turn of the upper lids that closes the eyes

// ------------------------------------------------------------------ the eight soldiers of each court
// gear: optional parts. nerves: how much he fidgets. The rest is posture and expression in the rest pose:
// brow (raise), worry (inner ends up; negative is a scowl), lid (0 wide awake), smile, gape, helm [pitch, roll], head [pitch, yaw, roll],
// lean (torso pitch), slump (torso roll), turn (torso yaw), squat, armed / guard: offsets of the two grips.
const VARIANTS = [
  { name: 'the steady one', gear: ['sword', 'swordGrip'], nerves: 0.7, brow: 0.1, worry: 0.1, smile: 0.25 },
  { name: 'the worrier', gear: ['sword', 'swordGrip', 'scarf'], nerves: 1.4, brow: 0.8, worry: 0.55, lid: -0.12, smile: -0.7, helm: [0.1, 0.05], head: [0.02, -0.1, -0.05], lean: -0.05, squat: 0.012, turn: -0.08, guard: [-0.028, 0.035, 0.008] },
  { name: 'the keen one', gear: ['axe', 'axeHaft', 'plume', 'plumeSocket'], nerves: 0.9, brow: 0.6, worry: -0.1, lid: -0.05, smile: 1, gape: 0.1, head: [-0.06, 0.08, 0.05], lean: 0.05, armed: [-0.01, 0.045, 0.02] },
  { name: 'the sleepy one', gear: ['axe', 'axeHaft', 'roll', 'rollStraps'], nerves: 0.3, brow: 0.3, worry: 0.25, lid: 0.42, smile: -0.1, helm: [0.03, -0.12], head: [0.09, 0.05, -0.12], lean: 0.03, slump: -0.03, armed: [0, -0.02, 0], guard: [0, -0.03, 0] },
  { name: 'the grim one', gear: ['sword', 'swordGrip', 'moustache', 'patch'], nerves: 0.45, brow: -0.7, worry: -0.42, lid: 0.16, smile: -0.6, helm: [0.06, 0], head: [0.07, 0.06, 0], turn: 0.1, armed: [0.005, 0.02, 0.02], guard: [-0.012, 0.01, 0.012] },
  { name: 'the old hand', gear: ['axe', 'axeHaft', 'moustache', 'tube', 'tubeCaps'], nerves: 0.35, brow: 0.2, worry: -0.12, lid: 0.22, smile: 0.7, head: [-0.02, -0.12, 0.06], lean: -0.03, slump: 0.02, turn: 0.06 },
  { name: 'the dreamer', gear: ['sword', 'swordGrip', 'charm'], nerves: 0.5, brow: 0.9, worry: 0.25, lid: 0.03, smile: 0.35, gape: 0.16, helm: [-0.05, 0.05], head: [-0.13, 0.16, 0.08], turn: -0.05, armed: [0.01, -0.02, -0.01] },
  { name: 'the new recruit', gear: ['axe', 'axeHaft', 'scarf', 'patch'], nerves: 1.6, brow: 1, worry: 0.45, lid: -0.2, smile: -0.35, gape: 0.05, helm: [0.17, -0.06], head: [0, 0.05, 0.03], lean: -0.03, squat: 0.02, turn: 0.05, armed: [0.02, 0.03, 0.01], guard: [-0.034, 0.02, 0.004] },
];
export const PAWN_VARIANTS = VARIANTS.map((v) => v.name);

// ------------------------------------------------------------------ which bone moves which part
const BONES = ['motion', 'body', 'torso', 'head', 'jaw', 'cornerR', 'cornerL', 'browR', 'browL', 'lids', 'eyeR', 'eyeL', 'helm', 'plume', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'footR', 'footL', 'tail', 'charm'], ID = Object.fromEntries(BONES.map((b, i) => [b, i]));
const only = (bone) => (x, y, z, put) => put(ID[bone], 1);
function weights({ arm: A, mouth }) {
  const spine = (x, y, z, put) => { const t = step(0.4, 0.56, y), b = step(0.16, 0.36, y); put(ID.torso, t); put(ID.body, max(0, b - t)); put(ID.motion, 1 - max(b, t)); };
  const seg = (p, a, b) => { const d = b.map((v, i) => v - a[i]), l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, t = clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l); return [t, hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t)]; };
  const sleeve = (s) => { const S = A[`S${s}`], E = A[`E${s}`], W = A[`W${s}`], n = W.map((v, i) => v - E[i]), l2 = n[0] ** 2 + n[1] ** 2 + n[2] ** 2; return (x, y, z, put) => {
    const p = [x, y, z], [tu, du] = seg(p, S, E), [, df] = seg(p, E, W), along = ((x - E[0]) * n[0] + (y - E[1]) * n[1] + (z - E[2]) * n[2]) / l2, k = step(-0.2, 0.36, along + (df < du ? 0.08 : -0.08)), hand = step(0.85, 1.05, along) * 0.7, top = (1 - step(0, 0.4, tu)) * (1 - k) * 0.55;
    put(ID.torso, top); put(ID[`arm${s}`], 1 - k - top); put(ID[`fore${s}`], k * (1 - hand)); put(ID[`hand${s}`], k * hand); }; };
  const wrist = (s) => { const W = A[`W${s}`], G = A[`G${s}`], d = G.map((v, i) => v - W[i]), l = hypot(...d); return (x, y, z, put) => { const t = ((x - W[0]) * d[0] + (y - W[1]) * d[1] + (z - W[2]) * d[2]) / l, k = step(-0.026, 0.004, t); put(ID[`hand${s}`], k); put(ID[`fore${s}`], 1 - k); }; };
  const rondel = (s) => (x, y, z, put) => { put(ID.torso, 0.5); put(ID[`arm${s}`], 0.5); };
  const corners = (x, y, z) => [-1, 1].map((k) => 0.8 * Math.exp(-(((x - k * 0.037) / 0.02) ** 2 + ((y - mouth - 0.004) / 0.021) ** 2)) * step(0.05, 0.09, z));
  const face = (x, y, z, put) => {
    const n = step(0.672, 0.625, y), line = mouth + 4.1 * x * x, soft = lerp(0.0004, 0.022, step(0.022, 0.046, abs(x))), j = step(line + soft, line - soft, y) * step(0.015, 0.075, z) * step(0.088, 0.05, abs(x)) * (1 - n) * step(0.638, 0.662, y), [r, l] = corners(x, y, z), rest = 1 - n;
    put(ID.torso, n); put(ID.jaw, j * (1 - r - l)); put(ID.cornerR, r * rest); put(ID.cornerL, l * rest); put(ID.head, max(0, rest - j * (1 - r - l) - (r + l) * rest)); };
  const lip = (x, y, z, put) => { const [r, l] = corners(x, y - 0.012, z); put(ID.cornerR, r); put(ID.cornerL, l); put(ID.head, 1 - r - l); };
  const strap = (x, y, z, put) => { const k = step(0.73, 0.66, y) * 0.75; put(ID.jaw, k); put(ID.head, 1 - k); };
  const scarf = (x, y, z, put) => { const k = step(0.615, 0.54, y) * step(-0.04, -0.08, z); put(ID.tail, k); put(ID.torso, 1 - k); };
  const M = only('motion'), T = only('torso'), Hm = only('helm'), R = only('handR'), L = only('handL');
  return {
    base: M, baseBand: M, baseBeads: M, baseMarks: M, ground: M, nails: M, boots: (x, y, z, put) => put(x < 0 ? ID.footR : ID.footL, 1),
    coat: spine, placket: spine, buttons: spine, tabard: spine, emblem: spine, belt: spine, liner: T, buckle: spine, pouch: spine, pouchStud: spine, gorget: T, gorgetStuds: T,
    sleeveR: sleeve('R'), sleeveL: sleeve('L'), cuffR: only('foreR'), cuffL: only('foreL'), rondelR: rondel('R'), rondelL: rondel('L'), handR: wrist('R'), handL: wrist('L'),
    shieldBack: L, shieldFace: L, shieldMetal: L, head: face, lids: only('lids'), browR: only('browR'), browL: only('browL'), teeth: only('head'), hair: only('head'), eyeR: only('eyeR'), eyeL: only('eyeL'),
    helm: Hm, helmMetal: Hm, helmRivets: Hm, neckGuard: Hm, strap, strapBuckle: only('head'),
    gear_sword: R, gear_swordGrip: R, gear_axe: R, gear_axeHaft: R, gear_scarf: scarf, gear_roll: T, gear_rollStraps: T, gear_tube: T, gear_tubeCaps: T, gear_plume: only('plume'), gear_plumeSocket: Hm, gear_moustache: lip, gear_patch: Hm, gear_charm: only('charm'),
  };
}

// ------------------------------------------------------------------ finishes that differ from the court's plain ones
const FINISH = {
  hearth: {
    cloth: ['clothRed', { scale: 9, bump: 0.32, sheen: 0x9a4436 }], leather: ['leatherRed', { scale: 6.5, bump: 0.45, color: 0x6a3219 }],
    eyes: ['bone', { color: 0xddd2ba, detail: 'enamel', bump: 0.04, rough: 0.14, roughVar: 0.04, paint: 0x40260f, paintRough: 0.1, cavity: 0x040202, cavityMix: 1, coat: 1, coatRough: 0.03 }],
  },
  tide: {
    cloth: ['clothTeal', { scale: 9, bump: 0.32 }], leather: ['leatherDark', { scale: 6.5, bump: 0.45 }],
    eyes: ['bone', { color: 0xcdc6b5, detail: 'enamel', bump: 0.04, rough: 0.14, roughVar: 0.04, paint: 0x2f5860, paintRough: 0.1, cavity: 0x020304, cavityMix: 1, coat: 1, coatRough: 0.03 }],
  },
};
/** Turned eyeball facing +z. Rings sit exactly on the pupil and iris borders, so the painted edges stay crisp. */
function eyeball(at, R, lod) {
  const n = [13, 10, 7][lod], P = 0.21, I = 0.5, all = [[0, 255, 255], [P, 255, 255], [P + 0.004, 110, 255], [0.32, 20, 255], [I - 0.05, 90, 255], [I, 200, 255], [I + 0.004, 60, 0], [0.8, 0, 0], [1.25, 0, 0], [1.8, 70, 0]], p = [], N = [], b = [], idx = [];
  all.filter((_, i) => !lod || (lod === 1 ? [0, 1, 5, 6, 8] : [0, 1, 5, 7]).includes(i)).forEach(([a, cav, paint], j) => { for (let i = 0; i <= n; i++) { const f = i / n * 2 * PI, x = sin(a) * cos(f), y = sin(a) * sin(f), z = cos(a), bulge = a < I ? 0.0012 * (1 - (a / I) ** 2) : 0; p.push(at[0] + x * R, at[1] + y * R, at[2] + z * (R + bulge)); N.push(x * 32767, y * 32767, z * 32767, 0); b.push(clamp(0.12 + y * 0.8) * 150, cav, paint, 255); if (j && i) { const c = j * (n + 1) + i, d = c - n - 1; idx.push(d - 1, c - 1, c, d - 1, c, d); } } });
  return { pos: new Float32Array(p), nrm: new Int16Array(N), bake: new Uint8Array(b), idx };
}

// ------------------------------------------------------------------ joining: one geometry per finish, cached and reused by every pawn that wears the same parts
const joined = new Map();
function join(file, role, list, lod) {
  const id = `${file.header.name}.${lod}/${role}/${list.map((r) => r.name).join()}`; if (joined.has(id)) return joined.get(id);
  const W = weights(file.header.meta), { eye, eyeR } = file.header.meta, src = list.map((r) => { const g = file.geometries[r.name]; return { name: r.name, pos: g.attributes.position.array, nrm: g.attributes.normal.data.array, bake: g.attributes.bake.array, idx: g.index.array }; });
  if (role === 'eyes') for (const s of [-1, 1]) src.push({ name: s < 0 ? 'eyeR' : 'eyeL', ...eyeball([eye[0] * s, eye[1], eye[2]], eyeR, lod) });
  const nv = src.reduce((a, q) => a + q.pos.length / 3, 0), ni = src.reduce((a, q) => a + q.idx.length, 0), pos = new Float32Array(nv * 3), nrm = new Int16Array(nv * 4), bake = new Uint8Array(nv * 4), si = new Uint8Array(nv * 4), sw = new Float32Array(nv * 4), idx = new Uint16Array(ni); let v = 0, t = 0;
  for (const q of src) {
    const fn = W[q.name]; if (!fn) throw new Error(`pawn: no bone weights for part ${q.name}`);
    pos.set(q.pos, v * 3); nrm.set(q.nrm, v * 4); bake.set(q.bake, v * 4); for (let i = 0; i < q.idx.length; i++) idx[t + i] = q.idx[i] + v;
    const n = q.pos.length / 3; for (let i = 0; i < n; i++) { let c = 0, sum = 0; const o = (v + i) * 4; fn(q.pos[i * 3], q.pos[i * 3 + 1], q.pos[i * 3 + 2], (bone, w) => { if (w > 1e-3 && c < 4) { si[o + c] = bone; sw[o + c++] = w; sum += w; } }); for (let j = 0; j < c; j++) sw[o + j] /= sum; }
    v += n; t += q.idx.length;
  }
  const g = new THREE.BufferGeometry(), set = (n, a, s, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, norm)); g.name = id;
  set('position', pos, 3); set('normal', nrm, 4, true); set('bake', bake, 4, true); set('skinIndex', si, 4); set('skinWeight', sw, 4); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingBox = new THREE.Box3().setFromBufferAttribute(g.attributes.position); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.55, 0), 0.8);
  joined.set(id, g); return g;
}
const DIRS = Array.from({ length: 160 }, (_, i) => { const y = 1 - (i + 0.5) / 80, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [cos(a) * r, y, sin(a) * r]; }), hulls = new Map();
/** Outermost points of a geometry for each main bone. They decide how a toppled pawn rests on the board. */
function hull(g) {
  if (hulls.has(g)) return hulls.get(g); const P = g.attributes.position.array, I = g.attributes.skinIndex.array, W = g.attributes.skinWeight.array, by = new Map(), o = [];
  for (let i = 0; i < P.length / 3; i++) { let b = 0; for (let k = 1; k < 4; k++) if (W[i * 4 + k] > W[i * 4 + b]) b = k; const id = I[i * 4 + b]; (by.get(id) ?? by.set(id, []).get(id)).push(i); }
  for (const list of by.values()) { const keep = new Set(); for (const d of DIRS) { let best = -1e9, at = 0; for (const i of list) { const v = P[i * 3] * d[0] + P[i * 3 + 1] * d[1] + P[i * 3 + 2] * d[2]; if (v > best) { best = v; at = i; } } keep.add(at); } for (const i of keep) o.push({ p: new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), b: [0, 1, 2, 3].map((k) => [I[i * 4 + k], W[i * 4 + k]]).filter((q) => q[1] > 0), base: I[i * 4] === ID.motion && P[i * 3 + 1] < 0.12 }); }
  hulls.set(g, o); return o;
}

// ------------------------------------------------------------------ arms
const V = (...a) => new THREE.Vector3(...a), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const frame = (u, n, o) => { v1.copy(u).normalize(); v2.copy(n).addScaledVector(v1, -n.dot(v1)).normalize(); v3.crossVectors(v1, v2); return o.makeBasis(v1, v2, v3); };

export async function createPawn(opts = {}) {
  const { court = 'hearth', quality = 'high' } = opts, H = court === 'hearth', variant = opts.variant ?? 0, me = { nerves: 1, brow: 0, worry: 0, lid: 0, smile: 0, gape: 0, helm: [0, 0], head: [0, 0, 0], lean: 0, slump: 0, turn: 0, squat: 0, armed: [0, 0, 0], guard: [0, 0, 0], ...VARIANTS[variant % 8] }, seed = variant * 17 + (H ? 3 : 101);
  const url = (l) => new URL(`../../assets/pawn/pawn-${court}.lod${l}.vcm`, import.meta.url).href, first = opts.lod ?? { high: 1, medium: 1, low: 2 }[quality] ?? 1, file = await loadVcm(url(first)), meta = file.header.meta, A = meta.arm, Y = meta.eye;
  const pivots = {
    body: { at: [0, 0.2, 0], parent: 'motion' }, torso: { at: meta.torso, parent: 'body' }, head: { at: meta.neck, parent: 'torso' }, jaw: { at: [0, 0.738, 0.005], parent: 'head' }, cornerR: { at: [-0.037, meta.mouth, 0.1], parent: 'head' }, cornerL: { at: [0.037, meta.mouth, 0.1], parent: 'head' },
    browR: { at: [-0.052, 0.83, 0.12], parent: 'head' }, browL: { at: [0.052, 0.83, 0.12], parent: 'head' }, lids: { at: [0, Y[1], Y[2]], parent: 'head' }, eyeR: { at: [-Y[0], Y[1], Y[2]], parent: 'head' }, eyeL: { at: Y, parent: 'head' },
    helm: { at: [0, 0.83, -0.01], parent: 'head' }, plume: { at: meta.plume, parent: 'helm' }, tail: { at: meta.tail, parent: 'torso' }, charm: { at: meta.charm, parent: 'body' },
    footR: { at: [-0.071, 0.117, 0.06], parent: 'motion' }, footL: { at: [0.071, 0.117, 0.06], parent: 'motion' }, gripR: { at: A.GR, parent: 'torso' }, gripL: { at: A.GL, parent: 'torso' },
    armR: { at: A.SR, parent: 'torso' }, foreR: { at: A.ER, parent: 'torso' }, handR: { at: A.GR, parent: 'torso' }, armL: { at: A.SL, parent: 'torso' }, foreL: { at: A.EL, parent: 'torso' }, handL: { at: A.GL, parent: 'torso' },
  };
  const rig = await createRig({ ...opts, court, variant, type: 'pawn', pivots, lod: first }), P = rig.pivots, { turn, shift } = rig;
  const finish = (role) => { const f = FINISH[court][role]; return f ? material(f[0], { quality, tag: `pawn-${role}`, ...f[1] }) : rig.mats.get(role); };

  // ---- skinned meshes
  const worn = new Set(me.gear.map((g) => `gear_${g}`)), dress = (f, l) => { const by = {}; for (const r of f.header.parts) { if (r.name.startsWith('gear_') && !worn.has(r.name)) continue; if (r.count === 0) continue; (by[r.material === 'bone' ? 'eyes' : r.material] ??= []).push(r); } by.eyes ??= []; return Object.fromEntries(Object.entries(by).map(([role, list]) => [role, join(f, role, list, l)])); };
  let geos = dress(file, first); rig.root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONES.map((b) => P[b])), inverse = skeleton.boneInverses;
  for (const [role, g] of Object.entries(geos)) { const m = new THREE.SkinnedMesh(g, finish(role)); m.name = role; m.castShadow = role !== 'eyes'; m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(V(0, 0.55, 0), 0.95); m.boundingBox = new THREE.Box3(V(-0.34, 0, -0.34), V(0.34, 1.055, 0.34)); P.motion.add(m); m.updateMatrixWorld(true); m.bind(skeleton, m.matrixWorld); rig.meshes[role] = m; }
  const setLod0 = rig.setLod; let want = first;
  rig.setLod = async (l) => { l = clamp(Math.round(l), 0, 2); want = l; const f = await loadVcm(url(l)); if (want !== l) return; await setLod0(l); geos = dress(f, l); for (const [role, g] of Object.entries(geos)) rig.meshes[role].geometry = g; };
  const dispose0 = rig.dispose; rig.dispose = () => { skeleton.dispose(); dispose0(); };

  // ---- arms: shoulder, elbow and hand are placed from the two grips, in torso space, after every pose
  const O = V(...meta.torso), arms = ['R', 'L'].map((s) => {
    const at = (k) => V(...A[k + s]).sub(O), S = at('S'), E = at('E'), W = at('W'), G = at('G'), pole = V(...A[`POLE_${s}`]).normalize(), n = V().crossVectors(W.clone().sub(S), pole);
    return { s, S, pole, a: S.distanceTo(E), b: E.distanceTo(W), wrist: W.clone().sub(G), up: frame(E.clone().sub(S), n, new THREE.Matrix4()).clone().transpose(), fore: frame(W.clone().sub(E), n, new THREE.Matrix4()).clone().transpose() };
  }), E = V(), W = V(), D = V(), N = V(), Q = V();
  function solve() {
    for (const { s, S, pole, a, b, wrist, up, fore } of arms) {
      const grip = P[`grip${s}`], hand = P[`hand${s}`], arm = P[`arm${s}`], low = P[`fore${s}`];
      hand.quaternion.copy(grip.quaternion); hand.position.copy(grip.position); W.copy(wrist).applyQuaternion(grip.quaternion).add(grip.position); D.copy(W).sub(S);
      const l = D.length(), L = clamp(l, 0.07, a + b - 0.0008); if (L !== l) { D.multiplyScalar(L / l); hand.position.add(v4.copy(S).add(D).sub(W)); W.copy(S).add(D); }
      D.divideScalar(L); const q = Q.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(), t = (a * a - b * b + L * L) / (2 * L); E.copy(S).addScaledVector(D, t).addScaledVector(q, Math.sqrt(max(0, a * a - t * t))); N.crossVectors(v5.copy(W).sub(S), pole);
      arm.quaternion.setFromRotationMatrix(frame(v4.copy(E).sub(S), N, m1).multiply(up)); low.position.copy(E); low.quaternion.setFromRotationMatrix(frame(v4.copy(W).sub(E), N, m1).multiply(fore));
    }
  }

  // ---- small vocabulary for the poses
  const face = ({ brow = 0, worry = 0, lid = 0, smile = 0, gape = 0 }) => {
    for (const [s, k] of [['R', 1], ['L', -1]]) { shift(`brow${s}`, 0, 0.0062 * brow - 0.003 * max(0, -worry), 0); turn(`brow${s}`, 0, 0, k * 0.55 * worry); shift(`corner${s}`, -k * 0.0035 * max(0, smile), 0.0075 * smile, -0.002 * max(0, smile)); }
    turn('lids', SHUT * lid, 0, 0); turn('jaw', gape * 0.5, 0, 0);
  };
  const eyes = (yaw, pitch) => { turn('eyeR', pitch, yaw, 0); turn('eyeL', pitch, yaw, 0); turn('lids', pitch * 0.5, 0, 0); };
  const sword = (x, y, z, rx = 0, ry = 0, rz = 0) => { shift('gripR', x, y, z); turn('gripR', rx, ry, rz); }, shield = (x, y, z, rx = 0, ry = 0, rz = 0) => { shift('gripL', x, y, z); turn('gripL', rx, ry, rz); };
  const crouch = (k) => { shift('body', 0, -k, 0); };
  /** Loose things lag behind: helmet, feather, scarf end, whatever hangs from the belt. */
  const loose = (pitch, roll) => { turn('helm', pitch * 0.35, 0, roll * 0.35); turn('plume', pitch * 0.8, 0, roll * 0.5); turn('tail', pitch, 0, roll); turn('charm', pitch * 1.3, 0, roll * 1.3); };
  const unit = (dx, dz) => { const l = hypot(dx, dz); return l > 1e-6 ? [dx / l, dz / l, l] : [0, 1, 0]; }, wrap = (a) => a - PI * 2 * Math.round(a / (PI * 2));
  /** Tip the figure towards a direction while the low rim of the base stays on the board. */
  const tip = (dx, dz, a) => { rig.lean(dx, dz, a); shift('motion', 0, sin(abs(a)) * BASE_R, 0); };
  const spin = (a) => { if (a) P.motion.quaternion.multiply(qa.setFromAxisAngle(v1.set(0, 1, 0), a)); };

  const reset0 = rig.reset, reset = () => { // the variant's own stance belongs to the rest pose
    reset0(); face(me); turn('helm', me.helm[0], 0, me.helm[1]); shift('helm', 0, -0.03 * max(0, me.helm[0]), 0); turn('head', ...me.head); turn('torso', me.lean, me.turn, me.slump); crouch(me.squat); shift('gripR', ...me.armed); shift('gripL', ...me.guard); solve();
  };
  rig.reset = reset;

  const M = new THREE.Matrix4(), bone = BONES.map(() => new THREE.Matrix4());
  /** Lowest point of the base and of the rest of the figure for a trial rotation q of the motion pivot. */
  function survey() {
    const local = (name) => { M.identity(); for (let o = P[name]; o !== P.motion; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); } return M; };
    BONES.forEach((b, i) => bone[i].copy(local(b)).multiply(inverse[i])); const base = [], rest = [];
    for (const g of Object.values(geos)) for (const { p, b, base: isBase } of hull(g)) { const q = V(); for (const [i, w] of b) q.addScaledVector(v1.copy(p).applyMatrix4(bone[i]), w); (isBase ? base : rest).push(q); }
    const low = (list, q) => { let y = 1e9; for (const p of list) y = min(y, v1.copy(p).applyQuaternion(q).y); return y; };
    return (q) => [low(base, q), low(rest, q)];
  }

  const nv = me.nerves, poses = {
    // Tries to stand to attention and cannot. The feet shuffle, the eyes dart, he swallows, and now and then his knees knock.
    idle(t) {
      const u = t + variant * 5.7 + (H ? 0 : 2.3), breath = sin(u * (1.7 + 0.25 * nv)), sway = wander(u * 0.45, seed);
      const j = floor(u / 1.15), look = (i) => (hash(i, seed + 13) - 0.5) * 0.75 * min(1.2, 0.5 + nv * 0.5), dart = lerp(look(j - 1), look(j), smooth((u / 1.15 - j) / 0.09)), follow = lerp(look(j - 1), look(j), smooth((u / 1.15 - j - 0.08) / 0.35));
      const every = 5.2 / (0.55 + 0.45 * nv), n = floor(u / every), at = (n + 0.25 + 0.4 * hash(n, seed + 5)) * every, knock = nv * pulse(u, at, at + 0.15, at + 0.6, at + 0.95), shake = knock * sin(u * 46), gulp = pulse(u, at + 1.05, at + 1.18, at + 1.24, at + 1.45) * min(1, nv);
      const w = 2.7, k = floor(u / w), tap = pulse(u / w - k, 0.5, 0.56, 0.58, 0.66), left = hash(k, seed + 31) > 0.5, tapOn = hash(k, seed + 37) < 0.35 + 0.3 * nv ? tap : 0;
      turn('body', 0, 0.012 * shake, 0.02 * sway); crouch(0.004 * knock + 0.0016 * tapOn); shift(left ? 'footL' : 'footR', 0, 0.016 * tapOn, 0.004 * tapOn); turn(left ? 'footL' : 'footR', -0.16 * tapOn, 0, 0);
      turn('torso', 0.012 * breath + 0.01 * wander(u * 0.5, seed + 2), 0.045 * follow, -0.018 * sway); shift('torso', 0.0011 * shake, 0.0018 * breath, 0);
      turn('head', -0.012 * breath + 0.05 * wander(u * 0.6, seed + 3) - 0.05 * gulp, 0.62 * follow, 0.05 * wander(u * 0.4, seed + 4) + 0.012 * shake); eyes(0.42 * dart, 0.08 * wander(u * 0.7, seed + 21) * nv);
      face({ lid: (1 - max(0, me.lid)) * blink(u, seed, 3.1) * 1.02, worry: 0.22 * knock + 0.08 * wander(u * 0.5, seed + 8), brow: 0.35 * smooth(abs(wander(u * 0.6, seed + 9))) + 0.3 * knock, smile: -0.35 * knock - 0.2 * gulp, gape: 0.1 * knock });
      sword(0.0015 * shake, 0.003 * breath + 0.007 * smooth(clamp(wander(u * 0.5, seed + 6))), 0, 0.03 * wander(u * 0.55, seed + 7) + 0.02 * shake, 0, 0.02 * sway); shield(-0.008 * knock, 0.003 * breath + 0.012 * knock, 0, 0.03 * wander(u * 0.4, seed + 10), 0, 0.02 * shake);
      loose(0.05 * wander(u * 0.8, seed + 11) - 0.02 * breath, 0.05 * wander(u * 0.7, seed + 12) + 0.03 * shake); solve();
    },
    lookAt(target, amount = 1) {
      const a = clamp(amount), x = target[0], y = target[1] - 0.78, z = target[2], yaw = clamp(atan2(x, z), -1.35, 1.35), pitch = clamp(-atan2(y, max(0.2, hypot(x, z))), -0.6, 0.5), hy = clamp(yaw * 0.62, -0.72, 0.72), hp = clamp(pitch * 0.62, -0.32, 0.26);
      turn('torso', 0, yaw * 0.16 * a, 0); turn('head', hp * a, hy * a, -0.06 * hy * a); eyes(clamp(yaw * 0.84 - hy, -0.32, 0.32) * a, clamp(pitch - hp, -0.28, 0.25) * a); face({ brow: 0.45 * max(0, -pitch) * a }); solve();
    },

    // A deep breath, then a quick march with the base rocking from edge to edge, and a stop that nearly tips him over.
    move(p, { dx = 0, dz = 0 } = {}) {
      const [ux, uz, d] = unit(dx, dz), k = min(1, d * 1.5), steps = max(2, Math.round(d * 2) + 1), a0 = 0.16, a1 = 0.82, s = span(p, a0, a1) * steps, i = min(steps - 1, floor(s)), f = s - i, on = pulse(p, a0 - 0.02, a0 + 0.04, a1 - 0.03, a1 + 0.02) * k;
      let e = 0; { const g = (i + smooth(clamp(f * 1.12 - 0.04))) / steps; e = p <= a0 ? 0 : p >= a1 ? 1 : lerp(g, s / steps, 0.45); }
      const hop = sin(PI * f) * on, side = i % 2 ? 1 : -1, yaw = clamp(wrap(rig.heading(dx, dz)), -1, 1) * 0.7 * pulse(p, 0.03, 0.16, 0.8, 0.94), c = cos(yaw), n = sin(yaw), lx = ux * c - uz * n, lz = ux * n + uz * c;
      const stop = settle(span(p, a1 - 0.02, 1), 1.5, 3.2) * step(a1 - 0.05, a1 - 0.02, p) * k, wind = pulse(p, 0, 0.1, 0.12, 0.2) * k, ahead = 0.045 * on - 0.05 * wind + 0.085 * stop;
      rig.travel(dx, dz, e, 0.03 * hop); const roll = 0.115 * side * hop; // forward lean and side to side rock share one tilt
      const ax = V(uz * ahead + ux * roll, 0, -ux * ahead + uz * roll), tilt = ax.length(); if (tilt > 1e-5) { P.motion.quaternion.premultiply(qb.setFromAxisAngle(ax.divideScalar(tilt), tilt)); shift('motion', 0, sin(tilt) * BASE_R, 0); } spin(yaw);
      for (const [foot, q] of [['footR', side < 0 ? 0 : 1], ['footL', side < 0 ? 1 : 0]]) { shift(foot, 0, 0.03 * hop * q, 0.012 * hop * q); turn(foot, -0.35 * hop * q, 0, 0); }
      crouch(0.016 * wind + 0.01 * on * (1 - hop) + 0.012 * max(0, stop)); turn('body', 0, 0.1 * side * hop, -roll * 0.5); turn('torso', lz * (0.05 * on - 0.05 * wind + 0.1 * stop), -0.16 * side * hop, -lx * 0.05 * on - roll * 0.35);
      turn('head', -0.05 * wind + 0.03 * on - 0.12 * stop, 0.08 * side * hop + yaw * 0.25, roll * 0.55); face({ brow: 0.7 * wind + 0.7 * max(0, stop), worry: 0.3 * wind - 0.28 * on, lid: -0.1 * wind, smile: -0.2 * on, gape: 0.22 * wind + 0.12 * max(0, stop) });
      sword(0.006 * on, 0.03 * on + 0.012 * side * hop + 0.02 * stop, 0.02 * side * hop, -0.12 * on - 0.2 * stop, 0, 0.06 * side * hop); shield(-0.012 * on, 0.025 * on - 0.012 * side * hop + 0.03 * max(0, stop), 0.012 * on, -0.08 * on, 0, 0);
      loose(0.32 * stop - 0.14 * on + 0.12 * cos(PI * 2 * f) * on, -roll * 1.6); solve();
    },

    /** He sees it coming: ducks, leans away and gets the buckler up. k 0..1, layered before the blow. */
    brace(k) {
      crouch(0.032 * k); turn('torso', -0.16 * k, 0.1 * k, 0); turn('head', -0.1 * k, 0, 0.05 * k); shield(-0.05 * k, 0.12 * k, 0.012 * k, -0.35 * k, -0.2 * k, 0); sword(0.012 * k, 0.03 * k, -0.03 * k, -0.25 * k, 0, 0);
      face({ lid: -0.3 * k, brow: 1.1 * k, worry: 0.5 * k, gape: 0.45 * k, smile: -0.5 * k }); solve();
    },

    // Eyes screwed shut, buckler first, he runs at it and swings. Then he opens one eye to see whether it worked.
    attack(p, { dx = 0, dz = 0 } = {}) {
      const hit = 0.5, [ux, uz, d] = unit(dx, dz), near = d > 0 ? clamp(1 - 0.72 / d, 0, 1) : 0, yaw = wrap(rig.heading(dx, dz)) * ramp(p, 0.04, 0.2, smoother) * (1 - ramp(p, 0.8, 0.97, smoother));
      const run = span(p, 0.2, 0.42), s = run * 2, f = s - floor(min(1.999, s)), side = s < 1 ? -1 : 1, rock = run > 0 && run < 1 ? sin(PI * f) : 0, leap = sin(PI * span(p, 0.42, 0.54)), back = pulse(p, hit, hit + 0.03, 0.55, 0.64);
      const e = near * (0.62 * run + 0.38 * ramp(p, 0.42, hit)) - 0.05 * back * min(1, d) + (1 - near) * ramp(p, 0.62, 0.8, smoother), gather = pulse(p, 0.02, 0.12, 0.17, 0.24), stride = pulse(p, 0.62, 0.68, 0.74, 0.8);
      const ahead = key(p, [0, 0], [0.14, -0.05], [0.24, 0.07], [0.42, 0.06], [hit, 0.13, easeIn], [0.6, -0.04, easeOut], [0.7, 0.045], [0.8, -0.03], [0.88, 0.012], [1, 0]), roll = 0.1 * side * rock + 0.06 * sin(PI * 2 * span(p, 0.62, 0.8)) * stride;
      rig.travel(dx, dz, e, 0.02 * rock + 0.085 * leap + 0.018 * stride); const ax = V(uz * ahead + ux * roll, 0, -ux * ahead + uz * roll), tilt = ax.length(); if (tilt > 1e-5) { P.motion.quaternion.premultiply(qb.setFromAxisAngle(ax.divideScalar(tilt), tilt)); shift('motion', 0, sin(tilt) * BASE_R, 0); } spin(yaw);
      const swing = pulse(p, 0.12, 0.36, 0.64, 0.8), chop = key(p, [0.1, 0], [0.4, -1], [hit, 1, easeIn], [0.6, 0.86, easeOut], [0.78, 0]), up = pulse(p, 0.14, 0.4, 0.42, hit, smooth), on = pulse(p, 0.2, 0.26, 0.5, 0.62), proud = pulse(p, 0.76, 0.83, 0.92, 0.99), peek = pulse(p, 0.56, 0.6, 0.7, 0.76);
      sword(lerp(0, -0.012, swing) + 0.075 * max(0, chop), 0.27 * up + 0.035 * max(0, chop) + 0.07 * proud, -0.115 * up + 0.115 * max(0, chop), chop < 0 ? 0.62 * chop : 1.05 * chop, 0, -0.16 * up); shield(-0.045 * on - 0.02 * gather, 0.055 * on + 0.045 * gather - 0.02 * max(0, chop), 0.03 * on, -0.12 * on, -0.25 * on, 0);
      crouch(0.02 * gather + 0.012 * back); for (const [foot, q] of [['footR', side < 0 ? 0 : 1], ['footL', side < 0 ? 1 : 0]]) { shift(foot, 0, 0.028 * rock * q + 0.02 * leap * q, 0.01 * rock * q); turn(foot, -0.35 * rock * q + 0.2 * leap, 0, 0); }
      turn('body', 0, 0.08 * chop, 0); turn('torso', key(p, [0, 0], [0.14, 0.05], [0.4, -0.1], [hit, 0.22, easeIn], [0.62, 0.08], [0.8, -0.05], [0.95, 0], [1, 0]), -0.22 * chop, 0); turn('head', key(p, [0, 0], [0.16, 0.12], [0.42, 0.06], [hit, 0.05], [0.62, -0.04], [0.8, -0.1], [1, 0]), 0.14 * chop + 0.3 * sin(PI * 2 * span(p, 0.63, 0.76)) * peek, 0.1 * peek);
      const shut = pulse(p, 0.13, 0.19, 0.55, 0.6), awe = pulse(p, 0.57, 0.62, 0.74, 0.84);
      face({ lid: (1 - me.lid) * shut - 0.18 * awe, worry: 0.45 * pulse(p, 0.03, 0.12, 0.18, 0.3) - 0.3 * on + 0.3 * awe, brow: 0.6 * gather - 0.5 * on + 1.1 * awe, gape: 0.42 * pulse(p, 0.24, 0.34, 0.52, 0.58) + 0.3 * awe, smile: -0.5 * shut + 1.1 * proud });
      loose(key(p, [0, 0], [0.14, 0.06], [0.3, -0.2], [0.42, -0.24], [0.54, 0.5, easeOut], [0.66, -0.15], [0.78, 0.08], [0.9, 0], [1, 0]), -roll * 1.2); solve();
    },

    // The blow spins him half round. He balances on one edge, windmilling, thinks he has saved it, and goes over on his back.
    captured(p, { dx = 0, dz = 0 } = {}) {
      if (p <= 0) return; const [ux, uz] = unit(dx, dz), limp = ramp(p, 0.62, 0.86), wind = pulse(p, 0.14, 0.24, 0.46, 0.62), wave = sin(p * PI * 9) * wind, jolt = pulse(p, 0, 0.05, 0.1, 0.24);
      const over = key(p, [0, 0], [0.12, 0.25, easeOut], [0.24, 0.14], [0.38, 0.27], [0.46, 0.255], [0.68, 1, easeIn], [0.755, 0.945, easeOut], [0.82, 1, easeIn], [0.87, 0.987, easeOut], [0.92, 1], [1, 1]);
      turn('torso', -0.07 * jolt + 0.05 * wave, 0.1 * wave, 0.05 * wave); turn('head', 0.2 * pulse(p, 0.02, 0.1, 0.5, 0.66) - 0.2 * jolt + 0.05 * limp - me.head[0] * limp, 0.24 * limp, 0.1 * wave + 0.07 * limp);
      const land = pulse(p, 0.66, 0.69, 0.7, 0.8); // whatever is loose arrives a moment later
      turn('helm', (H ? 0.3 : 0.1) * ramp(p, 0.66, 0.78, easeOut) - 0.16 * jolt, (H ? 0.06 : 0.3) * limp, 0.06 * wave); shift('helm', 0, (H ? -0.012 : 0) * limp + 0.012 * jolt, 0); turn('tail', -0.5 * limp + 0.4 * jolt, 0, 0.3 * wave); turn('charm', -0.4 * limp, 0, 0.4 * wave); turn('plume', 0.3 * jolt - 0.2 * land, 0, 0);
      sword(-0.05 * wind - 0.03 * limp, 0.12 * wind + 0.05 * wave - 0.02 * limp + 0.05 * land, 0.03 * wave - 0.05 * limp, -0.5 * wind + 0.5 * wave + 0.25 * limp, 0, 0.55 * wind + 0.62 * limp); shield(0.045 * wind - 0.02 * limp, 0.09 * wind - 0.05 * wave - 0.03 * limp + 0.03 * land, -0.02 * wind - 0.012 * limp, -0.3 * wind + 0.15 * limp, 0.5 * wind, -0.3 * wave);
      for (const [foot, k] of [['footR', 1], ['footL', -1]]) { shift(foot, 0, 0.018 * max(0, k * wave) + 0.014 * land, 0); turn(foot, -0.3 * max(0, k * wave) - 0.12 * limp, 0, k * 0.1 * limp); }
      face({ lid: -0.25 * pulse(p, 0.01, 0.05, 0.6, 0.68) + (1.02 - me.lid) * ramp(p, 0.74, 0.86), brow: 1.1 * pulse(p, 0.01, 0.06, 0.62, 0.8) + 0.3 * limp, worry: 0.45 * ramp(p, 0.02, 0.1) - (me.worry - 0.1) * limp, gape: 0.7 * pulse(p, 0.01, 0.05, 0.12, 0.2) + 0.5 * pulse(p, 0.44, 0.52, 0.66, 0.74) + 0.16 * limp, smile: -0.6 * ramp(p, 0.02, 0.1) }); solve();
      const low = survey(), q = new THREE.Quaternion(), axis = V(uz, 0, -ux), yaw = 0.55 * ramp(p, 0, 0.3, easeOut), trial = (a) => q.setFromAxisAngle(axis, a).multiply(qa.setFromAxisAngle(v2.set(0, 1, 0), yaw));
      let lo = 0.9, hi = 1.8; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, [b, o] = low(trial(m)); if (o > b) lo = m; else hi = m; } // the angle at which base rim and helmet both touch
      const sink = min(...low(trial(over * lo))); P.motion.quaternion.premultiply(q); rig.travel(dx, dz, key(p, [0, 0], [0.15, 0.34, easeOut], [0.46, 0.46], [0.7, 0.93, easeIn], [0.9, 1, easeOut], [1, 1]), -sink + 0.0035 * min(1, p * 60) + 0.05 * sin(PI * span(p, 0, 0.12)));
    },

    // Two jumps for joy with everything in the air. Then he remembers where he is, looks round, and stands very straight.
    celebrate(p) {
      const T = [[0.08, 0.27], [0.29, 0.48]]; let air = 0, near = 0; for (const [a, b] of T) { air += sin(PI * span(p, a, b)); near += pulse(p, a - 0.07, a, a, a + 0.05) + pulse(p, b - 0.02, b + 0.015, b + 0.02, b + 0.08); }
      const up = pulse(p, 0.05, 0.16, 0.46, 0.6, smoother), shy = pulse(p, 0.56, 0.64, 0.8, 0.9), scan = sin(PI * 2 * span(p, 0.58, 0.8)), sway = sin(PI * span(p, 0.08, 0.27)) - sin(PI * span(p, 0.29, 0.48)), firm = pulse(p, 0.84, 0.9, 0.94, 0.995);
      rig.travel(0, 0, 0, 0.13 * air); crouch(0.022 * min(1, near) + 0.008 * shy - 0.003 * firm); rig.turn('motion', -0.04 * air, 0.12 * sway, 0.05 * sway); shift('motion', 0, 0.017 * abs(sway), 0);
      turn('torso', -0.07 * up + 0.07 * shy - 0.02 * firm, 0.1 * sway, 0.04 * sway); turn('head', -0.14 * up + 0.05 * shy, 0.55 * scan * shy, -0.1 * sway); eyes(0.3 * scan * shy, 0);
      sword(-0.022 * up + 0.01 * shy, 0.3 * up - 0.02 * shy + 0.02 * firm, -0.045 * up, -0.3 * up + 0.12 * sin(p * PI * 14) * up, 0, 0.1 * up); shield(0.05 * up - 0.04 * shy, 0.13 * up + 0.035 * shy + 0.01 * firm, -0.03 * up, -0.35 * up, 0.3 * up - 0.3 * shy, 0.15 * sway);
      for (const [foot, k] of [['footR', 1], ['footL', -1]]) { shift(foot, 0, 0.012 * air, 0); turn(foot, 0.3 * air, 0, k * -0.12 * air); }
      face({ smile: 1.3 * up - 0.6 * shy + 0.35 * firm, gape: 0.5 * up + 0.03 * shy, brow: 0.9 * up + 0.7 * shy, worry: 0.4 * shy - 0.15 * up, lid: 0.55 * max(0, air) * up - 0.12 * shy }); loose(-0.28 * air + 0.35 * min(1, near) * up, 0.12 * sway); solve();
    },
  };
  rig.reset(); return definePiece(rig, { timing: { move: (d) => 0.62 + 0.3 * d, attack: 1.55, attackHit: 0.5, captured: 1.65, celebrate: 2.5 }, ...poses });
}
