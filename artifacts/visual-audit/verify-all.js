'use strict';
/* 一键验收：越界复查 + 四套端到端。任何一套失败都会以非零码退出。
   用法：node artifacts/visual-audit/verify-all.js [--packaged]
   环境变量 RIPPLE_VERIFY_EXE 指向要测的可执行文件（默认源码版 electron）。 */
const fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..', '..');
const packaged = process.argv.includes('--packaged');
const suites = [
  {name:'Music fields, ambient frame pacing, zero strength and keyboard-safe floating surfaces',file:'resonance-870-verify.js',marker:'SUMMARY'},
  {name:'Particle arrival, unmodified scenery and listening customization layouts',file:'personal-869-verify.js',marker:'SUMMARY'},
  {name:'Integrated captions, coherent menus and persistent first-use guide',file:'experience-868-verify.js',marker:'SUMMARY'},
  {name:'Optical materials, shared floating geometry and bounded interaction accents',file:'optical-867-verify.js',marker:'SUMMARY'},
  {name:'Immersive text contrast, cover alignment and four-digit navigation counts',file:'immersive-8661-verify.js',marker:'SUMMARY'},
  {name:'Book-informed workspace hierarchy, discovery and playlist composition',file:'composition-866-verify.js',marker:'SUMMARY'},
  {name:'Semantic particles, stable exit appearance and uninterrupted route changes',file:'polish-865-verify.js',marker:'SUMMARY'},
  {name:'Optical shell, layered particles and native minimize and quit',file:'harmony-864-verify.js',marker:'SUMMARY'},
  {name:'Screenshot hotfix: anchored view menus and integrated deck controls',file:'screenshot-8631-verify.js',marker:'SUMMARY'},
  {name:'Directional particles, compact hierarchy and continuous control motion',file:'spatial-863-verify.js',marker:'SUMMARY'},
  {name:'Screenshot regressions: real controls, lists, playlists and particles',file:'repair-862-verify.js',marker:'SUMMARY'},
  {name:'Companion typography, layouts and window motion',file:'shell-861-verify.js',marker:'SUMMARY'},
  // ????????????????????????????? 2.5s ???????????
  { name: 'Navigation, panels and interruptible motion', file: 'ux-verify.js', marker: 'SUMMARY' },
  { name: 'Turntable transitions and playback controls', file: 'deck-mode-verify.js', marker: 'SUMMARY' },
  { name: 'Short-window layouts', file: 'height-adapt.js', marker: 'SUMMARY' },
  { name: 'Mini player and desktop lyric forms', file: 'nodes-verify.js', marker: 'SUMMARY' },
  { name: 'Paint occlusion at 1440x900', file: 'diag-occlusion.js', env: { RIPPLE_SWEEP_W: '1440', RIPPLE_SWEEP_H: '900' } },
  { name: 'Paint occlusion at 2560x1440', file: 'diag-occlusion.js', env: { RIPPLE_SWEEP_W: '2560', RIPPLE_SWEEP_H: '1440' } },
  { name: 'Clipping at 2560x1440', file: 'diag-clip.js', env: { RIPPLE_SWEEP_W: '2560', RIPPLE_SWEEP_H: '1440' } },
  { name: 'Clipping at 1440x900', file: 'diag-clip.js', env: { RIPPLE_SWEEP_W: '1440', RIPPLE_SWEEP_H: '900' } },
  { name: 'Clipping at 1280x800', file: 'diag-clip.js', env: { RIPPLE_SWEEP_W: '1280', RIPPLE_SWEEP_H: '800' } },
  { name: 'Clipping at 1024x768', file: 'diag-clip.js', env: { RIPPLE_SWEEP_W: '1024', RIPPLE_SWEEP_H: '768' } }
];
const results = [];
for (const suite of suites) {
  spawnSync(process.execPath, ['-e', 'setTimeout(()=>{}, 2500)']);
  const started = Date.now();
  const run = spawnSync(process.execPath, [path.join(__dirname, suite.file)], {
    cwd: root, encoding: 'utf8', env: { ...process.env, RIPPLE_SKIP_GUIDE: '1', ...(suite.env || {}) }, timeout: 15 * 60 * 1000
  });
  const output = `${run.stdout || ''}${run.stderr || ''}`;
  const ok = run.status === 0;
  results.push({ name: suite.name, file: suite.file, ok, ms: Date.now() - started, tail: output.trim().split('\n').slice(-2).join(' | ') });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${suite.name} (${Date.now() - started}ms) — ${results.at(-1).tail}`);
}
const failed = results.filter((r) => !r.ok).length;
fs.writeFileSync(path.join(__dirname, 'verify-all.json'), JSON.stringify({ packaged, results }, null, 2));
console.log(`VERIFY_ALL ${JSON.stringify({ total: results.length, failed })}`);
process.exitCode = failed ? 1 : 0;
