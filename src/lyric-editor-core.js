(function (root) {
  'use strict';
  const MAX_LRC_LINES = 1000;
  const MAX_PLAIN_LINES = 500;
  // 厘秒浮点回差校正：(cs/100)*100 可能落在整数下方极小处，floor 前补一个远小于 1 厘秒的量
  const CS_EPS = 1e-6;
  // 时间标签：分钟可超两位，秒 1-2 位，小数可选（1-3 位，精确模式保留毫秒）
  const TIME_TAG = /^\s*\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
  const WORD_TAG = /<(\d+):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
  // 元数据 offset 标签：整行只含它时生效，单位毫秒，正数整体提前
  const OFFSET_TAG = /^\[offset:\s*([+-]?\d+(?:\.\d+)?)\s*\]$/i;

  // 秒 → 厘秒整数（截断）
  const centisecs = t => Math.floor(t * 100 + CS_EPS);

  const millis = tag => (Number(tag[1]) * 60 + Number(tag[2])) * 1000 + Number((tag[3] || '').padEnd(3, '0'));

  const clockMs = seconds => Math.round(seconds * 1000);
  const validTime = t => Number.isFinite(t) && t >= 0 && Number.isSafeInteger(clockMs(t));

  // The last valid offset applies to the entire file, even after the cue limit.
  function readOffset(lines, precise) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const match = OFFSET_TAG.exec(lines[i].trim());
      if (!match) continue;
      const ms = Number(match[1]);
      const offset = precise ? Math.round(ms) : Math.round(ms / 10) * 10;
      if (Number.isSafeInteger(offset)) return offset;
    }
    return 0;
  }

  function inlineWords(text, start) {
    const tags = Array.from(text.matchAll(WORD_TAG));
    if (!tags.length) return { text: text.trim() };
    const words = [];
    let from = start, cursor = 0;
    for (const tag of tags) {
      const to = millis(tag), fragment = text.slice(cursor, tag.index);
      if (fragment) words.push({ text: fragment, from, to });
      from = to;
      cursor = tag.index + tag[0].length;
    }
    const tail = text.slice(cursor);
    if (tail) words.push({ text: tail, from, to: null });
    return { text: text.replace(WORD_TAG, '').trim(), words };
  }

  function parseLrc(text, { precise = false } = {}) {
    if (typeof text !== 'string') return [];
    const lines = text.split(/\r\n|\r|\n/);
    const offsetMs = readOffset(lines, precise);
    const rows = [];
    for (const raw of lines) {
      let rest = raw.replace(/^\s+/, ''), times = null, m;
      while ((m = rest.match(TIME_TAG))) {
        rest = rest.slice(m[0].length);
        const ms = millis(m);
        if (Number.isSafeInteger(ms)) (times || (times = [])).push(ms);
      }
      // 无时间标签（元数据/纯文本/畸形）或标签后跟非时间标签的行整行忽略；只有标签没有文本也忽略
      if (!times || (!precise && rest.charAt(0) === '[')) continue;
      const entry = inlineWords(rest, times[0]);
      if (!entry.text) continue;
      for (const time of times) {
        if (rows.length >= MAX_LRC_LINES) break;
        if (time < offsetMs || !Number.isSafeInteger(time - offsetMs)) continue;
        rows.push({ time, text: entry.text, words: entry.words, shift: time - times[0] });
      }
      if (rows.length >= MAX_LRC_LINES) break;
    }
    rows.sort((a, b) => a.time - b.time);
    let nextIndex = 0;
    return rows.map(({time, text, words, shift}) => {
      const t = ((precise ? time : Math.floor(time / 10) * 10) - offsetMs) / 1000;
      const row = {t, text};
      if (!words?.length) return row;
      // Match times to the original tag before shifting a repeated chorus.
      const final = words.at(-1);
      const lastStart = final.from + shift;
      // Simultaneous lines (e.g. a translation) are not a word boundary.
      while (nextIndex < rows.length && rows[nextIndex].time <= time) nextIndex++;
      const next = rows[nextIndex]?.time;
      const tail = Math.max(lastStart, Math.min(lastStart + 760, next ?? Infinity));
      let previous = time;
      const clocks = [];
      for (const {text, from, to} of words) {
        const start = from + shift;
        const end = to === null ? tail : to + shift;
        if (!Number.isSafeInteger(start - offsetMs) || !Number.isSafeInteger(end - offsetMs)
          || start < previous || end < start) return row;
        clocks.push({text, startTime:(start - offsetMs) / 1000, endTime:(end - offsetMs) / 1000});
        // Separate end/start tags can encode an overlap, as in YRC.
        previous = start;
      }
      row.words = clocks;
      return row;
    });
  }

  function parseYrc(text) {
    if (typeof text !== 'string') return [];
    const rows = [];
    const lines = text.split(/\r\n|\r|\n/);
    const offsetMs = readOffset(lines, true);
    for (const raw of lines) {
      const row = /^\s*\[(\d+),(\d+)\](.*)$/.exec(raw);
      if (!row) continue;
      const time = Number(row[1]) - offsetMs, end = time + Number(row[2]);
      if (time < 0 || !Number.isSafeInteger(end) || end <= time) continue;
      const words = Array.from(row[3].matchAll(/\((\d+),(\d+),\d+\)(.*?)(?=\(\d+,\d+,\d+\)|$)/g), match => ({
        text:match[3], startTime:(Number(match[1]) - offsetMs) / 1000,
        endTime:(Number(match[1]) - offsetMs + Number(match[2])) / 1000
      })).filter(word => word.text);
      const text = words.map(word => word.text).join('').trim();
      if (!text || words.some((word, index) => word.startTime < time / 1000 || clockMs(word.endTime) > end + 100
        || (index && word.startTime < words[index - 1].startTime))) continue;
      rows.push({t:time / 1000, text, words});
      if (rows.length >= MAX_LRC_LINES) break;
    }
    return rows.sort((a, b) => a.t - b.t);
  }

  function parsePlainLines(text) {
    if (typeof text !== 'string') return [];
    const out = [];
    for (const raw of text.split(/\r\n|\r|\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (out.length >= MAX_PLAIN_LINES) break;
      out.push({ t: null, text: line });
    }
    return out;
  }

  function serializeLrc(lines, { precise = false } = {}) {
    if (!Array.isArray(lines)) return '';
    const rows = lines
      .filter(l => l && validTime(l.t))
      .map(l => ({ t: l.t, text: typeof l.text === 'string' ? l.text : '', words:l.words }));
    rows.sort((a, b) => a.t - b.t);
    return rows.map(row => {
      const digits = precise || row.words?.length ? 3 : 2, unit = 10 ** digits;
      const timestamp = value => {
        const total = digits === 3 ? clockMs(value) : centisecs(value);
        return String(Math.floor(total / unit / 60)).padStart(2, '0') + ':' +
          String(Math.floor(total / unit) % 60).padStart(2, '0') + '.' + String(total % unit).padStart(digits, '0');
      };
      // Compare at the same precision as export, including older floating-point drafts.
      const valid = Array.isArray(row.words) && row.words.length && row.words.every((word, i) =>
        typeof word?.text === 'string' && validTime(word.startTime) && validTime(word.endTime)
        && clockMs(word.startTime) >= clockMs(i ? row.words[i - 1]?.startTime : row.t)
        && clockMs(word.endTime) >= clockMs(word.startTime))
        && row.words.map(word => word.text).join('').trim() === row.text.trim();
      const label = valid ? row.words.map(({text, startTime, endTime}) =>
        '<' + timestamp(startTime) + '>' + text + '<' + timestamp(endTime) + '>').join('') : row.text;
      return '[' + timestamp(row.t) + ']' + label;
    }).join('\n');
  }

  function stamp(lines, index, seconds) {
    if (!Array.isArray(lines)) return lines;
    if (!Number.isInteger(index) || index < 0 || index >= lines.length) return lines;
    if (!validTime(seconds)) return lines;
    const next = lines.slice();
    const line = next[index];
    // Move the entire cue on the editor's integer millisecond grid. Subtracting
    // two floating second values can otherwise move the first word before t.
    const target = clockMs(seconds), delta = target - clockMs(line.t ?? 0);
    next[index] = {...line, t:target / 1000};
    if (line.words?.length) next[index].words = line.words.map(word => ({
      ...word, startTime:(clockMs(word.startTime) + delta) / 1000,
      endTime:(clockMs(word.endTime) + delta) / 1000
    }));
    return next;
  }

  function undoStamp(lines,cursor,previous=null){
    if(!Array.isArray(lines)||!Number.isInteger(cursor)||cursor<1||cursor>lines.length)return lines;
    if (Number.isFinite(previous) && previous >= 0) return stamp(lines, cursor - 1, previous);
    // A line waiting for a new cue can carry word offsets relative to zero.
    const next = stamp(lines, cursor - 1, 0);
    next[cursor - 1] = { ...next[cursor - 1], t: null };
    return next;
  }
  const api = { parseLrc, parseYrc, parsePlainLines, serializeLrc, stamp, undoStamp };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricEditorCore = api;
})(typeof window === 'object' ? window : globalThis);
