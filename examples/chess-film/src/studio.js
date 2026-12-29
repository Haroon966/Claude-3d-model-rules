// Neutral test studio: renderer, softbox environment, key/rim lights with shadow, orbit camera.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { QUALITY } from './constants.js';

// AgX is flat by design. This adds the usual contrast and saturation grade inside the operator, once, for every shader.
const AGX_END = 'color = AgXOutsetMatrix * color;', chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
if (!chunk.includes('vec3 agxLook')) {
  if (!chunk.includes(AGX_END)) throw new Error('AgX chunk changed: update the grade in studio.js');
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(AGX_END, `vec3 agxLook = pow(max(color, vec3(0.0)), vec3(1.18)); color = max(vec3(0.0), mix(vec3(dot(agxLook, vec3(0.2126, 0.7152, 0.0722))), agxLook, 1.2));\n\t${AGX_END}`);
}

/** Renderer settings shared by the preview and the final page. */
export function createRenderer(canvas, { quality = 'high', pixelRatio } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  r.setPixelRatio(pixelRatio ?? Math.min(globalThis.devicePixelRatio || 1, QUALITY[quality].pixelRatio));
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.25;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

/** Bake a small scene of emissive panels into an environment map. panels: [{ at, size:[w,h], color, power }] facing the origin. */
export function panelEnvironment(renderer, panels, ambient = 0x202226) {
  const s = new THREE.Scene(), geos = [];
  const room = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), new THREE.MeshBasicMaterial({ color: ambient, side: THREE.BackSide })); s.add(room); geos.push(room);
  for (const p of panels) { const m = new THREE.Mesh(new THREE.PlaneGeometry(...p.size), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color ?? 0xffffff).multiplyScalar(p.power ?? 5), side: THREE.DoubleSide })); m.position.set(...p.at); m.lookAt(0, p.aim ?? 1, 0); s.add(m); geos.push(m); }
  const g = new THREE.PMREMGenerator(renderer), rt = g.fromScene(s, 0.02, 0.1, 100); g.dispose(); geos.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  return rt.texture;
}

export const VIEWS = { front: [0, 8], quarter: [35, 12], side: [90, 8], back: [180, 10], left: [-90, 8], threequarterback: [145, 14], top: [0, 78], board: [20, 38], low: [25, -2] };

export function createStudio(canvas, { quality = 'high', height = 2, pixelRatio, backdrop = 0x6f7478, light = 'studio' } = {}) {
  const renderer = createRenderer(canvas, { quality, pixelRatio }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200), controls = new OrbitControls(camera, canvas);
  const dusk = light === 'dusk';
  scene.background = new THREE.Color(dusk ? 0x1c1a1a : backdrop);
  scene.environment = panelEnvironment(renderer, dusk
    ? [{ at: [-9, 6, 3], size: [6, 9], color: 0x9db8e0, power: 8 }, { at: [7, 4, 5], size: [3, 3], color: 0xffc080, power: 20 }, { at: [2, 5, -9], size: [8, 3], color: 0x7a8cb0, power: 4 }]
    : [{ at: [-7, 7, 6], size: [6, 8], power: 7 }, { at: [9, 4, 3], size: [4, 8], power: 2.5, color: 0xeaf0ff }, { at: [3, 6, -9], size: [9, 3], power: 5 }, { at: [0, 12, 0], size: [8, 8], power: 1.6 }], dusk ? 0x1c1917 : 0x2c2e31);
  const key = new THREE.DirectionalLight(dusk ? 0xffc890 : 0xfff3e2, dusk ? 3 : 2.4); key.position.set(dusk ? 5 : -4.5, 6.5, 5); key.castShadow = true;
  key.shadow.mapSize.setScalar(QUALITY[quality].shadow); key.shadow.bias = -0.0002; key.shadow.normalBias = 0.012; key.shadow.radius = 5;
  const rim = new THREE.DirectionalLight(dusk ? 0x8fb0ea : 0xdde8ff, 1.3); rim.position.set(4, 5, -6);
  scene.add(key, key.target, rim);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: dusk ? 0x2a211b : 0x777b7e, roughness: 0.75 })); ground.receiveShadow = true; ground.name = 'studioGround'; scene.add(ground); scene.fog = new THREE.Fog(scene.background, 16, 36);
  let target = new THREE.Vector3(0, height / 2, 0), radius = height * 0.62;
  /** Fit light, shadow and camera to an object or a Box3. */
  function frame(object, { lowerGround = true } = {}) {
    const b = object.isBox3 ? object : new THREE.Box3().setFromObject(object), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()); target.copy(c); radius = Math.max(s.length() / 2 * (s.y < 0.3 * s.x ? 0.86 : 1.02), 0.1);
    const q = radius * 1.7; key.position.set(dusk ? 5 : -4.5, 6.5, 5).setLength(Math.max(9, q * 3)).add(c); key.target.position.copy(c); Object.assign(key.shadow.camera, { left: -q, right: q, top: q, bottom: -q, near: 0.5, far: Math.max(9, q * 3) + q * 2 }); key.shadow.camera.updateProjectionMatrix();
    if (lowerGround && b.min.y < -0.001) ground.position.y = b.min.y;
  }
  function view(name, zoom = 1, focus = null) {
    const [az, el] = VIEWS[name] ?? name.split(',').map(Number), a = az * Math.PI / 180, e = el * Math.PI / 180, t = focus ? new THREE.Vector3(...focus) : target, dist = radius / zoom / Math.sin(camera.fov * Math.PI / 360) / Math.min(1, camera.aspect);
    camera.position.set(t.x + Math.sin(a) * Math.cos(e) * dist, t.y + Math.sin(e) * dist, t.z + Math.cos(a) * Math.cos(e) * dist); camera.near = Math.max(0.01, dist - radius * 8); camera.far = dist + 80; camera.updateProjectionMatrix(); scene.fog.near = dist + 14; scene.fog.far = dist + 36; controls.target.copy(t); camera.lookAt(t); controls.update();
  }
  function setSize(w, h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  return { renderer, scene, camera, controls, key, rim, ground, frame, view, setSize, render: () => renderer.render(scene, camera) };
}
