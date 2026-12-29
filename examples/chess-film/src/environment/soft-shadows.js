// A rotated disc filter for every material that uses PCFSoft, in place of the stock one.
// Samples further out are compared with a growing bias (a cone), so curved surfaces do not speckle.
// The disc has a fixed, small size. Wide, distance dependent softness comes from src/app/view.js, which averages
// stills over a lamp that moves a little for each sample. light.shadow.radius: whole part = blur radius in texels of a
// 2048 map, two decimals after that = rotation of the disc, which view.js changes per sample so the grain averages out.
import * as THREE from 'three';

export function softShadows({ taps = 9 } = {}) {
  const C = THREE.ShaderChunk, src = C.shadowmap_pars_fragment; if (src.includes('softDisc')) return;
  const a = src.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), b = src.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )'), fn = src.indexOf('float getShadow(');
  if (a < 0 || b < a || fn < 0) { console.warn('shadow chunk changed: keeping the stock filter'); return; }
  const body = `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
      float sR = max(floor(shadowRadius) / 2048.0, 1.3 / shadowMapSize.x), sN = 6.2831853 * fract(fract(shadowRadius) + 52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sS = 0.0;
      for (int i = 0; i < ${taps}; i ++) { vec2 sO = softDisc(i, ${taps}.0, sN) * sR; sS += texture2DCompare(shadowMap, shadowCoord.xy + sO, shadowCoord.z - length(sO) * 0.9); }
      shadow = sS / ${taps}.0;
    `;
  C.shadowmap_pars_fragment = `${src.slice(0, fn)}vec2 softDisc(int i, float n, float r) { float a = float(i) * 2.39996323 + r; return vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / n); }\n\t${src.slice(fn, a)}${body}${src.slice(b)}`;
}
