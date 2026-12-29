// Rebuilds every skybox image in order. Seeded: the same code gives the same files. Needs ffmpeg with libwebp for the last write.
//   node tools/bakes/skybox/bake.mjs            sky table, clouds (minutes), harbour (a minute or two)
//   node tools/bakes/skybox/bake.mjs --jobs=2   fewer processes
import { spawnSync } from 'node:child_process';
for (const step of ['sky', 'clouds', 'land']) { console.log(step); const r = spawnSync(process.execPath, [new URL(`./${step}.mjs`, import.meta.url).pathname, ...process.argv.slice(2)], { stdio: 'inherit' }); if (r.status) process.exit(r.status); }
