#!/usr/bin/env node
// node tools/audio/check-bishop-knight.mjs [folder]
// 1. Renders every bishop and knight sound for both courts with several seeds and measures it. 2. Poses the finished figures through the
// film's own timeline and compares the contacts seen there with cues(). With a folder: also writes WAV files and spectrograms (needs ffmpeg).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SR } from '../../src/audio/dsp.js';
import { writeWav } from './wav.mjs';

const ROOT = new URL('../../', import.meta.url), out = process.argv[2], SEEDS = [1, 2, 3, 100, 501], COURTS = ['hearth', 'tide'], FRAME = 1 / 30;
const files = { bishop: await import('../../src/audio/pieces/bishop.js'), knight: await import('../../src/audio/pieces/knight.js') };
/** Sounds that swell in on purpose. Everything else must start within 2 ms. */
const SWELLS = new Set(['leanCreak', 'glide', 'glideShort', 'glideLong', 'swish', 'rise', 'cloth', 'flourish', 'gather', 'heave', 'leap', 'dive', 'sway', 'toss', 'tack', 'snort', 'breath']);

// ---------- measuring
function power(x) { // whole sound, zero padded, radix 2
  let n = 1; while (n < x.length) n *= 2; const a = new Float64Array(n), b = new Float64Array(n); a.set(x);
  for (let i = 1, j = 0; i < n; i++) { let k = n >> 1; for (; j & k; k >>= 1) j ^= k; j ^= k; if (i < j) [a[i], a[j]] = [a[j], a[i]]; }
  for (let l = 2; l <= n; l *= 2) for (let k = 0; k < l / 2; k++) { const c = Math.cos(-2 * Math.PI * k / l), s = Math.sin(-2 * Math.PI * k / l); for (let i = k; i < n; i += l) { const j = i + l / 2, u = a[j] * c - b[j] * s, v = a[j] * s + b[j] * c; a[j] = a[i] - u; b[j] = b[i] - v; a[i] += u; b[i] += v; } }
  return { hz: SR / n, P: Float64Array.from({ length: n / 2 }, (_, i) => a[i] * a[i] + b[i] * b[i]) };
}
const level = (x, ms = 5) => { const n = Math.round(ms / 1000 * SR), e = []; for (let i = 0; i < x.length; i += n) { let s = 0, c = 0; for (let k = i; k < i + n && k < x.length; k++, c++) s += x[k] * x[k]; e.push(Math.sqrt(s / c)); } return e; };
function measure(x) {
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), dc = x.reduce((s, v) => s + v, 0) / x.length, onset = x.findIndex((v) => Math.abs(v) > 0.1 * peak) / SR * 1000, { P, hz } = power(x);
  let sum = 0, mean = 0; P.forEach((p, i) => { sum += p; mean += p * i * hz; });
  // narrow: most energy inside any 30 Hz. Near 1 for a beep. flat: spectral flatness of 80 to 8000 Hz in 60 bands. Near 1 for white noise.
  const w = Math.max(1, Math.round(30 / hz)); let run = 0, best = 0; for (let i = 0; i < P.length; i++) { run += P[i] - (i >= w ? P[i - w] : 0); best = Math.max(best, run); }
  const bands = Array.from({ length: 60 }, (_, i) => { const a = 80 * 100 ** (i / 60), b = 80 * 100 ** ((i + 1) / 60); let s = 1e-12, n = 0; for (let k = Math.floor(a / hz); k <= b / hz; k++, n++) s += P[k]; return s / n; });
  const flat = Math.exp(bands.reduce((s, v) => s + Math.log(v), 0) / 60) / (bands.reduce((s, v) => s + v, 0) / 60), e = level(x), top = Math.max(...e), at = e.indexOf(top), tail = e.findLastIndex((v) => v > top * 0.1);
  return { ms: x.length / SR * 1000, peak, dc, rms: Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length), onset, centroid: mean / sum, crest: at * 5, decay: (tail - at) * 5, narrow: best / sum, flat, ends: Math.max(Math.abs(x[0]), Math.abs(x.at(-1))), bands: bands.map((b) => Math.log10(b / sum + 1e-9)), shape: Array.from({ length: 16 }, (_, i) => (e[Math.floor(i * e.length / 16)] ?? 0) / top) };
}
/** Strength of the envelope's beat between 12 and 40 Hz: where it is, and its share of all envelope movement below 60 Hz. */
function flutter(x) { const e = level(x, 4), m = e.reduce((a, b) => a + b) / e.length; let best = 0, at = 0, all = 0; for (let f = 2; f < 60; f += 0.5) { let a = 0, b = 0; e.forEach((v, i) => { const q = 2 * Math.PI * f * i * 0.004; a += (v - m) * Math.cos(q); b += (v - m) * Math.sin(q); }); const p = a * a + b * b; all += p; if (f >= 12 && f < 40 && p > best) { best = p; at = f; } } return { at, share: best * 6 / all }; }

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]), rows = [];
if (out) mkdirSync(out, { recursive: true });
console.log('sound                      ms  peak   rms  onset ms  centroid Hz (seeds)   loudest ms  -20 dB ms  narrow  flat');
for (const [type, { SOUNDS }] of Object.entries(files)) for (const [name, make] of Object.entries(SOUNDS)) for (const court of COURTS) {
  const xs = SEEDS.map((s) => make(s, court)), all = xs.map(measure), id = `${type} ${name} ${court}`, mean = (k) => all.reduce((s, m) => s + m[k], 0) / all.length, worst = (k) => Math.max(...all.map((m) => m[k]));
  assert.ok(same(xs[0], make(SEEDS[0], court)), `${id}: same seed, same sound`); assert.ok(!same(xs[0], xs[1]), `${id}: seeds differ`);
  for (const [i, m] of all.entries()) {
    assert.ok(xs[i].every(Number.isFinite), id); assert.ok(Math.abs(m.peak - 0.9) < 1e-3, `${id}: peak ${m.peak}`); assert.ok(Math.abs(m.dc) < 1e-3, `${id}: DC ${m.dc}`); assert.ok(m.ends < 1e-3, `${id}: ends at ${m.ends}`);
    const close = xs[i].slice(-Math.round(0.002 * SR)).reduce((a, v) => Math.max(a, Math.abs(v)), 0); assert.ok(close < 0.02, `${id}: cut off at ${close}`);
    if (!SWELLS.has(name)) assert.ok(m.onset < 2, `${id}: starts after ${m.onset} ms`);
    assert.ok(m.narrow < 0.6, `${id}: too close to a beep, ${m.narrow}`); assert.ok(m.flat < 0.6, `${id}: too close to plain noise, ${m.flat}`);
  }
  const row = { type, name, court, id, m: all[0], all }; rows.push(row);
  console.log(`${id.padEnd(24)} ${mean('ms').toFixed(0).padStart(4)}  ${mean('peak').toFixed(2)}  ${mean('rms').toFixed(3)}  ${worst('onset').toFixed(1).padStart(6)}  ${mean('centroid').toFixed(0).padStart(6)} (${all.map((m) => m.centroid.toFixed(0)).join(' ')})`.padEnd(88), `${mean('crest').toFixed(0).padStart(4)}  ${mean('decay').toFixed(0).padStart(7)}  ${worst('narrow').toFixed(2)}  ${mean('flat').toFixed(2)}`);
  if (/snort|breath/.test(name)) { const f = xs.map(flutter); console.log(`    envelope beat ${f.map((q) => q.at.toFixed(1)).join(' ')} Hz, share ${f.map((q) => q.share.toFixed(2)).join(' ')}`); }
  if (out) { const file = `${out}/${type}-${name}-${court}`; writeWav(`${file}.wav`, [xs[0]]); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${file}.wav`, '-lavfi', 'apad=whole_dur=1,atrim=0:1,showspectrumpic=s=360x220:legend=0:scale=log:start=0:stop=10000:drange=70', '-frames:v', '1', `${file}.png`]); }
}
// Nearest neighbour of each sound: spectrum in decades, envelope, and length. Compared with how far its own seeds are apart.
const gap = (a, b) => Math.sqrt(a.bands.reduce((s, v, i) => s + (Math.max(v, -5) - Math.max(b.bands[i], -5)) ** 2, 0) / 60) + Math.sqrt(a.shape.reduce((s, v, i) => s + (v - b.shape[i]) ** 2, 0) / 16) + Math.abs(Math.log2(a.ms / b.ms)) * 0.5;
console.log('\nClosest pairs (the same scale for seeds of one sound is about', (rows.reduce((s, r) => s + gap(r.all[0], r.all[1]), 0) / rows.length).toFixed(2) + ')');
const pairs = rows.flatMap((a, i) => rows.slice(i + 1).filter((b) => b.court === a.court).map((b) => [gap(a.m, b.m), a.id, b.id])).sort((a, b) => a[0] - b[0]); for (const [g, a, b] of pairs.slice(0, 8)) console.log(` ${g.toFixed(2)}  ${a} / ${b}`);
console.log('Hearth against Tide, smallest:', rows.filter((r) => r.court === 'hearth').map((r) => [gap(r.m, rows.find((q) => q.court === 'tide' && q.type === r.type && q.name === r.name).m), `${r.type} ${r.name}`]).sort((a, b) => a[0] - b[0]).slice(0, 5).map(([g, n]) => `${n} ${g.toFixed(2)}`).join(', '));

// ---------- the figures themselves
registerHooks({ resolve: (s, c, next) => next(s === 'three' ? new URL('vendor/three/three.module.js', ROOT).href : s, c) });
globalThis.fetch = async (u) => { const b = readFileSync(new URL(u)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const THREE = await import('three'), { createPiece } = await import('../../src/pieces/index.js'), { createReel } = await import('../../src/animation/reel.js'), { startingCast } = await import('../../src/animation/chess.js'), { BLOW } = await import('../../src/animation/timeline.js');
const pieces = new Map(), key = (c) => `${c.type}${c.court}${c.variant}`; for (const c of startingCast()) if (!pieces.has(key(c))) pieces.set(key(c), await createPiece(c.type, { court: c.court, variant: c.variant, quality: 'low', lod: 2 }));
const reel = createReel((c) => pieces.get(key(c)).timing), cast = new Map(startingCast().map((c) => [c.id, c])), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), DT = 1 / 480;

/** Poses one lead through its shot and returns curves over seconds from the start of the action. */
function watch(shot, a) {
  const c = cast.get(a.id), p = pieces.get(key(c)), v = p.pivots, from = a.act?.from ?? 0, rows = [], FOOT = new THREE.Vector3(-0.283, 0.131, 0.135); p.root.position.set(0, 0, 0); p.root.rotation.set(0, 0, 0); p.reset(); p.root.updateMatrixWorld(true);
  const foot = v.staff && c.type === 'bishop' ? v.staff.worldToLocal(v.body.localToWorld(FOOT.clone())) : null;
  for (let t = 0; from + t < shot.length - 1e-3; t += DT) {
    const s = reel.stateAt(shot.start + from + t).pieces[a.id], q = s.action; p.reset(); if (s.idle !== null) p.idle(s.idle); if (s.look?.amount > 0.001) p.lookAt(s.look.target, s.look.amount);
    if (q?.name === 'celebrate') p.celebrate(q.p); else if (q) p[q.name](q.p, { dx: q.dx, dz: q.dz, lift: q.lift });
    p.root.updateMatrixWorld(true); v.motion.matrixWorld.decompose(V, Q, S); const up = new THREE.Vector3(0, 1, 0).applyQuaternion(Q), lean = Math.acos(Math.min(1, up.y)) * 180 / Math.PI;
    rows.push({ t, lean, air: V.y - 0.36 * Math.hypot(up.x, up.z), staff: foot ? v.staff.localToWorld(foot.clone()).distanceTo(v.body.localToWorld(FOOT.clone())) : 0, ear: v.earL ? Math.max(Math.abs(v.earL.rotation.y), Math.abs(v.earR.rotation.y)) : 0 });
  }
  return rows;
}
// What counts as a contact in those curves, and the cue that must be there.
// Level: the first dip of the lean below tol degrees. An idle paw tap can run underneath a gesture and keep it a little above zero, 2.4 degrees at most.
const flat = (a, b, tol = 1.2) => (r) => r.find((q, i) => q.t >= a && q.t <= b && q.lean < tol && (r[i + 1]?.lean >= q.lean || q.lean < 0.02))?.t;
const down = (a, b) => (r) => r.find((q) => q.t >= a && q.t <= b && q.air < 0.004)?.t, off = (a, b) => (r) => r.find((q) => q.t >= a && q.t <= b && q.air > 0.02)?.t;
const planted = (a, b) => (r) => r.find((q) => q.t >= a && q.t <= b && q.staff < 0.004)?.t, lifted = (a, b) => (r) => r.find((q) => q.t >= a && q.t <= b && q.staff > 0.002)?.t;
const lies = (a, b) => (r) => r.filter((q) => q.t >= a && q.t <= b).reduce((m, q) => (q.lean > m.lean + 0.02 ? q : m), { lean: 0 }).t, flick = (a, b) => (r) => r.find((q) => q.t >= a && q.t <= b && q.ear > 0.05)?.t;
const EVENTS = {
  'bishop move': [['level again', 'setDown', flat(0.9, 1.15)], ['staff stands', 'ferrule', planted(1.1, 1.3)]],
  'bishop attack': [['level again', 'setDown', flat(1.2, 1.32)], ['staff stands', 'ferrule', planted(1.36, 1.6)]],
  'bishop captured': [['rim and body land', 'toppleRim', lies(1, 1.25)], ['mitre rests', 'toppleMitre', lies(1.3, 1.48)], ['stands again', 'setDown', flat(2.7, 2.85)]],
  'bishop celebrate': [['staff leaves base', 'flourish', lifted(0.1, 0.6)], ['first tap', 'ferrule', planted(1.3, 1.5)], ['second tap', 'ferrule', planted(1.68, 1.9)]],
  'knight idle': [['ear', 'ear', flick(0.3, 1.2)], ['paw', 'clop', flat(1.35, 1.6), 'hearth']],
  'knight look': [['paw', 'clop', flat(0.05, 0.3), 'hearth'], ['ear', 'ear', flick(0.3, 1.2), 'hearth']],
  'knight move': [['springs', 'kick', off(0.2, 0.4)], ['front edge lands', 'land', down(0.9, 1.2)], ['whole base lands', 'clop', flat(1.1, 1.25)]],
  'knight attack': [['springs', 'kick', off(0.4, 0.7)], ['front edge lands', 'land', down(0.9, 1.05)], ['whole base lands', 'clop', flat(1.02, 1.2)], ['stamp', 'clop', flat(1.38, 1.5)]],
  'knight captured': [['level for a moment', 'clop', flat(0.7, 0.9)], ['body lands', 'topple', lies(1.3, 1.5)], ['second landing', 'settle', (r) => r.filter((q) => q.t > 1.5 && q.t < 1.8).reduce((m, q) => (q.lean > m.lean ? q : m), { lean: 0 }).t], ['stands again', 'settle', flat(3.1, 3.3)]],
  'knight celebrate': [['first rear lands', 'clop', flat(0.8, 1.05, 2.5)], ['second rear lands', 'land', flat(1.6, 1.8)], ['tap one', 'clop', flat(1.98, 2.1)], ['tap two', 'clop', flat(2.18, 2.3)]],
};
console.log('\nContacts in seconds from the start of the action: seen on the posed figure, and the cue'); let bad = 0;
for (const [name, events] of Object.entries(EVENTS)) { const [type, action] = name.split(' ');
  for (const shot of reel.shots.filter((s) => s.type === type && s.action === action)) for (const a of shot.actors.filter((q) => !q.watches)) {
    const court = cast.get(a.id).court, seen = watch(shot, a), dur = a.act?.dur ?? shot.length, dist = a.act ? Math.hypot(...a.act.by) : 0, list = files[type].cues({ court, action, dur, dist });
    for (const [what, sound, find, only] of events) { if (only && only !== court) continue; const t = find(seen), c = list.filter((q) => q.sound === sound).sort((x, y) => Math.abs(x.t - t) - Math.abs(y.t - t))[0], d = c ? c.t - t : NaN, ok = Math.abs(d) <= FRAME; if (!ok) bad++; console.log(` ${name.padEnd(17)} ${court.padEnd(7)} ${what.padEnd(20)} seen ${t?.toFixed(3)}  ${sound.padEnd(12)} ${c?.t.toFixed(3)}  ${(d * 1000).toFixed(0).padStart(4)} ms ${ok ? '' : ' MORE THAN A FRAME'}`); }
  }
}
for (const type of ['bishop', 'knight']) for (const court of COURTS) {
  const T = pieces.get(`${type}${court}0`).timing, hit = T.attack * T.attackHit - BLOW[type].early, blow = files[type].cues({ court, action: 'attack', dur: T.attack, dist: 1.41 }).reduce((a, b) => (b.gain > a.gain ? b : a));
  assert.ok(Math.abs(blow.t - hit) < 1e-6, `${type}: the blow is at ${blow.t}, not ${hit}`);
  for (const [action, dur] of [['idle', 1.8], ['look', 1.95], ['move', T.move(2.24)], ['attack', T.attack], ['captured', T.captured], ['celebrate', T.celebrate]]) for (const struck of [undefined, 'pawn']) {
    const list = files[type].cues({ court, action, dur, dist: 2.24, struck }); assert.ok(list.length, `${type} ${action}`);
    for (const c of list) { assert.ok(files[type].SOUNDS[c.sound], c.sound); assert.ok(c.t >= 0 && c.gain > 0 && c.gain <= 1 && Number.isInteger(c.seed), `${type} ${action} ${c.sound}`); assert.ok(c.t < dur + (action === 'captured' && !struck ? 1.1 : 0), `${type} ${action} ${c.sound} is late`); }
  }
}
assert.equal(bad, 0, `${bad} contacts miss by more than one film frame`); console.log('\nok');
