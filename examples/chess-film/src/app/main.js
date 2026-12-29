// The page: loads the world, then switches between the board, one character, and the film.
// Clocks live here. Everything below this file is a function of the time it is given.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRenderer } from '../studio.js';
import { HEIGHTS, COURT_YAW } from '../constants.js';
import { clamp, smooth } from '../math.js';
import { createStage } from '../animation/stage.js';
import { createTimeline } from '../animation/timeline.js';
import { SHOWCASE } from '../animation/showcase.js';
import { createReel, ACTIONS } from '../animation/reel.js';
import { createLabel } from '../animation/label.js';
import { createDiagram } from '../animation/diagram.js';
import { createMatch } from '../animation/match.js';
import { loadWorld } from './load.js';
import { createView } from './view.js';
import { boardView, characterView, actionView, movieView, bestShot, glide } from './cameras.js';
import { createCharacter, describe, actionPlan } from './character.js';
import { createGame } from './game.js';
import { createPlay, placeOf } from './play.js';
import { createTable } from './table.js';
import { toName } from '../animation/chess.js';
import { createPiece } from '../pieces/index.js';
import { createSound } from '../audio/player.js';

const $ = (id) => document.getElementById(id), all = (sel) => [...document.querySelectorAll(sel)], canvas = $('scene'), params = new URLSearchParams(location.search);
const asked = params.get('quality'), phone = asked === 'low' || matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const quality = ['high', 'medium', 'low'].includes(asked) ? asked : phone ? 'low' : 'medium';
const REST_AFTER = 7, WIND_DOWN = 1.2; // seconds without input before the scene settles into a still

async function start() {
  const renderer = createRenderer(canvas, { quality, pixelRatio: 1 }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
  const world = await loadWorld({ renderer, quality, onProgress(done, total) { $('loading-bar').value = done / total; } });
  const { board, env, members } = world;
  scene.environment = env.environment ?? null; scene.background = env.background ?? null; scene.fog = env.fog ?? null; renderer.toneMappingExposure = env.exposure ?? 1.25; scene.add(board.root, env.root);
  const stage = createStage({ scene, camera, members, board, env, quality }), label = createLabel(renderer), diagram = createDiagram(renderer), view = createView({ renderer, scene, camera, quality, phone, overlay: () => { if (mode === 'film') { const s = film.stateAt(seconds, camera.aspect); label.draw(s.label); diagram.draw(s.diagram); label.draw(null, s.black); } } }), character = createCharacter(members);
  const timingOf = (c) => (stage.byId.get(c.id) ?? members.find((m) => m.type === c.type) ?? members[0]).piece.timing;
  const films = { actions: createReel(timingOf), game: createTimeline(SHOWCASE, timingOf) }; let film = films.actions;
  const game = createGame(), play = createPlay(timingOf, (piece) => stage.byId.has(piece.id));
  /** Loads a piece that a pawn becomes. Until it is there the pawn is shown. */
  const calling = new Map(); function call(piece) { if (stage.byId.has(piece.id) || calling.has(piece.id)) return; calling.set(piece.id, createPiece(piece.type, { court: piece.court, variant: 0, quality }).then((made) => { stage.add({ ...piece, piece: made }); wake(); }).catch((e) => { calling.delete(piece.id); console.error(`${piece.id}: ${e.message}`); })); }
  const controls = new OrbitControls(camera, canvas); Object.assign(controls, { enableDamping: true, dampingFactor: 0.09, enablePan: false, maxPolarAngle: 1.53, rotateSpeed: 0.75, zoomSpeed: 0.8 });

  let mode = 'board', life = 0, awake = 0, rate = 0, tween = null, seconds = 0, playing = false, scrubbing = false, place = 'movie', exporting = false, dirty = true, scheduled = false, before = 0, staged = false; const sound = createSound();
  const aspect = () => canvas.clientWidth / Math.max(1, canvas.clientHeight);

  // ---------- drawing ----------
  function wake(seconds_ = REST_AFTER) { awake = Math.max(awake, performance.now() / 1000 + seconds_); dirty = true; schedule(); }
  function redraw() { dirty = true; schedule(); }
  function schedule() { if (!scheduled && !exporting) { scheduled = true; requestAnimationFrame(tick); } }
  const state = () => (mode === 'film' ? film.stateAt(seconds, aspect()) : mode === 'character' ? character.state(life, camera.position) : play.state(life, pending() ? [] : table.marks));
  const lens = () => { if (mode === 'film') { const c = film.stateAt(seconds, aspect()).camera; return { aperture: c.aperture, focus: c.focus }; } const d = camera.position.distanceTo(controls.target); return { aperture: mode === 'character' ? 0.028 : Math.min(0.02, d * 0.0016), focus: Math.max(0.5, d - (mode === 'character' ? 0.2 : 0)) }; };

  function tick(ms) {
    scheduled = false; if (exporting) return; const now = ms / 1000, dt = clamp(now - before, 0, 0.1); before = now; let moving = dirty, scenery = dirty; dirty = false;
    if (mode === 'film') {
      if (playing) { const track = film === films.game ? 'game' : 'film'; sound.follow(track, seconds); seconds = Math.min(film.duration, sound.clock(track, seconds, dt)); moving = scenery = true; if (seconds >= film.duration) setPlaying(false); showTime(); }
    } else {
      const acting = mode === 'character' ? character.busy : play.busy(life) || running || pending(), want = acting ? 1 : calm ? 0 : smooth((awake - now) / WIND_DOWN); rate += clamp(want - rate, -1, dt * 3); if (acting) rate = 1; if (mode === 'board') { conduct(); boardSound(); }
      const track = mode === 'character' && character.playing ? `${character.type}-${character.court}/${character.playing}` : null; if (track) sound.follow(track, character.elapsed);
      if (rate > 0.002) { life += track ? sound.clock(track, character.elapsed, dt * rate) - character.elapsed : dt * rate * (mode === 'board' ? pace() : 1); moving = scenery = true; }
      if (shot && mode === 'board') { follow(); moving = true; } else if (tween) { tween.p = Math.min(1, tween.p + dt / tween.dur); aim(tween.path(tween.p)); moving = true; if (tween.p >= 1) tween = null; } else if (controls.update()) moving = true;
      if (mode === 'character' && staged && !character.goal) { staged = false; goCharacter(1); }
    }
    if (moving) { stage.apply(state(), { aspect: aspect() }); view.motion(ms, scenery); } else if (stage.busy) { stage.ready().then(redraw); return; } else if (!view.refined) view.refine(lens());
    syncActions(); if (moving || !view.refined) schedule();
  }
  function aim({ position, target, fov, roll = 0 }) { camera.position.copy(position); controls.target.copy(target); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(target); if (roll) camera.rotateZ(roll); }
  function glideTo(goal, dur = 1.2) { const from = { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov }; if (calm || dur === 0) { tween = null; aim(goal); } else tween = { path: glide(from, goal), p: 0, dur }; wake(); }

  // ---------- playing on the board ----------
  /** The finished sounds hold one length of move for each piece. They are used where the length fits, and for every attack. */
  function boardSound() {
    const h = play.heard(life); if (!h) return; const T = timingOf({ type: h.type }), plan = actionPlan(h.type, h.court, h.name, T, timingOf({ type: 'pawn' })); if (h.name === 'move' && Math.abs(plan.dist - h.dist) > 0.5) return;
    sound.follow(`${h.type}-${h.court}/${h.name}`, plan.wait + h.at);
  }
  let shown = 0, running = false, nextAt = 0, movie = true, shot = null, homeAt = Infinity; // shown: how many moves of the game the scene has reached
  const table = createTable(game, {
    play(m, kind) { running = false; const p = game.add(m, kind); if (p.queen) call(p.queen); sound.prepare(`${p.piece.type}-${p.piece.court}`); wake(); },
    select(p) { if (p) sound.prepare(`${p.type}-${p.court}`); wake(); },
    go(n) { running = false; jump_(n); }, toggle() { running = !running; nextAt = life; table.clear(); table.draw(); if (running && mode !== 'board') setMode('board'); wake(); },
    load(text) { game.load(text); running = true; jump_(0, true); nextAt = life + 1.2; }, reset() { game.reset(); jump_(0); },
  });
  /** To a place in the game. One move ahead is acted out, anything else is shown at once. */
  function jump_(n, keep = false) { const step = n === game.cursor + 1 && shown === game.cursor && !keep; game.go(n); for (const p of game.position.crowned) call(p); table.clear(); if (!step) { sound.stop(); play.show(game.position); shown = game.cursor; shot = null; if (movie && mode === 'board') { glideTo(boardView('whole', aspect()), 1); } } table.draw(); wake(); }
  const pending = () => shown !== game.cursor;
  function perform() {
    if (game.cursor - shown > 2) { shown = game.cursor - 1; play.show(game.plies[shown].before); } const m = game.plies[shown++], next = game.plies[shown]; sound.stop(); if (m.queen) call(m.queen);
    const film_ = movie && !calm, times = play.perform(m, life, film_ ? 0.8 : 0.3), { end } = times; nextAt = end + (m.victim ? 1.3 : 0.6); homeAt = end + (m.victim ? 1.9 : 1.1); if (next) sound.prepare(`${next.piece.type}-${next.piece.court}`); shot = null; if (!movie) return;
    const A = placeOf(m.from), B = placeOf(m.to), l = Math.hypot(B[0] - A[0], B[1] - A[1]), h = HEIGHTS[m.piece.type], others = [...m.after.board].filter(([sq]) => sq !== m.to).map(([sq, p]) => [...placeOf(sq), HEIGHTS[p.type]]);
    const views = movieView({ height: h, from: A, to: B, landing: m.victim ? [B[0] + (B[0] - A[0]) / l, B[1] + (B[1] - A[1]) / l] : null, headroom: m.piece.type === 'knight' ? 1.2 : 0, yaw: COURT_YAW[m.piece.court], aspect: aspect(), others, was: camera.position }); if (!film_) { glideTo(views[0]); return; }
    tween = null; const last = { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov }; shot = { at: bestShot({ from: A, to: B, height: h, type: m.piece.type, ply: shown, times, others, king: times.mate && placeOf(times.mate.square), fall: times.mate?.fall }, views), last, since: life, hit: times.hit };
    limits(0.5, 40);
  }
  /** The film camera at this moment. It flies in from wherever the last shot left it. */
  function follow() { const v = shot.at(life), p = (life - shot.since) / 0.9; aim(p < 1 ? { ...glide(shot.last, v)(Math.max(0, p)), roll: v.roll } : v); }
  /** Time slows for a moment as a piece breaks. */
  const pace = () => { if (!shot || shot.hit === null) return 1; const e = life - shot.hit; return e < -0.05 || e > 0.45 ? 1 : 0.35 + 0.65 * smooth((e - 0.2) / 0.25); };
  /** Runs once a frame in the board view: starts the next move when the last is over, and moves the camera on. */
  function conduct() {
    if (!play.acting(life)) {
      if (pending()) perform(); else if (running && life >= nextAt) { if (game.cursor < game.plies.length) { game.go(game.cursor + 1); table.clear(); perform(); } else running = false; table.draw(running); }
    }
    if (movie && !tween) { if (life > homeAt && !running && !pending()) { homeAt = Infinity; shot = null; glideTo(boardView('whole', aspect()), 2.2); } }
  }

  // ---------- modes ----------
  const press = (buttons, key, value) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[key] === value)));
  const viewButtons = all('[data-view]'), actionButtons = all('[data-action]'); let shownAction;
  function limits(near, far) { controls.minDistance = near; controls.maxDistance = far; }
  function setMode(next, { cut = false } = {}) {
    const was = mode; if (was !== next) { sound.stop(); shot = null; } mode = next; if (mode !== 'board' && running) { running = false; table.draw(false); } $('side').hidden = mode !== 'board'; document.body.classList.toggle('playing', mode === 'board'); if (mode === 'film') sound.prepare(film === films.game ? 'game' : 'film'); else if (mode === 'character') sound.prepare(`${character.type}-${character.court}`); press(all('[data-mode]'), 'mode', mode); for (const p of all('[data-panel]')) p.hidden = p.dataset.panel !== mode;
    controls.enabled = mode !== 'film'; canvas.classList.toggle('still', mode === 'film'); canvas.classList.remove('over'); if (was === 'film' && mode !== 'film') setPlaying(false);
    canvas.setAttribute('aria-label', mode === 'film' ? 'The film. Press space to play or pause.' : 'Chess set on a workshop table. Drag or use the arrow keys to look around, plus and minus to zoom.');
    resize(); if (mode === 'board') goBoard(place, cut || was === 'film' ? 0 : 1.3); else if (mode === 'character') goCharacter(cut || was === 'film' ? 0 : 1.3); else { tween = null; showTime(); redraw(); prepare(); }
  }
  function goBoard(name, dur = 1.2) { place = name; movie = name === 'movie'; shot = null; homeAt = Infinity; press(viewButtons, 'view', name); limits(1.1, 25); glideTo(boardView(movie ? 'whole' : name, aspect()), dur); }
  function goCharacter(dur = 1.1) {
    const { type, court, spot, yaw } = character, d = describe(type, court); $('who-name').textContent = d.name; $('who-line').textContent = d.line; press(all('[data-type]'), 'type', type); press(all('[data-court]'), 'court', court);
    limits(1.1, 14); glideTo(characterView(HEIGHTS[type], spot[0], spot[1], yaw, aspect(), character.fallen), dur);
  }
  function choose(type, court) { staged = false; sound.stop(); character.select(type, court); if (mode === 'character') { sound.prepare(`${type}-${court}`); goCharacter(0.7); } else setMode('character'); }
  function syncActions() { const a = character.playing ?? 'idle'; if (a !== shownAction) { shownAction = a; press(actionButtons, 'action', a); } }

  // ---------- film ----------
  const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, scrub = $('scrub'), chapterButtons = all('[data-chapter]'), stepButtons = all('[data-step]'); let shownStep;
  function showTime() { if (!scrubbing) scrub.value = seconds; const text = `${clockText(seconds)} / ${clockText(film.duration)}`; if ($('time').textContent !== text) { $('time').textContent = text; scrub.setAttribute('aria-valuetext', `${Math.floor(seconds)} seconds`); }
    const s = film.stateAt(seconds), step = `${s.chapter} ${s.action}`; if ($('caption').textContent !== s.caption) $('caption').textContent = s.caption;
    if (step !== shownStep) { shownStep = step; press(chapterButtons, 'chapter', s.chapter); press(stepButtons, 'step', s.action); }
  }
  function chooseFilm(name) { film = films[name]; const actions = name === 'actions'; press(all('[data-film]'), 'film', name); $('caption').hidden = actions; $('chapters').hidden = $('steps').hidden = !actions; scrub.max = film.duration; seek(0); }
  /** Jump to an action of a chapter. Without a chapter: the one on screen, or the nearest one. */
  function jump(type, action = 'idle') { const c = films.actions.chapters.find((q) => q.type === type) ?? films.actions.chapters.findLast((q) => q.start <= seconds) ?? films.actions.chapters[0]; seek(c.actions.find((a) => a.id === action).start + 0.001); }
  function setPlaying(on) { sound.stop(); if (on && seconds >= film.duration - 0.05) seconds = 0; playing = on; $('play').textContent = on ? 'Pause' : 'Play'; showTime(); redraw(); }
  function seek(t) { sound.stop(); seconds = clamp(t, 0, film.duration); showTime(); redraw(); }
  /** Fetch the close-up sculpts ahead of the cuts that need them. */
  let prepared; function prepare() { return (prepared ??= (async () => { stage.light(film.stateAt(0).lights); const ready = renderer.compileAsync?.(scene, camera); if (mode !== 'film') stage.light(null); await ready?.catch(() => {}); await stage.preload(); })()); }

  // ---------- input ----------
  for (const b of all('[data-mode]')) b.addEventListener('click', () => { const same = mode === b.dataset.mode; if (!same) setMode(b.dataset.mode); if (b.dataset.mode === 'film' && !same && !calm) setPlaying(true); });
  $('meet').addEventListener('click', () => { const p = table.chosen; if (p) choose(p.type, p.court); }); table.draw();
  for (const b of viewButtons) b.addEventListener('click', () => goBoard(b.dataset.view));
  for (const b of all('[data-type]')) b.addEventListener('click', () => choose(b.dataset.type, character.court));
  for (const b of all('[data-court]')) b.addEventListener('click', () => choose(character.type, b.dataset.court));
  for (const b of actionButtons) b.addEventListener('click', () => { sound.stop(); character.play(b.dataset.action); const { goal, spot, yaw, type } = character; if (goal) { staged = true; glideTo(actionView(HEIGHTS[type], spot, goal, yaw, aspect(), type === 'knight' ? 1.9 : 0, character.landing), 0.8); } else { if (staged) { staged = false; goCharacter(0.8); } wake(); } });
  const sayingSound = () => { $('sound').textContent = sound.on ? 'Sound on' : 'Sound off'; }; sayingSound(); $('sound').addEventListener('click', () => { sound.set(!sound.on); sayingSound(); });
  $('play').addEventListener('click', () => setPlaying(!playing));
  for (const b of all('[data-film]')) b.addEventListener('click', () => { chooseFilm(b.dataset.film); if (!calm) setPlaying(true); });
  for (const b of chapterButtons) b.addEventListener('click', () => jump(b.dataset.chapter));
  for (const b of stepButtons) b.addEventListener('click', () => jump(film.stateAt(seconds).chapter, b.dataset.step));
  scrub.addEventListener('input', () => { scrubbing = true; if (playing) setPlaying(false); seek(+scrub.value); scrubbing = false; });

  // Arrow keys step a second and the page keys ten; the bar itself moves in twentieths.
  scrub.addEventListener('keydown', (e) => { const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key]; if (!by) return; e.preventDefault(); if (playing) setPlaying(false); seek(clamp(seconds + by, 0, film.duration)); });

  /** The visitor has taken the camera. */
  function freeView() { movie = false; shot = null; limits(1.1, 25); press(viewButtons, 'view', ''); }
  const ray = new THREE.Raycaster(), box = new THREE.Box3(), hit = new THREE.Vector3();
  function under(e) {
    const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera); let best = null, near = Infinity;
    for (const m of members) { if (!m.piece.root.visible) continue; const p = m.piece.root.position, h = HEIGHTS[m.type]; box.min.set(p.x - 0.26, 0, p.z - 0.26); box.max.set(p.x + 0.26, h, p.z + 0.26); if (ray.ray.intersectBox(box, hit)) { const d = hit.distanceTo(camera.position); if (d < near) { near = d; best = m; } } } return best;
  }
  /** The square under the pointer: that of the piece there, or else the square itself. */
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function squareUnder(e) { const m = under(e), at = m ? m.piece.root.position : ray.ray.intersectPlane(floor, hit); if (!at || Math.abs(at.x) >= 4 || Math.abs(at.z) >= 4) return null; return toName(Math.floor(at.x + 4), Math.floor(4 - at.z)); }
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = e.isPrimary ? [e.clientX, e.clientY] : null; if (mode !== 'film') { tween = null; canvas.classList.add('held'); wake(); } });
  addEventListener('pointerup', (e) => { canvas.classList.remove('held'); if (!down || e.target !== canvas) { down = null; return; } const tap = Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 7; down = null; if (!tap) return; if (mode === 'film') setPlaying(!playing); else if (mode === 'board') if (!pending() && !play.acting(life)) { table.press(squareUnder(e)); wake(); } });
  canvas.addEventListener('pointermove', (e) => { if (mode === 'board' && e.pointerType === 'mouse' && !e.buttons) { const sq = squareUnder(e); canvas.classList.toggle('over', !!sq && (table.isTarget(sq) || game.position.board.has(sq))); } });
  controls.addEventListener('change', redraw); controls.addEventListener('start', () => { tween = null; if (mode === 'board') freeView(); wake(); }); canvas.addEventListener('wheel', () => mode !== 'film' && wake(), { passive: true });
  function nudge(az, el, zoom) {
    tween = null; const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); s.theta += az; s.phi = clamp(s.phi + el, 0.05, controls.maxPolarAngle); s.radius = clamp(s.radius * zoom, controls.minDistance, controls.maxDistance);
    camera.position.setFromSpherical(s).add(controls.target); camera.lookAt(controls.target); if (mode === 'board') freeView(); wake();
  }
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const tag = e.target.tagName;
    if (mode === 'film' && e.key === ' ' && (tag !== 'BUTTON' || e.target.dataset.mode === 'film')) { e.preventDefault(); setPlaying(!playing); return; }
    if (e.target !== canvas) return; const film_ = mode === 'film', k = { ArrowLeft: () => (film_ ? seek(seconds - 1) : nudge(-0.12, 0, 1)), ArrowRight: () => (film_ ? seek(seconds + 1) : nudge(0.12, 0, 1)), ArrowUp: () => film_ || nudge(0, -0.08, 1), ArrowDown: () => film_ || nudge(0, 0.08, 1), '+': () => film_ || nudge(0, 0, 0.9), '=': () => film_ || nudge(0, 0, 0.9), '-': () => film_ || nudge(0, 0, 1.11) }[e.key];
    if (k) { e.preventDefault(); k(); }
  });

  // ---------- window ----------
  let size = '';
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight, key = `${w}x${h}`; if (key === size || !w || !h) return; const shape = size && (w / h >= 1) !== (camera.aspect >= 1); size = key; view.resize(w, h); if (shape && !tween) { if (mode === 'board') goBoard(place, 0); else if (mode === 'character') goCharacter(0); } redraw(); }
  new ResizeObserver(resize).observe(canvas);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); notice('The browser stopped drawing the scene. Reload the page to continue.'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.stop(); else redraw(); });

  // ---------- first picture ----------
  resize(); if (params.get('court') || params.get('piece')) character.select(HEIGHTS[params.get('piece')] ? params.get('piece') : 'king', params.get('court') === 'tide' ? 'tide' : 'hearth');
  chooseFilm(params.get('film') === 'game' ? 'game' : 'actions'); setMode(['board', 'character', 'film'].includes(params.get('show')) ? params.get('show') : 'board', { cut: true }); if (params.has('t')) seek(+params.get('t'));
  stage.apply(state()); if (renderer.compileAsync) await renderer.compileAsync(scene, camera).catch(() => {}); await stage.ready(); if (!calm) wake();
  if (world.failed.length) notice(`Some parts did not load: ${world.failed.join(', ')}. Showing the rest.`);
  let n = 0; const settle = () => { if (++n < 3) { requestAnimationFrame(settle); return; } $('loading').classList.add('done'); $('panel').inert = $('side').inert = false; window.__READY = true; if (!phone) setTimeout(prepare, 2500); }; redraw(); requestAnimationFrame(settle);

  // ---------- hooks for an exporter and for tests ----------
  const drawAt = async (t, { width = 1920, height = 1080, samples = 16, shutter = 0 } = {}) => {
    playing = false; seconds = clamp(t, 0, film.duration); const shape = width / height, s = film.stateAt(seconds, shape), [open, shut] = film.window?.(seconds) ?? [0, film.duration]; stage.apply(s, { aspect: shape, full: true }); await stage.ready(); stage.apply(s, { aspect: shape, full: true });
    view.still({ width, height, samples, lens: s.camera, eachSample: shutter ? (i, n_) => { const q = film.stateAt(clamp(seconds + shutter * ((i + 0.5) / n_ - 0.5), open, shut - 1e-4), shape); stage.apply(q, { aspect: shape, full: true }); return q.camera; } : undefined });
  };
  window.__film = {
    get duration() { return film.duration; }, stateAt: (...a) => film.stateAt(...a), get chapters() { return film.chapters; }, get shots() { return film.shots; }, choose: chooseFilm, jump,
    /** Makes a film of the game in a PGN text and shows it. Resolves when every piece it needs is loaded. */
    async match(text) { const m = createMatch(text, timingOf); for (const p of m.crowned) call(p); await Promise.all(calling.values()); films.match = m; chooseFilm('match'); return m.duration; },
    actions: ACTIONS,
    /** Finished frame at time t as an image Blob. shutter: seconds of motion blur. Give the same samples for the same result. */
    async captureFrame(t, { type = 'image/png', ...o } = {}) { if (mode !== 'film') setMode('film', { cut: true }); await drawAt(t, o); const b = await new Promise((r) => canvas.toBlob(r, type, 0.95)); view.resize(canvas.clientWidth, canvas.clientHeight); showTime(); redraw(); return b; },
    /** The same frame as raw RGBA rows, bottom row first. For a renderer that draws thousands: the page stays on the export size and stops redrawing itself. */
    async capturePixels(t, o = {}) { if (mode !== 'film') setMode('film', { cut: true }); exporting = true; await drawAt(t, o); const gl = renderer.getContext(), { width, height } = canvas, px = new Uint8Array(width * height * 4); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; },
  };
  window.__app = { sound, play, game, table, get running() { return running; }, get shown() { return shown; }, setMode, seek, setPlaying, goBoard, choose, character, view, stage, get mode() { return mode; }, get seconds() { return seconds; }, async settled() { await stage.ready(); while (!view.refined || stage.busy) await new Promise((r) => setTimeout(r, 40)); }, rest() { awake = 0; rate = 0; } };
  window.__scene = { THREE, renderer, scene, camera, controls, pieces: members, board, env };
  /** Average milliseconds for a full moving frame, GPU included. */
  window.__measure = (k = 30) => { const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), once = () => { life += 1 / 30; stage.apply(state(), { aspect: aspect() }); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); sync(); }; once(); const t0 = performance.now(); for (let i = 0; i < k; i++) once(); const r = { ms: +((performance.now() - t0) / k).toFixed(1), triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, size: [canvas.width, canvas.height] }; redraw(); return r; };
}
function notice(text) { const n = $('notice'); n.textContent = text; n.hidden = false; }

start().catch((e) => {
  console.error(e); $('loading').classList.remove('done'); $('loading-text').textContent = /webgl/i.test(e.message) ? 'This browser could not start 3D drawing. Try another browser, or turn on hardware acceleration.' : 'The scene could not be loaded.'; $('loading-bar').hidden = true; $('retry').hidden = false; window.__READY = true;
});
