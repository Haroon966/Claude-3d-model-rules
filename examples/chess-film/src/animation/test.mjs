#!/usr/bin/env node
// node src/animation/test.mjs   Checks the rules, both film scripts and that stateAt is a pure function.
import assert from 'node:assert/strict';
import { playGame, legalMoves, startingBoard } from './chess.js';
import { createTimeline } from './timeline.js';
import { SHOWCASE } from './showcase.js';
import { createReel, ACTIONS } from './reel.js';
import { PIECES } from '../constants.js';
import { smooth } from '../math.js';

const T = { move: (d) => 0.7 + 0.18 * d, attack: 1.4, attackHit: 0.55, captured: 1.5, celebrate: 2.2 };
const start = startingBoard(); assert.equal([...start.keys()].flatMap((s) => (start.get(s).court === 'hearth' ? legalMoves(start, s) : [])).length, 20);
assert.throws(() => playGame(['e2e5'])); assert.throws(() => playGame(['e2e4', 'd2d4'])); assert.throws(() => playGame(['f1c4']));
assert.throws(() => playGame(['e2e4', 'f7f6', 'd1h5', 'a7a6'])); // must answer check

const film = createTimeline(SHOWCASE, () => T), last = film.game.plies.at(-1);
assert.ok(last.mate, 'the film ends in mate'); assert.equal(film.game.plies.filter((p) => p.captured).length, 1);

const times = Array.from({ length: 641 }, (_, i) => i / 20), first = times.map((t) => JSON.stringify(film.stateAt(t)));
for (const i of times.keys()) { const j = (i * 389) % times.length; assert.equal(JSON.stringify(film.stateAt(times[j])), first[j]); }
assert.ok(!first.some((s) => /null,null|NaN/.test(s)));
// Where a move hands over from pose to root, the total position must not jump.
const where = (s, id) => { const p = s.pieces[id], a = p.action && p.action.p >= 0.999 ? p.action : null, c = Math.cos(p.yaw), n = Math.sin(p.yaw); return a ? [p.x + a.dx * c + a.dz * n, p.z - a.dx * n + a.dz * c] : [p.x, p.z]; };
for (const [id, list] of film.actions) for (const a of list.filter((q) => q.travels && q.name !== 'captured')) { const A = where(film.stateAt(a.end - 1e-5), id), B = where(film.stateAt(a.end + 1e-5), id); assert.ok(Math.hypot(A[0] - B[0], A[1] - B[1]) < 1e-3, `${id} jumps after ${a.name}`); }
console.log(`ok: ${film.game.plies.length} legal moves, mate, ${times.length} frames repeat exactly`);

// The main film: every piece, every action, both courts, each played to its end and seen by the camera.
const reel = createReel(() => T), step = Array.from({ length: Math.ceil(reel.duration * 10) }, (_, i) => i / 10), once = step.map((t) => JSON.stringify(reel.stateAt(t)));
for (const i of step.keys()) { const j = (i * 389) % step.length; assert.equal(JSON.stringify(reel.stateAt(step[j])), once[j]); } assert.ok(!once.some((s) => /null,null|NaN/.test(s)));
assert.deepEqual(reel.chapters.map((c) => c.type), PIECES);
for (const c of reel.chapters) {
  assert.deepEqual(c.actions.map((a) => a.id), ACTIONS.map((a) => a.id));
  for (const a of c.actions) {
    const shots = reel.shots.filter((s) => s.type === c.type && s.action === a.id), leads = shots.flatMap((s) => s.actors.filter((q) => !q.watches).map((q) => [s, q])); assert.equal(leads.length, 2, `${c.type} ${a.id}: both courts`);
    for (const [s, q] of leads) if (q.act) assert.ok(q.act.from + q.act.dur < s.length, `${c.type} ${a.id} is cut short`);
    for (const s of shots) for (const aspect of [16 / 9, 0.7]) for (let k = 0; k <= 10; k++) for (const p of Object.values(reel.stateAt(s.start + (s.length - 1e-3) * k / 10, aspect).pieces)) {
      const { position: P, target: G, fov } = reel.stateAt(s.start + (s.length - 1e-3) * k / 10, aspect).camera, f = G.map((v, i) => v - P[i]), l = Math.hypot(...f), r = Math.hypot(f[0], f[2]), e = p.action && !['captured', 'celebrate'].includes(p.action.name) ? (c.type === 'knight' && p.action.name === 'attack' ? smooth((p.action.p - 0.27) / 0.23) : smooth(p.action.p)) : 0, cs = Math.cos(p.yaw), sn = Math.sin(p.yaw), dx = (p.action?.dx ?? 0) * e, dz = (p.action?.dz ?? 0) * e, d = [p.x + dx * cs + dz * sn - P[0], 0.5 - P[1], p.z - dx * sn + dz * cs - P[2]], w = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / l, x = (-d[0] * f[2] + d[2] * f[0]) / r;
      assert.ok(w > 0.5 && Math.abs(x) < w * Math.tan(fov * Math.PI / 360) * aspect, `${c.type} ${a.id}: out of the picture at aspect ${aspect}`);
    }
  }
}
assert.equal(new Set(reel.shots.find((s) => s.kind === 'parade').actors.map((a) => a.id)).size, 16);
console.log(`ok: ${reel.chapters.length * ACTIONS.length} actions in ${reel.duration.toFixed(1)} s with test timings, ${step.length} frames repeat exactly`);

// Playing on the board: rules, notation, PGN, and the acting out of every move.
const { createPlay } = await import('../app/play.js'), { createGame, readPgn, movesFrom, allMoves, opening, play: ply } = await import('../app/game.js');
/** Positions reached after n plies, a count that is known for chess. */
const perft = (s, n) => (n === 0 ? 1 : allMoves(s).reduce((k, m) => k + (m.crown ? ['queen', 'rook', 'bishop', 'knight'] : ['queen']).reduce((j, c) => j + perft(ply(s, m, c).after, n - 1), 0), 0));
assert.equal(perft(opening(), 1), 20); assert.equal(perft(opening(), 2), 400); assert.equal(perft(opening(), 3), 8902);
const names = (text) => readPgn(text).plies.map((p) => p.san), at = (text) => readPgn(text).plies.at(-1).after.board;
const castled = at('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. 0-0'); assert.equal(castled.get('f1').id, 'h1'); assert.equal(castled.get('g1').id, 'e1');
const passed = at('1. e4 a6 2. e5 d5 3. exd6 e.p.'); assert.ok(!passed.has('d5')); assert.equal(passed.get('d6').id, 'e2');
assert.equal(at('1. a4 b5 2. axb5 a6 3. bxa6 Bb7 4. axb7 h6 5. bxa8=N').get('a8').type, 'knight');
assert.deepEqual(names('[White "A \\"B\\" C"]\n[Black "D"]\n\n1. e4! {best (really)} e5 (1... c5 2. Nf3 (2. c3)) 2. Bc4 $1 Nc6 ; a note\n3. Qh5?! Nf6?? 4. Qxf7# 1-0\n\n[Event "Two"]\n1. d4 1-0'), ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
assert.deepEqual(names('1. Nf3 d5 2. d3 d4 3. Nbd2'), ['Nf3', 'd5', 'd3', 'd4', 'Nbd2']);
assert.throws(() => readPgn('1. e4 e5 2. Ke3'), /move 2 for White/); assert.throws(() => readPgn('hello there'), /not a chess move/); assert.throws(() => readPgn(''), /No moves/); assert.throws(() => readPgn('[FEN "8/8/8/8/8/8/8/K1k5 w - - 0 1"]\n1. Ka2'), /usual starting position/);
const sample = (await import('node:fs')).readFileSync(new URL('../app/table.js', import.meta.url), 'utf8').match(/SAMPLE = `([^`]+)`/)[1].replace(/\\n/g, '\n');
for (const text of [sample, '1. a4 b5 2. axb5 a6 3. bxa6 Bb7 4. axb7 h6 5. bxa8=N', '1. e4 a6 2. e5 d5 3. exd6']) {
  const { plies } = readPgn(text), show = createPlay(() => T); let t = 1; for (const m of plies) {
    const { end, start: off, arrive, hit } = show.perform(m, t); assert.ok(off < arrive && arrive <= end && (hit === null) === !m.victim && end - t < 9, `${m.san}: times`); let broke = false; for (let q = t; q < end + 3; q += 0.1) { const now = show.state(q); assert.ok(!/NaN|null,null/.test(JSON.stringify(now)), m.san); broke ||= !!now.pieces[m.victimPiece?.id]?.broken; } assert.equal(broke, !!m.victim, `${m.san}: breaking`); const s = show.state(end + 5); assert.equal(Object.keys(s.pieces).length, m.after.board.size, m.san);
    const spot = s.pieces[(m.queen ?? m.piece).id]; assert.ok(Math.hypot(spot.x - (m.to.charCodeAt(0) - 100.5), spot.z - (4.5 - m.to[1])) < 1e-6, `${m.san} ends on the wrong square`); t = end + 5; }
}
const g = createGame(); g.load(sample); assert.equal(g.plies.length, 33); g.go(33); assert.equal(g.over, 'mate'); g.go(2); g.add(movesFrom(g.position, 'g1').find((m) => m.to === 'f3')); assert.equal(g.plies.length, 33); g.go(2); g.add(movesFrom(g.position, 'd2').find((m) => m.to === 'd4')); assert.equal(g.plies.length, 3);
console.log('ok: board play, PGN, 8,902 positions after three plies');
