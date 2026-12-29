// Camera placement for the free views: named viewpoints, fitting a subject to the window, and glides between views.
import * as THREE from 'three';
import { smoother, smooth, clamp, lerp } from '../math.js';

const RAD = Math.PI / 180;
// az: 0 looks from the Hearth side, 180 from the Tide side. el: degrees above the board.
// The first view looks across the board from the lamp side, with the harbour window behind it and both courts in profile.
// The Tide side view looks from a corner because a candle and a quill stand behind that court.
const VIEWS = {
  whole: { az: 70, el: 20, at: -0.7, crop: 0.88, tall: { az: 58, el: 40, crop: 1.05 } }, hearth: { az: 0, el: 24, tall: { el: 42 } }, tide: { az: 152, el: 34, tall: { az: 168, el: 50 } },
  above: { az: 0, el: 86 }, table: { az: 90, el: 9, at: -1.2, crop: 0.8, tall: { az: 90, el: 16, crop: 0.92 } },
};
const field = (half, height) => { const p = []; for (const x of [-half, half]) for (const z of [-half, half]) for (const y of [-0.2, height]) p.push(new THREE.Vector3(x, y, z)); return p; };

/** Position that shows every point from a direction, filling the window. */
export function fit(points, target, az, el, fov, aspect, margin = 1.08) {
  const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)), right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = d.clone().cross(right), tv = Math.tan(fov * RAD / 2) / margin, th = tv * aspect, q = new THREE.Vector3();
  let dist = 0; for (const p of points) { q.copy(p).sub(target); dist = Math.max(dist, Math.abs(q.dot(right)) / th + q.dot(d), Math.abs(q.dot(up)) / tv + q.dot(d)); }
  return target.clone().addScaledVector(d, dist);
}

export function boardView(name, aspect) {
  const tall = aspect < 1, v = { crop: 1, ...VIEWS[name], ...(tall ? VIEWS[name].tall : null) }, fov = tall ? 48 : 32, target = new THREE.Vector3(v.at ?? 0, name === 'table' ? 0.75 : name === 'above' ? 0 : 0.25, 0);
  const position = fit(field(tall ? 4.25 : 4.7, 0.9), target, v.az * RAD, v.el * RAD, fov, aspect); if (v.crop !== 1) position.sub(target).multiplyScalar(v.crop).add(target);
  return { position, target, fov };
}

const FRONT = 26 * RAD, corners = (x, z, h) => { const p = []; for (const a of [-0.4, 0.4]) for (const b of [-0.4, 0.4]) for (const y of [0, h]) p.push(new THREE.Vector3(x + a, y, z + b)); return p; };

/** A three-quarter portrait of one character standing at (x, z), facing yaw. avoid: a direction where something blocks the view. */
export function characterView(height, x, z, yaw, aspect, avoid = null) {
  const target = new THREE.Vector3(x, height * 0.5, z), off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const az = avoid === null || off(yaw + FRONT, avoid) > 1.05 ? yaw + FRONT : [avoid - 1.1, avoid + 1.1].sort((a, b) => off(a, yaw) - off(b, yaw))[0];
  return { position: fit(corners(x, z, height), target, az, 9 * RAD, 26, aspect, aspect < 1 ? 1.12 : 1.16), target, fov: 26 };
}

/** Wide enough for a step from one square to another, seen across the line of travel, from the character's front.
 *  headroom: height of a jump. landing: where a struck piece comes to rest. */
export function actionView(height, [x, z], [x2, z2], yaw, aspect, headroom = 0, landing = null) {
  const along = x2 === x && z2 === z ? yaw + Math.PI / 2 : Math.atan2(x2 - x, z2 - z), off = (a) => Math.abs(Math.atan2(Math.sin(a - yaw - FRONT), Math.cos(a - yaw - FRONT))), az = [along - 1.15, along + 1.15].sort((a, b) => off(a) - off(b))[0], target = new THREE.Vector3((x + x2) / 2, height * 0.46 + headroom * 0.4, (z + z2) / 2), points = [...corners(x, z, height), ...corners(x2, z2, height)];
  if (headroom) points.push(...corners((x + x2) / 2, (z + z2) / 2, height + headroom)); if (landing) { target.x = (x + landing[0]) / 2; target.z = (z + landing[1]) / 2; points.push(...corners(...landing, 0.6)); }
  return { position: fit(points, target, az, 14 * RAD, 30, aspect, 1.12), target, fov: 30 };
}

/** Pure glide between two views around their targets. */
export function glide(a, b) {
  const A = new THREE.Spherical().setFromVector3(a.position.clone().sub(a.target)), B = new THREE.Spherical().setFromVector3(b.position.clone().sub(b.target)); let turn = B.theta - A.theta; turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
  return (p) => { const e = smoother(p), target = a.target.clone().lerp(b.target, e), s = new THREE.Spherical(Math.exp(lerp(Math.log(A.radius), Math.log(B.radius), e)), lerp(A.phi, B.phi, e), A.theta + turn * e).makeSafe(); return { position: new THREE.Vector3().setFromSpherical(s).add(target), target, fov: lerp(a.fov, b.fov, e) }; };
}

/** The film camera of a game: sees a move from start to end with as little as possible in the way.
 *  others: [[x, z, height]] pieces standing about. was: position of the camera now, so that it does not swing round without need. */
export function movieView({ height, from, to, landing = null, headroom = 0, yaw, aspect, others, was }) {
  const points = [...corners(...from, height), ...corners(...to, height)], target = new THREE.Vector3((from[0] + to[0]) / 2, height * 0.45 + headroom * 0.3, (from[1] + to[1]) / 2), off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) / Math.PI, now = Math.atan2(was.x - target.x, was.z - target.z), found = [];
  if (landing) { points.push(...corners(...landing, 0.5)); target.x = (target.x * 2 + landing[0]) / 3; target.z = (target.z * 2 + landing[1]) / 3; } if (headroom) points.push(...corners(target.x, target.z, height + headroom));
  const see = [[...to, 0.85, 2], [...to, 0.35, 2], [...from, 0.8, 1], [target.x, target.z, 0.6, 1]];
  for (let k = 0; k < 20; k++) for (const el of [12, 20, 30, 42]) {
    const az = k * Math.PI / 10, p = fit(points, target, az, el * RAD, 30, aspect, 1.12); let cost = el / 30 + off(az, yaw) * 0.9 + off(az, now) * 0.8; if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 4.7 && p.y < 2.6) cost += 3; // the table is full of things
    for (const [x, z, share, weight] of see) for (const [ox, oz, oh] of others) { const dx = x - p.x, dz = z - p.z, q = ((ox - p.x) * dx + (oz - p.z) * dz) / (dx * dx + dz * dz); if (q > 0 && q < 0.96 && Math.hypot(p.x + dx * q - ox, p.z + dz * q - oz) < 0.34 && p.y + (height * share - p.y) * q < oh) cost += weight * 0.8; }
    for (const [ox, oz, oh] of others) if (Math.hypot(ox - p.x, oz - p.z) < 0.8 && p.y < oh + 0.3) cost += 4; // not inside anyone
    found.push({ cost, position: p, target, fov: 30 });
  }
  return found.sort((a, b) => a.cost - b.cost); // the best first
}
/** Raises a camera over the heads of those near it, and over the things on the table round the board. others: [[x, z, height]]. */
export function lift(position, others) {
  let floor = 0.4; for (const [x, z, h] of others) floor = Math.max(floor, (h + 0.35) * (1 - smooth((Math.hypot(x - position.x, z - position.z) - 0.45) / 0.7)));
  floor = Math.max(floor, 2.3 * smooth((Math.max(Math.abs(position.x), Math.abs(position.z)) - 4.2) / 0.9)); if (position.y < floor) position.y = floor; return position;
}
// How the film camera travels in one move. az, el in radians and size are offsets to the calm view chosen by movieView, from the start to the arrival.
const STYLES = {
  sweep: { az: [-0.95, 0.1], el: [0.12, -0.02], size: [1.15, 0.8] }, // a wide arc round the figure
  crane: { az: [-0.35, 0.05], el: [0.75, -0.03], size: [1.55, 0.82] }, // from high above down to its eyes
  push: { az: [0.4, -0.08], el: [-0.12, -0.08], size: [1.3, 0.66] }, // low, straight in
  chase: { az: [0.85, 0.05], el: [-0.05, 0], size: [0.72, 0.9], follow: 1 }, // close behind it all the way
};
const HABIT = { king: ['crane', 'push'], queen: ['sweep', 'chase'], bishop: ['chase', 'sweep'], knight: ['sweep', 'crane'], rook: ['push', 'chase'], pawn: ['push', 'sweep', 'crane'] };

/** One move as a film shot. view: from movieView. times: from play.perform. others: [[x, z, height]]. Returns at(t) -> { position, target, fov, roll }, a pure function. */
export function filmShot({ view, from, to, height, type, ply, times, others, king = null, fall = [0, 0], style = ply, side = 1 }) {
  const habit = HABIT[type], W = STYLES[habit[style % habit.length]], base = new THREE.Spherical().setFromVector3(view.position.clone().sub(view.target)), { start, arrive, hit, mate } = times;
  return (t) => {
    const go = clamp((t - start + 0.5) / (arrive - start + 0.5)), e = smoother(go), walk = smooth((t - start) / (arrive - start)), late = Math.max(0, t - arrive), mix = (a) => lerp(a[0], a[1], e);
    // It looks at the figure on its way, a little ahead of the middle of the move.
    const own = new THREE.Vector3(lerp(from[0], to[0], walk), height * 0.55, lerp(from[1], to[1], walk)), target = view.target.clone().lerp(own, W.follow ? 0.9 : 0.35 + 0.45 * e); if (type === 'knight') target.y += 0.75 * Math.sin(Math.PI * clamp((t - start) / (arrive - start))); // up with the leap
   
    let az = base.theta + side * mix(W.az) + side * 0.09 * late, el = Math.PI / 2 - base.phi + mix(W.el), size = base.radius * mix(W.size) * (1 - 0.03 * Math.min(late, 2)), fov = view.fov, roll = 0; const shake = new THREE.Vector3();
    if (hit !== null) { // in close before the blow, a jolt with it, then back and round with the flying pieces
      const near = smooth((t - hit + 0.9) / 0.85), after = Math.max(0, t - hit), back = after ? 1 - Math.exp(-after * 3.2) : 0; size *= lerp(1, 0.86, near) * (1 + 0.42 * back); el = lerp(el, Math.min(el, 0.24), near * 0.7) + 0.16 * back; az += side * 0.42 * back; roll = side * 0.07 * near * (1 - back); fov -= 3 * near * (1 - back);
      if (after) { const k = 0.075 * Math.exp(-after * 6.5); shake.set(Math.sin(after * 71), Math.sin(after * 89 + 1), Math.sin(after * 63 + 2)).multiplyScalar(k); }
    }
    if (mate && king) { const k = smoother((t - mate.at + 0.5) / 1.4); const down = smooth((t - mate.at) / 2.5); target.lerp(new THREE.Vector3(king[0] + fall[0] * 1.05 * down, lerp(1.1, 0.5, down), king[1] + fall[1] * 1.05 * down), k); size = lerp(size, 4.6 - 0.25 * Math.min(4, Math.max(0, t - mate.at)), k); el = lerp(el, 0.5, k); az += side * 0.16 * Math.max(0, t - mate.at); }
    const position = new THREE.Vector3().setFromSphericalCoords(size, Math.PI / 2 - clamp(el, 0.1, 1.35), az).add(target); lift(position, others);
    return { position: position.add(shake), target: target.addScaledVector(shake, 0.5), fov, roll };
  };
}

/** The best way to film a move: tries the good views with each style and direction, and keeps the one in which the figures stay in sight. */
export function bestShot(o, views) {
  const { from, to, height, times, others, king } = o, { start, arrive, mate } = times, beats = [[start, 1], [(start + arrive) / 2, 1], [arrive - 0.15, 2], [arrive + 0.15, 2], [arrive + 0.8, 1.5], ...(mate ? [[mate.at + 0.8, 2], [mate.at + 2.4, 2]] : [])]; let best = null, least = Infinity;
  for (const [n, view] of views.slice(0, 16).entries()) for (const style of [0, 1]) for (const side of [1, -1]) {
    const at = filmShot({ ...o, view, side, style: o.ply + style }); let cost = view.cost * 0.5 + n * 0.03 + style * 0.35; // a change of style is better than a bad picture
    for (const [t, weight] of beats) {
      const { position: p } = at(t), ending = mate && t > mate.at, w = smooth((t - start) / (arrive - start)), spot = ending ? king : [lerp(from[0], to[0], w), lerp(from[1], to[1], w)], tall = ending ? 1.2 : height, far = Math.max(Math.abs(p.x), Math.abs(p.z)); if (far > 4.7) cost += weight * (p.y < 2.2 ? 1.5 : 0.25);
      for (const [ox, oz, oh] of others) { if (ending && Math.hypot(ox - spot[0], oz - spot[1]) < 0.1) continue; for (const share of [0.3, 0.8]) { const dx = spot[0] - p.x, dz = spot[1] - p.z, q = ((ox - p.x) * dx + (oz - p.z) * dz) / (dx * dx + dz * dz || 1); if (q > 0 && q < 0.95 && Math.hypot(p.x + dx * q - ox, p.z + dz * q - oz) < 0.36 && p.y + (tall * share - p.y) * q < oh) cost += weight * 0.6; } }
    }
    if (cost < least) { least = cost; best = at; }
  }
  return best;
}
