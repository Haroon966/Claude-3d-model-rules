# Claude 3D model rules

A skill that sets a quality standard for 3D models: believable construction, separate materials, fine surface detail and proper lighting, with an inspection before anything is called finished.

![A carved chess set on a workshop table at dusk](examples/chess-film/shots/board-whole.png)

The chess set above is the example in this repository. It is drawn in a web page with Three.js.

**[Read the skill](skills/3d-model-rules/SKILL.md)**

## Install

For all your projects:

```sh
git clone https://github.com/Haroon966/Claude-3d-model-rules.git
mkdir -p ~/.claude/skills
cp -r Claude-3d-model-rules/skills/3d-model-rules ~/.claude/skills/
```

For one project, copy the same folder into `.claude/skills/` inside that project.

## Use

The skill applies when you ask for work on a 3D model or scene. You can also call it by name:

```
/3d-model-rules Build a brass desk lamp in Three.js
```

```
/3d-model-rules Review the models in this scene and fix what looks flat or unfinished
```

## What the rules cover

- **Geometry:** proportions, bevels, thickness, seams, and joints that make sense. Every detail needs a purpose.
- **Materials:** a separate material for each substance, with varied roughness and subtle wear.
- **Detail at three scales:** panels and joints, then edges and grain, then scratches and pores.
- **Lighting and camera:** soft key light, controlled fill, contact shadows and sensible focal lengths.
- **Three.js:** which geometry types to use, texture maps, instancing and draw calls.
- **Inspection:** a list of questions to answer before a model is finished. If one fails, the model is improved first.

The rules also work for Blender and other tools.

## Example: The Mapmaker's Chess Set

An animated chess world with 32 carved characters, a board, and a workshop at dusk. Each piece can idle, look, move, attack, fall and cheer. The page can also act out a game from a PGN file.

| Hearth queen | Tide king |
| --- | --- |
| ![Hearth queen, close view](examples/chess-film/shots/character-hearth-queen.png) | ![Tide king, close view](examples/chess-film/shots/character-tide-king.png) |

[Watch the film (720p, with sound)](examples/chess-film/video/chess-film-720p.mp4)

[Watch a game made into a film: Mikem07043 vs. AliAhmed908](examples/chess-film/video/mikem07043-vs-aliahmed908-720p.mp4)

To run it:

```sh
cd examples/chess-film
python3 tools/serve.py
```

Then open http://localhost:8150/. There is nothing to build. The [example's README](examples/chess-film/README.md) explains the code, the video renderer and the sound.

## Repository layout

| Path | What it holds |
| --- | --- |
| `skills/3d-model-rules/` | the skill |
| `examples/chess-film/` | the chess set, its film and its tools |

Three.js 0.160.0 is included in the example under the [MIT licence](examples/chess-film/vendor/three/LICENSE).
