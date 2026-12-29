#!/usr/bin/env node
// node tools/audio/check-music.mjs [folder]   Measures the score and the room sound. With a folder it also writes WAV files and pictures there (needs FFmpeg).
import { readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createReel } from '../../src/animation/reel.js';
import { PIECES } from '../../src/constants.js';
import { SR } from '../../src/audio/dsp.js';
import { compose, renderMusic, INSTRUMENTS, hertz, midi } from '../../src/audio/music.js';
import { renderRoom } from '../../src/audio/room.js';
import { writeWav } from './wav.mjs';

// The timing blocks are read from the piece files, because the pieces themselves need a browser to be built.
const T = Object.fromEntries(PIECES.map((p) => { const text = readFileSync(new URL(`../../src/pieces/${p}.js`, import.meta.url), 'utf8').match(/timing: (\{ move[^}]*\})/)[1]; return [p, new Function(`return (${text})`)()]; }));
const film = createReel((c) => T[c.type]), problems = [], fail = (ok, text) => { if (!ok) problems.push(text); }, dB = (x) => 20 * Math.log10(Math.max(x, 1e-9)), pct = (list, q) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(q * list.length))], f1 = (x) => x.toFixed(1);
fail(Math.abs(film.duration - 144.8) < 0.1, `duration ${film.duration}`);
const { notes, sections, hits } = compose(film);
console.log(`film ${film.duration.toFixed(3)} s, ${notes.length} notes`);

// ---------- cuts, tempo, space for the blows
console.log('\nsection   beats  bpm lowest..highest  cuts on a beat, on a bar line');
for (const s of sections) {
  const v = []; for (let b = 0; b < s.total; b += 0.5) v.push(120 / (4 * (s.time(b + 0.5) - s.time(b)))); let beat = 0, bar = 0;
  for (const shot of s.shots) { const k = Array.from({ length: s.total + 1 }, (_, i) => i).find((i) => Math.abs(s.time(i) - shot.start) < 1e-6); if (k !== undefined) beat++; if (s.bars.some((b) => Math.abs(b - k) < 1e-6)) bar++; }
  console.log(`${s.name.padEnd(9)} ${String(s.total).padStart(4)}   ${f1(60 * s.total / (s.time(s.total) - s.time(0)))}  ${f1(Math.min(...v))}..${f1(Math.max(...v))}   ${beat} and ${bar} of ${s.shots.length}`); fail(beat === s.shots.length, `${s.name}: a cut is off the beat`);
}
const near = notes.filter((n) => hits.some((h) => n.t > h - 0.1 && n.t < h + 0.3)); console.log(`\nnotes that start from 0.1 s before to 0.3 s after a blow: ${near.length}${near.length ? ` (${near.map((n) => `${n.section} ${n.part} ${n.name} beat ${n.beat.toFixed(2)}`).join(', ')})` : ''}`); fail(!near.length, 'a note lands on a blow');
const late = notes.map((n) => (n.t - n.score) * 1000); console.log(`playing against the score: median ${f1(pct(late, 0.5))} ms, 5..95% ${f1(pct(late, 0.05))}..${f1(pct(late, 0.95))} ms (rolled chords included)`);

// ---------- harmony: chord notes, resolutions, parallels between the outer voices
const KIND = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], dim: [0, 3, 6], m7b5: [0, 3, 6, 10] };
let inside = 0, step = 0; const odd = [], parallel = [];
for (const s of sections) {
  const mine = notes.filter((n) => n.section === s.name && n.midi !== null), parts = new Map(); for (const n of mine) parts.set(n.part, [...(parts.get(n.part) ?? []), n]);
  const chordAt = (b) => { const c = s.chords.findLast((q) => q.beat <= b + 1e-6); if (!c || b >= c.beat + c.beats - 1e-6) return null; const [, root, kind] = c.name.match(/^([A-G][#b]?)(.*)$/); return { name: c.name, set: KIND[kind].map((i) => (midi(`${root}4`) + i) % 12) }; };
  for (const [part, list] of parts) for (const [i, n] of list.entries()) { const c = chordAt(n.beat); if (!c || c.set.includes(n.midi % 12)) { inside++; continue; } const close = (q) => q && q.beat !== n.beat && Math.abs(q.midi - n.midi) <= 2; if (close(list[i + 1]) || close(list[i - 1])) step++; else odd.push(`${s.name} ${part} ${n.name} over ${c.name} at beat ${n.beat.toFixed(2)}`); }
  const at = (list, b) => list.filter((n) => n.beat <= b + 1e-6 && n.beat + n.beats > b + 1e-6), pick = (b, high) => { const l = at(mine.filter((n) => (high ? ['melody', 'song'] : ['bass', 'low']).includes(n.part)), b).map((n) => n.midi); return l.length ? (high ? Math.max(...l) : Math.min(...l)) : null; };
  const beats = [...new Set(mine.map((n) => n.beat))].sort((a, b) => a - b); let was = null;
  for (const b of beats) { const m = pick(b, true), l = pick(b, false), now = m === null || l === null ? null : [m, l]; if (now && was && now[0] !== was[0] && now[1] !== was[1] && Math.abs(now[0] - now[1]) % 12 === Math.abs(was[0] - was[1]) % 12 && [0, 7].includes(Math.abs(now[0] - now[1]) % 12) && Math.sign(now[0] - was[0]) === Math.sign(now[1] - was[1])) parallel.push(`${s.name} beat ${b.toFixed(2)}`); was = now; }
}
console.log(`\nharmony: ${inside} chord notes, ${step} passing or neighbour notes, ${odd.length} left by leap${odd.length ? `:\n  ${odd.join('\n  ')}` : ''}\nparallel fifths or octaves between tune and bass: ${parallel.length} ${parallel.join(', ')}`);

// ---------- tuning and attack of every pitch that is used
const tone = (x, f, at, len) => { const n = Math.round(len * SR), o = Math.round(at * SR), a = 2 * Math.PI * f / SR, ca = Math.cos(a), sa = Math.sin(a), b = 2 * Math.PI / n, cb = Math.cos(b), sb = Math.sin(b); let re = 0, im = 0, c = 1, d = 0, e = 1, g = 0; for (let i = 0; i < n; i++) { const v = (x[o + i] ?? 0) * (0.5 - 0.5 * e); re += v * c; im -= v * d; const c1 = c * ca - d * sa; d = c * sa + d * ca; c = c1; const e1 = e * cb - g * sb; g = e * sb + g * cb; e = e1; } return [re, im, Math.hypot(re, im) * 4 / n]; };
function pitch(x, f, at = 0.12, len = 0.4, gap = 0.04) { const [a, b] = tone(x, f, at, len), [c, d] = tone(x, f, at + gap, len); let turn = Math.atan2(d, c) - Math.atan2(b, a) - 2 * Math.PI * f * gap; turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI)); return 1200 * Math.log2(1 + turn / (2 * Math.PI * gap * f)); }
console.log('\ninstrument  pitches  range        cents off: mean, worst   speaks after (ms, half level)');
for (const inst of Object.keys(INSTRUMENTS)) {
  const used = [...new Set(notes.filter((n) => n.inst === inst && n.midi !== null).map((n) => n.midi))].sort((a, b) => a - b); if (!used.length) continue; const off = [], speak = [];
  for (const m of used) { const x = new Float32Array(SR * 1.6); INSTRUMENTS[inst](x, 0, hertz(m), { dur: 1.1, vel: 0.8, bright: 1, seed: m * 77 + 5 }); off.push(pitch(x, hertz(m))); let top = 0; const env = []; for (let i = 0; i < 0.3 * SR; i += 96) { let e = 0; for (let k = 0; k < 480; k++) e += x[i + k] ** 2; env.push(Math.sqrt(e / 480)); } top = Math.max(...env); speak.push(env.findIndex((e) => e > top / 2) * 2); }
  const worst = off.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)); console.log(`${inst.padEnd(11)} ${String(used.length).padStart(4)}     ${f1(hertz(used[0])).padStart(6)}..${f1(hertz(used.at(-1))).padEnd(7)} ${(off.reduce((a, b) => a + b) / off.length).toFixed(2).padStart(6)} ${worst.toFixed(2).padStart(6)}            ${pct(speak, 0.5)}`); fail(Math.abs(worst) < 6, `${inst} is ${worst.toFixed(1)} cents off`);
}

// ---------- the finished sound
function measure(name, render, top) {
  const t0 = performance.now(), [l, r] = render(film), secs = (performance.now() - t0) / 1000, n = l.length; let peak = 0, dcL = 0, dcR = 0, ll = 0, rr = 0, lr = 0, jump = 0, bad = 0;
  for (let i = 0; i < n; i++) { peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i])); dcL += l[i]; dcR += r[i]; ll += l[i] ** 2; rr += r[i] ** 2; lr += l[i] * r[i]; if (i) jump = Math.max(jump, Math.abs(l[i] - l[i - 1])); if (!Number.isFinite(l[i] + r[i])) bad++; }
  const mono = (ll + rr + 2 * lr) / 4 / n, stereo = (ll + rr) / 2 / n;
  console.log(`\n${name}: rendered in ${f1(secs)} s, ${(n / SR).toFixed(4)} s long, peak ${peak.toFixed(3)}, level ${f1(10 * Math.log10(stereo))} dBFS, DC ${(dcL / n).toExponential(1)} ${(dcR / n).toExponential(1)}, largest step ${jump.toFixed(3)}, last sample ${l[n - 1]} ${r[n - 1]}`);
  console.log(`  left minus right ${f1(10 * Math.log10(ll / rr))} dB, correlation ${(lr / Math.sqrt(ll * rr)).toFixed(2)}, mono loses ${f1(10 * Math.log10(stereo / mono))} dB`);
  fail(n === Math.round(film.duration * SR), `${name}: wrong length`); fail(peak <= top && !bad, `${name}: peak or bad samples`); fail(Math.abs(dcL / n) < 1e-4 && Math.abs(dcR / n) < 1e-4, `${name}: DC`); fail(l[n - 1] === 0 || Math.abs(l[n - 1]) < 1e-4, `${name}: does not end in silence`);
  const w = Math.round(0.1 * SR), low = []; let run = 0, longest = 0, where = 0; for (let i = 0; i + w < n; i += w) { let e = 0; for (let k = i; k < i + w; k++) e += (l[k] ** 2 + r[k] ** 2) / 2; const v = 10 * Math.log10(e / w + 1e-12); low.push(v); if (v < -50 && i > SR * 0.3 && i < n - SR * 0.8) { run += 0.1; if (run > longest) { longest = run; where = i / SR; } } else run = 0; }
  return { l, r, low, longest, where };
}
const M = measure('music', renderMusic, 0.8), again = renderMusic(film); let same = true; for (let i = 0; i < M.l.length; i++) if (M.l[i] !== again[0][i] || M.r[i] !== again[1][i]) { same = false; break; } fail(same, 'two renders differ');
console.log(`  same twice: ${same}. Longest stretch below -50 dBFS: ${f1(M.longest)} s${M.longest ? ` near ${f1(M.where)} s` : ''}`);
const rms = (a, b) => { let e = 0; const i0 = Math.round(a * SR), i1 = Math.min(M.l.length, Math.round(b * SR)); for (let i = i0; i < i1; i++) e += (M.l[i] ** 2 + M.r[i] ** 2) / 2; return 10 * Math.log10(e / (i1 - i0) + 1e-12); };
console.log('  level per shot (dBFS):'); for (const s of sections) console.log(`  ${s.name.padEnd(9)} ${s.shots.map((q) => f1(rms(q.start, q.end))).join('  ')}`);
console.log(`  just before the blows ${hits.map((h) => f1(rms(h - 0.7, h - 0.2))).join(' ')}\n  0.3 s after them      ${hits.map((h) => f1(rms(h, h + 0.3))).join(' ')}`);
// Is each note of the tune there in the full mix? Its own pitch against the pitches a semitone away.
let clear = 0, count = 0; const hidden = {}; for (const n of notes) if (['melody', 'song'].includes(n.part) && n.dur > 0.18 && n.midi) { const f = hertz(n.midi), len = Math.min(n.dur * 0.9, 0.5), mix = M.l.subarray(Math.round((n.t + 0.03) * SR), Math.round((n.t + 0.03 + len) * SR)), v = tone(mix, f, 0, len)[2], side = Math.max(tone(mix, f * 2 ** (1 / 12), 0, len)[2], tone(mix, f / 2 ** (1 / 12), 0, len)[2]); count++; if (len < 4 / (f * 0.0595) || v > 1.6 * side) clear++; else hidden[n.section] = (hidden[n.section] ?? 0) + 1; }
console.log(`  tune notes that stand out at their own pitch in the mix: ${clear} of ${count} ${JSON.stringify(hidden)}`);

// When does each note of the tune really start in the full mix? The steepest rise at its own pitch, against the written time.
console.log('  tune onsets measured in the mix, against the score (ms): 10%, median, 90%');
for (const s of sections) { const d = []; for (const n of notes) if (n.section === s.name && ['melody', 'song'].includes(n.part) && n.midi) { const f = hertz(n.midi), len = Math.max(0.024, 6 / f), v = []; for (let t = -0.07; t < 0.09; t += 0.004) v.push(tone(M.l.subarray(Math.max(0, Math.round((n.score + t) * SR)), Math.round((n.score + t + len) * SR)), f, 0, len)[2]); let best = 0, at = 0; for (let i = 0; i + 3 < v.length; i++) if (v[i + 3] - v[i] > best) { best = v[i + 3] - v[i]; at = i; } if (best > 0.25 * Math.max(...v)) d.push((-0.07 + 0.004 * (at + 1.5) + len / 2) * 1000); } console.log(`  ${s.name.padEnd(9)} ${[0.1, 0.5, 0.9].map((q) => f1(pct(d, q)).padStart(6)).join(' ')}   ${d.length} notes`); }

const R = measure('room', renderRoom, 0.8), calm = R.low.slice(10, -12); console.log(`  0.1 s levels: 5% ${f1(pct(calm, 0.05))}, median ${f1(pct(calm, 0.5))}, 95% ${f1(pct(calm, 0.95))}, loudest ${f1(Math.max(...calm))} dBFS`);
// A loop would show as a second peak in the match of the level curve with itself. The clock is slower than the window, so slow shifts only.
{ const x = R.low.slice(20, -20), m = x.reduce((a, b) => a + b) / x.length, y = x.map((v) => v - m), e = y.reduce((a, b) => a + b * b, 0); let best = [0, 0]; for (let k = 30; k < y.length / 2; k++) { let c = 0; for (let i = 0; i + k < y.length; i++) c += y[i] * y[i + k]; c = c / e * y.length / (y.length - k); if (c > best[0]) best = [c, k / 10]; } console.log(`  strongest repeat of the level curve: ${best[0].toFixed(2)} at ${f1(best[1])} s (1 would be a loop)`); }

const dir = process.argv[2];
if (dir) {
  mkdirSync(dir, { recursive: true }); writeWav(`${dir}/music.wav`, [M.l, M.r]); writeWav(`${dir}/room.wav`, [R.l, R.r]);
  const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
  for (const s of sections) ff('-ss', String(s.shots[0].start), '-t', String(s.shots.at(-1).end - s.shots[0].start), '-i', `${dir}/music.wav`, '-lavfi', 'aformat=channel_layouts=mono,showspectrumpic=s=1500x620:stop=5000:scale=log:drange=75:win_func=hann', `${dir}/spec-${s.name}.png`);
  for (const n of ['music', 'room']) { ff('-i', `${dir}/${n}.wav`, '-lavfi', `showwavespic=s=1600x300:split_channels=1${n === 'room' ? ':scale=sqrt' : ''}`, '-frames:v', '1', `${dir}/wave-${n}.png`); ff('-i', `${dir}/${n}.wav`, '-lavfi', 'aformat=channel_layouts=mono,showspectrumpic=s=1600x500:stop=8000:scale=log:drange=100', `${dir}/spec-${n}.png`); }
}
console.log(problems.length ? `\nPROBLEMS\n  ${problems.join('\n  ')}` : '\nall checks passed'); process.exitCode = problems.length ? 1 : 0;
