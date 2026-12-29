// Sound for the page. Plays the finished files in assets/audio. Nothing is fetched until a sound is wanted and the visitor has
// touched the page, which browsers require anyway. While a track plays, the picture takes its time from it, so they cannot drift.
// If anything fails the page goes on without sound.
const BASE = new URL('../../assets/audio/', import.meta.url), KEEP = 'chess-sound', PIECES_KEPT = 3;

export function createSound() {
  let on = true, touched = false, ctx = null, out = null, index = null, current = null, broken = false; const buffers = new Map();
  try { on = localStorage.getItem(KEEP) !== 'off'; } catch {}
  const fail = (what, e) => { console.warn(`No sound: ${what}. ${e?.message ?? e}`); return null; };

  /** Browsers start sound only after a press or a key. */
  function touch() { touched = true; if (on && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); }
  for (const kind of ['pointerdown', 'pointerup', 'keydown', 'click']) addEventListener(kind, touch, { capture: true, passive: true });
  function open() {
    if (ctx || broken) return !!ctx; if (!touched) return false;
    try { ctx = new AudioContext({ latencyHint: 'interactive' }); out = ctx.createGain(); out.connect(ctx.destination); ctx.resume().catch(() => {}); } catch (e) { broken = true; fail('this browser has no audio output', e); } return !!ctx;
  }

  const get = async (path, how) => { const r = await fetch(new URL(path, BASE)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r[how](); };
  const list = () => (index ??= get('index.json', 'json').catch((e) => fail('the list of sounds did not load', e)));
  /** 'film', 'game' or 'king-hearth'. Resolves to an entry with its decoded sound, or null. */
  function load(name) {
    const have = buffers.get(name); if (have) { buffers.delete(name); buffers.set(name, have); return have.ready; }
    const item = { value: null, ready: null }; item.ready = (async () => { const all = await list(), entry = all && (all[name] ?? all.pieces[name]); if (!entry) return null; const buffer = await ctx.decodeAudioData(await get(`${entry.file}?v=${all.version}`, 'arrayBuffer')); return (item.value = { ...entry, buffer }); })().catch((e) => fail(name, e));
    buffers.set(name, item); const pieces = [...buffers.keys()].filter((k) => k.includes('-')); while (pieces.length > PIECES_KEPT) buffers.delete(pieces.shift()); return item.ready;
  }

  const latency = () => ctx.outputLatency || ctx.baseLatency || 0;
  /** What is being heard now, in seconds from the start of the track. */
  const heard = () => current.offset + ctx.currentTime - current.since - latency();
  function stop() { if (!current) return; const { source, gain } = current, t = ctx.currentTime; current = null; source.onended = null; gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, t + 0.012); source.stop(t + 0.02); }
  function begin(track, entry, at) {
    const [name, action] = track.split('/'), [from, length] = action ? entry.actions[action] : [0, entry.length]; if (at >= length - 0.25) return; stop(); // the last moment is black and silent, not worth a new start
    const source = ctx.createBufferSource(), gain = ctx.createGain(), t = ctx.currentTime; source.buffer = entry.buffer; source.connect(gain).connect(out); gain.gain.setValueAtTime(at > 0.02 ? 0 : 1, t); if (at > 0.02) gain.gain.linearRampToValueAtTime(1, t + 0.012);
    source.start(t, from + at, length - at); const mine = current = { track, source, gain, offset: at, since: t, last: -1, still: 0 }; source.onended = () => { if (current === mine) current = null; };
  }

  return {
    get on() { return on; }, stop, heard: () => (current ? heard() : null), get state() { return { on, track: current?.track ?? null, context: ctx?.state ?? null, latency: ctx ? latency() : 0 }; },
    set(value) { on = value; try { localStorage.setItem(KEEP, on ? 'on' : 'off'); } catch {} if (!on) stop(); else if (ctx) ctx.resume().catch(() => {}); },
    /** Fetch ahead, if sound is on and allowed. */
    prepare(name) { if (on && open()) load(name); },
    /** Call every frame while a track should be playing: 'film', 'game' or 'king-hearth/attack'. at: the picture's time in seconds. */
    follow(track, at) {
      if (!on || !open()) return; if (ctx.state !== 'running') return; if (current?.track === track) return;
      const name = track.split('/')[0], item = buffers.get(name); if (item?.value) begin(track, item.value, at); else if (!item) load(name);
    },
    /** The picture's next time: dt further, or where the sound is. Never goes back. After a jump call stop() first. */
    clock(track, at, dt) {
      const plain = at + dt; if (current?.track !== track || ctx.state !== 'running') return plain;
      const now = heard(); current.still = now > current.last ? 0 : current.still + dt; current.last = now; if (current.still > 0.5) { stop(); broken = true; ctx.close().catch(() => {}); ctx = null; buffers.clear(); fail('the audio output stands still', ''); return plain; }
      const off = now - plain; return Math.max(at, Math.abs(off) < 0.05 ? plain + off * 0.12 : now);
    },
  };
}
