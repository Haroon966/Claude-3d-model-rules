// The mapmaker's workshop at dusk: bench, window, lamp, books, charts and instruments, with its lights.
//
//   const env = await createEnvironment({ renderer, quality });
//   env.root, env.environment, env.background, env.fog, env.exposure, env.update(t), env.dispose()
//   env.sky    the harbour skybox, already added to root and updated by env.update
//   env.view   camera limits: { target, minDistance, maxDistance, minPolar, maxPolar(distance), clamp(camera, target) }
//
// The room's diffuse light is baked (tools/bakes/environment/light.mjs), so the set needs no live lights of its own.
// The figures, the board and the bench top are lit live by two lights: the oil lamp (warm, casts shadows) and the
// window (cool upper sky, casts shadows on high). The low sun of src/skybox.js stands too far round to the Hearth side to
// send its beam through the window as far as the board, so it is seen in the harbour but does not light the figures. Reflections come from a capture of this room, taken once at load.
import * as THREE from 'three';
import { buildSet, LIGHTS, TABLE } from './environment/layout.js';
import { KEYS } from './environment/keys.js';
import { setMaterial } from './environment/set-material.js';
import { softShadows } from './environment/soft-shadows.js';
import { ambientProbe } from './environment/ambient.js';
import { createSkybox } from './skybox.js';
import { TABLE_Y, QUALITY } from './constants.js';
import { hash } from './math.js';

softShadows();
const FILES = new URL('../assets/environment/', import.meta.url).href;

async function texture(name, renderer, srgb) {
  const t = await new THREE.TextureLoader().loadAsync(FILES + name); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = srgb ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1; if (!srgb) { t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } t.name = name; return t;
}
async function bakedLight(level, geometries) {
  const list = Object.values(geometries), n = list.reduce((s, g) => s + g.attributes.position.count, 0); let data = null;
  try { const r = await fetch(`${FILES}light-${level}.bin`); if (r.ok) { const b = await r.arrayBuffer(); if (new DataView(b).getUint32(4, true) === n) data = new Uint8Array(b, 8); } } catch { /* handled below */ }
  if (!data) console.warn('environment: the light bake does not match the set. Run node tools/bakes/environment/light.mjs');
  let at = 0; for (const g of list) { const k = g.attributes.position.count; g.setAttribute('lit', new THREE.BufferAttribute(data ? data.slice(at, at + k * 4) : new Uint8Array(k * 4).fill(110), 4, true)); at += k * 4; }
}

export async function createEnvironment({ renderer, quality = 'high' }) {
  const Q = QUALITY[quality], low = quality === 'low', root = new THREE.Group(); root.name = 'workshop';
  const { geometries } = buildSet({ low }), [charts, world, vis, lit, , sky] = await Promise.all([texture('charts.webp', renderer, true), texture('world.webp', renderer, true), texture('table-vis.png', renderer), texture('table-lit.png', renderer), bakedLight(low ? 'low' : 'high', geometries), createSkybox({ renderer, quality })]), table = { vis, lit, size: [TABLE.w, TABLE.d] }, own = [], meshes = {};
  for (const [key, g] of Object.entries(geometries)) {
    const { name, basic, power, additive, noShadow, atlas, side, ...over } = KEYS[key]; let m;
    if (basic) { m = new THREE.MeshBasicMaterial({ color: new THREE.Color(over.color).multiplyScalar(power), side: additive ? THREE.DoubleSide : THREE.FrontSide }); if (additive) Object.assign(m, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }); own.push(m); }
    else m = setMaterial(name, { quality, atlas: atlas ? { charts, world }[atlas] : undefined, table, ...(side === undefined ? {} : { side }), ...over });
    if (!basic && additive) Object.assign(m, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const o = meshes[key] = new THREE.Mesh(g, m); o.name = key; o.receiveShadow = over.mode === 'table'; o.castShadow = false; o.matrixAutoUpdate = false; o.renderOrder = over.mode === 'table' ? 1 : 2; root.add(o); own.push(g);
  }
  root.add(sky.root); // the harbour, seen through the window
  // live lights
  const L = LIGHTS.lamp, lamp = new THREE.SpotLight(L.color, L.power, 0, L.angle, L.penumbra, 2); lamp.position.set(...L.at); lamp.target.position.set(...L.target); lamp.castShadow = true;
  const throwTo = lamp.position.distanceTo(lamp.target.position); lamp.shadow.focus = Math.atan(7.3 / throwTo) / L.angle; Object.assign(lamp.shadow.camera, { near: throwTo - 8.5, far: throwTo + 9 }); lamp.shadow.mapSize.setScalar(Q.shadow); lamp.shadow.bias = -0.0006; lamp.shadow.normalBias = 0.018; lamp.shadow.radius = 5;
  const win = new THREE.DirectionalLight(LIGHTS.window.color, LIGHTS.window.power); win.position.set(...LIGHTS.window.dir).multiplyScalar(18); win.castShadow = quality === 'high'; Object.assign(win.shadow.camera, { left: -6.8, right: 6.8, top: 5, bottom: -4.6, near: 8, far: 28 }); win.shadow.mapSize.setScalar(1024); win.shadow.bias = -0.0015; win.shadow.normalBias = 0.045; win.shadow.radius = 9;
  root.add(lamp, lamp.target, win, win.target);

  // reflections and ambient light for the figures: the room itself, plus soft panels standing in for what the page never shows
  const cap = new THREE.Scene(), extra = []; cap.add(root); const skyBack = sky.addTo(cap); const panel = (at, size, color, power) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide, fog: false })); p.position.set(...at); p.lookAt(0, 0, 0); cap.add(p); extra.push(p); };
  panel([-22.5, 11, 3], [19, 22], 0xb9cdee, 0.8); panel([9, 9.5, -2.5], [2.6, 2.6], 0xffd2a0, 9); panel([10, 13, 24], [18, 9], 0xffdcb8, 0.75); panel([-6, 17, -20], [20, 8], 0xb2c3df, 0.7);
  const shadows = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false; const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(cap, 0.012, 0.5, 200), probe = ambientProbe(renderer, cap); pm.dispose(); renderer.shadowMap.enabled = shadows; skyBack(); root.removeFromParent(); for (const p of extra) { p.geometry.dispose(); p.material.dispose(); }

  root.add(probe);

  // Depth of the room first, in two draw calls, so that hidden walls, shelves and book backs are never shaded.
  for (const side of [THREE.FrontSide, THREE.DoubleSide]) {
    const list = Object.values(meshes).filter((o) => o.material.isMeshStandardMaterial && !o.material.transparent && o.material.side === side), g = new THREE.BufferGeometry(), pos = [], idx = []; let at = 0;
    for (const o of list) { const p = o.geometry.attributes.position, ix = o.geometry.index.array, q = new Uint32Array(ix.length); for (let k = 0; k < ix.length; k++) q[k] = ix[k] + at; pos.push(p.array); idx.push(q); at += p.count; }
    const join = (T, parts) => { const a = new T(parts.reduce((n, p) => n + p.length, 0)); let k = 0; for (const p of parts) { a.set(p, k); k += p.length; } return a; };
    g.setAttribute('position', new THREE.BufferAttribute(join(Float32Array, pos), 3)); g.setIndex(new THREE.BufferAttribute(join(Uint32Array, idx), 1));
    const m = new THREE.MeshBasicMaterial({ colorWrite: false, side }), o = new THREE.Mesh(g, m); o.name = 'depth'; o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 0.5; root.add(o); own.push(g, m);
  }

  // dust in the window light
  const N = low ? 60 : 170, dp = new Float32Array(N * 3), seed = new Float32Array(N * 3); for (let k = 0; k < N; k++) { dp.set([-21 + 28 * hash(k, 1), 0.5 + 12 * hash(k, 2), -9 + 19 * hash(k, 3)], k * 3); seed.set([hash(k, 4), hash(k, 5), hash(k, 6)], k * 3); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  const dm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, h: { value: 1000 } }, vertexShader: 'attribute vec3 seed; uniform float t; uniform float h; varying float a; void main(){ vec3 p = position + vec3(sin(t*0.11*(0.5+seed.x)+seed.y*40.0), sin(t*0.07*(0.5+seed.y)+seed.z*40.0), cos(t*0.09*(0.5+seed.z)+seed.x*40.0)) * vec3(1.6, 1.1, 1.6); vec4 m = modelViewMatrix * vec4(p, 1.0); float d = -m.z; a = (0.4 + 0.6 * sin(t * (0.3 + seed.z) + seed.x * 30.0)) * smoothstep(2.5, 6.0, d) * (1.0 - smoothstep(18.0, 30.0, d)) * smoothstep(9.0, -14.0, p.x); gl_PointSize = clamp(h * 0.028 * (0.5 + seed.y) / d, 1.0, 5.0); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying float a; void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.62, 0.72, 0.9) * a * 0.3 * smoothstep(0.5, 0.05, r), 1.0); }' });
  const dust = new THREE.Points(dg, dm); dust.frustumCulled = false; dust.renderOrder = 5; dust.onBeforeRender = (r) => { dm.uniforms.h.value = r.getDrawingBufferSize(size2).y; }; root.add(dust); own.push(dg, dm);

  const glow = Object.values(meshes).map((m) => m.material.userData?.set).filter(Boolean), flame0 = meshes.flame.material.color.clone(), fire0 = meshes.fire.material.color.clone();
  return {
    root, environment: rt.texture, sky, background: new THREE.Color(0x0d0c0d), fog: new THREE.Fog(0x15151b, 26, 110), exposure: 1.25, meshes, lamp, window: win,
    view: VIEW,
    /** Flame flicker and drifting dust, a pure function of seconds. */
    update(t) {
      const f = 1 + 0.012 * Math.sin(t * 7.3) * Math.sin(t * 3.1) + 0.006 * Math.sin(t * 13.7 + 1), q = 1 + 0.1 * Math.sin(t * 5.1) * Math.sin(t * 2.3 + 1) + 0.06 * Math.sin(t * 11.3);
      lamp.intensity = L.power * f; for (const u of glow) u.uFlick.value = u.uGlow.value > 3 ? q : f; meshes.flame.material.color.copy(flame0).multiplyScalar(f); meshes.fire.material.color.copy(fire0).multiplyScalar(q); dm.uniforms.t.value = t; sky.update(t);
    },
    dispose() { root.removeFromParent(); sky.dispose(); for (const o of own) o.dispose(); for (const t of [charts, world, vis, lit]) t.dispose(); rt.dispose(); lamp.shadow.map?.dispose(); win.shadow.map?.dispose(); },
  };
}
const size2 = new THREE.Vector2(), clamp = THREE.MathUtils.clamp, off = new THREE.Vector3(), sph = new THREE.Spherical();
/** Where the camera may go. Any azimuth. Close in it may drop almost to the board; further out it has to rise, so the
 *  lamp, the globe and the edge of the bench stay out of the way. Distances are from the target. */
export const VIEW = {
  target: [0, 0.4, 0], minDistance: 2.2, maxDistance: 26, minPolar: 0.12,
  maxPolar: (distance) => clamp(1.52 - 0.055 * Math.max(0, distance - 9), 0.72, 1.52),
  /** Pull a camera back inside the limits. */
  clamp(camera, target) { sph.setFromVector3(off.copy(camera.position).sub(target)); sph.radius = clamp(sph.radius, VIEW.minDistance, VIEW.maxDistance); sph.phi = clamp(sph.phi, VIEW.minPolar, VIEW.maxPolar(sph.radius)); camera.position.copy(target).add(off.setFromSpherical(sph)); camera.lookAt(target); return camera; },
};
