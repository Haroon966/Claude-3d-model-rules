// Lets Node resolve the bare 'three' import to the vendored copy, as the page's import map does.
import { registerHooks } from 'node:module';
const V = new URL('../../../vendor/three/', import.meta.url).href;
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: `${V}three.module.js`, format: 'module', shortCircuit: true } : s.startsWith('three/addons/') ? { url: V + s.slice(6), format: 'module', shortCircuit: true } : next(s, c)) });
