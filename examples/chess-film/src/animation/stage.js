// Puts a timeline state on the 3D objects. Holds no memory that could change a picture: apply(state) resets
// every piece first, so drawing is a function of the state alone (once ready() has resolved).
import * as THREE from 'three';
import { HEIGHTS, QUALITY } from '../constants.js';
import { clamp, smooth } from '../math.js';
import { toSquare } from './chess.js';
import { createShatter } from './shatter.js';

const REFERENCE_ASPECT = 1.6;
/** Lens for a screen shape. Narrow screens get a wider lens so that a shot keeps its subject and some of the width. */
export function fitFov(fov, aspect) {
  const k = aspect < REFERENCE_ASPECT ? (REFERENCE_ASPECT / aspect) ** 0.55 : 1;
  return clamp(Math.atan(Math.tan(fov * Math.PI / 360) * k) * 360 / Math.PI, 5, 75);
}

/** members: [{ id, type, court, piece }]. board and env may be null when a module failed to load. */
export function createStage({ scene, camera, members, board, env, quality }) {
  const byId = new Map(members.map((m) => [m.id, m])), Q = QUALITY[quality], waiting = new Set(), reported = new Set();
  const Qn = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3();
  // The film's own fill and rim lamps. Off, and free, everywhere else. The fill casts a shadow, so figures it lights stand on the
  // board; phones keep to one shadow and rely on the contact shade. The map is fitted to the lit circle.
  const lamp = (color) => { const l = new THREE.SpotLight(color, 0, 0, 0.2, 0.6, 0); l.visible = false; scene.add(l, l.target); return l; }, lamps = { fill: lamp(0xffeedb), rim: lamp(0xe4ebf6) }, own = { fill: lamps.fill.color.clone(), rim: lamps.rim.color.clone() };
  if (quality !== 'low') { const f = lamps.fill, s = f.shadow; f.castShadow = true; Object.assign(s.camera, { near: 3, far: 15 }); s.mapSize.setScalar(1024); s.bias = -0.0008; s.normalBias = 0.012; s.radius = 5; }
  const light = (set) => { for (const [k, l] of Object.entries(lamps)) { const s = set?.[k]; l.visible = !!s; if (!s) continue; l.position.set(...s.position); l.target.position.set(...s.target); l.target.updateMatrixWorld(); l.angle = s.angle; l.intensity = s.power; if (s.color) l.color.setRGB(...s.color); else l.color.copy(own[k]); if (l.castShadow) l.shadow.camera.updateProjectionMatrix(); } };
  const enter = (m, i) => { scene.add(m.piece.root); m.level = Q.boardLod; m.seed = i; m.broken = null; }; members.forEach(enter);
  const pieces = (m) => { if (!m.broken) { m.broken = createShatter({ type: m.type, court: m.court, quality, seed: m.seed, piece: m.piece }); scene.add(m.broken.group); } return m.broken; };

  function pose(m, s) {
    const { piece } = m, { root } = piece; root.visible = s.visible; m.broken?.hide(); if (!s.visible) return;
    if (s.brace > 0.001 || (s.fragile && !m.loading)) { pieces(m).ready(); root.updateMatrixWorld(true); piece.reset(); } // cut it well before the blow, so the blow itself does not wait
    root.position.set(s.x, 0, s.z); root.rotation.set(0, s.yaw, 0); piece.reset();
    try {
      if (s.idle !== null) piece.idle(s.idle);
      if (s.look?.amount > 0.001) piece.lookAt(s.look.target, s.look.amount);
      if (s.brace > 0.001) piece.brace?.(s.brace);
      const a = s.broken ? null : s.action; if (a?.name === 'celebrate') piece.celebrate(a.p); else if (a) piece[a.name](a.p, a.lift === undefined ? { dx: a.dx, dz: a.dz } : { dx: a.dx, dz: a.dz, lift: a.lift });
    } catch (e) { const k = `${m.type} ${s.action?.name ?? 'idle'}`; if (!reported.has(k)) { reported.add(k); console.error(`${k}: ${e.message}`); } }
  }

  /** Detail level from the state alone: the pieces a shot is about, and any others that are large on screen, get the hero sculpt.
   *  full: for stills and export, where a slow frame does not matter. */
  function chooseDetail(state, full = false) {
    const cast_ = state.leads ?? [], cap = full ? 32 : quality === 'low' ? 4 : 6, least = full ? 0.1 : 0.3;
    const tan = Math.tan(camera.fov * Math.PI / 360), P = camera.position; camera.updateMatrixWorld();
    const near = members.filter((m) => state.pieces[m.id]?.visible).map((m) => {
      const s = state.pieces[m.id], h = HEIGHTS[m.type]; V.set(s.x, h / 2, s.z); const d = V.distanceTo(P); V.project(camera);
      return { m, size: Math.abs(V.x) < 1.25 && Math.abs(V.y) < 1.4 && V.z < 1 ? h / (2 * d * tan) : 0 };
    }).map((q) => (cast_.includes(q.m.id) ? { ...q, size: q.size + 1 } : q)).filter((q) => q.size > least).sort((a, b) => b.size - a.size).slice(0, cap), heroes = new Set(near.map((q) => q.m));
    for (const m of members) {
      const l = m.id === state.close ? 0 : heroes.has(m) ? Q.heroLod : Q.boardLod; // the one on show in the character view is always the full sculpt
      if (m.level === l) continue; m.level = l; m.loading = (m.loading ?? 0) + 1;
      const w = Promise.resolve(m.piece.setLod(l)).catch((e) => console.error(`${m.id}: ${e.message}`)).finally(() => { m.loading--; waiting.delete(w); }); waiting.add(w);
    }
  }

  function apply(state, { aspect = camera.aspect, full = false } = {}) {
    if (state.camera) { const c = state.camera; camera.aspect = aspect; camera.fov = c.fitted ? c.fov : fitFov(c.fov, aspect); camera.position.set(...c.position); camera.lookAt(...c.target); if (c.roll) camera.rotateZ(c.roll); camera.updateProjectionMatrix(); }
    const contacts = [];
    for (const m of members) {
      const s = state.pieces[m.id]; if (!s) { m.piece.root.visible = false; m.broken?.hide(); } else pose(m, s);
      if (s?.visible && s.broken) { m.piece.root.updateMatrixWorld(true); contacts.push(...pieces(m).draw(s.broken)); m.piece.root.visible = false; }
      if (!m.piece.root.visible) continue; // shade where the base meets the board, and where a tipped or fallen body touches it
      m.piece.root.updateMatrixWorld(true); (m.piece.pivots?.motion ?? m.piece.root).matrixWorld.decompose(V, Qn, S); UP.set(0, 1, 0).applyQuaternion(Qn);
      const stand = smooth((UP.y - 0.94) / 0.06), lie = 1 - smooth(UP.y / 0.35), h = HEIGHTS[m.type]; if (stand > 0) contacts.push([V.x, V.z, V.y, 0.355, stand]);
      if (stand < 1) { // tipped: it stands on the edge of its base
        const l = Math.hypot(UP.x, UP.z) || 1, ux = UP.x / l, uz = UP.z / l, a = Math.atan2(ux, uz), edge = 0.33 * UP.y, free = Math.max(0, V.y - 0.34 * l);
        contacts.push([V.x + ux * edge, V.z + uz * edge, free, 0.25, 1 - stand, a, 0.55]);
        if (lie > 0) for (const [k, r, q, s] of [[0.36, 0.3, 0.62, 1.7], [0.62, 0.22, 0.6, 1.4], [0.86, 0.17, 0.95, 1.4]]) contacts.push([V.x + UP.x * h * k, V.z + UP.z * h * k, free, r, q * lie, a, s]);
      }
    }
    if (board) { board.setContacts?.(contacts); board.clearHighlights(); for (const k of state.marks) board.highlight(...toSquare(k.square), k.amount, k.style); }
    light(state.lights); env?.update?.(state.t); chooseDetail(state, full);
  }
  return {
    /** A piece that joins later: a promoted queen. */
    add(m) { enter(m, members.length); m.piece.root.visible = false; members.push(m); byId.set(m.id, m); },
    apply, chooseDetail, byId, members, light,
    get busy() { return waiting.size > 0; },
    /** Load the hero sculpt of each type once, so that cuts to a close-up do not wait for a file. */
    async preload() {
      if (Q.heroLod === Q.boardLod) return; const seen = new Set();
      for (const m of members) { const k = m.court + m.type; if (seen.has(k)) continue; seen.add(k); const w = m.piece.setLod(Q.heroLod).then(() => m.piece.setLod(m.level)).catch((e) => console.error(`${m.id}: ${e.message}`)).finally(() => waiting.delete(w)); waiting.add(w); await w; }
    },
    /** Resolves when every detail level asked for so far is in place. */
    async ready() { while (waiting.size) await Promise.all(waiting); },
  };
}
