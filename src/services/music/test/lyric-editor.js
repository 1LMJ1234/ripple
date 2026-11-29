'use strict';
const assert = require('node:assert/strict');
const { parseLrc, parseYrc, parsePlainLines, serializeLrc, stamp } = require('../../../lyric-editor-core');

// 多时间标签：一行拆多行，同时间多行保留
assert.deepEqual(parseLrc('[00:01.00][00:05.50]副歌'), [{ t: 1, text: '副歌' }, { t: 5.5, text: '副歌' }]);
assert.deepEqual(parseLrc('[00:30.00]乙\n[00:10.00]甲\n[00:30.00]丙').map(l => l.text), ['甲', '乙', '丙']);

// 元数据标签、纯时间标签、无标签文本、畸形行整行忽略
assert.deepEqual(parseLrc('[ti:歌名]\n[ar:歌手]\n[al:专辑]\n[by:制作]\n[offset:xx]\n[00:10.00]\nhello\n[by:2]\n[00:20.00]正文'),
  [{ t: 20, text: '正文' }]);
assert.deepEqual(parseLrc(''), []);
assert.deepEqual(parseLrc(null), []);
assert.deepEqual(parseLrc('   \n\t\n'), []);
assert.deepEqual(parseLrc('随机文本\n[abc:def]\n[00:xx.yy]坏\n[00:01.00][00:02.00]'), []);
assert.deepEqual(parseLrc('  [00:01.00]  缩进  '), [{ t: 1, text: '缩进' }]);
assert.deepEqual(parseLrc('[00:01.00]副歌[高潮]'), [{ t: 1, text: '副歌[高潮]' }]);

// [mm:ss] / [mm:ss.xxx]（毫秒截断）/ 分钟超两位
assert.deepEqual(parseLrc('[00:30]无厘秒'), [{ t: 30, text: '无厘秒' }]);
assert.deepEqual(parseLrc('[00:05.999]毫秒'), [{ t: 5.99, text: '毫秒' }]);
assert.deepEqual(parseLrc('[200:30.50]长'), [{ t: 12030.5, text: '长' }]);

// offset：正数提前、负数延后、提前越界丢弃
assert.deepEqual(parseLrc('[offset:500]\n[00:10.00]提前'), [{ t: 9.5, text: '提前' }]);
assert.deepEqual(parseLrc('[offset:+500]\n[00:10.00]加号'), [{ t: 9.5, text: '加号' }]);
assert.deepEqual(parseLrc('[offset:-1500]\n[00:10.00]延后'), [{ t: 11.5, text: '延后' }]);
assert.deepEqual(parseLrc('[offset:20000]\n[00:10.00]丢弃'), []);

// serialize：升序稳定、忽略 null/负数/非有限 t、厘秒截断、无末尾换行
assert.equal(serializeLrc([{ t: 1.239, text: 'cut' }, { t: null, text: 'skip' }, { t: -1, text: 'neg' },
  { t: Infinity, text: 'inf' }, { t: 1, text: 'a' }]), '[00:01.00]a\n[00:01.23]cut');
assert.equal(serializeLrc([{ t: 6000, text: '百年' }]), '[100:00.00]百年');
assert.equal(serializeLrc([{ t: 61.239, text: 'x' }]), '[01:01.23]x');
assert.equal(serializeLrc([]), '');
assert.equal(serializeLrc(null), '');

// roundtrip：parse → serialize → parse 与直接 parse 一致（厘秒精度）
const sample = '[ti:测试]\n[offset:0]\n[00:12.50][01:02.75]副歌\n[00:01.00]开头\n[00:30]中段\n' +
  '[00:05.123]预副歌\n[01:00.00]间奏\n[00:12.50]重复\n[100:00.01]百年';
const direct = parseLrc(sample);
assert.equal(direct.length, 8);
assert.deepEqual(parseLrc(serializeLrc(direct)), direct);

// stamp：生效、不可变、越界与非法秒数原样返回
const lines = [{ t: null, text: 'a' }, { t: 1, text: 'b' }];
const stamped = stamp(lines, 0, 4.56);
assert.deepEqual(stamped, [{ t: 4.56, text: 'a' }, { t: 1, text: 'b' }]);
assert.equal(lines[0].t, null);
assert.equal(stamped[1], lines[1]);
assert.equal(stamp(lines, 2, 5), lines);
assert.equal(stamp(lines, -1, 5), lines);
assert.equal(stamp(lines, 1.5, 5), lines);
assert.equal(stamp(lines, 0, NaN), lines);
assert.equal(stamp(lines, 0, Infinity), lines);
assert.equal(stamp(lines, 0, -1), lines);
assert.equal(stamp(lines, 0, '3'), lines);

// parsePlainLines：去空行与首尾空格、t 为 null
assert.deepEqual(parsePlainLines('  a  \n\n\t\n b '), [{ t: null, text: 'a' }, { t: null, text: 'b' }]);
assert.deepEqual(parsePlainLines(''), []);
assert.deepEqual(parsePlainLines(42), []);

// 行数上限：LRC 1000、纯文本 500
const many = Array.from({ length: 1200 }, (_, i) => '[' + Math.floor(i / 60) + ':' + String(i % 60).padStart(2, '0') + ']行' + i);
const capped = parseLrc(many.join('\n'));
assert.equal(capped.length, 1000);
assert.equal(capped[999].text, '行999');
const plain = parsePlainLines(Array.from({ length: 600 }, (_, i) => '行' + i).join('\n'));
assert.equal(plain.length, 500);
assert.equal(plain[499].text, '行499');

const extended = parseLrc('[offset:17]\n[00:01.013][00:04.013]<00:01.113>雨<00:01.343> <00:01.763>声<00:02.100>', {precise:true});
assert.equal(extended[0].t,.996);
assert.equal(extended[1].t,3.996);
assert.equal(extended[0].text,'雨 声');
assert.equal(extended[1].words.at(-1).startTime,4.746);
assert.deepEqual(parseLrc(serializeLrc(extended,{precise:true}),{precise:true}),extended);
assert.equal(parseLrc('[00:01.000]<00:01.400>甲<00:01.200>乙',{precise:true})[0].words,undefined);
assert.deepEqual(parseYrc('[1100,2010](1100,320,0)𠀀(1600,480,0) 影'),[
  {t:1.1,text:'𠀀 影',words:[{text:'𠀀',startTime:1.1,endTime:1.42},{text:' 影',startTime:1.6,endTime:2.08}]}
]);
assert.equal(parseYrc('[1000,300](1100,9000,0)时序损坏').length,0);

console.log('Lyric editor: LRC and YRC time, offset, serialize roundtrip, stamp immutability and line caps passed');
