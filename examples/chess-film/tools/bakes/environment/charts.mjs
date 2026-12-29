#!/usr/bin/env node
// Renders charts.html in headless Chrome through tools/shot.mjs and saves assets/environment/charts.webp and world.webp.
import { execFileSync } from 'node:child_process'; import { writeFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const root = new URL('../../../', import.meta.url).pathname, tmp = join(tmpdir(), `charts-${process.pid}.png`);
const out = execFileSync('node', ['tools/shot.mjs', 'tools/bakes/environment/charts.html', tmp, '--size=1040x1560', '--eval=window.__out'], { cwd: root, maxBuffer: 5e7 }).toString(); if (process.argv[2]) execFileSync('cp', [tmp, process.argv[2]]); rmSync(tmp, { force: true });
JSON.parse(out.match(/eval: (\[.*\])/)[1]).forEach((u, k) => { const f = `assets/environment/${['charts', 'world'][k]}.webp`, b = Buffer.from(u.split(',')[1], 'base64'); writeFileSync(join(root, f), b); console.log(f, b.length); });
