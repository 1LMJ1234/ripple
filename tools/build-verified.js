'use strict';
/* 带验收的发布：先构建，再对构建出来的可执行文件跑完整验收；
   任何一项失败就把安装包改名成 *.failed-verify，避免误发。
   用法：node tools/build-verified.js [--skip-build] */
const fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const outDir = path.join(root, pkg.build.directories.output.replaceAll('${version}', pkg.version));
const exe = path.join(outDir, `Ripple-${pkg.version}-Windows-x64.exe`);
const unpacked = path.join(outDir, 'win-unpacked', 'Ripple.exe');

function run(label, command, args, extraEnv) {
  console.log(`\n▶ ${label}`);
  const started = Date.now();
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...extraEnv } });
  const ms = Date.now() - started;
  console.log(`◀ ${label} ${result.status === 0 ? 'OK' : 'FAILED'} (${(ms / 1000).toFixed(1)}s)`);
  return result.status === 0;
}

if (!process.argv.includes('--skip-build')) {
  const built = run('构建便携版', process.execPath, [path.join(root, 'node_modules', 'electron-builder', 'cli.js'), '--win', 'portable', '--x64'], { ELECTRON_RUN_AS_NODE: '', CSC_IDENTITY_AUTO_DISCOVERY: 'false' });
  if (!built) process.exit(1);
}
if (!fs.existsSync(unpacked)) {
  console.error('找不到构建产物：' + unpacked);
  process.exit(1);
}
const verified = run('打包版验收', process.execPath, [path.join(root, 'artifacts', 'visual-audit', 'verify-all.js'), '--packaged'], { RIPPLE_VERIFY_EXE: unpacked });
if (verified) {
  console.log(`\n✓ ${path.basename(exe)} 通过验收，可以发布`);
  process.exit(0);
}
if (fs.existsSync(exe)) {
  const rejected = `${exe}.failed-verify`;
  try { fs.rmSync(rejected, { force: true }); fs.renameSync(exe, rejected); } catch {}
  console.error(`\n✗ 验收未通过，安装包已改名为 ${path.basename(rejected)}`);
}
process.exit(1);
