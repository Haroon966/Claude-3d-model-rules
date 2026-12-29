// Queen. The sculpt is baked by tools/bakes/queen.mjs in piece space. Parts that share a material are merged into one
// skinned mesh, so gown, shoulders, elbows and neck bend smoothly instead of hinging, and draw calls stay low.
import * as THREE from 'three';
import { createRig, definePiece } from './rig.js';
import { loadVcm } from '../lib/sculpt-loader.js';
import { QUALITY } from '../constants.js';
import { clamp, lerp, smooth, smoother, wander, hash, blink, key, pulse, ramp, easeIn, easeOut, settle } from '../math.js';

const ASSETS = new URL('../../assets/queen/', import.meta.url).href;
const step = (a, b, x) => smooth((x - a) / (b - a)), V = (a) => new THREE.Vector3(...a), sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

/** Court differences that are not in the sculpt: finishes and fighting style. */
const LOOK = {
  hearth: { iris: 0x6b3510, blood: 0x7c1a16, thrust: true },
  tide: { iris: 0x1d6f74, blood: 0x0a464d, thrust: false },
};

// ---- skin weights: part name -> (x, y, z) => { pivot: weight }
function weights(J) {
  const gown = (x, y) => { const torso = step(0.82, 1, y), hips = (1 - torso) * step(0.42, 0.84, y), train = (1 - torso - hips) * step(0.17, 0.42, y); return { torso, hips, train, body: 1 - torso - hips - train }; };
  const arm = (S) => (x, y, z) => {
    const p = [x, y, z], s = J[`arm${S}`], e = J[`fore${S}`], w = J[`hand${S}`], u = sub(e, s), f = sub(w, e), a = dot(sub(p, s), u) / dot(u, u), bend = unit(unit(u).map((v, i) => v + unit(f)[i])); // the elbow bends across the plane that halves the joint
    const up = step(-0.22, 0.12, a), fore = step(-0.034, 0.034, dot(sub(p, e), bend)); return { torso: 1 - up, [`arm${S}`]: up * (1 - fore), [`fore${S}`]: up * fore };
  };
  const hand = (S) => (x, y, z) => { const w = J[`hand${S}`], d = unit(sub(w, J[`fore${S}`])), h = step(-0.012, 0.022, dot(sub([x, y, z], w), d)); return { [`fore${S}`]: 1 - h, [`hand${S}`]: h }; };
  return {
    base: 'body', band: 'body', bandBeads: 'body', felt: 'body', gownCords: gown, torsoCords: gown, gown, studs: gown, pearls: gown, kirtle: gown, gownTrim: gown, bodice: gown, stomacher: gown, bodiceTrim: gown, medalGem: gown,
    sleeveR: arm('R'), cuffR: arm('R'), sleeveL: arm('L'), cuffL: arm('L'), liningR: arm('R'), liningL: arm('L'), handR: hand('R'), handL: hand('L'),
    head: (x, y) => { const h = step(1.225, 1.335, y); return { head: h, torso: 1 - h }; }, lashes: (x) => lidWeight((Math.abs(x) - J.eyeL[0]) / HEAD),
    hair: (x, y) => { const h = step(1.24, 1.41, y); return { head: h, torso: 1 - h }; },
  };
}

// ---- eyes and moving lids. The eyeball rings share an axis with the iris, so its edges are exact circles.
const EYE_R = 0.0235;
/** Rings around +z at polar angles; rows of [angle, paint]. */
function cap(r, rows, seg, at, bone) {
  const p = [], n = [], b = [], idx = [], W = [];
  rows.forEach(([th, paint], i) => { for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, d = [Math.sin(th) * Math.cos(a), Math.sin(th) * Math.sin(a), Math.cos(th)]; p.push(at[0] + d[0] * r, at[1] + d[1] * r, at[2] + d[2] * r); n.push(...d); b.push(0, 0, paint * 255, 255); W.push(bone); if (i && k) { const q = i * (seg + 1) + k, o = q - seg - 1; idx.push(o - 1, q - 1, q, o - 1, q, o); } } });
  return { p, n, b, idx, W };
}
// The eye opening of tools/bakes/queen-head.mjs in head units (HEAD = 1), relative to the eye centre: [x, y] with the inner corner at -x.
const HEAD = 0.1, UPPER = [[-0.235, -0.05], [-0.15, 0.036], [-0.03, 0.084], [0.1, 0.08], [0.2, 0.046], [0.262, 0.012]], LOWER = [[-0.235, -0.05], [-0.18, -0.066], [-0.08, -0.082], [0.05, -0.08], [0.17, -0.048], [0.262, 0.012]];
const edgeY = (c, x) => { let i = 1; while (i < c.length - 1 && x > c[i][0]) i++; const [a, b] = [c[i - 1], c[i]]; return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]))) + 0.055 * x; };
const rise = (c, x) => { const r = 0.25, y = edgeY(c, x); return Math.atan2(y, Math.sqrt(Math.max(0.002, r * r - x * x - y * y))); };
const LID_TURN = 0.78; // radians the middle of the lid travels from open to shut
/** The lid travels far in the middle and not at all at the corners. Two bones, half and full turn, keep it on the ball. */
function lidWeight(x) { const w = x < -0.235 || x > 0.262 ? 0 : clamp((rise(UPPER, x) - rise(LOWER, x) + 0.05 * smooth((0.24 - Math.abs(x)) / 0.08)) / LID_TURN); return w > 0.5 ? { lids: w * 2 - 1, lidHalf: 2 - w * 2 } : { lidHalf: w * 2, head: 1 - w * 2 }; }
/** Upper lid: a band of a slightly larger sphere whose edge follows the opening, tucked under the brow until the lids turn. */
function lid(at, segA, segB, side) {
  const p = [], n = [], b = [], idx = [], W = [], r = EYE_R + 0.0013, e1 = 1.75;
  for (let i = 0; i <= segA; i++) for (let k = 0; k <= segB; k++) { const t = lerp(0.24, Math.PI - 0.24, i / segA), hx = side * Math.cos(t) * r / HEAD, e = lerp(rise(UPPER, hx) + 0.02, e1, k / segB), d = [Math.cos(t), Math.sin(t) * Math.sin(e), Math.sin(t) * Math.cos(e)]; p.push(at[0] + d[0] * r, at[1] + d[1] * r, at[2] + d[2] * r); n.push(...d); b.push(k ? 0 : 60, k ? 0 : 90, 0, 255); W.push(lidWeight(hx)); if (i && k) { const q = i * (segB + 1) + k, o = q - segB - 1; idx.push(o - 1, q, q - 1, o - 1, o, q); } }
  return { p, n, b, idx, W };
}

const TINY = new Set(['band', 'bandBeads', 'studs', 'pearls', 'medalGem', 'torsoCords', 'earrings', 'necklace', 'pendant', 'rims', 'liningR', 'liningL']); // smaller than a pixel at LOD 2 distance
/** A plain limb for LOD 2, where the hollow sleeve is too thin to survive simplification. */
function limb(a, b, r0, r1, w) {
  const p = [], n = [], bk = [], idx = [], W = [], Y = V(sub(b, a)).normalize(), X = new THREE.Vector3(0, 0, 1).cross(Y).normalize(), Z = X.clone().cross(Y);
  for (let i = 0; i < 2; i++) for (let k = 0; k < 6; k++) { const g = k / 3 * Math.PI, r = i ? r1 : r0, d = X.clone().multiplyScalar(Math.cos(g)).addScaledVector(Z, Math.sin(g)).toArray(), q = d.map((v, j) => (i ? b : a)[j] + v * r); p.push(...q); n.push(...d); bk.push(0, 0, 0, 255); W.push(w(...q)); if (i) { const e = (k + 1) % 6; idx.push(k, 6 + k, 6 + e, k, 6 + e, e); } }
  return { p, n, b: bk, idx, W };
}
/** One LOD file -> merged skinned geometries by material role. */
function buildLevel(file, level, order, J, W) {
  const groups = {}, add = (role, g) => (groups[role] ??= []).push(g);
  for (const r of file.header.parts) {
    if (level === 2 && TINY.has(r.name)) continue;
    const g = file.geometries[r.name], at = file.header.pivots[r.pivot].at, P = g.attributes.position.array, n = r.verts, N = g.attributes.normal.data.array, w = W[r.name] ?? r.pivot, p = new Float32Array(P.length);
    for (let i = 0; i < P.length; i++) p[i] = P[i] + at[i % 3];
    add(r.material, { p, n: N, stride: 4, scale: 1, b: g.attributes.bake.array, idx: g.index.array, W: typeof w === 'string' ? w : Array.from({ length: n }, (_, i) => w(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])) });
  }
  if (level === 2 && file.header.name.endsWith('tide')) for (const S of ['R', 'L']) add('body', limb(J[`arm${S}`], J[`fore${S}`], 0.04, 0.034, W[`sleeve${S}`]));
  const seg = [22, 14, 6][level];
  for (const S of ['R', 'L']) {
    const at = J[`eye${S}`], bone = `eye${S}`;
    add('sclera', cap(EYE_R, [[0, 1], [0.545, 1], [0.56, 0], [0.9, 0], [1.4, 0]], seg, at, bone));
    add('eye', cap(EYE_R + 0.00022, [[0, 0], [0.235, 0]], seg, at, bone));
    if (level < 2) add('eye', { ...cap(EYE_R + 0.0002, [[0.515, 0], [0.585, 0]], seg, at, bone) }); // dark ring round the iris
    add('face', lid(at, [14, 8, 4][level], [4, 3, 2][level], S === 'L' ? 1 : -1));
  }
  const out = {};
  for (const [role, list] of Object.entries(groups)) {
    const nv = list.reduce((a, g) => a + g.p.length / 3, 0), ni = list.reduce((a, g) => a + g.idx.length, 0), P = new Float32Array(nv * 3), N = new Int16Array(nv * 4), B = new Uint8Array(nv * 4), SI = new Uint8Array(nv * 4), SW = new Uint8Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v = 0, q = 0;
    for (const g of list) {
      const c = g.p.length / 3, st = g.stride ?? 3; for (let i = 0; i < g.p.length; i++) P[v * 3 + i] = g.p[i] * GROW; B.set(g.b, v * 4); for (let i = 0; i < g.idx.length; i++) I[q + i] = g.idx[i] + v;
      for (let i = 0; i < c; i++) {
        for (let k = 0; k < 3; k++) N[(v + i) * 4 + k] = g.stride ? g.n[i * st + k] : g.n[i * st + k] * 32767;
        const w = typeof g.W === 'string' ? g.W : g.W[i], o = (v + i) * 4;
        if (typeof w === 'string') { SI[o] = order.indexOf(w); SW[o] = 255; } else { let left = 255; const e = Object.entries(w).filter((s) => s[1] > 0.002).sort((a, b2) => b2[1] - a[1]); e.forEach(([k, s], j) => { const x = j === e.length - 1 ? left : Math.min(left, Math.round(s * 255)); SI[o + j] = order.indexOf(k); SW[o + j] = x; left -= x; }); }
      }
      v += c; q += g.idx.length;
    }
    const g = new THREE.BufferGeometry(); g.name = `queen/${role}`;
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(N, 4), 3, 0, true)); g.setAttribute('bake', new THREE.BufferAttribute(B, 4, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); out[role] = g;
  }
  return out;
}
const GROW = 1.042; // the sculpt is 1.775 tall, the set wants 1.85
const levels = new Map(); // built geometry is shared by every queen of a court
async function loadLevel(court, level) {
  const id = `${court}${level}`; if (!levels.has(id)) levels.set(id, loadVcm(`${ASSETS}queen-${court}.lod${level}.vcm`).then((file) => { const pv = file.header.pivots; pv.lidHalf ??= { ...pv.lids }; const order = Object.keys(pv), J = Object.fromEntries(order.map((k) => [k, pv[k].at])); const geometries = buildLevel(file, level, order, J, weights(J)), pivots = Object.fromEntries(order.map((k) => [k, { ...pv[k], at: pv[k].at.map((v) => v * GROW) }])); return { order, J: Object.fromEntries(order.map((k) => [k, pivots[k].at])), pivots, geometries }; }).catch((e) => { levels.delete(id); throw e; }));
  return levels.get(id);
}

export async function createQueen(opts = {}) {
  const court = opts.court ?? 'hearth', quality = opts.quality ?? 'high', variant = opts.variant ?? 0, look = LOOK[court], first = await loadLevel(court, opts.lod ?? QUALITY[quality].boardLod), { J, order } = first;
  const rig = await createRig({ ...opts, type: 'queen', pivots: first.pivots }), P = rig.pivots, turn = rig.turn, seed = variant * 7 + (court === 'tide' ? 31 : 3);
  const mats = {
    body: rig.mats.get('body', court === 'tide' ? { edgeMix: 0.55, color: 0x3a2d24 } : { ringMix: 0.34 }),
    face: rig.mats.get('face', { ...(court === 'tide' ? {} : { color: 0xf3c797, color2: 0xd39a62 }), ringMix: 0.07, toneVar: 0.07, bump: 0.12, cavityMix: 0.24, edgeMix: 0.05, occ: 0.75, paint: look.blood }),
    felt: rig.mats.get('felt', { color: 0x17120f, sheen: 0x3a2f28 }),
    sclera: rig.mats.get('bone', { paint: look.iris, paintRough: 0.1, rough: 0.16, coat: 0.8, coatRough: 0.05, color: court === 'tide' ? 0xd9d3c4 : 0xe9dfc9, scale: 1 }),
  };
  // ---- skeleton: the rig's pivots are the bones
  const skeleton = new THREE.Skeleton(order.map((k) => P[k]), order.map((k) => new THREE.Matrix4().makeTranslation(-J[k][0], -J[k][1], -J[k][2])));
  for (const [role, g] of Object.entries(first.geometries)) {
    const m = new THREE.SkinnedMesh(g, mats[role] ?? rig.mats.get(role)); m.name = role; m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = !['sclera', 'eye', 'gem', 'felt'].includes(role); m.receiveShadow = true; P.motion.add(m); rig.meshes[role] = m;
  }

  // ---- posing helpers
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), qi = new THREE.Quaternion();
  const REST = {}; for (const S of ['R', 'L']) REST[S] = { u: unit(sub(J[`fore${S}`], J[`arm${S}`])), f: unit(sub(J[`hand${S}`], J[`fore${S}`])) };
  const bladeRest = court === 'tide' || court === 'hearth' ? unit([-0.24, -0.66, 0.71]) : null;
  /** Aim an arm by directions in chest space: upper arm, forearm and (right arm) blade. null means the sculpted direction. */
  const arm = (S, u, f, b) => {
    const r = REST[S]; q1.setFromUnitVectors(V(r.u), V(u ?? r.u)); P[`arm${S}`].quaternion.multiply(q1);
    const fr = V(r.f); if (f) q2.setFromUnitVectors(fr.clone().applyQuaternion(q1), V(f)).multiply(q1); else q2.copy(q1);
    P[`fore${S}`].quaternion.multiply(qi.copy(q1).invert().multiply(q2));
    if (b) { q3.setFromUnitVectors(V(bladeRest).applyQuaternion(q2), V(b)).multiply(q2); P[`hand${S}`].quaternion.multiply(qi.copy(q2).invert().multiply(q3)); }
  };
  /** Direction track: keys [p, vector | null for rest, ease]. */
  const track = (p, rest, ...k) => { const v = [0, 1, 2].map((i) => key(p, ...k.map(([t, d, e]) => [t, (d ? unit(d) : rest)[i], e]))); return unit(v); };
  const R = REST.R, L = REST.L, wrapAngle = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  /** Cloth drag: the skirt trails against a velocity given in root space. */
  const drag = (vx, vz, yaw, k) => { const c = Math.cos(-yaw), s = Math.sin(-yaw), x = vx * c + vz * s, z = -vx * s + vz * c, l = Math.hypot(x, z) || 1, m = Math.min(k * l, 0.17) / l; turn('train', z * m, 0, -x * m); };
  const lids = (v) => { turn('lids', v * LID_TURN); turn('lidHalf', v * LID_TURN / 2); }; // 0 open, 1 shut
  const gaze = (yaw, pitch) => { turn('eyeR', pitch, yaw); turn('eyeL', pitch, yaw); };
  /** Decisive glances: hold a direction, then snap to the next one. */
  const glance = (t, every, s) => { const i = Math.floor(t / every), e = smoother((t / every - i) * every / 0.42); return lerp(hash(i, s), hash(i + 1, s), e) * 2 - 1; };

  // ---- extreme points per bone, so a falling figure always rests exactly on the board
  let hull = null;
  const buildHull = (geo) => { const D = []; for (let i = 0; i < 260; i++) { const y = 1 - (i + 0.5) / 130, a = i * 2.399963, r = Math.sqrt(Math.max(0, 1 - y * y)); D.push([Math.cos(a) * r, y, Math.sin(a) * r]); } const best = new Map(); for (const g of Object.values(geo)) { const p = g.attributes.position.array, si = g.attributes.skinIndex.array, n = p.length / 3; for (let i = 0; i < n; i++) { const b = si[i * 4]; let e = best.get(b); if (!e) best.set(b, e = D.map(() => [-1e9, 0, 0, 0])); for (let d = 0; d < D.length; d++) { const s = p[i * 3] * D[d][0] + p[i * 3 + 1] * D[d][1] + p[i * 3 + 2] * D[d][2]; if (s > e[d][0]) e[d] = [s, p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; } } } return [...best].map(([b, e]) => ({ bone: P[order[b]], at: J[order[b]], pts: e.map((v) => V(v.slice(1))) })); };
  const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), local = (o, m) => { m.identity(); for (let n = o; n && n !== rig.root; n = n.parent) { n.updateMatrix(); m.premultiply(n.matrix); } return m; };
  const lowest = () => { hull ??= buildHull(first.geometries); let y = 1e9; for (const { bone, at, pts } of hull) { local(bone, m4); for (const p of pts) { v3.set(p.x - at[0], p.y - at[1], p.z - at[2]).applyMatrix4(m4); if (v3.y < y) y = v3.y; } } return y; };

  return definePiece(rig, {
    timing: { move: (d) => 0.72 + 0.13 * d, attack: 1.7, attackHit: 0.46, captured: 2.1, celebrate: 2.8 },

    async setLod(l) { l = clamp(Math.round(l), 0, 2); const f = await loadLevel(court, l); await rig.setLod(l); for (const [role, g] of Object.entries(f.geometries)) if (rig.meshes[role]) rig.meshes[role].geometry = g; },

    // Still as a held blade. She breathes, weighs her options one square at a time, and lets the sword tip drift.
    idle(t) {
      const br = Math.sin(t * 1.35 + seed), sway = Math.sin(t * 0.42 + seed * 1.7), every = 3.1, yaw = glance(t, every, seed), pit = glance(t, every, seed + 50), eyeYaw = glance(t + 0.13, every, seed), eyePit = glance(t + 0.13, every, seed + 50);
      turn('hips', 0, 0, 0.011 * sway); turn('torso', -0.011 * br, 0.035 * yaw + 0.012 * sway, -0.017 * sway); turn('head', 0.007 * br + 0.045 * pit, 0.2 * yaw, 0.03 * glance(t, every * 2, seed + 9) + 0.006 * sway);
      gaze(0.2 * eyeYaw + 0.24 * (eyeYaw - yaw), 0.05 * eyePit); lids(Math.max(blink(t, seed, 4.1), 0.06 + 0.05 * wander(t * 0.3, seed + 2)));
      turn('armR', -0.012 * br, 0, -0.012 * br); turn('armL', -0.01 * br, 0, 0.01 * br); turn('handR', 0.045 * wander(t * 0.33, seed + 4), 0.05 * wander(t * 0.27, seed + 5), 0.03 * sway); turn('handL', 0.03 * wander(t * 0.3, seed + 6), 0, 0.02 * br);
      turn('train', 0.012 * wander(t * 0.25, seed + 7), 0.02 * sway, 0.014 * wander(t * 0.22, seed + 8));
    },

    // Eyes first, then the head, then a little of the shoulders.
    lookAt([x, y, z], amount = 1) {
      const h = J.head, yaw = Math.atan2(x - h[0], z - h[2]), pitch = -Math.atan2(y - 1.47 * GROW, Math.hypot(x, z - h[2])), Y = clamp(yaw, -1.5, 1.5), E = clamp(Y * 0.35, -0.38, 0.38), a = clamp(amount), body = clamp(Y * 0.22, -0.3, 0.3);
      gaze(E * smooth(a * 1.8), clamp(pitch * 0.3, -0.2, 0.25) * smooth(a * 1.8)); turn('torso', 0, body * a, 0); turn('head', clamp(pitch * 0.7, -0.35, 0.4) * a, clamp(Y - E - body, -0.85, 0.85) * a, 0.05 * Y * a);
    },

    // One uninterrupted glide: gather, turn into the line, cross it fast, stop dead while the gown catches up.
    move(p, { dx = 0, dz = 0 } = {}) {
      const d = Math.hypot(dx, dz) || 1, h = rig.heading(dx, dz), e = smoother((p - 0.1) / 0.68), e2 = smoother((p + 0.012 - 0.1) / 0.68), v = (e2 - e) / 0.012, go = pulse(p, 0.04, 0.24, 0.66, 0.84), yaw = h * key(p, [0, 0], [0.24, 1, smoother], [0.64, 1], [0.94, 0, smoother]), stop = p > 0.76 ? Math.sin((p - 0.76) / 0.24 * Math.PI * 3) * (1 - (p - 0.76) / 0.24) ** 2 : 0, gather = pulse(p, 0, 0.1, 0.12, 0.26);
      rig.travel(dx, dz, e, 0.022 * pulse(p, 0.1, 0.2, 0.7, 0.8)); turn('spin', 0, yaw);
      drag(dx / d * v * 0.09, dz / d * v * 0.09, yaw, 1); drag(-dx / d * stop * 0.11, -dz / d * stop * 0.11, yaw, 1);
      const lead = wrapAngle(h - yaw) * smoother(p / 0.14);
      turn('hips', 0.05 * go - 0.03 * gather - 0.025 * stop); turn('torso', 0.09 * go - 0.05 * gather - 0.05 * stop, clamp(lead * 0.3, -0.35, 0.35) * (1 - e)); turn('head', -0.13 * go + 0.05 * gather + 0.03 * stop, clamp(lead * 0.5, -0.7, 0.7) * (1 - e)); lids(0.16 * go);
      const w = [[0, null], [0.22, [-0.55, -0.75, -0.35]], [0.66, [-0.5, -0.78, -0.4]], [0.95, null]]; arm('R', track(p, R.u, ...w), track(p, R.f, [0, null], [0.22, [-0.45, -0.85, -0.2]], [0.66, [-0.42, -0.85, -0.3]], [0.95, null]), track(p, bladeRest, [0, null], [0.24, [-0.5, -0.5, -0.72]], [0.66, [-0.45, -0.45, -0.78]], [0.97, null]));
      turn('armL', 0.1 * go, 0, 0.08 * go);
    },

    // She closes the distance before the sword moves. Contact at timing.attackHit, then a full turn into the square.
    attack(p, { dx = 0, dz = 0 } = {}) {
      const d = Math.hypot(dx, dz) || 1, h = rig.heading(dx, dz), H = 0.46, reach = Math.max(0, 1 - 0.86 / d), T = look.thrust;
      const pos = (q) => key(q, [0.12, 0], [H, reach, (x) => smoother(x)], [0.58, reach + 0.02], [0.88, 1, smoother]), e = pos(p), v = (pos(p + 0.01) - e) / 0.01, s = h < 0 || (!h && !T) ? -1 : 1;
      const yaw = key(p, [0, 0], [0.18, h, smoother], [0.6, h], [0.93, s * 2 * Math.PI, smoother]), hit = pulse(p, H - 0.1, H, 0.56, 0.7), wind = pulse(p, 0.06, 0.26, H - 0.09, H), spin = pulse(p, 0.6, 0.72, 0.8, 0.95), done = p > 0.9 ? settle((p - 0.9) / 0.1, 1, 3) * smooth((p - 0.9) / 0.02) : 0;
      rig.travel(dx, dz, e, 0.02 * spin); turn('spin', 0, yaw); drag(dx / d * v * 0.05, dz / d * v * 0.05, yaw, 1); turn('train', 0, -s * 0.34 * spin, 0);
      turn('hips', 0.13 * hit - 0.05 * wind, 0.05 * hit); turn('torso', 0.2 * hit - 0.06 * wind - 0.02 * done, (T ? 0.3 : 0.48) * hit - 0.42 * wind, 0); turn('head', -0.17 * hit + 0.05 * wind, (T ? -0.27 : -0.44) * hit + 0.4 * wind - s * 0.2 * spin, 0.04 * wind); lids(0.24 * Math.max(hit, wind));
      if (T) arm('R', track(p, R.u, [0, null], [0.26, [-0.7, -0.35, -0.62]], [H, [-0.12, -0.42, 1], easeIn], [0.57, [-0.12, -0.42, 1]], [0.7, [-0.9, -0.3, 0.35]], [0.84, [-0.75, -0.6, 0.1]], [0.97, null]), track(p, R.f, [0, null], [0.26, [-0.25, -0.12, 0.96]], [H, [0.05, -0.4, 1], easeIn], [0.57, [0.05, -0.44, 1]], [0.7, [-0.9, 0, 0.45]], [0.84, [-0.75, -0.55, 0.3]], [0.97, null]), track(p, bladeRest, [0, null], [0.24, [0.05, 0.02, 1]], [H, [0.1, -0.62, 1]], [0.57, [0.1, -0.68, 1]], [0.7, [-0.9, 0.12, 0.5]], [0.84, [-0.8, -0.45, 0.4]], [0.98, null]));
      else arm('R', track(p, R.u, [0, null], [0.27, [-0.86, 0.42, -0.35]], [H - 0.05, [-0.75, 0.1, 0.6], easeIn], [H + 0.03, [0.15, -0.5, 0.98], (x) => x], [0.58, [0.4, -0.6, 0.8], easeOut], [0.72, [-0.85, -0.25, 0.4]], [0.86, [-0.7, -0.65, 0.1]], [0.97, null]), track(p, R.f, [0, null], [0.27, [-0.35, 0.85, -0.38]], [H - 0.05, [-0.75, 0.3, 0.6], easeIn], [H + 0.03, [0.2, -0.5, 0.98], (x) => x], [0.58, [0.8, -0.5, 0.55], easeOut], [0.72, [-0.9, 0, 0.4]], [0.86, [-0.7, -0.65, 0.2]], [0.97, null]), track(p, bladeRest, [0, null], [0.27, [-0.3, 0.6, -0.74]], [H - 0.05, [-0.92, 0.3, 0.3], easeIn], [H, [-0.25, -0.6, 0.97], (x) => x], [H + 0.04, [0.6, -0.55, 0.8], (x) => x], [0.58, [0.97, -0.3, 0.2], easeOut], [0.72, [-0.3, 0.1, 0.95]], [0.86, [-0.75, -0.4, 0.5]], [0.98, null]));
      const l = pulse(p, 0.1, 0.34, 0.62, 0.92); arm('L', track(p, L.u, [0, null], [0.34, [0.72, -0.45, -0.53]], [0.62, [0.72, -0.4, -0.57]], [0.94, null]), track(p, L.f, [0, null], [0.34, [0.75, 0.1, -0.65]], [0.62, [0.8, 0.12, -0.6]], [0.94, null])); turn('handL', 0, 0, 0.2 * l);
    },

    // She takes the blow, stands up straight again, looks back once, and only then falls like cut timber.
    captured(p, { dx = 0, dz = 0 } = {}) {
      const back = dx || dz ? unit([dx, 0, dz]) : [0, 0, -1], yaw = dx || dz ? wrapAngle(rig.heading(dx, dz) + Math.PI) : 0, jolt = pulse(p, 0, 0.05, 0.08, 0.24), proud = pulse(p, 0.14, 0.32, 0.44, 0.56), f = clamp((p - 0.46) / 0.36), land = p > 0.82 ? Math.abs(Math.sin((p - 0.82) / 0.18 * Math.PI * 2)) * (1 - (p - 0.82) / 0.18) ** 2 : 0, lying = ramp(p, 0.62, 0.84), full = 1.66;
      const a = full * (0.045 * jolt / full + easeIn(f) * 0.86 + 0.14 * f * f) - 0.06 * land, slide = key(p, [0, 0], [0.1, 0.12, easeOut], [0.46, 0.14], [0.84, 0.96, easeIn], [1, 1, easeOut]);
      turn('spin', 0, yaw * ramp(p, 0, 0.16)); turn('torso', -0.17 * jolt - 0.03 * proud + 0.05 * lying, 0.16 * jolt + 0.1 * lying); turn('hips', -0.05 * jolt); turn('head', -0.22 * jolt - 0.09 * proud + 0.16 * f * (1 - lying) - 0.02 * lying, -0.15 * jolt + 0.5 * lying, 0.12 * lying); lids(Math.max(0.55 * jolt, 0.12 * proud, ramp(p, 0.5, 0.62)));
      arm('R', track(p, R.u, [0, null], [0.08, [-0.75, -0.5, 0.3]], [0.32, null], [0.5, null], [0.84, [-0.92, -0.35, 0.12]], [1, [-0.92, -0.38, 0.1]]), track(p, R.f, [0, null], [0.08, [-0.6, -0.1, 0.8]], [0.32, null], [0.5, null], [0.84, [-0.86, -0.5, 0.06]], [1, [-0.86, -0.5, 0.02]]), track(p, bladeRest, [0, null], [0.08, [-0.6, 0.2, 0.75]], [0.32, null], [0.5, null], [0.84, [-0.62, -0.78, 0.1]], [1, [-0.62, -0.78, 0.02]]));
      arm('L', track(p, L.u, [0, null], [0.08, [0.8, -0.3, 0.45]], [0.3, null], [0.52, null], [0.84, [0.8, -0.58, 0.1]]), track(p, L.f, [0, null], [0.08, [0.6, 0.4, 0.7]], [0.3, null], [0.52, null], [0.84, [0.35, -0.82, 0.45]]));
      q1.setFromAxisAngle(v3.set(back[2], 0, -back[0]).normalize(), a); P.motion.quaternion.premultiply(q1);
      const r = 0.375, c = r * (1 - Math.cos(a)) - 0.55 * lying; rig.travel(dx, dz, slide); rig.shift('motion', back[0] * c, 0, back[2] * c);
      const y = lowest(); rig.shift('motion', 0, 0.03 * land + 0.0015 * smooth(p / 0.05) - y, 0);
    },

    // The sword goes up in one wide arc as she turns full circle, a salute at the brow, and back to work.
    celebrate(p) {
      const up = pulse(p, 0.1, 0.32, 0.5, 0.62), sal = pulse(p, 0.52, 0.64, 0.74, 0.88), spin = smoother((p - 0.12) / 0.4), v = Math.sin(clamp((p - 0.12) / 0.4) * Math.PI);
      turn('spin', 0, -2 * Math.PI * spin); turn('train', 0, 0.3 * v - 0.12 * pulse(p, 0.48, 0.54, 0.54, 0.7), 0); turn('torso', -0.09 * up + 0.05 * sal, 0.12 * up); turn('head', -0.17 * up + 0.12 * sal, 0.1 * up - 0.12 * sal, -0.06 * sal); lids(0.3 * up + 0.4 * sal);
      arm('R', track(p, R.u, [0, null], [0.18, [-0.95, -0.25, 0.2]], [0.32, [-0.5, 0.85, 0.12]], [0.5, [-0.45, 0.88, 0.12]], [0.64, [-0.42, -0.72, 0.55]], [0.74, [-0.42, -0.72, 0.55]], [0.96, null]), track(p, R.f, [0, null], [0.18, [-0.95, 0.1, 0.3]], [0.32, [-0.12, 0.98, 0.1]], [0.5, [-0.1, 0.98, 0.1]], [0.64, [0.42, 0.62, 0.66]], [0.74, [0.42, 0.62, 0.66]], [0.96, null]), track(p, bladeRest, [0, null], [0.18, [-0.9, 0.3, 0.3]], [0.32, [0.05, 1, 0.05]], [0.5, [0.05, 1, 0.05]], [0.64, [0.06, 0.98, 0.18]], [0.74, [0.06, 0.98, 0.18]], [0.96, null]));
      arm('L', track(p, L.u, [0, null], [0.32, [0.88, -0.42, -0.2]], [0.5, [0.88, -0.42, -0.2]], [0.78, null]), track(p, L.f, [0, null], [0.32, [0.92, 0.18, 0.35]], [0.5, [0.92, 0.18, 0.35]], [0.78, null]));
    },

    dispose() { skeleton.dispose(); rig.dispose(); },
  });
}
