// Reads nothing, writes 48 kHz 32-bit float WAV files. channels: one or two Float32Arrays of equal length.
import { writeFileSync } from 'node:fs';
import { SR } from '../../src/audio/dsp.js';
export function writeWav(path, channels) {
  const n = channels[0].length, c = channels.length, b = Buffer.alloc(44 + n * c * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(c, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * c * 4, 28); b.writeUInt16LE(c * 4, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * c * 4, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeFloatLE(channels[k][i], 44 + (i * c + k) * 4);
  writeFileSync(path, b);
}
