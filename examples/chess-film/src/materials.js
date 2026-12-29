// Named PBR library for both courts, the board and the set.
// Works on any geometry without UVs: detail is triplanar in the mesh's own space, so it never swims when
// a pivot moves. Sculpted meshes also carry baked occlusion, cavity, paint and edge wear ('bake' attribute).
import * as THREE from 'three';
import { detailTexture } from './lib/detail-textures.js';
import { QUALITY } from './constants.js';

// color / color2: base and grain colour. rough, metal. detail: texture kind. scale: tiles per unit.
// bump, roughVar, toneVar: strength of the detail. rings: growth rings per unit (woods). ringMix: their contrast.
// paint*: second finish shown where a bake's paint mask is 1. cavity: colour gathered in recesses. edge: colour of worn edges.
// spec: scales reflections, 1 by default (the board uses less, so window glare does not wash out its dark squares).
// coat / coatRough: clear lacquer or glaze. sheen: cloth. Coat and sheen are dropped on medium and low quality.
export const MATERIALS = {
  // Hearth Court
  maple: { color: 0xd9a565, color2: 0x99602b, rough: 0.5, detail: 'woodFine', scale: 2.4, bump: 0.5, roughVar: 0.3, toneVar: 0.2, rings: 15, ringMix: 0.42, coat: 0.3, coatRough: 0.32, cavity: 0x6b3a17, cavityMix: 0.6, edge: 0xf2d5a4, edgeMix: 0.35, paint: 0x7d1512, paintRough: 0.3 },
  boxwood: { color: 0xe9c592, color2: 0xc4915a, rough: 0.52, detail: 'woodFine', scale: 3.2, bump: 0.28, roughVar: 0.22, toneVar: 0.12, rings: 20, ringMix: 0.2, coat: 0.22, coatRough: 0.36, cavity: 0x7a4422, cavityMix: 0.55, edge: 0xf6dfb8, edgeMix: 0.25, paint: 0x3a2113, paintRough: 0.45 },
  pearwood: { color: 0xa9653a, color2: 0x6f371b, rough: 0.5, detail: 'woodFine', scale: 2.6, bump: 0.5, roughVar: 0.3, toneVar: 0.22, rings: 17, ringMix: 0.4, coat: 0.3, coatRough: 0.3, cavity: 0x2e1409, cavityMix: 0.6, edge: 0xd29a68, edgeMix: 0.35, paint: 0x7d1512, paintRough: 0.3 },
  brass: { color: 0xd3a04c, rough: 0.27, metal: 1, detail: 'metal', scale: 1.8, bump: 0.35, roughVar: 0.26, toneVar: 0.14, cavity: 0x3d2410, cavityMix: 0.85, edge: 0xf6d795, edgeMix: 0.5, paint: 0x8a1614, paintRough: 0.18 },
  bronze: { color: 0x8a5c30, rough: 0.42, metal: 1, detail: 'hammered', scale: 2.6, bump: 0.35, roughVar: 0.26, toneVar: 0.2, cavity: 0x21130a, cavityMix: 0.85, edge: 0xd69f5f, edgeMix: 0.65 },
  enamelRed: { color: 0x66090c, rough: 0.2, detail: 'enamel', scale: 1.6, bump: 0.4, roughVar: 0.14, toneVar: 0.14, coat: 1, coatRough: 0.07, cavity: 0x2a0305, cavityMix: 0.6, edge: 0xb5342a, edgeMix: 0.2, paint: 0xd3a04c, paintRough: 0.27, paintMetal: 1 },
  leatherRed: { color: 0x7b3a1f, rough: 0.6, detail: 'leather', scale: 2.4, bump: 0.8, roughVar: 0.32, toneVar: 0.32, cavity: 0x22100a, cavityMix: 0.6, edge: 0xb8794c, edgeMix: 0.55, paint: 0xd3a04c, paintRough: 0.3, paintMetal: 1 },
  clothRed: { color: 0x6b1514, rough: 0.88, detail: 'cloth', scale: 5, bump: 0.45, roughVar: 0.12, toneVar: 0.35, sheen: 0xd6705c, cavity: 0x260607, cavityMix: 0.5, paint: 0xd3a04c, paintRough: 0.36, paintMetal: 1 },
  limestone: { color: 0xcbb591, rough: 0.8, detail: 'stone', scale: 1.7, bump: 0.8, roughVar: 0.25, toneVar: 0.36, cavity: 0x5a4229, cavityMix: 0.6, edge: 0xecdcbf, edgeMix: 0.45, paint: 0x7d1512, paintRough: 0.4 },
  ruby: { color: 0x5e020c, rough: 0.07, detail: 'enamel', scale: 1.2, bump: 0.08, roughVar: 0.05, toneVar: 0.1, coat: 1, coatRough: 0.03 },
  // Tide Court
  bogOak: { color: 0x33271f, color2: 0x0f0b09, rough: 0.46, detail: 'woodOpen', scale: 2.2, bump: 0.55, roughVar: 0.3, toneVar: 0.3, rings: 14, ringMix: 0.6, coat: 0.38, coatRough: 0.28, cavity: 0x070605, cavityMix: 0.6, edge: 0x8a7360, edgeMix: 0.42, paint: 0x0d5a60, paintRough: 0.28 },
  smokedWalnut: { color: 0x7d5a42, color2: 0x432c1e, rough: 0.5, detail: 'woodFine', scale: 3, bump: 0.35, roughVar: 0.24, toneVar: 0.16, rings: 20, ringMix: 0.3, coat: 0.25, coatRough: 0.33, cavity: 0x1b110b, cavityMix: 0.6, edge: 0xb09078, edgeMix: 0.3, paint: 0x100c0a, paintRough: 0.4 },
  driftwood: { color: 0x6d6a64, color2: 0x383733, rough: 0.6, detail: 'woodOpen', scale: 2.4, bump: 0.6, roughVar: 0.26, toneVar: 0.3, rings: 15, ringMix: 0.45, cavity: 0x141413, cavityMix: 0.6, edge: 0xa9a59b, edgeMix: 0.4, paint: 0x0d5a60, paintRough: 0.28 },
  silver: { color: 0xc9cdd0, rough: 0.25, metal: 1, detail: 'metal', scale: 1.8, bump: 0.35, roughVar: 0.26, toneVar: 0.12, cavity: 0x17191c, cavityMix: 0.88, edge: 0xffffff, edgeMix: 0.45, paint: 0x0b6066, paintRough: 0.18 },
  blackSteel: { color: 0x4a5057, rough: 0.4, metal: 1, detail: 'hammered', scale: 2.6, bump: 0.3, roughVar: 0.26, toneVar: 0.22, cavity: 0x0a0b0c, cavityMix: 0.85, edge: 0xaeb6bd, edgeMix: 0.65 },
  enamelTeal: { color: 0x053e46, rough: 0.2, detail: 'enamel', scale: 1.6, bump: 0.4, roughVar: 0.14, toneVar: 0.14, coat: 1, coatRough: 0.07, cavity: 0x02181b, cavityMix: 0.6, edge: 0x3a9396, edgeMix: 0.2, paint: 0xc9cdd0, paintRough: 0.25, paintMetal: 1 },
  leatherDark: { color: 0x342c29, rough: 0.56, detail: 'leather', scale: 2.4, bump: 0.8, roughVar: 0.32, toneVar: 0.32, cavity: 0x0c0a09, cavityMix: 0.6, edge: 0x7c6a5f, edgeMix: 0.5, paint: 0xc9cdd0, paintRough: 0.3, paintMetal: 1 },
  clothTeal: { color: 0x10413f, rough: 0.88, detail: 'cloth', scale: 5, bump: 0.45, roughVar: 0.12, toneVar: 0.35, sheen: 0x5fb3a8, cavity: 0x04171a, cavityMix: 0.5, paint: 0xc9cdd0, paintRough: 0.34, paintMetal: 1 },
  slate: { color: 0x4d5a62, color2: 0x54463a, strata: 0.42, rough: 0.7, detail: 'stone', scale: 2.6, bump: 1.1, roughVar: 0.28, toneVar: 0.36, cavity: 0x14181a, cavityMix: 0.65, edge: 0x99a4a8, edgeMix: 0.45, paint: 0x0d5a60, paintRough: 0.4 },
  aquamarine: { color: 0x075764, rough: 0.07, detail: 'enamel', scale: 1.2, bump: 0.08, roughVar: 0.05, toneVar: 0.1, coat: 1, coatRough: 0.03 },
  // Shared small parts
  eyeDark: { color: 0x120b08, rough: 0.12, detail: 'enamel', scale: 1, bump: 0.05, roughVar: 0.05, toneVar: 0.1, coat: 1, coatRough: 0.04 },
  bone: { color: 0xe4d8bf, rough: 0.4, detail: 'enamel', scale: 2, bump: 0.3, roughVar: 0.2, toneVar: 0.12, cavity: 0x7a5d3c, cavityMix: 0.5, paint: 0x160d09, paintRough: 0.12 },
  // Board
  boardLight: { color: 0xd5a86f, color2: 0xa87540, rough: 0.42, detail: 'woodFine', scale: 0.9, bump: 0.35, roughVar: 0.28, toneVar: 0.2, rings: 9, ringMix: 0.4, coat: 0.45, coatRough: 0.22, edge: 0xefcf9e, edgeMix: 0.2 },
  boardDark: { color: 0x553020, color2: 0x28140c, rough: 0.4, detail: 'woodOpen', scale: 0.9, bump: 0.35, roughVar: 0.28, toneVar: 0.28, rings: 9, ringMix: 0.55, coat: 0.45, coatRough: 0.22, edge: 0x8f5d40, edgeMix: 0.2 },
  boardFrame: { color: 0x3d2318, color2: 0x1b0d08, rough: 0.42, detail: 'woodOpen', scale: 0.7, bump: 0.45, roughVar: 0.3, toneVar: 0.3, rings: 7, ringMix: 0.55, coat: 0.4, coatRough: 0.25, cavity: 0x080403, cavityMix: 0.5, edge: 0x8a5a3c, edgeMix: 0.45 },
  felt: { color: 0x23382c, rough: 0.96, detail: 'cloth', scale: 1.4, bump: 0.4, roughVar: 0.05, toneVar: 0.3, sheen: 0x5f8a70 },
  // Workshop
  oakTable: { color: 0x7a4e2c, color2: 0x432613, rough: 0.55, detail: 'woodOpen', scale: 0.32, bump: 0.9, roughVar: 0.4, toneVar: 0.4, rings: 2.6, ringMix: 0.55, coat: 0.15, coatRough: 0.35, cavity: 0x140a05, cavityMix: 0.6, edge: 0xa87c52, edgeMix: 0.4 },
  darkTimber: { color: 0x4a3021, color2: 0x25160e, rough: 0.66, detail: 'woodOpen', scale: 0.3, bump: 0.8, roughVar: 0.3, toneVar: 0.35, rings: 2.2, ringMix: 0.5, cavity: 0x0c0705, cavityMix: 0.6, edge: 0x7d583e, edgeMix: 0.35 },
  parchment: { color: 0xcfb081, rough: 0.82, detail: 'paper', scale: 0.55, bump: 0.45, roughVar: 0.2, toneVar: 0.42, cavity: 0x6b4a28, cavityMix: 0.4, paint: 0x3b2a1a, paintRough: 0.8 },
  pageEdges: { color: 0xbf9f70, rough: 0.9, detail: 'woodFine', scale: 1.2, bump: 1, roughVar: 0.1, toneVar: 0.5 },
  bookRed: { color: 0x5d1f1a, rough: 0.6, detail: 'leather', scale: 0.9, bump: 0.7, roughVar: 0.35, toneVar: 0.4, cavity: 0x1a0706, cavityMix: 0.5, edge: 0x9a5c42, edgeMix: 0.5, paint: 0xb88a3f, paintRough: 0.35, paintMetal: 1 },
  bookGreen: { color: 0x2b3f30, rough: 0.6, detail: 'leather', scale: 0.9, bump: 0.7, roughVar: 0.35, toneVar: 0.4, cavity: 0x0b120d, cavityMix: 0.5, edge: 0x6f8064, edgeMix: 0.5, paint: 0xb88a3f, paintRough: 0.35, paintMetal: 1 },
  bookBlue: { color: 0x25384c, rough: 0.6, detail: 'leather', scale: 0.9, bump: 0.7, roughVar: 0.35, toneVar: 0.4, cavity: 0x0a1016, cavityMix: 0.5, edge: 0x657c90, edgeMix: 0.5, paint: 0xb88a3f, paintRough: 0.35, paintMetal: 1 },
  brassAged: { color: 0xb08440, rough: 0.36, metal: 1, detail: 'metal', scale: 0.7, bump: 0.45, roughVar: 0.4, toneVar: 0.3, cavity: 0x2c1c0d, cavityMix: 0.85, edge: 0xe8c47e, edgeMix: 0.5 },
  iron: { color: 0x44474a, rough: 0.55, metal: 1, detail: 'hammered', scale: 1.9, bump: 0.4, roughVar: 0.35, toneVar: 0.3, cavity: 0x120d0a, cavityMix: 0.7, edge: 0x92979b, edgeMix: 0.5 },
  plaster: { color: 0x8d7c66, rough: 0.94, detail: 'stone', scale: 0.18, bump: 0.55, roughVar: 0.1, toneVar: 0.35 },
  wax: { color: 0xdcc59a, rough: 0.46, detail: 'enamel', scale: 1.2, bump: 0.5, roughVar: 0.15, toneVar: 0.12, coat: 0.25, coatRough: 0.4 },
  porcelain: { color: 0xd8dad6, rough: 0.22, detail: 'enamel', scale: 0.8, bump: 0.3, roughVar: 0.12, toneVar: 0.08, coat: 0.8, coatRough: 0.08, paint: 0x1e3c66, paintRough: 0.2 },
  rope: { color: 0x9c7b4d, rough: 0.92, detail: 'cloth', scale: 1.6, bump: 1, roughVar: 0.1, toneVar: 0.45, cavity: 0x3b2912, cavityMix: 0.6 },
  glass: { glass: true, color: 0xeaf2f0, rough: 0.05, opacity: 0.22, detail: 'enamel', scale: 0.5, bump: 0.12, roughVar: 0.06, toneVar: 0, coat: 0 },
};

// Role names used by bakes and piece modules. The same bake recipe can serve both courts.
export const ROLES = {
  hearth: { body: 'maple', face: 'boxwood', hair: 'pearwood', trim: 'pearwood', metal: 'brass', metalDark: 'bronze', enamel: 'enamelRed', leather: 'leatherRed', cloth: 'clothRed', stone: 'limestone', gem: 'ruby', eye: 'eyeDark', bone: 'bone', felt: 'felt' },
  tide: { body: 'bogOak', face: 'smokedWalnut', hair: 'driftwood', trim: 'driftwood', metal: 'silver', metalDark: 'blackSteel', enamel: 'enamelTeal', leather: 'leatherDark', cloth: 'clothTeal', stone: 'slate', gem: 'aquamarine', eye: 'eyeDark', bone: 'bone', felt: 'felt' },
};

// A scene with a light probe gets its ambient light from the probe (nine numbers) instead of a lookup in the reflection map.
{ const C = THREE.ShaderChunk, line = 'iblIrradiance += getIBLIrradiance( geometryNormal );'; if (!C.lights_fragment_maps.includes('ifndef USE_LIGHT_PROBES')) C.lights_fragment_maps = C.lights_fragment_maps.replace(line, `\n#ifndef USE_LIGHT_PROBES\n${line}\n#endif\n`); }

const VERT_PARS = /* glsl */`
attribute vec4 bake;
varying vec3 vRp; varying vec3 vRn; varying vec4 vBk;
#ifdef USE_INSTANCING
varying mat3 vNM;
#endif
`;
const VERT = /* glsl */`
vRp = position; vRn = normal; vBk = bake;
#ifdef USE_INSTANCING
vNM = normalMatrix * mat3(instanceMatrix);
#endif
`;
const FRAG_PARS = /* glsl */`
varying vec3 vRp; varying vec3 vRn; varying vec4 vBk;
#ifdef USE_INSTANCING
varying mat3 vNM;
#else
uniform mat3 normalMatrix;
#endif
uniform sampler2D tDetail;
uniform vec4 uDetail;   // tiles per unit, bump, roughness variation, tone variation
uniform vec3 uSeed;
uniform vec3 uColor2; uniform vec2 uRing;
uniform vec3 uPaint; uniform vec2 uPaintRM;
uniform vec4 uCavity; uniform vec4 uEdge; uniform vec2 uOcc; // occlusion strength, reflection scale
#if GRAIN == 0
#define SW(v) (v).yxz
#elif GRAIN == 2
#define SW(v) (v).xzy
#else
#define SW(v) (v)
#endif
`;
const FRAG_COLOR = /* glsl */`
vec3 rRn = normalize(vRn), rP = SW(vRp) + uSeed, rN = SW(rRn);
vec3 rW = abs(rN); rW *= rW; rW *= rW; rW /= rW.x + rW.y + rW.z;
vec4 rTx = texture2D(tDetail, rP.zy * uDetail.x), rTy = texture2D(tDetail, rP.xz * uDetail.x + 0.37), rTz = texture2D(tDetail, rP.xy * uDetail.x + 0.71);
#ifdef WOOD
rTy = mix(vec4(0.5), rTy, 0.35); // end grain is calmer than long grain
#endif
vec4 rD = rTx * rW.x + rTy * rW.y + rTz * rW.z;
vec3 rDn = vec3(0.0, rTx.y - 0.5, rTx.x - 0.5) * rW.x + vec3(rTy.x - 0.5, 0.0, rTy.y - 0.5) * rW.y + vec3(rTz.x - 0.5, rTz.y - 0.5, 0.0) * rW.z;
rDn *= 2.0 * uDetail.y;
#ifdef WOOD
{
  float rK = clamp(uRing.x / 15.0, 0.08, 1.3); vec3 rQ = rP * rK; // big timbers get long, slow grain
  vec2 rA = rP.xz + (vec2(0.31, 0.47) + 0.035 * vec2(sin(rQ.y * 2.3 + rQ.x * 3.0), sin(rQ.y * 1.7 + 1.9 + rQ.z * 3.0))) / rK;
  float rR = length(rA) * uRing.x + (rD.a - 0.5) * 0.5 + 0.35 * sin(rQ.y * 2.2 + atan(rA.y, rA.x) * 3.0);
  float rF = fract(rR), rBand = smoothstep(0.1, 0.88, rF) * (1.0 - smoothstep(0.9, 1.0, rF));
  float rFade = 1.0 - smoothstep(0.35, 1.1, length(rA) > 0.02 ? fwidth(length(rA) * uRing.x) : 1.0);
  float rYear = 0.5 + 0.5 * sin(floor(rR) * 12.9898);
  diffuseColor.rgb = mix(diffuseColor.rgb, uColor2, mix(0.4, rBand * (0.65 + 0.35 * rYear), rFade) * uRing.y);
}
#endif
#ifdef STRATA
{ // split stone: thin tilted beds, some rusty, some pale, with chalky wear between them
  float rH = rP.y * 17.0 + rP.x * 5.0 + rP.z * 3.0 + (rD.a - 0.5) * 2.4, rBed = fract(rH), rId = fract(sin(floor(rH) * 12.9898) * 43.7585);
  float rThin = 1.0 - smoothstep(0.3, 0.9, fwidth(rH)), rSplit = smoothstep(0.0, 0.1, rBed) * smoothstep(1.0, 0.86, rBed);
  float rBlot = smoothstep(0.42, 0.72, texture2D(tDetail, rP.xy * 0.31 + rP.zz * 0.23).a);
  diffuseColor.rgb *= mix(1.0, (0.74 + 0.5 * rId) * mix(0.72, 1.0, rSplit), rThin);
  diffuseColor.rgb = mix(diffuseColor.rgb, uColor2, uRing.y * max(rBlot, step(0.8, rId) * 0.7 * rThin));
}
#endif
diffuseColor.rgb *= 1.0 + (rD.a - 0.5) * 2.0 * uDetail.w;
float rCav = vBk.g, rCon = 1.0 - vBk.a, rPm = smoothstep(0.4, 0.6, vBk.b);
diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, rPm);
diffuseColor.rgb = mix(diffuseColor.rgb, uEdge.rgb, rCon * uEdge.a * smoothstep(0.25, 0.65, rD.b) * (1.0 - rPm));
float rGrime = clamp(rCav * 0.8 + vBk.r * vBk.r * 0.5, 0.0, 1.0) * uCavity.a;
diffuseColor.rgb = mix(diffuseColor.rgb, uCavity.rgb, rGrime);
`;
const FRAG_ROUGH = /* glsl */`
roughnessFactor = mix(roughnessFactor, uPaintRM.x, rPm);
roughnessFactor = clamp(roughnessFactor + (rD.b - 0.5) * uDetail.z + rGrime * 0.3 - rCon * 0.08, 0.035, 1.0);
`;
const FRAG_METAL = /* glsl */`
metalnessFactor = mix(metalnessFactor, uPaintRM.y, rPm) * (1.0 - rGrime * 0.55);
`;
const FRAG_NORMAL = /* glsl */`
{
  vec3 rO = SW(rDn) ; rO -= rRn * dot(rRn, rO);
  #ifdef USE_INSTANCING
  normal = normalize(normal + vNM * rO * faceDirection);
  #else
  normal = normalize(normal + normalMatrix * rO * faceDirection);
  #endif
}
`;
const FRAG_AO = /* glsl */`
{
  float rAo = 1.0 - vBk.r * uOcc.x;
  reflectedLight.indirectDiffuse *= rAo;
  reflectedLight.directDiffuse *= mix(1.0, rAo, 0.35);
  float rNv = saturate(dot(geometryNormal, geometryViewDir));
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(rNv, rAo, material.roughness) * uOcc.y; reflectedLight.directSpecular *= uOcc.y;
  #ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= rAo;
  #endif
}
`;

const cache = new Map();
/**
 * material('brass', { quality: 'high', seed: 0, grain: 'y', ...overrides }) -> shared, cached material.
 * grain: axis the wood fibres follow. seed shifts the grain so two pieces do not match (use a small range, 0..3).
 * Any MATERIALS field can be overridden. The result is shared, so never change it. For a private copy
 * pass a tag: material('maple', { tag: 'ghost', opacity: 0.4 }).
 */
export function material(name, opts = {}) {
  const key = name + JSON.stringify(opts); if (cache.has(key)) return cache.get(key);
  const def = MATERIALS[name]; if (!def) throw new Error(`unknown material "${name}"`);
  const { quality = 'high', seed = 0, grain = 'y', side = THREE.FrontSide, tag, ...over } = opts, d = { rough: 0.5, metal: 0, bump: 0.5, roughVar: 0.2, toneVar: 0.2, scale: 1, cavityMix: 0.45, edgeMix: 0, occ: 0.92, spec: 1, opacity: 1, ...def, ...over };
  const Q = QUALITY[quality], rich = Q.layered && (d.coat || d.sheen || d.glass), m = rich ? new THREE.MeshPhysicalMaterial() : new THREE.MeshStandardMaterial(), C = (h, a) => { const c = new THREE.Color(h); return a === undefined ? c : new THREE.Vector4(c.r, c.g, c.b, a); };
  m.name = name; m.color.set(d.color); m.roughness = !rich && d.coat > 0.6 ? d.rough * 0.75 : d.rough; m.metalness = d.metal; m.side = side;
  if (d.emissive) { m.emissive.set(d.emissive); m.emissiveIntensity = d.emissiveIntensity ?? 1; }
  if (d.opacity < 1) { m.transparent = true; m.opacity = d.opacity; if (d.glass) m.depthWrite = false; }
  if (rich) { if (d.coat) { m.clearcoat = d.coat; m.clearcoatRoughness = d.coatRough; } if (d.sheen) { m.sheen = 0.3; m.sheenColor.set(d.sheen); m.sheenRoughness = 0.55; } if (d.glass) { m.specularIntensity = 1; m.ior = 1.5; } }
  const u = {
    tDetail: { value: detailTexture(d.detail, Q.texture) }, uDetail: { value: new THREE.Vector4(d.scale, d.bump, d.roughVar, d.toneVar) },
    uSeed: { value: new THREE.Vector3(seed * 0.137, seed * 1.713, seed * 0.219) }, uColor2: { value: C(d.color2 ?? d.color) }, uRing: { value: new THREE.Vector2(d.rings ?? 0, d.strata ?? d.ringMix ?? 0) },
    uPaint: { value: C(d.paint ?? d.color) }, uPaintRM: { value: new THREE.Vector2(d.paintRough ?? d.rough, d.paintMetal ?? 0) }, uCavity: { value: C(d.cavity ?? 0x120c08, d.cavityMix) }, uEdge: { value: C(d.edge ?? d.color, d.edgeMix) }, uOcc: { value: new THREE.Vector2(d.occ, d.spec) },
  };
  m.defines = { ...m.defines, GRAIN: { x: 0, y: 1, z: 2 }[grain] }; if (d.rings) m.defines.WOOD = ''; if (d.strata) m.defines.STRATA = '';
  m.userData.uniforms = u; m.userData.def = d;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`).replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${FRAG_ROUGH}`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${FRAG_METAL}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`).replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${FRAG_AO}`);
  };
  m.customProgramCacheKey = () => 'mapmaker-1';
  cache.set(key, m); return m;
}

/** Role lookup for one court: courtMaterials('tide', { quality, variant }).get('metal'). */
export function courtMaterials(court, { quality = 'high', variant = 0 } = {}) {
  const roles = ROLES[court]; if (!roles) throw new Error(`unknown court "${court}"`);
  const get = (role, over = {}) => material(roles[role] ?? role, { quality, seed: variant % 4, ...over });
  return { court, get, name: (role) => roles[role] ?? role };
}
export function disposeMaterials() { for (const m of cache.values()) m.dispose(); cache.clear(); }
