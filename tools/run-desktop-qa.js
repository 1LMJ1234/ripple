'use strict';
// Run a saved renderer QA script in an isolated Electron profile, including
// the portable EXE. Never open the user's normal library for acceptance tests.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const [executable, script, outputDir, ...extraArgs] = process.argv.slice(2);
if (!executable || !script || !outputDir) throw new Error('Usage: node tools/run-desktop-qa.js EXE SCRIPT OUTPUT [ARGS]');
const out = path.resolve(outputDir);
const name = path.basename(script, '.js');
const executableSha256=crypto.createHash('sha256').update(fs.readFileSync(path.resolve(executable))).digest('hex');
const qaSource = fs.readFileSync(script, 'utf8').trim().replace(/;+\s*$/, '');
fs.mkdirSync(out, { recursive: true });
const env = { ...process.env,
  RIPPLE_CAPTURE_PATH: path.join(out, `${name}.png`),
  RIPPLE_CAPTURE_EVAL: `(async()=>{window.__qaAudioDirectory=${JSON.stringify(path.join(__dirname,'fixtures','audio')+path.sep)};const started=performance.now();while((!document.body||document.body.classList.contains('app-booting'))&&performance.now()-started<16000)await new Promise(resolve=>setTimeout(resolve,50));if(!document.body||document.body.classList.contains('app-booting'))throw Error('Native app startup did not complete before QA');await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));return await (${qaSource});})()`,
  RIPPLE_CAPTURE_DEBUG: '1', RIPPLE_CAPTURE_GPU: process.env.RIPPLE_QA_GPU || '1',
  RIPPLE_STARTUP_METRICS: '1'
};
delete env.ELECTRON_RUN_AS_NODE;
const started = Date.now();
const requestedTimeout = Number(process.env.RIPPLE_QA_TIMEOUT_MS);
const qaTimeoutMs = Number.isFinite(requestedTimeout) && requestedTimeout > 0
  ? Math.max(10000, Math.min(600000, Math.round(requestedTimeout))) : 150000;
const child = spawn(path.resolve(executable), [...extraArgs, `--user-data-dir=${path.join(out, 'profile')}`], { env, windowsHide: true });
let log = '';
let timedOut = false;
for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log += data; });
const timeout = setTimeout(() => { timedOut = true; child.kill(); process.exitCode = 1; }, qaTimeoutMs);
child.on('error', error => { console.error(error); process.exitCode = 1; });
child.on('close', code => {
  clearTimeout(timeout);
  fs.writeFileSync(path.join(out, `${name}.log`), log);
  const match = log.match(/CAPTURE_EVAL (.+)/);
  const reportPath = path.join(out, `${name}.png.json`);
  const report = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    : match ? JSON.parse(match[1]) : { ok: false, error: 'No renderer report', log: log.slice(-3500) };
  report.processExitCode = code;
  report.executable={path:path.resolve(executable),sha256:executableSha256};
  report.qaTimeoutMs = qaTimeoutMs;
  if (timedOut) { report.ok = false; report.error = `Renderer QA exceeded ${qaTimeoutMs} ms timeout`; }
  report.elapsedMs = Date.now() - started;
  report.startupReadyMs ||= Number(log.match(/STARTUP_READY_MS=(\d+)/)?.[1]) || null;
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.sliders ? {
    ok: report.ok, sliders: report.sliders.length, usage: report.usage,
    render: report.render?.length, failures: report.render?.filter(test => !test.pass),
    rendererErrors: report.rendererErrors, elapsedMs: report.elapsedMs
  } : process.env.RIPPLE_QA_COMPACT === '1' ? {
    ok: report.ok, error: report.error, checks: report.checks?.length,
    rendererErrors: report.rendererErrors, elapsedMs: report.elapsedMs,
    startupReadyMs: report.startupReadyMs
  } : report, null, 2));
  if (!report.ok || code !== 0) process.exitCode = 1;
});
