// Knight. Ember, Hearth: pale wood, leather bridle, a brass sun medallion. Undertow, Tide: driftwood under steel plates.
// Dry mono sounds and their times. The synthesis tools come from bishop.js.
import { rng } from '../dsp.js';
import { between, swell, filter, noise, contacts, body, vary, paired, thin, stickSlip, scatter, rustle, blend, unit, finish, strikeFinish } from './bishop.js';

const { PI, sin, exp, min, max } = Math;
const isTide = (court) => court === 'tide';

// ---------- materials
/** Heavier and more hollow than the bishop: a carved body on a broad base. */
const WOOD = { hearth: [[168, 0.7, 0.13], [309, 0.85, 0.11], [523, 0.95, 0.09], [871, 0.7, 0.068], [1390, 0.5, 0.046], [2260, 0.3, 0.028]], tide: [[127, 0.75, 0.15], [241, 0.9, 0.125], [418, 0.9, 0.1], [702, 0.65, 0.072], [1130, 0.42, 0.048], [1880, 0.24, 0.028]] };
/** The base edge as a hoof: a short hollow clop. */
const HOOF = { hearth: [[462, 0.8, 0.08], [823, 1, 0.075], [1318, 0.7, 0.05], [2130, 0.35, 0.025], [3500, 0.15, 0.015]], tide: [[371, 0.9, 0.09], [668, 1, 0.078], [1090, 0.6, 0.052], [1810, 0.3, 0.026], [3010, 0.15, 0.015]] };
const GROAN = { hearth: [[246, 0.7, 0.07], [497, 1, 0.055], [905, 0.8, 0.04], [1520, 0.5, 0.028], [2480, 0.25, 0.018]], tide: [[188, 0.8, 0.08], [386, 1, 0.06], [719, 0.75, 0.044], [1240, 0.4, 0.03], [2050, 0.2, 0.018]] };
/** Medallion and buckles: small thick brass. Neck and face plates: thin steel sheets, lower and more crowded. */
const HARNESS = {
  hearth: [[1642, 0.7, 0.3], [2390, 0.8, 0.28], [3475, 0.6, 0.22], [4630, 0.42, 0.17], [6180, 0.26, 0.12]],
  tide: [[742, 0.4, 0.2], [1106, 0.6, 0.24], [1583, 0.7, 0.24], [2247, 0.75, 0.22], [2980, 0.7, 0.19], [3890, 0.6, 0.16], [5160, 0.45, 0.13], [6720, 0.3, 0.1]],
};
const LEATHER = [[310, 0.8, 0.03], [640, 1, 0.024], [1180, 0.7, 0.018], [1960, 0.35, 0.012]], HIDE = { hearth: LEATHER, tide: LEATHER.map(([f, l, t]) => [f * 0.72, l, t * 1.2]) }; // the dark strap is thicker and wet

/** Fittings thrown about: density per second over the sound. */
function rattle(r, court, seconds, density, env) {
  const T = isTide(court), metal = thin(body(scatter(r, seconds, (p) => density * (T ? 1.3 : 0.8) * env(p), env, T ? 0.2 : 0.14), paired(r, vary(r, HARNESS[court], 0.02))));
  return T ? unit(metal) : unit(blend(seconds, [unit(metal), 1], [unit(body(scatter(r, seconds, () => density * 0.7, env, 0.8), vary(r, HIDE[court], 0.06))), 0.5]));
}
const fall = (tau) => (p) => exp(-p / tau);

/** Wood on the board, the board answering, then the harness catching up. */
function landing(r, court, seconds, { hits, board, metal, hard }) {
  const T = isTide(court), x = contacts(r, seconds, hits, hard, 0.3), deep = body(contacts(r, seconds, hits.slice(0, 2), 3, 0.1), [[T ? 74 : 91, 1, 0.2], [T ? 118 : 143, 0.7, 0.15]]);
  return blend(seconds, [unit(body(x, vary(r, WOOD[court]))), 1], [unit(body(x, vary(r, HOOF[court]))), 0.45], [unit(deep), board], [rattle(r, court, seconds, 60, fall(0.3)), metal, 0.012], [unit(filter(x, 2400, 0.7, 'high')), 0.2]);
}

/** Rush of air round a leap. peak: share of the sound at which it is fastest. */
function rush(seed, court, seconds, peak) {
  const r = rng(seed), T = isTide(court), env = (p) => (p < peak ? sin(PI / 2 * p / peak) ** 1.6 : max(0, 1 - (p - peak) / (1 - peak)) ** 1.5), f = T ? 0.78 : 1;
  const air = filter(noise(r, seconds, env), (t) => f * (240 + 1250 * env(t / seconds)), 2.6, 'band'), low = filter(noise(r, seconds, env), (t) => f * (130 + 210 * env(t / seconds)), 2, 'band');
  // The saddle cloth and mane beat in the wind, faster as he speeds up.
  const beats = []; let t = 0.05 * seconds; while (t < seconds - 0.05) { beats.push([t, between(r, 0.6, 1)]); t += between(r, 0.8, 1.2) / (9 + 11 * env(t / seconds)); }
  const flap = noise(r, seconds, (p) => env(p) * beats.reduce((m, [at, v]) => { const d = p * seconds - at; return d < 0 || d > 0.05 ? m : max(m, v * min(1, d / 0.004) * exp(-d / 0.012)); }, 0));
  return finish(blend(seconds, [unit(air), 0.8], [unit(low), 0.45], [unit(filter(flap, f * 820, 1.1, 'band')), 0.75], [rattle(r, court, seconds, T ? 22 : 12, env), T ? 0.3 : 0.16]), 0.012, 0.05);
}

/** Air blown through loose lips: noise in three nostril resonances, chopped by a flutter that slows as the breath runs out. */
function blow(seed, court, { seconds, flutter, depth, open }) {
  const r = rng(seed), f = (isTide(court) ? 0.84 : 1) * between(r, 0.94, 1.06), x = noise(r, seconds), top = flutter * between(r, 0.92, 1.08); let phase = 0, wide = 1;
  for (let i = 0; i < x.length; i++) {
    const p = i / x.length, breath = min(1, p / open) ** 1.5 * (1 - p) ** 1.3; phase += top * (1.12 - 0.5 * p) / 48000; if (phase >= 1) { phase -= 1; wide = between(r, 0.6, 1.15); }
    const lip = max(0, sin(PI * min(1, phase / 0.72))) ** 1.4 * wide, chop = depth * min(1, p * 5); // the flutter sets in once the air moves
    x[i] *= breath * (1 - chop + chop * lip);
  }
  const res = (hz, q) => unit(filter(x, (t) => hz * f * (1.08 - 0.22 * t / seconds), q, 'band'));
  return finish(blend(seconds, [res(520, 2.4), 0.75], [res(1380, 2.8), 0.9], [res(2750, 2.6), 0.5], [unit(filter(x, 4200, 0.7, 'high')), 0.13]), 0.005, 0.05);
}

export const SOUNDS = {
  /** Sinking before the spring: cloth, strap and a tightening of the wood. Swells in. */
  gather(seed, court) {
    const r = rng(seed), s = 0.32, env = swell(0, 0.35, 0.6, 1), x = stickSlip(r, s, (p) => 34 + 44 * p, env, 0.8);
    return finish(blend(s, [unit(body(x, vary(r, HIDE[court], 0.06))), 0.8], [unit(rustle(r, s, env, isTide(court) ? 300 : 420, isTide(court) ? 2200 : 3000)), 0.5], [rattle(r, court, s, isTide(court) ? 18 : 10, env), isTide(court) ? 0.42 : 0.14]), 0.006, 0.05);
  },
  /** Rearing: the body groans as the weight goes on to the back edge, faster and higher as it rises. */
  rear(seed, court) {
    const r = rng(seed), s = 0.42, low = between(r, 30, 37) * (isTide(court) ? 0.8 : 1), env = swell(0, 0.18, 0.6, 1);
    const x = stickSlip(r, s, (p) => low * (1 + 1.5 * p), env, 0.55), knock = contacts(r, s, [[0, 0.5]], 1, 0.3);
    return finish(blend(s, [unit(body(x, vary(r, GROAN[court], 0.05))), 1], [body(knock, WOOD[court]), 0.5], [rattle(r, court, s, 12, env), isTide(court) ? 0.16 : 0.08]), 0.0006, 0.05);
  },
  /** The same strain cut short: the back edge loads for a fifth of a second before he springs. */
  heave(seed, court) {
    const r = rng(seed), s = 0.21, env = (p) => min(1, p / 0.7) * (p > 0.8 ? (1 - p) / 0.2 : 1), x = stickSlip(r, s, (p) => (isTide(court) ? 44 : 55) * (1 + 1.2 * p), env, 0.5);
    return finish(blend(s, [unit(body(x, vary(r, GROAN[court], 0.05))), 1], [unit(rustle(r, s, env, 500, 3200)), 0.2]), 0.004, 0.02);
  },
  /** The push off: one short hollow knock and a scrape of the back edge. */
  kick(seed, court) {
    const r = rng(seed), s = 0.2, scrape = body(scatter(r, s, () => 1300, (p) => exp(-p * 7), 0.35), vary(r, GROAN[court]));
    return strikeFinish(blend(s, [unit(body(contacts(r, s, [[0, 1]], 0.7, 0.4), vary(r, HOOF[court]))), 1], [unit(scrape), 0.38]));
  },
  /** Through the air. leap is the high arc of a move, dive the short steep attack; both are fastest near the end. */
  leap: (seed, court) => rush(seed, court, 0.76, 0.62),
  dive: (seed, court) => rush(seed, court, 0.4, 0.74),
  /** Front edge meets the board with all the weight behind it, and the harness jumps. */
  land(seed, court) {
    const r = rng(seed), s = 0.6; return strikeFinish(landing(r, court, s, { hits: [[0, 1], [between(r, 0.013, 0.018), 0.4]], board: 0.75, metal: isTide(court) ? 0.42 : 0.3, hard: 0.8 }), 0.08, 2.8);
  },
  /** A dry hoof beat: the rest of the base slaps down, a paw, a stamp. */
  clop(seed, court) {
    const r = rng(seed), s = 0.22, x = contacts(r, s, [[0, 1], [between(r, 0.009, 0.013), 0.25]], 0.6, 0.35);
    return strikeFinish(blend(s, [unit(body(x, vary(r, HOOF[court]))), 1], [unit(body(x, vary(r, WOOD[court]))), 0.5], [rattle(r, court, s, 26, fall(0.35)), isTide(court) ? 0.12 : 0.06, 0.008]));
  },
  /** The blow from above: wood crushing on to wood, with the medallion or the steel face plate in it. */
  strike(seed, court) {
    const r = rng(seed), s = 0.55, T = isTide(court), crack = filter(noise(r, s, (p) => exp(-p * s / 0.006)), T ? 2300 : 1700, 0.8, 'band');
    const plate = thin(body(contacts(r, s, [[0, 1], [0.017, 0.4], [0.041, 0.2]], T ? 0.25 : 0.4, 0.5), paired(r, vary(r, HARNESS[court], 0.02))));
    return strikeFinish(blend(s, [landing(r, court, s, { hits: [[0, 1], [between(r, 0.007, 0.011), 0.6], [between(r, 0.026, 0.033), 0.25]], board: 0.3, metal: 0.1, hard: 0.6 }), 0.8], [unit(crack), 0.6], [unit(plate), T ? 0.8 : 0.45]), 0.07);
  },
  /** Thrown back on to the rim, everything loose on him jolted. */
  recoil(seed, court) {
    const r = rng(seed), s = 0.36, x = contacts(r, s, [[0, 1], [0.021, 0.4]], 0.8, 0.4);
    return strikeFinish(blend(s, [unit(body(x, vary(r, WOOD[court]))), 0.8], [rattle(r, court, s, 55, fall(0.4)), isTide(court) ? 0.5 : 0.38, 0.002], [unit(rustle(r, s, (p) => (1 - p) ** 2)), 0.22]));
  },
  /** Reeling round the edge of the base: a rolling rub with the bumps of the rim in it, slowing down. */
  sway(seed, court) {
    const r = rng(seed), s = 0.62, env = swell(0, 0.2, 0.55, 1), hits = []; let t = 0.02, gap = 0.062; while (t < s - 0.06) { hits.push([t, env(t / s) * between(r, 0.6, 1)]); t += gap * between(r, 0.85, 1.15); gap *= 1.08; }
    const rub = body(scatter(r, s, () => 800, env, 0.5), vary(r, GROAN[court], 0.04));
    return finish(blend(s, [unit(body(contacts(r, s, hits, 1.1, 0.4), vary(r, WOOD[court]))), 0.85], [unit(rub), 0.5], [rattle(r, court, s, 14, env), 0.14]), 0.004, 0.05);
  },
  /** On his side: long body, then neck and head, then the fittings running out. The heaviest sound of the two pieces. */
  topple(seed, court) {
    const r = rng(seed), s = 0.75, b = between(r, 0.02, 0.027); return strikeFinish(landing(r, court, s, { hits: [[0, 1], [b, 0.6], [b * 2.4, 0.3]], board: 0.75, metal: isTide(court) ? 0.5 : 0.34, hard: 1 }), 0.1, 3);
  },
  /** Rocks back and settles. */
  settle(seed, court) {
    const r = rng(seed), s = 0.28; return strikeFinish(landing(r, court, s, { hits: [[0, 1], [between(r, 0.03, 0.04), 0.35]], board: 0.4, metal: 0.16, hard: 0.8 }));
  },
  /** Set upright again: cloth, strap or plate, and a light scrape. Swells in. */
  rise(seed, court) {
    const r = rng(seed), s = 0.4, env = swell(0, 0.3, 0.5, 1), rub = body(scatter(r, s, () => 650, env, 0.5), vary(r, GROAN[court], 0.05));
    return finish(blend(s, [unit(rustle(r, s, env, 500, 3600)), 0.6], [unit(rub), 0.6], [rattle(r, court, s, 14, env), 0.2]), 0.01, 0.05);
  },
  /** An ear turning on its joint: two tiny ticks and a brush of hair. */
  ear(seed, court) {
    const r = rng(seed), s = 0.13, f = isTide(court) ? 0.85 : 1, x = contacts(r, s, [[0, 1], [between(r, 0.034, 0.046), 0.55]], 0.3, 0.6);
    return finish(blend(s, [unit(body(x, vary(r, [[1480 * f, 1, 0.022], [2360 * f, 0.8, 0.016], [3900 * f, 0.4, 0.011]]))), 0.8], [unit(rustle(r, s, swell(0, 0.2, 0.3, 1), 1500, 6500)), 0.35]));
  },
  /** Head tossed from side to side: the mane sweeps three times and the harness goes with it. */
  toss(seed, court) {
    const r = rng(seed), s = 0.6, env = (p) => sin(PI * p) ** 0.7 * (0.15 + 0.85 * sin(3 * PI * p) ** 2), hair = filter(rustle(r, s, env, 600, 4600), (t) => (isTide(court) ? 950 : 1250) + 1300 * sin(3 * PI * t / s) ** 2, 2.4, 'band');
    return finish(blend(s, [unit(hair), 0.8], [rattle(r, court, s, 34, env), isTide(court) ? 0.55 : 0.42]), 0.004, 0.06);
  },
  /** Bridle or plates shifting as the neck turns. */
  tack(seed, court) {
    const r = rng(seed), s = 0.3, env = swell(0, 0.15, 0.4, 1), x = stickSlip(r, s, (p) => 52 - 20 * p, env, 0.9);
    return finish(blend(s, [unit(body(x, vary(r, HIDE[court], 0.08))), isTide(court) ? 0.35 : 0.8], [rattle(r, court, s, isTide(court) ? 26 : 11, env), isTide(court) ? 0.6 : 0.24]), 0.003, 0.05);
  },
  /** Breathy snort through fluttering lips. No voice in it, and not a whinny. */
  snort: (seed, court) => blow(seed, court, { seconds: 0.62, flutter: 27, depth: 0.88, open: 0.07 }),
  /** A long last breath, hardly any flutter. */
  breath: (seed, court) => blow(seed, court, { seconds: 0.55, flutter: 13, depth: 0.3, open: 0.3 }),
};

// ---------- times. All shares of the action are read from the pose curves in src/pieces/knight.js and checked against the posed figure
// by tools/audio/check-bishop-knight.mjs. HIT and EARLY repeat timing.attackHit and BLOW.knight.early; DOWN and RISE repeat reel.js.
const HIT = 0.5, EARLY = 0.1, DOWN = 0.35, RISE = 0.75;
/** idle and look: t = 0 is the start of the shot. Ear flicks and pawing depend on the film clock, so these are the ones seen in the
 *  knight chapter. The Tide glance starts 0.15 s late, as in reel.js, and that is included here. */
export function cues({ court, action, dur, struck }) {
  const T = isTide(court), base = T ? 700 : 300; let n = 0;
  const cue = (t, sound, gain) => ({ t, sound, gain, seed: base + n++ });
  if (action === 'idle') return T ? [cue(0.35, 'tack', 0.1), cue(0.91, 'ear', 0.12)] : [cue(0.46, 'ear', 0.12), cue(1.0, 'tack', 0.09), cue(1.45, 'clop', 0.16)]; // Ember paws the board once
  if (action === 'look') return T ? [cue(0.24, 'tack', 0.15), cue(0.86, 'tack', 0.17), cue(1.5, 'tack', 0.1)] : [cue(0.1, 'clop', 0.13), cue(0.75, 'ear', 0.13), cue(1.32, 'tack', 0.14)]; // second paw tap, ear, head back
  if (action === 'move') return [
    cue(0.02 * dur, 'gather', 0.3), cue(0.06 * dur, 'heave', 0.36), cue(0.2 * dur, 'kick', 0.42), cue(0.22 * dur, 'leap', 0.42),
    cue(0.74 * dur, 'land', 0.88), cue(0.79 * dur, 'clop', 0.5), // front edge, then the whole base
  ];
  if (action === 'attack') return [
    cue(0.055 * dur, 'rear', 0.4), cue(0.1 * dur, 'snort', 0.4), cue(0.27 * dur, 'kick', 0.42), cue(dur * HIT - EARLY - 0.32, 'dive', 0.45),
    cue(dur * HIT - EARLY, 'strike', 1), cue(HIT * dur, 'land', 0.6), cue(0.55 * dur, 'clop', 0.45), // the pawn, the front edge, the whole base
    cue(0.72 * dur, 'clop', 0.55), cue(0.735 * dur, 'toss', 0.3), // the stamp that seals it, then the head shake
  ];
  if (action === 'captured') {
    const list = [
      cue(0, 'recoil', struck ? 0.35 : 0.55), cue(0.04 * dur, 'snort', 0.26), cue(0.1 * dur, 'sway', 0.34), cue(0.39 * dur, 'clop', 0.36), // flat for a moment
      cue(0.47 * dur, 'rear', 0.32), cue(0.68 * dur, 'topple', 1), cue(0.8 * dur, 'settle', 0.32), cue(0.83 * dur, 'breath', 0.2), cue(0.9 * dur, 'settle', 0.12),
    ];
    if (!struck) list.push(cue(dur + DOWN + 0.27, 'rise', 0.24), cue(dur + DOWN + 0.417, 'clop', 0.2), cue(dur + DOWN + RISE - 0.02, 'settle', 0.28));
    return list;
  }
  if (action === 'celebrate') return [
    cue(0.07 * dur, 'rear', 0.3), cue(0.334 * dur, 'clop', T ? 0.32 : 0.45), cue(0.36 * dur, 'rear', 0.4), cue(0.405 * dur, 'snort', 0.42), // mouth opens on the second rear
    cue(0.616 * dur, 'land', 0.62), cue(0.645 * dur, 'toss', 0.34), cue(0.73 * dur, 'clop', 0.4), cue(0.8 * dur, 'clop', 0.44), cue(0.84 * dur, 'tack', 0.14),
  ];
  return [];
}
