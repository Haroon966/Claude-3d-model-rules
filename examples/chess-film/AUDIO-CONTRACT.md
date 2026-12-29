# Sound for the film

Goal: `video/chess-film.mp4` (144.8 s, picture finished) has music, room sound and an effect for every visible action. Sound is added with the video stream copied, so the picture is not drawn again. Everything is synthesised in our own JavaScript: no samples, downloads, packages or online services.

## Character of the sound
An old mapmaker's workshop at dusk. Small carved pieces on a wooden table, recorded close: wood, stone, brass, steel, leather, cloth. Handmade and warm, a little theatrical, never cartoon boings, never synthetic beeps. Every piece should be recognisable with eyes shut. No spoken voices. Hearth is warmer and brassier, Tide is darker, wetter and steelier.

## Shared rules
- 48 kHz, Float32, plain ES modules that run in Node and the browser. Helpers in `src/audio/dsp.js`, WAV writer in `tools/audio/wav.mjs`.
- Deterministic: seeded `rng` only, no Math.random or dates.
- Sounds are dry mono, peak 0.9, start within 2 ms of the event they mark unless documented, no clicks at the ends, no DC offset. The mixer adds level, pan and room.
- Layer sounds: contact transient + body modes (inharmonic, damped) + texture (scrape, rattle, cloth). Vary repeats by seed.

## Piece files: `src/audio/pieces/<type>.js`
```js
export const SOUNDS = { name: (seed, court) => Float32Array, ... };
// Times in seconds from the start of the action. Read them from the pose curves in src/pieces/<type>.js, not by guesswork.
export function cues({ court, action, dur, dist, struck }) // action: idle look move attack captured celebrate
  => [{ t, sound, gain, seed }]                            // gain 0..1, relative within the piece
```
- `attack` includes the blow itself. Contact is at `dur * attackHit - BLOW[type].early` (see `src/animation/reel.js` duo() and `timeline.js` BLOW). The struck pawn's own fall comes from pawn.js: `captured` with `struck: '<attacker type>'`, t = 0 at contact, so pawn.js must not repeat the blow.
- `captured` in a chapter ends with the piece standing up again (DOWN, RISE in reel.js): pass that extra time as the mixer sees it, `t` may run past `dur`; add a soft stand-up sound.
- idle and look are sparse: small creaks, cloth, a key or chain, an ear flick. One to three soft sounds.

## Music and room: `src/audio/music.js`, `src/audio/room.js`
```js
export function renderMusic(film) => [left, right]   // exactly film.duration long
export function renderRoom(film) => [left, right]
```
`film` = createReel(timingOf) from `src/animation/reel.js` (chapters, shots, start/end times). `src/animation/test.mjs` shows how to create it in Node.

## Mix: `src/audio/cues.js`, `tools/audio/make-sound.mjs`, page playback
Files: `assets/audio/` for the page, `video/` for the film.

## Checking by measurement
Measure peak, RMS, spectral centroid, decay time and onset position, and look at FFmpeg `showspectrumpic` and `showwavespic` images.
