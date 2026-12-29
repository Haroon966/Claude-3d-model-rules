// Drawing. Two paths over one scene:
//  motion()  a normal frame at a pixel ratio that adapts to the machine
//  refine()  one sample of a still. Samples with a slightly moved pixel, lens and lamp are averaged, which gives
//            clean edges, soft shadows and depth of field. Every sample offset comes from its index, so a still is repeatable.
import * as THREE from 'three';
import { QUALITY } from '../constants.js';
import { clamp } from '../math.js';

const halton = (i, b) => { let f = 1, r = 0; for (i += 1; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LIGHT_SIZE = 0.022; // lamp radius as a share of its distance

/** overlay() paints titles over the finished picture. It runs on every path, exports included. */
export function createView({ renderer, scene, camera, quality, phone, overlay = () => {} }) {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2), preset = QUALITY[quality].pixelRatio, stillRatio = phone ? Math.min(dpr, 1.75) : Math.min(dpr, Math.max(preset, 1.5)), top = Math.min(dpr, phone ? preset : 1.25), floor = Math.min(top, phone ? 0.75 : 0.56);
  const samples = phone ? 14 : 32, gl = renderer.getContext(), floats = !!(gl.getExtension('EXT_color_buffer_float') && gl.getExtension('EXT_float_blend'));
  let w = 1, h = 1, ratio = Math.min(top, 1), last = 0, ema = 0, since = 0, count = 0, odd = false, raw = null, sum = null, lamps = null;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stageQ = new THREE.Scene(); quad.frustumCulled = false; stageQ.add(quad);
  // Tone map each sample before averaging, so bright edges stay clean, then encode once at the end.
  const add = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    uniforms: { tRaw: { value: null }, uBack: { value: new THREE.Color() }, tDepth: { value: null }, uLens: { value: new THREE.Vector4() }, toneMappingExposure: { value: 1 } }, vertexShader: VERT,
    fragmentShader: '#include <common>\n#include <tonemapping_pars_fragment>\nuniform sampler2D tRaw; uniform vec3 uBack; uniform sampler2D tDepth; uniform vec4 uLens; varying vec2 vUv; void main() { vec4 c = texture2D(tRaw, vUv); float z = texture2D(tDepth, vUv).x * 2.0 - 1.0, d = 2.0 * uLens.x * uLens.y / (uLens.y + uLens.x - z * (uLens.y - uLens.x)); gl_FragColor = vec4(mix(uBack, AgXToneMapping(c.rgb / max(c.a, 1e-3)), clamp(c.a, 0.0, 1.0)), min(uLens.z * abs(1.0 / uLens.w - 1.0 / d), 60.0)); }' });
  // Its alpha gathers the size of the blur circle in pixels. A few lens samples leave copies of bright edges about
  // circle / sqrt(samples) apart, so the last step blurs by just that much, and not at all where the picture is sharp.
  const show = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tSum: { value: null }, uN: { value: 1 }, uPx: { value: new THREE.Vector2() } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D tSum; uniform float uN; uniform vec2 uPx; varying vec2 vUv;
      void main() { vec4 s = texture2D(tSum, vUv) / uN; float r = s.a * 1.9 / sqrt(uN), w = 1.0; vec3 a = s.rgb;
        if (r > 0.6) for (int i = 0; i < 24; i++) { float t = float(i) * 2.39996323; vec4 q = texture2D(tSum, vUv + vec2(cos(t), sin(t)) * sqrt((float(i) + 0.5) / 24.0) * r * uPx) / uN; float k = smoothstep(0.35, 0.8, q.a / s.a); a += q.rgb * k; w += k; }
        vec3 c = clamp(a / w, 0.0, 1.0); c = mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0); }` });
  renderer.shadowMap.autoUpdate = false;

  function canvasAt(r) { if (renderer.getPixelRatio() !== r) renderer.setPixelRatio(r); }
  function targets(W, H) {
    if (raw?.width === W && raw.height === H) return; raw?.depthTexture.dispose(); raw?.dispose(); sum?.dispose();
    const o = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    raw = new THREE.WebGLRenderTarget(W, H, { ...o, type: THREE.HalfFloatType }); raw.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); sum = new THREE.WebGLRenderTarget(W, H, { ...o, type: floats ? THREE.FloatType : THREE.HalfFloatType, depthBuffer: false });
  }
  const findLamps = () => (lamps ??= (() => { const l = []; scene.traverse((o) => { if (o.isLight && o.castShadow && o.shadow) l.push(o); }); return l; })());

  /** One averaged sample of the current scene and camera. */
  function sample(i, { aperture = 0, focus = 5 }) {
    const W = raw.width, H = raw.height, a = halton(i, 5) * Math.PI * 2, r = Math.sqrt(halton(i, 7)) * aperture, P = camera.projectionMatrix, home = camera.position.clone(), keepP = P.clone(), ox = Math.cos(a) * r, oy = Math.sin(a) * r, back = scene.background, plain = !back || back.isColor;
    camera.updateMatrixWorld(); const X = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), Y = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(X, ox).addScaledVector(Y, oy);
    P.elements[8] += -P.elements[0] * ox / focus + (halton(i, 2) - 0.5) * 2 / W; P.elements[9] += -P.elements[5] * oy / focus + (halton(i, 3) - 0.5) * 2 / H; camera.projectionMatrixInverse.copy(P).invert();
    const moved = findLamps().map((l) => { const p = l.position.clone(), d = p.clone().sub(l.target?.position ?? new THREE.Vector3()), k = d.length() * LIGHT_SIZE, u = new THREE.Vector3(0, 1, 0).cross(d).normalize(), v = d.clone().cross(u).normalize(), b = halton(i, 11) * Math.PI * 2, q = Math.sqrt(halton(i, 13)) * k; l.position.addScaledVector(u, Math.cos(b) * q).addScaledVector(v, Math.sin(b) * q); const s = l.shadow.radius; l.shadow.radius = Math.floor(s) + (i * 0.618034) % 1 * 0.99; return [l, p, s]; });
    renderer.shadowMap.needsUpdate = true; const oldClear = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha(); if (plain) scene.background = null; renderer.setClearColor(0, plain ? 0 : 1);
    renderer.setRenderTarget(raw); renderer.clear(); renderer.render(scene, camera);
    scene.background = back; renderer.setClearColor(oldClear, oldAlpha); camera.position.copy(home); P.copy(keepP); camera.projectionMatrixInverse.copy(P).invert(); camera.updateMatrixWorld(); for (const [l, p, s] of moved) { l.position.copy(p); l.shadow.radius = s; }
    const auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(sum); if (i === 0) { renderer.setClearColor(0, 0); renderer.clear(); renderer.setClearColor(oldClear, oldAlpha); }
    quad.material = add; add.uniforms.tRaw.value = raw.texture; add.uniforms.tDepth.value = raw.depthTexture; add.uniforms.uLens.value.set(camera.near, camera.far, aperture * keepP.elements[5] * H / 2, focus); add.uniforms.toneMappingExposure.value = renderer.toneMappingExposure; if (plain && back) add.uniforms.uBack.value.copy(back); renderer.render(stageQ, flat);
    renderer.autoClear = auto; renderer.setRenderTarget(null);
  }
  function present(n) { quad.material = show; show.uniforms.tSum.value = sum.texture; show.uniforms.uN.value = n; show.uniforms.uPx.value.set(1 / sum.width, 1 / sum.height); renderer.render(stageQ, flat); overlay(); }

  return {
    samples,
    resize(cssW, cssH) { w = Math.max(1, cssW); h = Math.max(1, cssH); camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); count = 0; },
    /** changed: false when only the camera moved, so shadows can be kept. */
    motion(now, changed = true) {
      const dt = now - last; last = now; count = 0;
      if (dt > 4 && dt < 250) { ema = ema ? ema * 0.9 + dt * 0.1 : dt; if (++since > 24) { const was = ratio; if (ema > 40) ratio *= 0.86; else if (ema < 21) ratio *= 1.1; ratio = clamp(ratio, floor, top); if (ratio !== was) since = 0; } } else { ema = 0; since = 0; }
      odd = !odd; const behind = ema > 20; // below 50 frames a second, redraw shadows every second frame
      canvasAt(ratio); if (changed && !(behind && odd)) renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); overlay();
    },
    get refined() { return count >= samples; },
    restart() { count = 0; },
    /** Adds one sample. The last moving frame stays on screen until enough samples exist to beat it. */
    refine(lens) {
      if (count >= samples) return; targets(Math.round(w * stillRatio), Math.round(h * stillRatio)); sample(count++, lens);
      if (count === 7 || count === 16 || count === samples) { canvasAt(stillRatio); present(count); }
    },
    /** Export path: a finished frame of any size on the canvas. The caller reads it back before the next frame, then calls resize. */
    still({ width, height, samples: n = samples, lens, eachSample }) {
      camera.aspect = width / height; camera.updateProjectionMatrix(); canvasAt(1); renderer.setSize(width, height, false); targets(width, height);
      for (let i = 0; i < n; i++) { const l = eachSample?.(i, n) ?? lens; sample(i, l); } present(n); count = 0;
    },
    get stats() { return { ratio: +ratio.toFixed(2), frame: +ema.toFixed(1), stillRatio, samples: count }; },
  };
}
