#!/usr/bin/env node
// Makes all sound and puts it on the film. The picture is copied as it is, never drawn or encoded again.
//   node tools/audio/make-sound.mjs               the film's soundtrack, then the files for the page
//   --only=film | page                            one of the two
//   --wav=folder                                  also keep the uncompressed soundtrack and its parts there
// The film without sound stays in video/chess-film-silent.mp4. A freshly rendered chess-film.mp4 without sound takes its place.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { SR } from '../../src/audio/dsp.js';
import { FPS, reelCues, gameCues, plannedCues } from '../../src/audio/cues.js';
import { mix, master, loudness, truePeak, LEVELS } from '../../src/audio/mix.js';
import { renderMusic } from '../../src/audio/music.js';
import { renderRoom } from '../../src/audio/room.js';
import { createReel, ACTIONS } from '../../src/animation/reel.js';
import { createTimeline } from '../../src/animation/timeline.js';
import { SHOWCASE } from '../../src/animation/showcase.js';
import { actionPlan } from '../../src/app/character.js';
import { PIECES, COURTS } from '../../src/constants.js';
import { writeWav } from './wav.mjs';
import { TIMING, timingOf } from './timing.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), FILM = join(ROOT, 'video/chess-film.mp4'), SILENT = join(ROOT, 'video/chess-film-silent.mp4'), PAGE = join(ROOT, 'assets/audio');
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--(only|wav)=(.+)$/); if (!m) { console.error(`unknown argument ${a}`); process.exit(2); } return [m[1], m[2]]; }));
if (opt.only && !['film', 'page'].includes(opt.only)) { console.error('--only takes film or page'); process.exit(2); }
const tmp = mkdtempSync(join(tmpdir(), 'chess-sound-')); process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error(`${cmd} failed: ${r.error?.message ?? r.stderr.slice(-800)}`); return r; };
const ffmpeg = (...args) => run('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args]);
const probe = (file) => JSON.parse(run('ffprobe', ['-v', 'error', '-count_packets', '-show_streams', '-of', 'json', file]).stdout).streams;
const packets = (file) => createHash('sha256').update(ffmpeg('-loglevel', 'error', '-i', file, '-map', '0:v', '-c', 'copy', '-f', 'framemd5', '-').stdout).digest('hex');
/** What FFmpeg measures in a finished file. */
const measure = (file) => { const s = ffmpeg('-i', file, '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-').stderr.split('Summary:').at(-1), n = (re) => +s.match(re)[1]; return { lufs: n(/I:\s+(-?[\d.]+)/), range: n(/LRA:\s+(-?[\d.]+)/), peak: n(/Peak:\s+(-?[\d.]+)/) }; };
const say = (name, ch) => { const l = loudness(ch); console.log(`  ${name.padEnd(8)} ${l.integrated.toFixed(1)} LUFS, loudest 3 s ${l.short.toFixed(1)}, true peak ${truePeak(ch).toFixed(1)} dBTP`); };
const encode = (wav, rate, out) => ffmpeg('-loglevel', 'error', '-i', wav, '-c:a', 'aac', '-b:a', rate, '-ar', '48000', '-movflags', '+faststart', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', out);

const t0 = Date.now(), film = createReel(timingOf);
console.log('Main film');
const picture = existsSync(FILM) ? probe(FILM) : [], fresh = picture.length && !picture.some((s) => s.codec_type === 'audio'); // no sound yet: this is the picture itself
if (fresh && (!existsSync(SILENT) || packets(FILM) !== packets(SILENT))) { copyFileSync(FILM, `${SILENT}.part`); renameSync(`${SILENT}.part`, SILENT); console.log('  kept the film without sound as video/chess-film-silent.mp4'); }
if (!existsSync(SILENT)) throw new Error('There is no film yet. Run node tools/render-film.mjs first.');
const V = probe(SILENT).find((s) => s.codec_type === 'video'), frames = +V.nb_read_packets, seconds = frames / FPS;
if (Math.abs(seconds - film.duration) > 1 / FPS) throw new Error(`The picture lasts ${seconds.toFixed(3)} s but the script says ${film.duration.toFixed(3)} s. Render the picture again.`);
const cues = reelCues(film, timingOf), parts = mix({ cues, seconds, music: renderMusic(film), tone: renderRoom(film), leads: film.shots.filter((s) => s.kind === 'opening' || s.kind === 'ending').map((s) => [s.start, s.end]) }); console.log(`  ${cues.length} sounds`);
say('effects', parts.fx); say('music', parts.music); say('room', parts.room);

/** Sets the final level and codes it. The coder can push peaks a little past the limiter's ceiling: check the coded file and leave more room if so. */
function finish(parts, rate, file, fixed = null) {
  const wav = join(tmp, 'mix.wav'); let ceiling = LEVELS.ceiling;
  for (let round = 0; ; round++) { const out = parts.out.map((c) => c.slice()), { gain, taken } = master(out, { ceiling, gain: fixed }); writeWav(wav, out); encode(wav, rate, file); const level = measure(file); if (level.peak <= -1) return { ...level, gain, taken, wav }; if (round === 5) throw new Error('The coded sound peaks above -1 dBTP.'); ceiling -= Math.min(0.8, level.peak + 1.15); }
}
const coded = join(tmp, 'film.m4a'), done = finish(parts, '320k', coded), { gain } = done; console.log(`  mix      ${done.lufs} LUFS, range ${done.range} LU, true peak ${done.peak} dBTP after coding. Gain ${gain.toFixed(1)} dB, limiter at most ${done.taken.toFixed(1)} dB`);
if (opt.wav) { mkdirSync(opt.wav, { recursive: true }); copyFileSync(done.wav, join(opt.wav, 'film.wav')); for (const k of ['fx', 'music', 'room']) writeWav(join(opt.wav, `${k}.wav`), parts[k]); }

if (opt.only !== 'page') {
  const next = join(ROOT, 'video/.chess-film-sound.part.mp4');
  try {
    ffmpeg('-loglevel', 'error', '-i', SILENT, '-i', coded, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', next);
    const streams = probe(next), v = streams.find((s) => s.codec_type === 'video'), a = streams.find((s) => s.codec_type === 'audio'), off = Math.abs(+a.duration - +v.duration), same = packets(next) === packets(SILENT);
    if (!same) throw new Error('The picture changed on the way.'); if (+v.nb_read_packets !== frames) throw new Error('Frames are missing.');
    if (off > 1 / FPS || Math.abs(+a.start_time - +v.start_time) > 0.001) throw new Error(`Sound and picture differ by ${off.toFixed(3)} s.`); if (a.codec_name !== 'aac' || a.sample_rate !== '48000' || a.channels !== 2) throw new Error('Unexpected sound format.');
    renameSync(next, FILM); console.log(`  video/chess-film.mp4: ${frames} frames, picture packets identical, picture ${(+v.duration).toFixed(3)} s, sound ${(+a.duration).toFixed(3)} s, ${Math.round(a.bit_rate / 1000)} kbit/s`);
  } finally { rmSync(next, { force: true }); }
}

if (opt.only !== 'film') {
  console.log('Files for the page'); const build = join(tmp, 'page'), index = { film: { file: 'film.m4a', length: seconds }, game: null, pieces: {} }; mkdirSync(build);
  const own = finish(parts, '192k', join(build, 'film.m4a')); console.log(`  film: ${own.lufs} LUFS, true peak ${own.peak} dBTP`);
  const game = createTimeline(SHOWCASE, timingOf), gc = gameCues(game), g = mix({ cues: gc, seconds: game.duration, music: gameMusic(game), tone: renderRoom({ ...film, duration: game.duration }) }); const gm = finish(g, '192k', join(build, 'game.m4a')); index.game = { file: 'game.m4a', length: game.duration }; console.log(`  short game: ${gc.length} sounds, ${gm.lufs} LUFS, true peak ${gm.peak} dBTP`);
  for (const type of PIECES) for (const court of COURTS) { // one file per piece, its six actions one after the other
    const all = [], actions = {}; let at = 0.1;
    for (const { id } of ACTIONS) { const plan = actionPlan(type, court, id, TIMING[type], TIMING.pawn), length = plan.length + 0.6; for (const c of plannedCues(type, court, id, plan)) all.push({ ...c, t: c.t + at, until: c.until + at }); actions[id] = [+at.toFixed(4), +length.toFixed(4)]; at += length + 0.2; }
    const file = `${type}-${court}.m4a`; finish(mix({ cues: all, seconds: at }), '160k', join(build, file), gain); index.pieces[`${type}-${court}`] = { file, actions };
  }
  const files = readdirSync(build).sort(), mark = createHash('sha256'); for (const f of files) mark.update(readFileSync(join(build, f))); index.version = mark.digest('hex').slice(0, 10);
  mkdirSync(PAGE, { recursive: true }); for (const f of files) copyFileSync(join(build, f), join(PAGE, f)); writeFileSync(join(PAGE, 'index.json'), `${JSON.stringify(index, null, 1)}\n`); console.log(`  ${files.length} files in assets/audio`);
}
console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

/** The short game borrows the opening music: the film's score, cut to its own length and faded out. */
function gameMusic(game) {
  const n = Math.round(game.duration * SR), fade = 2.5 * SR; return renderMusic(film).map((c) => { const x = c.slice(0, n); for (let i = 0; i < fade; i++) x[n - 1 - i] *= i / fade; return x; });
}
