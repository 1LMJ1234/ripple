'use strict';
const assert=require('node:assert/strict'),core=require('../../../nav-core');
assert.deepEqual(core.tabs,['audio','listening','visual','playback','account','tools']);
assert.deepEqual(Object.values(core.groups),['声音与设备','歌词与舞台','场景与外观','播放与曲库','账号与隐私','系统与性能']);
assert.equal(core.tab('interface'),'tools');assert.equal(core.tab('environment'),'visual');
for(const [old,next]of [
  ['interface:#listeningTools','playback:#listeningTools'],['audio:#listeningTools','playback:#listeningTools'],
  ['audio:.advanced-audio-setting','playback:.advanced-audio-setting'],['tools:.storage-layout-setting','playback:.storage-layout-setting'],
  ['tools:.advanced-track-setting','playback:.advanced-track-setting'],['tools:.desktop-lyrics-setting','listening:.desktop-lyrics-setting'],
  ['interface:.material-layout-setting','visual:.material-layout-setting'],['interface:.lyric-layout-setting','listening:.lyric-layout-setting'],
  ['interface:.backup-setting','tools:.backup-setting'],['audio:.eq-setting','audio:.eq-setting'],
  ['interface:.experience-settings','visual:.experience-settings'],['interface:#privateListening','account:#privateListening']
])assert.equal(core.destination(old),next);
assert.equal(core.destination(null),'');assert.equal(core.destination('no separator'),'');
assert.equal(core.announcement('8.39.0',null),'welcome');assert.equal(core.announcement('8.39.0','bad'),'welcome');
assert.equal(core.announcement('8.39.0','8.38.0'),'update');assert.equal(core.announcement('8.39.0','8.39.0'),'');assert.equal(core.announcement('8.39.0','8.40.0'),'');assert.equal(core.announcement('bad','8.38.0'),'');assert.equal(core.announcement('8.100.0','8.99.0'),'update');
assert.deepEqual(core.stagger(61),[]);assert.deepEqual(core.stagger(-1),[]);assert.deepEqual(core.stagger(NaN),[]);assert.equal(core.stagger(60).at(-1),240);assert.equal(core.stagger(3)[1],15);
console.log('[PASS] Six navigation categories, legacy destinations, version upgrade ordering and bounded row motion');
