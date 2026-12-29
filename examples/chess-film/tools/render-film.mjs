#!/usr/bin/env node
// Render the film to a video file, frame by frame, through headless Chrome and FFmpeg.
//   node tools/render-film.mjs                                whole film to video/chess-film.mp4
//   node tools/render-film.mjs --from=20 --to=25 --out=/tmp/clip.mp4
//   --size=1920x1080  --fps=30  --crf=17       --samples=16   pictures averaged into one frame (soft shadows, lens blur, clean edges)
//   --shutter=0.5     motion blur, as a share of a frame. 0 turns it off
//   --quality=medium  detail level of the scene (high, medium, low)      --film=actions   or game
//   --pgn=game.pgn    a film of the game in this file, without sound. tools/audio/match-sound.mjs adds the sound
//   --chunk=5         seconds per piece of work    --fresh  ignore finished chunks    --keep  keep them after joining
//   --soft            software drawing
//   --anyway          render even if the page reports a problem, such as a piece shown as a stand-in
// Work is saved in short chunks next to the output file. Stop it at any time and run the same command again to go on.
// Chunks are only reused when the settings and all project files are unchanged.
// Needs google-chrome and ffmpeg on the machine, nothing else. One browser runs at a time, shared lock with tools/shot.mjs.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, mkdirSync, readFileSync, writeFileSync, openSync, closeSync, writeSync, existsSync, renameSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), opt = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([a-z]+)(?:=(.*))?$/); if (!m) { console.error(`unknown argument ${a}`); process.exit(2); } return [m[1], m[2] ?? true]; }));
const KNOWN = ['size', 'fps', 'crf', 'samples', 'shutter', 'quality', 'film', 'pgn', 'chunk', 'fresh', 'keep', 'soft', 'anyway', 'from', 'to', 'out']; for (const k of Object.keys(opt)) if (!KNOWN.includes(k)) { console.error(`unknown option --${k}`); process.exit(2); }
const [W, H] = (opt.size ?? '1920x1080').split('x').map(Number), num = (k, d) => { const v = +(opt[k] ?? d); if (!Number.isFinite(v)) { console.error(`--${k} needs a number`); process.exit(2); } return v; };
const fps = num('fps', 30), crf = num('crf', 17), samples = num('samples', 16), shutter = num('shutter', 0.5), chunk = Math.max(1, Math.round(num('chunk', 5) * fps)), quality = opt.quality ?? 'medium', film = opt.film ?? 'actions', pgn = opt.pgn ? readFileSync(resolve(opt.pgn), 'utf8') : null, out = resolve(opt.out ?? join(ROOT, 'video/chess-film.mp4'));
if (!(W > 0 && H > 0) || W % 2 || H % 2) { console.error('--size needs two even numbers, such as 1920x1080'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ` : '') + `${Math.floor(s % 3600 / 60)} min ${Math.round(s % 60)} s`;

// ---------- which finished chunks still belong to this film
const files = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const mark = createHash('sha256').update(JSON.stringify({ W, H, fps, crf, samples, shutter, quality, film, chunk, ...(pgn && { pgn }) })); for (const f of ['index.html', ...['src', 'assets', 'vendor'].flatMap(files)].sort()) mark.update(f).update(readFileSync(join(ROOT, f)));
const parts = join(dirname(out), `.parts-${mark.digest('hex').slice(0, 12)}`);

// ---------- one browser at a time
const LOCK = join(tmpdir(), 'mapmaker-shot.lock'); let locked = false;
for (let i = 0; !locked; i++) {
  try { const f = openSync(LOCK, 'wx'); writeSync(f, String(process.pid)); closeSync(f); locked = true; } catch (e) {
    if (e.code !== 'EEXIST') throw e; let pid = 0; try { pid = +readFileSync(LOCK, 'utf8'); } catch { continue; }
    if (pid) try { process.kill(pid, 0); } catch { rmSync(LOCK, { force: true }); continue; }
    if (!i) console.log(`waiting for another browser run (pid ${pid})`); await sleep(400);
  }
}

if (opt.fresh) rmSync(parts, { recursive: true, force: true }); mkdirSync(parts, { recursive: true });

// ---------- project files out, pixels in
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' }; let onFrame = null;
const server = createServer((q, r) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (q.method === 'POST' && path === '/__frame') { const b = []; q.on('data', (d) => b.push(d)); q.on('end', async () => { try { await onFrame(Buffer.concat(b)); r.writeHead(204).end(); } catch (e) { r.writeHead(500).end(String(e.message)); } }); return; }
  const f = resolve(ROOT, `.${path === '/' ? '/index.html' : path}`); if (!f.startsWith(ROOT + sep) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${server.address().port}`;

const dir = mkdtempSync(join(tmpdir(), 'film-')), gpu = opt.soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'];
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--mute-audio', '--hide-scrollbars', ...gpu, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
let coder = null, closed = false;
function close() { if (closed) return; closed = true; try { process.kill(-chrome.pid, 'SIGKILL'); } catch {} try { coder?.kill('SIGKILL'); } catch {} try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {} if (locked) rmSync(LOCK, { force: true }); server.close(); }
process.on('exit', close); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { console.log('\nstopped. Run the same command again to go on.'); close(); process.exit(130); });

let code = 0;
try {
  const ws = await new Promise((ok, no) => { let b = ''; chrome.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); chrome.on('error', no); chrome.on('exit', () => no(new Error('Chrome did not start: ' + b.slice(-300)))); setTimeout(() => no(new Error('Chrome start timed out')), 30000); });
  const s = new WebSocket(ws); await new Promise((r, j) => { s.onopen = r; s.onerror = j; }); let id = 0; const wait = new Map(), problems = new Set();
  s.onclose = () => { for (const [, no] of wait.values()) no(new Error('Chrome closed')); wait.clear(); };
  s.onmessage = (e) => { const m = JSON.parse(e.data), w = wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } else if (m.method === 'Runtime.exceptionThrown') problems.add(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.add(m.params.args.map((a) => a.value ?? a.description).join(' ')); };
  const send = (method, params = {}, sessionId) => new Promise((a, b) => { wait.set(++id, [a, b]); s.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId: S } = await send('Target.attachToTarget', { targetId, flatten: true }); await send('Page.enable', {}, S); await send('Runtime.enable', {}, S);
  await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 700, deviceScaleFactor: 1, mobile: false }, S); await send('Page.navigate', { url: `${base}/index.html?show=film&film=${film}&quality=${quality}` }, S);
  const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, S); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  for (const t0 = Date.now(); !(await js('!!(window.__READY && window.__film)').catch(() => false)); await sleep(250)) if (Date.now() - t0 > 180000) throw new Error(`the page did not get ready. ${[...problems].join(' | ')}`);
  if (pgn) await js(`__film.match(${JSON.stringify(pgn)})`); await js('__app.setPlaying(false)'); if (problems.size) { console.log('The page reported problems:'); for (const p of problems) console.log(`  ${p.slice(0, 300)}`); if (!opt.anyway) throw new Error('Fix these first, or add --anyway to render the film as it is.'); }
  await js(`window.__send = async (t) => { const px = await __film.capturePixels(t, { width: ${W}, height: ${H}, samples: ${samples}, shutter: ${shutter / fps} }); const r = await fetch('/__frame', { method: 'POST', body: px }); if (!r.ok) throw new Error(await r.text()); }`);

  // Frames keep the film's own numbering, so chunks are shared between a clip and the full render.
  const length = await js('__film.duration'), first = Math.max(0, Math.round(num('from', 0) * fps)), end = Math.min(Math.ceil(length * fps), Math.round(num('to', length) * fps)); if (end <= first) throw new Error('nothing to render in that range');
  const jobs = []; for (let a = first; a < end;) { const b = Math.min(end, (Math.floor(a / chunk) + 1) * chunk); jobs.push([a, b, join(parts, `${String(a).padStart(6, '0')}-${String(b).padStart(6, '0')}.mp4`)]); a = b; }
  const todo = jobs.filter(([, , f]) => !existsSync(f)), total = todo.reduce((n, [a, b]) => n + b - a, 0); console.log(`${end - first} frames, ${((end - first) / fps).toFixed(2)} s of a ${length.toFixed(2)} s film. ${jobs.length - todo.length} of ${jobs.length} chunks are already done.`);
  let done = 0; const t0 = Date.now();
  for (const [a, b, file] of todo) {
    const tmp = file.replace(/\.mp4$/, '.part.mp4'); let said = '';
    coder = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-threads', '2', tmp], { stdio: ['pipe', 'ignore', 'pipe'] });
    coder.stderr.on('data', (d) => { said += d; }); coder.stdin.on('error', () => {}); const over = new Promise((ok, no) => { coder.on('error', no); coder.on('exit', (c) => (c === 0 ? ok() : no(new Error(`FFmpeg stopped: ${said}`)))); }); over.catch(() => {});
    onFrame = (px) => { if (px.length !== W * H * 4) throw new Error(`frame has ${px.length} bytes, expected ${W * H * 4}`); return new Promise((ok, no) => coder.stdin.write(px, (e) => (e ? no(new Error(`FFmpeg stopped: ${said || e.message}`)) : ok()))); };
    for (let f = a; f < b; f++) { await js(`__send(${f / fps})`); done++; if (done % 10 === 0 || done === total) { const each = (Date.now() - t0) / done; process.stdout.write(`\r${done} of ${total} frames, ${(each / 1000).toFixed(2)} s each, ${clock((total - done) * each / 1000)} left     `); } }
    coder.stdin.end(); await over; renameSync(tmp, file);
  }
  if (total) console.log(`\ndrew ${total} frames in ${clock((Date.now() - t0) / 1000)}, ${((Date.now() - t0) / total / 1000).toFixed(3)} s each`);

  const list = join(parts, 'list.txt'); writeFileSync(list, jobs.map(([, , f]) => `file '${f.replaceAll("'", "'\\''")}'`).join('\n')); mkdirSync(dirname(out), { recursive: true });
  const j = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out], { encoding: 'utf8' }); if (j.status !== 0) throw new Error(`joining failed: ${j.stderr}`);
  if (!opt.keep) rmSync(parts, { recursive: true, force: true }); console.log(out); if (problems.size) for (const p of problems) console.log(`page problem: ${p.slice(0, 300)}`);
} catch (e) { code = 1; console.error(`\n${e.message}\nFinished chunks are kept in ${parts}`); }
close(); process.exit(code);
