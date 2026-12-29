// preview.html: view one module. Parameters are documented in CONTRACT.md.
import * as THREE from 'three';
import { createStudio } from './studio.js';

const q = new URLSearchParams(location.search), get = (k, d) => q.get(k) ?? d, num = (k, d) => (q.has(k) ? +q.get(k) : d), info = document.getElementById('info'), canvas = document.getElementById('c');
const fail = (e) => { info.textContent = String(e?.stack ?? e); info.className = 'bad'; console.error(e); window.__READY = true; };
addEventListener('unhandledrejection', (e) => fail(e.reason));

async function start() {
  const quality = get('quality', 'high'), light = get('light', 'studio'), lod = num('lod', 0); if (light === 'dusk') info.className = 'dark';
  const studio = createStudio(canvas, { quality, light, pixelRatio: q.has('dpr') ? num('dpr') : undefined }), { scene, camera, renderer } = studio;
  const spec = get('module', 'src/pieces/pawn.js'), mod = await import(new URL(spec, new URL('../', import.meta.url)).href), name = q.get('export') ?? Object.keys(mod).find((k) => /^create[A-Z]/.test(k)), fn = mod[name]; if (typeof fn !== 'function') throw new Error(`${spec} has no export ${name}`);
  const courts = get('court', 'hearth').split(','), variants = get('variant', '0').split(',').map(Number), extra = JSON.parse(get('opts', '{}')), items = [], group = new THREE.Group(); scene.add(group);
  for (const court of courts) for (const variant of variants) { const r = await fn({ renderer, court, variant, quality, lod, ...extra }), o = r.isObject3D ? r : r.root ?? r.group; items.push({ r, o }); const holder = new THREE.Group(); holder.add(o); group.add(holder); }
  const gap = num('gap', 1.15), n = items.length; items.forEach(({ o }, i) => { o.parent.position.x = (i - (n - 1) / 2) * gap; o.parent.rotation.y = num('yaw', 0) * Math.PI / 180; });
  if (items[0].r.environment) { const e = items[0].r; scene.environment = e.environment; if (e.background) scene.background = e.background; scene.fog = e.fog ?? null; studio.key.visible = studio.rim.visible = studio.ground.visible = false; if (e.exposure) renderer.toneMappingExposure = e.exposure; }
  studio.ground.visible &&= get('ground', '1') !== '0';

  const pose = q.get('pose'), poseOpts = { dx: num('dx', 0), dz: num('dz', pose === 'move' || pose === 'attack' ? 1 : 0) }, target = get('target', '1,1.2,2').split(',').map(Number);
  const apply = (t) => items.forEach(({ r }, i) => { if (r.update) r.update(t); if (!r.reset) return; r.reset(); if (!pose) return; if (pose === 'lookAt') r.lookAt(target, t); else { if (pose !== 'idle' && get('withIdle', '0') === '1') r.idle(t); r[pose](t, poseOpts); } });
  const ts = get('t', '0').split(',').map(Number), bounds = new THREE.Box3(); // frame everything the shown poses reach
  for (const t of get('play', '0') === '1' && pose && pose !== 'idle' ? [0, 0.25, 0.5, 0.75, 1] : ts) { apply(t); group.updateMatrixWorld(true); bounds.union(new THREE.Box3().setFromObject(group)); } studio.frame(bounds, { lowerGround: !items[0].r.reset }); // for pieces the ground stays at 0, so sinking shows
  apply(ts[0]);
  const mode = get('mode', 'full'); if (mode !== 'full') { const m = mode === 'silhouette' ? new THREE.MeshBasicMaterial({ color: 0x0b0c0d }) : mode === 'wire' ? new THREE.MeshBasicMaterial({ color: 0x101214, wireframe: true }) : mode === 'clay' ? new THREE.MeshStandardMaterial({ color: 0xa8a39b, roughness: 0.7 }) : new THREE.MeshNormalMaterial(); group.traverse((o) => { if (o.isMesh) o.material = m; }); if (mode === 'silhouette') { scene.background = new THREE.Color(0xc9ccce); studio.ground.visible = false; } }

  const views = get('view', 'quarter').split(/[;|]|,(?=[a-z])/), focus = q.has('focus') ? q.get('focus').split(',').map(Number) : null, zoom = num('zoom', 1);
  // Sheet: one cell per view, or per time when several t values are given.
  const cells = ts.length > 1 ? ts.map((t) => ({ view: views[0], t })) : views.map((view) => ({ view, t: ts[0] })), cols = num('cols', cells.length < 4 ? cells.length : Math.ceil(cells.length / (cells.length > 4 ? 2 : 1)));
  const rows = Math.ceil(cells.length / cols); let tris = 0, calls = 0; renderer.info.autoReset = false;
  const draw = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; renderer.info.reset();
    if (cells.length === 1) { studio.render(); } else {
      renderer.setScissorTest(true); cells.forEach((c, i) => { const cw = w / cols, ch = h / rows, x = (i % cols) * cw, y = h - (Math.floor(i / cols) + 1) * ch; if (ts.length > 1) apply(c.t); camera.aspect = cw / ch; camera.updateProjectionMatrix(); studio.view(c.view, zoom, focus); renderer.setViewport(x, y, cw, ch); renderer.setScissor(x, y, cw - 1, ch - 1); studio.render(); });
    }
    tris = Math.round(renderer.info.render.triangles / cells.length); calls = Math.round(renderer.info.render.calls / cells.length);
  };
  const size = () => { studio.setSize(canvas.clientWidth, canvas.clientHeight); renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight); }; size();
  if (cells.length === 1) studio.view(cells[0].view, zoom, focus);
  const own = items.map(({ o }) => { let k = 0, m = 0; o.traverse((c) => { if (c.isMesh) { m++; k += (c.geometry.index ?? c.geometry.attributes.position).count / 3 * (c.isInstancedMesh ? c.count : 1); } }); return `${Math.round(k)} tris in ${m} meshes`; });
  const label = () => { info.textContent = get('ui', '1') === '0' ? '' : `${name}  ${courts.join(', ')}  lod ${lod}  ${own[0]}\n${tris} triangles, ${calls} draw calls with shadows${cells.length > 1 ? `\n${cells.map((c) => (ts.length > 1 ? `t ${c.t}` : c.view)).join(', ')}` : ''}`; };
  addEventListener('resize', () => { size(); draw(); });
  const live = get('play', '0') === '1'; let first = true;
  const loop = (ms) => { if (live) { const s = ms / 1000; apply(pose && pose !== 'idle' ? Math.min(1, (s % (num('dur', 2) + 0.6)) / num('dur', 2)) : s); } studio.controls.update(); if (live || cells.length === 1 || first) draw(); if (first) { first = false; label(); renderer.getContext().finish(); requestAnimationFrame(() => { window.__READY = true; }); } if (!q.has('still')) requestAnimationFrame(loop); };
  window.__preview = { studio, items, apply, draw, THREE }; requestAnimationFrame(loop);
}
start().catch(fail);
