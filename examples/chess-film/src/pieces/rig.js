// Shared base for every piece: loads the sculpt, builds the pivot tree, handles LOD, gives pose helpers.
import * as THREE from 'three';
import { loadVcm } from '../lib/sculpt-loader.js';
import { courtMaterials } from '../materials.js';
import { QUALITY, HEIGHTS } from '../constants.js';
import { clamp, smoother } from '../math.js';

const ASSETS = new URL('../../assets/', import.meta.url).href;

/**
 * sculpt: 'king/king-hearth' (path under assets, without .lodN.vcm), or null for a rig built only from geometry.
 * pivots: extra pivots or, without a sculpt, all of them: { head: { at: [0,1.4,0], parent: 'body' } }. Piece space.
 * materialFor: (role, partName) => material, to override the court's default for a part.
 */
export async function createRig({ type, court = 'hearth', variant = 0, quality = 'high', lod, sculpt = null, pivots = {}, materialFor }) {
  const mats = courtMaterials(court, { quality, variant }), root = new THREE.Group(); root.name = `${court}-${type}-${variant}`;
  const url = (l) => `${ASSETS}${sculpt}.lod${l}.vcm`; let level = lod ?? QUALITY[quality].boardLod;
  const file = sculpt ? await loadVcm(url(level)) : null, table = { motion: { at: [0, 0, 0], parent: null }, body: { at: [0, 0, 0], parent: 'motion' } };
  for (const src of [file?.header.pivots ?? {}, pivots]) for (const [k, v] of Object.entries(src)) table[k] = { at: v.at ?? v, parent: v.parent ?? (k === 'body' ? 'motion' : 'body') };
  const P = {}, rest = new Map(), meshes = {}, extras = [];
  for (const k of Object.keys(table)) { P[k] = new THREE.Group(); P[k].name = k; }
  for (const [k, { at, parent }] of Object.entries(table)) { if (parent && !P[parent]) throw new Error(`${type}: pivot ${k} has unknown parent ${parent}`); const o = parent ? table[parent].at : [0, 0, 0]; (parent ? P[parent] : root).add(P[k]); P[k].position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]); }
  const place = (m, pivot) => { m.castShadow = m.receiveShadow = true; P[pivot].add(m); return m; };
  if (file) for (const r of file.header.parts) { const m = new THREE.Mesh(file.geometries[r.name], materialFor?.(r.material, r.name) ?? mats.get(r.material)); m.name = r.name; meshes[r.name] = place(m, r.pivot); }
  const keep = () => { for (const p of Object.values(P)) rest.set(p, { p: p.position.clone(), r: p.rotation.clone(), s: p.scale.clone() }); }; keep();
  const tmp = new THREE.Vector3();

  const rig = {
    type, court, variant, quality, root, pivots: P, meshes, mats, anchors: file?.header.anchors ?? {}, height: HEIGHTS[type], get lod() { return level; },
    /** Add a runtime mesh. geometry is in pivot space: one BufferGeometry, or [lod0, lod1, lod2]. material: role name or material. */
    addMesh(name, geometry, mat, pivot = 'body') {
      const g = Array.isArray(geometry) ? geometry : [geometry], m = new THREE.Mesh(g[Math.min(level, g.length - 1)], typeof mat === 'string' ? mats.get(mat) : mat);
      m.name = name; meshes[name] = place(m, pivot); extras.push({ m, g }); return m;
    },
    /** Swap detail level. Resolves when the geometry is in place, so an export can await it. */
    async setLod(l) {
      l = clamp(Math.round(l), 0, 2); level = l;
      for (const { m, g } of extras) m.geometry = g[Math.min(l, g.length - 1)];
      if (sculpt) { const f = await loadVcm(url(l)); if (level === l) for (const r of f.header.parts) meshes[r.name].geometry = f.geometries[r.name]; }
    },
    /** Back to the sculpted rest pose. Call before layering poses for a frame. */
    reset() { for (const [o, s] of rest) { o.position.copy(s.p); o.rotation.copy(s.r); o.scale.copy(s.s); } },
    /** Additive helpers: they add to whatever is already on the pivot this frame. */
    turn(name, x = 0, y = 0, z = 0) { const r = P[name].rotation; r.set(r.x + x, r.y + y, r.z + z); },
    shift(name, x = 0, y = 0, z = 0) { const p = P[name].position; p.set(p.x + x, p.y + y, p.z + z); },
    /** Carry the whole piece along a move, in root space. */
    travel(dx, dz, e, lift = 0) { rig.shift('motion', dx * e, lift, dz * e); },
    /** Lean the whole piece towards a root-space direction, about its base. */
    lean(dx, dz, angle) { const l = Math.hypot(dx, dz) || 1; rig.turn('motion', (dz / l) * angle, 0, (-dx / l) * angle); },
    /** Turn a pivot towards a root-space point. Assumes the pivot's rest pose faces +z. */
    aim(name, target, amount = 1, { yaw = 1.1, pitch = 0.5 } = {}) {
      const at = table[name].at; tmp.set(target[0] - at[0], target[1] - at[1], target[2] - at[2]);
      rig.turn(name, clamp(-Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)), -pitch, pitch) * amount, clamp(Math.atan2(tmp.x, tmp.z), -yaw, yaw) * amount, 0);
    },
    /** Yaw from +z to a root-space direction. */
    heading: (dx, dz) => (dx || dz ? Math.atan2(dx, dz) : 0),
    triangles() { let n = 0; root.traverse((o) => { if (o.isMesh) n += (o.geometry.index ?? o.geometry.attributes.position).count / 3; }); return n; },
    dispose() { root.removeFromParent(); for (const { g } of extras) g.forEach((q) => q.dispose()); },
  };
  return rig;
}

/** Timing defaults in seconds. A piece overrides what suits its character. */
export const DEFAULT_TIMING = { move: (distance) => 0.7 + 0.18 * distance, attack: 1.4, attackHit: 0.55, captured: 1.5, celebrate: 2.2 };

/**
 * Turn a rig and pose functions into the public piece object. Every pose is additive on the current state and
 * must be a pure function of its arguments. Poses you leave out get a plain, safe default.
 */
export function definePiece(rig, { timing = {}, ...poses } = {}) {
  const base = {
    idle() {}, celebrate() {},
    lookAt(target, amount = 1) { if (rig.pivots.head) rig.aim('head', target, amount); },
    move(p, { dx = 0, dz = 0 } = {}) { rig.travel(dx, dz, smoother(p)); },
    attack(p, { dx = 0, dz = 0 } = {}) { rig.travel(dx, dz, smoother(p)); },
    captured(p, { dx = 0, dz = 0 } = {}) { const a = smoother(p) * 1.4; rig.travel(dx, dz, smoother(p), 0.345 * Math.sin(a)); rig.lean(dx || 0.01, dz, a); },
  };
  const { type, court, variant, root, pivots, meshes, height, setLod, reset, triangles, dispose } = rig;
  return { type, court, variant, root, pivots, meshes, height, setLod, reset, triangles, dispose, timing: { ...DEFAULT_TIMING, ...timing }, ...base, ...poses, get lod() { return rig.lod; } };
}
