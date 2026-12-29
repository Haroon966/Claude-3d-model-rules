// Acts the game out on the 3D board. It is given one finished move at a time and says how the board looks at app time t.
import { squareToWorld, COURT_YAW } from '../constants.js';
import { clamp, smooth, span } from '../math.js';
import { startingCast, toSquare } from '../animation/chess.js';
import { restState, toRoot, shattered, braced, BLOW, BREAK } from '../animation/timeline.js';
import { opening } from './game.js';

const THROW = 1.3, FALL = 3, WALK = 2.3; // THROW: squares the pieces of a struck figure fly. FALL: seconds in which a mated king goes down. WALK: the longest a walk may take, however far
export const placeOf = (sq) => { const [x, , z] = squareToWorld(...toSquare(sq)); return [x, z]; };

/** The way in which a beaten king has the most room to go down, as a unit vector: on the board, and not onto anyone. */
function roomToFall(board, square) {
  const [x, z] = placeOf(square), others = [...board.keys()].filter((q) => q !== square).map(placeOf); let best = [0, 1], most = -Infinity;
  for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, d = [Math.sin(a), Math.cos(a)]; let room = 1; for (const r of [0.7, 1.1, 1.5, 1.9]) { const px = x + d[0] * r, pz = z + d[1] * r; for (const [ox, oz] of others) room = Math.min(room, Math.hypot(ox - px, oz - pz)); room = Math.min(room, 5.1 - Math.max(Math.abs(px), Math.abs(pz))); } if (room > most + 1e-6) { most = room; best = d; } }
  return best;
}

/** timingOf(castMember). ready(member): can a promoted piece be shown yet? */
export function createPlay(timingOf, ready = () => true) {
  const cast = startingCast(); let position = opening(), acts = new Map(), breaks = [], crown = null, mated = null;
  const order = () => [...cast, ...position.crowned];

  /** One piece's way to a square, as poses one after the other. A long attack first walks up to the square before the target. */
  function travel(piece, from, to, start, attack) {
    const A = placeOf(from), B = placeOf(to), d = [B[0] - A[0], B[1] - A[1]], T = timingOf(piece), list = [], steps = Math.max(...d.map(Math.abs)); let at = A, t = start;
    const go = (name, by) => { const dur = name === 'attack' ? T.attack : Math.min(WALK, T.move(Math.hypot(...by))); list.push({ name, start: t, dur, end: t + dur, from: at, by }); at = [at[0] + by[0], at[1] + by[1]]; t += dur; };
    if (!attack) go('move', d); else { if (piece.type !== 'knight' && steps > 1) go('move', d.map((x) => x * (steps - 1) / steps)); go('attack', [B[0] - at[0], B[1] - at[1]]); }
    acts.set(piece.id, list); return list;
  }
  const still = () => Math.max(0, ...[...acts.values()].map((l) => l.at(-1).end), mated ? mated.start + FALL : 0);

  return {
    /** Show a position at once, with nothing moving. */
    show(p) { position = p; acts = new Map(); breaks = []; crown = null; mated = null; },
    /** Act out one move. lead: seconds before the piece sets off, in which the camera arrives and a target is cut ready to break. Returns its times: { acts, start, arrive, hit or null, end, mate: null or { at, square, fall } }. */
    perform(m, t, lead = 0.3) {
      acts = new Map(); mated = null; crown = null; breaks = breaks.filter((b) => t < b.hit + BREAK.after + BREAK.clear + 1); const list = travel(m.piece, m.from, m.to, t + lead, !!m.victim), end = list.at(-1).end; let blow = null;
      if (m.victim) {
        const a = list.at(-1), v = m.victimPiece, l = Math.hypot(...a.by), hit = a.start + a.dur * timingOf(m.piece).attackHit - BLOW[m.piece.type].early, [x, z] = placeOf(m.victim); blow = hit;
        breaks.push({ id: v.id, i: order().findIndex((c) => c.id === v.id), start: t, hit, dur: timingOf(v).captured, x, z, yaw: COURT_YAW[v.court], push: a.by.map((q) => q / l * THROW), avoid: [...m.after.board.keys()].map(placeOf) });
      }
      if (m.rook) travel(m.rookPiece, ...m.rook, t + lead + 0.35, false);
      position = m.after; if (m.queen) crown = { queen: m.queen, pawn: m.piece, from: end }; // the pawn is shown until it has arrived and the new piece is loaded
      if (m.over === 'mate') { const [square, king] = [...position.board].find(([, p]) => p.type === 'king' && p.court === position.turn); mated = { id: king.id, square, start: end + 0.3, fall: roomToFall(position.board, square) }; }
      return { acts: [m.piece, m.rookPiece].filter(Boolean).flatMap((c) => acts.get(c.id).map((a) => ({ piece: c, name: a.name, start: a.start, dur: a.dur, dist: Math.hypot(...a.by) }))), start: t + lead, arrive: blow ?? end, hit: blow, end: still(), mate: mated && { at: mated.start, square: mated.square, fall: mated.fall } };
    },
    /** True while a move is being acted out. */
    acting: (t) => t < still() + 0.15,
    /** Time must run while something is on its way. */
    busy: (t) => t < still() + 0.6 || breaks.some((b) => t < b.hit + BREAK.after + BREAK.clear),
    /** What can be heard at t: { type, court, name, at: seconds into the pose, dist } or null. */
    heard(t) { for (const [id, list] of acts) { const a = list.find((q) => t >= q.start && t < q.end); if (a) { const p = order().find((c) => c.id === id); return { type: p.type, court: p.court, name: a.name, at: t - a.start, dist: Math.hypot(...a.by) }; } } return null; },
    /** marks: [{ square, style, amount }]. */
    state(t, marks = []) {
      const spots = new Map([...position.board].map(([sq, p]) => [p.id, toSquare(sq)])), all = order(), placed = all.map((c) => { const [file, rank] = spots.get(c.id) ?? [0, 0]; return { ...c, file, rank }; }), s = restState(placed, t), pieces = {};
      for (const p of position.board.values()) {
        const shown = crown?.queen.id === p.id ? (t < crown.from || !ready(p) ? crown.pawn : p) : p, q = { ...s.pieces[p.id] }, list = acts.get(shown.id);
        if (list) {
          const calm = Math.max(1 - smooth(span(t, list[0].start - 0.2, list[0].start)), smooth(span(t, list.at(-1).end, list.at(-1).end + 0.5))); q.look = { ...q.look, amount: q.look.amount * calm }; [q.x, q.z] = list[0].from;
          for (const a of list) { if (t >= a.end) { q.x = a.from[0] + a.by[0]; q.z = a.from[1] + a.by[1]; } else { if (t > a.start) q.action = { name: a.name, p: clamp((t - a.start) / a.dur), ...toRoot(...a.by, q.yaw) }; break; } }
        }
        if (mated?.id === p.id && t > mated.start) { q.action = { name: 'captured', p: clamp((t - mated.start) / Math.min(FALL, timingOf(p).captured)), ...toRoot(mated.fall[0] * 0.36, mated.fall[1] * 0.36, q.yaw) }; q.look = null; q.idle = null; }
        pieces[shown.id] = q;
      }
      for (const b of breaks) {
        if (t > b.hit + BREAK.after + BREAK.clear + 1) continue; // long cleared away
        const r = restState(all.map((c, i) => (i === b.i ? { ...c, file: b.x + 3.5, rank: 3.5 - b.z } : c)), Math.min(t, b.hit)).pieces[b.id], pose = { ...r, look: { ...r.look, amount: r.look.amount * (1 - smooth(span(t, b.start, b.start + 0.25))) }, fragile: true, brace: braced(Math.min(0, t - b.hit), b.dur) };
        pieces[b.id] = t > b.hit ? shattered(pose, t - b.hit, b.dur, b.push, b.avoid) : pose;
      }
      return { ...s, pieces, marks };
    },
  };
}
