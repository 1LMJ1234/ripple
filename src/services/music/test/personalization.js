'use strict';
const assert=require('node:assert/strict'),core=require('../../../listening-prefs-core');
const p={entryPace:9999,entryStyle:'javascript',captionSize:999,captionMargin:-20,showCover:'false',showNext:false,captionSpacing:NaN,unknown:'ignored'};
const normalized=core.normalize(p);assert.equal(normalized.entryPace,1400);assert.equal(normalized.entryStyle,'portal');assert.equal(normalized.captionSize,135);assert.equal(normalized.captionMargin,24);assert.equal(normalized.showCover,true);assert.equal(normalized.showNext,false);assert.equal(normalized.captionSpacing,100);assert(!Object.hasOwn(normalized,'unknown'));assert.equal(p.captionSize,999);assert.equal(core.normalize().readability,'shadow');assert.deepEqual(core.normalize(null),core.normalize([]));assert.deepEqual(core.normalize(JSON.parse(JSON.stringify(normalized))),normalized);assert.equal(core.defaults.captionSize,100);
assert.equal(core.normalize().entrySound,true);
assert.equal(core.normalize({entrySound:false}).entrySound,false);
assert.equal(core.normalize({entrySound:'false'}).entrySound,true);
console.log('[PASS] Listening personalization validates bounds, keeps defaults safe and round-trips local preferences');
