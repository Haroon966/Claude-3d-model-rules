// The rooks: masonry. Dunstan (Hearth) is limestone, bronze, a ring of keys and a brazier of coals. Skerrow (Tide) is
// slate, a chain belt and a caged lantern: tighter, brighter and wetter. Nothing here rings like a bell for long.
// Event times are taken from the pose curves in src/pieces/rook.js. tools/audio/check-rook-pawn.mjs compares them with the posed figures.
import { SR, rng, buffer, mixInto, normalize, edges } from '../dsp.js';

const { sin, cos, PI, exp, min, max, abs, sqrt, floor, round } = Math, TAU = PI * 2;

// ------------------------------------------------------------------ small synthesis kit, also used by pawn.js
export const between = (r, a, b) => a + (b - a) * r();
/** Damped body modes, struck once. list: [[hz, level, decay seconds to 1/e], ...]. soft: rise time in seconds. */
export function modes(dst, at, list, r, gain = 1, { pitch = 1, spread = 0.02, soft = 0.0003 } = {}) {
  const o = round(at * SR);
  for (const [hz, level, tau] of list) {
    const f = hz * pitch * (1 + spread * (r() * 2 - 1)), w = TAU * f / SR, k = level * gain * between(r, 0.8, 1.15), n = min(dst.length - o, round(tau * 7.5 * SR)), d = exp(-1 / (tau * SR)), up = 1 / (soft * SR);
    if (f > SR * 0.45) continue;
    let e = k, c = 2 * cos(w), a = 0, b = -sin(w); // a = sin(w i), by recurrence
    for (let i = 0; i < n; i++) { if (o + i >= 0) dst[o + i] += a * e * (1 - exp(-i * up)); const q = c * a - b; b = a; a = q; e *= d; }
  }
  return dst;
}
/** Two-pole filter. fc: Hz, or a function of the position 0..1. kind: 'band', 'low' or 'high'. */
export function filter(x, fc, q = 1, kind = 'band') {
  const y = new Float32Array(x.length), move = typeof fc === 'function', k = 1 / q; let a = 0, b = 0, g = 0, h = 0;
  for (let i = 0; i < x.length; i++) {
    if (i === 0 || (move && i % 16 === 0)) { g = Math.tan(PI * min(0.45, (move ? fc(i / x.length) : fc) / SR)); h = 1 / (1 + g * (g + k)); }
    const v3 = x[i] - b, v1 = h * (a + g * v3), v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b;
    y[i] = kind === 'band' ? k * v1 : kind === 'low' ? v2 : x[i] - k * v1 - v2;
  }
  return y;
}
/** Noise shaped by env(seconds). */
export function hiss(r, secs, env) { const x = buffer(secs); for (let i = 0; i < x.length; i++) x[i] = (r() * 2 - 1) * env(i / SR); return x; }
/** The instant of contact: a few milliseconds of noise. bright: upper corner in Hz. */
export function tick(dst, at, r, gain, bright = 5000, tau = 0.0025) { return mixInto(dst, filter(hiss(r, tau * 8, (t) => exp(-t / tau) * min(1, t / 0.0002)), bright, 0.7, 'low'), at, gain); }
/** Rubbing: hundreds of tiny breaks, their rate and force following speed(position 0..1), heard through the body's own bands.
 *  bands: [[hz, q, level], ...]. rate: breaks per second at full speed. grain: length of one break. */
export function rub(r, secs, speed, bands, { rate = 220, grain = 0.004, smoothness = 0.12 } = {}) {
  const x = buffer(secs), y = buffer(secs), fade = exp(-1 / (grain * SR)); let e = 0;
  for (let i = 0; i < x.length; i++) { const v = max(0, speed(i / x.length)); if (r() < rate * v / SR) e += 0.15 + r() ** 3; e *= fade; x[i] = (r() * 2 - 1) * (e * sqrt(v) + smoothness * v); }
  for (const [f, q, level] of bands) mixInto(y, filter(x, f, q), 0, level);
  return y;
}
/** Bell-shaped bump: 0 at a and d, 1 between b and c. */
export const bump = (t, a, b, c, d) => { const s = (q) => { q = max(0, min(1, q)); return q * q * (3 - 2 * q); }; return s((t - a) / (b - a)) * (1 - s((t - c) / (d - c))); };
/** Takes out rumble and any offset, fades the ends, sets the peak. */
export function finish(x, fadeOut = 0.03, corner = 38) { return normalize(edges(filter(filter(x, corner, 0.7, 'high'), 15000, 0.7, 'low'), 0.0005, fadeOut)); }

// ------------------------------------------------------------------ what the two towers are made of
const STONE = {
  hearth: { // limestone: short, dull, a low body
    body: [[84, 1, 0.12], [131, 0.95, 0.1], [198, 0.8, 0.075], [287, 0.8, 0.055], [409, 0.72, 0.042], [612, 0.62, 0.03], [905, 0.5, 0.021]],
    clack: [[1240, 0.7, 0.014], [1890, 0.55, 0.01], [2710, 0.35, 0.007]],
    drag: [[125, 2.2, 1], [235, 2.4, 0.95], [430, 2.6, 0.8], [780, 2.5, 0.55], [1450, 2, 0.34], [2900, 1.4, 0.16]], bright: 4200,
  },
  tide: { // slate: harder and tighter, the edges ring a little
    body: [[97, 0.95, 0.1], [158, 1, 0.085], [243, 0.8, 0.07], [371, 0.62, 0.055], [548, 0.5, 0.045], [823, 0.42, 0.04], [1190, 0.3, 0.032]],
    clack: [[1710, 0.5, 0.026], [2480, 0.4, 0.02], [3620, 0.28, 0.013]],
    drag: [[138, 2.4, 1], [285, 2.8, 1], [540, 3.4, 0.9], [960, 3.6, 0.62], [1800, 3, 0.32], [3400, 2.2, 0.12]], bright: 6800,
  },
};
const BRONZE = [[623, 0.7, 0.16], [987, 1, 0.13], [1511, 0.7, 0.1], [2167, 0.55, 0.075], [3079, 0.4, 0.05], [4310, 0.25, 0.03]];
const IRON = [[2130, 0.8, 0.034], [3270, 1, 0.028], [4690, 0.7, 0.02], [6420, 0.45, 0.013]];

/** A block of stone landing. weight: 0 pebble .. 1 the whole tower. crush: grit breaking under it. */
function block(x, at, r, court, weight, gain = 1, crush = 0.3) {
  const S = STONE[court], pitch = (1 + 3.4 * (1 - weight) ** 2) * between(r, 0.95, 1.06), tau = 0.3 + 0.7 * weight, scale = (list, k) => list.map(([f, a, d]) => [f, a, d * k]);
  modes(x, at, scale(S.body, tau), r, 0.5 * gain, { pitch, spread: 0.035, soft: 0.0004 }); modes(x, at, scale(S.clack, 0.7 + 0.3 * weight), r, 0.7 * gain, { pitch: sqrt(pitch), spread: 0.05 }); tick(x, at, r, 1.2 * gain, S.bright, 0.0016 + 0.0022 * weight);
  if (crush) mixInto(x, rub(r, 0.05 + 0.2 * weight, (q) => (1 - q) ** 2.5, S.drag, { rate: 700, grain: 0.0022, smoothness: 0.25 }), at, 0.5 * crush * gain);
  return x;
}
/** Small stones scattering: each one skips a few times and dies away. */
function rubble(x, at, r, court, count, over, gain) {
  for (let i = 0; i < count; i++) { let t = at + over * r() ** 1.6, g = gain * between(r, 0.25, 1), gap = between(r, 0.045, 0.12); const w = between(r, 0, 0.3), hops = 2 + floor(r() * 4); for (let k = 0; k < hops; k++) { block(x, t, r, court, w, g, 0.1); t += gap; gap *= between(r, 0.55, 0.8); g *= between(r, 0.4, 0.65); } }
  return x;
}
/** Loose metal: keys on a ring, or links of a chain. */
function links(x, at, r, court, count, over, gain, pitch = 1) {
  for (let i = 0; i < count; i++) { const g = gain * between(r, 0.25, 1) * (1 - 0.55 * i / count), t = at + (i ? over * ((i + 0.7 * r()) / count) ** 1.25 : 0); modes(x, t, IRON, r, 0.35 * g, { pitch: pitch * (court === 'hearth' ? between(r, 0.92, 1.3) : between(r, 0.62, 0.95)), spread: 0.07 }); tick(x, t, r, 0.3 * g, 9000, 0.0007); }
  return x;
}
const drag = (r, secs, speed, court, o = {}, k = 1) => rub(r, secs, speed, STONE[court].drag.map(([f, q, a]) => [f * k, q, a]), { rate: court === 'hearth' ? 170 : 260, grain: court === 'hearth' ? 0.0055 : 0.0035, ...o });

const GRIND_PEAK = 0.22, TURN_PEAK = 0.17, CREAK_END = 0.92; // seconds into the sound; cues() places the sound that much earlier

export const SOUNDS = {
  /** One surge along the board. Swells to its loudest GRIND_PEAK seconds in, where the tower moves fastest. */
  grind(seed, court) {
    const r = rng(seed * 7919 + 11), n = 0.56, x = buffer(n), v = (q) => bump(q * n, 0, GRIND_PEAK - 0.02, GRIND_PEAK + 0.03, n) * (0.8 + 0.2 * sin(q * n * TAU * 15 + seed));
    mixInto(x, drag(r, n, v, court, {}, between(r, 0.92, 1.1))); for (let i = 0; i < 6; i++) { const t = between(r, 0.08, 0.42); block(x, t, r, court, between(r, 0.15, 0.4), 0.16 * v(t / n), 0); }
    if (court === 'tide') links(x, GRIND_PEAK - 0.06, r, court, 4, 0.2, 0.12);
    return finish(x, 0.05);
  },
  /** The dead stop: the leading edge bites, everything above it arrives. */
  halt(seed, court) { const r = rng(seed * 7919 + 23), x = buffer(0.62); block(x, 0, r, court, 0.9, 1, 0.9); block(x, 0.012, r, court, 0.6, 0.45, 0.2); mixInto(x, drag(r, 0.14, (q) => (1 - q) ** 2, court, { rate: 420 }), 0.004, 0.55); links(x, 0.03, r, court, 6, 0.24, court === 'hearth' ? 0.22 : 0.16); return finish(x); },
  /** The base dropping flat again, a slab on a table. */
  slab(seed, court) { const r = rng(seed * 7919 + 31), x = buffer(0.7); block(x, 0, r, court, 1, 1, 0.45); block(x, between(r, 0.018, 0.028), r, court, 0.75, 0.4, 0.1); modes(x, 0, [[112, 0.6, 0.09], [176, 0.4, 0.07]], r, 0.5); return finish(x); },
  /** The parapet is only bedded on the wall: it lands and its merlons chatter. */
  crown(seed, court) {
    const r = rng(seed * 7919 + 43), x = buffer(0.42), n = court === 'hearth' ? 6 : 8; let t = 0, gap = between(r, 0.02, 0.028);
    for (let i = 0; i < n; i++) { block(x, t, r, court, between(r, 0.24, 0.46), (i ? 0.72 : 1) * 0.86 ** i * between(r, 0.75, 1), 0.12); t += gap * between(r, 0.65, 1.35); gap *= 0.97; }
    return finish(x);
  },
  /** The upper tower turning on its string course. Fastest TURN_PEAK seconds in. */
  turn(seed, court) { const r = rng(seed * 7919 + 59), n = 0.44, x = drag(r, n, (q) => bump(q * n, 0, TURN_PEAK, TURN_PEAK + 0.04, n), court, { rate: 120, grain: 0.007, smoothness: 0.05 }, between(r, 1.1, 1.35)); return finish(filter(x, court === 'hearth' ? 1500 : 2400, 0.6, 'low'), 0.05); },
  /** Arms like lintels being lifted: Dunstan's shoulders grate, Skerrow's belt draws tight link by link. */
  raise(seed, court) {
    const r = rng(seed * 7919 + 61), n = 0.62; let x = buffer(n); mixInto(x, drag(r, n, (q) => bump(q, 0, 0.35, 0.6, 1), court, { rate: 90, grain: 0.008, smoothness: 0.03 }, 1.2), 0, 0.8); x = filter(x, 1700, 0.6, 'low');
    if (court === 'tide') for (let i = 0; i < 9; i++) links(x, 0.05 + 0.5 * (i / 9) ** 0.85 + 0.012 * r(), r, court, 1, 0, 0.3 * between(r, 0.6, 1)); else links(x, 0.33, r, court, 3, 0.14, 0.13);
    return finish(x, 0.05);
  },
  /** Mass on its way, 0.24 s ending at the contact: a low rush of air and stone. */
  swing(seed, court) { const r = rng(seed * 7919 + 71), n = 0.26, x = filter(hiss(r, n, (t) => (t / 0.24) ** 2.2 * (t < 0.24 ? 1 : exp(-(t - 0.24) / 0.006))), (q) => 170 + (court === 'hearth' ? 420 : 760) * q * q, 1.1); mixInto(x, drag(r, n, (q) => q ** 1.5 * (q < 0.92 ? 1 : 0), court, {}, 1.2), 0, court === 'hearth' ? 0.12 : 0.3); if (court === 'tide') links(x, 0.05, r, court, 5, 0.17, 0.1); return finish(x, 0.02); },
  /** The blow. Dunstan: two fists, a hair apart, and the bronze belt jarred. Skerrow: one, harder, with the chain belt whipping round. */
  slam(seed, court) {
    const r = rng(seed * 7919 + 83), x = buffer(1.05);
    if (court === 'hearth') { block(x, 0, r, court, 1, 1, 0.7); block(x, between(r, 0.011, 0.017), r, court, 0.9, 0.85, 0.5); modes(x, 0.003, BRONZE, r, 0.17, { spread: 0.03 }); links(x, 0.05, r, court, 8, 0.3, 0.13); } else { block(x, 0, r, court, 0.94, 1.15, 0.9); modes(x, 0.001, BRONZE, r, 0.2, { pitch: 1.32, spread: 0.04 }); modes(x, 0, [[2930, 0.3, 0.05], [4170, 0.22, 0.035]], r, 0.5); links(x, 0.014, r, court, 14, 0.38, 0.3); }
    rubble(x, 0.09, r, court, 5, 0.35, 0.09); return finish(x, 0.06);
  },
  /** Fists on his own plinth: hollow, drier and higher than the slam. */
  plinth(seed, court) { const r = rng(seed * 7919 + 97), x = buffer(0.6); block(x, 0, r, court, 0.72, 1, 0.35); block(x, between(r, 0.004, 0.012), r, court, 0.66, 0.8, 0.2); modes(x, 0, [[214, 1, 0.075], [347, 0.7, 0.055]], r, court === 'hearth' ? 0.55 : 0.4, { pitch: court === 'hearth' ? 1 : 1.2 }); links(x, 0.02, r, court, 7, 0.28, 0.17); return finish(x); },
  /** Grit crushed under the rim as he tips. */
  tilt(seed, court) { const r = rng(seed * 7919 + 101), n = 0.34, x = drag(r, n, (q) => (1 - q) ** 1.4, court, { rate: 130, grain: 0.0045, smoothness: 0.05 }, 1.2); block(x, 0, r, court, 0.5, 0.55, 0.4); return finish(x, 0.05); },
  /** The slow groan before the fall, swelling until the wall comes down CREAK_END seconds in. */
  topple(seed, court) { const r = rng(seed * 7919 + 113), n = CREAK_END + 0.02, x = drag(r, n, (q) => (0.25 + 0.75 * q) * q ** 0.9 * min(1, (1 - q) / 0.06), court, { rate: 75, grain: 0.011, smoothness: 0.05 }, 0.9); for (let i = 0; i < 7; i++) { const t = n * 0.92 * sqrt((i + r()) / 7); block(x, t, r, court, between(r, 0.2, 0.45), 0.13 * (0.3 + t), 0.2); } mixInto(x, filter(hiss(r, n, (t) => 0.5 * (t / n) ** 5), 240, 0.8), 0, 1); return finish(x, 0.05); },
  /** Down like a wall: base, shaft and parapet in one long crash, then small stones. */
  wall(seed, court) {
    const r = rng(seed * 7919 + 127), x = buffer(1.7); block(x, 0, r, court, 1, 1.2, 1); block(x, 0.016, r, court, 0.85, 0.75, 0.6); block(x, between(r, 0.036, 0.05), r, court, 0.6, 0.6, 0.4); modes(x, 0, [[66, 1, 0.17], [104, 0.8, 0.13]], r, 0.6); links(x, 0.04, r, court, 9, 0.4, 0.17);
    rubble(x, 0.06, r, court, 15, 0.75, 0.27); return finish(x, 0.1);
  },
  /** The body settling after the bounce. */
  settle(seed, court) { const r = rng(seed * 7919 + 131), x = buffer(0.8); block(x, 0, r, court, 0.8, 1, 0.5); rubble(x, 0.05, r, court, 5, 0.3, 0.2); return finish(x, 0.05); },
  /** Set up again: a long soft scrape. */
  haul(seed, court) { const r = rng(seed * 7919 + 139), n = 0.6, x = drag(r, n, (q) => bump(q, 0, 0.3, 0.5, 1), court, { rate: 150, smoothness: 0.08 }); return finish(filter(x, 1400, 0.6, 'low'), 0.06); },
  /** Stone teeth: one slow sideways pull, in catches. Strongest in the middle, 0.2 s in. */
  jaw(seed, court) { const r = rng(seed * 7919 + 149), n = 0.4, x = drag(r, n, (q) => bump(q, 0, 0.45, 0.55, 1), court, { rate: 60, grain: 0.007, smoothness: 0.01 }, 1.25); return finish(filter(x, 1900, 0.7, 'low'), 0.04); },
  /** The warden's keys, or two links of the chain belt. */
  keys(seed, court) { const r = rng(seed * 7919 + 151), x = buffer(0.45); links(x, 0, r, court, court === 'hearth' ? 6 : 4, 0.26, 1); if (court === 'tide') block(x, 0.004, r, court, 0.2, 0.18, 0); return finish(x); },
  /** Dunstan's brazier: a few dry pops over a low flutter. Skerrow's lantern: the cage creaks and drips. */
  coals(seed, court) {
    const r = rng(seed * 7919 + 163), n = 1.15, x = buffer(n);
    if (court === 'hearth') { mixInto(x, filter(hiss(r, n, (t) => 0.13 * bump(t, 0, 0.3, 0.7, n) * (0.7 + 0.3 * sin(t * 41 + 2 * sin(t * 13)))), 420, 0.7)); for (let i = 0; i < 11; i++) { const t = i ? n * 0.88 * r() : 0, g = between(r, 0.12, 0.8) ** 1.5; tick(x, t, r, g, between(r, 2500, 8000), between(r, 0.0005, 0.002)); modes(x, t, [[between(r, 900, 2600), 0.35, 0.004], [between(r, 2800, 5200), 0.25, 0.0025]], r, g); } } else {
      const f = between(r, 640, 820); modes(x, 0, IRON, r, 0.25, { pitch: 0.6 }); tick(x, 0, r, 0.2, 5000, 0.0008); mixInto(x, rub(r, 0.5, (q) => bump(q, 0, 0.3, 0.6, 1), [[f, 9, 1], [f * 1.63, 11, 0.8], [f * 2.71, 12, 0.5]], { rate: 85, grain: 0.002, smoothness: 0.02 }), 0, 0.8);
      for (let i = 0; i < 2; i++) { const t = between(r, 0.45, 0.8) + 0.12 * i, g = between(r, 0.2, 0.4), f0 = between(r, 1100, 1700), o = round(t * SR); for (let k = 0, ph = 0; k < 0.05 * SR; k++) { const s = k / SR; ph += TAU * f0 * (1 + 7 * s) / SR; x[o + k] += 0.35 * g * sin(ph) * exp(-s / 0.009) * min(1, s / 0.001); } tick(x, t, r, 0.3 * g, 5000, 0.0008); }
    }
    return finish(x, 0.08);
  },
};

// ------------------------------------------------------------------ cue times, from the poses
const TIMING = { move: (d) => 1.5 + 0.8 * d, attack: 3, captured: 3.2, celebrate: 3.6 }, STOP = 0.86;
const HOLD = 0.35, RISE = 0.75; // DOWN and RISE in reel.js: a piece that fell alone is set up again
/** Eased clock run backwards: seconds into the rise at which the pose is back at p. */
const riseAt = (p) => { let a = 0, b = 1; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (1 - m * m * (3 - 2 * m) > p) a = m; else b = m; } return a * RISE; };
// The idle clock of each lead at the start of its idle and look shots in the film. A caller with another clock passes `idle`.
const FILM = { hearth: { idle: 98.186, look: 99.986 }, tide: { idle: 94.927, look: 98.827 } };
const hash = (n, seed = 0) => { let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(seed | 0, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }; // as in src/math.js, which the poses use

/** Seconds from the start of the action. For look, 0 is when the eyes start to move (actor.eyes.from in reel.js).
 *  Optional: variant (0 or 1), idle: the piece's idle clock at the start, for idle and look. */
export function cues({ court, action, dur, dist = 1, struck, variant = 0, idle }) {
  const T = dur ?? { idle: 1.8, look: 1.7, move: TIMING.move(dist), attack: TIMING.attack, captured: TIMING.captured, celebrate: TIMING.celebrate }[action], H = court === 'hearth', out = [], base = variant * 40 + (H ? 1 : 501);
  const add = (t, sound, gain, n = 0) => { if (t >= 0) out.push({ t, sound, gain, seed: base + n }); };
  if (action === 'idle' || action === 'look') {
    const t0 = idle ?? FILM[court]?.[action] ?? 0, s = (variant * 5 + (H ? 2 : 31)), L = 13;
    for (let k = floor(t0 / L); k <= floor((t0 + T) / L); k++) for (const u of [0.85, 1.7]) { const t = k * L + 2 + 6 * hash(k, s + 3) + u - t0 - 0.2; if (t >= 0 && t < T - 0.15) add(t, 'jaw', 0.13, k % 7 + round(u * 4)); }
    if (action === 'look') for (const [i, p] of [0.1, 0.47, 0.84].entries()) add(p * T - TURN_PEAK, 'turn', [0.12, 0.2, 0.13][i], i); // down to one side, across, back
    else { add(0.12, 'coals', H ? 0.12 : 0.09, floor(t0) % 9); for (let q = Math.ceil((t0 * 1.3 - PI / 2) / PI); ; q++) { const t = (PI / 2 + q * PI) / 1.3 - t0; if (t > T - 0.2) break; if (t > 0.5) { add(t, 'keys', 0.07, q % 11); break; } } } // the ring at the end of its swing
  } else if (action === 'move') {
    const D = max(dist, 0.01), n = max(1, round(D / 0.5)), w = 0.16; add(0.1 * T - 0.1, 'raise', 0.13);
    for (let k = 0; k < n; k++) { const run = (k + 0.5) / n * (1 - w / 2), u = run < w / 2 ? sqrt(2 * w * run) : run + w / 2; add((0.17 + u * (STOP - 0.17)) * T - GRIND_PEAK, 'grind', 0.42 + 0.08 * min(k, 2), k); }
    add(STOP * T, 'halt', 0.8); add((STOP + 0.07) * T, 'slab', 0.6, 1); add((STOP + 0.075) * T, 'crown', 0.36, 2); add((STOP + 0.105) * T, 'crown', 0.2, 3); add((STOP + 0.078) * T, 'keys', 0.16, 4);
  } else if (action === 'attack') {
    const hit = 0.56; add(0.19 * T - 0.12, 'turn', 0.14); add(0.29 * T - 0.24, 'raise', 0.24); add(hit * T - 0.24, 'swing', 0.34); add(hit * T, 'slam', 1);
    add((hit + 0.085) * T, 'crown', 0.4, 1); add((hit + 0.125) * T, 'crown', 0.22, 2); add(0.78 * T - GRIND_PEAK, 'grind', 0.36, 3); add(0.89 * T, 'halt', 0.16, 4);
  } else if (action === 'captured') {
    if (!struck) add(0, 'tilt', 0.4); else add(0.02, 'tilt', 0.3);
    add(0.19 * T, 'slab', 0.72); add(0.24 * T, 'slab', 0.2, 1); add(0.26 * T, 'crown', 0.32, 2); add(0.335 * T, 'tilt', 0.34, 3); add(0.8 * T - CREAK_END, 'topple', 0.4); add(0.8 * T, 'wall', 1); add(0.9 * T, 'settle', 0.24, 1);
    if (!struck) { const up = T + HOLD; add(up + 0.1, 'haul', 0.2); add(up + riseAt(0.33), 'slab', 0.2, 5); add(up + riseAt(0.02), 'slab', 0.13, 6); }
  } else if (action === 'celebrate') {
    add(0.13 * T - 0.24, 'raise', 0.16); for (const [i, at] of [0.3, 0.55].entries()) { const k = i ? 1 : 0.86; add(at * T, 'plinth', 0.8 * k, i); add((at + 0.075) * T, 'crown', 0.5 * k, i + 2); add((at + 0.11) * T, 'crown', 0.24 * k, i + 4); }
    add(0.755 * T - TURN_PEAK, 'turn', 0.1, 6); // one short nod
  }
  return out.sort((a, b) => a.t - b.t);
}
