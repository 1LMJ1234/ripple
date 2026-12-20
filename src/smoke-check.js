'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
exports.run = async () => {
  const checks = [];
  for (const file of ['main.js', 'renderer.js', 'preload.js', 'listening-tools.js', 'titanium-scene.js', 'landscape-scenes.js', 'deep-scenes.js', 'scene-catalog.js', 'experience-tools.js', 'playback-engine.js', 'advanced-listening-ui.js', 'audio-analysis-worker.js', 'external-recommendations.js', 'external-recommendation.js', 'desktop-window-state.js', 'library-import-tasks.js', 'ui-layout.js', 'ui-workflow.js']) {
    new vm.Script(fs.readFileSync(path.join(__dirname, file), 'utf8'), { filename: file });
    checks.push(`${file}: packaged source parses`);
  }
  new vm.Script(fs.readFileSync(path.join(__dirname, 'transport-popovers.js'), 'utf8'), { filename: 'transport-popovers.js' });
  checks.push('transport-popovers.js: packaged source parses');
  new vm.Script(fs.readFileSync(path.join(__dirname, 'library-order.js'), 'utf8'), { filename: 'library-order.js' });
  assert.deepEqual(require('./library-order').normalize({ key: 'invalid', direction: 'desc' }), { key: 'default', direction: 'asc' });
  checks.push('library-order.js: packaged source parses and malformed preference recovers');
  for (const file of ['ui-motion.js', 'ui-navigation.js','scene-cinema.js','browse-player.js','spectrum-line.js','reed-batch.js','reed-meadow.js']) {
    new vm.Script(fs.readFileSync(path.join(__dirname, file), 'utf8'), { filename: file });
    checks.push(`${file}: packaged source parses`);
  }
  const tools = require('./listening-tools');
  const materials = require('./scene-materials');
  assert.equal(Object.keys(materials.profiles).length, 25);
  assert.ok(['echo','museum','noir','abyss','refraction','iridescence'].every(id => !materials.profile(id)));
  checks.push('all 25 scene materials load and retired entries remain absent');
  assert.equal(tools.validSegment(1, 2, 10), true);
  assert.equal(tools.validSegment(2, 1, 10), false);
  checks.push('packaged listening tools validate segments');
  const { PLATFORMS, createMusicService } = require('./services/music');
  assert.equal(typeof require('./services/network-tasks').createNetworkTaskManager, 'function');
  assert.deepEqual(PLATFORMS, ['netease', 'qq', 'kugou']);
  assert.equal(typeof createMusicService, 'function');
  assert.equal(typeof require('./services/music/smoke-suite').runSmokeSuite, 'function');
  checks.push('all four providers and network smoke suite load from the final package');
  return { ok: true, checks, mode: 'offline package checks; network authorization tested separately' };
};
