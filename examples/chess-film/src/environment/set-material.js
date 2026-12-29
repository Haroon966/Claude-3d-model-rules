// Turns a library material into one that understands the merged geometry from kit.js:
//   per-part grain rotation, offset and tint, and one of three light modes.
//   'baked'   all diffuse light comes from the light bake (vertex colours); only reflections are live. Cheap.
//   'table'   live lamp and window with shadows, times baked visibility, plus a baked bounce texture.
//   'dynamic' plain live lighting (the board).
// fine: a second, smaller layer of the same grain for woods seen from close by (tiles per unit). It fades out with distance.
import * as THREE from 'three';
import { material } from '../materials.js';

export const LIT_SCALE = 6; // irradiance stored as sqrt(E / LIT_SCALE) in 8 bits
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`shader anchor missing: ${a.slice(0, 60)}`); return s.replace(a, b); };
const ROT = 'vec3 grot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }\n';

export function setMaterial(name, { mode = 'baked', quality = 'high', table, atlas, atlasMix = 1, emissive = 0, fine = 0, ...over } = {}) {
  const m = material(name, { quality, tag: `set-${mode}-${name}-${fine}-${JSON.stringify(over)}`, ...over }), base = m.onBeforeCompile;
  m.defines = { ...m.defines, GRAIN: 1 };
  const u = { uGlow: { value: emissive }, uFlick: { value: 1 }, tAtlas: { value: atlas ?? null }, tVis: { value: table?.vis ?? null }, tLit: { value: table?.lit ?? null }, uTable: { value: table ? new THREE.Vector4(1 / table.size[0], 1 / table.size[1], 0.5, 0.5) : new THREE.Vector4() } };
  m.userData.set = u;
  m.onBeforeCompile = (s) => {
    base(s); Object.assign(s.uniforms, u);
    let v = s.vertexShader, f = s.fragmentShader;
    v = swap(v, 'varying vec3 vRp;', `attribute vec4 gRot; attribute vec3 gOff; attribute vec4 gTint; flat varying vec4 vGr; varying vec4 vGt;\n${mode === 'baked' ? 'attribute vec3 lit; varying vec3 vLit;\n' : ''}${mode === 'table' ? 'varying vec2 vTb;\n' : ''}${atlas ? 'attribute vec2 uv2x; varying vec2 vAt;\n' : ''}${ROT}varying vec3 vRp;`);
    v = swap(v, 'vRp = position; vRn = normal;', `vGr = gRot; vGt = vec4(gTint.rgb * 2.0, gTint.a); vRp = grot(gRot, position) + gOff; vRn = normal;${mode === 'baked' ? ' vLit = lit * lit * float(LIT_SCALE);' : ''}${mode === 'table' ? ' vTb = position.xz;' : ''}${atlas ? ' vAt = uv2x;' : ''}`).replace('float(LIT_SCALE)', LIT_SCALE.toFixed(1));
    if (atlas) v = v.replaceAll('uv2x', 'uv').replace('attribute vec2 uv;', ''); // three declares uv itself
    f = swap(f, 'varying vec3 vRp;', `flat varying vec4 vGr; varying vec4 vGt; uniform float uGlow; uniform float uFlick;\n${mode === 'baked' ? 'varying vec3 vLit;\n' : ''}${mode === 'table' ? 'varying vec2 vTb; uniform sampler2D tVis; uniform sampler2D tLit; uniform vec4 uTable;\n' : ''}${atlas ? 'varying vec2 vAt; uniform sampler2D tAtlas;\n' : ''}${ROT}varying vec3 vRp;`);
    f = swap(f, 'rP = SW(vRp) + uSeed, rN = SW(rRn);', 'rP = vRp + uSeed, rN = grot(vGr, rRn);');
    f = swap(f, 'vec3 rO = SW(rDn) ;', 'vec3 rO = grot(vec4(-vGr.xyz, vGr.w), rDn);');
    if (fine) f = swap(f, 'rDn *= 2.0 * uDetail.y;', `rDn *= 2.0 * uDetail.y;
{ // pores and fibres, on the two long-grain planes only
  bool rS = rW.x > rW.z; vec4 rF = texture2D(tDetail, (rS ? rP.zy : rP.xy) * vec2(${fine.toFixed(2)}, ${(fine * 0.62).toFixed(2)}) + 0.19); float rL = 1.0 - rW.y; vec2 rG = (rF.xy - 0.5) * uDetail.y * 1.6 * rL;
  rDn += rS ? vec3(0.0, rG.y, rG.x) : vec3(rG.x, rG.y, 0.0); rD.b += (rF.b - 0.5) * 0.6 * rL; diffuseColor.rgb *= 1.0 + (rF.a - 0.52) * 0.75 * rL;
}`);
    f = swap(f, 'float rCav = vBk.g', `diffuseColor.rgb *= vGt.rgb;\n${atlas ? `if (vAt.x > -0.5) diffuseColor.rgb *= mix(vec3(1.0), texture2D(tAtlas, vAt).rgb * 1.12, ${atlasMix.toFixed(2)});\n` : ''}float rCav = vBk.g`);
    f = swap(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGt.a * uGlow * uFlick;');
    if (mode !== 'dynamic') {
      let L = THREE.ShaderChunk.lights_fragment_begin.replaceAll('defined( USE_LIGHT_PROBES )', '0'), M = THREE.ShaderChunk.lights_fragment_maps;
      if (mode === 'baked') { const a = L.indexOf('#if ( NUM_POINT_LIGHTS > 0 )'), b = L.indexOf('#if defined( RE_IndirectDiffuse )'); if (a < 0 || b < a) throw new Error('light chunk changed'); L = L.slice(0, a) + L.slice(b); L = swap(L, 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = vLit;'); }
      else {
        L = swap(L, 'getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight ); directLight.color *= tbVis.r;');
        L = swap(L, 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= tbVis.g * 2.0;');
        L = swap(L, 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', `vec3 irradiance = tbLit * tbLit * ${LIT_SCALE.toFixed(1)};`);
        L = `vec2 tbUv = vTb * uTable.xy + uTable.zw; vec3 tbVis = texture2D(tVis, tbUv).rgb, tbLit = texture2D(tLit, tbUv).rgb;\n${L}`;
      }
      M = swap(M, 'iblIrradiance += getIBLIrradiance( geometryNormal );', ''); // the bake already holds the room's light
      // Reflections were captured at the board. Hold them back where the bake says it is dark.
      M += `\n#if defined( RE_IndirectSpecular )\nfloat rSeen = clamp(dot(irradiance, vec3(0.3, 0.5, 0.2)) * ${mode === 'table' ? '3.0' : '1.6'}, 0.0, 1.0); radiance = radiance * rSeen${mode === 'baked' ? ' + vLit * 0.045' : ''};\n#ifdef USE_CLEARCOAT\nclearcoatRadiance *= rSeen;\n#endif\n#endif`;
      f = swap(f, '#include <lights_fragment_begin>', L); f = swap(f, '#include <lights_fragment_maps>', M);
    }
    s.vertexShader = v; s.fragmentShader = f; m.userData.shader = s;
  };
  m.customProgramCacheKey = () => `set-${mode}-${atlas ? `a${atlasMix}` : ''}-${fine}-4`;
  return m;
}
