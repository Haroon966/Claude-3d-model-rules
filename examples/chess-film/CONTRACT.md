# Module contract

Plain ES modules, Three.js 0.160.0 in `vendor/three` (MIT). No build step, no network at runtime. Any static server works; `python3 tools/serve.py` uses port 8150.

To adjust a material for one piece, use `material(name, { color: ..., tag: 'king' })`: it overrides any field without touching the library.

## Space and units

- One unit is one board square. y is up. Characters face +z in their own space.
- Piece origin: centre of the base, underside at y = 0. Base diameter 0.62 to 0.78.
- Heights with base: pawn 1.05, rook 1.3, knight 1.45, bishop 1.65, queen 1.85, king 2.0 (`HEIGHTS`).
- Board top is y = 0, squares span -4..4, `squareToWorld(file, rank)` gives centres, a1 is dark. Hearth starts on ranks 0 and 1 at +z. The frame's outer half width is at most `BOARD_OUTER` 4.75. The board stands on the table at y = `TABLE_Y` = -0.5.
- `COURT_YAW[court]` is the root rotation that makes a court face the other.

## Determinism

Every pose and every `update(t)` is a pure function of its arguments. No `Math.random`, `Date`, `performance.now`, clocks or remembered state. Use `src/math.js` (`wander`, `blink`, `hash`, `key`, `pulse`, `ramp`, `settle`) and seed from `variant`. In bakes use `rng(seed)`. Calling a pose for t = 0.7 must give the same picture whatever was drawn before.

## Piece module

`src/pieces/king.js` exports `createKing`, and so on: `createQueen`, `createBishop`, `createKnight`, `createRook`, `createPawn`.

```js
const piece = await createKing({ court: 'hearth' | 'tide', variant: 0, quality: 'high' | 'medium' | 'low', lod });

piece.root              // THREE.Group. Only the page or animation code moves it.
piece.pivots            // { motion, body, head, ... } named Groups
piece.timing            // { move(distance), attack, attackHit, captured, celebrate } seconds; attackHit is a 0..1 fraction
await piece.setLod(0)   // 0 hero, 1 board, 2 far or phone
piece.reset()           // back to the sculpted rest pose
piece.idle(t)                          // t in seconds, absolute, endless
piece.lookAt([x, y, z], amount)        // point in root space, amount 0..1
piece.move(p, { dx, dz })              // p 0..1. dx, dz: displacement in root space
piece.attack(p, { dx, dz })            // p 0..1. Contact happens at p = timing.attackHit
piece.captured(p, { dx, dz })          // p 0..1
piece.celebrate(p)                     // p 0..1
piece.dispose()
```

Rules:

- The caller calls `reset()` once per frame, then layers poses: usually `idle(t)`, `lookAt`, then at most one of move, attack, captured, celebrate. So a pose **adds** to the pivots and never calls `reset()` itself.
- `move`, `attack`, `captured`: at p = 0 they add nothing. `move` and `attack` end exactly at offset (dx, 0, dz) in the plain rest pose. `captured` ends settled in a defeated pose at (dx, 0, dz) with nothing below y = 0. `celebrate` adds nothing at p = 0 and p = 1.
- Travel goes on `pivots.motion` (a child of root), not on root. After a move ends, the caller sets root to the new square and stops applying it, so nothing jumps.
- p is linear time. The module does its own easing, anticipation, arc and settle. That is where the character lives.
- dx, dz arrive in root space: the caller has already undone the court's yaw. A forward pawn step is `{ dx: 0, dz: 1 }`.
- The base stays flat on the board except in lifts, springs and falls. These are carved figures, so keep squash and stretch under 3 percent.
- Variants 0..7 for pawns, 0..1 for bishop, knight and rook. Vary grain (automatic), timing, small tilts; geometry changes are optional.

`src/pieces/rig.js` does the repetitive work. `createRig({ ...opts, type, sculpt: 'king/king-hearth' })` loads the bake and builds the pivots; `rig.addMesh(name, geometry | [lod0, lod1, lod2], role, pivot)` adds runtime geometry in pivot space; `definePiece(rig, { timing, idle, move, ... })` returns the public object and fills in safe defaults. Additive helpers: `rig.turn(pivot, x, y, z)`, `rig.shift`, `rig.travel(dx, dz, e, lift)`, `rig.lean(dx, dz, angle)`, `rig.aim(pivot, target, amount, limits)`, `rig.heading(dx, dz)`. Note `rig.lean` rotates about the base centre, so a big lean needs a lift or it sinks into the board.

Working example: `src/pieces/example-bust.js` with `tools/bakes/example-bust.mjs`.

`src/pieces/index.js`: `createPiece(type, opts)` and `startingPosition()`. If a piece module throws, the scene shows a stand-in and logs an error.

## Board module

```js
const board = await createBoard({ renderer, quality });
board.root
board.highlight(file, rank, amount, style)   // amount 0..1, style 'move' | 'capture' | 'from'
board.clearHighlights()
board.setContacts([[x, z, lift, radius, strength, turn, stretch], ...])  // soft shade under up to 96 places, the last three optional; stage.js calls it every frame
board.dispose()
```

## Environment module

```js
const env = await createEnvironment({ renderer, quality });
env.root          // set and lights, table top at y = TABLE_Y
env.environment   // PMREM texture for scene.environment (see panelEnvironment in studio.js)
env.background, env.fog, env.exposure
env.update(t)     // flicker, dust; pure function of seconds
env.dispose()
```

One shadow-casting light on phones, at most two elsewhere. Aim shadow cameras tightly at the board. Keep x and z within -4.75..4.75 clear above the board. Strong orange light turns teal enamel green and flattens red, so keep the lamp near 0xffd2a0 and let the window give cool fill. Dark woods need that fill to read.

## Budgets (triangles for one whole piece)

| | LOD 0 | LOD 1 | LOD 2 | meshes |
| --- | --- | --- | --- | --- |
| king, queen, knight, bishop, rook | 36,000 | 9,000 | 2,600 | 10 |
| pawn | 22,000 | 5,300 | 1,500 | 7 |
| board | 40,000 | same | 10,000 | 12 draw calls |
| environment | 153,000 | same | 50,000 | 60 draw calls |

- Merge parts that share a material and a pivot: a mesh is a draw call, and shadows double it.
- Files: about 550 KB per court for LOD 0, 150 KB for LOD 1. LOD files are separate, so phones fetch LOD 0 only for the one piece on show in the character view.
- Presets in `QUALITY`: high and medium show the board at LOD 1 and close-ups at LOD 0; low uses 2 and 1. The page chooses.
- Textures: the shared detail textures only (512 px, 256 px on low). Extra maps: at most two 1024 px for the board and four 1024 px for the environment, generated locally with a seed.
- Reference: 32 example busts at LOD 1 (351,000 triangles with shadows, 324 draw calls) took 30 ms a frame at 1600x1000 on Intel UHD at medium, 37 ms at high, without a furnished workshop.
- Do not scale meshes unevenly or by large factors; build geometry at final size, because surface detail is measured in mesh units.

## Materials

`material(name, { quality, seed, grain: 'x' | 'y' | 'z', ...overrides })` returns a shared material: never change it, ask for another. `courtMaterials(court, { quality, variant }).get(role)` resolves roles, so one bake recipe serves both courts. In a bake, `material` may be a role or a library name.

| role | hearth | tide |
| --- | --- | --- |
| body | maple | bogOak |
| face | boxwood | smokedWalnut |
| hair, trim | pearwood | driftwood |
| metal | brass | silver |
| metalDark | bronze | blackSteel |
| enamel | enamelRed | enamelTeal |
| leather | leatherRed | leatherDark |
| cloth | clothRed | clothTeal |
| stone | limestone | slate |
| gem | ruby | aquamarine |
| eye, bone, felt | same in both | same in both |

Board: boardLight, boardDark, boardFrame, felt, brass. Workshop: oakTable, darkTimber, parchment, pageEdges, bookRed, bookGreen, bookBlue, brassAged, iron, plaster, wax, porcelain, rope, glass.

No UVs needed. Detail is projected in the mesh's own space, so it stays put when a pivot moves. Woods have solid growth rings that follow the carved form. Bakes add occlusion, darkened recesses, worn edges and a paint mask in the `bake` attribute; plain Three.js geometry without it is treated as clean and unoccluded.

Paint mask: return 0..1 from a part's `paint` function to show the material's second finish (enamel on wood or metal, metal thread on cloth, dark pupil on bone and face wood). It is stored per vertex, so for a crisp line use `focus` there, or make a separate part.

## Sculpting

```
node tools/bakes/king.mjs                  # bake everything (seconds)
node tools/bakes/king.mjs --fast           # coarse, for blocking out
node tools/bakes/king.mjs --only=head,hand # rebake some parts, keep the rest
node tools/bakes/king.mjs --bake=king-tide # one bake() call only
node tools/bakes/king.mjs --jobs=2         # processes, default 3
node tools/sculpt/test.mjs                 # kit self test
```

Import everything from `../sculpt/index.mjs`. The options of `bake()` are listed at the top of `tools/sculpt/bake.mjs`.

- Forms: `sphere ellipsoid box cylinder torus capsule roundCone halfSpace lathe extrude sweep`; `spline(points)` smooths profiles and outlines.
- `sweep(points, { r, flat, up, twist })` makes hair locks, manes, folds, straps, arms, fingers, horns.
- Combine: `smoothUnion(k, ...shapes)`, `union`, `a.add(b, k)`, `a.cut(b, k)`, `a.keep(b, k)`, `mix(a, b, t)`. k is the fillet width.
- Surface: `round shell displace(fn, maxAmp) groove(shape, width, depth) bead(shape, width, height)`, with `noise3 fbm3 worley3 gouges`.
- Space: `at rot rotAt scale mirrorX radial twist lean warp`. Transforms apply to the shape in the order written. Angles are radians.

Practical notes:

- Everything is in piece space, including parts on moving pivots. The loader re-centres each part on its pivot.
- Cell size `res`: 0.004 for faces and hands, 0.006 to 0.008 for bodies, 0.01 for plain forms. A feature thinner than about 2.5 cells disappears.
- Put `focus` on the face so simplification keeps triangles there. The silhouette is what LOD 1 and 2 must protect.
- Baked occlusion uses all parts in the rest pose. Give a part `occlude: false` if it should not darken its neighbours (a big moving prop, for example).
- Parts on different pivots need overlap, so that no gap opens when a joint turns.
- Holes in a surface: a warp or displacement that stretches space too much. Raise the part's `lipschitz` (default 1.6), or lower the amplitude. Clipped forms: `maxAmp` or `pad` is too small.
- For hard-edged forms use `box`, `extrude` or `lathe` with a small round, or `crease: 40` on the part.
- Turned bases can also be made at runtime with `LatheGeometry` through `rig.addMesh`, with one geometry per LOD.

## Looking at things

`preview.html?module=src/pieces/king.js` with:

| parameter | meaning |
| --- | --- |
| `export` | factory name; defaults to the first `create...` export |
| `court=hearth,tide` `variant=0,1` `gap` `yaw` | line up several |
| `lod` `quality` `opts={json}` | passed to the factory |
| `view` | `front quarter side left back threequarterback top board low` or `azimuth,elevation`. Several names separated by commas make a sheet |
| `focus=x,y,z` `zoom=3` | close-ups |
| `pose=move&t=0.4&dx=1&dz=2` | one pose. Several t values, `t=0,.2,.4`, make a strip. `withIdle=1` adds idle(t) |
| `pose=lookAt&target=1,1,2&t=1` | t is the amount |
| `mode=clay`, `silhouette`, `normal`, `wire` | inspect form |
| `light=dusk` | warm lamp and cool window |
| `play=1&dur=2` | loop in real time, for the browser |
| `ui=0` `ground=0` `still=1` | clean output |

Drag to orbit. `preview.html?module=src/swatches.js&view=0,30&zoom=1.5` shows the material library.

```
node tools/shot.mjs "preview.html?module=src/pieces/king.js&court=hearth,tide&still=1" out/king.png --size=1600x1000
node tools/shot.mjs URL1 a.png URL2 b.png --size=390x844 --dpr=2
node tools/shot.mjs index.html page.png --eval="__measure()"
```

It renders on the GPU, prints console errors, exceptions and failed requests, exits 1 if there were any, and closes Chrome. Calls queue on a lock, so one browser runs at a time. Pages set `window.__READY = true` once the first frame is drawn; `index.html` must keep doing so. Put several URL and file pairs in one call, it is much faster.

## Page

`src/app/main.js` shows how the parts fit together. It offers `window.__measure()` (frame cost) and `window.__scene`; keep both, or something equal, for testing.

## Skybox

- Look: a harbour at dusk, seen from the mapmaker's workshop. Warm amber low sun towards the Hearth side, deep teal evening sky and sea towards the Tide side, layered clouds, distant headlands, a few ships and lit windows.
- Interface: `await createSkybox({ renderer, quality })` returns `{ root, background, environment, sunDirection, sunColor, update(t), dispose }`. `root` is the visible sky, `environment` is a prefiltered map for reflections, and `update(t)` depends only on `t`.
- The window light matches `sunDirection` and `sunColor`. Interior reflections come mainly from the room.

## The film

- Six chapters: king, queen, bishop, knight, rook, pawn. Each piece performs idle, look, move, attack, fall and cheer, which makes 36 actions. Fall is the `captured` pose and cheer is `celebrate`.
- Both courts are seen in every action. The pawn chapter also shows all 8 variants of each court.
- Each action plays to its end at its natural speed. An attack has a target that reacts, and a fallen piece is set back up before the cheer.
- It opens on the whole set and ends with all 32 pieces cheering: 144.8 seconds in 51 shots.
- Everything is a pure function of `t`.
- `tools/render-film.mjs` draws it frame by frame at 1920x1080 and 30 fps. Do not change files during a render: a change to the scene starts it from the beginning.

## Rendering notes

- **Shadows:** `src/environment/soft-shadows.js` is a small fixed disc filter. The wide, soft part of a shadow comes from averaging stills over a moving lamp in `src/app/view.js`. The decimals of `light.shadow.radius` carry the disc rotation, so keep the base value a whole number.
- **Ambient light:** `src/environment/ambient.js` turns the room into a light probe. When a scene has one, `src/materials.js` skips the reflection map lookup for diffuse light.
- **Room depth pass:** two meshes named `depth` draw the room's depth first. They are built from the set, so nothing needs rebaking.
- **Reflection strength:** `spec` on a material scales its reflections. The board uses it so window glare does not hide the dark squares.
- **Captured pieces break:** `shattered` in `src/animation/timeline.js` gives the state of a struck piece after the blow, and `src/animation/shatter.js` cuts its sculpt into chunks and throws them. It works for all six types. Mark a piece `fragile` in the state about a second ahead, so that it is cut before the blow. The Fall action and the mated king still go over whole, because nothing strikes them. `BLOW` says how early a piece gives way.
- **Close-up lamps:** `figureLights` in `src/animation/reel.js` lights figures in the film and in the character view.
- **Struck pieces:** a piece may offer `brace(k)`, 0 to 1, a pose for the moment before a blow lands. The pawn ducks behind its shield. `stage.js` calls it from `state.pieces[id].brace`.
- **Figure lamps:** the fill lamp in `stage.js` casts a shadow at medium and high. Phones skip it and rely on the contact shade. The free board views use only a cool rim lamp on the Tide court (`BOARD_LIGHTS` in `timeline.js`).
- **Lens blur:** each averaged sample stores the size of its blur circle in alpha. The last pass blurs by that size over the square root of the sample count, which removes rings around candles.
- **Fine grain:** `setMaterial(name, { fine })` adds a second, smaller layer of the same grain for woods seen close by. `strata` on a stone in `materials.js` gives it split beds.
- **Table light:** `light.mjs` samples just above the end boards of the bench. Lower than that, both ends of the table bake black.
