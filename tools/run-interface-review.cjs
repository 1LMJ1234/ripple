'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { tasks } = require('./ui-review/index.cjs');

const root = path.resolve(__dirname, '..');
const [task = 'matrix', size = 'wide'] = process.argv.slice(2);
if (!tasks.includes(task) || !['wide', 'max', 'tablet', 'common', 'small', 'dpi1', 'dpi2'].includes(size)) {
  console.error('node tools/run-interface-review.cjs <test> <size>\n' + tasks.join(' '));
  process.exitCode = 2;
} else {
  const work = path.join(root, 'work', 'unified-ui');
  fs.mkdirSync(work, { recursive: true });
  const dir = fs.mkdtempSync(path.join(work, 'review-' + task + '-' + size + '-'));
  const exe = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
  const args = [path.join(__dirname, 'run-next-stage-qa.js'), exe, dir, size, 'ui-review'];
  console.log(dir);
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, TMP: dir, TEMP: dir, TMPDIR: dir, RIPPLE_UI_CHECK: task },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
