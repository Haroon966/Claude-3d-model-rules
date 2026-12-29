#!/usr/bin/env node
// node tools/audio/check-king-queen.mjs [out folder]
// 1. Runs the finished poses of both kings and both queens in Node, measures when things touch, and compares every main cue with that.
// 2. Renders every sound for both courts with four seeds and measures it. With a folder, also writes WAV files and spectrogram images.
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SR, buffer, mixInto } from '../../src/audio/dsp.js';
import * as king from '../../src/audio/pieces/king.js';
import * as queen from '../../src/audio/pieces/queen.js';
import { writeWav } from './wav.mjs';

const root = new URL('../../', import.meta.url), three = new URL('vendor/three/three.module.js', root).href, out = process.argv[2], bad = [], SEEDS = [1, 2, 3, 4], FRAME = 1 / 30;
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: three, shortCircuit: true } : next(s, c)) });
globalThis.fetch = async (u) => { const b = await readFile(new URL(u)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const THREE = await import('three'), { createKing } = await import('../../src/pieces/king.js'), { createQueen } = await import('../../src/pieces/queen.js'), { createPawn } = await import('../../src/pieces/pawn.js');
const { createReel } = await import('../../src/animation/reel.js'), { startingCast } = await import('../../src/animation/chess.js');

// ------------------------------------------------------------------ contacts, from the poses
const pieces = {}, timing = {};
for (const c of startingCast()) if (['king', 'queen'].includes(c.type) || ['d7', 'd2'].includes(c.id)) { pieces[c.id] = await { king: createKing, queen: createQueen, pawn: createPawn }[c.type]({ court: c.court, variant: c.variant ?? 0, quality: 'low' }); timing[c.type] = pieces[c.id].timing; }
const reel = createReel((c) => timing[c.type] ?? { move: () => 1, attack: 1, attackHit: 0.5, captured: 1, celebrate: 1 });
const v = new THREE.Vector3(), q = new THREE.Quaternion();
function apply(id, s) { // as src/animation/stage.js does it
  const p = pieces[id]; p.root.position.set(s.x, 0, s.z); p.root.rotation.set(0, s.yaw, 0); p.reset(); if (s.idle !== null) p.idle(s.idle); if (s.look?.amount > 0.001) p.lookAt(s.look.target, s.look.amount); if (s.brace > 0.001) p.brace?.(s.brace);
  const a = s.action; if (a?.name === 'celebrate') p.celebrate(a.p); else if (a) p[a.name](a.p, { dx: a.dx, dz: a.dz }); p.root.updateMatrixWorld(true); return p;
}
const points = (p, bone, step) => { const o = []; for (const m of Object.values(p.meshes)) { m.skeleton.update(); const P = m.geometry.attributes.position, S = m.geometry.attributes.skinIndex; for (let i = 0; i < P.count; i += step) if (!bone || m.skeleton.bones[S.getX(i)].name === bone) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); o.push([v.x, v.y, v.z]); } } return o; };
const gap = (a, b) => { let m = 1e9; for (const p of a) for (const r of b) m = Math.min(m, (p[0] - r[0]) ** 2 + (p[1] - r[1]) ** 2 + (p[2] - r[2]) ** 2); return Math.sqrt(m); };

/** One film shot of one lead, sampled 480 times a second in seconds since the action began. */
function track(shot, a) {
  const p = pieces[a.id], bone = p.type === 'king' ? 'propR' : 'weapon', rows = []; let tip;
  { apply(a.id, { x: 0, z: 0, yaw: 0, idle: null }); const g = p.pivots[bone].getWorldPosition(new THREE.Vector3()), pts = points(p, bone, 1), far = pts.reduce((m, r) => { const d = p.type === 'king' ? -r[1] : Math.hypot(r[0] - g.x, r[1] - g.y, r[2] - g.z); return d > m[0] ? [d, r] : m; }, [-1e9])[1]; tip = p.pivots[bone].worldToLocal(new THREE.Vector3(...far)); }
  for (let t = 0; a.act.from + t < shot.length; t += 1 / 480) { apply(a.id, { ...reel.stateAt(shot.start + a.act.from + t).pieces[a.id], idle: null, look: null }); const m = p.pivots.motion, w = p.pivots[bone].localToWorld(tip.clone()); m.getWorldQuaternion(q); const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q); m.getWorldPosition(v); rows.push({ t, x: v.x, z: v.z, lift: v.y, tilt: Math.acos(Math.min(1, up.y)), yaw: p.pivots.spin?.rotation.y ?? 0, w }); }
  rows.forEach((r, i) => { const o = rows[Math.max(0, i - 1)]; r.tip = r.w.distanceTo(o.w) * 480; r.turn = Math.abs(r.yaw - o.yaw) * 480; r.go = Math.hypot(r.x - o.x, r.z - o.z) * 480; r.climb = r.w.y - o.w.y; }); return rows;
}
/** Moments a value comes down to within eps of its floor after having been above it. */
const lands = (rows, f, eps, floor = 0) => rows.filter((r, i) => i && f(r) <= floor + eps && f(rows[i - 1]) > floor + eps).map((r) => r.t);
const top = (rows, f, a, b) => rows.filter((r) => r.t >= a && r.t <= b).reduce((m, r) => (f(r) > f(m) ? r : m)).t;

const lines = [], compare = (who, action, what, seen, cueT) => { const off = (cueT - seen) * 1000, ok = Math.abs(off) <= FRAME * 1000; if (!ok) bad.push(`${who} ${action} ${what}: ${off.toFixed(0)} ms off`); lines.push([who, action, what, seen.toFixed(3), cueT.toFixed(3), `${off >= 0 ? '+' : ''}${off.toFixed(0)}`]); };
for (const shot of reel.shots.filter((s) => ['king', 'queen'].includes(s.type) && ['move', 'attack', 'captured', 'celebrate'].includes(s.action))) for (const a of shot.actors.filter((x) => !x.watches)) {
  const p = pieces[a.id], M = p.type === 'king' ? king : queen, who = `${p.type} ${p.court}`, act = shot.action, dist = Math.hypot(...a.act.by), list = M.cues({ court: p.court, action: act, dur: a.act.dur, dist }), rows = track(shot, a), D = a.act.dur;
  const c = (name, i = 0, lead = 0) => list.filter((k) => k.sound === name)[i].t + lead, W = rows[0].w.y, isKing = p.type === 'king';
  if (isKing && act === 'move') { lands(rows, (r) => r.lift, 0.0006).forEach((t, i) => compare(who, act, `plinth down ${i + 1}`, t, c('setdown', i))); lands(rows, (r) => r.w.y, 0.004, W).forEach((t, i) => compare(who, act, `prop down ${i + 1}`, t, c('tap', i))); }
  if (act === 'attack') {
    const foe = shot.actors.find((x) => x.watches), hit = foe.act.from - a.act.from, bone = isKing ? 'propR' : 'weapon'; let first;
    for (let t = hit - 0.16; t < hit + 0.03 && first === undefined; t += 1 / 240) { const s = reel.stateAt(shot.start + a.act.from + t); if (gap(points(apply(a.id, s.pieces[a.id]), bone, 2), points(apply(foe.id, s.pieces[foe.id]), null, 1)) < 0.02) first = t; }
    compare(who, act, 'pawn is thrown', hit, c('blow')); compare(who, act, 'weapon first touches the coat', first, (list.find((k) => ['bite', 'enter'].includes(k.sound)) ?? list.find((k) => k.sound === 'blow')).t);
    if (isKing) { compare(who, act, 'prop planted', lands(rows, (r) => r.w.y, 0.004, W).at(-1), c('tap')); lands(rows, (r) => r.lift, 0.0006).forEach((t, i) => compare(who, act, `plinth down ${i + 1}`, t, c('setdown', i))); }
    else { compare(who, act, 'full turn fastest', top(rows, (r) => r.turn, 0.9, D), c('spin', 0, queen.PEAK.spin)); compare(who, act, 'turn and base stop', lands(rows, (r) => r.lift, 0.0006).at(-1), c('stop')); }
  }
  if (!isKing && act === 'move') { compare(who, act, 'glide fastest', top(rows, (r) => r.go, 0, D), c('glide', 0, 0.37)); compare(who, act, 'dead stop', lands(rows, (r) => r.lift, 0.0006).at(-1), c('stop')); }
  if (act === 'captured') {
    const down = rows.filter((r) => r.t < D), first = down.find((r, i) => i > 9 && r.tilt > 1.4 && down[i + 1].tilt <= r.tilt).t, second = lands(down.filter((r) => r.t > first + 0.05), (r) => -r.tilt, 0.0015, -Math.max(...down.map((r) => r.tilt)))[0], back = rows.filter((r) => r.t > D + king.DOWN);
    compare(who, act, 'full length on the board', first, c('fall')); if (second) compare(who, act, 'second touch', second, c('bounce')); compare(who, act, 'first rock back onto base', lands(down.filter((r) => r.t < D * 0.4), (r) => r.tilt, 0.0035)[0], c(isKing ? 'setdown' : 'stop'));
    compare(who, act, 'stood up again', lands(back, (r) => r.tilt, 0.01)[0], c(isKing ? 'setdown' : 'stop', 1));
  }
  if (act === 'celebrate') {
    if (isKing) lands(rows, (r) => r.w.y, 0.004, W).slice(0, 2).forEach((t, i) => compare(who, act, `strike ${i + 1}`, t, c('strike', i)));
    else { compare(who, act, 'blade rises fastest', top(rows, (r) => r.climb, 0.4, 1), c('sweep', 1, queen.PEAK.sweep)); compare(who, act, 'full turn fastest', top(rows, (r) => r.turn, 0, D), c('spin', 0, queen.PEAK.spin)); compare(who, act, 'blade to salute, fastest', top(rows, (r) => r.tip, 1.3, 1.9), c('sweep', 2, queen.PEAK.sweep)); }
  }
}
console.log('\nContacts in seconds from the start of the action: measured in the pose, cue, difference in ms'); for (const l of lines) console.log(`${l[0].padEnd(14)}${l[1].padEnd(11)}${l[2].padEnd(32)}${l[3].padStart(7)}${l[4].padStart(8)}${l[5].padStart(6)}`);

// ------------------------------------------------------------------ sounds
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) [re[i], re[j]] = [re[j], re[i]]; } for (let l = 2; l <= n; l <<= 1) for (let k = 0; k < l / 2; k++) { const w = -2 * Math.PI * k / l, c = Math.cos(w), s = Math.sin(w); for (let a = k; a < n; a += l) { const b = a + l / 2, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } } }
const B = Array.from({ length: 31 }, (_, i) => 40 * 2 ** (i * 0.3));
function measure(x) {
  const n = 65536, re = new Float64Array(n), im = new Float64Array(n); re.set(x.subarray(0, n)); fft(re, im); const P = Float64Array.from({ length: n / 2 }, (_, i) => re[i] ** 2 + im[i] ** 2), hz = SR / n; let e = 0, m = 0, best = 0, bestAt = 0; for (let i = 1; i < P.length; i++) { e += P[i]; m += P[i] * i * hz; if (P[i] > best) { best = P[i]; bestAt = i; } }
  let tone = 0; const w = Math.round(bestAt * 0.02) + 2; for (let i = Math.max(1, bestAt - w); i <= bestAt + w; i++) tone += P[i];
  const bands = B.slice(0, -1).map((f, k) => { let s = 0; for (let i = Math.round(f / hz); i < B[k + 1] / hz && i < P.length; i++) s += P[i]; return s / e; }), flat = Math.exp(bands.reduce((s, b) => s + Math.log(b + 1e-9), 0) / bands.length) * bands.length;
  const win = 240, env = Array.from({ length: Math.floor(x.length / win) }, (_, i) => Math.sqrt(x.subarray(i * win, i * win + win).reduce((s, y) => s + y * y, 0) / win)), hi = Math.max(...env), at = env.indexOf(hi); let last = env.length - 1; while (last > at && env[last] < hi / 100) last--;
  let peak = 0, sum = 0, sq = 0; for (const y of x) { peak = Math.max(peak, Math.abs(y)); sum += y; sq += y * y; } const onset = x.findIndex((y) => Math.abs(y) > peak * 0.05) / SR * 1000, shape = [0.05, 0.15, 0.3, 0.6].map((t) => env[Math.round(t * SR / win)] / hi || 0);
  return { peak, rms: Math.sqrt(sq / x.length), dc: sum / x.length, ends: Math.max(Math.abs(x[0]), Math.abs(x.at(-1))), onset, loudest: at * 5, fall: (last + 1 - at) * 5, centroid: m / e, tone: tone / e, flat, print: [...bands.map((b) => Math.max(-50, 10 * Math.log10(b + 1e-9)) / 10), ...shape.map((s) => s * 4)] };
}
const LEADS = new Set(['swing', 'skid', 'rush', 'haul', 'groan', 'rise', 'cloth', 'creak', 'glide', 'glideShort', 'glideLong', 'swish', 'thrust', 'slash', 'sweep', 'spin', 'lift', 'enter']); // grow in on purpose
const prints = []; console.log('\nSounds, middle of four seeds. onset, loudest, fall (to -40 dB): ms. tone: share of energy in the strongest pitch. flat: 1 is even noise');
if (out) mkdirSync(out, { recursive: true });
for (const [type, M] of [['king', king], ['queen', queen]]) for (const court of ['hearth', 'tide']) {
  const names = Object.keys(M.SOUNDS), row = [];
  for (const name of names) {
    const xs = SEEDS.map((s) => M.SOUNDS[name](s, court)), ms = xs.map(measure), id = `${type} ${court} ${name}`, mid = (k) => ms.map((m) => m[k]).sort((a, b) => a - b)[2], again = M.SOUNDS[name](1, court);
    if (!again.every((y, i) => y === xs[0][i])) bad.push(`${id}: not repeatable`); if (xs[1].every((y, i) => y === xs[0][i])) bad.push(`${id}: seeds do not matter`);
    for (const m of ms) { if (!(Math.abs(m.peak - 0.9) < 0.001)) bad.push(`${id}: peak ${m.peak}`); if (Math.abs(m.dc) > 0.0005) bad.push(`${id}: DC ${m.dc}`); if (m.ends > 0.001) bad.push(`${id}: end ${m.ends}`); if (!LEADS.has(name) && m.onset > 2) bad.push(`${id}: starts after ${m.onset.toFixed(1)} ms`); if (m.tone > 0.6) bad.push(`${id}: beep, ${(m.tone * 100).toFixed(0)}% in one pitch`); if (m.flat > 0.75) bad.push(`${id}: plain noise, flat ${m.flat.toFixed(2)}`); }
    prints.push({ id, print: ms[0].print.map((_, i) => ms.reduce((s, m) => s + m.print[i], 0) / ms.length), own: Math.max(...ms.slice(1).map((m) => Math.hypot(...m.print.map((y, i) => y - ms[0].print[i])))) });
    console.log(`${id.padEnd(26)}${(xs[0].length / SR).toFixed(2)} s  rms ${mid('rms').toFixed(3)}  onset ${mid('onset').toFixed(1).padStart(5)}  loudest ${String(mid('loudest')).padStart(4)}  fall ${String(mid('fall')).padStart(4)}  centroid ${mid('centroid').toFixed(0).padStart(5)} (${Math.min(...ms.map((m) => m.centroid)).toFixed(0)}..${Math.max(...ms.map((m) => m.centroid)).toFixed(0)})  tone ${mid('tone').toFixed(2)}  flat ${mid('flat').toFixed(2)}`);
    row.push(xs[0]);
  }
  if (out) {
    const x = buffer(row.length * 1.3); row.forEach((s, i) => mixInto(x, s, i * 1.3)); writeWav(`${out}/${type}-${court}.wav`, [x]); const half = Math.ceil(names.length / 2);
    for (const [k, from, n] of [[1, 0, half], [2, half, names.length - half]]) { execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', `${from * 1.3}`, '-t', `${n * 1.3}`, '-i', `${out}/${type}-${court}.wav`, '-lavfi', `showspectrumpic=s=${n * 170}x420:legend=0:scale=log:fscale=lin:start=0:stop=12000:color=viridis:drange=70`, `${out}/${type}-${court}-${k}.png`]); console.log(`   image ${k}: ${names.slice(from, from + n).join(', ')}`); }
    for (const action of ['idle', 'look', 'move', 'attack', 'captured', 'celebrate']) { const list = M.cues({ court, action, dist: type === 'king' ? 1 : Math.hypot(2, 2) }), y = buffer(5); for (const c of list) mixInto(y, M.SOUNDS[c.sound](c.seed, court), c.t, c.gain); writeWav(`${out}/${type}-${court}-${action}.wav`, [y]); }
  }
}
const apart = [], [T, C, N] = [0, 1, 2], key = (p) => p.id.split(' '); for (let i = 0; i < prints.length; i++) for (let j = i + 1; j < prints.length; j++) { const a = key(prints[i]), b = key(prints[j]); if ((a[T] === b[T] && a[C] === b[C] && !(a[N].startsWith('glide') && b[N].startsWith('glide'))) || (a[N] === b[N])) apart.push([Math.hypot(...prints[i].print.map((y, k) => y - prints[j].print[k])), prints[i], prints[j]]); }
console.log('\nClosest pairs (distance between spectra and envelopes; own: spread between seeds)'); for (const [d, a, b] of apart.sort((a, b) => a[0] - b[0]).slice(0, 14)) console.log(`${d.toFixed(2)}  ${a.id}  /  ${b.id}  own ${Math.max(a.own, b.own).toFixed(2)}`);
for (const M of [king, queen]) for (const court of ['hearth', 'tide']) for (const action of ['idle', 'look', 'move', 'attack', 'captured', 'celebrate']) for (const dist of [1, 1.414, 2.83, 7]) for (const c of M.cues({ court, action, dist })) if (!M.SOUNDS[c.sound] || !(c.t >= 0) || !(c.gain > 0 && c.gain <= 1) || !Number.isInteger(c.seed)) bad.push(`bad cue ${court} ${action} ${JSON.stringify(c)}`);
console.log(bad.length ? `\nPROBLEMS\n${bad.join('\n')}` : '\nok'); process.exitCode = bad.length ? 1 : 0;
