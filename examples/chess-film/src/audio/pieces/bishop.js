// Bishop. Hearth: boxwood, brass crook. Tide: bog oak, steel armillary sphere whose loose rings chatter.
// Dry mono sounds and their times. The small synthesis tools exported first are shared with knight.js.
import { SR, rng, buffer, mixInto, normalize, edges } from '../dsp.js';

const { PI, sin, cos, exp, min, max, abs, round, floor } = Math;
const TAU = PI * 2;
export const between = (r, a, b) => a + (b - a) * r();
const ease = (x) => { x = min(1, max(0, x)); return x * x * (3 - 2 * x); };
/** Envelope: rises over a..b, holds, falls over c..d (shares of the sound). */
export const swell = (a, b, c, d) => (p) => ease((p - a) / (b - a)) * (1 - ease((p - c) / (d - c)));

// ---------- tools
/** State variable filter. fc: hertz, or a function of seconds. mode: 'low', 'band' (unity at the centre) or 'high'. */
export function filter(x, fc, q, mode) {
  const y = new Float32Array(x.length), k = 1 / q, moving = typeof fc === 'function'; let a = 0, b = 0, g = 0;
  for (let i = 0; i < x.length; i++) {
    if (i === 0 || (moving && i % 16 === 0)) g = Math.tan(PI * min(0.45, (moving ? fc(i / SR) : fc) / SR));
    const h = (x[i] - (k + g) * a - b) / (1 + g * (g + k)), m = g * h + a, l = g * m + b; a = g * h + m; b = g * m + l;
    y[i] = mode === 'low' ? l : mode === 'high' ? h : k * m;
  }
  return y;
}
/** White noise shaped by env(share of the sound). */
export function noise(r, seconds, env = () => 1) { const x = buffer(seconds); for (let i = 0; i < x.length; i++) x[i] = (r() * 2 - 1) * env(i / x.length); return x; }
/** Contacts as a force signal: each [seconds, strength] is a half-sine push. hard: its length in ms, so soft contacts are dull. */
export function contacts(r, seconds, hits, hard, grit = 0.3) {
  const x = buffer(seconds), n = max(2, round(hard / 1000 * SR)), k = PI / 2 / n;
  for (const [t, v] of hits) { const o = round(t * SR); for (let i = 0; i < n && o + i < x.length; i++) x[o + i] += v * k * sin((i + 0.5) / n * PI) * (1 + grit * (r() * 2 - 1)); }
  return x;
}
/** Rings a body: a bank of damped resonators [hertz, level, seconds to fall 60 dB], driven by any signal. */
export function body(x, modes) {
  const y = new Float32Array(x.length);
  for (const [f, level, t60] of modes) {
    const w = TAU * f / SR, d = exp(-6.91 / (t60 * SR)), c = 2 * d * cos(w), e = d * d, g = level * sin(w); let a = 0, b = 0;
    for (let i = 0; i < x.length; i++) { const v = g * x[i] + c * a - e * b; b = a; a = v; y[i] += v; }
  }
  return y;
}
/** Each object differs a little: moves every mode by up to amount, and its level and decay by more. */
export const vary = (r, modes, amount = 0.03) => modes.map(([f, l, t]) => [f * (1 + amount * (r() * 2 - 1)), l * between(r, 0.75, 1.2), t * between(r, 0.85, 1.15)]);
/** Metal is never perfectly even, so each mode is a close pair that beats. */
export const paired = (r, modes) => modes.flatMap(([f, l, t]) => [[f, l * 0.62, t], [f * (1 + between(r, 0.002, 0.007)), l * 0.38, t * 0.85]]);
/** Stick and slip: a train of small releases whose rate follows rate(share), driving a body. Creaks and groans. */
export function stickSlip(r, seconds, rate, env, hard = 0.35) {
  const hits = []; let t = 0.0005;
  while (t < seconds - 0.03) { const p = t / seconds; hits.push([t, env(p) * between(r, 0.45, 1)]); t += between(r, 0.72, 1.32) / rate(p); }
  return contacts(r, seconds, hits, hard, 0.5);
}
/** Random small contacts, density(share) per second. Rattles, jingles and grain. */
export function scatter(r, seconds, density, env, hard) {
  const hits = []; let t = 0, most = 1, loud = 0; for (let i = 0; i <= 40; i++) { most = max(most, density(i / 40)); if (env(i / 40) > env(loud)) loud = i / 40; }
  while ((t -= Math.log(1 - 0.98 * r()) / most) < seconds - 0.02) if (r() * most < density(t / seconds)) hits.push([t, env(t / seconds) * (0.25 + 0.75 * r() ** 2)]);
  if (!hits.length) hits.push([min(loud * seconds, seconds - 0.03), env(loud)]); // sparse ones are never empty
  return contacts(r, seconds, hits, hard, 0.4);
}
/** Small metal moves no air at the bottom: drops the thump that a resonator bank leaves under its lowest mode. */
export const thin = (x) => filter(x, 430, 0.7, 'high');
/** Cloth and leather brushing on itself: thin noise broken up by slow uneven folds. */
export function rustle(r, seconds, env, low = 900, high = 5200) {
  const folds = filter(noise(r, seconds), 26, 0.8, 'low'), x = noise(r, seconds, env); let m = 0; for (const v of folds) m = max(m, abs(v));
  for (let i = 0; i < x.length; i++) x[i] *= 0.12 + (abs(folds[i]) / m) ** 1.3;
  return filter(filter(x, low, 0.7, 'high'), high, 0.7, 'low');
}
export const blend = (seconds, ...layers) => { const y = buffer(seconds); for (const [x, gain, at = 0] of layers) mixInto(y, x, at, gain); return y; };
/** Peak of a layer brought to 1, so that blend levels mean what they say. */
export const unit = (x) => normalize(x, 1);
/** Last step of every sound: no DC, no clicks, peak 0.9. drive rounds the first spike of a contact off, so its body is heard and not only a tick. */
export function finish(x, fadeIn = 0.0006, fadeOut = 0.03, drive = 0) {
  if (drive) { unit(x); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(drive * x[i]); }
  const y = edges(filter(filter(x, 32, 0.7, 'high'), 18000, 0.7, 'low'), fadeIn, fadeOut), n = y.length; let mean = 0; for (const v of y) mean += v / n;
  for (let i = 0; i < n; i++) y[i] -= mean * 2 * sin(PI * i / (n - 1)) ** 2; // what the filter left, taken out under a curve that is zero at both ends
  return normalize(y);
}
/** finish for contacts. */
export const strikeFinish = (x, fadeOut = 0.03, drive = 2.4) => finish(x, 0.0004, fadeOut, drive);

// ---------- materials
const isTide = (court) => court === 'tide';
/** The turned base, and the table answering under it. */
const BASE = { hearth: [[212, 0.6, 0.1], [436, 0.75, 0.085], [742, 0.9, 0.075], [1218, 0.75, 0.058], [1905, 0.5, 0.04], [3080, 0.3, 0.026]], tide: [[158, 0.7, 0.12], [331, 0.85, 0.1], [604, 0.85, 0.08], [967, 0.6, 0.058], [1590, 0.36, 0.04], [2540, 0.2, 0.024]] };
/** Thin wood under strain. */
const STRAIN = { hearth: [[388, 0.5, 0.05], [812, 1, 0.04], [1340, 0.9, 0.03], [2170, 0.6, 0.022], [3420, 0.3, 0.014]], tide: [[274, 0.7, 0.06], [566, 1, 0.045], [948, 0.8, 0.034], [1610, 0.45, 0.024], [2630, 0.2, 0.015]] };
/** The staff shaft, struck end on. */
const SHAFT = { hearth: [[540, 0.6, 0.07], [1130, 1, 0.055], [1980, 0.7, 0.04], [3150, 0.4, 0.028], [4700, 0.2, 0.018]], tide: [[430, 0.7, 0.08], [905, 1, 0.06], [1620, 0.65, 0.042], [2700, 0.35, 0.03], [4150, 0.2, 0.018]] };
/** Brass crook: a curled bar with a warm ring. Armillary sphere: four thin hoops, higher, with no common pitch. */
const HEAD = {
  hearth: [[688, 0.55, 0.62], [1214, 0.8, 0.55], [1937, 0.7, 0.46], [2866, 0.5, 0.36], [4013, 0.34, 0.27], [5521, 0.2, 0.18]],
  tide: [[1183, 0.35, 0.5], [1766, 0.6, 0.56], [2489, 0.8, 0.5], [3317, 0.75, 0.42], [4402, 0.65, 0.34], [5836, 0.5, 0.26], [7610, 0.34, 0.18]],
};

/** The staff head disturbed: one swing of the brass, or loose hoops ticking against each other. */
function headRing(r, court, seconds, amount) {
  const modes = paired(r, vary(r, HEAD[court], 0.012));
  if (!isTide(court)) return unit(thin(body(contacts(r, seconds, [[0, 1], [between(r, 0.02, 0.03), 0.25 * amount]], 0.22, 0.5), modes)));
  const hits = [[0, 1]]; let t = 0, gap = between(r, 0.026, 0.036); for (let i = 0; i < 9 * amount; i++) { t += gap * between(r, 0.8, 1.25); gap *= 0.9; hits.push([t, 0.75 * 0.8 ** i * between(r, 0.6, 1)]); }
  return unit(thin(body(contacts(r, seconds, hits, 0.12, 0.6), modes)));
}

/** Slide of the base edge on polished wood. It breathes with the speed of the move: grain, a low rub, no hiss. */
function slide(seed, court, seconds) {
  const r = rng(seed), T = isTide(court), speed = (p) => Math.max(0, sin(PI * min(1, max(0, p)) ** 0.92)) ** 1.25;
  const grain = body(scatter(r, seconds, (p) => 200 + 1500 * speed(p), speed, 0.3), vary(r, STRAIN[court], 0.05));
  const rub = filter(filter(noise(r, seconds, speed), (t) => (T ? 330 : 470) + (T ? 520 : 800) * speed(t / seconds), 1.1, 'band'), 3200, 0.7, 'low');
  const table = filter(noise(r, seconds, speed), T ? 150 : 195, 2.2, 'band');
  return finish(blend(seconds, [unit(grain), 0.62], [unit(rub), 0.6], [unit(table), T ? 0.5 : 0.34]), 0.02, 0.05);
}

/** Wood meeting wood. weight 0..1: from a tick to a full set-down. */
function knock(r, court, seconds, hits, weight) {
  const low = BASE[court].map(([f, l, t], i) => [f, l * (i < 2 ? 0.35 + 0.65 * weight : 1), t * (0.75 + 0.35 * weight)]);
  const x = contacts(r, seconds, hits, 0.32 + 0.4 * weight + (isTide(court) ? 0.15 : 0), 0.35);
  return unit(blend(seconds, [unit(body(x, vary(r, low))), 1], [filter(x, 2600, 0.7, 'high'), 0.5]));
}

export const SOUNDS = {
  /** A slow lean: dry wood giving way in small uneven steps, slowing down. Swells in over 30 ms. */
  leanCreak(seed, court) {
    const r = rng(seed), s = 0.34, top = between(r, 62, 78) * (isTide(court) ? 0.78 : 1), env = swell(0, 0.2, 0.55, 1);
    const x = stickSlip(r, s, (p) => top * (0.62 + 0.75 * sin(PI * p ** 0.7)), env);
    return finish(blend(s, [unit(body(x, vary(r, STRAIN[court], 0.05))), 1], [unit(rustle(r, s, env, 700, 3600)), 0.1]), 0.004);
  },
  /** One smooth slide, loudest in the middle. Lengths match a two square, a short and a long move. */
  glide: (seed, court) => slide(seed, court, 0.97),
  glideShort: (seed, court) => slide(seed, court, 0.55),
  glideLong: (seed, court) => slide(seed, court, 1.45),
  /** The base comes down flat after a lean. */
  setDown(seed, court) {
    const r = rng(seed); return strikeFinish(knock(r, court, 0.24, [[0, 1], [between(r, 0.016, 0.024), 0.3], [between(r, 0.036, 0.046), 0.12]], 0.75));
  },
  /** Metal foot of the staff on the base: small, high and exact, with a trace of the staff head. */
  ferrule(seed, court) {
    const r = rng(seed), s = 0.3, x = contacts(r, s, [[0, 1], [between(r, 0.021, 0.03), 0.16]], 0.18, 0.4);
    return strikeFinish(blend(s, [unit(body(x, vary(r, SHAFT[court]))), 1], [unit(body(x, vary(r, [[2950, 1, 0.05], [5320, 0.7, 0.03], [7900, 0.35, 0.02]]))), 0.28], [headRing(r, court, s, 0.5), isTide(court) ? 0.13 : 0.1]), 0.03, 2);
  },
  /** Staff cutting the air. Rises for 0.13 s and is gone at 0.18 s, so it leads into the jab. */
  swish(seed, court) {
    const r = rng(seed), s = 0.19, env = (p) => min(1, p / 0.7) ** 2.6 * (1 - ease((p - 0.72) / 0.28)), f = isTide(court) ? 0.8 : 1;
    const air = filter(noise(r, s, env), (t) => f * (500 + 2300 * min(1, t / 0.135) ** 2), 1.5, 'band'), low = filter(noise(r, s, env), (t) => f * (240 + 500 * min(1, t / 0.135)), 1.8, 'band');
    return finish(blend(s, [unit(air), 1], [unit(low), 0.5]), 0.01, 0.02);
  },
  /** The blow. A hard tip on a wooden pawn, the shaft jarring, then the crook ringing or the hoops chattering. */
  jab(seed, court) {
    const r = rng(seed), s = isTide(court) ? 0.62 : 0.7, x = contacts(r, s, [[0, 1], [between(r, 0.008, 0.012), 0.3]], 0.2, 0.6);
    const crack = filter(noise(r, s, (p) => exp(-p * s / 0.0035)), 3300, 0.8, 'band');
    return strikeFinish(blend(s, [unit(body(x, vary(r, SHAFT[court]))), 0.9], [knock(r, court, s, [[0.0005, 1]], 0.55), 0.7], [unit(crack), 0.55], [headRing(r, court, s, 1), isTide(court) ? 0.5 : 0.36, 0.0015]), 0.06);
  },
  /** Rocked back on to the edge of the base: a scuff and a wooden bump. */
  rimBite(seed, court) {
    const r = rng(seed), s = 0.22, scuff = body(scatter(r, s, (p) => 1900 * (1 - p), (p) => exp(-p * 5), 0.3), vary(r, STRAIN[court]));
    return strikeFinish(blend(s, [knock(r, court, s, [[0, 1], [0.013, 0.35]], 0.3), 0.85], [unit(scuff), 0.4]));
  },
  /** Stiff as a post: the body and the rim of the base meet the board. Cape under the wood, staff jarred. */
  toppleRim(seed, court) {
    const r = rng(seed), s = 0.5, T = isTide(court), k = knock(r, court, s, [[0, 1], [between(r, 0.011, 0.016), 0.55], [between(r, 0.034, 0.043), 0.2]], 1), board = body(contacts(r, s, [[0, 1]], 2.6, 0.1), [[T ? 86 : 104, 1, 0.16], [T ? 139 : 163, 0.6, 0.12]]);
    return strikeFinish(blend(s, [k, 1], [unit(board), 0.5], [headRing(r, court, s, 0.9), T ? 0.26 : 0.17, 0.006], [unit(rustle(r, 0.16, (p) => (1 - p) ** 2)), 0.12]), 0.06, 2.8);
  },
  /** The mitre knocks the board and comes to rest: hollow, lighter and higher than the first contact. */
  toppleMitre(seed, court) {
    const r = rng(seed), s = 0.26, f = isTide(court) ? 0.8 : 1, x = contacts(r, s, [[0, 1], [between(r, 0.046, 0.056), 0.3], [between(r, 0.082, 0.092), 0.12]], 0.4, 0.4);
    return strikeFinish(blend(s, [unit(body(x, vary(r, [[618 * f, 1, 0.07], [1045 * f, 0.9, 0.055], [1730 * f, 0.6, 0.04], [2790 * f, 0.35, 0.026], [4300 * f, 0.15, 0.015]]))), 1], [headRing(r, court, s, 0.5), 0.07]));
  },
  /** Set upright again: cape and a light scrape of the rim. Swells in, no contact of its own. */
  rise(seed, court) {
    const r = rng(seed), s = 0.42, env = swell(0, 0.3, 0.5, 1), rub = body(scatter(r, s, () => 700, env, 0.4), vary(r, STRAIN[court], 0.05));
    return finish(blend(s, [unit(rustle(r, s, env, 600, 4200)), 0.7], [unit(rub), 0.6]), 0.01, 0.05);
  },
  /** Cape and sleeve moving. */
  cloth(seed, court) {
    const r = rng(seed), s = 0.36; return finish(rustle(r, s, swell(0, 0.28, 0.4, 1), isTide(court) ? 520 : 760, isTide(court) ? 3300 : 4800), 0.008, 0.05);
  },
  /** Staff lifted and turned in the air: brass humming faintly in its socket, or hoops tumbling round. */
  flourish(seed, court) {
    const r = rng(seed), s = 0.75, T = isTide(court), modes = paired(r, vary(r, HEAD[court], 0.012)), env = swell(0, 0.25, 0.45, 1);
    const metal = thin(body(scatter(r, s, () => (T ? 34 : 15), env, T ? 0.12 : 0.3), modes)), air = filter(noise(r, s, env), (t) => 700 + 900 * sin(PI * t / s), 1.4, 'band');
    return finish(blend(s, [unit(metal), T ? 0.8 : 0.6], [unit(air), 0.42], [unit(rustle(r, s, env)), 0.3]), 0.006, 0.09);
  },
};

// ---------- times. All shares of the action are read from the pose curves in src/pieces/bishop.js and checked against the posed figure
// by tools/audio/check-bishop-knight.mjs. HIT and EARLY repeat timing.attackHit and BLOW.bishop.early; DOWN and RISE repeat reel.js.
const HIT = 0.52, EARLY = 0.05, DOWN = 0.35, RISE = 0.75;
/** idle and look: t = 0 is the start of the shot. The Tide glance starts 0.15 s late, as in reel.js, and that is included here. */
export function cues({ court, action, dur, struck }) {
  const T = isTide(court), late = T ? 0.15 : 0, base = T ? 500 : 100; let n = 0;
  const cue = (t, sound, gain) => ({ t, sound, gain, seed: base + n++ });
  if (action === 'idle') return T ? [cue(0.55, 'cloth', 0.1), cue(1.2, 'leanCreak', 0.1)] : [cue(0.3, 'leanCreak', 0.11), cue(1.45, 'cloth', 0.1)];
  if (action === 'look') return [cue(0.06 + late, 'cloth', 0.14), cue(0.66 + late, 'leanCreak', 0.15), cue(1.28 + late, 'cloth', 0.1)];
  if (action === 'move') {
    const len = 0.73 * dur, slides = len < 0.8 ? 'glideShort' : len < 1.25 ? 'glide' : 'glideLong';
    return [
      cue(0.02 * dur, 'leanCreak', 0.34), cue(0.13 * dur, slides, 0.42), // back first, then away on the front edge
      cue(0.789 * dur, 'setDown', 0.55),  // the lean passes through level
      cue(0.885 * dur, 'ferrule', 0.42),  // the staff stands on the base again
    ];
  }
  if (action === 'attack') {
    const hit = dur * HIT - EARLY;
    return [
      cue(0.02 * dur, 'leanCreak', 0.22), cue(0.1 * dur, 'glideShort', 0.34), cue(hit - 0.15, 'swish', 0.42), cue(hit, 'jab', 1),
      cue(0.55 * dur, 'glideShort', 0.24), cue(0.741 * dur, 'setDown', 0.3), cue(0.854 * dur, 'ferrule', 0.4),
    ];
  }
  if (action === 'captured') {
    const list = [
      cue(0, 'rimBite', struck ? 0.3 : 0.5), cue(0.25 * dur, 'leanCreak', 0.34), cue(0.43 * dur, 'leanCreak', 0.26), // hangs at the balance point
      cue(0.66 * dur, 'toppleRim', 0.95), cue(0.83 * dur, 'toppleMitre', 0.55), cue(0.93 * dur, 'toppleMitre', 0.16),
    ];
    if (!struck) list.push(cue(dur + DOWN + 0.27, 'rise', 0.24), cue(dur + DOWN + RISE - 0.015, 'setDown', 0.32)); // a pawn's victim stays down
    return list;
  }
  if (action === 'celebrate') return [
    cue(0.107 * dur, 'flourish', 0.36), cue(0.3 * dur, 'flourish', 0.28), // staff off the base, then the turn of the wrist
    cue(0.507 * dur, 'ferrule', 0.62), cue(0.62 * dur, 'ferrule', 0.5),   // two dry taps
    cue(0.655 * dur, 'cloth', 0.24), cue(0.69 * dur, 'leanCreak', 0.17), cue(0.86 * dur, 'cloth', 0.14), // the bow, and up again
  ];
  return [];
}
