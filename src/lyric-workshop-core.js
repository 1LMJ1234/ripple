/* Editing is local to a song. Neither parsing, changing the selected line nor
   moving the caret is a write to the library or to persistent storage. */
((root, build) => {
  if (typeof module === 'object' && module.exports) module.exports = build(require('./lyric-editor-core'));
  else root.LyricWorkshopCore = build(root.LyricEditorCore);
})(globalThis, (lyrics) => {
  'use strict';
  const precise = { precise: true };
  const key = id => 'lyric-workshop:draft:v1:' + id;
  const bound = (value, max) => Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : 0;
  const time = t => Number.isFinite(t) && t >= 0;
  const validLine = line => line && typeof line.text === 'string' && (line.t === null || time(line.t))
    && (line.words == null || Array.isArray(line.words) && line.words.every(word =>
      word && typeof word.text === 'string' && time(word.startTime) && time(word.endTime) && word.endTime >= word.startTime));
  const timedTag = /^\s*\[(?:\d+:\d{1,2}(?:[.:]\d{1,3})?|\d+,\d+)\]/;
  const split = text => text.split(/\r\n|\r|\n/).map(s => s.trim()).filter(Boolean);
  const hasTiming = text => timedTag.test(text) || text.split('\n').some(s => timedTag.test(s));
  function countSkipped(text, format, lines) {
    const entries = split(text);
    if (format === 'plain') return Math.max(0, entries.length - lines.length);
    const actual = entries.filter(s => !/^\[[a-z]+:.*\]$/i.test(s));
    // Repeated tags can expand one source row to multiple cues. Count text
    // with no timing independently so a repeated chorus cannot hide omissions.
    return Math.max(actual.filter(s => !timedTag.test(s)).length, actual.length - lines.length);
  }
  function restore(data) {
    if (typeof data?.text !== 'string' || !Array.isArray(data.lines) || data.lines.length > 1000 ||
        !data.lines.every(validLine)) return null;
    const { text, lines } = data;
    const parsedText = typeof data.parsedText === 'string' ? data.parsedText : '';
    const format = ['plain', 'timed'].includes(data.format) ? data.format :
      (lines.some(l => l.t === null) || !hasTiming(parsedText) ? 'plain' : 'timed');
    const undo = Array.isArray(data.undo) ? data.undo.filter(item => Number.isInteger(item?.index) &&
      item.index >= 0 && item.index < lines.length && (item.previous === null || time(item.previous))) : [];
    const start = bound(data.start, text.length);
    return {
      text, lines, parsedText, undo, format, cursor: bound(data.cursor, lines.length),
      sync: !!(data.sync && lines.length), start, end: Math.max(start, bound(data.end, text.length)),
      direction: data.direction === 'backward' ? 'backward' : 'forward',
      scroll: bound(data.scroll, 1e8), top: bound(data.top, 1e8),
      skipped: lines.length ? countSkipped(parsedText, format, lines) : 0
    };
  }
  function signature(doc) {
    return JSON.stringify([doc.text, doc.undo.length ? doc.lines.map(line => line.t) : null]);
  }
  function compile(doc, format) {
    if (doc.lines.length && doc.parsedText === doc.text && doc.format === format) return { resume: true };
    const lines = format === 'plain' ? lyrics.parsePlainLines(doc.text)
      : /^\s*\[\d+,\d+\]/m.test(doc.text) ? lyrics.parseYrc(doc.text) : lyrics.parseLrc(doc.text, precise);
    if (!lines.length) return { error: format === 'plain' ? '先输入一行歌词。' : '找不到可用时间。可改用逐句打点。' };
    if (format === 'plain') {
      // Re-timing a timed lyric must not save the old timestamp as part of the visible line.
      for (const line of lines) {
        if (timedTag.test(line.text)) {
          const old = lyrics.parseLrc(line.text, precise)[0] || lyrics.parseYrc(line.text)[0];
          if (old) {
            const shifted = lyrics.stamp([old], 0, 0)[0];
            Object.assign(line, shifted, { t: null });
          }
        }
      }
    }
    const skipped = countSkipped(doc.text, format, lines);
    return { replaceMarks: doc.undo.length > 0, next: {
      format, lines, parsedText: doc.text, cursor: 0, undo: [], top: 0, skipped
    }};
  }
  function mark(doc, seconds) {
    const index = doc.cursor;
    if (!time(seconds) || !doc.lines[index]) return;
    doc.undo.push({ index, previous: doc.lines[index].t });
    doc.lines = lyrics.stamp(doc.lines, index, seconds);
    doc.cursor++;
    if (doc.cursor === doc.lines.length) {
      const missing = doc.lines.findIndex(line => line.t === null);
      if (missing >= 0) doc.cursor = missing;
    }
    return index;
  }
  function undo(doc) {
    const last = doc.undo.pop();
    if (!last) return;
    doc.cursor = last.index;
    doc.lines = lyrics.undoStamp(doc.lines, last.index + 1, last.previous);
    return last.index;
  }
  function summary(doc) {
    const marked = doc.lines.filter(l => time(l.t)).length;
    return { marked, pending: doc.lines.length - marked, skipped: doc.skipped };
  }
  return { key, restore, signature, compile, mark, undo, summary, split, hasTiming };
});
