// Lets Node find the project's own copy of Three.js, as the import map in index.html does for the browser. Import it first.
import { registerHooks } from 'node:module';
const HOME = new URL('../../vendor/three/', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => next(name === 'three' ? `${HOME}three.module.js` : name.startsWith('three/addons/') ? `${HOME}addons/${name.slice(13)}` : name, context) });
