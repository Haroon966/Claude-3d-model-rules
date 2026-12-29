#!/usr/bin/env node
// Makes the sound for a filmed game and puts it on the picture, which is copied as it is.
//   node tools/audio/match-sound.mjs game.pgn picture.mp4 finished.mp4
// The film's score is stretched to the length of the game, with its last bars on the final picture.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import './three.mjs';
import { FPS, matchCues } from '../../src/audio/cues.js';
import { mix, master, LEVELS } from '../../src/audio/mix.js';
import { renderMusic } from '../../src/audio/music.js';
import { renderRoom } from '../../src/audio/room.js';
import { createReel } from '../../src/animation/reel.js';
import { writeWav } from './wav.mjs';
import { timingOf } from './timing.mjs';
const { createMatch } = await import('../../src/animation/match.js');

const [pgn, picture, out] = process.argv.slice(2).map((f) => resolve(f)); if (!out) { console.error('usage: node tools/audio/match-sound.mjs game.pgn picture.mp4 finished.mp4'); process.exit(2); }
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error(`${cmd} failed: ${r.error?.message ?? r.stderr.slice(-800)}`); return r; };
const film = createMatch(readFileSync(pgn, 'utf8'), timingOf), frames = +run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', picture]).stdout.trim(), seconds = frames / FPS;
if (Math.abs(seconds - film.duration) > 1.5 / FPS) throw new Error(`The picture lasts ${seconds.toFixed(3)} s but the game lasts ${film.duration.toFixed(3)} s. Render the picture again.`);

/** The shots of the main film, moved so that its opening and its ending fall on those of the game. */
function score() {
  const reel = createReel(timingOf), tail = reel.shots.find((s) => s.kind === 'ending').start, closing = film.finale, first = reel.shots.find((s) => s.kind !== 'opening').start, at = (t) => (t <= first ? t * film.opening / first : t <= tail ? film.opening + (t - first) * (closing - film.opening) / (tail - first) : closing + (t - tail) * (film.duration - closing) / (reel.duration - tail));
  return { duration: film.duration, hits: film.hits, shots: reel.shots.map((s) => ({ ...s, start: at(s.start), end: at(s.end), length: at(s.end) - at(s.start) })) };
}
const tmp = mkdtempSync(join(tmpdir(), 'match-sound-')); process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const cues = matchCues(film), virtual = score(), parts = mix({ cues, seconds, music: renderMusic(virtual), tone: renderRoom(virtual), leads: [[0, film.opening], [film.finale, film.duration]] }), wav = join(tmp, 'mix.wav'), coded = join(tmp, 'mix.m4a'); console.log(`${cues.length} sounds over ${seconds.toFixed(1)} s`);
let ceiling = LEVELS.ceiling, level;
for (let round = 0; ; round++) { // the coder can push peaks a little past the ceiling
  const o = parts.out.map((c) => c.slice()); master(o, { ceiling }); writeWav(wav, o); run('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', coded]);
  const s = run('ffmpeg', ['-i', coded, '-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr.split('Summary:').at(-1); level = { lufs: +s.match(/I:\s+(-?[\d.]+)/)[1], peak: +s.match(/Peak:\s+(-?[\d.]+)/)[1] }; if (level.peak <= -1) break; if (round === 5) throw new Error('The coded sound peaks above -1 dBTP.'); ceiling -= Math.min(0.8, level.peak + 1.15);
}
run('ffmpeg', ['-y', '-loglevel', 'error', '-i', picture, '-i', coded, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-map_metadata', '-1', '-movflags', '+faststart', out]);
console.log(`${out}: ${level.lufs} LUFS, peak ${level.peak} dBTP`);
