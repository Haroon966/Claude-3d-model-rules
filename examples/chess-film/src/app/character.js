// Close-up of one character: what it is called and how each action plays out on the empty board.
import { COURT_YAW } from '../constants.js';
import { clamp, pulse, smooth } from '../math.js';
import { toRoot, BLOW, BREAK, shattered, braced } from '../animation/timeline.js';
import { figureLights } from '../animation/reel.js';

const SAY = {
  king: 'A weary old ruler who weighs every step.', queen: 'Sharp, certain, and the most dangerous figure on the board.',
  bishop: 'A thin scholar who never comes at you straight.', knight: 'A proud, restless horse. It would rather jump than wait.',
  rook: 'A stone guardian. Slow to start, and very hard to stop.', pawn: 'A small foot soldier. Nervous, and brave anyway.',
};
export const describe = (type, court) => ({ name: `${court === 'hearth' ? 'Hearth' : 'Tide'} ${type}`, line: SAY[type] });

const MOVE = { king: [0, 1], queen: [2, 2], bishop: [2, 2], knight: [1, 2], rook: [0, 2], pawn: [0, 1] }, ATTACK = { ...MOVE, king: [1, 1], queen: [1, 1], rook: [0, 1], pawn: [1, 1] };
const START = [-0.5, 0.5], READY = 0.6, DOWN = 1.3, RISE = 1.5, LOOK = 4.5, FALL = [0.36, -0.17], THROW = 1.55; // THROW: squares a beaten pawn flies

/** How one action runs in this view, in seconds from the press of its button. dist: squares travelled. hit: the blow, from the start of the attack. */
export function actionPlan(type, court, name, T, foe) {
  const by = name === 'move' ? MOVE[type] : name === 'attack' ? ATTACK[type] : null, dist = by ? Math.hypot(...by) : 0, wait = by ? READY : 0, hit = T.attack * T.attackHit - BLOW[type].early;
  const dur = { idle: 4, look: LOOK, move: by && T.move(dist), attack: T.attack, captured: T.captured, celebrate: T.celebrate }[name];
  const length = wait + (name === 'captured' ? dur + DOWN + RISE : name === 'attack' ? Math.max(dur, hit + BREAK.after + BREAK.clear) : dur); return { wait, dur, dist, hit, foe: foe.captured, thrown: THROW, down: DOWN, rise: RISE, length };
}

export function createCharacter(members) {
  let type = 'king', court = 'hearth', me, foe, spot, side, act = null, clock = 0;
  const world = ([x, z]) => { const c = Math.cos(COURT_YAW[court]); return [x * c * side, z * c * side]; }; // both yaws are half turns
  const spare = (t, c, not) => members.find((m) => m.type === t && m.court === c && m !== not);
  const home = () => { spot = [...START]; side = 1; act = null; me = spare(type, court) ?? members[0]; foe = spare('pawn', court === 'hearth' ? 'tide' : 'hearth', me); };
  home();
  return {
    select(t, c) { type = t; court = c; home(); }, get type() { return type; }, get court() { return court; }, get member() { return me; }, get spot() { return spot; }, get yaw() { return COURT_YAW[court]; },
    get busy() { return !!act && !act.rest; }, get playing() { return act && !act.rest ? act.name : null; },
    /** Seconds since the button of the running action was pressed. */
    get elapsed() { return act ? clock - act.start : 0; },
    play(name) {
      if (act && !act.rest) finish();
      const T = me.piece.timing, travel = name === 'move' ? MOVE[type] : name === 'attack' ? ATTACK[type] : null, d = travel ? world(travel) : [0, 0];
      const dur = { idle: 4, look: LOOK, move: travel && T.move(Math.hypot(...d)), attack: T.attack, captured: T.captured, celebrate: T.celebrate }[name];
      act = { name, start: clock, wait: travel ? READY : 0, dur, d, foeTime: foe?.piece.timing.captured ?? 1.5, rest: false };
    },
    /** Where a move or attack ends, or the spot itself in a fall, while one is playing. The camera reframes for these. */
    get goal() { if (act?.name === 'captured' && !act.rest) return [...spot]; return act && !act.rest && (act.name === 'move' || act.name === 'attack') ? [spot[0] + act.d[0], spot[1] + act.d[1]] : null; },
    /** Where the head of a falling piece comes to rest: the beaten pawn's in an attack, its own in a fall. */
    get landing() {
      if (act?.name === 'captured' && !act.rest) { const c = Math.cos(COURT_YAW[court]), k = 1 + me.piece.height / Math.hypot(...FALL); return [spot[0] + FALL[0] * k * c, spot[1] + FALL[1] * k * c]; } // both yaws are half turns
      if (act?.name !== 'attack' || act.rest || !foe) return null; const k = (THROW + 0.75) / Math.hypot(...act.d); return [spot[0] + act.d[0] * (1 + k), spot[1] + act.d[1] * (1 + k)]; },
    /** Direction in which a beaten pawn lies, or null. */
    get fallen() { return act?.name === 'attack' && foe ? Math.atan2(act.d[0], act.d[1]) : null; },
    /** Advance to app time t and return the state to draw. eye: camera position. */
    state(t, eye) {
      clock = t; const yaw = COURT_YAW[court], pieces = {}, toward = (p) => { const { dx, dz } = toRoot(p[0] - spot[0], p[2] - spot[1], yaw); return [dx, p[1], dz]; };
      const e = act ? t - act.start - act.wait : 0; if (act && !act.rest && e >= length()) finish();
      let action = null, idle = t, calm = 1, target = toward([eye.x, eye.y, eye.z]);
      if (act && !act.rest) {
        const p = clamp(e / act.dur), o = toRoot(...act.d, yaw);
        if (act.name === 'look') { const s = e / LOOK; target = [Math.sin(s * Math.PI * 2) * 2.4, me.piece.height * 0.8 + Math.sin(s * Math.PI * 4) * 0.7, 2.2]; calm = 0.45 + pulse(s, 0, 0.15, 0.82, 1) * 0.55; }
        else if (act.name !== 'idle' && e > 0) {
          const q = act.name === 'captured' && e > act.dur + DOWN ? 1 - smooth((e - act.dur - DOWN) / RISE) : p;
          action = { name: act.name, p: q, ...(act.name === 'captured' ? { dx: FALL[0], dz: FALL[1] } : o) }; calm = act.name === 'captured' ? 1 - smooth(q / 0.12) : 1 - pulse(p, 0, 0.12, 0.88, 1);
        }
      }
      pieces[me.id] = { x: spot[0], z: spot[1], yaw, visible: true, idle, look: { target, amount: calm * 0.75 }, action };
      if (act?.name === 'attack' && foe) {
        const from = act.from ?? spot, fy = COURT_YAW[foe.court], hit = act.dur * me.piece.timing.attackHit - BLOW[type].early, l = Math.hypot(...act.d), push = [act.d[0] / l * THROW, act.d[1] / l * THROW], pose = { x: from[0] + act.d[0], z: from[1] + act.d[1], yaw: fy, visible: true, idle: t - Math.max(0, e - hit), look: null, fragile: true, brace: braced(Math.min(0, e - hit), act.foeTime), action: null };
        pieces[foe.id] = e > hit ? shattered(pose, e - hit, act.foeTime, push, [[pose.x, pose.z]]) : pose;
      }
      // The lamps come up as the camera comes close. While the piece travels they light both squares.
      const m = act && !act.rest ? [spot[0] + act.d[0] / 2, spot[1] + act.d[1] / 2] : spot, h = me.piece.height, mid = [m[0], h * 0.55, m[1]], near = 1 - smooth((Math.hypot(eye.x - mid[0], eye.y - mid[1], eye.z - mid[2]) - 8) / 6);
      const lights = near > 0.001 ? figureLights(mid, mid, Math.atan2(eye.x - mid[0], eye.z - mid[2]), 2.2, court === 'tide' ? 2.8 : 1.4) : null; if (lights) for (const l of Object.values(lights)) l.power *= near;
      return { t, pieces, marks: [], camera: null, close: me.id, lights, caption: '' };
    },
  };
  function length() { return act.name === 'captured' ? act.dur + DOWN + RISE : act.name === 'attack' ? Math.max(act.dur, act.dur * me.piece.timing.attackHit - BLOW[type].early + BREAK.after + BREAK.clear) : act.dur; }
  function finish() { act.rest = true; if (act.name === 'move' || act.name === 'attack') { act.from = spot; spot = [spot[0] + act.d[0], spot[1] + act.d[1]]; side = -side; } }
}
