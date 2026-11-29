'use strict';
const fs = require('node:fs');
const path = require('node:path');
function wav(seconds, amplitude, frequency, sampleRate = 16000) {
  const frames = Math.round(seconds * sampleRate), result = Buffer.alloc(44 + frames * 2);
  result.write('RIFF'); result.writeUInt32LE(result.length - 8, 4); result.write('WAVE', 8); result.write('fmt ', 12); result.writeUInt32LE(16, 16); result.writeUInt16LE(1, 20); result.writeUInt16LE(1, 22); result.writeUInt32LE(sampleRate, 24); result.writeUInt32LE(sampleRate * 2, 28); result.writeUInt16LE(2, 32); result.writeUInt16LE(16, 34); result.write('data', 36); result.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i += 1) result.writeInt16LE(Math.round(Math.sin(2 * Math.PI * frequency * i / sampleRate) * amplitude * 32767), 44 + i * 2);
  return result;
}
function prepare(directory) {
  fs.mkdirSync(directory, { recursive: true });
  const cases = [['gapless-a.wav', 5, .08, 440], ['gapless-b.wav', 5, .08, 660], ['loud.wav', 2, .4, 440], ['quiet.wav', 2, .04, 440],
    ['cyber-low.wav', 4, .22, 80, 48000], ['cyber-mid.wav', 4, .22, 900, 48000], ['cyber-high.wav', 4, .22, 7000, 48000]];
  const files = cases.map(([name, seconds, amplitude, frequency, sampleRate = 16000]) => { const target = path.join(directory, name); fs.writeFileSync(target, wav(seconds, amplitude, frequency, sampleRate)); return target; });
  const sampleRatesByFile = Object.fromEntries(cases.map(([name, , , , sampleRate = 16000]) => [name, sampleRate]));
  fs.writeFileSync(path.join(directory, 'fixture-info.json'), JSON.stringify({ schema: 1, generated: 'synthetic sine, no private media', files, cases, sampleRate: 16000, sampleRatesByFile }, null, 2));
  return files;
}
if (require.main === module) console.log(JSON.stringify(prepare(path.resolve(process.argv[2] || 'tools/fixtures/audio')), null, 2));
module.exports = { wav, prepare };
