'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const core = require('../../../lyric-workshop-core');
const { serializeLrc } = require('../../../lyric-editor-core');

function open(text, format = 'plain') {
  const doc = core.restore({ text, lines: [] });
  const result = core.compile(doc, format);
  assert.ok(result.next, result.error);
  return Object.assign(doc, result.next, { sync: true });
}
const times = doc => doc.lines.map(line => line.t);

test('filling a gap skips existing marks, wraps and stops when the last gap is filled', () => {
  const doc = open('弯月\n纸船\n水巷');
  doc.cursor = 1;
  core.mark(doc, 2.52);
  doc.cursor = 0;
  core.mark(doc, 1.12);
  assert.equal(doc.cursor, 2);
  core.mark(doc, 3.1);
  assert.deepEqual(times(doc), [1.12, 2.52, 3.1]);
  assert.equal(core.mark(doc, 4), undefined);
  doc.cursor = 1;
  core.mark(doc, 2.6);
  assert.equal(doc.cursor, 2);
  core.undo(doc);
  assert.deepEqual(times(doc), [1.12, 2.52, 3.1]);
  const reversed = open('舟\n岸');
  reversed.cursor = 1;
  core.mark(reversed, 2);
  assert.equal(reversed.cursor, 0);
  core.mark(reversed, 0);
  assert.equal(reversed.cursor, 2);
  assert.equal(core.summary(reversed).pending, 0);
});

test('drafts are keyed per track and restore multi-step undo/redo and position', () => {
  const a = open('南风\n北桥\n白帆');
  const clean = core.signature(a);
  core.mark(a, 0);
  core.mark(a, 1.23);
  core.mark(a, 2.75);
  const completed = core.signature(a);
  core.undo(a);
  core.undo(a);
  a.top = 68;
  const drafts = new Map([[core.key('a'), JSON.stringify(a)]]);
  const b = open('钟楼');
  core.mark(b, 9);
  assert.equal(drafts.has(core.key('b')), false);
  const restored = core.restore(JSON.parse(drafts.get(core.key('a'))));
  assert.deepEqual([restored.sync, restored.cursor, restored.top], [true, 1, 68]);
  assert.equal(core.compile(restored, 'plain').resume, true);
  assert.equal(core.redo(restored, 99), 1);
  assert.equal(core.redo(restored, 99), 2);
  assert.equal(core.signature(restored), completed);
  assert.deepEqual(times(restored), [0, 1.23, 2.75]);
  assert.equal(core.redo(restored), undefined);
  for (let i = 2; i >= 0; i--) assert.equal(core.undo(restored), i);
  assert.equal(core.signature(restored), clean);
  assert.equal(core.undo(restored), undefined);
  assert.deepEqual(times(b), [9]);
});

test('only a successful new stamp or confirmed recompile clears redo', () => {
  const doc = open('河埠\n晚市');
  core.mark(doc, .25);
  core.mark(doc, 2);
  core.undo(doc);
  for (const t of [NaN, Infinity, -1, '2', Number.MAX_VALUE]) assert.equal(core.mark(doc, t), undefined);
  assert.equal(doc.redo.length, 1);
  core.mark(doc, 2.48);
  assert.equal(core.redo(doc), undefined);
  assert.deepEqual(times(doc), [.25, 2.48]);
  core.undo(doc);
  doc.text = '河埠\n晚市\n归航';
  const rebuilt = core.compile(doc, 'plain');
  assert.equal(rebuilt.replaceMarks, true);
  assert.equal(doc.redo.length, 1);
  Object.assign(doc, rebuilt.next);
  assert.deepEqual([doc.undo.length, doc.redo.length], [0, 0]);
});

test('retimed word cues survive undo, restore and redo to the original millisecond', () => {
  const text = '[00:10.100]<00:10.100>蓝<00:10.280><00:10.450>窗<00:10.750>\n[00:11.051]庭院';
  for (const format of ['timed', 'plain']) {
    const doc = open(text, format);
    const before = JSON.stringify(doc.lines);
    core.mark(doc, 1.1);
    const shifted = serializeLrc(doc.lines, { precise: true });
    assert.ok(shifted.startsWith('[00:01.100]<00:01.100>蓝<00:01.280><00:01.450>窗<00:01.750>'));
    core.undo(doc);
    assert.equal(JSON.stringify(doc.lines), before);
    const restored = core.restore(JSON.parse(JSON.stringify(doc)));
    core.redo(restored);
    assert.equal(serializeLrc(restored.lines, { precise: true }), shifted);
    assert.equal(restored.cursor, 1);
  }
});

test('stale parsed text cannot bypass the exit prompt or open in the save pane', () => {
  const a = open('斜阳');
  core.mark(a, 1);
  const changed = open('小径');
  core.mark(changed, 1);
  changed.text = a.text;
  assert.notEqual(core.signature(a), core.signature(changed));
  const restored = core.restore({ ...changed, redo: [null, {index: 4, t: 1}, {index: 0, t: -1}] });
  assert.equal(restored.sync, false);
  assert.deepEqual(restored.redo, []);
  assert.ok(core.compile(restored, 'plain').replaceMarks);
  assert.equal(core.restore({ ...a, lines: [{ text: '钟', t: Number.MAX_VALUE }] }), null);
});

test('timed and plain imports keep valid cues and expose missing entries even with a repeated chorus', () => {
  const text = '[ti:街角]\r[offset:1200]\r[00:00.600]过早\r[00:03][00:04]回声\r[00:05]\r[2200,500](2200,500,0)潮';
  assert.ok(core.hasTiming(text));
  const timed = open(text, 'timed');
  assert.deepEqual(times(timed), [1, 1.8, 2.8]);
  assert.deepEqual(timed.lines.map(l => l.text), ['潮', '回声', '回声']);
  assert.equal(timed.skipped, 2);
  const plain = open(text);
  assert.deepEqual(plain.lines.map(l => l.text), ['过早', '回声', '潮']);
  assert.equal(plain.skipped, 1);
  assert.equal(open('[ti:以此为正文]').lines[0].text, '[ti:以此为正文]');
  const capped = open('[00:01][00:03]潮声\n'.repeat(500) + '[5000,500](5000,500,0)浪', 'timed');
  assert.deepEqual(core.summary(capped), { marked: 1000, pending: 0, skipped: 1 });
});

test('legacy v1 drafts protect surviving marks and compare at export precision', () => {
  const draft = { text: '青瓦', parsedText: '青瓦', sync: true, lines: [{ text: '青瓦', t: 1.2467 }] };
  const damaged = core.restore({ ...draft, undo: [{ index: 99, previous: null }] });
  assert.equal(damaged.undo.length, 0);
  assert.equal(core.compile({ ...damaged, text: '新瓦' }, 'plain').replaceMarks, true);
  const old = core.restore({ ...draft, undo: [{ index: 0, previous: null }] });
  const clean = core.signature(old);
  core.undo(old);
  assert.notEqual(core.signature(old), clean);
  core.redo(old);
  assert.equal(core.signature(old), clean);
});
