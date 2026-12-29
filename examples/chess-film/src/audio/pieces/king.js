// The kings, by ear. A heavy turned plinth that rocks and scrapes, ermine and wool, and what each holds:
// Aldwin's brass sceptre with a loose flame in its cage, Morcant's longsword.
// Every sound is dry mono and starts on the event it marks. The ones that lead up to a contact (swing, skid, rush) are
// placed by their end instead: LEAD gives how long they run before it. queen.js uses the helpers exported here.
import { SR, rng, buffer, mixInto, normalize, edges } from '../dsp.js';

const { sin, cos, PI, exp, abs, min, max, round, tanh } = Math;

// ------------------------------------------------------------------ helpers
export const clamp01 = (x) => min(1, max(0, x));
/** Speed of an eased move (smootherstep), 0..1, for u in 0..1. */
export const speed = (u) => (u <= 0 || u >= 1 ? 0 : 16 * (u * (1 - u)) ** 2);
/** A hill that rises over a..b and falls over b..c. */
export const hill = (t, a, b, c) => (t <= a || t >= c ? 0 : t < b ? sin((t - a) / (b - a) * PI / 2) ** 2 : cos((t - b) / (c - b) * PI / 2) ** 2);
/** Damped resonators struck or rubbed by x. modes: [hertz, seconds to fall 60 dB, amount]. */
export function ring(x, modes, out = new Float32Array(x.length)) {
  for (const [f, t60, g] of modes) {
    if (f > SR * 0.45) continue; const r = exp(-6.91 / (t60 * SR)), w = 2 * PI * f / SR, a = 2 * r * cos(w), b = r * r, k = g * sin(w); let y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const y = k * x[i] + a * y1 - b * y2; y2 = y1; y1 = y; out[i] += y; }
  }
  return out;
}
/** Modes with every pitch, decay and strength nudged by the seed, so no two blows are the same. */
export const vary = (R, modes, pitch = 0.02, level = 0.3) => { const all = 1 + (R() - 0.5) * pitch; return modes.map(([f, t, g]) => [f * all * (1 + (R() - 0.5) * pitch * 0.5), t * (0.85 + 0.3 * R()), g * (1 - level / 2 + level * R())]); };
/** Noise through a band-pass whose centre (hertz) and level are functions of time in seconds. width: 0.3 narrow .. 2 wide. */
export function air(R, secs, centre, level, width = 1) {
  const x = buffer(secs); let a = 0, b = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, g = Math.tan(PI * min(centre(t), 19000) / SR), d = 1 / (1 + g * (g + width)), v = R() * 2 - 1, bp = d * (a + g * (v - b)), lp = b + g * bp;
    a = 2 * bp - a; b = 2 * lp - b; x[i] = bp * width * level(t);
  }
  return x;
}
/** A hard touch: a click a few samples wide plus a very short grain of noise. soft: 0 metal on metal .. 1 a gloved hand. */
export function tick(R, secs, soft = 0.3, grit = 0.4, grain = 0.004) {
  const x = buffer(secs), w = max(2, round((0.00012 + 0.0016 * soft) * SR)); for (let i = 0; i < w && i < x.length; i++) x[i] = sin(PI * (i + 0.5) / w) ** 2 / w * 6;
  let lp = 0; const k = 1 - 0.93 * soft; for (let i = 0; i < x.length && i < grain * 7 * SR; i++) { lp += k * (R() * 2 - 1 - lp); x[i] += grit * 0.25 * lp * exp(-i / (grain * SR)); } return x;
}
/** Stick and slip: a train of small uneven pulls. rate (per second) and level are functions of time. */
export function slip(R, secs, rate, level, uneven = 0.5) {
  const x = buffer(secs); let next = 0;
  for (let t = 0; t < secs; t = next) { const v = level(t) * (1 - uneven + uneven * 2 * R()); const i = round(t * SR); for (let k = 0; k < 10 && i + k < x.length; k++) x[i + k] += v * (1 - k / 10) * (k & 1 ? -0.6 : 1); next = t + (1 + (R() - 0.5) * uneven * 1.6) / max(4, rate(t)); }
  return x;
}
/** Woven or furry cloth: many small rubs, never an even hiss. fine: grains per second. */
export function cloth(R, secs, centre, level, { width = 1.1, fine = 90 } = {}) {
  let from = 0.3, to = 1, at = 0, len = 1; const steps = new Float32Array(Math.ceil(secs * SR));
  for (let i = 0; i < steps.length; i++) { if (i >= at + len) { at = i; len = max(1, SR / fine * (0.4 + 1.2 * R())); from = to; to = R() ** 2.2; } steps[i] = from + (to - from) * (i - at) / len; }
  return air(R, secs, (t) => centre(t) * (0.8 + 0.4 * steps[min(steps.length - 1, round(t * SR))]), (t) => level(t) * (0.05 + steps[min(steps.length - 1, round(t * SR))]), width);
}
/** Loose parts knocking about after a jolt: count touches, closer together and weaker each time. */
export function rattle(R, secs, modes, count, span, soft = 0.1) {
  const out = buffer(secs); let t = 0.012 + 0.012 * R(), gap = span * 0.27;
  for (let i = 0; i < count && t < secs - 0.05; i++) { mixInto(out, ring(tick(R, min(secs - t, 0.5), soft, 0.3, 0.0015), vary(R, modes, 0.05, 0.9)), t, 0.82 ** i * (0.55 + 0.45 * R())); t += gap * (0.6 + 0.7 * R()); gap *= 0.84; }
  return out;
}
/** Adds layers [sound, gain, start]. Each is first brought to the same peak, so gains mean what they say. */
export function layers(secs, ...list) { const out = buffer(secs); for (const [x, g, at = 0] of list) mixInto(out, normalize(x, 1), at, g); return out; }
/** Warmth, no rumble below hearing, no DC, clean ends, peak 0.9. */
export function finish(x, { drive = 1.2, fadeIn = 0.0004, fadeOut = 0.03, low = 38 } = {}) {
  normalize(x, 1); const k = exp(-2 * PI * low / SR); for (let pass = 0; pass < 2; pass++) { let p = 0, y = 0; for (let i = 0; i < x.length; i++) { const v = pass ? x[i] : tanh(x[i] * drive); y = k * (y + v - p); p = v; x[i] = y; } }
  edges(x, fadeIn, fadeOut); let mean = 0; for (const v of x) mean += v; mean *= 2 / x.length; for (let i = 0; i < x.length; i++) x[i] -= mean * sin(PI * i / (x.length - 1)) ** 2; // the fades may leave a trace of DC
  return normalize(x);
}
/** Free steel bar, the way a blade rings: each mode is a close pair, so it shimmers. */
export const bar = (f, t60, level = [0.6, 1, 0.9, 0.62, 0.36, 0.2]) => [1, 2.756, 5.404, 8.933, 13.34, 18.64].slice(0, level.length).flatMap((k, i) => [[f * k, t60 / (1 + 0.3 * i), level[i]], [f * k * 1.0061 + 2, t60 / (1 + 0.38 * i), 0.6 * level[i]]]);

// ------------------------------------------------------------------ what the two kings are made of
const WOOD = {
  hearth: [[112, 0.26, 1], [187, 0.2, 0.8], [318, 0.15, 0.6], [497, 0.11, 0.45], [811, 0.08, 0.3], [1290, 0.05, 0.2], [2140, 0.03, 0.12]], // maple: open, warm
  tide: [[88, 0.24, 1], [151, 0.19, 0.9], [243, 0.13, 0.6], [407, 0.09, 0.4], [655, 0.06, 0.24], [1020, 0.04, 0.12]],                   // bog oak: dense, dark
};
const SHELL = { hearth: [[372, 0.07, 0.8], [640, 0.06, 1], [1105, 0.045, 0.9], [1830, 0.03, 0.6], [2900, 0.02, 0.3]], tide: [[265, 0.08, 1], [478, 0.07, 1], [820, 0.05, 0.7], [1350, 0.03, 0.4], [2100, 0.02, 0.2]] };
const BRASS = [[613, 0.7, 0.7], [987, 0.85, 1], [1604, 0.6, 0.75], [2371, 0.5, 0.6], [3518, 0.34, 0.42], [5230, 0.2, 0.25], [7440, 0.12, 0.12]];
const CAGE = [[2260, 0.12, 0.8], [3390, 0.16, 1], [4870, 0.11, 0.7], [6720, 0.07, 0.4]];
const SWORD = bar(318, 1.05), RINGS = [[3050, 0.1, 0.7], [4420, 0.13, 1], [6180, 0.09, 0.8]]; // Morcant's beard rings
const H = (court) => court !== 'tide';
/** Seconds each lead-in runs before the contact it belongs to. */
export const LEAD = { swing: 0.29, skid: 0.29, rush: 0.62 };
const TAIL = 0.05;

const scrape = (R, court, secs, v, rough) => { // the plinth's edge dragging over waxed board
  const f = H(court) ? 1 : 0.76, x = slip(R, secs, (t) => 30 + rough * v(t), (t) => v(t), 0.8), n = air(R, secs, (t) => (420 + 900 * v(t)) * f, (t) => 0.05 * v(t) ** 1.4, 1.3); for (let i = 0; i < x.length; i++) x[i] += n[i];
  return layers(secs, [ring(x, vary(R, SHELL[court], 0.05)), 0.75], [ring(x, vary(R, WOOD[court], 0.05)), 0.5], [air(R, secs, (t) => (900 + 1500 * v(t)) * f, (t) => v(t) ** 1.5, 1.4), 0.24]);
};

export const SOUNDS = {
  /** One lurch: the plinth is dragged forward on its edge. 0.62 s, loudest in the middle. */
  haul(seed, court = 'hearth') { const R = rng(seed), v = (t) => speed(t / 0.62) * (0.85 + 0.15 * sin(t * 41 + seed)); return finish(layers(0.64, [scrape(R, court, 0.62, v, 150), 1], [ermine(R, court, 0.6, (t) => speed(t / 0.6)), 0.16]), { fadeIn: 0.004 }); },
  /** The raised edge comes down. */
  setdown(seed, court = 'hearth') {
    const R = rng(seed); return finish(layers(0.42, [ring(tick(R, 0.42, 0.75, 0.5, 0.006), vary(R, WOOD[court], 0.05)), 1], [ring(tick(R, 0.2, 0.25, 0.6, 0.003), vary(R, SHELL[court], 0.06)), 0.3], [ring(tick(R, 0.2, 0.5, 0.5), vary(R, SHELL[court], 0.06)), 0.13, 0.026 + 0.014 * R()]));
  },
  /** The sceptre's ferrule, or the sword's point, is set on the plinth. */
  tap(seed, court = 'hearth') {
    const R = rng(seed), h = H(court); return finish(layers(h ? 0.55 : 0.6, [ring(tick(R, 0.4, 0.2, 0.4, 0.002), vary(R, SHELL[court])), 0.8], [ring(tick(R, 0.55, 0.12, 0.2, 0.001), vary(R, h ? BRASS : SWORD)), h ? 0.26 : 0.3], ...(h ? [[rattle(R, 0.45, CAGE, 4, 0.2), 0.16]] : [])));
  },
  /** The prop leaves the plinth. Hearth: the flame shifts in its cage. Tide: steel drawn along wood. */
  lift(seed, court = 'hearth') {
    const R = rng(seed); if (H(court)) return finish(layers(0.5, [ring(tick(R, 0.2, 0.5, 0.4), vary(R, SHELL.hearth)), 0.55], [rattle(R, 0.5, CAGE, 6, 0.34), 0.7], [ring(tick(R, 0.5, 0.3, 0.2), vary(R, BRASS)), 0.16]), { fadeOut: 0.06 });
    const v = (t) => hill(t, -0.02, 0.14, 0.42), x = air(R, 0.6, (t) => 2600 + 3400 * t, (t) => v(t), 0.7), g = slip(R, 0.6, (t) => 190 + 260 * t, v, 0.6); for (let i = 0; i < x.length; i++) x[i] = x[i] * 0.3 + g[i];
    return finish(layers(0.6, [ring(x, vary(R, bar(655, 0.3))), 0.8], [x, 0.16], [ring(tick(R, 0.2, 0.4, 0.4), vary(R, SHELL.tide)), 0.35]), { fadeOut: 0.1 });
  },
  /** Ermine or sea-fur over heavy wool: he shifts under his mantle. */
  cloth(seed, court = 'hearth') { const R = rng(seed), a = 0.12 + 0.05 * R(); return finish(layers(0.55, [ermine(R, court, 0.55, (t) => hill(t, -0.02, a, 0.36) + 0.5 * hill(t, 0.24, 0.36, 0.55)), 1], ...(H(court) ? [] : [[rattle(R, 0.4, RINGS, 3, 0.25), 0.07, 0.08]])), { fadeIn: 0.004, fadeOut: 0.08 }); },
  /** Old wood taking his weight. */
  creak(seed, court = 'hearth') { const R = rng(seed), k = H(court) ? 1 : 0.72, up = R() < 0.5; return finish(creaking(R, court, 0.46, (t) => (up ? 46 + 95 * t : 88 - 80 * t) * k, (t) => hill(t, -0.03, 0.14, 0.46)), { fadeOut: 0.06 }); },
  /** The prop comes down (sceptre) or is driven home (sword), with the plinth skidding under him. Ends on the contact, LEAD.swing after it starts. */
  swing(seed, court = 'hearth') {
    const R = rng(seed), h = H(court), L = LEAD.swing, v = (t) => (t < L ? clamp01(t / L) ** 2.4 : clamp01(1 - (t - L) / TAIL) ** 2);
    return finish(layers(L + TAIL, [air(R, L + TAIL, (t) => (h ? 260 + 720 * v(t) : 700 + 1900 * v(t)), v, h ? 0.75 : 0.55), 1], [air(R, L + TAIL, (t) => (h ? 1500 : 3300) + 1200 * v(t), (t) => v(t) ** 1.6, 0.35), h ? 0.2 : 0.4], [ermine(R, court, L + TAIL, (t) => v(t) ** 0.7), 0.3]), { fadeIn: 0.01, fadeOut: 0.02 });
  },
  /** The whole plinth driven forward, stopping dead on the contact, LEAD.skid after it starts. */
  skid(seed, court = 'hearth') { const R = rng(seed), L = LEAD.skid; return finish(scrape(R, court, L + 0.03, (t) => (t < L ? (t / L) ** 1.7 : max(0, 1 - (t - L) / 0.03)), 260), { fadeIn: 0.006, fadeOut: 0.012 }); },
  /** The sword's edge enters the quilting and slides in, before the hilt's weight arrives. */
  bite(seed) {
    const R = rng(seed), v = (t) => 0.45 * exp(-t / 0.012) + hill(t, -0.01, 0.055, 0.1); const x = air(R, 0.24, (t) => 2900 + 16000 * t, v, 0.9), g = slip(R, 0.24, (t) => 260 + 3000 * t, v, 1); for (let i = 0; i < x.length; i++) x[i] = 0.4 * x[i] + g[i];
    return finish(layers(0.24, [ring(x, vary(R, bar(655, 0.07))), 0.7], [x, 0.4]), { fadeOut: 0.08 });
  },
  /** Aldwin: brass head on a wooden cap, then the flame rattling in its cage. Morcant: a deep thrust, steel stopped by oak. */
  blow(seed, court = 'hearth') {
    const R = rng(seed); if (H(court)) return finish(layers(1.15,
      [ring(tick(R, 0.5, 0.35, 0.8, 0.006), vary(R, WOOD.hearth)), 0.95], [ring(tick(R, 0.3, 0.12, 0.9, 0.004), vary(R, SHELL.hearth)), 0.7], [ring(tick(R, 1.15, 0.1, 0.5, 0.002), vary(R, BRASS)), 0.5],
      [rattle(R, 0.95, CAGE, 11, 0.62), 0.3, 0.02], [air(R, 0.05, () => 2300, (t) => exp(-t / 0.007), 1.6), 0.4]), { drive: 1.7, fadeOut: 0.12 });
    return finish(layers(1.2,
      [ring(tick(R, 0.5, 0.6, 0.9, 0.008), vary(R, WOOD.tide)), 1], [ring(tick(R, 0.3, 0.3, 0.9, 0.008), vary(R, SHELL.tide)), 0.55], [ring(tick(R, 1.2, 0.05, 0.9, 0.003), vary(R, SWORD, 0.012)), 0.42],
      [air(R, 0.16, (t) => 5200 - 21000 * t, (t) => exp(-t / 0.028), 0.9), 0.34], [creaking(R, 'tide', 0.3, (t) => 120 - 190 * t, (t) => hill(t, 0, 0.05, 0.3)), 0.14, 0.05]), { drive: 1.7, fadeOut: 0.15 });
  },
  /** The prop struck on his own plinth, as a salute. */
  strike(seed, court = 'hearth') {
    const R = rng(seed), h = H(court); return finish(layers(1, [ring(tick(R, 0.55, 0.3, 0.6, 0.004), vary(R, WOOD[court])), 1], [ring(tick(R, 0.3, 0.12, 0.6, 0.002), vary(R, SHELL[court])), 0.6],
      [ring(tick(R, 1, 0.06, 0.3, 0.001), vary(R, h ? BRASS : SWORD, 0.012)), h ? 0.4 : 0.44], ...(h ? [[rattle(R, 0.7, CAGE, 7, 0.4), 0.26]] : [[rattle(R, 0.5, RINGS, 4, 0.3), 0.12]])), { drive: 1.4, fadeOut: 0.12 });
  },
  /** The trunk gives way: a creak that opens up from single cracks. 0.95 s. */
  groan(seed, court = 'hearth') {
    const R = rng(seed), k = H(court) ? 1 : 0.74, out = layers(1, [creaking(R, court, 0.98, (t) => (16 + 120 * (t / 0.98) ** 2.2) * k, (t) => (0.35 + 0.65 * t) * hill(t, -0.02, 0.72, 0.98)), 1]);
    for (let t = 0.1; t < 0.85; t += 0.1 + 0.2 * R()) mixInto(out, normalize(ring(tick(R, 0.12, 0.1, 0.8, 0.003), vary(R, SHELL[court], 0.2)), 0.25 + 0.4 * R()), t); return finish(out, { fadeOut: 0.06 });
  },
  /** Cloak and air as he comes over. Ends on the landing, LEAD.rush after it starts. */
  rush(seed, court = 'hearth') { const R = rng(seed), L = LEAD.rush, v = (t) => (t < L ? (t / L) ** 2.2 : max(0, 1 - (t - L) / 0.06) ** 2); return finish(layers(L + 0.06, [air(R, L + 0.06, (t) => (H(court) ? 1 : 0.66) * (170 + 460 * v(t)), v, 1), 1], [ermine(R, court, L + 0.06, v), 0.7], ...(H(court) ? [] : [[rattle(R, 0.5, RINGS, 5, 0.5), 0.08, 0.1]])), { fadeIn: 0.02 }); },
  /** The whole length of him on the board, with crown and prop a moment later. */
  fall(seed, court = 'hearth') {
    const R = rng(seed), h = H(court), k = h ? 1 : 0.88, deep = [[58, 0.42, 1], [83, 0.36, 0.9], [131, 0.26, 0.7]].map(([f, t, g]) => [f * k, t, g]);
    return finish(layers(1.25, [ring(tick(R, 0.9, 1, 0.8, 0.012), vary(R, deep)), 1], [ring(tick(R, 0.6, 0.5, 1, 0.012), vary(R, WOOD[court])), 0.95], [ring(tick(R, 0.3, 0.15, 1, 0.006), vary(R, SHELL[court])), 0.6],
      [ring(tick(R, 0.3, 0.3, 0.8), vary(R, SHELL[court], 0.12)), 0.4, 0.034 + 0.012 * R()], [ring(tick(R, 1.1, 0.1, 0.3, 0.001), vary(R, h ? BRASS : SWORD)), h ? 0.24 : 0.28, 0.014], [rattle(R, 0.9, h ? CAGE : RINGS, 8, 0.55), 0.2, 0.03], [ermine(R, court, 0.5, (t) => exp(-t / 0.11)), 0.22, 0.006]), { drive: 1.8, fadeOut: 0.15 });
  },
  /** He rocks once more where he lies. */
  bounce(seed, court = 'hearth') { const R = rng(seed), h = H(court); return finish(layers(0.5, [ring(tick(R, 0.4, 0.7, 0.6, 0.006), vary(R, WOOD[court], 0.08)), 1], [ring(tick(R, 0.2, 0.3, 0.6), vary(R, SHELL[court], 0.1)), 0.35], [rattle(R, 0.45, h ? CAGE : RINGS, 4, 0.22), 0.16]), { fadeOut: 0.08 }); },
  /** Set up again by an unseen hand: cloth and a slow scrape, 0.46 s, before the plinth lands. */
  rise(seed, court = 'hearth') { const R = rng(seed), v = (t) => hill(t, -0.02, 0.2, 0.48); return finish(layers(0.5, [ermine(R, court, 0.5, v), 0.8], [scrape(R, court, 0.48, (t) => 0.5 * v(t), 90), 0.55]), { fadeIn: 0.008 }); },
};
function ermine(R, court, secs, level) { const h = H(court); return layers(secs, [cloth(R, secs, () => (h ? 1350 : 920), level, { width: 1.3, fine: 32 }), 1], [cloth(R, secs, () => (h ? 3300 : 2300), level, { width: 0.9, fine: 120 }), 0.35]); }
function creaking(R, court, secs, rate, level) { return ring(slip(R, secs, rate, level, 0.35), vary(R, SHELL[court].map(([f, t, g]) => [f * 1.12, t * 0.6, g]), 0.12)); }

// ------------------------------------------------------------------ when. Every number is a key of the pose in src/pieces/king.js.
const TIME = { idle: 1.8, look: 1.7, attack: 2.9, captured: 2.8, celebrate: 4.2 };
/** The film sets a fallen piece up again: it lies for 0.35 s, then the fall runs backwards for 0.75 s (reel.js DOWN, RISE). */
export const DOWN = 0.35, RISE = 0.75;

export function cues({ court = 'hearth', action, dur, dist = 1 }) {
  const h = H(court), list = [], base = (h ? 100 : 500) + { idle: 0, look: 20, move: 40, attack: 60, captured: 80, celebrate: 10 }[action];
  const D = dur ?? (action === 'move' ? 1.15 + 0.85 * dist : TIME[action]), at = (t, sound, gain) => { if (t >= 0) list.push({ t, sound, gain, seed: base + list.length }); }, on = (p, sound, gain) => at(p * D, sound, gain);
  if (action === 'idle') { on(h ? 0.2 : 0.34, 'cloth', 0.13); on(h ? 0.62 : 0.72, 'creak', 0.09); }
  if (action === 'look') { on(0.03, 'cloth', 0.13); on(0.38, 'cloth', 0.16); on(0.5, 'creak', 0.07); } // the head turns over 0..0.2 and back across over 0.36..0.58
  if (action === 'move') {
    const n = min(8, max(1, round(dist / 0.62))), w = 0.74 / n; on(0.02, 'cloth', 0.16);
    for (let i = 0; i < n; i++) { const u = (q) => 0.13 + (i + q) * w; on(u(0.03), 'lift', 0.12); on(u(0.14), 'haul', 0.42); on(u(0.89), 'setdown', i === n - 1 ? 0.8 : 0.68); on(u(0.875), 'tap', 0.3); }
    on(0.9, 'cloth', 0.12);
  }
  if (action === 'attack') {
    const hit = 0.56 * D;
    on(0.08, 'lift', 0.24); on(0.1, 'haul', 0.2); on(0.29, 'setdown', 0.3); on(0.31, 'cloth', 0.18);
    at(hit - LEAD.swing, 'swing', h ? 0.42 : 0.34); at(hit - LEAD.skid, 'skid', 0.3); if (!h) at(hit - 0.068, 'bite', 0.3); at(hit, 'blow', 1);
    on(0.65, 'cloth', 0.14); on(0.65, 'haul', 0.26); on(0.945, 'tap', 0.34); on(0.95, 'setdown', 0.4);
  }
  if (action === 'captured') {
    on(0, 'creak', 0.3); on(0.01, 'cloth', 0.2); on(0.268, 'setdown', 0.26); on(0.36, 'groan', 0.4); at(0.798 * D - LEAD.rush, 'rush', 0.42);
    on(0.798, 'fall', 1); on(0.9, 'bounce', 0.24); at(D + DOWN, 'rise', 0.2); at(D + DOWN + 0.575 * RISE, 'setdown', 0.3);
  }
  if (action === 'celebrate') { on(0.02, 'cloth', 0.18); on(0.07, 'lift', 0.16); on(0.1, 'creak', 0.12); on(0.35, 'strike', 1); on(0.41, 'lift', 0.12); on(0.62, 'strike', 0.8); on(0.73, 'cloth', 0.13); }
  return list.sort((a, b) => a.t - b.t);
}
