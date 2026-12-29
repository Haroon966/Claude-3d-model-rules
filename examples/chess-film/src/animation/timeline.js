// Timeline: turns a script of chess moves, gestures and camera shots into stateAt(t).
// stateAt is a pure function. The same t gives the same state whatever was asked before, so a scrub bar,
// a player and an exporter can all share it. States are plain numbers; stage.js puts them on the 3D objects.
//
// script = {
//   duration,                                            seconds
//   beats: [{ at, move: 'e2e4', max?, knock?: [x, z] }   a legal move. knock: where a captured piece lands, in squares
//           { at, act: 'celebrate', on: 'd1', to?: [x, z], max? }],   a gesture. on: the piece's starting square
//   focus: [{ at, point: [x, y, z] }],                   extra things for everyone to look at
//   shots: [{ at, from: view, to: view, follow?, ease? }],   view = { p: [x,y,z], look: [x,y,z], fov, aperture? }
//   captions: [{ at, until, text }],
// }
import { squareToWorld, COURT_YAW, HEIGHTS } from '../constants.js';
import { clamp, lerp, smooth, smoother, span, pulse, hash, wander } from '../math.js';
import { playGame, startingCast, toSquare } from './chess.js';

export const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** World displacement or offset into the space of a root turned by yaw. */
export const toRoot = (x, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return { dx: x * c - z * s, dz: x * s + z * c }; };
const worldOf = (name) => squareToWorld(...toSquare(name));

/** early: seconds a struck piece gives way before the attacker has arrived (a knight comes down on it from above). */
export const BLOW = { king: { early: 0 }, queen: { early: 0 }, bishop: { early: 0.05 }, knight: { early: 0.1 }, rook: { early: 0 }, pawn: { early: 0.04 } };
/** How far a target has ducked, s seconds after it gave way (negative: before). It flinches when the blow is on its way. */
export const braced = (s, dur) => smooth((s + 0.42) / 0.3) * (1 - smooth(s / (dur * 0.14)));

/** A struck piece breaks (src/animation/shatter.js). after: seconds from the blow until the pieces are cleared away. clear: how long that takes. */
export const BREAK = { after: 1.9, clear: 0.5 };
/** The state of a struck piece e seconds after the blow. pose: its state at the blow. push: world displacement. avoid: [[x, z]] of those left standing. stay: never cleared. */
export const shattered = (pose, e, dur, push, avoid, stay = false) => ({ ...pose, brace: 1, action: { name: 'captured', p: clamp(e / dur), ...toRoot(...push, pose.yaw) }, broken: { e, push, avoid: avoid.map(([x, z]) => [x, z, 0.37]), gone: stay ? 0 : span(e, BREAK.after, BREAK.after + BREAK.clear) } });

const LINGER = { king: 0.55, queen: 0.75, bishop: 0.85, knight: 0.6, rook: 0.35, pawn: 0.9 }; // how readily each type turns to look

/** Where a piece looks. Eases off for targets behind it, so nobody wrings their neck. */
export function gaze(target, x, z, yaw, amount) {
  const { dx, dz } = toRoot(target[0] - x, target[2] - z, yaw), turn = Math.abs(Math.atan2(dx, dz)), far = Math.hypot(dx, dz);
  return { target: [dx, target[1], dz], amount: amount * (1 - smooth((turn - 1.5) / 0.9)) * smooth(far / 0.6) };
}

// Dark pieces against a dark room: a low cool light from the window side picks out the Tide court. No shadow, so it costs little.
const BOARD_LIGHTS = { rim: { position: [-5, 4.4, 2.6], target: [0, 0.5, -3.2], angle: 0.5, power: 1.5 } };

/** A calm board: everyone at home, breathing, glancing about. Used by the board view. */
export function restState(cast, t) {
  const pieces = {};
  for (const [i, c] of cast.entries()) {
    const [x, , z] = squareToWorld(c.file, c.rank), yaw = COURT_YAW[c.court], own = t * 0.35 + hash(i, 5) * 9;
    const target = [x + wander(own, i * 7 + 1) * 3.4, 0.9 + wander(own, i * 7 + 2) * 0.3, z + Math.cos(yaw) * 3];
    pieces[c.id] = { x, z, yaw, visible: true, idle: t + i * 1.37, look: gaze(target, x, z, yaw, LINGER[c.type] * 0.6), action: null };
  }
  return { t, pieces, marks: [], camera: null, caption: '', lights: BOARD_LIGHTS };
}

/** timingOf(castMember) returns that piece's timing block, so each character keeps its own pace. */
export function createTimeline(script, timingOf) {
  const cast = startingCast(), at = new Map(cast.map((c) => [c.id, worldOf(c.id)])), actions = new Map(cast.map((c) => [c.id, []])), focus = [], marks = [];
  const beats = [...script.beats].sort((a, b) => a.at - b.at), game = playGame(beats.filter((b) => b.move).map((b) => b.move), cast);
  const put = (piece, name, start, dur, world, travels) => { const list = actions.get(piece.id), last = list.at(-1); if (last && last.end > start + 1e-6) throw new Error(`${piece.id}: ${name} at ${start} starts before ${last.name} ends at ${last.end.toFixed(2)}`); list.push({ name, start, dur, end: start + dur, world, travels, ...toRoot(...world, COURT_YAW[piece.court]) }); };
  let ply = 0;
  for (const b of beats) {
    if (b.move) {
      const { from, to, piece, captured } = game.plies[ply++], A = worldOf(from), B = worldOf(to), d = [B[0] - A[0], B[2] - A[2]], T = timingOf(piece), name = captured ? 'attack' : 'move';
      const dur = Math.min(captured ? T.attack : T.move(Math.hypot(...d)), b.max ?? 9); put(piece, name, b.at, dur, d, true); at.set(piece.id, B);
      focus.push({ at: b.at - 0.35, until: b.at + dur * 0.85, a: [A[0], HEIGHTS[piece.type] * 0.75, A[2]], b: [B[0], HEIGHTS[piece.type] * 0.75, B[2]], leap: piece.type === 'knight' ? [b.at + dur * 0.2, b.at + dur * 0.74] : null });
      marks.push({ square: from, style: 'from', on: b.at - 0.3, off: b.at + dur + 0.2 }, { square: to, style: captured ? 'capture' : 'move', on: b.at - 0.15, off: b.at + dur + 0.2 });
      if (captured) { put(captured, 'captured', b.at + dur * T.attackHit - BLOW[piece.type].early, Math.min(timingOf(captured).captured, 3), b.knock ?? [Math.sign(d[0]) * 0.9, Math.sign(d[1]) * 0.9], true); actions.get(captured.id).at(-1).struckBy = piece.type; }
    } else {
      const piece = cast.find((c) => c.id === b.on), T = timingOf(piece)[b.act]; if (!(T > 0)) throw new Error(`unknown gesture ${b.act}`);
      put(piece, b.act, b.at, Math.min(T, b.max ?? 9), b.to ?? [0, 0], false);
    }
  }
  for (const f of script.focus ?? []) focus.push({ at: f.at, until: f.at + 0.01, a: f.point, b: f.point });
  focus.sort((a, b) => a.at - b.at);
  const fallen = (list) => list.some((a) => a.name === 'captured');

  /** How far a leaping knight has taken everyone's eyes off the board. */
  const leapAt = (t) => focus.reduce((h, f) => Math.max(h, f.leap ? 1.7 * Math.sin(Math.PI * span(t, ...f.leap)) : 0), 0);

  /** The point of interest at t. Glides from one to the next. */
  function focusAt(t) {
    let p = [0, 0.8, 0];
    for (const f of focus) { if (t <= f.at) break; const w = lerp3(f.a, f.b, smoother(span(t, f.at + 0.35, f.until))); p = lerp3(p, w, smooth(span(t, f.at, f.at + 0.45))); }
    return [p[0], p[1] + leapAt(t), p[2]];
  }

  /** Where everyone else stands once the move of time t is done. */
  const standing = (id, t) => cast.filter((c) => c.id !== id && !actions.get(c.id).some((a) => a.struckBy && a.start < t)).map((c) => actions.get(c.id).reduce(([x, z], a) => (a.travels && a.start <= t ? [x + a.world[0], z + a.world[1]] : [x, z]), [worldOf(c.id)[0], worldOf(c.id)[2]]));

  function pieceAt(c, i, t) {
    const hit = actions.get(c.id).find((a) => a.struckBy); if (hit && t > hit.start) return shattered(pieceAt(c, i, hit.start), t - hit.start, hit.dur, hit.world, standing(c.id, hit.start));
    const yaw = COURT_YAW[c.court], home = worldOf(c.id), list = actions.get(c.id); let x = home[0], z = home[2], action = null, busy = 0;
    for (const a of list) {
      busy = Math.max(busy, a.name === 'captured' ? smooth(span(t, a.start - 0.1, a.start + 0.15)) : pulse(t, a.start - 0.4, a.start, a.end, a.end + 0.5));
      if (t <= a.start) continue;
      const p = clamp((t - a.start) / a.dur);
      if (p < 1 || a.name === 'captured') action = { name: a.name, p, dx: a.dx, dz: a.dz };
      else if (a.travels) { x += a.world[0]; z += a.world[1]; }
    }
    const target = focusAt(t - 0.08 - 0.3 * hash(i, 11)), out = action?.name === 'captured';
    const blow = list.find((a) => a.struckBy), brace = blow ? braced(t - blow.start, blow.dur) : 0;
    return { x, z, yaw, visible: true, fragile: !!blow && t > blow.start - 1.15, brace, idle: out ? action.p < 0.05 ? t + i * 1.37 : null : t + i * 1.37, look: gaze(target, x, z, yaw, LINGER[c.type] * (0.75 + 0.25 * hash(i, 12)) * (1 - busy)), action };
  }

  function cameraAt(t) {
    let s = script.shots[0], end = script.duration;
    for (const [i, q] of script.shots.entries()) if (t >= q.at || i === 0) { s = q; end = script.shots[i + 1]?.at ?? script.duration; }
    const e = (s.ease ?? smooth)(span(t, s.at, end)), a = s.from, b = { ...s.from, ...s.to };
    let look = lerp3(a.look, b.look, e);
    if (s.follow) { const f = focusAt(t); look = lerp3(look, [f[0], look[1], f[2]], s.follow); }
    look = [look[0], look[1] + leapAt(t) * 0.45, look[2]];
    const position = lerp3(a.p, b.p, e), dist = Math.hypot(position[0] - look[0], position[1] - look[1], position[2] - look[2]);
    return { position, target: look, fov: lerp(a.fov, b.fov, e), aperture: lerp(a.aperture ?? 0.012, b.aperture ?? a.aperture ?? 0.012, e), focus: dist };
  }

  function stateAt(time) {
    const t = clamp(time, 0, script.duration), pieces = {};
    cast.forEach((c, i) => { pieces[c.id] = pieceAt(c, i, t); });
    return {
      t, pieces, camera: cameraAt(t),
      marks: marks.map((m) => ({ square: m.square, style: m.style, amount: 0.65 * pulse(t, m.on, m.on + 0.25, m.off, m.off + 0.4) })).filter((m) => m.amount > 0),
      caption: script.captions.find((c) => t >= c.at && t < c.until)?.text ?? '',
    };
  }
  return { duration: script.duration, stateAt, cast, game, actions, shots: script.shots.map((s) => s.at), isDown: (id) => fallen(actions.get(id)) };
}
