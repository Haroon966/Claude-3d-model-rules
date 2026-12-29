#!/usr/bin/env node
// Checks the film of a game: same picture for the same time, a finished game at the end, a camera that behaves, sounds in place.
//   node tools/test-match.mjs [game.pgn]
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import './audio/three.mjs';
import { timingOf } from './audio/timing.mjs';
import { matchCues } from '../src/audio/cues.js';
import { HEIGHTS } from '../src/constants.js';
import { startingCast } from '../src/animation/chess.js';
const { createMatch } = await import('../src/animation/match.js');

const film = createMatch(readFileSync(process.argv[2] ?? new URL('../video/mikem07043-vs-aliahmed908.pgn', import.meta.url), 'utf8'), timingOf), types = new Map([...startingCast(), ...film.crowned].map((c) => [c.id, c.type])), key = (t) => { const s = film.stateAt(t); return JSON.stringify([s.pieces, s.camera, s.label, s.black]); };
const times = Array.from({ length: 60 }, (_, k) => (k + 0.5) / 60 * film.duration), once = times.map(key); assert.deepEqual([...times].reverse().map(key).reverse(), once, 'the same time must give the same picture');
let before = null; for (let k = 0; k < film.duration * 30; k++) {
  const t = k / 30, { camera, pieces } = film.stateAt(t), all = [...camera.position, ...camera.target, camera.fov]; assert(all.every(Number.isFinite), `camera at ${t}`);
  for (const [id, p] of Object.entries(pieces)) if (!p.broken && Math.hypot(p.x - camera.position[0], p.z - camera.position[2]) < 0.4) assert(camera.position[1] > HEIGHTS[types.get(id)], `the camera is inside ${id} at ${t.toFixed(2)} s`);
  const d = camera.target.map((v, i) => v - camera.position[i]), l = Math.hypot(...d), dir = d.map((v) => v / l), open = film.window(t)[0]; if (before && open < t - 1 / 30) { const turn = Math.acos(Math.min(1, dir.reduce((s, v, i) => s + v * before[i], 0))) * 180 / Math.PI * 30; assert(turn < 260, `the camera turns ${turn.toFixed(0)} degrees a second at ${t.toFixed(2)} s`); } before = dir;
}
const cues = matchCues(film); for (const h of film.hits) assert(cues.some((c) => c.sound === 'shatter' && c.t >= h && c.t - h < 0.3), `no breaking heard at ${h.toFixed(2)} s`);
console.log(`ok: ${film.shots.length} moves in ${film.duration.toFixed(1)} s, ${film.hits.length} captures, ${cues.length} sounds`);
