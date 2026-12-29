// Turns the film into a list of sounds with absolute times. Pure: the same film gives the same list.
// A cue: { t, type, court, id, action, sound, seed, gain, pan, near, until, contact? }
//   gain 0..1 within the piece, crowd scaling included. pan -1..1 and near (1 = close) come from the picture at time t.
//   until: the cut after which the sound has to fade. contact: time of the blow this cue belongs to.
import { HEIGHTS } from '../constants.js';
import { clamp, smooth, hash } from '../math.js';
import { BLOW } from '../animation/timeline.js';
import { startingCast } from '../animation/chess.js';
import * as king from './pieces/king.js';
import * as queen from './pieces/queen.js';
import * as bishop from './pieces/bishop.js';
import * as knight from './pieces/knight.js';
import * as rook from './pieces/rook.js';
import * as pawn from './pieces/pawn.js';

export const VOICES = { king, queen, bishop, knight, rook, pawn };
export const FPS = 30, FILM_FALL = { down: 0.35, rise: 0.75 }, FILM_CALM = { idle: 1.8, look: 1.7 }; // as in reel.js
const EYES_LATE = { hearth: 0, tide: 0.15 }, FROM_CUT = new Set(['bishop', 'knight']); // look: these two count from the cut with the late start of the Tide court included, the other four from the first movement of the eyes
// Ears, paws, knees, jaws and keys follow the film's clock. Where another clock runs, they would sound at the wrong moment.
const CLOCKED = { knight: ['ear', 'clop'], rook: ['jaw', 'keys'], pawn: ['knees', 'teeter'] };
const SHAPE = 16 / 9, CROWD = { window: 0.16, most: 3 };

/** Where a piece is in the picture: pan -1..1 and near, from its size on screen. */
export function onScreen(state, id, type) {
  const p = state.pieces[id], { position: P, target: G, fov } = state.camera; if (!p) return { pan: 0, near: 0.5 };
  const a = p.action, e = a ? smooth(a.p) : 0, c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = (a?.dx ?? 0) * e, dz = (a?.dz ?? 0) * e;
  const d = [p.x + dx * c + dz * s - P[0], HEIGHTS[type] * 0.5 - P[1], p.z - dx * s + dz * c - P[2]], f = G.map((v, i) => v - P[i]), l = Math.hypot(...f), r = Math.hypot(f[0], f[2]) || 1;
  const depth = Math.max(0.3, (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / l), half = depth * Math.tan(fov * Math.PI / 360), x = (d[2] * f[0] - d[0] * f[2]) / r / (half * SHAPE);
  return { pan: clamp(x * 0.75, -0.8, 0.8), near: clamp((1.3 / half) ** 0.6, 0.3, 1.1) };
}

/** Cues of one action, with times from its start. The pieces give idle, look and the stand-up after a fall in the film's own timing;
 *  another view stretches them to its own. variant: which of the look-alikes. idle: its idle clock at the start of an idle or a look.
 *  free: the idle clock is not the film's. The start of a look is the first movement of the eyes, for every piece. down and rise in seconds: the piece is set up again. Without them it stays down. */
export function actionCues({ type, court, action, dur, dist = 0, struck, down = null, rise = null, variant, idle, free = false }) {
  const calm = FILM_CALM[action], stretch = calm ? dur / calm : 1, up = down !== null, list = VOICES[type].cues({ court, action, dur: calm ?? dur, dist, struck, variant, idle }), out = [];
  for (const c of list) {
    if (!VOICES[type].SOUNDS[c.sound]) throw new Error(`${type}: no sound called ${c.sound}`); if (free && calm && CLOCKED[type]?.includes(c.sound)) continue;
    let t = Math.max(0, c.t - (action === 'look' && FROM_CUT.has(type) ? EYES_LATE[court] : 0)) * stretch;
    if (action === 'captured' && t > dur + 0.02) { if (!up) continue; const s = t - dur; t = dur + (s < FILM_FALL.down ? s / FILM_FALL.down * down : down + (s - FILM_FALL.down) / FILM_FALL.rise * rise); }
    out.push({ gain: 1, seed: 1, ...c, t });
  }
  return out;
}
/** Time of the blow, from the start of an attack. */
export const contactAt = (type, dur, timing) => dur * timing.attackHit - BLOW[type].early;

/** Keep a crowd from turning into noise: no more than a few starts close together, the strongest first. */
function thin(cues) {
  const kept = []; for (const c of [...cues].sort((a, b) => b.gain * b.near - a.gain * a.near || a.t - b.t || (a.id < b.id ? -1 : 1))) if (kept.filter((k) => Math.abs(k.t - c.t) < CROWD.window).length < CROWD.most && !kept.some((k) => k.type === c.type && k.sound === c.sound && Math.abs(k.t - c.t) < 0.045)) kept.push(c);
  return kept;
}

/** The main film. film = createReel(timingOf). */
export function reelCues(film, timingOf) {
  const cues = [], members = new Map(startingCast().map((c) => [c.id, c]));
  const put = (shot, id, start, spec, gain = 1, extra = 0, into = cues) => {
    const { type, court, variant } = members.get(id), idle = FILM_CALM[spec.action] ? film.stateAt(start).pieces[id].idle : undefined;
    for (const c of actionCues({ type, court, variant, idle, ...spec })) {
      const t = start + c.t; if (t >= shot.end - 0.03 || t < shot.start - 1e-6) continue;
      into.push({ t, type, court, id, action: spec.action, shot: film.shots.indexOf(shot), sound: c.sound, seed: c.seed + extra, gain: c.gain * gain, ...onScreen(film.stateAt(t), id, type), until: shot.end });
    }
  };
  for (const shot of film.shots) {
    const at = shot.start;
    if (shot.kind === 'action') for (const a of shot.actors) {
      const both = shot.actors.length > 1 && !shot.actors.some((q) => q.watches) ? 0.85 : 1;
      if (a.act) { const { name, from, dur, by, hold, struckBy } = a.act; put(shot, a.id, at + from, { action: name, dur, dist: Math.hypot(...by), struck: struckBy, ...(hold !== undefined ? FILM_FALL : {}) }, both); }
      else if (a.eyes) put(shot, a.id, at + a.eyes.from, { action: 'look', dur: a.eyes.dur }, both);
      else put(shot, a.id, at, { action: 'idle', dur: shot.length }, both);
    } else if (shot.kind === 'parade') { // sixteen nervous pawns, a few of them heard
      const crowd = []; shot.actors.forEach((a, i) => { if (i % 3 === 0) put(shot, a.id, at + 0.25 + (i / 16) * (shot.length - 1.9) + 0.2 * hash(i, 7), { action: 'idle', dur: 1.8 }, 0.75, 37 * (i + 1), crowd); }); cues.push(...thin(crowd));
    } else if (shot.kind === 'ending') { // everyone cheers. The starts are read from the film itself.
      const crowd = [], seen = new Map(); for (let k = 0; k <= shot.length * 120; k++) {
        const t = at + k / 120, { pieces } = film.stateAt(t); for (const [id, p] of Object.entries(pieces)) {
          if (!p.action) continue; const dur = timingOf(members.get(id)).celebrate, start = t - p.action.p * dur, list = seen.get(id) ?? []; if (list.some((s) => Math.abs(s - start) < 0.1)) continue;
          list.push(start); seen.set(id, list); put(shot, id, start, { action: 'celebrate', dur }, 0.62, 53 * ([...members.keys()].indexOf(id) + 1) + list.length, crowd);
        }
      } cues.push(...thin(crowd));
    }
  }
  return finish(cues);
}

/** A filmed game. film = createMatch(pgn, timingOf). */
export function matchCues(film) {
  const cues = [], crowd = [];
  for (const e of film.events) {
    const { type, court, id, variant = 0 } = e.piece, voice = e.struck ? 'pawn' : type; // every struck piece breaks here, and the sound of breaking is kept with the pawn
    for (const c of actionCues({ type: voice, court, action: e.name, dur: e.dur, dist: e.dist, struck: e.struck, variant })) {
      const t = film.filmTime(e.start + c.t); if (t >= film.duration - 0.03) continue; const s = onScreen(film.stateAt(t), id, type);
      (e.crowd ? crowd : cues).push({ t, type: voice, court, id, action: e.name, shot: 0, sound: c.sound, seed: c.seed + 53 * (e.crowd ?? 0), gain: c.gain * (e.crowd ? 0.62 : 1), pan: s.pan, near: Math.max(0.6, s.near), until: film.duration });
    }
  }
  return finish([...cues, ...thin(crowd)]);
}

/** The short game. film = createTimeline(SHOWCASE, timingOf). */
export function gameCues(film) {
  const cues = [];
  for (const c of film.cast) for (const a of film.actions.get(c.id)) {
    for (const q of actionCues({ type: c.type, court: c.court, action: a.name, dur: a.dur, dist: Math.hypot(...a.world), struck: a.struckBy, variant: c.variant })) {
      const t = a.start + q.t; if (t >= film.duration - 0.03) continue; const s = onScreen(film.stateAt(t), c.id, c.type);
      cues.push({ t, type: c.type, court: c.court, id: c.id, action: a.name, shot: film.shots.findLastIndex((k) => k <= t), sound: q.sound, seed: q.seed, gain: q.gain, pan: s.pan, near: Math.max(0.6, s.near), until: film.duration });
    }
  }
  return finish(cues);
}

/** One action in the character view. plan comes from actionPlan() in src/app/character.js. Times start when the button is pressed. */
export function plannedCues(type, court, action, plan) {
  const cues = [], add = (kind, side, at, spec, pan) => { for (const c of actionCues({ type: kind, court: side, ...spec })) if (at + c.t < plan.length + 0.2) cues.push({ t: at + c.t, type: kind, court: side, id: kind, action: spec.action, shot: 0, sound: c.sound, seed: c.seed, gain: c.gain, pan, near: 0.95, until: plan.length + 0.4 }); };
  add(type, court, plan.wait, { action, free: true, dur: plan.dur, dist: plan.dist, ...(action === 'captured' ? { down: plan.down, rise: plan.rise } : {}) }, 0);
  if (action === 'attack') add('pawn', court === 'hearth' ? 'tide' : 'hearth', plan.wait + plan.hit, { action: 'captured', dur: plan.foe, dist: plan.thrown, struck: type }, 0.15);
  return finish(cues);
}

const finish = (cues) => cues.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) || (a.sound < b.sound ? -1 : 1));
