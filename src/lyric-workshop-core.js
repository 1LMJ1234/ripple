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
  const time = t => Number.isFinite(t) && t >= 0 && Number.isSafeInteger(Math.round(t * 1000));
  const validLine = line => line && typeof line.text === 'string' && (line.t === null || time(line.t))
    && (line.words == null || Array.isArray(line.words) && line.words.every(word =>
      word && typeof word.text === 'string' && time(word.startTime) && time(word.endTime) && word.endTime >= word.startTime));
  const lrcTag = /^[^\S\r\n]*(?:\[\d+:\d{1,2}(?:[.:]\d{1,3})?\])+/m;
  const yrcTag = /^[^\S\r\n]*\[\d+,\d+\]/m;
  const metadata = /^\[(?:ar|ti|al|au|by|offset|length|re|ve|la|id|tool):[^\]]*\]$/i;
  const split = text => text.split(/\r\n|\r|\n/).map(s => s.trim()).filter(Boolean);
  const hasTiming = text => lrcTag.test(text) || yrcTag.test(text);
  function sourceRows(text, format) {
    const rows = split(text);
    if (format === 'plain' && !hasTiming(text)) return rows;
    return rows.filter(row => !metadata.test(row));
  }
  function countSkipped(text, format, lines) {
    let expected = 0;
    for (const row of sourceRows(text, format)) {
      // Repeated LRC tags are independent cues. Otherwise a chorus can mask
      // a missing row, a cue before zero after offset or a parser limit.
      const tags = format === 'timed' && row.match(lrcTag);
      expected += tags ? tags[0].match(/\[/g).length : 1;
    }
    return Math.max(0, expected - lines.length);
  }
  function parseTimed(text) {
    if (!yrcTag.test(text)) return lyrics.parseLrc(text, precise);
    const yrc = lyrics.parseYrc(text);
    if (!lrcTag.test(text)) return yrc;
    return lyrics.parseLrc(text, precise).concat(yrc).sort((a, b) => a.t - b.t).slice(0, 1000);
  }
  function restore(data) {
    if (typeof data?.text !== 'string' || !Array.isArray(data.lines) || data.lines.length > 1000 ||
        !data.lines.every(validLine)) return null;
    const { text, lines } = data;
    const parsedText = typeof data.parsedText === 'string' ? data.parsedText : '';
    const format = ['plain', 'timed'].includes(data.format) ? data.format :
      (lines.some(l => l.t === null) || !hasTiming(parsedText) ? 'plain' : 'timed');
    const inRange = item => Number.isInteger(item?.index) && item.index >= 0 && item.index < lines.length;
    const undo = Array.isArray(data.undo) ? data.undo.filter(item => inRange(item) &&
      (item.previous === null || time(item.previous))) : [];
    const redo = Array.isArray(data.redo) ? data.redo.filter(item => inRange(item) && time(item.t)) : [];
    const start = bound(data.start, text.length);
    return {
      text, lines, parsedText, undo, redo, format, cursor: bound(data.cursor, lines.length),
      sync: !!(data.sync && lines.length && parsedText === text),
      start, end: Math.max(start, bound(data.end, text.length)),
      direction: data.direction === 'backward' ? 'backward' : 'forward',
      scroll: bound(data.scroll, 1e8), top: bound(data.top, 1e8),
      skipped: lines.length ? countSkipped(parsedText, format, lines) : 0
    };
  }
  function hasMarks(doc) {
    // Legacy drafts may retain manual cues even if the undo stack is missing.
    return doc.undo.length > 0 || (doc.format === 'plain' && doc.lines.some(line => time(line.t)));
  }
  function signature(doc) {
    // Compare at export precision, including v1 drafts with sub-millisecond times.
    const marks = hasMarks(doc) ? [doc.parsedText, doc.format,
      doc.lines.map(line => line.t === null ? null : Math.round(line.t * 1000))] : null;
    return JSON.stringify([doc.text, marks]);
  }
  function compile(doc, format) {
    if (doc.lines.length && doc.parsedText === doc.text && doc.format === format) return { resume: true };
    const lines = format === 'plain'
      ? lyrics.parsePlainLines(sourceRows(doc.text, format)
        .filter(row => row !== row.match(lrcTag)?.[0] && row !== row.match(yrcTag)?.[0]).join('\n'))
      : parseTimed(doc.text);
    if (!lines.length) return { error: format === 'plain' ? '先输入一行歌词。' : '找不到可用时间。可改用逐句打点。' };
    if (format === 'plain') {
      // Re-timing a timed lyric must not save the old timestamp as part of the visible line.
      for (const line of lines) {
        if (hasTiming(line.text)) {
          const old = lyrics.parseLrc(line.text, precise)[0] || lyrics.parseYrc(line.text)[0];
          if (old) {
            const shifted = lyrics.stamp([old], 0, 0)[0];
            Object.assign(line, shifted, { t: null });
          }
        }
      }
    }
    const skipped = countSkipped(doc.text, format, lines);
    return { replaceMarks: hasMarks(doc), next: {
      format, lines, parsedText: doc.text, cursor: 0, undo: [], redo: [], top: 0, skipped
    }};
  }
  function applyMark(doc, index, seconds) {
    if (!time(seconds) || !Number.isInteger(index) || !doc.lines[index]) return;
    const previous = doc.lines[index].t;
    const lines = lyrics.stamp(doc.lines, index, seconds);
    if (lines === doc.lines) return;
    doc.undo.push({ index, previous });
    doc.lines = lines;
    doc.cursor = index + 1;
    if (doc.format === 'plain') {
      // Filling gaps must not overwrite earlier work. During a correction of
      // an already complete timeline, preserve ordinary sequential navigation.
      while (doc.cursor < lines.length && lines[doc.cursor].t !== null) doc.cursor++;
      if (doc.cursor === lines.length) {
        const missing = lines.findIndex(line => line.t === null);
        if (missing >= 0) doc.cursor = missing;
        else if (previous !== null) doc.cursor = index + 1;
      }
    }
    return index;
  }
  function mark(doc, seconds) {
    const index = applyMark(doc, doc.cursor, seconds);
    if (index != null) doc.redo = [];
    return index;
  }
  function undo(doc) {
    const last = doc.undo.pop();
    if (!last) return;
    const t = doc.lines[last.index].t;
    if (time(t)) doc.redo.push({ index: last.index, t });
    doc.cursor = last.index;
    doc.lines = lyrics.undoStamp(doc.lines, last.index + 1, last.previous);
    return last.index;
  }
  function redo(doc) {
    const last = doc.redo.pop();
    if (last) return applyMark(doc, last.index, last.t);
  }
  function summary(doc) {
    const marked = doc.lines.filter(l => time(l.t)).length;
    return { marked, pending: doc.lines.length - marked, skipped: doc.skipped };
  }
  return { key, restore, signature, compile, mark, undo, redo, summary, split, hasTiming };
});
