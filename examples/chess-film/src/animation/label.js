// Film titles and fades, drawn into the picture itself so that an exported frame carries them too.
import * as THREE from 'three';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';

/** draw({ title, line, amount, size: share of the usual letters }, black) paints over whatever is on the renderer's current target. */
export function createLabel(renderer) {
  const paper = document.createElement('canvas'), pen = paper.getContext('2d'), size = new THREE.Vector2(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene();
  const off = { depthTest: false, depthWrite: false, toneMapped: false, transparent: true, fog: false }, text = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ ...off, premultipliedAlpha: true })), dark = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ ...off, color: 0 }));
  text.frustumCulled = dark.frustumCulled = false; dark.renderOrder = 1; scene.add(text, dark); let written = '';

  function write(title, line, w, h, part = 1) {
    const key = [title, line, w, h, part].join('|'); if (key === written) return; written = key;
    const unit = Math.min(h, w * 0.86) / 100, big = 7.4 * unit * part, small = 5.8 * unit * part, edge = 5.5 * unit, foot = h - edge; paper.width = w; paper.height = h;
    const shade = pen.createLinearGradient(0, h - 27 * unit * part, 0, h); shade.addColorStop(0, 'rgba(12,9,7,0)'); shade.addColorStop(1, 'rgba(12,9,7,0.72)'); pen.fillStyle = shade; pen.fillRect(0, h - 27 * unit * part, w, 27 * unit * part);
    pen.textBaseline = 'alphabetic'; pen.shadowColor = 'rgba(12,9,7,0.85)'; pen.shadowBlur = 1.4 * unit; pen.fillStyle = '#f3ede2';
    pen.font = `600 ${big}px ${FONT}`; if (line) { pen.fillText(title, edge, foot - small * 1.35); pen.font = `500 ${small}px ${FONT}`; pen.fillStyle = '#e8bf74'; pen.fillText(line, edge, foot); } else pen.fillText(title, edge, foot);
    text.material.map?.dispose(); const map = new THREE.CanvasTexture(paper); map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter; text.material.map = map; text.material.needsUpdate = true;
  }
  return {
    draw(label, black = 0) {
      const on = label && (label.title || label.line) && label.amount > 0.002; if (!on && black <= 0.002) return;
      renderer.getDrawingBufferSize(size); if (on) write(label.title, label.line, size.x, size.y, label.size);
      text.visible = !!on; text.material.opacity = label?.amount ?? 0; dark.visible = black > 0.002; dark.material.opacity = black;
      const auto = renderer.autoClear; renderer.autoClear = false; renderer.render(scene, flat); renderer.autoClear = auto;
    },
  };
}
