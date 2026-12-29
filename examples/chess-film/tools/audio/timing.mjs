// The timing blocks of the six pieces, read from their source. The modules themselves need Three.js and a browser.
import { readFileSync } from 'node:fs';
import { PIECES } from '../../src/constants.js';
export const TIMING = Object.fromEntries(PIECES.map((type) => {
  const text = readFileSync(new URL(`../../src/pieces/${type}.js`, import.meta.url), 'utf8'), m = text.match(/timing:\s*(\{\s*move:[^{}]*\})/); if (!m) throw new Error(`${type}: no timing block found`);
  const T = new Function(`return (${m[1]})`)(); for (const k of ['attack', 'attackHit', 'captured', 'celebrate']) if (!(T[k] > 0)) throw new Error(`${type}: timing.${k} is missing`); return [type, T];
}));
export const timingOf = (c) => TIMING[c.type];
