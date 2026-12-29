// The main film: six chapters, one per piece, and in each chapter all six actions, played by both courts.
// Plain data and pure functions, no Three.js. stateAt(t, aspect) depends on nothing but its arguments.
//
// Every shot is staged in its own square grid: u to the right of the picture, v towards the camera, in board
// squares with centres at half numbers. turn (0..3, quarter turns) lays that grid on the board. The camera is
// given as a direction; its distance is solved so that everything in the shot stays inside the picture.
import { HEIGHTS, PIECES } from '../constants.js';
import { clamp, lerp, smooth, span, pulse, key, hash } from '../math.js';
import { startingCast } from './chess.js';
import { restState, toRoot, gaze, BLOW, shattered, braced } from './timeline.js';

const RAD = Math.PI / 180, SHAPE = 16 / 9;
export const ACTIONS = [
  { id: 'idle', label: 'Idle' }, { id: 'look', label: 'Look' }, { id: 'move', label: 'Move' },
  { id: 'attack', label: 'Attack' }, { id: 'captured', label: 'Fall' }, { id: 'celebrate', label: 'Cheer' },
];
const NAME = { king: 'King', queen: 'Queen', bishop: 'Bishop', knight: 'Knight', rook: 'Rook', pawn: 'Pawn' };
/** Starting squares of the two leads of each chapter, and of the pawns they strike. */
const LEAD = { king: ['e1', 'e8'], queen: ['d1', 'd8'], bishop: ['c1', 'c8'], knight: ['b1', 'b8'], rook: ['a1', 'a8'], pawn: ['a2', 'a7'] };
const VICTIM = ['d7', 'd2'];

const SOLO = new Set(['look', 'attack']); // shown one court at a time
const LEAD_IN = 0.22, STAGGER = 0.18, TAIL = 0.3, IDLE = 1.8, LOOK = 1.95, DOWN = 0.35, RISE = 0.75, OPENING = 5.2, ENDING = 5.8, PARADE = 4.6;

// ---------- staging. at: [u, v] of the Hearth piece, then the Tide piece. by: how far each one travels (in an attack, both the same, from start).
// az, el: where the camera stands, degrees from the v axis and above the board, from -> to. head: extra height in frame.
// leap: height of a jump, followed by the camera. push: how far a struck pawn is thrown.
// Look is a head and shoulders portrait of each court in turn: face is the share of the height left out below the picture.
// An attack is shown once per court. Both strike towards the right, away from the title, and the camera swings round the blow:
// it starts on the attacker's face and ends where the struck pawn's face and fall are seen from the side.
const NEAR_L = [[-0.5, -0.5], [0.5, 0.5]], NEAR_R = [[-0.5, 0.5], [0.5, -0.5]], WIDE = [[-0.5, 0.5], [1.5, 0.5]], FALL = [[-0.5, -1.5], [-1.5, 0.5]], SLANT = [[1, 1]];
const CHAPTERS = {
  // Slow, level and patient, in front of the window.
  king: {
    turn: 1, idle: { at: NEAR_L, az: [-26, -20], el: [9, 7], zoom: [0.92, 1] }, look: { at: NEAR_R, az: [20, 12], el: [3, 5], face: 0.56 },
    move: { at: [[-1.5, -0.5], [0.5, -0.5]], by: [[0, 1], [0, 1]], az: [-28, -22], el: [13, 11] }, attack: { by: SLANT, az: [-24, -62], el: [11, 13] },
    captured: { at: FALL, az: [2, -4], el: [15, 25] }, celebrate: { at: NEAR_L, az: [-30, -20], el: [4, 6], zoom: [0.92, 1], head: 0.12 },
  },
  // Quick, wide arcs past the curtain.
  queen: {
    turn: 1, idle: { at: NEAR_R, az: [44, 24], el: [10, 7] }, look: { at: NEAR_R, az: [14, 30], el: [3, 4], face: 0.6 },
    move: { at: [[-2.5, -1.5], [2.5, -1.5]], by: [[2, 2], [-2, 2]], az: [34, 14], el: [14, 10] }, attack: { by: SLANT, az: [-20, -66], el: [10, 13] },
    captured: { at: FALL, az: [8, -4], el: [15, 25] }, celebrate: { at: WIDE, az: [8, 36], el: [5, 7], head: 0.6 },
  },
  // Never straight on, among the maps.
  bishop: {
    turn: 3, idle: { at: NEAR_L, az: [-36, -26], el: [11, 8] }, look: { at: NEAR_L, az: [-12, -28], el: [2, 4], face: 0.54 },
    move: { at: [[-1.5, -1.5], [0.5, -1.5]], by: [[2, 2], [2, 2]], az: [-24, -16], el: [14, 11] }, attack: { by: SLANT, az: [-24, -62], el: [11, 13], push: 1.6 },
    captured: { at: FALL, az: [-8, 0], el: [15, 25] }, celebrate: { at: NEAR_L, az: [-6, -20], el: [6, 5], head: 0.12 },
  },
  // Low, close and lively, against the dark door.
  knight: {
    turn: 2, idle: { at: NEAR_R, az: [30, 18], el: [5, 7] }, look: { at: NEAR_L, az: [-32, -18], el: [5, 3], face: 0.4 },
    move: { at: [[-1.5, -1.5], [0.5, -1.5]], by: [[1, 2], [1, 2]], az: [-26, -14], el: [6, 8], head: 1.4, lift: 1.4 }, attack: { start: [-1.5, -1.5], by: [[2, 1]], az: [-8, -46], el: [7, 11], leap: 1.25, push: 1.6 },
    captured: { at: FALL, az: [4, -4], el: [14, 24] }, celebrate: { at: NEAR_R, az: [28, 14], el: [3, 6], head: 0.12 },
  },
  // Square to the wall, with a heavy push in.
  rook: {
    turn: 1, idle: { at: [[-1.5, 0.5], [0.5, 0.5]], az: [0, 0], el: [8, 6], zoom: [0.86, 1] }, look: { at: NEAR_L, az: [-14, -26], el: [6, 4], face: 0.24 },
    move: { at: [[-1.5, -1.5], [0.5, -1.5]], by: [[0, 2], [0, 2]], az: [-24, -30], el: [9, 7] }, attack: { by: [[1, 0]], az: [16, -24], el: [10, 12] },
    captured: { at: FALL, az: [0, 0], el: [15, 25] }, celebrate: { at: NEAR_R, az: [14, 20], el: [3, 5], zoom: [0.9, 1], head: 0.1 },
  },
  // At a small soldier's eye level.
  pawn: {
    turn: 0, idle: { at: [[-0.5, 0.5], [0.5, 0.5]], az: [40, 24], el: [7, 6] }, look: { at: [[-0.5, 0.5], [0.5, 0.5]], az: [18, 32], el: [3, 5], face: 0.4 },
    move: { at: [[-0.5, -0.5], [0.5, -0.5]], by: [[0, 1], [0, 1]], az: [38, 28], el: [10, 8] }, attack: { by: SLANT, az: [-24, -60], el: [9, 11], push: 1.35 },
    captured: { at: FALL, az: [14, 6], el: [15, 24] }, celebrate: { at: [[-0.5, 0.5], [0.5, 0.5]], az: [44, 26], el: [4, 6], head: 0.3 },
  },
};

// ---------- geometry
const place = ([u, v], turn) => { const a = turn * Math.PI / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)); return [u * c + v * s, v * c - u * s]; };
/** Camera on a given side that keeps every point inside the picture, as close as possible. box: [left, right, bottom, top], shares of the half picture. */
export function frame(points, az, el, fov, aspect, box) {
  const f = [-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)], r = [Math.cos(az), 0, -Math.sin(az)], u = [-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el)];
  const tv = Math.tan(fov * RAD / 2), th = tv * aspect, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sides = [th * box[0], th * box[1], tv * box[2], tv * box[3]], lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]; let mid = 0;
  for (const p of points) { const w = dot(p, f); mid += w / points.length; for (const [k, axis] of [r, u].entries()) { const q = dot(p, axis); hi[k] = Math.max(hi[k], q - sides[k * 2 + 1] * w); lo[k] = Math.min(lo[k], q + sides[k * 2] * w); } }
  const back = Math.min(...[0, 1].map((k) => (lo[k] - hi[k]) / (sides[k * 2] + sides[k * 2 + 1]))), c = [0, 1].map((k) => (hi[k] + sides[k * 2 + 1] * back + lo[k] - sides[k * 2] * back) / 2), focus = mid - back;
  const position = [0, 1, 2].map((i) => r[i] * c[0] + u[i] * c[1] + f[i] * back);
  return { position, target: position.map((p, i) => p + f[i] * focus), fov, focus };
}
const post = ([x, z], h, r = 0.42) => [-r, r].flatMap((a) => [-r, r].flatMap((b) => [[x + a, 0, z + b], [x + a, h, z + b]]));
const orbit = (at, az, el, d) => [at[0] + Math.sin(az) * Math.cos(el) * d, at[1] + Math.sin(el) * d, at[2] + Math.cos(az) * Math.cos(el) * d];

/** The room is cool on the window side (-x) and warm on the lamp side. The fill leans the other way, so a figure keeps its colours wherever it is seen from. */
const fillColor = (dir) => { const k = 0.5 - 0.5 * Math.sin(dir); return [lerp(0.86, 1, k), lerp(0.88, 0.79, k), lerp(0.98, 0.5, k)]; };
/** Two lamps for looking at figures closely, in the film and in the character view. They follow the camera's side (dir), so a dark
 *  figure always has a lit edge and a lit face. face: what the fill lights. middle: what the rim lights. wide: radius of the fill. */
export const figureLights = (face, middle, dir, wide, power) => ({ fill: { position: orbit(face, dir + 0.8, 0.8, 8), target: face, angle: Math.atan(wide / 8), power, color: fillColor(dir) }, rim: { position: orbit(middle, dir + Math.PI + 0.75, 0.62, 10), target: middle, angle: Math.atan(4.2 / 10), power: 2.6 } });

/** timingOf({ type, court }) returns that piece's timing block. */
export function createReel(timingOf) {
  const cast = startingCast(), who = new Map(cast.map((c) => [c.id, c])), shots = [], chapters = [];
  const add = (shot) => { shot.start = shots.at(-1)?.end ?? 0; shot.end = shot.start + shot.length; shots.push(shot); return shot; };

  // Actors: { id, at, yaw, act: { name, from, dur, by, lift, hold }, eyes }
  /** One action, both courts together, or one court when only is given. */
  function duo(type, action, only) {
    const S = CHAPTERS[type][action], turn = CHAPTERS[type].turn, base = turn * Math.PI / 2, h = HEIGHTS[type], points = [], actors = [], az = only ? (action === 'look' ? [S.az[1], S.az[0]] : [S.az[0] - 6, S.az[1] - 4]) : S.az; let last = 0;
    LEAD[type].forEach((id, i) => {
      if (only !== undefined && only !== i) return;
      const c = who.get(id), T = timingOf(c), side = i && only === undefined ? 1 : -1, by = S.by ? place(S.by[only === undefined ? i : 0], turn) : [0, 0], at = place(S.at ? S.at[i] : S.start ?? [-0.5, -0.5], turn), from = LEAD_IN + (only === undefined ? i * STAGGER : 0), yaw = base + az[0] * RAD * 0.7 - (only === undefined ? side * 0.12 : 0), to = [at[0] + by[0], at[1] + by[1]];
      const actor = { id, at, yaw, act: null, eyes: null }; actors.push(actor); if (action === 'look') points.push(...post(at, h, 0.24).map(([x, y, z]) => [x, Math.max(y, h * S.face), z])); else if (action !== 'move') points.push(...post(at, h));
      if (action === 'idle') last = IDLE;
      else if (action === 'look') { actor.eyes = { from: i * 0.15, dur: LOOK - 0.25 }; last = LOOK; }
      else if (action === 'captured') { // both go over towards the right of the picture, faces to the camera
        actor.act = { name: action, from, dur: T.captured, by: place([0.25, 0], turn), hold: DOWN }; last = Math.max(last, from + T.captured + DOWN + RISE + 0.15);
      } else {
        const dur = action === 'move' ? T.move(Math.hypot(...by)) : T[action]; actor.act = { name: action, from, dur, by, lift: S.lift }; last = Math.max(last, from + dur + TAIL); if (action !== 'move') points.push(...post(to, h));
        if (S.head && action !== 'move') points.push([(at[0] + to[0]) / 2, h + S.head, (at[1] + to[1]) / 2]);
      }
      if (action === 'attack') {
        const id2 = VICTIM[i], V = timingOf(who.get(id2)), d = Math.hypot(...by), far = S.push ?? 1.55, push = [by[0] / d * far, by[1] / d * far], hit = from + T.attack * T.attackHit - BLOW[type].early;
        actors.push({ id: id2, at: to, yaw: Math.atan2(-by[0], -by[1]), act: { name: 'captured', from: hit, dur: V.captured, by: push, struckBy: type }, eyes: null, watches: at }); last = Math.max(last, hit + V.captured * 0.94);
        
      }
    });
    return add({ kind: 'action', type, action, title: NAME[type], line: ACTIONS.find((a) => a.id === action).label, length: last, actors, points, camera: { ...S, az }, turn: base });
  }

  add({ kind: 'opening', title: 'The Mapmaker’s Chess Set', line: '', length: OPENING });
  for (const type of PIECES) {
    const first = duo(type, ACTIONS[0].id), chapter = { type, label: NAME[type], start: first.start, actions: [{ ...ACTIONS[0], start: first.start }] };
    for (const a of ACTIONS.slice(1)) { chapter.actions.push({ ...a, start: duo(type, a.id, SOLO.has(a.id) ? 0 : undefined).start }); if (SOLO.has(a.id)) duo(type, a.id, 1); }
    if (type === 'pawn') {
      const row = (court) => cast.filter((c) => c.type === 'pawn' && c.court === court);
      const line = [['hearth', 0.5], ['tide', -1.5]].flatMap(([court, v]) => row(court).map((c, i) => ({ id: c.id, at: place([i - 3.5, v], 0), yaw: 0.18, act: null, eyes: null })));
      add({ kind: 'parade', type, action: null, title: NAME[type], line: 'All sixteen', length: PARADE, actors: line, turn: 0, camera: { az: [15, 11], el: [29, 27] } });
    }
    chapter.end = shots.at(-1).end; chapter.actions.forEach((a, i) => { a.end = chapter.actions[i + 1]?.start ?? chapter.end; }); chapters.push(chapter);
  }
  const last = add({ kind: 'ending', title: '', line: '', length: ENDING }), duration = last.end;
  const shotAt = (t) => shots.find((s) => t < s.end) ?? last;

  function pieceAt(a, s, t) {
    if (a.act?.struckBy && s > a.act.from) return shattered(pieceAt(a, a.act.from, t - s + a.act.from), s - a.act.from, a.act.dur, a.act.by, [[a.at[0], a.at[1]]], true); // the attacker takes the square
    const c = who.get(a.id), act = a.act; let [x, z] = a.at, action = null, idle = t + hash(a.id.charCodeAt(0), a.id.charCodeAt(1)) * 9, look = null;
    if (act && s > act.from) {
      const e = s - act.from, { dx, dz } = toRoot(...act.by, a.yaw); let p = clamp(e / act.dur);
      if (act.name === 'captured') { idle -= e; if (act.hold !== undefined) { const up = smooth((e - act.dur - act.hold) / RISE); p *= 1 - up; idle += Math.max(0, e - act.dur - act.hold - RISE); } if (p > 0) action = { name: act.name, p, dx, dz }; }
      else if (p < 1) action = { name: act.name, p, dx, dz, lift: act.lift }; else { x += act.by[0]; z += act.by[1]; }
    }
    if (a.eyes) {
      const p = span(s, a.eyes.from, a.eyes.from + a.eyes.dur), h = HEIGHTS[c.type], q = [key(p, [0, 0], [0.2, -2.5], [0.36, -2.5], [0.58, 2.5], [0.74, 2.5], [0.94, 0]), key(p, [0, h * 0.8], [0.2, h * 0.7], [0.36, h * 0.7], [0.58, h * 1.35], [0.74, h * 1.35], [0.94, h * 0.85]), key(p, [0, 4], [0.2, 1.9], [0.36, 1.9], [0.58, 1.9], [0.74, 1.9], [0.94, 4])];
      const cs = Math.cos(a.yaw), sn = Math.sin(a.yaw); look = gaze([x + q[0] * cs + q[2] * sn, q[1], z - q[0] * sn + q[2] * cs], x, z, a.yaw, pulse(p, 0, 0.16, 0.86, 1));
    } else if (a.watches) look = gaze([a.watches[0], act.struckBy === 'knight' ? lerp(1.2, 2.6, smooth(span(s, act.from - 0.5, act.from - 0.2))) : 1.3, a.watches[1]], x, z, a.yaw, 0.8 * (1 - smooth(span(s, act.from, act.from + 0.15))));
    return { x, z, yaw: a.yaw, visible: true, idle, look, action, fragile: !!a.watches, brace: a.watches ? braced(s - act.from, act.dur) : 0 };
  }

  function cameraAt(shot, s, aspect) {
    const e = smooth(s / shot.length), C = shot.camera, tall = aspect < 1;
    if (shot.kind === 'opening') { // the whole board under the window
      const z = lerp(0.8, 1, e), field = [-4.7, 4.7].flatMap((x) => [-4.7, 4.7].flatMap((y) => [[x, -0.4, y], [x, 1.2, y]]));
      return { ...frame(field, lerp(tall ? 62 : 84, tall ? 50 : 58, e) * RAD, lerp(17, 14, e) * RAD * (tall ? 1.7 : 1), tall ? 52 : 32, aspect, [0.97 * z, 0.97 * z, 0.92 * z, 0.4 * z]), aperture: 0.01 };
    }
    if (shot.kind === 'ending') { // from the middle of the crowd out to everyone
      const w = lerp(2.2, 3.7, e), crowd = [[-w, 1.5], [w, 1.5], [-w, -2.5], [w, -2.5]].flatMap((q, i) => post(place(q, 1), i < 2 ? 1.1 : 1.9, 0.35));
      return { ...frame(crowd, Math.PI / 2 + lerp(-13, 13, e) * RAD, lerp(15, 25, e) * RAD * (tall ? 1.3 : 1), tall ? 58 : 30, aspect, [0.95, 0.95, 0.86, 0.72]), aperture: 0.012 };
    }
    const az = shot.turn + lerp(...C.az, e) * RAD, el = lerp(...C.el, e) * RAD * (tall ? 1.25 : 1), zoom = lerp(...(C.zoom ?? [0.97, 1]), e); let points = shot.points;
    if (shot.action === 'move') { // travel with them, a little behind, so they stay large and still cross the squares
      points = shot.actors.flatMap((a) => { const p = span(s, a.act.from, a.act.from + a.act.dur), h = HEIGHTS[shot.type]; return [smooth(p * 1.25 - 0.3) * 0.85, smooth(p * 1.25)].flatMap((q) => post([a.at[0] + a.act.by[0] * q, a.at[1] + a.act.by[1] * q], h + (C.head ?? 0) * pulse(p, 0, 0.35, 0.6, 1))); });
    }
    if (shot.action === 'attack') { // stay on the blow: the attacker as it closes in, the pawn as it is thrown and lies down
      const [a, v] = shot.actors, p = span(s, a.act.from, a.act.from + a.act.dur), h = HEIGHTS[shot.type], far = Math.hypot(...v.act.by), out = v.act.by.map((q) => q / far), gone = s - v.act.from;
      const go = C.leap ? smooth(span(p, 0.25, 0.54)) : 0.42 * smooth(span(p, 0.06, 0.5)) + 0.58 * smooth(span(p, 0.52, 0.92)), up = (C.leap ?? 0) * pulse(p, 0.2, 0.36, 0.4, 0.56), fly = 0.48 * smooth(span(gone, -0.2, 0.32)) + 0.52 * smooth(span(gone, v.act.dur * 0.35, v.act.dur * 0.85)), down = smooth(span(gone, v.act.dur * 0.3, v.act.dur * 0.8));
      const A = [0, 1].map((k) => a.at[k] + a.act.by[k] * go), B = [0, 1].map((k) => v.at[k] + out[k] * far * fly), H = B.map((q, k) => q + out[k] * 0.72 * down);
      const rear = C.leap ? 0.34 * pulse(p, 0.02, 0.18, 0.25, 0.4) : 0, R = A.map((q, k) => q - a.act.by[k] / Math.hypot(...a.act.by) * rear);
      points = [...post(A, h).map(([x, y, z]) => [x, y + up, z]), ...(rear ? post(R, h) : []), ...post(B, lerp(HEIGHTS.pawn, 0.6, down), 0.36), ...post(H, 0.55, 0.2), ...post(B.map((q, k) => q + out[k] * 0.42 * smooth(span(gone, -0.08, 0.2))), 0.9, 0.24)];
    }
    if (shot.action === 'captured') points = shot.actors.flatMap((a) => { // close in as they go down, back out as they are set up again
      const h = HEIGHTS[shot.type], e = s - a.act.from, back = 1 - smooth((e - a.act.dur - a.act.hold) / RISE), reach = smooth(span(e, a.act.dur * 0.15, a.act.dur * 0.65)) * back, down = smooth(span(e, a.act.dur * 0.55, a.act.dur * 1.05)) * back, along = place([1, 0], C.turn ?? Math.round(shot.turn / (Math.PI / 2))), at = (d) => [a.at[0] + along[0] * d, a.at[1] + along[1] * d];
      return [...post(at(0.25 * down), lerp(h, 0.75, down)), ...post(at((0.3 + h * 0.9) * reach), lerp(h * (1 - 0.25 * reach), 0.5, down), 0.25)];
    });
    if (shot.kind === 'parade') { // all sixteen at once, or on a tall screen along the Hearth row and back along the Tide row
      const t = span(s, 0.15, shot.length - 0.15), w = tall ? 0.95 : lerp(3.75, 3.5, e), m = tall ? lerp(-3.5 + w, 3.5 - w, t < 0.5 ? smooth(t * 2) : 1 - smooth(t * 2 - 1)) : 0, v = tall ? lerp(0.5, -1.5, smooth((t - 0.38) / 0.24)) : null;
      points = (tall ? [[m - w, v], [m + w, v]] : [[-w, 0.5], [w, 0.5], [-w, -1.5], [w, -1.5]]).flatMap((q) => post(place(q, 0), HEIGHTS.pawn + 0.05, 0.36)); }
    return { ...frame(points, az, el, tall ? 46 : 28, aspect, // tall screens: a wider lens, so the camera stays inside the ring of props
       shot.action === 'look' ? [0.8, 0.8, 0.9, 0.84] : [0.9 * zoom, 0.9 * zoom, 0.72 * zoom, 0.9 * zoom]), aperture: shot.action === 'look' ? 0.011 : shot.kind === 'parade' || shot.action === 'captured' ? 0.011 : 0.016 };
  }
  function lightsAt(shot, pieces, camera) {
    const dir = Math.atan2(camera.position[0] - camera.target[0], camera.position[2] - camera.target[2]);
    if (!shot.actors) return { fill: { position: orbit([0, 0.6, 0], dir - 0.5, 0.6, 14), target: [0, 0.6, 0], angle: 0.5, power: 0.9 }, rim: { position: orbit([0, 0.6, 0], dir + 2.6, 0.7, 14), target: [0, 0.6, 0], angle: 0.5, power: 1.2 } };
    const h = HEIGHTS[shot.type], solo = SOLO.has(shot.action), T = shot.action === 'attack' ? [camera.target[0], 0.7, camera.target[2]] : shot.kind === 'parade' ? [camera.target[0], h * 0.55, camera.target[2]] : (() => { const a = shot.actors.findLast((q) => who.get(q.id).type === shot.type && !q.watches), e = a.act ? smooth((shot.s - a.act.from) / a.act.dur) * (a.act.name === 'captured' ? 0 : 1) : 0; return [a.at[0] + (a.act?.by[0] ?? 0) * e, h * 0.55, a.at[1] + (a.act?.by[1] ?? 0) * e]; })();
    const wide = shot.kind === 'parade' ? 4.6 : shot.action === 'captured' ? 2.3 : shot.action === 'attack' ? 2.2 : solo ? 1.5 : 1.5;
    return figureLights(T, camera.target, dir, wide, solo && who.get(shot.actors[0].id).court === 'hearth' ? 1.7 : shot.kind === 'parade' ? 2.2 : 3);
  }

  function stateAt(time, aspect = SHAPE) {
    const t = clamp(time, 0, duration), shot = shotAt(t), s = t - shot.start; let pieces = {};
    if (shot.actors) for (const a of shot.actors) pieces[a.id] = pieceAt(a, s, t);
    else if (shot.kind === 'opening') ({ pieces } = restState(cast, t));
    else for (const [i, c] of cast.entries()) { // a group portrait: small ones in front, everyone facing the camera
      const [x, z] = place([c.file - 3.5, c.type === 'pawn' ? (c.court === 'tide' ? 0.5 : 1.5) : (c.court === 'tide' ? -2.5 : -0.5)], 1), T = timingOf(c), off = Math.abs(c.file - 3.5), e = s - 0.35 - 0.12 * off - 0.35 * hash(i, 31);
      const again = e - T.celebrate - 0.15, p = again > 0 && s + T.celebrate - again < shot.length + 0.6 ? again / T.celebrate : e / T.celebrate; // quick ones cheer twice
      pieces[c.id] = { x, z, yaw: Math.PI / 2 + 0.1 * (hash(i, 32) - 0.5), visible: true, idle: t + i * 1.37, look: null, action: p > 0 && p < 1 ? { name: 'celebrate', p } : null };
    }
    const camera = { ...cameraAt(shot, s, aspect), fitted: true };
    return {
      t, pieces, marks: [], camera, lights: lightsAt({ ...shot, s }, pieces, camera), caption: '',
      label: { title: shot.title, line: shot.line, amount: shot.kind === 'opening' ? pulse(s, 0.7, 1.3, shot.length - 0.7, shot.length - 0.1) : 1 },
      black: Math.max(1 - smooth(t / 0.7), smooth((t - duration + 0.9) / 0.85)),
      chapter: shot.type ?? null, action: shot.action ?? null, leads: shot.actors?.map((a) => a.id) ?? null,
    };
  }
  return { duration, stateAt, chapters, shots, /** Start and end of the shot at t: motion blur must not reach across a cut. */ window: (t) => { const s = shotAt(t); return [s.start, s.end]; } };
}
