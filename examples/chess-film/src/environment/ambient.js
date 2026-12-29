// Ambient light of a scene as a THREE.LightProbe: the scene is drawn into a small cube once and reduced to nine coefficients.
import * as THREE from 'three';

export function ambientProbe(renderer, scene, { size = 32, near = 0.5, far = 200 } = {}) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false }), cube = new THREE.CubeCamera(near, far, rt), keep = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping; cube.update(renderer, scene); renderer.toneMapping = keep;
  const px = new Uint16Array(size * size * 4), H = THREE.DataUtils.fromHalfFloat, sh = new THREE.SphericalHarmonics3(), basis = new Array(9), d = new THREE.Vector3(), centre = new THREE.Vector3(); let total = 0;
  cube.children.forEach((cam, face) => {
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, px, face); cam.updateMatrixWorld(); cam.getWorldPosition(centre);
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
      const u = (x + 0.5) / size * 2 - 1, v = (y + 0.5) / size * 2 - 1, l2 = 1 + u * u + v * v, w = 4 / (Math.sqrt(l2) * l2); total += w;
      d.set(u, v, 0.5).unproject(cam).sub(centre).normalize(); THREE.SphericalHarmonics3.getBasisAt(d, basis);
      for (let k = 0; k < 9; k++) { const c = sh.coefficients[k], b = basis[k] * w; c.x += H(px[i]) * b; c.y += H(px[i + 1]) * b; c.z += H(px[i + 2]) * b; }
    }
  });
  rt.dispose(); sh.scale(4 * Math.PI / total); return new THREE.LightProbe(sh);
}
