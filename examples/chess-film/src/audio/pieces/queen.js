// The queens, by ear. A light base that glides instead of rocking, a stiff gown that swings on after she has stopped,
// and a blade: Isaure's rapier, thin and high, thrust; Maren's sabre, broader and lower, slashed.
// Every sound is dry mono and starts on the event it marks. Sweeps are placed by their loudest moment instead:
// PEAK gives how long after the start that is, so a cue sits at (event - PEAK).
import { rng, mixInto } from '../dsp.js';
import { ring, vary, hill, speed, air, cloth, tick, slip, rattle, layers, finish, bar, clamp01, DOWN, RISE } from './king.js';

const { sin, exp, max, min } = Math, H = (court) => court !== 'tide';
export const PEAK = { thrust: 0.13, slash: 0.15, sweep: 0.2, spin: 0.3, rush: 0.5 };

const BASE = {
  hearth: [[236, 0.12, 1], [402, 0.1, 0.8], [688, 0.075, 0.6], [1130, 0.05, 0.4], [1960, 0.03, 0.22]],
  tide: [[188, 0.12, 1], [317, 0.1, 0.8], [532, 0.07, 0.55], [874, 0.045, 0.3], [1480, 0.03, 0.15]],
};
const RAPIER = bar(1180, 1.05, [0.42, 1, 0.8, 0.45]), SABRE = bar(545, 0.8), BLADE = (court) => (H(court) ? RAPIER : SABRE);
const HILT = [[1720, 0.12, 0.8], [2680, 0.1, 1], [4150, 0.07, 0.6]], SCALES = [[2350, 0.03, 0.8], [3700, 0.025, 1], [5600, 0.02, 0.7]]; // brass swept hilt; teal enamel scales
const beads = (court) => (H(court) ? HILT : SCALES);

/** Quilted silk over wood (hearth) or three heavy tiers over enamel scales (tide). */
function gown(R, court, secs, level) {
  const h = H(court), out = layers(secs, [cloth(R, secs, (t) => (h ? 2300 : 1450) * (0.75 + 0.5 * level(t)), level, { width: 1, fine: 75 }), 1], [cloth(R, secs, () => (h ? 5600 : 3600), level, { width: 0.8, fine: 170 }), h ? 0.45 : 0.3]);
  if (!h) mixInto(out, layers(secs, [ring(slip(R, secs, (t) => 12 + 50 * level(t), (t) => level(t) ** 1.5, 0.9), vary(R, SCALES)), 1]), 0, 0.2); return out;
}
/** A blade through air: noise whose pitch follows its speed, with the thin whistle of the edge riding on it. */
function blade(R, court, secs, v) {
  const h = H(court), lo = h ? 1500 : 620, span = h ? 3400 : 2100, n = air(R, secs, (t) => lo + span * v(t), (t) => v(t) ** 2, h ? 0.5 : 0.75), e = air(R, secs, (t) => (h ? 3100 : 1350) * (0.55 + 0.75 * v(t)), (t) => v(t) ** 3, 0.09); return layers(secs, [n, 1], [e, h ? 0.45 : 0.38]);
}
/** Felt and wood sliding fast over a waxed board, as long as the move asks. */
function glide(seed, court, secs) {
  const R = rng(seed), h = H(court), v = (t) => speed(t / secs), rub = slip(R, secs, (t) => 60 + 330 * v(t), (t) => v(t), 0.8);
  return finish(layers(secs + 0.01, [ring(rub, vary(R, BASE[court])), 0.5], [air(R, secs, (t) => (h ? 480 : 340) + (h ? 900 : 620) * v(t), v, 1.1), 0.62], [gown(R, court, secs, v), 0.6]), { fadeIn: 0.006, fadeOut: 0.02 });
}

export const SOUNDS = {
  glide: (seed, court = 'hearth') => glide(seed, court, 0.74),       // two or three squares, the film's move
  glideShort: (seed, court = 'hearth') => glide(seed, court, 0.58),
  glideLong: (seed, court = 'hearth') => glide(seed, court, 1.02),
  /** The dead stop: her base bites, and everything she wears clicks once. */
  stop(seed, court = 'hearth') {
    const R = rng(seed); return finish(layers(0.36, [ring(tick(R, 0.34, 0.45, 0.7, 0.004), vary(R, BASE[court], 0.04)), 1], [ring(slip(R, 0.09, (t) => 420 - 3400 * t, (t) => exp(-t / 0.025), 0.6), vary(R, BASE[court], 0.06)), 0.35], [rattle(R, 0.3, beads(court), 3, 0.14), 0.16]));
  },
  /** The gown swings past her and back. Loudest 0.06 s in. */
  swish(seed, court = 'hearth') { const R = rng(seed), a = 0.055 + 0.012 * R(); return finish(gown(R, court, 0.34, (t) => hill(t, -0.03, a, 0.2) + 0.32 * hill(t, 0.15, 0.22, 0.34)), { fadeIn: 0.003, fadeOut: 0.05 }); },
  /** She shifts her weight, or turns her head over the stiff collar. */
  cloth(seed, court = 'hearth') { const R = rng(seed); return finish(gown(R, court, 0.42, (t) => 0.8 * hill(t, -0.02, 0.1, 0.28) + 0.4 * hill(t, 0.2, 0.28, 0.42)), { fadeIn: 0.004, fadeOut: 0.06 }); },
  /** The hilt turns in her hand. */
  grip(seed, court = 'hearth') { const R = rng(seed); return finish(layers(0.5, [rattle(R, 0.3, beads(court), 2, 0.12, 0.2), 0.6], [ring(tick(R, 0.5, 0.4, 0.3), vary(R, BLADE(court).map(([f, t, g]) => [f, t * 0.4, g]))), 0.5], [ring(tick(R, 0.2, 0.7, 0.5), vary(R, BASE[court])), 0.4]), { fadeOut: 0.08 }); },
  /** The rapier goes out in a straight line: a short rising hiss. */
  thrust(seed, court = 'hearth') { const R = rng(seed), P = PEAK.thrust; return finish(blade(R, court, P + 0.045, (t) => (t < P ? (t / P) ** 1.8 : max(0, 1 - (t - P) / 0.045))), { fadeIn: 0.004, fadeOut: 0.012 }); },
  /** The sabre comes round in an arc: a wide rush that rises, passes and falls away. */
  slash(seed, court = 'tide') { const R = rng(seed), P = PEAK.slash; return finish(blade(R, court, 0.36, (t) => (t < P ? sin(t / P * Math.PI / 2) ** 2 : exp(-(t - P) / 0.075) * clamp01((0.36 - t) / 0.08))), { fadeIn: 0.006 }); },
  /** The point slides into the coat just before the hilt stops. */
  enter(seed, court = 'hearth') { const R = rng(seed), v = (t) => 0.5 * exp(-t / 0.008) + hill(t, -0.01, 0.05, 0.09), g = slip(R, 0.22, (t) => 380 + 5000 * t, v, 1); return finish(layers(0.22, [ring(g, vary(R, BLADE(court).map(([f, t, a]) => [f, t * 0.1, a]))), 0.8], [air(R, 0.22, (t) => 4200 + 9000 * t, v, 0.7), 0.3]), { fadeOut: 0.06 }); },
  /** Rapier: a pinpoint knock and a long thin ring. Sabre: a shearing cut, then a lower ring that shimmers. */
  blow(seed, court = 'hearth') {
    const R = rng(seed); if (H(court)) return finish(layers(1.25, [ring(tick(R, 0.3, 0.2, 0.6, 0.002), vary(R, BASE.hearth)), 0.95], [ring(tick(R, 1.25, 0.02, 0.3, 0.001), vary(R, RAPIER, 0.012)), 0.72], [rattle(R, 0.4, HILT, 3, 0.16), 0.2, 0.008]), { drive: 1.4, fadeOut: 0.2 });
    return finish(layers(1.15, [ring(tick(R, 0.3, 0.3, 0.9, 0.005), vary(R, BASE.tide)), 0.9], [air(R, 0.2, (t) => 5400 * exp(-t / 0.055) + 900, (t) => (t < 0.004 ? t / 0.004 : exp(-(t - 0.004) / 0.035)), 0.8), 0.62], [ring(slip(R, 1.1, (t) => 900 - 6000 * t, (t) => exp(-t / 0.03), 0.6), vary(R, SABRE, 0.012)), 0.6]), { drive: 1.6, fadeOut: 0.2 });
  },
  /** A full turn: gown opening like a sail, base twisting on the board. Loudest 0.3 s in. */
  spin(seed, court = 'hearth') { const R = rng(seed), v = (t) => hill(t, 0, PEAK.spin, 0.62) * (0.82 + 0.18 * sin(t * 47 + seed)); return finish(layers(0.64, [gown(R, court, 0.62, v), 1], [air(R, 0.62, (t) => (H(court) ? 330 : 240) + 380 * v(t), v, 0.9), 0.5], [ring(slip(R, 0.62, (t) => 50 + 170 * v(t), v, 0.8), vary(R, BASE[court])), 0.28]), { fadeIn: 0.006 }); },
  /** The blade carried round or up in a wide arc. Loudest 0.2 s in. */
  sweep(seed, court = 'hearth') { const R = rng(seed); return finish(blade(R, court, 0.46, (t) => hill(t, 0, PEAK.sweep, 0.46)), { fadeIn: 0.008 }); },
  /** Steel held up still: the last shiver of the blade, barely there. */
  shine(seed, court = 'hearth') { const R = rng(seed); return finish(layers(1.1, [ring(tick(R, 1.1, 0.12, 0.1, 0.001), vary(R, BLADE(court), 0.01)), 1], [rattle(R, 0.2, beads(court), 2, 0.08), 0.3]), { fadeOut: 0.25 }); },
  /** The blow arrives: her base skips and the blade is shaken. */
  jolt(seed, court = 'hearth') { const R = rng(seed); return finish(layers(0.6, [ring(tick(R, 0.3, 0.4, 0.8, 0.005), vary(R, BASE[court], 0.05)), 1], [rattle(R, 0.35, BASE[court], 3, 0.16, 0.4), 0.4, 0.02], [ring(tick(R, 0.6, 0.15, 0.3), vary(R, BLADE(court).map(([f, t, g]) => [f, t * 0.5, g]))), 0.3], [gown(R, court, 0.3, (t) => hill(t, -0.02, 0.05, 0.3)), 0.3]), { fadeOut: 0.1 }); },
  /** Gown and air as she goes down, shut-eyed. Ends on the landing, PEAK.rush after it starts. */
  rush(seed, court = 'hearth') { const R = rng(seed), P = PEAK.rush, v = (t) => (t < P ? (t / P) ** 2 : max(0, 1 - (t - P) / 0.05)); return finish(layers(P + 0.05, [gown(R, court, P + 0.05, v), 1], [air(R, P + 0.05, (t) => 230 + 520 * v(t), v, 0.9), 0.6]), { fadeIn: 0.012, fadeOut: 0.015 }); },
  /** Slim timber on timber, the crown's points after it, and the blade let go. */
  fall(seed, court = 'hearth') {
    const R = rng(seed), h = H(court), low = [[h ? 104 : 86, 0.26, 1], [h ? 163 : 139, 0.2, 0.8]];
    return finish(layers(1.2, [ring(tick(R, 0.5, 0.8, 0.8, 0.008), vary(R, low)), 0.8], [ring(tick(R, 0.4, 0.3, 0.9, 0.005), vary(R, BASE[court])), 1], [ring(tick(R, 0.3, 0.2, 0.8), vary(R, BASE[court], 0.15)), 0.45, 0.03 + 0.012 * R()],
      [rattle(R, 1.15, BLADE(court).map(([f, t, g]) => [f, t * 0.6, g]), 7, 0.5, 0.05), 0.42, 0.01], [gown(R, court, 0.45, (t) => exp(-t / 0.09)), 0.26, 0.004]), { drive: 1.6, fadeOut: 0.15 });
  },
  bounce(seed, court = 'hearth') { const R = rng(seed); return finish(layers(0.45, [ring(tick(R, 0.3, 0.5, 0.6), vary(R, BASE[court], 0.08)), 1], [ring(tick(R, 0.45, 0.1, 0.3, 0.001), vary(R, BLADE(court).map(([f, t, g]) => [f, t * 0.35, g]))), 0.3, 0.004]), { fadeOut: 0.1 }); },
  /** Set up again: the gown falls straight. 0.42 s before her base lands. */
  rise(seed, court = 'hearth') { const R = rng(seed), v = (t) => hill(t, -0.02, 0.2, 0.46); return finish(layers(0.48, [gown(R, court, 0.48, v), 1], [ring(slip(R, 0.46, (t) => 40 + 60 * v(t), v, 0.7), vary(R, BASE[court])), 0.25]), { fadeIn: 0.006 }); },
};

// ------------------------------------------------------------------ when. Every number is a key of the pose in src/pieces/queen.js.
const TIME = { idle: 1.8, look: 1.7, attack: 1.7, captured: 2.1, celebrate: 2.8 };

export function cues({ court = 'hearth', action, dur, dist = 1, struck }) {
  const h = H(court), list = [], base = (h ? 1100 : 1500) + { idle: 0, look: 20, move: 40, attack: 60, captured: 80, celebrate: 10 }[action];
  const D = dur ?? (action === 'move' ? 0.72 + 0.13 * dist : TIME[action]), at = (t, sound, gain) => { list.push({ t: max(0, t), sound, gain, seed: base + list.length }); }, on = (p, sound, gain) => at(p * D, sound, gain);
  if (action === 'idle') { on(h ? 0.28 : 0.44, 'cloth', 0.11); on(h ? 0.7 : 0.78, 'grip', 0.07); }
  if (action === 'look') { on(0.03, 'cloth', 0.11); on(0.38, 'swish', 0.14); }
  if (action === 'move') {
    const g = 0.68 * D; on(0.03, 'cloth', 0.2); at(0.44 * D - g / 2 + (g - (g < 0.66 ? 0.58 : g < 0.88 ? 0.74 : 1.02)) / 2, g < 0.66 ? 'glideShort' : g < 0.88 ? 'glide' : 'glideLong', 0.6);
    on(0.785, 'stop', 0.75); at(0.8 * D - 0.06, 'swish', 0.5); at(0.88 * D - 0.06, 'swish', 0.2);
  }
  if (action === 'attack') {
    const hit = 0.46 * D;
    on(0.06, 'cloth', 0.18); on(0.12, 'glideShort', 0.34); at(hit - PEAK[h ? 'thrust' : 'slash'], h ? 'thrust' : 'slash', h ? 0.4 : 0.6); if (h) at(hit - 0.066, 'enter', 0.24); at(hit, 'blow', 1);
    at(0.766 * D - PEAK.spin, 'spin', 0.5); at(0.74 * D - PEAK.sweep, 'sweep', 0.24); on(0.935, 'stop', 0.36); at(0.935 * D + 0.01, 'swish', 0.22);
  }
  if (action === 'captured') {
    if (!struck) on(0, 'jolt', 0.5); on(0.01, 'cloth', 0.2); on(0.22, 'stop', 0.24); at(0.818 * D - PEAK.rush, 'rush', 0.42); on(0.818, 'fall', 1);
    on(0.91, 'bounce', 0.24); at(D + DOWN, 'rise', 0.22); at(D + DOWN + 0.5 * RISE, 'stop', 0.26);
  }
  if (action === 'celebrate') {
    at(0.095 * D - PEAK.sweep, 'sweep', 0.2); at(0.242 * D - PEAK.sweep, 'sweep', 0.5); at(0.32 * D - PEAK.spin, 'spin', 0.55); on(0.333, 'shine', 0.24); on(0.5, 'stop', 0.3); at(0.5 * D + 0.01, 'swish', 0.24);
    at(0.571 * D - PEAK.sweep, 'sweep', 0.36); on(0.64, 'grip', 0.34); at(0.857 * D - PEAK.sweep, 'sweep', 0.16); on(0.95, 'cloth', 0.1);
  }
  return list.sort((a, b) => a.t - b.t);
}
