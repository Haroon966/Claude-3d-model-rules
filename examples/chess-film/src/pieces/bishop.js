// Bishop. Hearth: Canon Ambrose Quill, crook staff and clasped book. Tide: Magister Corvin Sounding, armillary staff and rolled chart.
// Sculpted by tools/bakes/bishop.mjs. Each pivot is one draw call: parts are merged and keep their own finish through a small palette.
import * as THREE from 'three';
import { createRig, definePiece } from './rig.js';
import { MATERIALS } from '../materials.js';
import { clamp, lerp, smooth, smoother, span, ramp, pulse, easeIn, easeOut, easeOutBack, settle, key, wander, blink } from '../math.js';

const BASE_ROLE = { body: 'body', hips: 'body', torso: 'cloth', head: 'face', mitre: 'body', brow: 'hair', lids: 'face', armR: 'body', armL: 'body', staff: 'trim' };
const SLOTS = ['body', 'face', 'hair', 'trim', 'metal', 'enamel', 'leather', 'cloth', 'gem', 'eye', 'bone', 'parchment', 'pageEdges', 'felt'];
const HEAD_TILT = [0.07, 0.1, -0.15], BASE_R = 0.37, FOOT = new THREE.Vector3(-0.283, 0.131, 0.135);

// ================= materials: the court's own finish for the main part, a palette entry for every other part
const mixes = new Map();
function mixed(mats, role, opts) {
  const m = mats.get(role, { tag: 'bishop-mix', ...opts }); if (mixes.has(m)) return m; mixes.set(m, true);
  const c = [], p = [], v = [], e = [], lin = (h) => new THREE.Color(h);
  for (const s of SLOTS) {
    const d = MATERIALS[mats.name(s)], q = lin(d.color), k = lin(d.cavity ?? 0x120c08), g = lin(d.edge ?? d.color);
    c.push(new THREE.Vector4(q.r, q.g, q.b, d.rough)); p.push(new THREE.Vector4(d.metal ?? 0, d.rings ? 0.9 : 0.12, d.cavityMix ?? 0.45, d.edgeMix ?? 0));
    v.push(new THREE.Vector4(k.r, k.g, k.b, d.metal ? 0.22 : d.rings ? 0.8 : s === 'cloth' ? 0.6 : s === 'leather' ? 0.35 : 0.15)); e.push(new THREE.Vector4(g.r, g.g, g.b, d.coat ?? 0));
  }
  const n = SLOTS.length, first = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    first.call(m, s, r); Object.assign(s.uniforms, { uPc: { value: c }, uPm: { value: p }, uPv: { value: v }, uPe: { value: e } });
    const io = 'varying float vKi; varying vec4 vPc; varying vec4 vPm; varying vec4 vPv; varying vec4 vPe;\n';
    s.vertexShader = s.vertexShader.replace('attribute vec4 bake;', `attribute vec4 bake; attribute float kind; uniform vec4 uPc[${n}]; uniform vec4 uPm[${n}]; uniform vec4 uPv[${n}]; uniform vec4 uPe[${n}];\n${io}`)
      .replace('vBk = bake;', 'vBk = bake; { int k = int(kind + 0.5) - 1; vKi = k < 0 ? 0.0 : 1.0; k = max(k, 0); vPc = uPc[k]; vPm = uPm[k]; vPv = uPv[k]; vPe = uPe[k]; }');
    const swap = (a, b) => { if (!s.fragmentShader.includes(a)) throw new Error(`bishop: shader text changed near "${a.slice(0, 40)}"`); s.fragmentShader = s.fragmentShader.split(a).join(b); };
    swap('varying vec3 vRp;', `${io}varying vec3 vRp;`);
    swap('rDn *= 2.0 * uDetail.y;', 'rDn *= 2.0 * uDetail.y * (vKi > 0.5 ? vPv.a : 1.0);');
    swap('float rCav = vBk.g', `bool rOwn = vKi > 0.5; vec4 rCc = rOwn ? vec4(vPv.rgb, vPm.z) : uCavity, rEc = rOwn ? vec4(vPe.rgb, vPm.w) : uEdge;
if (rOwn) { vec3 rL = vec3(0.3, 0.6, 0.1); diffuseColor.rgb = vPc.rgb * mix(1.0, clamp(dot(diffuseColor.rgb, rL) / max(1e-4, dot(diffuse, rL)), 0.4, 1.4), vPm.y); }
float rCav = vBk.g`);
    swap('uEdge.rgb', 'rEc.rgb'); swap('uEdge.a', 'rEc.a'); swap('uCavity.rgb', 'rCc.rgb'); swap('uCavity.a', 'rCc.a');
    swap('roughnessFactor = mix(roughnessFactor, uPaintRM.x, rPm);', 'if (rOwn) roughnessFactor = vPc.a; roughnessFactor = mix(roughnessFactor, uPaintRM.x, rPm);');
    swap('metalnessFactor = mix(metalnessFactor, uPaintRM.y, rPm)', 'if (rOwn) metalnessFactor = vPm.x; metalnessFactor = mix(metalnessFactor, uPaintRM.y, rPm)');
    swap('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
if (rOwn) {
#ifdef USE_CLEARCOAT
material.clearcoat = vPe.a;
#endif
#ifdef USE_SHEEN
material.sheenColor *= 0.0;
#endif
}`);
  };
  m.customProgramCacheKey = () => 'bishop-mix-1';
  return m;
}

/** Merge [{ g, kind }] into one geometry. kind 0 is the mesh's main material. */
function merge(list) {
  let nv = 0, ni = 0; for (const { g } of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const P = new Float32Array(nv * 3), N = new Int16Array(nv * 4), B = new Uint8Array(nv * 4), K = new Uint8Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, i = 0;
  for (const { g, kind } of list) {
    const p = g.attributes.position, n = g.attributes.normal, b = g.attributes.bake;
    for (let k = 0; k < p.count; k++) { const o = v + k; P[o * 3] = p.getX(k); P[o * 3 + 1] = p.getY(k); P[o * 3 + 2] = p.getZ(k); N[o * 4] = n.getX(k) * 32767; N[o * 4 + 1] = n.getY(k) * 32767; N[o * 4 + 2] = n.getZ(k) * 32767; B.set([b.getX(k) * 255 + 0.5, b.getY(k) * 255 + 0.5, b.getZ(k) * 255 + 0.5, b.getW(k) * 255 + 0.5], o * 4); K[o * 4] = kind; }
    for (let k = 0; k < g.index.count; k++) I[i++] = g.index.getX(k) + v; v += p.count;
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(N, 4), 3, 0, true)); o.setAttribute('bake', new THREE.BufferAttribute(B, 4, true));
  o.setAttribute('kind', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(K, 4), 1, 0, false)); o.setIndex(new THREE.BufferAttribute(I, 1)); o.computeBoundingBox(); o.computeBoundingSphere(); return o;
}

// ================= turned base: hard steps between mouldings, inlaid ring scale, ornament on the enamel band
function buildBase(court, lod) {
  const H = court === 'hearth', seg = [48, 26, 16][lod], pos = [], nor = [], bak = [], idx = [], out = [], K = (r) => SLOTS.indexOf(r) + 1;
  const flush = (kind) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos.splice(0), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor.splice(0), 3)); g.setAttribute('bake', new THREE.Float32BufferAttribute(bak.splice(0), 4)); g.setIndex(idx.splice(0)); out.push({ g, kind }); };
  const wearAt = (w) => 1 - w;
  // strip: [[r, y, ao, wear]...] listed from outside-bottom to inside-top, smooth inside one strip
  const strip = (pts) => {
    if (lod && pts.length > 3) pts = pts.filter((_, i) => i === 0 || i === pts.length - 1 || i % (lod + 1) === 0);
    const at = pos.length / 3, n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nr = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, [r, y, ao = 0, wear = 0] = pts[i];
      for (let s = 0; s <= seg; s++) { const t = s / seg * Math.PI * 2; pos.push(Math.sin(t) * r, y, Math.cos(t) * r); nor.push(Math.sin(t) * nr, ny, Math.cos(t) * nr); bak.push(ao, ao * 0.55, 0, wearAt(wear)); }
    }
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < seg; s++) { const q = at + i * (seg + 1) + s, w = q + seg + 1; idx.push(q, q + 1, w, q + 1, w + 1, w); }
  };
  const arc = (cr, cy, r, a0, a1, n0, ao = 0, wear = 0, n = lod > 1 ? 1 : n0) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cr + Math.cos(a) * r, cy + Math.sin(a) * r, ao, wear]; }), HP = Math.PI / 2;
  // wood
  if (lod > 1) { // far view: the same outline in four hard-edged bands
    strip([[0.356, 0, 0.5], [0.37, 0.01, 0.2, 0.4]]); strip([[0.37, 0.01, 0.1, 0.4], [0.37, 0.029, 0, 0.7]]); strip([[0.37, 0.029, 0, 0.6], [0.34, 0.0615, 0.4]]);
    strip([[0.34, 0.1025, 0.4], [0.3525, 0.111, 0, 0.6]]); strip([[0.3525, 0.111, 0, 0.6], [0.333, 0.131, 0.1, 0.5]]);
  } else if (H) {
    strip([[0.352, 0, 0.55], ...arc(0.362, 0.01, 0.008, -HP, 0, 2, 0.25, 0.3)]); strip([[0.37, 0.01, 0.2, 0.3], [0.37, 0.026, 0.05, 0.5], ...arc(0.363, 0.0265, 0.007, 0, HP, 2, 0, 0.85)]);
    strip([[0.363, 0.0335, 0.05, 0.3], [0.3575, 0.0335, 0.35], [0.348, 0.038, 0.45], [0.3405, 0.05, 0.4], [0.343, 0.0605, 0.15, 0.4], [0.336, 0.0612, 0.4]]);
    strip([[0.336, 0.1035, 0.4], [0.343, 0.104, 0.2, 0.2], ...arc(0.3435, 0.114, 0.0095, -HP * 0.8, HP * 0.9, 4, 0.02, 0.7), [0.336, 0.1245, 0.1, 0.2], [0.333, 0.131, 0.3]]);
  } else {
    strip([[0.354, 0, 0.55], [0.365, 0.004, 0.25, 0.4]]); strip([[0.365, 0.004, 0.25, 0.3], [0.37, 0.01, 0.1, 0.6], [0.37, 0.03, 0, 0.7]]); strip([[0.37, 0.03, 0, 0.9], [0.361, 0.039, 0, 0.6]]); strip([[0.361, 0.039, 0.1, 0.4], [0.35, 0.039, 0.45]]);
    strip([[0.35, 0.039, 0.45], [0.3455, 0.044, 0.4], [0.3415, 0.053, 0.3], [0.341, 0.0605, 0.2, 0.3], [0.335, 0.0612, 0.4]]);
    strip([[0.335, 0.1035, 0.4], [0.341, 0.104, 0.2, 0.2], [0.352, 0.109, 0.05, 0.6], [0.352, 0.118, 0, 0.8]]); strip([[0.352, 0.118, 0, 0.9], [0.341, 0.1265, 0, 0.7]]); strip([[0.341, 0.1265, 0.05, 0.4], [0.333, 0.1265, 0.3], [0.333, 0.131, 0.3]]);
  }
  strip([[0.333, 0.131, 0.05, 0.3], [0.296, 0.131, 0.35]]); strip([[0.289, 0.1372, 0.35], [0.25, 0.1372, 0.8], [0.12, 0.1372, 1]]); flush(0);
  // metal: two beads, ring under the hem
  if (lod < 2) strip(arc(0.3395, 0.0645, 0.0046, -HP * 0.95, HP * 0.95, 3, 0.05, 0.6)); if (lod < 2) strip(arc(0.3395, 0.1, 0.0046, -HP * 0.95, HP * 0.95, 3, 0.05, 0.6)); strip([[0.296, 0.131, 0.2], [0.2955, 0.1375, 0, 0.7], [0.293, 0.1392, 0, 0.9], [0.289, 0.1372, 0.3]]);
  if (lod < 2) {
    // ring scale let into the top: long marks on the four diagonals, where this piece belongs
    const n = lod ? 32 : H ? 72 : 64, up = (x, y, z, w = 0) => { pos.push(x, y, z); nor.push(0, 1, 0); bak.push(0.05, 0, 0, 1 - w); };
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, d8 = i % (n / 8) === 0, diag = d8 && i % (n / 4) !== 0, r1 = 0.3285, r0 = diag ? 0.3015 : d8 ? 0.311 : i % 2 ? 0.3215 : 0.3175, w = diag ? 0.0058 : d8 ? 0.0032 : 0.0011; if (Math.hypot(Math.sin(a) * 0.315 - FOOT.x, Math.cos(a) * 0.315 - FOOT.z) < 0.022) continue;
      const s = Math.sin(a), c = Math.cos(a), q = pos.length / 3, pt = (r, k) => up(s * r + c * k, 0.1318, c * r - s * k, 0.4);
      if (diag) { const m = (r0 + r1) / 2; pt(r1, 0); pt(m, w); pt(r0, 0); pt(m, -w); } else { pt(r1, -w); pt(r1, w); pt(r0, w); pt(r0, -w); }
      idx.push(q, q + 1, q + 2, q, q + 2, q + 3);
    }
    const face = (p) => { const [a, b, c] = p, u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n3), q = pos.length / 3; for (const v of p) { pos.push(...v); nor.push(...n3.map((k) => k / l)); bak.push(0.05, 0, 0, 0.5); } for (let i = 1; i < p.length - 1; i++) idx.push(q, q + i, q + i + 1); };
    const on = (a, y, r) => [Math.sin(a) * r, y, Math.cos(a) * r], R = 0.3352, cy = 0.0822;
    if (H) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, big = i % 2 === 0, w = big ? 0.058 : 0.02, h = big ? 0.0105 : 0.005, L = on(a - w, cy, R), Q = on(a + w, cy, R), T = on(a, cy + h, R), D = on(a, cy - h, R), M = on(a, cy, R + (big ? 0.0058 : 0.0042)); face([M, Q, T]); face([M, T, L]); face([M, L, D]); face([M, D, Q]); }
    else { const n2 = lod ? 48 : 128, wv = (i, o) => { const a = i / n2 * Math.PI * 2; return on(a, cy + 0.0065 * Math.sin(a * 16) + o, o ? R : R + 0.0048); }; for (let i = 0; i < n2; i++) { face([wv(i, 0), wv(i + 1, 0), wv(i + 1, 0.0034), wv(i, 0.0034)]); face([wv(i, -0.0034), wv(i + 1, -0.0034), wv(i + 1, 0), wv(i, 0)]); } }
  }
  flush(K('metal'));
  strip(lod > 1 ? [[0.337, 0.061, 0.12], [0.337, 0.103, 0.2]] : [[0.338, 0.0600, 0.3], [0.335, 0.067, 0.12], [0.335, 0.0975, 0.2], [0.338, 0.1045, 0.3]]); flush(K('enamel'));
  strip([[0.0001, 0, 0.3], [0.352, 0, 0.3]]); flush(K('felt')); // baize underside, seen when he falls
  return merge(out);
}

const cache = new Map(); // merged geometry, shared by all bishops of a court
const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);

export async function createBishop(opts = {}) {
  const court = opts.court ?? 'hearth', rig = await createRig({ ...opts, type: 'bishop', sculpt: `bishop/bishop-${court}` }), P = rig.pivots, s = rig.variant * 13 + (court === 'tide' ? 5 : 0), H = court === 'hearth';

  // ---- one mesh per pivot
  const parts = { ...rig.meshes }, groups = {}, shown = {}; for (const m of Object.values(parts)) { let k = null; for (const [n, p] of Object.entries(P)) if (p === m.parent) k = n; m.userData.role = SLOTS.find((r) => m.material.name === rig.mats.name(r)); (groups[k] ??= []).push(m); m.removeFromParent(); }
  const roleOf = await roles(rig, court);
  const build = () => { for (const k of [...Object.keys(groups), 'body']) { const id = `${court}/${k}/${rig.lod}`; if (!cache.has(id)) cache.set(id, k === 'body' ? buildBase(court, rig.lod) : merge(groups[k].filter((m) => !/_\d$/.test(m.name) || m.name.endsWith(`_${rig.lod}`)).map((m) => ({ g: m.geometry, kind: roleOf[m.name] === BASE_ROLE[k] ? 0 : SLOTS.indexOf(roleOf[m.name]) + 1 })))); (shown[k] ??= add(k)).geometry = cache.get(id); } };
  const add = (k) => { const m = new THREE.Mesh(undefined, mixed(rig.mats, BASE_ROLE[k], k === 'torso' ? { scale: 9, bump: 0.32 } : {})); m.name = `bishop-${k}`; m.castShadow = m.receiveShadow = true; P[k].add(m); return m; };
  build(); let want = rig.lod;
  const setLod = async (l) => { want = Math.round(l); await rig.setLod(l); if (want === rig.lod) build(); };
  // the head is sculpted upright; its sly tilt is a fixed joint under the head pivot
  const tilt = new THREE.Group(); tilt.name = 'headTilt'; tilt.rotation.set(...HEAD_TILT); for (const c of [...P.head.children]) tilt.add(c); P.head.add(tilt);

  // ---- staff solver: while planted, the hand rides the staff and the ferrule stays in its place on the base
  const grip = P.staff.position.clone(), dHand = grip.length(), footLocal = FOOT.clone().sub(rig.root.worldToLocal(P.staff.getWorldPosition(new THREE.Vector3()))), dFoot = footLocal.length();
  function chainTo(name, m) { m.identity(); const list = []; for (let o = P[name]; o !== P.body; o = o.parent) list.push(o); for (const o of list.reverse()) { o.updateMatrix(); m.multiply(o.matrix); } return m; }
  const M1 = new THREE.Matrix4();
  function solve(weight) {
    if (weight <= 0) return;
    const par = chainTo('torso', M1), E = vA.copy(P.armR.position).applyMatrix4(par); par.decompose(vB, qA, vC); // qA: torso rotation in base space
    const want0 = vB.copy(grip).applyQuaternion(P.armR.quaternion).applyQuaternion(qA).add(E), axis = vC.copy(FOOT).sub(E), L = axis.length(); axis.divideScalar(L);
    const x = clamp((dHand * dHand - dFoot * dFoot + L * L) / (2 * L), -dHand * 0.999, dHand * 0.999), rad = Math.sqrt(dHand * dHand - x * x);
    const side = vD.copy(want0).sub(E); side.addScaledVector(axis, -side.dot(axis)).normalize(); const hand = side.multiplyScalar(rad).addScaledVector(axis, x); // relative to the elbow
    qB.setFromUnitVectors(vB.copy(want0).sub(E).normalize(), vC.copy(hand).normalize()); // base-space correction of the forearm
    const inv = qC.copy(qA).invert(), corr = inv.multiply(qB).multiply(qA); qB.identity().slerp(corr, weight); P.armR.quaternion.premultiply(qB);
    // staff: point the foot end at its place
    const armQ = qB.copy(qA).multiply(P.armR.quaternion), h = vB.copy(grip).applyQuaternion(armQ).add(E), dir = vC.copy(FOOT).sub(h).normalize().applyQuaternion(armQ.invert());
    qC.setFromUnitVectors(vD.copy(footLocal).applyQuaternion(P.staff.quaternion).normalize(), dir); qA.identity().slerp(qC, weight); P.staff.quaternion.premultiply(qA);
  }

  // ---- support points: extreme vertices per mesh, used to rest a toppled figure on the board
  const hull = []; { const dirs = []; for (let i = 0; i < 260; i++) { const y = 1 - (i + 0.5) / 130, r = Math.sqrt(1 - y * y), a = i * 2.39996; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    for (const [k, m] of Object.entries(shown)) { const p = m.geometry.attributes.position, set = new Set(); for (const d of dirs) { let best = -1e9, at = 0; for (let i = 0; i < p.count; i++) { const v = p.getX(i) * d[0] + p.getY(i) * d[1] + p.getZ(i) * d[2]; if (v > best) { best = v; at = i; } } set.add(at); } hull.push({ m, base: k === 'body', pts: [...set].map((i) => new THREE.Vector3().fromBufferAttribute(p, i)) }); } }
  const M2 = new THREE.Matrix4();
  /** Lowest point of the base and of everything else, relative to the motion pivot, for a trial rotation q. */
  function lowest(q) { let a = 1e9, b = 1e9; for (const h of hull) { M2.identity(); const list = []; for (let o = h.m; o !== P.motion; o = o.parent) list.push(o); for (const o of list.reverse()) { o.updateMatrix(); M2.multiply(o.matrix); } for (const p of h.pts) { const y = vA.copy(p).applyMatrix4(M2).applyQuaternion(q).y; if (h.base) a = Math.min(a, y); else b = Math.min(b, y); } } return [a, b]; }

  const { turn, shift } = rig, unit = (dx, dz) => { const l = Math.hypot(dx, dz); return l > 1e-6 ? [dx / l, dz / l, l] : [0, 1, 0]; };
  /** Tip the whole figure towards a direction while the low edge of the base stays on the board. */
  const tip = (dx, dz, a) => { rig.lean(dx, dz, a); shift('motion', 0, Math.sin(Math.abs(a)) * BASE_R, 0); };
  const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

  const poses = {
    // Never quite still: weight drifts, the eyes narrow, now and then a long look to one side as if he knows something.
    idle(t) {
      const u = t + rig.variant * 7.3, breath = Math.sin(u * 1.45), sway = wander(u * 0.22, s), glance = wander(u * 0.27, s + 3), g = Math.sign(glance) * smooth(clamp((Math.abs(glance) - 0.3) / 0.35));
      turn('hips', 0.004 * wander(u * 0.2, s + 8), 0.02 * sway, 0.007 * sway); turn('torso', 0.012 * breath + 0.016 * wander(u * 0.25, s + 1), -0.03 * sway + 0.05 * g, -0.018 * sway); shift('torso', 0, 0.0016 * breath, 0);
      turn('head', -0.01 * breath + 0.05 * wander(u * 0.31, s + 2), 0.3 * g + 0.04 * sway, -0.04 * g); turn('armL', 0.025 * breath, 0, 0.012 * wander(u * 0.3, s + 6));
      turn('lids', 0.95 * blink(u, s, 4.2) + 0.13 * g * Math.sign(g), 0, 0); shift('brow', 0, 0.0035 * smooth(clamp(wander(u * 0.4, s + 11) * 1.6)), 0.001); solve(1);
    },
    lookAt(target, amount = 1) { const n = P.torso; rig.aim('head', target, amount * 0.85, { yaw: 0.95, pitch: 0.42 }); const y = Math.atan2(target[0], target[2]); turn('torso', 0, clamp(y, -0.7, 0.7) * 0.16 * amount, 0); turn('head', 0, -HEAD_TILT[1] * 0.6 * amount, 0); solve(1); return n; },

    // A slow lean first, then one long slide on the edge of the base, then the staff comes down.
    move(p, { dx = 0, dz = 0 } = {}) {
      const [ux, uz, d] = unit(dx, dz), e = key(p, [0.13, 0], [0.86, 1, (q) => { q = clamp(q); return smoother(Math.pow(q, 0.88)); }], [1, 1]), k = Math.min(1, d);
      const yaw = clamp(wrap(rig.heading(dx, dz)), -0.8, 0.8) * 0.62 * pulse(p, 0.02, 0.24, 0.72, 0.95), c = Math.cos(yaw), n = Math.sin(yaw), lx = ux * c - uz * n, lz = ux * n + uz * c; // direction as seen by the turned body
      const a = k * key(p, [0, 0], [0.13, -0.045], [0.34, 0.15], [0.66, 0.125], [0.86, -0.05], [0.94, 0.014], [1, 0]);
      rig.travel(dx, dz, e); tip(ux, uz, a); if (yaw) { qA.setFromAxisAngle(vA.set(0, 1, 0), yaw); P.motion.quaternion.multiply(qA); }
      const drag = k * key(p, [0, 0], [0.13, -0.05], [0.36, 0.13], [0.7, 0.09], [0.88, -0.07], [0.95, 0.02], [1, 0]), lift = k * pulse(p, 0.06, 0.2, 0.8, 0.9);
      turn('torso', lz * drag, 0, -lx * drag); turn('head', -lz * drag * 0.75 - 0.05 * lift, yaw * 0.25, lx * drag * 0.45);
      turn('staff', -lz * 0.2 * lift, 0, lx * 0.2 * lift); shift('staff', 0, 0, 0); turn('armR', -0.13 * lift, 0, -0.1 * lift); turn('armL', -0.06 * lift, 0, 0);
      turn('mitre', -lz * 0.02 * drag, 0, 0); turn('lids', 0.16 * lift, 0, 0); shift('brow', 0, 0.003 * pulse(p, 0.02, 0.1, 0.3, 0.45), 0);
      solve(1 - lift);
    },

    // Turns side-on, slides in close, then the staff head whips down over the victim. No hurry afterwards.
    attack(p, { dx = 0, dz = 0 } = {}) {
      const hit = 0.52, [ux, uz, d] = unit(dx, dz), near = d > 0 ? clamp(1 - 0.74 / d, 0, 1) : 0, full = wrap(rig.heading(dx, dz)), yaw = full * ramp(p, 0.02, 0.3, smoother) * (1 - ramp(p, 0.74, 0.97, smoother));
      const e = near * ramp(p, 0.08, 0.42, smoother) + (1 - near) * ramp(p, hit + 0.02, 0.8, smoother);
      const a = key(p, [0, 0], [0.12, -0.05], [0.26, 0.08], [0.4, -0.07], [hit, 0.12, easeIn], [0.62, 0.1], [0.8, -0.035], [0.9, 0.012], [1, 0]);
      rig.travel(dx, dz, e); tip(ux, uz, a); qA.setFromAxisAngle(vA.set(0, 1, 0), yaw); P.motion.quaternion.multiply(qA);
      const swing = key(p, [0.14, 0], [0.4, -0.5], [hit, 1.28, easeIn], [0.62, 1.2, easeOut], [0.8, 0.1], [0.88, 0]), up = pulse(p, 0.14, 0.3, 0.66, 0.86), coil = key(p, [0.1, 0], [0.4, -0.42], [hit, 0.3, easeIn], [0.64, 0.2], [0.88, 0]);
      turn('torso', key(p, [0.1, 0], [0.4, -0.11], [hit, 0.2, easeIn], [0.64, 0.14], [0.88, 0]), coil, 0); turn('head', key(p, [0.1, 0], [0.4, 0.06], [hit, -0.1, easeIn], [0.66, -0.05], [0.88, 0]), -coil * 0.85, 0);
      turn('armR', key(p, [0.14, 0], [0.4, -0.75], [hit, -0.32, easeIn], [0.64, -0.3], [0.86, 0]), 0, -0.22 * up); turn('staff', swing + 0.35 * up * (1 - ramp(p, 0.4, hit)), 0, 0.2 * up); turn('armL', -0.14 * up, 0, 0.05 * up);
      turn('lids', 0.22 * pulse(p, 0.05, 0.3, 0.42, 0.5) - 0.3 * pulse(p, 0.45, hit, 0.62, 0.8), 0, 0); shift('brow', 0, -0.002 * up + 0.006 * pulse(p, 0.62, 0.72, 0.86, 0.98), 0.0005 * up);
      solve(1 - ramp(p, 0.14, 0.24) * (1 - ramp(p, 0.76, 0.88)));
    },

    // Rocked back, mitre slipping over one eye, he hangs at the balance point, then goes over like a felled post.
    captured(p, { dx = 0, dz = 0 } = {}) {
      const [ux, uz] = unit(dx, dz), slump = ramp(p, 0.05, 0.6), limp = ramp(p, 0.3, 0.72), over = key(p, [0, 0], [0.13, 0.2, easeOut], [0.24, 0.13], [0.36, 0.24], [0.66, 1, easeIn], [0.75, 0.955, easeOut], [0.83, 1, easeIn], [0.88, 0.988, easeOut], [0.93, 1], [1, 1]);
      turn('torso', 0.04 * slump, 0.1 * slump, 0.02 * slump); turn('head', 0.16 * slump - 0.24 * pulse(p, 0, 0.08, 0.2, 0.4), 0.12 * limp, 0.05 * limp); turn('mitre', 0.055 * limp, 0, -0.05 * limp);
      turn('armL', 0.12 * limp, 0, 0); turn('lids', -0.35 * pulse(p, 0.01, 0.06, 0.3, 0.5) + 0.92 * ramp(p, 0.62, 0.8), 0, 0); shift('brow', 0, 0.007 * pulse(p, 0, 0.07, 0.5, 0.75), 0); solve(1);
      const q = new THREE.Quaternion(), spin = 0.45 * limp, ax = new THREE.Vector3(uz, 0, -ux), trial = (a) => { q.setFromAxisAngle(ax, a); return q.multiply(qC.setFromAxisAngle(vB.set(0, 1, 0), spin)); };
      if (p <= 0) return; let lo = 0.8, hi = 1.75; for (let i = 0; i < 13; i++) { const m = (lo + hi) / 2, [b, o] = lowest(trial(m)); if (o > b) lo = m; else hi = m; } // angle where base rim and cape both touch
      const ang = over * lo, low = Math.min(...lowest(trial(ang))); P.motion.quaternion.premultiply(q); rig.travel(dx, dz, key(p, [0, 0], [0.18, 0.3, easeOut], [0.36, 0.42], [0.7, 0.92, easeIn], [0.9, 1, easeOut], [1, 1]), -low + 0.0032 * Math.min(1, p * 60)); // the hull points miss the true lowest vertex by up to 3 thousandths
    },

    // He allows himself one flourish: staff up, a turn of the wrist, two dry taps, and a bow that is not quite respectful.
    celebrate(p) {
      const up = pulse(p, 0.08, 0.24, 0.44, 0.53, smoother), tap = pulse(p, 0.55, 0.585, 0.6, 0.63), bow = pulse(p, 0.62, 0.76, 0.84, 0.98), w = Math.sin(span(p, 0.14, 0.5) * Math.PI * 4) * up;
      turn('hips', 0, 0.05 * up, 0.015 * up); turn('torso', -0.07 * up + 0.2 * bow, -0.1 * up + 0.16 * bow, -0.05 * up); turn('head', -0.1 * up + 0.14 * bow, 0.24 * up - 0.3 * bow, -0.08 * up + 0.05 * bow);
      turn('armR', -0.62 * up - 0.12 * tap, 0, -0.35 * up); turn('staff', 0.55 * up + 0.12 * w + 0.1 * tap, 0, 0.3 * up + 0.12 * Math.cos(span(p, 0.14, 0.5) * Math.PI * 4) * up); turn('armL', -0.22 * bow, -0.1 * bow, 0.16 * bow);
      shift('brow', 0, 0.006 * pulse(p, 0.05, 0.16, 0.45, 0.6) + 0.006 * pulse(p, 0.8, 0.86, 0.92, 0.99), 0); turn('lids', -0.16 * up + 0.8 * pulse(p, 0.7, 0.78, 0.82, 0.88), 0, 0); solve(1 - Math.max(up, tap));
    },
  };
  const piece = definePiece(rig, { timing: { move: (d) => 0.85 + 0.17 * d, attack: 1.7, attackHit: 0.52, captured: 1.7, celebrate: 2.8 }, ...poses });
  return Object.assign(piece, { meshes: shown, setLod, dispose() { rig.root.removeFromParent(); } });
}

/** Role names per part as written in the bake (materials alone cannot tell hair from trim). */
async function roles(rig, court) {
  const { loadVcm } = await import('../lib/sculpt-loader.js'), f = await loadVcm(new URL(`../../assets/bishop/bishop-${court}.lod${rig.lod}.vcm`, import.meta.url).href); return Object.fromEntries(f.header.parts.map((r) => [r.name, r.material]));
}
