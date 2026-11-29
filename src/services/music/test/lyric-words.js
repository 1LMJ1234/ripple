'use strict';
const assert = require('node:assert/strict');
const Engine = require('../../../listening-engine');
const { reveal, units } = Engine;
const Typography = require('../../../lyric-presentation');

const astral={t:0,text:'𠀀影 落',words:[{text:'𠀀影',startTime:0,endTime:1},{text:'落',startTime:1.4,endTime:2}]};
const graphemes=Engine.sweepPlan(astral,{t:3});
assert.equal(graphemes.tokens.join(''),astral.text);
assert.equal(graphemes.ranges[0].endTime,.5,'Supplementary Han has one advance in the word clock');
assert.equal(graphemes.ranges[1].startTime,.5);
assert.equal(Engine.indexAt([{t:.4},{t:.469},{t:.5}],.468),0);
assert.equal(Engine.indexAt([{t:.4},{t:.469},{t:.5}],.469),1);
const roleLine={t:0,text:'old pale light like fire',words:[
  {text:'old',startTime:.02,endTime:.09},{text:'pale',startTime:.2,endTime:.4},{text:'light',startTime:.45,endTime:.51},
  {text:'like',startTime:.58,endTime:.62},{text:'fire',startTime:.64,endTime:1.9}
]};
const phrases=Engine.inkPlan(roleLine,{t:3},'phrase');
const roles=Engine.phraseRoles(phrases);
assert.equal(phrases.groups[roles.indexOf('lead')].join(''),'fire');
assert.equal(Typography.language('雨の跡'),'ja');
assert.equal(Typography.language('노래와 함께'),'ko');
assert.match(Typography.fontStack('Georgia, serif','ja'),/^"Yu Mincho"/);
const translation={current:'雨',translation:'Rain',next:'風',nextTranslation:'Wind',romanization:'ame'};
assert.deepEqual(Typography.subtitleRows('pairs',translation),['current','translation','next','nextTranslation']);
assert.deepEqual(Typography.subtitleRows('current-reading',translation),['current','romanization']);

const LINE = { t: 10, text: '让声音慢慢呼吸，光会跟随' };
const NEXT = { t: 16 };

// 真实逐词数据：走真实时钟，标注“逐词同步”
const real = reveal({ t: 10, text: 'AB', words: [{ text: 'A', startTime: 10, endTime: 11 }, { text: 'B', startTime: 11, endTime: 12 }] }, 11.5, NEXT, 'words');
assert.equal(real.timed, true);
assert.equal(real.label, '逐词同步');
assert.deepEqual(real.wordProgress.map((p) => Math.round(p * 100) / 100), [1, 0.5]);

// 纯 LRC 的“逐词”样式：推算时间轴，标注“逐词估算”
const est = reveal(LINE, 12.9, NEXT, 'words');
assert.equal(est.timed, false);
assert.equal(est.label, '逐词估算');
assert.equal(est.wordProgress.length, est.tokens.length);
assert.equal(est.tokens.join(''), LINE.text);
assert.ok(est.wordProgress.every((p) => p >= 0 && p <= 1), 'progress bounded');
assert.ok(est.wordProgress.every((p, i) => i === 0 || est.wordProgress[i - 1] >= p), 'progress sweeps forward monotonically');
assert.equal(est.wordProgress[0], 1, 'leading tokens done at mid-line');
assert.equal(est.wordProgress[est.wordProgress.length - 1], 0, 'trailing tokens not started at mid-line');
// 行首瞬间全部未唱，行尾前全部唱完
const start = reveal(LINE, 10, NEXT, 'words');
assert.ok(start.wordProgress.every((p) => p === 0), 'nothing sung at line start');
const end = reveal(LINE, 16, NEXT, 'words');
assert.ok(end.wordProgress.every((p) => p === 1), 'everything sung exactly at line end');
// 媒体时间决定状态：seek 收敛、重复调用一致（无状态推算）
assert.deepEqual(reveal(LINE, 12.9, NEXT, 'words').wordProgress, est.wordProgress);
// 标点权重低：逗号应在尾字之前完成
const text = '啊，好啊';
const punc = reveal({ t: 0, text }, 1.6, { t: 4 }, 'words');
const tokens = punc.tokens;
const commaIndex = tokens.indexOf('，');
assert.ok(commaIndex > 0);
assert.equal(punc.wordProgress[commaIndex], 1, 'punctuation finished early');
assert.ok(punc.wordProgress[tokens.length - 1] < 1, 'trailing content still singing');

// 其他样式不产生词进度（保持入场/高亮语义）
const other = reveal(LINE, 12.9, NEXT, 'highlight');
assert.equal(other.label, '入场动画');
assert.equal(other.wordProgress.length, 0);

// 字素安全：emoji 与组合字符不被拆坏
const emoji = units('唱🎵歌', 'words');
assert.equal(emoji.join(''), '唱🎵歌');
assert.ok(emoji.some((t) => t === '🎵'), 'emoji kept whole');

// reduced 与 normal 的词进度一致（进度来自媒体时间，不是动画积分）
assert.deepEqual(reveal(LINE, 12.9, NEXT, 'words', true).wordProgress, est.wordProgress);
console.log('Lyric words: real word clock, inferred estimate, grapheme safety and determinism passed');

globalThis.ListeningEngine = Engine;
const lines = [
  { t: 0, text: '雨' },
  { t: 1, text: '光', words: [{ text: '光', startTime: 1, endTime: 2 }] }
];
const wordCue = Typography.cue(lines, 1.2, 0);
assert.equal(wordCue.index, Engine.indexAt(lines, 1.2));
assert.equal(wordCue.line, lines[1]);
assert.equal(wordCue.precision, 'word');
assert.equal(wordCue.precisionLabel, '逐词同步');
const estimated = Typography.cue(lines, 0.4, 200);
assert.equal(estimated.time, 0.2);
assert.equal(estimated.precision, 'line');
assert.equal(estimated.precisionLabel, '逐词估算');
assert.equal(Typography.precision({ t: 0, text: 'a', words: [{ text: 'a', startTime: 2, endTime: 1 }] }).label, '逐词估算');
assert.equal(Typography.cue([], 3, 0).precision, 'none');
console.log('Lyric object: one cue, platform word clock versus estimated LRC');
