// A whole game from a PGN text as a film: every move acted out, titles, a small flat board, and a camera that travels.
// Like the other films it is a pure function: stateAt(t) gives the same picture whatever was asked before.
// Two clocks: film time (t), and board time (b), which runs slower for a moment as a piece breaks.
import * as THREE from 'three';
import { HEIGHTS, COURT_YAW } from '../constants.js';
import { clamp, lerp, smooth, smoother, span, pulse, hash } from '../math.js';
import { readPgn } from '../app/game.js';
import { createPlay, placeOf } from '../app/play.js';
import { boardView, movieView, filmShot, glide, lift } from '../app/cameras.js';

const SHAPE = 16 / 9, OPENING = 5.2, LEAD = { move: 0.5, capture: 0.75 }, REST = { move: 0.4, capture: 0.8 }, FLY = 1, MATE = 4.4, FINALE = 5.8, STEP = 1 / 480;
const NAME = (p) => p.type[0].toUpperCase() + p.type.slice(1), MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** What a move is called in plain words. */
function say(m) {
  if (m.rook) return `${NAME(m.piece)} castles`; const to = m.victim ? `takes ${m.victimPiece.type} on ${m.to}` : `to ${m.to}`;
  return `${NAME(m.piece)} ${to}${m.queen ? `, becomes a ${m.queen.type}` : ''}${m.san.endsWith('+') ? ', check' : ''}`;
}
function dated(tags) { const [y, m, d] = (tags.Date ?? '').split(/[.\/-]/).map(Number), day = y ? `${d ? `${d} ` : ''}${m ? `${MONTH[m - 1]} ` : ''}${y}` : ''; return [/^(\?|)$/.test(tags.Site ?? '') ? '' : tags.Site, day].filter(Boolean).join(', '); }

const lens = new THREE.PerspectiveCamera(30, SHAPE, 0.1, 120), P2 = new THREE.Vector3();
/** Does anyone stand between the camera and this point? */
const blocked = (p, x, y, z, others) => others.some(([ox, oz, oh]) => { const dx = x - p.x, dz = z - p.z, q = ((ox - p.x) * dx + (oz - p.z) * dz) / (dx * dx + dz * dz || 1); return q > 0 && q < 0.95 && Math.hypot(ox - x, oz - z) > 0.2 && Math.hypot(p.x + dx * q - ox, p.z + dz * q - oz) < 0.34 && p.y + (y - p.y) * q < oh * 0.95; });
/** How far two views are apart, in radians round the board, with a jump sideways counted too. */
const apart = (a, b) => { const A = a.position.clone().sub(a.target), B = b.position.clone().sub(b.target); return Math.abs(Math.atan2(Math.sin(Math.atan2(A.x, A.z) - Math.atan2(B.x, B.z)), Math.cos(Math.atan2(A.x, A.z) - Math.atan2(B.x, B.z)))) + a.target.distanceTo(b.target) * 0.12; };
const CUT = 1; // views further apart than this are joined by a cut, nearer ones by a flight

/** Tries many ways to film a move and keeps the one that shows it best: nothing in the way, inside the picture, clear of the flat board in the corner. */
function direct(o, views, last) {
  const { from, to, height, times: { start, arrive, hit, mate }, others, king, fall } = o; let best = null, least = Infinity; const crowd = others.filter(([x, z]) => !king || Math.hypot(x - king[0], z - king[1]) > 0.1);
  const beats = []; for (let k = 0; k <= 8; k++) { const t = lerp(start - 0.35, arrive, k / 8), w = smooth((t - start) / (arrive - start)); beats.push([t, [lerp(from[0], to[0], w), lerp(from[1], to[1], w)], height, k > 6 ? 2 : 1]); }
  beats.push([arrive + 0.35, to, height, 2]); if (hit !== null) beats.push([hit - 0.4, to, 0.9, 2], [hit + 0.8, to, height, 1.5]); if (mate) for (const [after, h] of [[0.6, 1.9], [1.6, 1.2], [2.6, 0.7], [3.8, 0.7]]) beats.push([mate.at + after, king.map((q, k) => q + fall[k] * (2 - h) * 0.6), h, 2.5]);
  for (const [n, view] of views.slice(0, 48).entries()) for (const style of [0, 1]) for (const side of [1, -1]) {
    const at = filmShot({ ...o, view, side, style: o.ply + style }); let cost = view.cost * 0.25 + n * 0.01 + style * 0.3 + 0.25 * apart(last, at(start - 0.5));
    for (const [t, [x, z], h, weight] of beats) {
      const v = at(t), p = v.position; for (const share of [0.35, 0.85]) if (blocked(p, x, h * share, z, crowd)) cost += weight * 0.9;
      lens.fov = v.fov; lens.position.copy(p); lens.lookAt(v.target); lens.updateProjectionMatrix(); lens.updateMatrixWorld(); for (const y of [0.1, h]) { P2.set(x, y, z).project(lens); if (Math.abs(P2.x) > 0.88 || Math.abs(P2.y) > 0.92) cost += weight * 0.6; if (P2.x > 0.56 && P2.y < -0.15) cost += weight * 0.8; }
      for (const [ox, oz, oh] of others) { const d = Math.hypot(ox - p.x, oz - p.z); if (d < 1.1 && p.y < oh + 0.3 && (ox - p.x) * (v.target.x - p.x) + (oz - p.z) * (v.target.z - p.z) > 0) cost += weight * (d < 0.55 ? 1.5 : 0.6); } // someone's shoulder fills the picture
    }
    if (cost < least) { least = cost; best = at; }
  }
  return best;
}

/** timingOf(castMember) returns that piece's timing block. */
export function createMatch(pgn, timingOf) {
  const { tags, plies, result } = readPgn(pgn), who = { hearth: tags.White ?? 'White', tide: tags.Black ?? 'Black' }, elo = { hearth: tags.WhiteElo, tide: tags.BlackElo }, winner = result === '1-0' ? 'hearth' : result === '0-1' ? 'tide' : null;

  // ---------- when everything happens, and how it is filmed
  const whole = boardView('whole', SHAPE), turned = (v, by, near) => { const p = v.position.clone().sub(v.target), c = Math.cos(by), s = Math.sin(by); return { ...v, position: p.set(p.x * c + p.z * s, p.y, p.z * c - p.x * s).multiplyScalar(near).add(v.target) }; };
  const opening = (b) => turned(whole, lerp(-0.5, 0.1, smoother(b / (OPENING + 1))), lerp(1.12, 0.9, smooth(b / (OPENING + 1))));
  const scenes = [], events = []; let at = OPENING, last = opening;
  plies.forEach((m, i) => {
    const play = createPlay(timingOf), before = scenes.at(-1); play.show(before ? before.m.before : m.before); if (before) play.perform(before.m, before.start, before.lead); // what is left of a broken piece lies there into the next move
    const lead = m.victim ? LEAD.capture : LEAD.move, times = play.perform(m, at, lead), A = placeOf(m.from), B = placeOf(m.to), l = Math.hypot(B[0] - A[0], B[1] - A[1]), h = HEIGHTS[m.piece.type], others = [...m.after.board].filter(([sq]) => sq !== m.to).map(([sq, p]) => [...placeOf(sq), HEIGHTS[p.type]]);
    const views = movieView({ height: h, from: A, to: B, landing: m.victim ? [B[0] + (B[0] - A[0]) / l, B[1] + (B[1] - A[1]) / l] : null, headroom: m.piece.type === 'knight' ? 1.2 : 0, yaw: COURT_YAW[m.piece.court], aspect: SHAPE, others, was: last(at).position });
    const shot = direct({ from: A, to: B, height: h, type: m.piece.type, ply: i + 1, times, others, king: times.mate && placeOf(times.mate.square), fall: times.mate?.fall }, views, last(at));
    scenes.push({ m, i, play, start: at, lead, times, others, shot, from: last, cut: i > 0 && apart(last(at), shot(at)) > CUT }); last = shot;
    events.push(...times.acts); if (m.victim) events.push({ piece: m.victimPiece, name: 'captured', start: times.hit, dur: timingOf(m.victimPiece).captured, dist: 1.3, struck: m.piece.type });
    if (times.mate) { const king = m.after.board.get(times.mate.square); events.push({ piece: king, name: 'captured', start: times.mate.at, dur: Math.min(3, timingOf(king).captured), dist: 0.36 }); }
    at = times.mate ? times.mate.at + MATE : times.end + (m.victim ? REST.capture : REST.move);
  });
  const finale = at, endB = at + FINALE, end = scenes.at(-1), goodbye = (b) => { const e = smooth((b - finale) / FINALE); return turned(whole, lerp(0.25, -0.12, e), lerp(0.86, 1.02, e)); };
  const cheers = new Map(); if (winner) for (const [i, p] of [...end.m.after.board.values()].entries()) if (p.court === winner) { const start = finale + 0.3 + 0.9 * hash(i, 31), dur = timingOf(p).celebrate; cheers.set(p.id, { start, dur }); events.push({ piece: p, name: 'celebrate', start, dur, dist: 0, crowd: i + 1 }); }

  // ---------- the two clocks
  const hits = scenes.filter((s) => s.times.hit !== null).map((s) => s.times.hit), pace = (b) => { for (const h of hits) { const e = b - h; if (e > -0.05 && e < 0.45) return 0.35 + 0.65 * smooth((e - 0.2) / 0.25); } return 1; };
  const N = Math.ceil(endB / STEP), clock = new Float64Array(N + 1); for (let k = 0; k < N; k++) clock[k + 1] = clock[k] + STEP / pace((k + 0.5) * STEP);
  const filmTime = (b) => { const q = clamp(b / STEP, 0, N - 1e-6), k = Math.floor(q); return lerp(clock[k], clock[k + 1], q - k); }, duration = clock[N];
  const boardTime = (t) => { let a = 0, z = N; while (z - a > 1) { const c = (a + z) >> 1; if (clock[c] <= t) a = c; else z = c; } return (a + clamp((t - clock[a]) / (clock[z] - clock[a]))) * STEP; };

  const sceneAt = (b) => scenes.findLast((s) => b >= s.start) ?? scenes[0];
  function cameraAt(b) {
    const s = sceneAt(b); let v, others = s.others;
    if (b < s.start) v = opening(b); else { const p = (b - s.start) / FLY; v = s.shot(b); if (p < 1 && !s.cut) v = { ...glide(s.from(b), v)(p), roll: (v.roll ?? 0) * smooth(p) }; }
    if (b > finale) { const p = (b - finale) / 2.4; v = p < 1 ? glide(v, goodbye(b))(p) : goodbye(b); others = []; }
    const position = lift(v.position.clone(), b < s.start ? [] : others); return { position: position.toArray(), target: v.target.toArray(), fov: v.fov, roll: v.roll ?? 0, aperture: 0.012, focus: Math.max(0.5, position.distanceTo(v.target)) };
  }

  const versus = `${who.hearth} against ${who.tide}`, outcome = winner ? `${who[winner]} wins` : result === '1/2-1/2' ? 'The game is drawn' : '';
  function stateAt(time) {
    const t = clamp(time, 0, duration), b = boardTime(t), { m, i, start, times, play } = sceneAt(b), state = play.state(b), next = scenes[i + 1]?.start ?? finale, mate = times.mate, until = mate ? mate.at - 0.1 : next;
    for (const [id, c] of cheers) { const p = (b - c.start) / c.dur; if (p > 0 && p < 1 && state.pieces[id]) state.pieces[id] = { ...state.pieces[id], look: null, action: { name: 'celebrate', p } }; }
    let label;
    if (b < start) label = { title: versus, line: dated(tags), amount: pulse(b, 0.7, 1.3, OPENING - 0.7, OPENING - 0.2) };
    else if (b >= finale) label = { title: outcome, line: `${result} in ${Math.ceil(plies.length / 2)} moves`, amount: smooth(span(b, finale + 0.5, finale + 1)) };
    else if (b > until) label = { title: 'Checkmate', line: `${who[m.piece.court]}, ${m.san}`, amount: pulse(b, until, until + 0.3, finale - 0.4, finale) };
    else label = { title: say(m), line: `${who[m.piece.court]}, ${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'} ${m.san}`, amount: pulse(b, start + 0.1, start + 0.35, until - 0.2, until), size: 0.62 };
    return {
      ...state, t, camera: cameraAt(b), caption: '', label, black: Math.max(1 - smooth(t / 0.7), smooth((t - duration + 0.9) / 0.85)), leads: [m.piece.id, m.victimPiece?.id].filter(Boolean),
      diagram: { board: m.before.board, after: m.after.board, move: b < start ? null : m, p: smooth(span(b, times.start, times.arrive)), amount: pulse(b, OPENING - 0.2, OPENING + 0.4, finale, finale + 0.6), names: { hearth: [who.hearth, elo.hearth], tide: [who.tide, elo.tide] } },
    };
  }
  return { duration, stateAt, chapters: [], /** Motion blur must not reach across a cut. */ window: (t) => { const list = scenes.filter((s) => s.cut).map((s) => filmTime(s.start)); return [list.findLast((q) => q <= t + 1e-9) ?? 0, list.find((q) => q > t + 1e-9) ?? duration]; }, shots: scenes.map((s) => ({ start: filmTime(s.start), blow: filmTime(s.times.arrive), san: s.m.san, cut: s.cut, others: s.others })), crowned: end.m.after.crowned, events, filmTime, opening: OPENING, finale: filmTime(finale), hits: hits.map(filmTime) };
}
