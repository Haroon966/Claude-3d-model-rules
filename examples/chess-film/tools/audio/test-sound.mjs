#!/usr/bin/env node
// node tools/audio/test-sound.mjs   Checks the cues, the sounds, the mix and the finished files by measuring them.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SR } from '../../src/audio/dsp.js';
import { FPS, VOICES, reelCues, gameCues, plannedCues, contactAt } from '../../src/audio/cues.js';
import { mix, voice, loudness, truePeak, limit } from '../../src/audio/mix.js';
import { createReel, ACTIONS } from '../../src/animation/reel.js';
import { createTimeline } from '../../src/animation/timeline.js';
import { startingCast } from '../../src/animation/chess.js';
import { SHOWCASE } from '../../src/animation/showcase.js';
import { actionPlan } from '../../src/app/character.js';
import { PIECES, COURTS } from '../../src/constants.js';
import { TIMING, timingOf } from './timing.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), film = createReel(timingOf), cues = reelCues(film, timingOf), game = createTimeline(SHOWCASE, timingOf), short = gameCues(game), problems = [], check = (ok, text) => { if (!ok) problems.push(text); };
const same = (list) => JSON.stringify(list), BLOW_GAIN = 0.8, FRAME = 1 / FPS;

// ---------- every action of all twelve pieces has cues, in the film and in the character view
for (const type of PIECES) for (const court of COURTS) for (const { id: action } of ACTIONS) {
  const own = cues.filter((c) => c.type === type && c.court === court && c.action === action && film.shots[c.shot].type === type && film.shots[c.shot].action === action); check(own.length, `film: ${court} ${type} ${action} has no sound`);
  const plan = actionPlan(type, court, action, TIMING[type], TIMING.pawn), list = plannedCues(type, court, action, plan); check(list.some((c) => c.type === type), `character view: ${court} ${type} ${action} has no sound`);
  check(list.every((c) => c.t >= 0 && c.t < plan.length + 0.2), `character view: ${court} ${type} ${action} has a sound outside the action`);
  if (action === 'attack') check(list.some((c) => c.type === type && c.gain >= BLOW_GAIN && Math.abs(c.t - plan.wait - plan.hit) <= FRAME), `character view: ${court} ${type}: the blow is not on the contact`);
}
// ---------- blows land on the contact, struck pawns fall, and fallen pieces are set up again
const attacks = film.shots.filter((s) => s.action === 'attack'); assert.equal(attacks.length, 12);
for (const s of attacks) {
  const [a, pawn] = s.actors, hit = s.start + a.act.from + contactAt(s.type, a.act.dur, TIMING[s.type]); assert.ok(Math.abs(hit - s.start - pawn.act.from) < 1e-9);
  const blow = cues.filter((c) => c.id === a.id && c.shot === film.shots.indexOf(s) && c.gain >= BLOW_GAIN).sort((x, y) => Math.abs(x.t - hit) - Math.abs(y.t - hit))[0]; check(blow && Math.abs(blow.t - hit) <= FRAME, `film: ${a.id} ${s.type}: blow at ${blow?.t.toFixed(3)}, contact at ${hit.toFixed(3)}`);
  check(cues.some((c) => c.id === pawn.id && c.shot === film.shots.indexOf(s) && c.t > hit + 0.3), `film: the pawn struck by ${a.id} falls without a sound`);
  if (blow) { const x = voice(blow), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), at = x.findIndex((v) => Math.abs(v) > top * 0.25) / SR; check(at <= FRAME, `${s.type} ${blow.sound}: speaks only after ${(at * 1000).toFixed(0)} ms`); }
}
// ---------- time origins: look from the first movement of the eyes, struck pawns stay down, crowds are told apart
for (const s of film.shots.filter((q) => q.action === 'look')) for (const a of s.actors) {
  const { type } = s, court = a.id[1] < '5' ? 'hearth' : 'tide', own = cues.filter((c) => c.id === a.id && c.shot === film.shots.indexOf(s)), variant = startingCast().find((c) => c.id === a.id).variant, idle = film.stateAt(s.start + a.eyes.from).pieces[a.id].idle, raw = VOICES[type].cues({ court, action: 'look', dur: a.eyes.dur, variant, idle });
  const from = ['bishop', 'knight'].includes(type) ? 0 : a.eyes.from; for (const c of raw) check(s.start + from + c.t >= s.end - 0.03 || own.some((o) => o.sound === c.sound && Math.abs(o.t - s.start - from - c.t) < 1e-6), `film: ${a.id} ${type} look: ${c.sound} is off its time`);
}
for (const s of attacks) { const v = s.actors[1]; check(!cues.some((c) => c.id === v.id && c.shot === film.shots.indexOf(s) && c.t > s.start + v.act.from + v.act.dur + 0.03), `film: the pawn struck by ${s.type} is heard getting up`); }
for (const type of PIECES) for (const court of COURTS) { const plan = actionPlan(type, court, 'attack', TIMING[type], TIMING.pawn); check(!plannedCues(type, court, 'attack', plan).some((c) => c.court !== court && c.t > plan.wait + plan.hit + plan.foe + 0.03), `character view: the pawn struck by ${type} is heard getting up`); }
for (const s of film.shots.filter((q) => q.action === 'captured')) for (const a of s.actors) check(cues.some((c) => c.id === a.id && c.shot === film.shots.indexOf(s) && c.t > s.start + a.act.from + a.act.dur + a.act.hold), `film: ${a.id} is set up again without a sound`);
const mated = short.filter((c) => c.id === 'e8'); check(mated.length && mated.every((c) => c.t <= 26.6 + 2.8 + 0.05), 'short game: the king stays down but is heard getting up');
for (const [id, list] of game.actions) for (const a of list) check(short.some((c) => c.id === id && c.action === a.name && c.t >= a.start - 1e-6 && c.t <= a.end + 0.1), `short game: ${id} ${a.name} has no sound`);
for (const kind of ['parade', 'ending']) { const s = film.shots.find((q) => q.kind === kind), i = film.shots.indexOf(s), own = cues.filter((c) => c.shot === i); check(own.length > 5, `film: ${kind} is empty`); check(own.every((c) => own.filter((q) => q.t >= c.t && q.t < c.t + 0.16).length <= 6), `film: too many sounds at once in the ${kind}`); console.log(`${kind}: ${own.length} sounds from ${new Set(own.map((c) => c.id)).size} pieces`); }

// ---------- the sounds themselves
const used = new Map(); for (const c of [...cues, ...short]) used.set(`${c.type} ${c.court} ${c.sound} ${c.seed}`, c);
for (const type of PIECES) for (const court of COURTS) for (const sound of Object.keys(VOICES[type].SOUNDS)) used.set(`${type} ${court} ${sound} 1`, { type, court, sound, seed: 1 });
let made = 0; for (const [name, c] of used) {
  const x = voice(c); made++; let top = 0, sum = 0, bad = false; for (const v of x) { if (!Number.isFinite(v)) bad = true; top = Math.max(top, Math.abs(v)); sum += v; }
  check(x instanceof Float32Array && x.length > SR * 0.01, `${name}: no usable sound`); check(!bad, `${name}: broken numbers`); check(top > 0.5 && top <= 0.95, `${name}: peak ${top.toFixed(2)}`); check(Math.abs(sum / x.length) < 0.01, `${name}: DC offset ${(sum / x.length).toFixed(3)}`); check(Math.abs(x[0]) < 0.12 && Math.abs(x.at(-1)) < 0.01, `${name}: starts or ends with a click`);
}
for (const c of [...cues, ...short]) check(c.gain > 0 && c.gain <= 1 && Math.abs(c.pan) <= 1 && c.near > 0 && c.t >= 0, `bad cue ${same(c)}`);

// ---------- the same every time
assert.equal(same(reelCues(createReel(timingOf), timingOf)), same(cues)); for (const type of PIECES) for (const [sound, make] of Object.entries(VOICES[type].SOUNDS)) { const [a, b] = [make(3, 'tide'), make(3, 'tide')]; check(a.length === b.length && a.every((v, i) => v === b[i]), `${type} ${sound}: differs from one run to the next`); }
const part = cues.filter((c) => c.t < 18), A = mix({ cues: part, seconds: 18 }), B = mix({ cues: part, seconds: 18 }), hash = (m) => createHash('sha256').update(m.out[0]).update(m.out[1]).digest('hex'); check(hash(A) === hash(B), 'the mix differs from one run to the next');
// the meter and the limiter: a 997 Hz tone at -20 dBFS in both channels is -20 LUFS + 3 - 3; a limited burst stays under the ceiling
const tone = [0, 1].map(() => Float32Array.from({ length: SR * 5 }, (_, i) => 0.1 * Math.sin(2 * Math.PI * 997 * i / SR))); assert.ok(Math.abs(loudness(tone).integrated + 20) < 0.1); const hot = tone.map((c) => c.map((v, i) => v * (i % SR < 4000 ? 18 : 5))); limit(hot, -1.6); assert.ok(truePeak(hot) <= -1.55);

// ---------- the finished files
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { maxBuffer: 1 << 29, ...o }), decode = (file) => { const b = run('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a', '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-']).stdout, x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); return [0, 1].map((e) => Float32Array.from({ length: x.length / 2 }, (_, i) => x[i * 2 + e])); };
const levels = (name, ch, target) => { const l = loudness(ch), p = truePeak(ch); console.log(`${name}: ${l.integrated.toFixed(1)} LUFS, true peak ${p.toFixed(1)} dBTP`); check(p <= -0.95, `${name}: peaks at ${p.toFixed(2)} dBTP`); if (target) check(Math.abs(l.integrated - target) < 0.7, `${name}: ${l.integrated.toFixed(1)} LUFS`); };
const gaps = (name, ch, from, to) => { const w = SR / 10; for (let i = Math.round(from * SR); i + w * 5 <= to * SR; i += w) { let s = 0; for (let k = i; k < i + w * 5; k++) s += ch[0][k] ** 2 + ch[1][k] ** 2; if (s / (w * 10) < 1e-7) { check(false, `${name}: silent at ${(i / SR).toFixed(1)} s`); return; } } };
const offs = [], video = `${ROOT}video/chess-film.mp4`; if (existsSync(video)) {
  const streams = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', video]).stdout).streams, v = streams.find((s) => s.codec_type === 'video'), a = streams.find((s) => s.codec_type === 'audio'); check(a, 'video/chess-film.mp4 has no sound');
  if (a) {
    check(Math.abs(a.duration - v.duration) <= FRAME, 'video: sound and picture differ in length'); check(+v.nb_frames === Math.round(film.duration * FPS), 'video: wrong number of frames'); const ch = decode(video); levels('film', ch, -16); gaps('film', ch, 0.8, film.duration - 1.2);
    for (const s of attacks) { // find the blow in the finished file by its own waveform, low tones taken out, and compare with the picture's contact
      const hit = s.start + s.actors[1].act.from, c = cues.filter((q) => q.id === s.actors[0].id && q.shot === film.shots.indexOf(s) && q.gain >= BLOW_GAIN).sort((x, y) => Math.abs(x.t - hit) - Math.abs(y.t - hit))[0], x = voice(c), n = Math.round(0.06 * SR), o = Math.round(hit * SR); let best = 0, at = 0;
      for (let d = -4800; d <= 4800; d += 2) { let v = 0; for (let i = 1; i < n; i++) v += (x[i] - x[i - 1]) * (ch[0][o + d + i] + ch[1][o + d + i] - ch[0][o + d + i - 1] - ch[1][o + d + i - 1]); if (v > best) { best = v; at = d / SR; } } check(best > 0 && Math.abs(at) <= FRAME, `film file: ${s.type} blow ${(at * 1000).toFixed(0)} ms from the contact`); offs.push(Math.abs(at * 1000));
    } console.log(`blows in the finished film: at most ${Math.max(...offs).toFixed(1)} ms from the contact`);
    const hashOf = (f) => run('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v', '-c', 'copy', '-f', 'framemd5', '-']).stdout.toString(); check(hashOf(video) === hashOf(`${ROOT}video/chess-film-silent.mp4`), 'the picture differs from the silent film');
  }
}
const list = `${ROOT}assets/audio/index.json`; if (existsSync(list)) {
  const index = JSON.parse(readFileSync(list, 'utf8')), at = (f) => `${ROOT}assets/audio/${f}`; for (const e of [index.film, index.game]) levels(e.file, decode(at(e.file)), -16); check(Math.abs(index.film.length - film.duration) < FRAME && Math.abs(index.game.length - game.duration) < FRAME, 'page files have another length than the films');
  for (const type of PIECES) for (const court of COURTS) { const e = index.pieces[`${type}-${court}`], ch = decode(at(e.file)); check(truePeak(ch) <= -0.95, `${e.file}: too hot`); for (const { id } of ACTIONS) { const [t, n] = e.actions[id], x = ch.map((c) => c.subarray(Math.round(t * SR), Math.round((t + n) * SR))), top = truePeak(x); check(Math.abs(n - 0.6 - actionPlan(type, court, id, TIMING[type], TIMING.pawn).length) < 1e-3, `${e.file}: ${id} has old timing`); check(top > -45, `${e.file}: ${id} is silent (${top.toFixed(0)} dB)`); } }
}
if (problems.length) { console.log(`${problems.length} problems`); for (const p of problems.slice(0, 60)) console.log(`  ${p}`); process.exit(1); }
console.log(`ok: ${cues.length} film cues, ${short.length} short game cues, ${made} sounds, 12 blows on the contact`);
