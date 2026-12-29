#!/usr/bin/env node
// Screenshot pages of this project with headless Chrome and print console errors.
//   node tools/shot.mjs <url or path> <out.png> [<url> <out.png> ...] [options]
//   --size=1600x1000   CSS pixels      --dpr=1        device scale      --wait=0     extra ms after ready
//   --timeout=60000    ms to wait for window.__READY (pages that never set it are shot at load + 3 s)
//   --eval="js"        run after ready, print the result (awaits promises)   --soft    software rendering
//   --base=http://127.0.0.1:8150       --all          print every console message
// One browser runs at a time on this machine: calls queue on a lock file. Exit code 1 if the page had errors.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, openSync, closeSync, writeSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const argv = process.argv.slice(2), pos = argv.filter((a) => !a.startsWith('--')), opt = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)]; }));
if (pos.length < 2 || pos.length % 2) { console.error('usage: node tools/shot.mjs <url or path> <out.png> [...] [--size=1600x1000]'); process.exit(2); }
const [W, H] = (opt.size ?? '1600x1000').split('x').map(Number), dpr = +(opt.dpr ?? 1), base = opt.base ?? 'http://127.0.0.1:8150', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOCK = join(tmpdir(), 'mapmaker-shot.lock');
async function lock() {
  for (let i = 0; ; i++) {
    try { const f = openSync(LOCK, 'wx'); writeSync(f, String(process.pid)); closeSync(f); return; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let pid = 0; try { pid = +readFileSync(LOCK, 'utf8'); } catch { continue; }
      if (pid) { try { process.kill(pid, 0); } catch { rmSync(LOCK, { force: true }); continue; } }
      if (i === 0) console.error(`waiting for another screenshot run (pid ${pid})`);
      await sleep(300 + Math.floor(i % 7) * 40);
    }
  }
}
await lock();
const dir = mkdtempSync(join(tmpdir(), 'shot-')), gpu = opt.soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'];
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--mute-audio', '--hide-scrollbars', ...gpu, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
let closed = false, bad = 0;
function close() { if (closed) return; closed = true; try { process.kill(-chrome.pid, 'SIGKILL'); } catch {} for (let i = 0; i < 5; i++) try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); break; } catch {} rmSync(LOCK, { force: true }); }
process.on('exit', close); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { close(); process.exit(130); });
try {
  const ws = await new Promise((ok, no) => { let b = ''; chrome.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); chrome.on('exit', () => no(new Error('Chrome did not start: ' + b.slice(-400)))); setTimeout(() => no(new Error('Chrome start timed out')), 20000); });
  const s = new WebSocket(ws); await new Promise((r, j) => { s.onopen = r; s.onerror = j; });
  let id = 0; const wait = new Map(); let on = () => {};
  s.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } else on(m); };
  const send = (method, params = {}, sessionId) => new Promise((a, b) => { wait.set(++id, [a, b]); s.send(JSON.stringify({ id, method, params, sessionId })); });
  for (let i = 0; i < pos.length; i += 2) {
    const url = /^https?:/.test(pos[i]) ? pos[i] : `${base}/${pos[i].replace(/^\//, '')}`, out = resolve(pos[i + 1]), t0 = Date.now(), logs = []; let loaded = 0;
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId: S } = await send('Target.attachToTarget', { targetId, flatten: true }), log = (k, t) => { bad++; logs.push(`  ${k}: ${t}`); };
    on = (m) => {
      if (m.sessionId !== S) return; const p = m.params;
      if (m.method === 'Runtime.exceptionThrown') log('exception', p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled') { const t = p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1800); if (p.type === 'error' || p.type === 'assert') log('console.error', t); else if (opt.all || p.type === 'warning') logs.push(`  ${p.type}: ${t}`); }
      else if (m.method === 'Network.responseReceived' && p.response.status >= 400 && !p.response.url.endsWith('favicon.ico')) log('http ' + p.response.status, p.response.url);
      else if (m.method === 'Network.loadingFailed' && !p.canceled) log('failed', p.errorText);
      else if (m.method === 'Page.loadEventFired') loaded = Date.now();
    };
    for (const d of ['Page', 'Runtime', 'Network']) await send(`${d}.enable`, {}, S); await send('Network.setCacheDisabled', { cacheDisabled: true }, S);
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: dpr, mobile: false }, S); await send('Page.navigate', { url }, S);
    const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, S); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    let ready = false; const limit = +(opt.timeout ?? 60000);
    while (Date.now() - t0 < limit) { await sleep(60); const v = await js('window.__READY === undefined ? null : !!window.__READY').catch(() => null); if (v) { ready = true; break; } if (v === null && loaded && Date.now() - loaded > 3000 && !(await js("!!document.querySelector('script[type=module]')").catch(() => false))) break; }
    if (!ready && Date.now() - t0 >= limit) log('timeout', `window.__READY was not set in ${limit} ms`);
    if (opt.wait) await sleep(+opt.wait);
    if (opt.eval) { try { console.log('  eval:', JSON.stringify(await js(opt.eval))); } catch (e) { log('eval', e.message); } }
    const { data } = await send('Page.captureScreenshot', { format: 'png' }, S); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, Buffer.from(data, 'base64'));
    const gl = i === 0 ? await js("(()=>{const g=document.createElement('canvas').getContext('webgl2');const e=g&&g.getExtension('WEBGL_debug_renderer_info');return g?(e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'webgl2'):'no webgl2'})()").catch(() => '') : '';
    console.log(`${out}  ${((Date.now() - t0) / 1000).toFixed(1)} s${gl ? `  [${gl}]` : ''}`); [...new Set(logs)].forEach((l) => console.log(l)); await send('Target.closeTarget', { targetId });
  }
} catch (e) { bad++; console.error(String(e.stack ?? e)); }
close(); process.exit(bad ? 1 : 0);
