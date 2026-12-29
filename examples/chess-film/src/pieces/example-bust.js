// Example piece module that goes with tools/bakes/example-bust.mjs. Not part of the cast.
import { createRig, definePiece } from './rig.js';
import { wander, pulse, ramp } from '../math.js';

export async function createExampleBust(opts = {}) {
  const rig = await createRig({ ...opts, type: 'bust', sculpt: `example-bust/example-bust-${opts.court ?? 'hearth'}` }), s = rig.variant;
  return definePiece(rig, {
    timing: { celebrate: 1.6 },
    idle(t) { rig.turn('head', wander(t * 0.4, s) * 0.04, wander(t * 0.3, s + 9) * 0.16, wander(t * 0.35, s + 5) * 0.03); },
    celebrate(p) { rig.turn('head', -0.22 * pulse(p, 0, 0.3, 0.7, 1), Math.sin(p * Math.PI * 4) * 0.15 * (1 - ramp(p, 0.5, 1)), 0); },
  });
}
