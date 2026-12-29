# The Mapmaker's Chess Set

An original 3D chess world for short animated films: 32 carved characters, a board and a workshop at dusk, drawn in a web page with plain Three.js.

This is the example for the [3D model rules](../../README.md). Run every command below from this folder.

[Watch the film (720p, with sound)](video/chess-film-720p.mp4)

[Watch Mikem07043 vs. AliAhmed908, a game made into a film (720p, with sound)](video/mikem07043-vs-aliahmed908-720p.mp4)

![The whole chess set](shots/board-whole.png)

## Run it

Start the server and open the page in a browser:

    python3 tools/serve.py

Then go to http://localhost:8150/. Another static web server works too, but the browser may then keep old copies of changed files. There is nothing to build or install, and the page loads nothing from the network.

The page has three parts: the board, where the scene acts out a game like a film while both sides are played on the flat board beside it (a PGN can be loaded there and watched), a close-up view of each character with six actions, and the film. Options in the address: `?show=board|character|film`, `&piece=king&court=tide`, `&t=30`, `&film=game`, `&quality=high|medium|low`.

## Make the video file

    node tools/render-film.mjs

This writes `video/chess-film.mp4` (1920x1080, 30 frames a second). It needs Google Chrome and FFmpeg. You can stop it and run it again to continue. The result has no sound yet. Full-size renders are left out of the repository because of their size.

## Make a video of a game

    node tools/render-film.mjs --pgn=game.pgn --out=video/picture.mp4
    node tools/audio/match-sound.mjs game.pgn video/picture.mp4 video/game.mp4

The first command draws the game in a PGN file, with a title, the name of each move, a small flat board and the checkmate. The second adds music and sound. Add `--size=640x360 --samples=3 --shutter=0` to the first for a quick look. `node tools/test-match.mjs game.pgn` checks a game before it is drawn. `video/mikem07043-vs-aliahmed908.pgn` is a game to try.

## Make the sound

    node tools/audio/make-sound.mjs

This makes the music, the room and every effect from code, puts them on `video/chess-film.mp4` without touching the picture, and writes the files the page plays to `assets/audio/`. It takes about two minutes and needs FFmpeg. The film without sound is kept as `video/chess-film-silent.mp4`. Run it again after a new render or a change to the timing of a piece.

On the page, the film, the short game and the six actions of each character have sound. The button "Sound on" or "Sound off" is remembered.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/pieces/` | one module per piece: rig, poses, timing |
| `src/board.js`, `src/environment.js`, `src/environment/`, `src/skybox.js` | board, workshop, harbour sky |
| `src/materials.js` | wood, metal, enamel, cloth and stone |
| `src/animation/` | chess rules, timeline, the film (`reel.js`), the short game (`showcase.js`), captured pieces breaking (`shatter.js`) |
| `src/audio/` | the sound: one file per piece, `music.js`, `room.js`, what is heard when (`cues.js`), the mix (`mix.js`), playback on the page (`player.js`) |
| `src/app/` | the page: camera, drawing, controls. `game.js` rules and PGN, `play.js` the game acted out, `table.js` the flat board |
| `tools/audio/` | makes and checks the sound |
| `tools/bakes/` | sculpting recipes that produce the files in `assets/` |
| `tools/sculpt/` | the sculpting kit |
| `tools/shot.mjs` | screenshots and error checks |
| `preview.html` | inspect a single piece |
| `CONTRACT.md` | interfaces, budgets and working notes |
| `CHARACTERS.md` | who the pieces are |

## Check it

    node src/animation/test.mjs
    node tools/audio/test-sound.mjs
    node tools/sculpt/test.mjs

Three.js 0.160.0 is included in `vendor/three` under the MIT licence.
