'use strict';
const assert = require('node:assert/strict');
const { vocalMatrix, normalize, effectKeys } = require('../../../sound-lab-core');

// 全减弱：中置（共同）分量压到 5%，侧向分量完整保留
let m = vocalMatrix(100, 0);
assert.ok(m.active);
const center = m.same + m.cross;   // L=R=1 → 中置
const side = m.same - m.cross;     // L=1,R=-1 → 侧向
assert.ok(Math.abs(center - 0.05) < 1e-9, 'center suppressed');
assert.ok(Math.abs(side - 1) < 1e-9, 'side preserved');

// 全突出：中置增益 1.8，侧向 0.6
m = vocalMatrix(0, 100);
assert.ok(Math.abs((m.same + m.cross) - 1.8) < 1e-9, 'center boosted');
assert.ok(Math.abs((m.same - m.cross) - 0.6) < 1e-9, 'side gently reduced');

// 默认旁路
m = vocalMatrix(0, 0);
assert.equal(m.active, false);
assert.ok(Math.abs(m.same - 1) < 1e-9 && Math.abs(m.cross) < 1e-9, 'bypass identity');

// 非法输入按 0 处理，normalize 携带新参数且受钳制
const prefs = normalize({ vocalReduce: 250, vocalFocus: -5 });
assert.equal(prefs.vocalReduce, 100);
assert.equal(prefs.vocalFocus, 0);
assert.ok(effectKeys.includes('vocalReduce') && effectKeys.includes('vocalFocus'));
assert.equal(normalize().vocalReduce, 0);
console.log('Vocal matrix: karaoke center suppression, vocal focus, bypass and clamping passed');
