#!/usr/bin/env node
// node tools/audio/check-rook-pawn.mjs [outdir]   Checks src/audio/pieces/rook.js and pawn.js.
// 1. Cue times against the posed figures themselves (30 frames a second: 33 ms allowed). 2. Every sound over many seeds: peak, ends,
// offset, onset, length, brightness, tonality. With outdir it also writes WAV files: one per sound and one per action.
import '../bakes/environment/three-hook.mjs';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { SR, buffer, mixInto } from '../../src/audio/dsp.js';
import { writeWav } from './wav.mjs';
import * as rook from '../../src/audio/pieces/rook.js';
import * as pawn from '../../src/audio/pieces/pawn.js';
import { PIECES } from '../../src/constants.js';
import { BLOW } from '../../src/animation/timeline.js';
const web = globalThis.fetch; globalThis.fetch = async (u, ...a) => { if (!String(u).startsWith('file:')) return web(u, ...a); const b = await readFile(new URL(String(u))); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const { Vector3, Quaternion } = await import('three'), { createRook } = await import('../../src/pieces/rook.js'), { createPawn } = await import('../../src/pieces/pawn.js');
const out = process.argv[2], MOD = { rook, pawn }, COURTS = ['hearth', 'tide'], FRAME = 1 / 30; if (out) mkdirSync(out, { recursive: true });
let bad = 0; const fail = (m) => { bad++; console.log(`  FAIL ${m}`); };

// ---------- 1. contacts seen in the poses
const v = new Vector3(), q = new Quaternion(), H = 0.002;
async function contacts(type, court) {
  const pc = await (type === 'rook' ? createRook : createPawn)({ court, variant: 0, quality: 'low' }), T = pc.timing, P = pc.pivots, rows = [];
  const at = (n) => { P[n].updateWorldMatrix(true, false); return v.setFromMatrixPosition(P[n].matrixWorld).toArray(); };
  /** f(t) sampled over an action. */
  const curve = (action, dur, d, f) => { const y = []; for (let t = 0; t <= dur + 1e-9; t += H) { pc.reset(); if (action !== 'captured') pc.idle(1); pc[action](Math.min(1, t / dur), d); y.push(f()); } return y; };
  const lift = () => at('motion')[1], tilt = () => { P.motion.getWorldQuaternion(q); return Math.acos(Math.min(1, v.set(0, 1, 0).applyQuaternion(q).y)); }, hop = () => { at('torso'); const b = v.clone(); at('crown'); return v.distanceTo(b); };
  /** First time after `from` at which y comes down to its floor. */
  const lands = (y, from, eps) => { for (let i = Math.round(from / H) + 1; i < y.length; i++) if (y[i] <= eps && y[i - 1] > eps) return i * H; return NaN; };
  const peak = (y, from, to) => { let b = Math.round(from / H); for (let i = b; i <= Math.min(y.length - 1, to / H); i++) if (y[i] > y[b]) b = i; return b * H; };
  const row = (action, what, seen, sound, opt = {}, nth = 0, lead = 0) => rows.push({ action, what, seen, sound, opt, nth, lead });
  if (type === 'rook') {
    const d = { dx: 0, dz: 2 }, dur = T.move(2), z = curve('move', dur, d, () => at('motion')[2]), speed = z.map((a, i) => (z[i + 3] ?? a) - (z[i - 3] ?? a)); let f = 0;
    for (let k = 0; k < 4; k++) { const p = peak(speed, 0.7 + 0.48 * k, 1.18 + 0.48 * k); row('move', `surge ${k + 1} fastest`, p, 'grind', { dist: 2 }, k, 0.22); }
    const m = curve('move', dur, d, lift); f = m.findIndex((a, i) => i * H > 1 && a > 1e-5) * H; row('move', 'dead stop, base starts to tip', f, 'halt', { dist: 2 }); row('move', 'base flat again', lands(m, f + 0.05, 2e-4), 'slab', { dist: 2 });
    const c = curve('move', dur, d, hop), rest = c.at(-1); row('move', 'parapet lands', lands(c, dur * 0.9, rest + 0.0045), 'crown', { dist: 2 });
    const hand = curve('attack', T.attack, { dx: 0, dz: 1 }, () => at('handR')[2] - at('motion')[2]); let b = peak(hand, 1.4, 1.9); const reach = hand[Math.round(b / H)], i0 = hand.findIndex((a, i) => i * H > 1.5 && a > reach * 0.985); row('attack', 'fist reaches its furthest', i0 * H, 'slam');
    const ac = curve('attack', T.attack, { dx: 0, dz: 1 }, hop); row('attack', 'parapet lands', lands(ac, 1.8, ac.at(-1) + 0.0015), 'crown');
    const fall = { dx: 0.25, dz: 0 }, a = curve('captured', T.captured, fall, tilt); row('captured', 'slams back upright', a.findIndex((s, i) => i * H > 0.45 && s < 0.02) * H, 'slab'); row('captured', 'wall hits the board', peak(a, 2.2, 2.7), 'wall');
    const y = curve('celebrate', T.celebrate, {}, () => at('handL')[1]), low = y[0]; const h1 = lands(y, 0.9, low + 0.004); row('celebrate', 'fists on the plinth, first', h1, 'plinth'); row('celebrate', 'fists on the plinth, second', lands(y, 1.8, low + 0.004), 'plinth', {}, 1);
    const cc = curve('celebrate', T.celebrate, {}, hop); row('celebrate', 'battlements land, first', lands(cc, 1.2, cc.at(-1) + 0.0015), 'crown'); row('celebrate', 'battlements land, second', lands(cc, 2.1, cc.at(-1) + 0.0015), 'crown', {}, 2);
  } else {
    const d = { dx: 0, dz: 1 }, dur = T.move(1), m = curve('move', dur, d, lift), dip = (y, a, b) => { let k = Math.round(a / H); for (let i = k; i <= b / H; i++) if (y[i] < y[k]) k = i; return k * H; };
    row('move', 'first step flat', dip(m, 0.28, 0.42), 'step', { dist: 1 }); row('move', 'second step flat', dip(m, 0.48, 0.62), 'step', { dist: 1 }, 1); const z = curve('move', dur, d, () => at('motion')[2]); row('move', 'he stops', z.findIndex((a) => a > 0.9995) * H, 'plant', { dist: 1 });
    const al = curve('attack', T.attack, { dx: 0, dz: Math.SQRT2 }, lift); row('attack', 'first stride down', dip(al, 0.42, 0.55), 'step', {}, 1); row('attack', 'pushes off', dip(al, 0.58, 0.72), 'hop'); row('attack', 'lands', dip(al, 0.8, 0.88), 'land');
    const blade = curve('attack', T.attack, { dx: 0, dz: Math.SQRT2 }, () => at('gripR')[2]); row('attack', 'blade furthest forward', peak(blade, 0.6, 0.85), 'chop');
    row('attack', 'struck pawn gives way (reel.js)', T.attack * T.attackHit - BLOW.pawn.early, 'bash');
    const a = curve('captured', T.captured, { dx: 0, dz: -1.55 }, tilt); row('captured', 'hits the board', peak(a, 1, 1.2), 'fall'); row('captured', 'touches again', peak(a, 1.25, 1.45), 'bounce'); // a struck pawn breaks instead, see src/animation/shatter.js
    const y = curve('celebrate', T.celebrate, {}, lift); row('celebrate', 'first landing', lands(y, 0.4, 1e-4), 'land'); row('celebrate', 'second landing', lands(y, 0.95, 1e-4), 'land', {}, 1); row('celebrate', 'first jump leaves', y.findIndex((a) => a > 1e-4) * H, 'hop');
  }
  for (const r of rows) {
    const T0 = r.action === 'move' ? T.move(r.opt.dist) : T[r.action], cue = MOD[type].cues({ court, action: r.action, dur: T0, ...r.opt }).filter((c) => c.sound === r.sound)[r.nth], t = cue ? cue.t + r.lead : NaN, off = (t - r.seen) * 1000;
    console.log(`  ${r.action.padEnd(10)}${r.what.padEnd(38)} seen ${r.seen.toFixed(3)}  ${r.sound.padEnd(10)} ${t.toFixed(3)}  ${off >= 0 ? '+' : ''}${off.toFixed(0)} ms`); if (!(Math.abs(off) <= FRAME * 1000)) fail(`${type} ${court} ${r.action}: ${r.what} is off by more than a frame`);
  }
}
for (const type of ['rook', 'pawn']) for (const court of COURTS) { console.log(`${type} ${court}: contacts, seen in the pose and heard`); await contacts(type, court); }

// ---------- 2. the sounds
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const w = -2 * Math.PI / l; for (let i = 0; i < n; i += l) for (let k = 0; k < l / 2; k++) { const c = Math.cos(w * k), s = Math.sin(w * k), a = i + k, b = a + l / 2, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } } }
/** Peak, first sample over 5 % of it, time to fall 20 dB after the peak (10 ms windows), centroid, share of energy in the strongest
 *  1/12 octave (near 1: a beep), spectral flatness 100 Hz to 10 kHz (near 0.56 and above: plain noise). */
export function measure(x) {
  let pk = 0, dc = 0, at = 0; x.forEach((a, i) => { dc += a; if (Math.abs(a) > pk) { pk = Math.abs(a); at = i; } }); const on = x.findIndex((a) => Math.abs(a) > pk * 0.05) / SR, W = 480, lev = []; for (let i = 0; i + W <= x.length; i += W) { let e = 0; for (let k = 0; k < W; k++) e += x[i + k] ** 2; lev.push(e / W); }
  const top = lev.indexOf(Math.max(...lev)), last = lev.findLastIndex((e) => e > lev[top] / 100), n = 65536, re = new Float64Array(n), im = new Float64Array(n); for (let i = 0; i < Math.min(n, x.length); i++) re[i] = x[i]; fft(re, im);
  let sum = 0, mom = 0, lg = 0, li = 0, cnt = 0; const oct = new Map(); for (let k = 1; k < n / 2; k++) { const f = k * SR / n, e = re[k] ** 2 + im[k] ** 2; sum += e; mom += e * f; const o = Math.round(Math.log2(f / 20) * 12); oct.set(o, (oct.get(o) ?? 0) + e); if (f > 100 && f < 10000) { lg += Math.log(e + 1e-20); li += e; cnt++; } }
  const [band, be] = [...oct].reduce((a, b) => (b[1] > a[1] ? b : a));
  return { peak: pk, dc: dc / x.length, on, fall: (last - top + 1) * W / SR, centroid: mom / sum, line: be / sum, lineHz: 20 * 2 ** (band / 12), flat: Math.exp(lg / cnt) / (li / cnt), ends: Math.max(Math.abs(x[0]), Math.abs(x.at(-1))), step: Math.max(...x.slice(-48).map(Math.abs)), dur: x.length / SR };
}
const LATE = { grind: 1, turn: 1, raise: 1, swing: 1, topple: 1, haul: 1, jaw: 1, cloth: 1, whirl: 1, rise: 1 }; // sounds that swell; cues() starts them early
for (const type of ['rook', 'pawn']) for (const court of COURTS) {
  console.log(`${type} ${court}: 8 seeds each. mean centroid Hz (range), -20 dB s, strongest 1/12 octave share, flatness`);
  for (const [name, make] of Object.entries(MOD[type].SOUNDS)) {
    const M = Array.from({ length: 8 }, (_, i) => { const s = type === 'pawn' ? i * 64 + i : i * 3 + 1, x = make(s, court), y = make(s, court); if (x.some((a, k) => a !== y[k] || !Number.isFinite(a))) fail(`${name}: not repeatable or not finite`); return measure(x); }), mean = (k) => M.reduce((a, m) => a + m[k], 0) / M.length, C = M.map((m) => m.centroid);
    for (const [i, m] of M.entries()) { if (Math.abs(m.peak - 0.9) > 1e-3) fail(`${name} ${i}: peak ${m.peak}`); if (m.ends > 1e-3 || m.step > 0.01) fail(`${name} ${i}: ends ${m.ends.toFixed(4)}, last ms ${m.step.toFixed(4)}`); if (Math.abs(m.dc) > 1e-3) fail(`${name} ${i}: offset ${m.dc}`); if (!LATE[name] && m.on > 0.002) fail(`${name} ${i}: starts at ${(m.on * 1000).toFixed(1)} ms`); }
    console.log(`  ${name.padEnd(10)}${mean('dur').toFixed(2)} s  ${mean('centroid').toFixed(0).padStart(5)} (${Math.min(...C).toFixed(0)} to ${Math.max(...C).toFixed(0)})`.padEnd(46), `${mean('fall').toFixed(3)}  ${mean('line').toFixed(2)} at ${mean('lineHz').toFixed(0).padStart(4)}  ${mean('flat').toFixed(3)}  on ${(Math.max(...M.map((m) => m.on)) * 1000).toFixed(1)} ms`);
    if (mean('line') > 0.6) fail(`${name}: close to a plain tone`); if (mean('flat') > 0.5) fail(`${name}: close to plain noise`);
    if (out) { const line = buffer(3 * (mean('dur') + 0.12)); for (let i = 0; i < 3; i++) mixInto(line, make(type === 'pawn' ? i * 128 + i : i * 3 + 1, court), i * (mean('dur') + 0.12)); writeWav(`${out}/${type}-${court}-${name}.wav`, [line]); }
  }
  if (out) for (const [tag, o] of [['idle', { action: 'idle' }], ['look', { action: 'look' }], ['move', { action: 'move', dist: type === 'rook' ? 2 : 1 }], ['attack', { action: 'attack' }], ['fall', { action: 'captured' }], ['cheer', { action: 'celebrate' }], ...(type === 'pawn' ? PIECES.map((s) => [`struck-${s}`, { action: 'captured', struck: s }]) : [])]) {
    const list = MOD[type].cues({ court, ...o }), x = buffer(Math.max(...list.map((c) => c.t)) + 1.8); for (const c of list) { if (!MOD[type].SOUNDS[c.sound]) fail(`${tag}: no sound called ${c.sound}`); else mixInto(x, MOD[type].SOUNDS[c.sound](c.seed, court), c.t, c.gain * 0.6); } writeWav(`${out}/${type}-${court}-act-${tag}.wav`, [x]);
  }
}
console.log(bad ? `${bad} problems` : 'ok'); process.exitCode = bad ? 1 : 0;
