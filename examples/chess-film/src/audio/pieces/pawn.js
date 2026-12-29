// The pawns: small turned wood, badly frightened. Wick (Hearth) is dry maple with a brass buckler. Cockle (Tide) is driftwood in
// oilskin with a steel one: darker, damper, and the metal is thinner and brighter.
// A seed carries the soldier: floor(seed / 64) % 8 is his variant, which sets his size, wood and gear. The low six bits are the take.
// Event times are taken from the pose curves in src/pieces/pawn.js. tools/audio/check-rook-pawn.mjs compares them with the posed figures.
import { SR, rng, buffer, mixInto } from '../dsp.js';
import { between, modes, filter, hiss, tick, rub, bump, finish } from './rook.js';

const { sin, PI, exp, min, max, floor, round, ceil, sqrt } = Math, TAU = PI * 2;

// size: pitch of the wood. dry: how long it rings. thin: weight of the upper modes. metal: pitch of his buckler.
// loose: how much gear knocks about. axe: hatchet or boathook in place of the short sword. nerves: as in src/pieces/pawn.js.
const MEN = [
  { size: 1, dry: 1, thin: 1, metal: 1, loose: 0.5, axe: false, nerves: 0.7 }, // the steady one
  { size: 1.13, dry: 0.75, thin: 1.2, metal: 1.1, loose: 0.8, axe: false, nerves: 1.4 }, // the worrier, scarf
  { size: 1.21, dry: 1.25, thin: 1.35, metal: 1.17, loose: 0.7, axe: true, nerves: 0.9 }, // the keen one, plume
  { size: 0.84, dry: 0.7, thin: 0.65, metal: 0.9, loose: 0.9, axe: true, nerves: 0.3 }, // the sleepy one, bedroll
  { size: 0.89, dry: 0.95, thin: 0.8, metal: 0.86, loose: 0.3, axe: false, nerves: 0.45 }, // the grim one
  { size: 0.94, dry: 1.3, thin: 0.9, metal: 0.94, loose: 1, axe: true, nerves: 0.35 }, // the old hand, map tube
  { size: 1.07, dry: 1.15, thin: 0.75, metal: 1.05, loose: 0.8, axe: false, nerves: 0.5 }, // the dreamer, charm
  { size: 1.29, dry: 0.85, thin: 1.1, metal: 1.24, loose: 1.2, axe: true, nerves: 1.6 }, // the new recruit
];
const WOOD = {
  hearth: { body: [[438, 1, 0.026], [742, 0.8, 0.02], [1168, 0.75, 0.015], [1873, 0.55, 0.01], [2790, 0.4, 0.0065], [4120, 0.25, 0.004]], bright: 7000, scrape: [[560, 3, 1], [1080, 3.2, 1], [1950, 2.8, 0.5], [3700, 2, 0.15]] },
  tide: { body: [[352, 1, 0.024], [571, 0.9, 0.019], [903, 0.75, 0.013], [1422, 0.5, 0.009], [2210, 0.3, 0.006], [3480, 0.15, 0.004]], bright: 4600, scrape: [[410, 2.8, 1], [820, 3, 1], [1500, 2.6, 0.45], [2900, 2, 0.12]] },
};
const BOARD = [[146, 1, 0.045], [223, 0.8, 0.036], [318, 0.55, 0.026]]; // the hollow board answers under every step
const METAL = {
  hearth: [[1130, 0.45, 0.085], [1787, 0.9, 0.1], [2654, 1, 0.075], [3890, 0.6, 0.05], [5320, 0.4, 0.034], [7110, 0.25, 0.022]], // brass
  tide: [[1690, 0.4, 0.08], [2873, 0.85, 0.105], [4127, 0.9, 0.08], [5960, 0.65, 0.055], [7830, 0.4, 0.035], [9900, 0.2, 0.022]], // steel
};

const start = (seed, salt, court) => { const s = Math.abs(seed | 0), man = MEN[(s >> 6) & 7]; return { r: rng(s * 6151 + salt * 101 + (court === 'tide' ? 77 : 0)), man, court, W: WOOD[court] }; };
/** Wood on the board. heavy: 0 a fingertip .. 1 the whole pawn. hollow: how much of the board is heard. */
function knock(x, at, me, heavy, gain = 1, hollow = 0.6) {
  const { r, man, court, W } = me, pitch = man.size * (1.45 - 0.45 * heavy) * between(r, 0.955, 1.05), tau = man.dry * (0.5 + 0.6 * heavy);
  modes(x, at, W.body.map(([f, a, d], i) => [f, i < 2 ? a : a * man.thin * (1.1 - 0.35 * heavy), d * tau]), r, 0.42 * gain, { pitch, spread: 0.045, soft: 0.00025 });
  if (hollow) modes(x, at, BOARD, r, 0.5 * gain * hollow * heavy, { pitch: between(r, 0.94, 1.08), soft: 0.0006 });
  tick(x, at, r, 0.55 * gain, W.bright * (0.7 + 0.3 * man.thin), 0.0009 + 0.0011 * heavy);
  if (court === 'tide') mixInto(x, filter(hiss(r, 0.07, (t) => bump(t, 0, 0.007, 0.012, 0.07)), (q) => 950 - 450 * q, 1.3), at, 0.22 * gain * heavy); // damp sole
  return x;
}
/** Sword guard, buckle, tube or charm against the body. */
function gear(x, at, me, gain, count = 2, over = 0.09) {
  const { r, man, court } = me; for (let i = 0; i < count; i++) { const t = at + (i ? over * (i + 0.6 * r()) / count : 0), g = gain * man.loose * between(r, 0.4, 1); modes(x, t, METAL[court].map(([f, a, d]) => [f, a, d * 0.27]), r, 0.16 * g, { pitch: 1.3 * man.metal * between(r, 0.85, 1.3), spread: 0.09 }); knock(x, t, me, 0.05, 0.22 * g, 0); }
  return x;
}
/** Quilted coat or oilskin. The oilskin crackles. */
function cloth(x, at, me, secs, env, gain) {
  const { r, court, man } = me; if (court === 'hearth') return mixInto(x, filter(filter(hiss(r, secs, (t) => env(t / secs) * (0.75 + 0.25 * sin(t * 90 * man.size))), (q) => 900 + 700 * env(q), 0.7), 260, 0.7, 'high'), at, gain);
  return mixInto(x, rub(r, secs, env, [[560 * man.size, 1.8, 1], [1250, 1.7, 0.7], [2500, 1.5, 0.2]], { rate: 260, grain: 0.0026, smoothness: 0.12 }), at, 1.3 * gain);
}
const scrape = (me, secs, speed, o = {}, k = 1) => rub(me.r, secs, speed, me.W.scrape.map(([f, q, a]) => [f * me.man.size * k, q, a]), { rate: 190, grain: 0.0024, smoothness: 0.08, ...o });

/** Falls, by weight. hard: force. bright: how sharp the first contact is. pebbles: gear thrown loose. */
function thud(seed, court, salt, { hard, crack, spill, second }) {
  const me = start(seed, salt, court), { r } = me, x = buffer(0.62); knock(x, 0, me, 0.65 + 0.35 * min(1, 2 * hard), 1, 0.3 + hard); knock(x, between(r, 0.009, 0.015), me, 0.6, second, 0.3); knock(x, between(r, 0.026, 0.038), me, 0.3, second * 0.7, 0.1); // hip, shoulder, helmet
  if (hard > 0.5) modes(x, 0, [[92, 1, 0.075], [128, 0.8, 0.06]], r, 0.55 * hard); tick(x, 0, r, crack, 9000, 0.0016);
  modes(x, 0.004, METAL[court].map(([f, a, d]) => [f, a, d * 0.7]), r, 0.09 * spill, { pitch: me.man.metal * 1.1, spread: 0.05 }); gear(x, 0.045, me, 0.8 * spill, 2 + round(4 * spill), 0.12 + 0.12 * spill); return finish(x, 0.05);
}

const WHIRL_PEAK = 0.09, CLOTH_PEAK = 0.12; // seconds into the sound

export const SOUNDS = {
  /** One march step: the base rocks from edge to edge and slaps flat. */
  step(seed, court) { const me = start(seed, 1, court), x = buffer(0.24); knock(x, 0, me, between(me.r, 0.5, 0.66), 1, 0.7); knock(x, between(me.r, 0.016, 0.028), me, 0.25, 0.3, 0.1); gear(x, 0.03, me, 0.4, 1); return finish(x); },
  /** Both feet down and everything he carries catching up. */
  plant(seed, court) { const me = start(seed, 2, court), x = buffer(0.36); knock(x, 0, me, 0.85, 1, 0.9); knock(x, between(me.r, 0.01, 0.016), me, 0.6, 0.6, 0.4); gear(x, 0.035, me, 0.9, 4, 0.13); mixInto(x, scrape(me, 0.07, (q) => (1 - q) ** 2), 0.002, 0.35); return finish(x); },
  /** Rocking on the rim: a small dry tap. */
  teeter(seed, court) { const me = start(seed, 3, court), x = buffer(0.13); knock(x, 0, me, between(me.r, 0.12, 0.3), 1, 0.35); return finish(x, 0.02); },
  /** Knees knocking: 14.6 knocks a second, as in the idle pose, growing and dying away. 0.75 s. */
  knees(seed, court) { const me = start(seed, 4, court), { r } = me, x = buffer(0.78); for (let i = 0; i < 11; i++) { const t = i * PI / 46 + (i ? 0.004 * (r() - 0.5) : 0), g = [0.4, 0.75, 1, 1, 0.95, 1, 0.9, 0.95, 0.7, 0.42, 0.2][i] * between(r, 0.75, 1); knock(x, t, me, 0.1 + 0.12 * (i % 2), g, 0.15); if (i % 3 === 1) gear(x, t + 0.01, me, 0.35 * g, 1); } return finish(x); },
  /** Coat and straps: a breath, a stretch, a turn. Fullest CLOTH_PEAK seconds in. */
  cloth(seed, court) { const me = start(seed, 5, court), n = 0.36, x = buffer(n); cloth(x, 0, me, n, (q) => bump(q * n, 0, CLOTH_PEAK, CLOTH_PEAK + 0.02, n), 1); return finish(x, 0.05); },
  /** Straps, a guard and whatever hangs from the belt. */
  clink(seed, court) { const me = start(seed, 6, court), x = buffer(0.24); gear(x, 0, me, 1, 2 + floor(3 * me.man.loose), 0.12); return finish(x); },
  /** A push off the board: a scuff and a flick of cloth. */
  hop(seed, court) { const me = start(seed, 7, court), x = buffer(0.24); mixInto(x, scrape(me, 0.09, (q) => (1 - q) ** 1.3, {}, 1.15)); knock(x, 0, me, 0.25, 0.5, 0.4); cloth(x, 0.015, me, 0.2, (q) => bump(q, 0, 0.3, 0.35, 1), 0.28); return finish(x); },
  /** Down again on both feet after a jump. */
  land(seed, court) { const me = start(seed, 8, court), x = buffer(0.42); knock(x, 0, me, 1, 1, 1.1); knock(x, between(me.r, 0.007, 0.02), me, 0.7, 0.7, 0.5); gear(x, 0.028, me, 1.1, 5, 0.17); cloth(x, 0.004, me, 0.13, (q) => (1 - q) ** 2 * min(1, q * 20), 0.22); return finish(x); },
  /** Buckler first: wood behind it, a small brass or steel tap on top. */
  bash(seed, court) { const me = start(seed, 9, court), { r, man } = me, x = buffer(0.7); knock(x, 0, me, 0.75, 1, 0.5); modes(x, 0, METAL[court], r, court === 'hearth' ? 0.3 : 0.24, { pitch: man.metal, spread: 0.025 }); modes(x, 0, METAL[court].map(([f, a, d]) => [f * 1.013, a * 0.6, d * 0.7]), r, 0.2, { pitch: man.metal, spread: 0.02 }); tick(x, 0, r, 0.6, 9000, 0.0012); gear(x, 0.03, me, 0.5, 2); return finish(x); },
  /** The little blade arriving after the buckler: a chop with a hatchet, a flat tick with a sword. */
  chop(seed, court) { const me = start(seed, 10, court), { r, man } = me, x = buffer(0.3); knock(x, 0, me, man.axe ? 0.55 : 0.2, 1, 0.3); modes(x, 0, METAL[court].slice(2).map(([f, a, d]) => [f, a, d * (man.axe ? 0.3 : 0.6)]), r, 0.2, { pitch: man.axe ? 0.8 : 1.22, spread: 0.06 }); tick(x, 0, r, 0.7, 8000, 0.0012); return finish(x); },
  /** One beat of the windmilling arms. Fastest WHIRL_PEAK seconds in. */
  whirl(seed, court) { const me = start(seed, 11, court), n = 0.2, x = buffer(n), e = (q) => bump(q * n, 0, WHIRL_PEAK, WHIRL_PEAK + 0.01, n) ** 1.5; mixInto(x, filter(hiss(me.r, n, (t) => e(t / n)), (q) => 260 + 620 * me.man.size * e(q), 2), 0, 0.8); cloth(x, 0, me, n, e, 0.35); knock(x, 0.055, me, 0.06, 0.08, 0); return finish(x, 0.03); },
  /** Knocked off his feet: coat and gear jerked, nothing touching the board yet. Leaves the blow itself to the attacker. */
  jolt(seed, court) { const me = start(seed, 20, court), x = buffer(0.3); gear(x, 0, me, 1.2, 5, 0.17); cloth(x, 0, me, 0.24, (q) => bump(q, 0, 0.12, 0.2, 1), 0.4); return finish(x, 0.04); },
  /** His base coming back to the board on one edge and skidding: a tap and a scrape that slows. */
  skid(seed, court) { const me = start(seed, 12, court), x = buffer(0.36); mixInto(x, scrape(me, 0.3, (q) => (1 - q) ** 1.6, { rate: 330 })); knock(x, 0, me, 0.3, 0.35, 0.4); gear(x, 0.02, me, 0.6, 4, 0.2); return finish(x, 0.04); },
  /** The whole figure splitting: a sharp crack, the grain tearing, and the halves knocking as they part. */
  shatter(seed, court) {
    const me = start(seed, 13, court), { r } = me, x = buffer(0.5); for (let i = 0; i < 9; i++) { const t = i ? 0.09 * (i / 9) ** 1.4 + 0.006 * r() : 0; tick(x, t, r, 1.1 * 0.82 ** i, 9500, 0.0018); knock(x, t, me, between(r, 0.15, 0.6), 0.95 * 0.84 ** i, 0.35); }
    mixInto(x, rub(r, 0.2, (q) => (1 - q) ** 2.2, me.W.scrape.map(([f, q, a]) => [f * 1.7 * me.man.size, q * 0.7, a]), { rate: 420, grain: 0.0016, smoothness: 0.02 }), 0.002, 0.8);
    modes(x, 0, [[104, 1, 0.06], [151, 0.8, 0.05]], r, 0.4); gear(x, 0.05, me, 1.2, 5, 0.2); return finish(x, 0.05);
  },
  /** The pieces coming down: a rush of small wooden knocks that thins out as the last ones settle. */
  clatter(seed, court) {
    const me = start(seed, 15, court), { r } = me, x = buffer(1.05); for (let i = 0; i < 30; i++) { const q = i / 30, t = i ? 0.85 * q ** 1.5 + 0.03 * r() : 0; knock(x, t, me, between(r, 0.02, 0.45) * (1 - 0.5 * q), between(r, 0.45, 1) * (1 - 0.8 * q), 0.4); }
    gear(x, 0.06, me, 0.9, 5, 0.4); return finish(x, 0.05);
  },
  /** He goes over whole. */
  fall(seed, court) { return thud(seed, court, 14, { hard: 0.5, crack: 0.3, spill: 0.6, second: 0.6 }); },
  /** Helmet and base touching again as he comes to rest. */
  bounce(seed, court) { const me = start(seed, 17, court), x = buffer(0.24); knock(x, 0, me, 0.42, 1, 0.5); knock(x, between(me.r, 0.024, 0.04), me, 0.2, 0.5, 0.1); gear(x, 0.02, me, 0.5, 2); return finish(x); },
  /** A short roll on the round of the helmet and the rim: taps that crowd together, then stop. */
  roll(seed, court) { const me = start(seed, 18, court), { r } = me, x = buffer(0.46); mixInto(x, scrape(me, 0.4, (q) => 0.7 * (1 - q) ** 1.2 * (0.55 + 0.45 * sin(q * 34)), { rate: 180, smoothness: 0.05 }, 0.8), 0, 0.7); let t = 0, gap = between(r, 0.052, 0.062); for (let i = 0; i < 8 && t < 0.38; i++) { knock(x, t, me, 0.12 + 0.12 * r(), 0.7 * 0.85 ** i, 0.3); t += gap; gap *= between(r, 0.86, 0.97); } return finish(x); },
  /** Set on his feet again: a soft scrape of the rim. */
  rise(seed, court) { const me = start(seed, 19, court), n = 0.45, x = scrape(me, n, (q) => bump(q, 0, 0.35, 0.5, 1), { rate: 150, smoothness: 0.08 }, 0.8); cloth(x, 0.03, me, 0.38, (q) => bump(q, 0, 0.4, 0.5, 1), 0.3); return finish(filter(x, 2600, 0.6, 'low'), 0.05); },
};

// ------------------------------------------------------------------ cue times, from the poses
/** How loudly he breaks under each attacker, how loudly the pieces come down, and when: late enough to leave the blow itself alone.
 *  A knight comes down on him 0.1 s after he starts to give way. The pieces land as in src/animation/shatter.js. */
const BROKEN = { king: [0.72, 0.5, 0.03], queen: [0.66, 0.46, 0.03], bishop: [0.6, 0.42, 0.04], knight: [0.75, 0.55, 0.1], rook: [0.78, 0.56, 0.04], pawn: [0.55, 0.4, 0.05] }, LANDS = 0.32;
const TIMING = { move: (d) => 0.62 + 0.3 * d, attack: 1.55, captured: 1.65, celebrate: 2.5 }, EARLY = 0.04; // EARLY: BLOW.pawn.early in timeline.js
const HOLD = 0.35, RISE = 0.75; // DOWN and RISE in reel.js
const riseAt = (p) => { let a = 0, b = 1; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (1 - m * m * (3 - 2 * m) > p) a = m; else b = m; } return a * RISE; };
const FILM = { hearth: { idle: 123.944, look: 125.744 }, tide: { idle: 119.098, look: 122.998 } }; // idle clock of the two leads at the start of their shots
const hash = (n, seed = 0) => { let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(seed | 0, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }; // as in src/math.js, which the poses use

/** Seconds from the start of the action. For look, 0 is when the eyes start to move (actor.eyes.from in reel.js).
 *  Optional: variant (0..7, the soldier), idle: the piece's idle clock at the start, for idle and look. In a crowd pass both. */
export function cues({ court, action, dur, dist = 1, struck, variant = 0, idle }) {
  const T = dur ?? { idle: 1.8, look: 1.7, move: TIMING.move(dist), attack: TIMING.attack, captured: TIMING.captured, celebrate: TIMING.celebrate }[action], H = court === 'hearth', out = [], v = ((variant % 8) + 8) % 8, man = MEN[v];
  const add = (t, sound, gain, n = 0) => { if (t >= 0) out.push({ t, sound, gain, seed: v * 64 + (n & 63) }); };
  if (action === 'idle' || action === 'look') {
    const t0 = idle ?? FILM[court]?.[action] ?? 0, u0 = t0 + v * 5.7 + (H ? 0 : 2.3), s = v * 17 + (H ? 3 : 101), nv = man.nerves, every = 5.2 / (0.55 + 0.45 * nv), w = 2.7;
    for (let n = floor(u0 / every) - 1; n <= floor((u0 + T) / every); n++) { const t = (n + 0.25 + 0.4 * hash(n, s + 5)) * every - u0 + 0.12; if (t >= 0 && t < T - 0.2) add(t, 'knees', 0.1 + 0.09 * min(nv, 1.4), n); } // the shake is audible once it has grown for 0.12 s
    for (let k = floor(u0 / w); k <= floor((u0 + T) / w); k++) if (hash(k, s + 37) < 0.35 + 0.3 * nv) { const t = (k + 0.655) * w - u0; if (t >= 0 && t < T - 0.05) add(t, 'teeter', 0.13, k); } // the lifted foot comes down
    if (action === 'look') { add(0.47 * T - CLOTH_PEAK, 'cloth', 0.12, 1); add(0.84 * T - CLOTH_PEAK, 'cloth', 0.07, 2); } else { const j = ceil(u0 / 1.15 + 0.1), t = j * 1.15 + 0.25 - u0; if (t < T - 0.1) add(t - CLOTH_PEAK, 'cloth', 0.08, j); if (!out.some((c) => c.sound !== 'cloth')) add(min(t + 0.1, T - 0.3), 'clink', 0.08, j); } // his head follows his eyes
  } else if (action === 'move') {
    const n = max(2, round(dist * 2) + 1), a0 = 0.16, a1 = 0.82; add(0.05 * T, 'cloth', 0.16); // the deep breath
    for (let i = 1; i < n; i++) add((a0 + (a1 - a0) * i / n) * T, 'step', i % 2 ? 0.42 : 0.36, i);
    add(a1 * T, 'plant', 0.58); add((a1 - 0.02 + 0.2 / 2) * T, 'teeter', 0.26, 1); add((a1 - 0.02 + 0.2 * 5 / 6) * T, 'teeter', 0.13, 2); // the stop swings through level at 1/2 and 5/6 of the settle
  } else if (action === 'attack') {
    const hit = 0.5; add(0.04 * T, 'cloth', 0.13); add(0.2 * T, 'step', 0.24); add(0.31 * T, 'step', 0.36, 1); add(0.42 * T, 'hop', 0.36, 2);
    add(hit * T - EARLY, 'bash', 1); add(hit * T, 'chop', 0.5); add(0.54 * T, 'land', 0.4); add(0.71 * T, 'step', 0.3, 3); add(0.8 * T, 'plant', 0.34); add(0.86 * T, 'clink', 0.12);
  } else if (action === 'captured') {
    if (struck) { const [crack, fall, from] = BROKEN[struck] ?? BROKEN.king; add(from, 'shatter', crack); add(LANDS, 'clatter', fall); return out; }
    add(0, 'jolt', 0.18); add(0.12 * T, 'skid', 0.28); // the hop ends and the base is back on the board
    for (const [i, q] of [2, 3, 4, 5].entries()) { if (i < 3) add(q / 9 * T - WHIRL_PEAK, 'whirl', 0.2 * [0.85, 1, 0.9][i], i); add(q / 9 * T, 'teeter', [0.12, 0.17, 0.17, 0.11][i], i + 1); } // the arms swing through fastest just as the lifted foot comes down
    add(0.68 * T, 'fall', 0.62); add(0.705 * T, 'roll', 0.2); add(0.82 * T, 'bounce', 0.26); add(0.92 * T, 'bounce', 0.26 * 0.45, 1);
    const up = T + HOLD; add(up + 0.1, 'rise', 0.16); add(up + riseAt(0.22), 'teeter', 0.1, 6); add(up + riseAt(0.015), 'plant', 0.15, 1);
  } else if (action === 'celebrate') {
    add(0.08 * T, 'hop', 0.4); add(0.27 * T, 'land', 0.68); add(0.29 * T, 'hop', 0.36, 1); add(0.48 * T, 'land', 0.74, 1); add(0.62 * T - CLOTH_PEAK, 'cloth', 0.08); add(0.88 * T, 'teeter', 0.14, 7); // stands very straight again
  }
  return out.sort((a, b) => a.t - b.t);
}
