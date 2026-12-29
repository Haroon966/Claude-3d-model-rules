// Knight. Ember (Hearth) and Undertow (Tide): a proud, restless horse that springs in arcs.
// The sculpt from tools/bakes/knight.mjs is one continuous body, so it is skinned here to the pivots instead of being
// cut into rigid pieces. Parts that share a material are merged, which keeps the whole horse to a few draw calls.
import * as THREE from 'three';
import { createRig, definePiece } from './rig.js';
import { loadVcm } from '../lib/sculpt-loader.js';
import { clamp, lerp, smooth, smoother, span, ramp, pulse, easeIn, easeOut, settle, key, hash, wander, blink } from '../math.js';

const ASSETS = new URL('../../assets/knight/', import.meta.url).href;
const { sin, cos, abs, hypot, PI, exp, min, max } = Math;

// Head frame, in step with the bake: poll at the origin, +z down the face, +y out of the forehead.
const POLL = [0, 1.235, 0.085], PITCH = 0.76, SP = sin(PITCH), CP = cos(PITCH);
const fromHead = (x, y, z) => [x, POLL[1] + CP * y - SP * z, POLL[2] + SP * y + CP * z];
const EYE = [0.064, -0.014, 0.168];
const PIVOTS = {
  torso: { at: [0, 0.24, 0], parent: 'body' }, neck: { at: [0, 0.54, -0.06], parent: 'torso' }, crest: { at: [0, 0.88, -0.125], parent: 'neck' },
  head: { at: [0, 1.17, 0.03], parent: 'crest' }, jaw: { at: fromHead(0, -0.05, 0.055), parent: 'head' }, muzzle: { at: fromHead(0, -0.035, 0.46), parent: 'head' },
  earL: { at: [0.047, 1.24, 0.052], parent: 'head' }, earR: { at: [-0.047, 1.24, 0.052], parent: 'head' },
  lidL: { at: fromHead(...EYE), parent: 'head' }, lidR: { at: fromHead(-EYE[0], EYE[1], EYE[2]), parent: 'head' },
  maneTop: { at: [0, 1.0, -0.2], parent: 'crest' }, maneLow: { at: [0, 0.72, -0.24], parent: 'neck' },
};
const BONES = ['body', ...Object.keys(PIVOTS)], ID = Object.fromEntries(BONES.map((k, i) => [k, i]));
const step = (a, b, x) => smooth((x - a) / (b - a));

const RIGID = new Set(['base', 'ring', 'rims', 'lozenges', 'foot']);
// Trim left out at each level of detail.
const DROP = { 1: ['edges'], 2: ['edges', 'ring', 'studs', 'lozenges', 'fittings', 'shield'] };
/** Skin weights as a function of the rest position. Fills w (one slot per bone). */
function weigh(part, court, x, y, z, w) {
  w.fill(0);
  if (part === 'lids') { w[x > 0 ? ID.lidL : ID.lidR] = 1; return; }
  if (part === 'eyes' || part === 'teethUpper' || part === 'chamfron') { w[ID.head] = 1; return; }
  if (part === 'teethLower') { w[ID.jaw] = 1; return; }
  if (RIGID.has(part)) { w[ID.body] = 1; return; }
  const Y = y - POLL[1], Z = z - POLL[2], hy = CP * Y + SP * Z, hz = -SP * Y + CP * Z;
  const H = step(-0.1, -0.02, min(hz + 0.35 * hy, (hy + 0.235) * 2 - 0.06)), T = step(0.21, 0.34, y);
  const A = max(H, step(0.78, 0.98, y - 0.1 * z)), N = max(A, step(0.48, 0.74, y + 0.3 * z));
  w[ID.body] = 1 - T; w[ID.torso] = T * (1 - N); w[ID.neck] = T * N * (1 - A); w[ID.crest] = T * N * A * (1 - H); w[ID.head] = T * N * A * H;
  if (part === 'ears') { const k = step(0.004, 0.035, hypot(abs(x) - 0.047, y - 1.236, z - 0.052)); w[x > 0 ? ID.earL : ID.earR] = k; w[ID.head] = 1 - k; w[ID.crest] = 0; return; }
  if (H > 0 && (part === 'horse' || part === 'bridle')) {
    const line = hz > 0.38 ? lerp(-0.094, -0.0885, clamp((hz - 0.38) / 0.14)) + 0.004 * sin((hz - 0.38) * 30) : lerp(-0.055, -0.094, clamp((hz - 0.05) / 0.33));
    const s = hz > 0.392 ? 0.0008 : lerp(0.05, 0.004, clamp((hz - 0.1) / 0.29)), j = step(-s, s, line - hy) * step(-0.01, 0.12, hz) * w[ID.head] * (part === 'bridle' ? step(-0.106, -0.135, hy) : 1); w[ID.jaw] = j; w[ID.head] -= j;
    if (part === 'horse') { const n = 0.85 * exp(-(((abs(x) - 0.045) / 0.03) ** 2 + ((hy + 0.034) / 0.028) ** 2 + ((hz - 0.485) / 0.035) ** 2)) * w[ID.head]; w[ID.muzzle] = n; w[ID.head] -= n; }
  }
  if (part === 'mane' && court === 'hearth') { const f = 0.75 * step(0.05, 0.17, abs(x)) * (1 - H), up = step(0.74, 0.98, y); for (const k of [ID.body, ID.torso, ID.neck, ID.crest]) w[k] *= 1 - f; w[ID.maneTop] = f * up; w[ID.maneLow] = f * (1 - up); }
}

const merged = new Map();
/** Merge the parts of one LOD file by material and add skin attributes. Shared by every knight of the court. */
async function skinned(court, lod) {
  const id = `${court}${lod}`; if (merged.has(id)) return merged.get(id);
  const [main, swap] = await Promise.all([loadVcm(`${ASSETS}knight-${court}.lod${lod}.vcm`), lod ? loadVcm(`${ASSETS}knight-${court}-${lod === 1 ? 'mid' : 'far'}.lod0.vcm`) : null]), own = new Set(swap?.header.parts.map((p) => p.name));
  // Smaller sizes: clean ring and cloth meshes replace the simplified ones, and trim too fine to survive is left out.
  const all = [...main.header.parts.filter((p) => !own.has(p.name) && !(DROP[lod] ?? []).includes(p.name)).map((p) => [p, main]), ...(swap?.header.parts ?? []).map((p) => [p, swap])]; if (merged.has(id)) return merged.get(id);
  const groups = {}; for (const [p, file] of all) (groups[p.material] ??= []).push({ ...p, g: file.geometries[p.name] });
  const out = {}, w = new Float64Array(BONES.length);
  for (const [mat, parts] of Object.entries(groups)) {
    const n = parts.reduce((a, p) => a + p.verts, 0), P = new Float32Array(n * 3), N = new Int16Array(n * 4), B = new Uint8Array(n * 4), J = new Uint8Array(n * 4), W = new Float32Array(n * 4), I = new (n > 65535 ? Uint32Array : Uint16Array)(parts.reduce((a, p) => a + p.count, 0));
    let v = 0, q = 0;
    for (const p of parts) {
      const g = p.g, pos = g.attributes.position.array, nor = g.attributes.normal, bk = g.attributes.bake.array, ix = g.index.array;
      P.set(pos, v * 3); B.set(bk, v * 4); N.set(nor.data.array, v * 4);
      for (let i = 0; i < p.verts; i++) {
        weigh(p.name, court, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], w);
        let sum = 0; for (let k = 0; k < 4; k++) { let b = 0; for (let j = 1; j < w.length; j++) if (w[j] > w[b]) b = j; J[(v + i) * 4 + k] = b; W[(v + i) * 4 + k] = w[b]; sum += w[b]; w[b] = 0; }
        for (let k = 0; k < 4; k++) W[(v + i) * 4 + k] /= sum;
      }
      for (let i = 0; i < ix.length; i++) I[q + i] = ix[i] + v; v += p.verts; q += ix.length;
    }
    const g = new THREE.BufferGeometry(); g.name = `knight-${court}/${mat}`;
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(N, 4), 3, 0, true));
    g.setAttribute('bake', new THREE.BufferAttribute(B, 4, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingBox(); g.computeBoundingSphere(); out[mat] = g;
  }
  merged.set(id, out); return out;
}

const JAW = -0.048; // the sculpt has parted lips; the stance shuts them
const RIM = 0.36; // radius the piece rocks on
const FALL = 1.75; // angle at which the rim of the base and the side of the head both touch

export async function createKnight(opts = {}) {
  const rig = await createRig({ ...opts, type: 'knight', sculpt: null, pivots: PIVOTS }), { court, variant, pivots: P, root } = rig, odd = variant % 2;
  // Skinned programs differ from plain ones, so these materials carry a tag and are never shared with rigid meshes.
  const look = {
    body: { paint: 0x2b0f0b, paintRough: 0.55 }, leather: { scale: 6, bump: 0.4, ...(court === 'hearth' ? { color: 0x4c1c0e, edge: 0x9a5a36 } : {}) }, metalDark: { detail: 'metal', scale: 5, bump: 0.14, rough: 0.42, roughVar: 0.12, toneVar: 0.08, paint: 0xc9cdd0, paintRough: 0.25, paintMetal: 1 }, eye: { color: court === 'hearth' ? 0x4a220c : 0x3a2a18, paint: 0x040303, paintRough: 0.06, rough: 0.1 },
  };
  const matFor = (role) => rig.mats.get(role, { tag: 'knight', ...look[role] });
  const bones = BONES.map((k) => P[k]), inverses = BONES.map((k) => { const at = PIVOTS[k]?.at ?? [0, 0, 0]; return new THREE.Matrix4().makeTranslation(-at[0], -at[1], -at[2]); }), skeleton = new THREE.Skeleton(bones, inverses), I = new THREE.Matrix4();
  const [first, far] = await Promise.all([skinned(court, rig.lod), skinned(court, 2)]), rest = new THREE.Box3().setFromPoints(Object.values(first).flatMap((g) => [g.boundingBox.min, g.boundingBox.max])), box = new THREE.Box3();
  for (const [role, g] of Object.entries(first)) {
    const m = new THREE.SkinnedMesh(g, matFor(role)); m.name = role; m.castShadow = m.receiveShadow = true; m.bind(skeleton, I);
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 4.2); root.add(m); rig.meshes[role] = m; // generous: jumps stay inside
    Object.defineProperty(m, 'boundingBox', { get: () => box.copy(rest).applyMatrix4(P.motion.matrix) }); // follows the figure, for framing
  }
  const setLod = async (l) => { await rig.setLod(l); const g = await skinned(court, clamp(Math.round(l), 0, 2)); if (rig.lod === clamp(Math.round(l), 0, 2)) for (const [k, m] of Object.entries(rig.meshes)) m.geometry = g[k]; };

  // Resting stance: never square to the board. Each knight looks in towards the middle.
  const side = (odd ? -1 : 1) * (court === 'tide' ? 1 : -1), YAW = [0.2, 0.25, 0.2];
  const reset = () => { rig.reset(); rig.turn('neck', 0, side * YAW[0], 0); rig.turn('crest', 0, side * YAW[1], -side * 0.03); rig.turn('head', 0, side * YAW[2], side * 0.05); rig.turn('jaw', JAW); };
  reset();

  // ---- expression helpers, all additive
  const { turn, shift, travel } = rig, q = new THREE.Quaternion(), ax = new THREE.Vector3();
  const nod = (neck, crest, head) => { turn('neck', neck); turn('crest', crest); turn('head', head); }; // + is down
  const swing = (a, roll = 0) => { turn('neck', 0, a * 0.35); turn('crest', 0, a * 0.35, roll * 0.4); turn('head', 0, a * 0.3, roll * 0.6); };
  const jaw = (a) => turn('jaw', a);
  const flare = (a) => { const s = P.muzzle.scale; s.x += 0.16 * a; s.y += 0.05 * a; };
  /** back 1: pinned flat. Negative: pricked forward. */
  const ears = (l, r = l) => { turn('earL', -0.85 * max(l, 0) - 0.22 * min(l, 0), 0, -0.3 * max(l, 0)); turn('earR', -0.85 * max(r, 0) - 0.22 * min(r, 0), 0, 0.3 * max(r, 0)); };
  ax.set(0, 0, 1); const lidAxis = { lidL: new THREE.Vector3(...[0, -SP, CP]), lidR: new THREE.Vector3(...[0, -SP, CP]) };
  const lids = (a) => { P.lidL.quaternion.setFromAxisAngle(lidAxis.lidL, -1.6 * clamp(a)); P.lidR.quaternion.setFromAxisAngle(lidAxis.lidR, 1.6 * clamp(a)); };
  const mane = (out, sway = 0) => { turn('maneTop', sway * 0.5, 0, out); turn('maneLow', sway * 0.5, 0, out * 0.8); };
  /** Rock on the rim of the base towards (dx, dz). The base never dips under the board. */
  const sway = (dx, dz, a) => { const l = hypot(dx, dz) || 1; ax.set(dz / l, 0, -dx / l); P.motion.quaternion.premultiply(q.setFromAxisAngle(ax, a)); };
  const rock = (dx, dz, a) => { if (!a) return; sway(dx, dz, a); shift('motion', 0, RIM * abs(sin(a)), 0); };
  /** Ease whatever is already on the figure (idle, a glance) back towards the stance. */
  const still = (k) => { if (k <= 0) return; for (const n of BONES) { if (n === 'body') continue; const r = P[n].rotation, y = n === 'neck' ? side * YAW[0] : n === 'crest' ? side * YAW[1] : n === 'head' ? side * YAW[2] : 0, z = n === 'crest' ? -side * 0.03 : n === 'head' ? side * 0.05 : 0; r.set(lerp(r.x, n === 'jaw' ? JAW : 0, k), lerp(r.y, y, k), lerp(r.z, z, k)); const s = P[n].scale; s.set(lerp(s.x, 1, k), lerp(s.y, 1, k), lerp(s.z, 1, k)); } };
  const near = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const s0 = variant * 7 + (court === 'tide' ? 31 : 0);
  /** One event in every window of `every` seconds, as progress 0..1, or -1. */
  const event = (t, every, dur, seed) => { const i = Math.floor(t / every), at = i * every + 0.4 + hash(i, seed + s0) * (every - dur - 0.8), u = (t - at) / dur; return u > 0 && u < 1 ? u : -1; };

  // Being taken: everything except the height, which comes from groundLift.
  const collapse = (p, dx, dz, way) => {
    still(smooth(p * 8)); const fall = FALL * easeIn(span(p, 0.4, 0.68)) - 0.09 * sin(span(p, 0.68, 0.8) * PI) - 0.03 * sin(span(p, 0.8, 0.9) * PI), st = span(p, 0, 0.42), limp = ramp(p, 0.45, 0.8);
    travel(dx, dz, ramp(p, 0, 0.6, easeOut));
    if (fall <= 0) { const w = 0.2 * sin(st * PI) ; sway(way * cos(st * 5), -sin(st * 5), w * (1 - ramp(p, 0.32, 0.4))); }
    else { P.motion.quaternion.premultiply(q.setFromAxisAngle(ax.set(0, 0, 1), -way * fall)); }
    const fright = pulse(p, 0, 0.1, 0.4, 0.62);
    nod(-0.2 * fright + 0.05 * limp, -0.16 * fright + 0.06 * limp, -0.3 * fright + 0.1 * limp); swing(0.35 * sin(st * PI * 2) * (1 - st) - side * 0.5 * limp);
    jaw(0.3 * pulse(p, 0.02, 0.1, 0.35, 0.6) + 0.06 * limp); ears(lerp(fright, 0.45, limp)); flare(fright + 0.5 * pulse(p, 0.8, 0.88, 0.9, 1)); mane(0.3 * fright, 0.2 * fright);
    lids(ramp(p, 0.8, 0.95));
    const T = P.torso.scale, b = 0.014 * pulse(p, 0.72, 0.8, 0.84, 1); T.x += b; T.z += b;
    };
  // Height that keeps the falling figure exactly on the board, sampled once from the far mesh so it is the same at
  // every level of detail and a pure function of p.
  const LIFT_N = 64, lifts = {}, pt = new THREE.Vector3(), inv = new THREE.Matrix4(), mats = BONES.map(() => new THREE.Matrix4());
  const lowest = () => {
    root.updateWorldMatrix(true, true); inv.copy(root.matrixWorld).invert(); BONES.forEach((k, i) => mats[i].multiplyMatrices(inv, P[k].matrixWorld).multiply(inverses[i])); let low = 1e9;
    for (const g of Object.values(far)) { const a = g.attributes.position.array, j = g.attributes.skinIndex.array, w = g.attributes.skinWeight.array; for (let v = 0; v < a.length / 3; v++) { let y = 0; for (let k = 0; k < 4; k++) { const e = mats[j[v * 4 + k]].elements; y += w[v * 4 + k] * (e[1] * a[v * 3] + e[5] * a[v * 3 + 1] + e[9] * a[v * 3 + 2] + e[13]); } if (y < low) low = y; } }
    return low;
  };
  const groundLift = (p, way) => {
    if (!lifts[way]) { const keep = Object.values(P).map((o) => [o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]), t = new Float32Array(LIFT_N + 1);
      for (let i = 1; i <= LIFT_N; i++) { reset(); collapse(i / LIFT_N, 0, 0, way); t[i] = -lowest(); }
      for (const [o, a, b, c] of keep) { o.position.copy(a); o.quaternion.copy(b); o.scale.copy(c); } root.updateWorldMatrix(true, true); lifts[way] = t; }
    const v = clamp(p) * LIFT_N, i = min(LIFT_N - 1, Math.floor(v)); return lerp(lifts[way][i], lifts[way][i + 1], v - i);
  };

  const piece = definePiece(rig, {
    timing: { move: (d) => 1.15 + 0.14 * d, attack: 2.0, attackHit: 0.5, captured: 2.1, celebrate: 2.8 },

    /** Restless: breathes hard, flicks its ears apart, tosses the mane, taps the base like a pawing hoof. */
    idle(t) {
      const br = sin(t * 1.75 + s0), T = P.torso.scale; T.x += 0.011 * br; T.z += 0.013 * br; T.y += 0.004 * br;
      nod(0.012 * br + 0.03 * wander(t * 0.45, s0), 0.03 * wander(t * 0.6, s0 + 1), -0.01 * br + 0.045 * wander(t * 0.7, s0 + 2));
      swing(0.2 * wander(t * 0.33, s0 + 3), 0.05 * wander(t * 0.4, s0 + 4)); mane(0.02 * wander(t * 0.8, s0 + 5), 0.02 * br);
      for (const [n, k] of [['earL', 6], ['earR', 7]]) { const e = event(t, 2.7 + (k - 6) * 0.8, 0.5, k), f = e < 0 ? 0 : pulse(e, 0, 0.25, 0.5, 1); turn(n, -0.1 * wander(t * 0.5, s0 + k) - 0.3 * f, (n === 'earL' ? 1 : -1) * 0.75 * f, 0); }
      lids(blink(t, s0, 3.1));
      const toss = event(t, 8.5, 1.3, 11); // head toss, ending in a snort
      if (toss >= 0) { const a = key(toss, [0, 0], [0.2, 0.1], [0.45, -0.2, easeOut], [0.7, 0.07], [1, 0]); nod(a * 0.5, a * 0.8, a * 1.1); swing(0.12 * sin(toss * PI * 4) * (1 - toss) * smooth(toss * 5), 0.25 * sin(toss * PI * 3) * (1 - toss) * smooth(toss * 5)); mane(0.22 * pulse(toss, 0.2, 0.45, 0.55, 0.95), 0); flare(pulse(toss, 0.45, 0.6, 0.75, 1)); jaw(0.07 * pulse(toss, 0.35, 0.5, 0.6, 0.85)); }
      else flare(0.18 * max(0, br));
      const paw = event(t, 11, 0.9, 12); if (paw >= 0) rock(side * 0.4, -1, 0.045 * abs(sin(paw * PI * 2)) * (1 - paw * 0.5)); // two impatient taps
    },

    lookAt(target, amount = 1) {
      const dx = target[0], dy = target[1] - 1.12, dz = target[2] - 0.05, far = hypot(dx, dz), yaw = clamp(Math.atan2(dx, dz), -1.15, 1.15) - side * (YAW[0] + YAW[1] + YAW[2]), pitch = clamp(-Math.atan2(dy, far), -0.4, 0.5);
      swing(yaw * amount); nod(pitch * 0.25 * amount, pitch * 0.3 * amount, pitch * 0.45 * amount); ears(-0.7 * amount);
    },

    /** Gathers itself, springs in a high arc and lands with a stamp. opts.lift overrides the height of the jump. */
    move(p, { dx = 0, dz = 0, lift } = {}) {
      if (p <= 0) return; const d = hypot(dx, dz), up = 0.2, dn = 0.74, a = span(p, up, dn), high = lift ?? min(2.05, 0.35 + d * 0.78), yaw = clamp(near(rig.heading(dx, dz) - side * 0.5), -1.5, 1.5);
      const arc = (4 * a * (1 - a)) ** 0.78, gather = pulse(p, 0, 0.13, 0.17, 0.24), land = p > dn ? settle(span(p, dn, 1), 1.4, 3.6) : 0;
      travel(dx, dz, a + 0.06 * sin(a * PI * 2) * -1, high * arc);
      turn('body', 0, yaw * 0.7 * pulse(p, 0.05, 0.32, 0.55, 0.735), 0);
      rock(dx, dz, key(p, [0, 0], [0.12, 0.05], [0.2, -0.16, easeIn], [0.31, -0.42, easeOut], [0.5, -0.08], [0.66, 0.3], [dn, 0.13, easeIn], [0.79, 0, easeIn]));
      const T = P.torso.scale, sq = -0.026 * gather + 0.022 * pulse(p, 0.19, 0.26, 0.4, 0.55) - 0.028 * (p > dn ? pulse(p, dn, dn + 0.04, dn + 0.05, 0.9) : 0); T.y += sq; T.x -= sq * 0.5; T.z -= sq * 0.5;
      nod(0.1 * gather - 0.16 * pulse(p, 0.17, 0.27, 0.32, 0.48) + 0.2 * pulse(p, 0.4, 0.6, 0.7, 0.78) - 0.09 * land * smooth((p - dn) * 20), 0.12 * gather - 0.1 * pulse(p, 0.17, 0.27, 0.32, 0.48) + 0.1 * pulse(p, 0.4, 0.6, 0.72, 0.82) + 0.13 * (p > dn ? pulse(p, dn, 0.79, 0.8, 0.9) : 0), 0.24 * gather - 0.3 * pulse(p, 0.2, 0.34, 0.5, 0.7) + 0.16 * (p > dn ? pulse(p, dn, 0.8, 0.82, 0.93) : 0));
      swing(-side * 0.35 * pulse(p, 0.03, 0.2, 0.7, 0.95));
      ears(0.7 * gather - 0.9 * pulse(p, 0.2, 0.3, 0.6, 0.75) + 0.5 * (p > dn ? pulse(p, dn, 0.78, 0.8, 0.92) : 0));
      mane(0.1 * gather + 0.4 * pulse(p, 0.42, 0.66, 0.73, 0.84) - 0.05 * land * smooth((p - dn) * 20), 0.35 * pulse(p, 0.22, 0.34, 0.45, 0.72)); flare(pulse(p, 0.02, 0.12, 0.7, 1));
      jaw(0.06 * pulse(p, 0.18, 0.28, 0.4, 0.6));
    },

    /** Rears with a scream, leaps, and comes down on the front rim like a pair of hooves. A second stamp seals it. */
    attack(p, { dx = 0, dz = 0 } = {}) {
      if (p <= 0) return; const d = hypot(dx, dz), hit = 0.5, a = span(p, 0.27, hit), yaw = clamp(near(rig.heading(dx, dz) - side * 0.5), -2.2, 2.2), rear = pulse(p, 0.02, 0.18, 0.26, 0.38), after = span(p, hit, 1);
      travel(dx, dz, a * a * (1.6 - 0.6 * a), min(1.5, 0.36 + d * 0.4) * (4 * a * (1 - a)) ** 0.8 + 0.1 * abs(sin(span(p, 0.62, 0.72) * PI)));
      turn('body', 0, yaw * pulse(p, 0.0, 0.2, 0.76, 0.96), 0);
      rock(dx, dz, key(p, [0, 0], [0.05, 0.05], [0.19, -0.5, easeOut], [0.27, -0.46], [0.36, -0.2], [0.45, 0.42], [hit, 0.34, easeIn], [0.55, 0, easeIn], [0.62, 0], [0.67, -0.13], [0.72, 0, easeIn]));
      nod(-0.2 * rear + 0.3 * pulse(p, 0.34, 0.46, 0.55, 0.68) - 0.06 * pulse(p, 0.7, 0.8, 0.86, 1), -0.16 * rear + 0.24 * pulse(p, 0.36, 0.47, 0.54, 0.66) - 0.08 * pulse(p, 0.7, 0.8, 0.86, 1), -0.24 * rear + 0.3 * pulse(p, 0.4, 0.49, 0.56, 0.7) + 0.08 * pulse(p, 0.7, 0.82, 0.86, 1));
      swing(-side * 0.5 * pulse(p, 0.03, 0.16, 0.7, 0.92) + 0.22 * sin(span(p, 0.73, 0.96) * PI * 4) * (1 - span(p, 0.73, 0.96)), 0.35 * sin(span(p, 0.73, 0.96) * PI * 4) * (1 - span(p, 0.73, 0.96)));
      jaw(0.34 * pulse(p, 0.05, 0.15, 0.27, 0.36) + 0.2 * pulse(p, 0.4, 0.47, 0.54, 0.64)); ears(pulse(p, 0.0, 0.1, 0.6, 0.85)); flare(pulse(p, 0, 0.1, 0.8, 1));
      mane(0.3 * pulse(p, 0.06, 0.16, 0.2, 0.32) + 0.5 * pulse(p, 0.34, 0.44, 0.49, 0.6) + 0.12 * sin(after * PI * 5) * (1 - after) * smooth(after * 8), 0.3 * pulse(p, 0.28, 0.38, 0.42, 0.52));
      const T = P.torso.scale, sq = 0.02 * rear - 0.028 * (p > hit ? pulse(p, hit, 0.54, 0.55, 0.66) : 0); T.y += sq; T.x -= sq * 0.5; T.z -= sq * 0.5;
    },

    /** Shies from the blow, staggers round the rim, then goes down on its side and lets out a last breath. */
    captured(p, { dx = 0, dz = 0 } = {}) { if (p <= 0) return; const way = dx ? Math.sign(dx) : side; shift('motion', 0, groundLift(p, way), 0); collapse(p, dx, dz, way); },

    /** Rears twice and whinnies, shakes the mane out, stamps, and bows its neck. */
    celebrate(p) {
      if (p <= 0 || p >= 1) return; const r1 = pulse(p, 0.05, 0.17, 0.22, 0.34), r2 = pulse(p, 0.33, 0.45, 0.52, 0.62, smooth), sh = span(p, 0.62, 0.82), shake = sin(sh * PI * 6) * sin(sh * PI), bow = pulse(p, 0.78, 0.87, 0.9, 1);
      rock(side * 0.5, 1, -0.26 * r1 - 0.42 * r2 + 0.05 * abs(sin(span(p, 0.66, 0.8) * PI * 2)));
      nod(-0.12 * (r1 + r2) + 0.1 * bow, -0.14 * (r1 + r2) + 0.12 * bow, -0.24 * (r1 + r2) + 0.2 * bow); swing(0.2 * sin(span(p, 0.36, 0.6) * PI * 4) * r2 + 0.2 * shake, 0.45 * shake);
      jaw(r1 * 0.12 + r2 * (0.26 + 0.08 * sin(p * 90))); ears(-0.7 * (r1 + bow) + 0.35 * r2); flare(max(r1, r2)); mane(0.35 * pulse(p, 0.1, 0.18, 0.2, 0.3) + 0.45 * pulse(p, 0.4, 0.47, 0.5, 0.6) + 0.3 * shake, 0.2 * (r1 + r2)); lids(0.8 * bow);
    },
  });
  return { ...piece, reset, setLod, get lod() { return rig.lod; }, dispose() { piece.dispose(); skeleton.dispose(); } };
}
