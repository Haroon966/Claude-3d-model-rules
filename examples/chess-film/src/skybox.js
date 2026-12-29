// Harbour sky at dusk: clear-sky table, cloud disc, land and ships, animated sea, twinkling windows. Two draw calls.
//
//   import { createSkybox } from './skybox.js';
//   const sky = await createSkybox({ renderer, quality });      // window in the -x wall: nothing else to set
//   scene.add(sky.root);                                        // drawn at infinity, behind everything, from any camera
//   scene.background = sky.background;                          // plain dusk colour, only a safety net
//   sunLight.position.copy(sky.sunDirection).multiplyScalar(30); sunLight.color.copy(sky.sunColor);
//   each frame: sky.update(t);                                  // pure function of seconds
//
// Orientation. By default the sun is low towards (-0.50, 0.05, 0.86): the Hearth side (+z), 30 degrees round towards -x.
// The harbour is composed for a window in the -x wall: glow on the left, town on the right, open teal sky beyond (-z).
//   rotation: radians   turns the whole sky about y, sun included. rotation = Math.PI / 2 moves what was at -x to +z.
//   mirror: true        swaps x first, for a window in the +x wall with the sun still on the +z side.
//   sunDirection and sunColor already include both. For cool window fill use sky.skyColor (the light of the upper sky).
// sunColor is the true, very orange colour of the low sun. If it turns teal enamel green, soften it: sunColor.clone().lerp(white, 0.35).
// Room reflections: sky.environment is the open sky, too bright for objects indoors. To get a sky seen only through the
// window, call sky.addTo(captureScene) before PMREMGenerator.fromScene(captureScene) and give that scene walls with an opening.
// Brightness: intensity (default 1) scales everything visible. Tone mapping and exposure come from the renderer.
//
// Images are made by tools/bakes/skybox (see bake.mjs there).
import * as THREE from 'three';

const SETS = {
  high: { clouds: 2048, land: 8192, aniso: 8, sea: 2 }, medium: { clouds: 1536, land: 6144, aniso: 4, sea: 2 }, low: { clouds: 1024, land: 4096, aniso: 2, sea: 1 },
};
const RAD = Math.PI / 180, SUN_AZIMUTH = -30 * RAD, SUN_ELEVATION = 2.8 * RAD, LOOP = 1800; // LOOP: seconds after which the slow motion repeats exactly
const file = (name) => new URL(`../assets/skybox/${name}`, import.meta.url).href;

/** Tileable wave slopes (rg), and a slow patchiness for wind lanes (b). Sums of whole-number waves, so the tile has no edge. */
function waveTexture(size, aniso) {
  const d = new Uint8Array(size * size * 4), waves = []; let s = 7; const r = () => { s = (Math.imul(s, 48271) >>> 0) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 44; i++) { const k = 2 + 30 * r() ** 1.7, a = 0.5 + (r() - 0.5) * 2.3, x = Math.round(Math.cos(a) * k), y = Math.round(Math.sin(a) * k), l = Math.hypot(x, y) || 1; waves.push([x, y, r() * 6.283, x / l, y / l, 1 / Math.sqrt(1 + l * 0.12)]); }
  const lanes = Array.from({ length: 9 }, () => [Math.round((r() - 0.5) * 6), Math.round((r() - 0.5) * 9), r() * 6.283]), T = Math.PI * 2 / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let u = 0, v = 0, b = 0; for (const w of waves) { const c = Math.cos((w[0] * x + w[1] * y) * T + w[2]) * w[5]; u += c * w[3]; v += c * w[4]; } for (const w of lanes) b += Math.sin((w[0] * x + w[1] * y) * T + w[2]);
    const o = (y * size + x) * 4; d[o] = 127.5 + u * 16; d[o + 1] = 127.5 + v * 16; d[o + 2] = 127.5 + b * 17; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

const VERT = /* glsl */`
uniform mat3 uToBake; varying vec3 vDir;
void main() { vDir = uToBake * position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w; }`;

// Everything below works in the bake frame: +z is the azimuth of the sun.
const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uSky, uClouds, uLand, uWaves; uniform vec3 uSun, uSunLight; uniform vec4 uScroll; uniform vec2 uDrift; uniform float uIntensity, uCapture;
varying vec3 vDir;
const float PI = 3.14159265;
#include <common>
#include <dithering_pars_fragment>
vec3 clearSky(vec3 d) { // table spaced as squares, so the glow and the horizon get most of it
  vec2 p = vec2(sqrt(atan(abs(d.x), d.z) / PI), sqrt(clamp(asin(clamp(d.y, 0.0, 1.0)) / (PI * 0.5), 0.0, 1.0)));
  return texture2D(uSky, (p * vec2(95.0, 63.0) + 0.5) / vec2(96.0, 64.0)).rgb;
}
vec2 discUv(vec3 d) { float u = clamp(asin(clamp(d.y, 0.0, 1.0)) / (PI * 0.5), 0.0, 1.0); vec2 h = d.xz / max(length(d.xz), 1e-5); h = vec2(h.x * uDrift.x + h.y * uDrift.y, h.y * uDrift.x - h.x * uDrift.y); return h * (0.985 * (1.0 - u * (1.45 - 0.45 * u))) * 0.5 + 0.5; }
vec3 cloudRatio(vec3 texel) { return exp2((texel - 0.5019608) * 6.0); }
void main() {
  vec3 d = normalize(vDir); float az = atan(d.x, d.z), el = asin(clamp(d.y, -1.0, 1.0)); vec3 col;
  vec2 cuv = discUv(d), cdx = dFdx(cuv), cdy = dFdy(cuv);
  vec3 wdx = dFdx(d), wdy = dFdy(d);
  if (d.y > 0.0) {
    col = clearSky(d) * cloudRatio(textureGrad(uClouds, cuv, cdx, cdy).rgb);
    float c = length(d - uSun), disc = 1.0 - smoothstep(0.0066, 0.0082, c); // chord, about the angle
    vec3 face = 3.2 * disc * mix(vec3(0.62, 0.5, 0.36), vec3(1.0), sqrt(max(0.0, 1.0 - c * c / 6.8e-5))); // darker, redder limb
    if (uCapture > 0.5) face = vec3(1.1 * (1.0 - smoothstep(0.02, 0.05, c)));
    col += uSunLight * (face + 0.10 * exp(-c * c / 0.0011) + 0.035 * exp(-c / 0.06));
  } else {
    float down = max(-d.y, 2e-4), dist = min(34.0 / down, 60000.0); vec2 p = d.xz / down * 34.0;
    // Footprints from the ray itself: smooth across the horizon, no jump for the mip choice.
    vec2 gx = (wdx.xz * down + d.xz * wdx.y) / (down * down) * 34.0, gy = (wdy.xz * down + d.xz * wdy.y) / (down * down) * 34.0;
    // Three sizes of wave, each turned its own way and none in step with another. The small ones fade out before their tile could show as a grid.
    const mat2 A = mat2(0.921, 0.390, -0.390, 0.921), B = mat2(0.602, -0.799, 0.799, 0.602);
    vec3 big = textureGrad(uWaves, p.yx / 1900.0, gx.yx / 1900.0, gy.yx / 1900.0).rgb;
    vec2 slope = (textureGrad(uWaves, A * p / 61.0 + uScroll.xy, A * gx / 61.0, A * gy / 61.0).xy - 0.5) * A * 0.28 * exp(-dist / 700.0);
    slope += (textureGrad(uWaves, B * p / 263.0 + uScroll.yx, B * gx / 263.0, B * gy / 263.0).xy - 0.5) * B * 0.13 * exp(-dist / 3500.0);
    #if SEA > 1
      const mat2 C = mat2(0.8, 0.6, -0.6, 0.8); slope += (textureGrad(uWaves, C * p / 17.0 + uScroll.zw, C * gx / 17.0, C * gy / 17.0).xy - 0.5) * C * 0.17 * exp(-dist / 260.0);
    #endif
    float lane = smoothstep(0.35, 0.68, big.b); slope *= 0.55 + 0.6 * lane;
    float lost = smoothstep(-1.0, 4.5, log2(max(length(gx), length(gy)))), sig2 = mix(0.0009, 0.0062, lost) * (0.55 + 0.9 * lane); // waves too small to see become roughness
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y) - vec3(d.x, 0.0, d.z) * 0.75 * sqrt(sig2)); // rough water shows more of the faces turned to us
    n = normalize(n - d * max(0.0, 0.5 * down - dot(-d, n))); // faces turned away are hidden behind the next wave
    vec3 r = reflect(d, n); r.y = sqrt(r.y * r.y + 0.006); r = normalize(r); // no hard fold where a wave face dips below the horizon
    float cv = max(dot(-d, n), 0.0) + 0.35 * sqrt(sig2), F = 0.02 + 0.98 * pow(1.0 - min(cv, 1.0), 5.0);
    vec3 mirror = clearSky(r) * cloudRatio(textureLod(uClouds, discUv(r), 4.0).rgb);
    vec3 deep = vec3(0.010, 0.034, 0.042) * (1.0 + 0.5 * lane); col = mirror * F * 0.92 + deep * (1.0 - F);
    vec3 h = normalize(uSun - d); vec2 hs = -h.xz / h.y - slope; float D = exp(-dot(hs, hs) / (2.0 * sig2)) / (2.0 * PI * sig2), hv = max(dot(h, -d), 0.0);
    float glint = (0.02 + 0.98 * pow(1.0 - hv, 5.0)) * D / (4.0 * max(down, 0.07) * pow(h.y, 4.0));
    col += uSunLight * min(glint, 14.0) * 0.16;
    vec3 far = clearSky(normalize(vec3(d.x, 0.012, d.z))); col = mix(far, col, exp(-max(dist - 300.0, 0.0) / 11000.0));
  }
  float v = (el - ${(-12 * RAD).toFixed(6)}) / ${(22 * RAD).toFixed(6)};
  vec2 lx = vec2(dFdx(az), dFdx(el)), ly = vec2(dFdy(az), dFdy(el)); lx.x -= 2.0 * PI * floor(lx.x / (2.0 * PI) + 0.5); ly.x -= 2.0 * PI * floor(ly.x / (2.0 * PI) + 0.5); // no seam behind the sun
  if (v > 0.0 && v < 1.0) {
    vec2 k = vec2(1.0 / (2.0 * PI), ${(-1 / (22 * RAD)).toFixed(6)}); vec4 land = textureGrad(uLand, vec2(az * k.x + 0.5, 1.0 - v), lx * k, ly * k);
    if (land.a > 0.002) { vec3 c = pow(land.rgb / land.a, vec3(2.2)) * 1.6 * clearSky(normalize(vec3(d.x, ${Math.tan(1.5 * RAD).toFixed(6)} * length(d.xz), d.z))); col = mix(col, c, land.a); }
  }
  gl_FragColor = vec4(col * uIntensity, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; // fixed pattern, hides 8 bit steps
}`;

const LIGHT_VERT = /* glsl */`
uniform mat3 uToWorld; uniform float uT; attribute vec4 aAt; attribute vec4 aSize; attribute vec3 aColor; varying vec2 vP; varying vec3 vC;
void main() {
  vec3 d = vec3(sin(aAt.x) * cos(aAt.y), sin(aAt.y), cos(aAt.x) * cos(aAt.y)), right = normalize(vec3(d.z, 0.0, -d.x)), up = cross(right, d);
  float w = 6.2831853 * uT / ${LOOP.toFixed(1)}, a = sin(w * aAt.z + aAt.w), b = sin(w * (aAt.z * 1.618 - fract(aAt.z * 1.618)) + aAt.w * 2.3);
  vec3 p = uToWorld * normalize(d - right * position.x * aSize.x * (1.0 + aSize.w * 0.25 * b) + up * position.y * aSize.y);
  vP = position.xy; vC = aColor * (1.0 + aSize.z * (0.6 * a + 0.4 * b));
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0); gl_Position.z = gl_Position.w;
}`;
const LIGHT_FRAG = /* glsl */`
uniform float uIntensity; varying vec2 vP; varying vec3 vC;
void main() { float g = exp(-dot(vP, vP) * 4.5) - 0.0111; if (g <= 0.0) discard; gl_FragColor = vec4(vC * uIntensity * g, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export async function createSkybox({ renderer, quality = 'high', rotation = 0, mirror = false, intensity = 1 } = {}) {
  const max = renderer.capabilities.maxTextureSize; let set = SETS[quality] ?? SETS.high; if (max < set.land) set = max >= 6144 ? SETS.medium : SETS.low;
  const loader = new THREE.TextureLoader(), aniso = Math.min(set.aniso, renderer.capabilities.getMaxAnisotropy());
  const [skyData, lamps, clouds, land] = await Promise.all([
    fetch(file('sky.bin')).then((r) => { if (!r.ok) throw new Error(`sky.bin: ${r.status}`); return r.arrayBuffer(); }), fetch(file('lights.json')).then((r) => { if (!r.ok) throw new Error(`lights.json: ${r.status}`); return r.json(); }),
    loader.loadAsync(file(`clouds-${set.clouds}.webp`)), loader.loadAsync(file(`land-${set.land}.webp`))]);
  for (const t of [clouds, land]) { t.flipY = false; t.anisotropy = aniso; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; }
  land.wrapS = THREE.RepeatWrapping; land.premultiplyAlpha = true;
  const table = new THREE.DataTexture(new Uint16Array(skyData), 96, 64, THREE.RGBAFormat, THREE.HalfFloatType); table.magFilter = table.minFilter = THREE.LinearFilter; table.needsUpdate = true;
  const waves = waveTexture(256, aniso);

  // Bake frame to world: mirror x, then turn so the sun stands at its azimuth.
  const yaw = (mirror ? -SUN_AZIMUTH : SUN_AZIMUTH) + rotation, toWorld = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeScale(mirror ? -1 : 1, 1, 1))), toBake = toWorld.clone().transpose();
  const sunBake = new THREE.Vector3(0, Math.sin(SUN_ELEVATION), Math.cos(SUN_ELEVATION)), sunDirection = sunBake.clone().applyMatrix3(toWorld), sunLight = new THREE.Vector3(...lamps.sun);
  const uniforms = { uSky: { value: table }, uClouds: { value: clouds }, uLand: { value: land }, uWaves: { value: waves }, uSun: { value: sunBake }, uSunLight: { value: sunLight }, uToBake: { value: toBake }, uScroll: { value: new THREE.Vector4() }, uDrift: { value: new THREE.Vector2(1, 0) }, uIntensity: { value: intensity }, uCapture: { value: 0 } };
  const material = new THREE.ShaderMaterial({ name: 'harbourSky', vertexShader: VERT, fragmentShader: FRAG, uniforms, defines: { SEA: set.sea }, side: THREE.DoubleSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), material); dome.name = 'sky'; dome.frustumCulled = false; dome.renderOrder = 1000; // after the solid room, so hidden sky costs nothing

  const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  const n = lamps.lights.length, col = (from, size) => new THREE.InstancedBufferAttribute(new Float32Array(lamps.lights.flatMap((l) => l.slice(from, from + size))), size);
  quad.setAttribute('aAt', col(0, 4)); quad.setAttribute('aSize', col(4, 4)); quad.setAttribute('aColor', col(8, 3)); quad.instanceCount = n;
  const lampUniforms = { uToWorld: { value: toWorld }, uT: { value: 0 }, uIntensity: uniforms.uIntensity };
  const lampMaterial = new THREE.ShaderMaterial({ name: 'harbourLights', vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG, uniforms: lampUniforms, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const lights = new THREE.Mesh(quad, lampMaterial); lights.name = 'harbourLights'; lights.frustumCulled = false; lights.renderOrder = -1000; // first of the see-through things, so window glass goes over it
  const root = new THREE.Group(); root.name = 'skybox'; root.add(dome, lights);

  function update(t) {
    const u = ((t % LOOP) + LOOP) % LOOP, turn = (n) => (u * n / LOOP) % 1, a = 0.09 * Math.sin(u / LOOP * Math.PI * 4); // whole turns per loop, so nothing jumps at the end
    uniforms.uScroll.value.set(turn(47), turn(31), -turn(131), turn(83)); uniforms.uDrift.value.set(Math.cos(a), Math.sin(a)); lampUniforms.uT.value = u;
  }
  update(0);

  /** Put the sky into another scene for one environment capture. Returns a function that takes it out again. */
  function addTo(scene) { const parent = root.parent; scene.add(root); uniforms.uCapture.value = 1; return () => { uniforms.uCapture.value = 0; root.removeFromParent(); parent?.add(root); }; }
  const scene = new THREE.Scene(), back = addTo(scene), pmrem = new THREE.PMREMGenerator(renderer), target = pmrem.fromScene(scene, 0, 0.1, 10); back(); pmrem.dispose();

  const c = sunLight, top = Math.max(c.x, c.y, c.z);
  return {
    root, environment: target.texture, background: new THREE.Color(0.10, 0.17, 0.24).multiplyScalar(intensity), sunDirection, sunColor: new THREE.Color(c.x / top, c.y / top, c.z / top), skyColor: new THREE.Color(...lamps.sky), update, addTo,
    dispose() { root.removeFromParent(); for (const x of [table, clouds, land, waves, material, lampMaterial, dome.geometry, quad, target]) x.dispose(); },
  };
}
