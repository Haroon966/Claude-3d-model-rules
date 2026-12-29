// The kings. Aldwin of the Hearth Court and Morcant of the Tide Court: old, dignified, tired, and very heavy.
// The baked parts are joined by material and bound to one skeleton, so cloth, fur and beard bend instead of breaking
// at the joints, and a whole king costs nine or ten draw calls. Hands always follow the props through two-bone arms.
import * as THREE from 'three';
import { createRig, definePiece } from './rig.js';
import { loadVcm } from '../lib/sculpt-loader.js';
import { material } from '../materials.js';
import { clamp, lerp, smooth, smoother, span, ramp, pulse, key, easeIn, easeOut, settle, wander, blink, hash } from '../math.js';

const { sin, cos, PI, hypot, abs, max, min, atan2, floor } = Math;
const step = (a, b, x) => smooth((x - a) / (b - a));
const BASE_R = 0.388;

// ------------------------------------------------------------------ which bone moves which part
const BONES = ['motion', 'body', 'torso', 'head', 'beard', 'beardTip', 'brow', 'lids', 'cloak1', 'cloak2', 'cloak3', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'propR', 'propL', 'eyeR', 'eyeL'], ID = Object.fromEntries(BONES.map((b, i) => [b, i]));
const only = (bone) => (x, y, z, put) => put(ID[bone], 1);
function weights(A) {
  const spine = (y, k, put) => { const t = step(0.64, 0.96, y) * k, b = step(0.2, 0.62, y) * k; put(ID.torso, t); put(ID.body, max(0, b - t)); put(ID.motion, k - max(b, t)); };
  const gown = (x, y, z, put) => spine(y, 1, put);
  // share of an arm in cloth near the shoulder
  const seg = (p, a, b) => { const d = b.map((v, i) => v - a[i]), l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, t = clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l); return [t, hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t)]; };
  const arm = (side) => { const S = A[`S${side}`], E = A[`E${side}`], W = A[`W${side}`], a = ID[`arm${side}`], f = ID[`fore${side}`], h = ID[`hand${side}`]; return (x, y, z, put) => {
    const p = [x, y, z], [tu, du] = seg(p, S, E), [tf, df] = seg(p, E, W), n = W.map((v, i) => v - E[i]), along = ((x - E[0]) * n[0] + (y - E[1]) * n[1] + (z - E[2]) * n[2]) / (n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
    const k = step(-0.16, 0.3, along + (df < du ? 0.08 : -0.08)), hand = step(0.82, 1.02, along) * 0.8, top = (1 - step(0.0, 0.42, tu)) * (1 - k) * 0.5; put(ID.torso, top); put(a, (1 - k) - top); put(f, k * (1 - hand)); put(h, k * hand); }; };
  const cloak = (x, y, z, put) => { const back = 1, up = step(1.0, 1.2, y), a = step(0.98, 0.7, y), b = step(0.66, 0.4, y), side = step(0.13, 0.22, abs(x)) * up * 0.35 * back; put(ID.torso, up - side); put(x < 0 ? ID.armR : ID.armL, side); put(ID.cloak1, (1 - up) * (1 - a)); put(ID.cloak2, (1 - up) * a * (1 - b)); put(ID.cloak3, (1 - up) * a * b); };
  const fur = (x, y, z, put) => { const k = step(0.12, 0.27, abs(x)) * step(-0.17, 0.0, z) * 0.42; put(ID.torso, 1 - k); put(x < 0 ? ID.armR : ID.armL, k); };
  const beard = (x, y, z, put) => { const a = step(1.45, 1.34, y) * step(0.02, 0.13, z), b = step(1.3, 1.08, y); put(ID.head, 1 - a); put(ID.beard, a * (1 - b)); put(ID.beardTip, a * b); };
  const face = (x, y, z, put) => { const n = step(1.36, 1.27, y), b = step(0.055, 0.02, abs(y - 1.562)) * step(0.14, 0.18, z) * 0.75; put(ID.torso, n); put(ID.brow, (1 - n) * b); put(ID.head, (1 - n) * (1 - b)); };
  const hair = (x, y, z, put) => { const n = step(1.42, 1.3, y) * 0.6; put(ID.torso, n); put(ID.head, 1 - n); };
  const wrist = (side) => { const W = A[`W${side}`], G = A[`G${side}`], d = G.map((v, i) => v - W[i]), l = hypot(...d); return (x, y, z, put) => { const t = ((x - W[0]) * d[0] + (y - W[1]) * d[1] + (z - W[2]) * d[2]) / l, k = step(-0.02, 0.02, t); put(ID[`hand${side}`], k); put(ID[`fore${side}`], 1 - k); }; };
  return {
    plinth: only('motion'), plinthRing: only('motion'), baize: only('motion'), robe: gown, hemTrim: gown, boots: only('motion'), belt: gown, stole: gown, stoleEmblem: gown, fringe: gown,
    cloak, cloakTrim: cloak, cloakHalo: cloak, cloakEmblem: cloak, fur, mantle: fur, tails: fur, regalia: (x, y, z, put) => (y < 0.9 ? spine(y, 1, put) : fur(x, y, z, put)), pendantGem: only('torso'),
    sleeveR: arm('R'), cuffR: arm('R'), sleeveL: arm('L'), cuffL: arm('L'), handR: wrist('R'), handL: wrist('L'), signet: only('handR'),
    shaft: only('propR'), propMetal: only('propR'), propGem: only('propR'), blade: only('propR'), hilt: only('propR'), grip: only('propR'),
    scroll: only('propL'), ribbon: only('propL'), seal: only('propL'), barrel: only('propL'), spyglass: only('propL'),
    head: face, lids: only('lids'), brows: only('brow'), hair, beard, beardRing: only('beardTip'), crown: only('head'), crownGems: only('head'), bezels: only('head'), finial: only('head'), post: only('head'), cap: only('head'), eyeR: only('eyeR'), eyeL: only('eyeL'),
  };
}

// ------------------------------------------------------------------ finishes
// Parts that share a finish become one mesh. Roles not listed here come straight from the court.
const JOIN = { hearth: { dark: 'hair', trim: 'leather' }, tide: {} };
const FINISH = {
  hearth: {
    cloth: ['clothRed', { scale: 9, bump: 0.32, sheen: 0x9a4436 }], leather: ['leatherRed', { scale: 6.5, bump: 0.45, color: 0x6a3219 }],
    hair: ['pearwood', { color: 0xb3a28a, color2: 0x74634f, cavity: 0x33241a, cavityMix: 0.72, edge: 0xe6d9c2, edgeMix: 0.4, ringMix: 0.3 }],                                // old man's grey, limed pear
    fur: ['bone', { color: 0xe6dac2, detail: 'woodFine', scale: 3.4, bump: 0.5, rough: 0.62, cavity: 0x6e5338, cavityMix: 0.62 }],
    eyes: ['bone', { color: 0xd9ccb2, detail: 'enamel', bump: 0.04, rough: 0.14, roughVar: 0.04, paint: 0x3a2413, paintRough: 0.1, cavity: 0x040202, cavityMix: 1, coat: 1, coatRough: 0.03 }],
  },
  tide: {
    cloth: ['clothTeal', { scale: 9, bump: 0.32 }], leather: ['leatherDark', { scale: 6.5, bump: 0.45 }],
    fur: ['driftwood', { color: 0x413d39, color2: 0x1f1c1a, cavity: 0x080706, cavityMix: 0.7, edge: 0x8b857c, edgeMix: 0.5, ringMix: 0.35 }],
    hair: ['driftwood', { color: 0x8d8b86, color2: 0x4d4c49, cavity: 0x171615, cavityMix: 0.75, edge: 0xcfccc4, edgeMix: 0.4, ringMix: 0.3 }],
    eyes: ['bone', { color: 0xc3bcab, detail: 'enamel', bump: 0.04, rough: 0.14, roughVar: 0.04, paint: 0x37525a, paintRough: 0.1, cavity: 0x020304, cavityMix: 1, coat: 1, coatRough: 0.03 }],
  },
};

/** Turned eyeball facing +z. Rings sit exactly on the pupil and iris borders, so the painted edges are crisp at any distance. */
function eyeball(at, R, lod) {
  const n = [12, 6, 4][lod], P = 0.19, I = 0.47, rows = [[0, 255, 255], [P, 255, 255], [P + 0.004, 110, 255], [0.3, 20, 255], [I - 0.05, 90, 255], [I, 200, 255], [I + 0.004, 60, 0], [0.7, 0, 0], [1.1, 0, 0], [1.75, 70, 0]], p = [], N = [], b = [], idx = [];
  rows.forEach(([a, cav, paint], j) => { for (let i = 0; i <= n; i++) { const f = i / n * 2 * PI, x = sin(a) * cos(f), y = sin(a) * sin(f), z = cos(a), bulge = a < I ? 0.0012 * (1 - (a / I) ** 2) : 0; p.push(at[0] + x * R, at[1] + y * R, at[2] + z * (R + bulge)); N.push(x * 32767, y * 32767, z * 32767, 0); b.push(clamp(0.15 + y * 0.9) * 170, cav, paint, 255); if (j && i) { const c = j * (n + 1) + i, d = c - n - 1; idx.push(d - 1, c - 1, c, d - 1, c, d); } } });
  return { pos: new Float32Array(p), nrm: new Int16Array(N), bake: new Uint8Array(b), idx };
}

// trimmings too small to survive at the lowest detail; left out there instead of breaking into splinters
const FAR = new Set(['hemTrim', 'cloakTrim', 'cloakHalo', 'fringe', 'tails', 'bezels', 'signet', 'ribbon']);

const joined = new Map();
/** Merge baked parts by finish and add bone weights. Cached for each court and detail level. */
function assemble(file, court, lod) {
  const k = `${file.header.name}.${lod}`; if (joined.has(k)) return joined.get(k);
  const { arm, eye, eyeR } = file.header.meta, W = weights(arm), groups = {};
  const take = (name, role, src) => (groups[JOIN[court][role] ?? role] ??= []).push({ name, ...src });
  for (const r of file.header.parts) { if (lod === 2 && FAR.has(r.name)) continue; const g = file.geometries[r.name]; take(r.name, r.material, { pos: g.attributes.position.array, nrm: g.attributes.normal.data.array, bake: g.attributes.bake.array, idx: g.index.array }); }
  for (const s of [-1, 1]) take(s < 0 ? 'eyeR' : 'eyeL', 'eyes', eyeball([eye[0] * s, eye[1], eye[2]], eyeR, lod));
  const out = {};
  for (const [role, list] of Object.entries(groups)) {
    const nv = list.reduce((a, q) => a + q.pos.length / 3, 0), ni = list.reduce((a, q) => a + q.idx.length, 0), pos = new Float32Array(nv * 3), nrm = new Int16Array(nv * 4), bake = new Uint8Array(nv * 4), si = new Uint8Array(nv * 4), sw = new Float32Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, t = 0;
    for (const q of list) {
      const fn = W[q.name]; if (!fn) throw new Error(`king: no bone weights for part ${q.name}`);
      pos.set(q.pos, v * 3); nrm.set(q.nrm, v * 4); bake.set(q.bake, v * 4); for (let i = 0; i < q.idx.length; i++) idx[t + i] = q.idx[i] + v;
      const n = q.pos.length / 3; for (let i = 0; i < n; i++) { let c = 0, sum = 0; const o = (v + i) * 4; fn(q.pos[i * 3], q.pos[i * 3 + 1], q.pos[i * 3 + 2], (bone, w) => { if (w > 1e-3 && c < 4) { si[o + c] = bone; sw[o + c++] = w; sum += w; } }); for (let j = 0; j < c; j++) sw[o + j] /= sum; }
      v += n; t += q.idx.length;
    }
    const g = new THREE.BufferGeometry(); g.name = `${k}/${role}`; const set = (n, a, s, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, norm));
    set('position', pos, 3); set('normal', nrm, 4, true); set('bake', bake, 4, true); set('skinIndex', si, 4); set('skinWeight', sw, 4); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.3); g.boundingBox = new THREE.Box3().setFromBufferAttribute(g.attributes.position); out[role] = g;
  }
  joined.set(k, out); return out;
}

// ------------------------------------------------------------------ arms
const V = () => new THREE.Vector3(), v1 = V(), v2 = V(), v3 = V(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const frame = (u, n, out) => { v1.copy(u).normalize(); v2.copy(n).addScaledVector(v1, -n.dot(v1)).normalize(); v3.crossVectors(v1, v2); return out.makeBasis(v1, v2, v3); };
function elbowOf(s, w, a, b, pole) { const d = w.clone().sub(s), L = min(d.length(), a + b - 1e-3), n = d.normalize(), q = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(), t = (a * a - b * b + L * L) / (2 * L); return s.clone().addScaledVector(n, t).addScaledVector(q, Math.sqrt(max(0, a * a - t * t))); }

export async function createKing(opts = {}) {
  const { court = 'hearth', quality = 'high' } = opts, H = court === 'hearth', url = (l) => new URL(`../../assets/king/king-${court}.lod${l}.vcm`, import.meta.url).href;
  const first = opts.lod ?? { high: 1, medium: 1, low: 2 }[quality] ?? 1, file = await loadVcm(url(first)), { arm, eye, neck } = file.header.meta, A = arm;
  const pivots = {
    body: { at: [0, 0, 0], parent: 'motion' }, torso: { at: [0, 0.82, 0], parent: 'body' }, head: { at: neck, parent: 'torso' },
    beard: { at: [0, 1.4, 0.17], parent: 'head' }, beardTip: { at: [0, 1.24, 0.215], parent: 'beard' }, brow: { at: [0, 1.56, 0.2], parent: 'head' }, lids: { at: [0, eye[1], eye[2]], parent: 'head' },
    eyeR: { at: [-eye[0], eye[1], eye[2]], parent: 'head' }, eyeL: { at: [eye[0], eye[1], eye[2]], parent: 'head' },
    cloak1: { at: [0, 1.14, -0.13], parent: 'torso' }, cloak2: { at: [0, 0.82, -0.22], parent: 'cloak1' }, cloak3: { at: [0, 0.5, -0.28], parent: 'cloak2' },
    armR: { at: A.SR, parent: 'torso' }, foreR: { at: A.ER, parent: 'armR' }, handR: { at: A.WR, parent: 'foreR' }, armL: { at: A.SL, parent: 'torso' }, foreL: { at: A.EL, parent: 'armL' }, handL: { at: A.WL, parent: 'foreL' },
    propR: { at: A.GR, parent: 'motion' }, propL: { at: A.GL, parent: 'torso' },
  };
  const rig = await createRig({ ...opts, court, type: 'king', pivots, lod: first }), P = rig.pivots, { turn, shift } = rig;
  const finish = (role) => { const f = FINISH[court][role]; return f ? material(f[0], { quality, tag: `king-${court}-${role}`, ...f[1] }) : rig.mats.get(role); };

  // ---- skinned meshes
  const swap = (geos) => { for (const [role, g] of Object.entries(geos)) { if (rig.meshes[role]) rig.meshes[role].geometry = g; } }, geos = assemble(file, court, first);
  rig.root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONES.map((b) => P[b]));
  for (const [role, g] of Object.entries(geos)) { const m = new THREE.SkinnedMesh(g, finish(role)); m.name = role; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6); m.boundingBox = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.4), new THREE.Vector3(0.4, 2.02, 0.4)); P.motion.add(m); m.updateMatrixWorld(true); m.bind(skeleton, m.matrixWorld); rig.meshes[role] = m; }
  const setLod0 = rig.setLod; let want = first;
  rig.setLod = async (l) => { l = clamp(Math.round(l), 0, 2); want = l; const f = await loadVcm(url(l)); if (want !== l) return; await setLod0(l); swap(assemble(f, court, l)); };
  const dispose0 = rig.dispose; rig.dispose = () => { skeleton.dispose(); dispose0(); };

  // ---- arms solved after every pose, from the shoulder, elbow and grip positions
  const rest = {}; for (const s of ['R', 'L']) {
    const v = (a) => new THREE.Vector3(...a), S = v(A[`S${s}`]), E = v(A[`E${s}`]), W = v(A[`W${s}`]), G = v(A[`G${s}`]), pole = v(A[`POLE_${s}`]).normalize(), n = V().crossVectors(W.clone().sub(S), pole);
    rest[s] = { S, pole, a: S.distanceTo(E), b: E.distanceTo(W), grip: W.clone().sub(G), shoulder: S.clone().sub(V().set(...pivots.torso.at)), up: frame(E.clone().sub(S), n, new THREE.Matrix4()).clone().transpose(), fore: frame(W.clone().sub(E), n, new THREE.Matrix4()).clone().transpose() };
  }
  const inMotion = (name, out) => { out.identity(); for (let o = P[name]; o !== P.motion; o = o.parent) { o.updateMatrix(); out.premultiply(o.matrix); } return out; };
  const T = new THREE.Matrix4(), G = new THREE.Matrix4(), Ti = new THREE.Matrix4();
  function solve() {
    inMotion('torso', T); Ti.copy(T).invert(); const qT = qa.setFromRotationMatrix(T);
    for (const s of ['R', 'L']) {
      const r = rest[s]; inMotion(`prop${s}`, G); const w = r.grip.clone().applyMatrix4(G), sh = r.shoulder.clone().applyMatrix4(T), pole = r.pole.clone().applyQuaternion(qT);
      const over = sh.distanceTo(w) - (r.a + r.b) * 0.992; if (over > 0) sh.addScaledVector(w.clone().sub(sh).normalize(), over); // the shoulder reaches after the hand
      const e = elbowOf(sh, w, r.a, r.b, pole), n = V().crossVectors(w.clone().sub(sh), pole);
      const qU = new THREE.Quaternion().setFromRotationMatrix(frame(e.clone().sub(sh), n, m1).multiply(r.up)), qF = new THREE.Quaternion().setFromRotationMatrix(frame(w.clone().sub(e), n, m2).multiply(r.fore)), qH = qb.setFromRotationMatrix(G);
      P[`arm${s}`].position.copy(sh.applyMatrix4(Ti)); P[`arm${s}`].quaternion.copy(qc.copy(qT).invert().multiply(qU)); P[`fore${s}`].quaternion.copy(qU.clone().invert().multiply(qF)); P[`hand${s}`].quaternion.copy(qF.clone().invert().multiply(qH));
    }
    // cloth and beard hang from what carries them: set, not added, so layered poses stay consistent
    const lean = P.torso.rotation.x; P.cloak1.rotation.x = lean > 0 ? -lean * 0.72 : -lean * 0.15; P.cloak1.rotation.z = -P.torso.rotation.z * 0.6; P.cloak1.rotation.y = -P.torso.rotation.y * 0.35;
    const hx = P.head.rotation.x; P.beard.rotation.x = hx > 0 ? -hx * 0.95 : -hx * 0.45; P.beard.rotation.y = -P.head.rotation.y * 0.42; P.beard.rotation.z = -P.head.rotation.z * 0.6;
  }
  const posed = (fn) => (...a) => { fn(...a); solve(); };

  // ------------------------------------------------------------------ pose helpers
  const seed = rig.variant * 7 + (H ? 3 : 41);
  const lid = (close, brow = 0) => { turn('lids', 0.46 * close, 0, 0); shift('brow', 0, 0.006 * brow, 0); };
  const eyes = (yaw, pitch) => { turn('eyeR', pitch, yaw, 0); turn('eyeL', pitch, yaw, 0); if (pitch > 0) turn('lids', pitch * 0.6, 0, 0); };
  const staff = (x, y, z, rx = 0, rz = 0, ry = 0) => { shift('propR', x, y, z); turn('propR', rx, ry, rz); };
  const other = (x, y, z, rx = 0, rz = 0) => { shift('propL', x, y, z); turn('propL', rx, 0, rz); };
  const drag = (a, b = a, side = 0) => { turn('cloak2', a, 0, side); turn('cloak3', b, 0, side); };
  /** Lean the upper body towards a root-space direction. */
  const press = (dir, a, share = 1) => { turn('torso', cos(dir) * a * share, 0, -sin(dir) * a * share); };
  const turnBy = (h) => clamp(h, -1.25, 1.25);

  const poses = {
    idle(t) {
      const b = sin(t * 2 * PI / 5.4 + seed), sway = sin(t * 0.52 + seed) * 0.6 + sin(t * 0.23 + 1) * 0.4;
      shift('torso', 0, 0.0035 * b, 0); turn('torso', -0.011 * b, 0.02 * wander(t * 0.17, seed + 2), 0.012 * sway); turn('body', 0.004 * b, 0, 0.005 * sway);
      // every so often he starts to nod off, then catches himself
      const L = 17, n = floor(t / L), at = 3 + hash(n, seed + 4) * 7, u = t - n * L - at, nod = hash(n, seed + 5) < 0.72 ? smooth(u / 3.4) * (1 - easeOut((u - 3.9) / 0.38)) : 0, wake = u > 4 && u < 6.4 ? pulse(u, 4, 4.3, 5, 6.4) : 0;
      turn('head', 0.024 * wander(t * 0.33, seed) + 0.17 * nod - 0.05 * wake - 0.012 * b, 0.17 * wander(t * 0.21, seed + 9) * (1 - nod * 0.7), 0.035 * wander(t * 0.27, seed + 5) + 0.05 * nod);
      const j = floor(t / 1.9), look = (i) => (hash(i, seed + 13) - 0.5) * 0.42, m = smooth((t / 1.9 - j) / 0.07); eyes(lerp(look(j - 1), look(j), m) * (1 - nod), 0.05 * wander(t * 0.4, seed + 21));
      lid((H ? -0.34 : -0.12) + max(0.06 + 0.05 * wander(t * 0.3, seed + 6), blink(t, seed, 4.3), nod * 0.97 * (1 - wake)) - 0.18 * wake, wake + 0.25 * wander(t * 0.25, seed + 8) - 0.4 * nod);
      drag(0.007 * sway + 0.004 * b, 0.012 * sin(t * 0.52 + seed - 0.6), 0.004 * sway); turn('beardTip', 0.012 * b, 0, 0.012 * sway);
      other(0, 0.002 * b, 0.002 * b, 0.012 * b, 0.012 * sway);
    },
    lookAt(target, amount = 1) {
      const dx = target[0], dy = target[1] - (neck[1] + 0.2), dz = target[2], yaw = clamp(atan2(dx, dz), -1.5, 1.5), pitch = clamp(-atan2(dy, hypot(dx, dz)), -0.5, 0.6), a = amount;
      turn('torso', 0, yaw * 0.24 * a, 0); const hy = clamp(yaw * 0.56, -0.62, 0.62), hp = clamp(pitch * 0.62, -0.3, 0.3); turn('head', hp * a, hy * a, 0); eyes(clamp(yaw - yaw * 0.24 - hy, -0.34, 0.34) * a, clamp(pitch - hp, -0.24, 0.26) * a); lid((H ? -0.44 : -0.2) * a, 0.5 * a);
    },
    // He hauls himself over the board like a heavy chest: prop first, then one edge of the plinth, then the other.
    move(p, { dx = 0, dz = 0 } = {}) {
      const D = hypot(dx, dz); if (!D) return; const h = rig.heading(dx, dz), ty = turnBy(h), n = clamp(Math.round(D / 0.62), 1, 8), a0 = 0.13, a1 = 0.87, w = (a1 - a0) / n;
      let e = 0, rock = 0, yaw = 0, heave = 0, lift = 0, thud = 0;
      for (let i = 0; i < n; i++) { const u = span(p, a0 + i * w, a0 + (i + 1) * w), g = i & 1 ? -1 : 1, k = sin(PI * smooth(span(u, 0.12, 0.92))); e += smoother(span(u, 0.14, 0.94)) / n; rock += g * k; yaw += g * sin(2 * PI * smooth(u)) * 0.4 + g * k * 0.6; heave += pulse(u, 0, 0.35, 0.55, 1); lift += pulse(u, 0, 0.22, 0.6, 0.9, smooth); const v = (p - a0 - (i + 0.95) * w) / 0.09; if (v > 0 && v < 1) thud += settle(v, 1.5, 3) * sin(PI * min(1, v * 6) / 2); }
      const on = pulse(p, 0, 0.13, 0.86, 1), roll = 0.034 * rock, l = 1 / D;
      rig.travel(dx, dz, e, BASE_R * sin(abs(roll)) * (abs(dx * l) + abs(dz * l))); turn('motion', -dx * l * roll, yaw * 0.05, -dz * l * roll);
      turn('torso', 0, ty * 0.26 * on, roll * 1.2); press(h, -0.05 * pulse(p, 0, 0.08, 0.12, 0.22) + 0.15 * heave - 0.025 * thud);
      turn('head', 0.07 * heave - 0.05 * on + 0.04 * thud, ty * 0.42 * pulse(p, 0, 0.1, 0.84, 1), -roll * 1.6); eyes(ty * 0.18 * pulse(p, 0, 0.05, 0.8, 0.95), 0.04 * on);
      staff(sin(h) * 0.035 * heave, 0.058 * lift - 0.0 * thud, cos(h) * 0.045 * heave + 0.02 * lift, 0.09 * cos(h) * heave, -0.07 * sin(h) * heave); other(0, 0.012 * heave, -0.01 * heave, 0.05 * heave);
      const v = max(0, cos(h)); drag(0.075 * heave * v - 0.02 * thud, 0.1 * heave * v - 0.03 * thud, 0.05 * heave * sin(h)); turn('beardTip', -0.07 * heave * v + 0.06 * thud, 0, 0.05 * sin(h) * heave); lid(-0.1 * on + 0.35 * thud, -0.6 * heave);
    },
    // Hearth: the fire sceptre goes up slowly and comes down once. Tide: the longsword leaves the plinth, draws back and is driven home.
    attack(p, { dx = 0, dz = 0 } = {}) {
      const D = hypot(dx, dz) || 1e-6, h = rig.heading(dx, dz), hit = 0.56, near = max(0, 1 - (H ? 0.74 : 0.86) / D), face = pulse(p, 0.04, 0.3, 0.74, 0.96, smoother);
      const e = key(p, [0, 0], [0.1, 0], [0.34, near * 0.3, smoother], [0.46, near * 0.34], [hit, near, easeIn], [0.64, near], [0.84, 1, smoother], [1, 1]);
      const wob = 0.028 * (pulse(p, 0.08, 0.17, 0.2, 0.3) - pulse(p, 0.76, 0.85, 0.87, 0.96)); rig.travel(dx, dz, e, BASE_R * sin(abs(wob))); turn('motion', 0, h * face, 0); turn('body', 0, 0, 0);
      const raise = pulse(p, 0.12, 0.42, 0.46, hit - 0.01), blow = key(p, [0.45, 0], [hit, 1, easeIn], [0.64, 0.94], [0.8, 0, smoother]), jar = p > hit ? settle((p - hit) / 0.16, 2, 3) * min(1, (p - hit) / 0.012) : 0;
      turn('motion', 0, 0, wob);
      turn('torso', -0.13 * raise + 0.25 * blow + 0.02 * jar, (H ? -0.2 : -0.42) * raise + (H ? 0.24 : 0.34) * blow, 0.03 * raise); turn('body', -0.02 * raise + 0.05 * blow, 0, 0);
      turn('head', 0.1 * raise - 0.17 * blow + 0.03 * jar, (H ? 0.18 : 0.38) * raise - (H ? 0.2 : 0.3) * blow, 0); lid(-0.22 * (raise + blow) + 0.55 * max(0, jar), -1.1 * (raise + blow));
      if (H) staff(key(p, [0, 0], [0.14, 0], [0.42, -0.1, smoother], [hit, -0.07], [0.64, -0.06], [0.78, -0.03], [0.93, 0]), key(p, [0, 0], [0.08, 0], [0.16, 0.12], [0.42, 0.42, smoother], [0.46, 0.44], [hit, 0.06, easeIn], [0.64, 0.09], [0.78, 0.17], [0.9, 0.09], [0.945, 0, easeIn]), key(p, [0, 0], [0.12, 0], [0.42, -0.06, smoother], [hit, 0.2, easeIn], [0.64, 0.19], [0.78, 0.07], [0.92, 0]), key(p, [0, 0], [0.12, 0], [0.42, -0.42, smoother], [0.46, -0.46], [hit, 1.86, easeIn], [0.64, 1.78], [0.78, 0.2], [0.92, 0]), key(p, [0, 0], [0.12, 0], [0.42, -0.1, smoother], [0.5, -0.3], [hit, -0.42], [0.66, -0.42], [0.78, -0.16], [0.92, 0]));
      else staff(key(p, [0, 0], [0.12, 0], [0.42, -0.07, smoother], [hit, 0.1, easeIn], [0.64, 0.09], [0.78, -0.02], [0.93, 0]), key(p, [0, 0], [0.08, 0], [0.2, 0.17], [0.42, 0.2, smoother], [hit, 0.12, easeIn], [0.64, 0.12], [0.78, 0.22], [0.9, 0.12], [0.945, 0, easeIn]), key(p, [0, 0], [0.12, 0.02], [0.42, -0.12, smoother], [hit, 0.24, easeIn], [0.64, 0.21], [0.78, 0.04], [0.92, 0]), key(p, [0, 0], [0.1, 0], [0.24, -0.42], [0.42, -1.22, smoother], [hit, -1.02, easeIn], [0.64, -1], [0.8, -0.3], [0.92, 0]), key(p, [0, 0], [0.12, 0], [0.42, 0.06, smoother], [hit, 0.16], [0.64, 0.14], [0.8, 0]));
      other(-0.02 * raise, 0.03 * raise - 0.02 * blow, -0.015 * raise - 0.01 * blow, -0.1 * raise + 0.1 * blow, 0.12 * (raise + blow));
      drag(0.05 * raise + 0.13 * blow + 0.03 * jar, 0.03 * raise + 0.17 * blow + 0.05 * jar); turn('beardTip', 0.05 * raise - 0.16 * blow + 0.08 * jar, 0, 0);
    },
    // He knows it is over. The head sinks, the eyes close, and he goes over like a felled tree.
    captured(p, { dx = 0, dz = 0 } = {}) {
      const D = hypot(dx, dz), ux = D ? dx / D : 0.94, uz = D ? dz / D : 0.34, hurt = pulse(p, 0, 0.07, 0.12, 0.3), sink = ramp(p, 0.14, 0.46, smoother), fall = span(p, 0.46, 0.8), land = p > 0.8 ? settle((p - 0.8) / 0.2, 1.5, 3) : 0;
      const END = 1.66, a = 0.035 * hurt + 0.05 * ramp(p, 0.36, 0.5) * (1 - fall) + END * fall ** 2.5 - (p > 0.8 ? 0.045 * abs(sin((p - 0.8) / 0.2 * PI * 2)) * (1 - (p - 0.8) / 0.2) : 0);
      turn('torso', -0.09 * hurt + 0.17 * sink * (1 - 0.6 * fall), 0.12 * hurt, 0); turn('head', -0.2 * hurt + 0.3 * sink * (1 - 0.45 * fall), -0.15 * hurt, 0.1 * sink); lid(-0.3 * hurt + 1.02 * sink, 0.9 * hurt - 0.5 * sink); shift('torso', 0, -0.012 * sink, 0);
      staff(0.07 * sink, 0.04 * hurt + 0.06 * sink, -0.025 * sink, 0.0, -0.14 * sink); other(-0.03 * sink, -0.03 * sink, -0.01 * sink, 0.05 * sink, 0.2 * sink);
      drag(-0.05 * hurt + 0.06 * fall * (1 - fall) * 4, 0.1 * fall * (1 - fall) * 4 + 0.02 * land); turn('beardTip', 0.1 * hurt, 0, 0); solve();
      const m = P.motion; m.quaternion.premultiply(qb.setFromAxisAngle(v1.set(uz, 0, -ux), a)); const edge = (q) => BASE_R * (1 - cos(q)), s = edge(a) - edge(END) * clamp(a / END);
      rig.travel(dx, dz, ramp(p, 0, 0.8, easeOut)); shift('motion', ux * s, ground(), uz * s);
    },
    // Straightens his back for once, strikes the plinth twice and grants a slow nod.
    celebrate(p) {
      const up = pulse(p, 0, 0.2, 0.7, 0.96, smoother), r1 = key(p, [0.06, 0], [0.26, 1, smoother], [0.3, 1], [0.35, 0, easeIn]), r2 = key(p, [0.4, 0], [0.55, 0.75, smoother], [0.58, 0.75], [0.62, 0, easeIn]), hit = (q) => (p > q ? settle((p - q) / 0.12, 2, 3) * min(1, (p - q) / 0.01) * (p < q + 0.12 ? 1 : 0) : 0), j = hit(0.35) + 0.8 * hit(0.62), nod = pulse(p, 0.72, 0.79, 0.82, 0.93);
      shift('torso', 0, 0.012 * up - 0.006 * j, 0); turn('torso', -0.075 * up - 0.03 * (r1 + r2) + 0.035 * j, -0.1 * (r1 + r2) + 0.08 * up, 0); turn('head', -0.17 * up + 0.24 * nod + 0.05 * j, 0.1 * sin(p * PI * 2) * up, 0); lid(-0.22 * up + 0.75 * nod + 0.3 * max(0, j), 0.9 * up);
      staff(-0.01 * (r1 + r2), 0.33 * (r1 + r2), 0.03 * (r1 + r2), -0.05 * (r1 + r2), 0.05 * (r1 + r2)); other(0.05 * up, 0.17 * up, 0.05 * up, 0.1 * up, 0.05 * up); drag(0.03 * up + 0.05 * j, 0.03 * up + 0.08 * j); turn('beardTip', 0.05 * up - 0.06 * j, 0, 0);
    },
  };
  // Points on the outside of the figure, used to rest the falling king on the board.
  const feelers = [];
  { const f = (bone, x, y, z) => feelers.push([bone, V().set(x, y, z).sub(V().set(...(bone === 'motion' ? [0, 0, 0] : pivots[bone].at)))]);
    for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * PI, s = sin(a), c = cos(a); for (const [y, d] of [[0, 0.012], [0.007, 0], [0.04, 0], [0.09, 0.0]]) f('motion', s * (BASE_R + 0.0015 - d), y, c * (BASE_R + 0.0015 - d)); f('head', s * 0.178, 1.742 - c * 0.014, c * 0.183 + 0.07); f('torso', s * 0.305, 1.06, c * 0.24); f('torso', s * 0.28, 1.17, c * 0.215); f('head', s * 0.172, 1.69, c * 0.185 + 0.06); f('head', s * 0.168, 1.4, c * 0.17 + 0.03); if (abs(a - PI) < 1.7) { f('cloak3', s * 0.345, 0.2, c * 0.35 - 0.01); f('cloak2', s * 0.3, 0.75, c * 0.26 - 0.02); f('cloak3', s * 0.32, 0.45, c * 0.31 - 0.015); } }
    for (const s of [-1, 1]) { f('head', s * 0.047, 1.93, 0.09); f('head', s * 0.02, 2.0, 0.1); f(s < 0 ? 'foreR' : 'foreL', s * 0.383, 0.965, -0.025); f(s < 0 ? 'armR' : 'armL', s * 0.383, 0.965, -0.025); f(s < 0 ? 'foreR' : 'foreL', s * 0.38, 0.99, 0.0); f(s < 0 ? 'foreR' : 'foreL', s * 0.3, 0.86, 0.1); f(s < 0 ? 'handR' : 'handL', s * 0.29, 0.95, 0.24); }
    f('beardTip', 0, 1.06, 0.3);
    for (const [y, r] of H ? [[-0.779, 0.008], [-0.42, 0.024], [0.385, 0.052], [0.42, 0.063], [0.57, 0.004]] : [[-0.782, 0.004], [-0.1, 0.093], [0.105, 0.032], [0.143, 0.005]]) for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; f('propR', A.GR[0] + sin(a) * r, A.GR[1] + y, A.GR[2] + cos(a) * r * (H ? 1 : 0.3)); }
    for (const y of [-0.165, 0.19]) for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI, c = cos(-0.34), s = sin(-0.34), x = sin(a) * 0.027; f('propL', A.GL[0] + x * c - y * s, A.GL[1] + x * s + y * c, A.GL[2] + cos(a) * 0.027); } }
  const tmp = V(), mats = new Map();
  function ground() { P.motion.updateMatrix(); const q = P.motion.quaternion; let low = 1e9; mats.clear(); for (const [b, v] of feelers) { if (!mats.has(b)) mats.set(b, b === 'motion' ? null : inMotion(b, new THREE.Matrix4())); const m = mats.get(b); tmp.copy(v); if (m) tmp.applyMatrix4(m); low = min(low, tmp.applyQuaternion(q).y); } return max(0, -low); }

  const piece = definePiece(rig, { timing: { move: (d) => 1.15 + 0.85 * d, attack: 2.9, attackHit: 0.56, captured: 2.8, celebrate: 4.2 }, ...Object.fromEntries(Object.entries(poses).map(([k, f]) => [k, posed(f)])) });
  return piece;
}
