(function (root) {
  'use strict';
  const MAX_LRC_LINES = 1000;
  const MAX_PLAIN_LINES = 500;
  // 厘秒浮点回差校正：(cs/100)*100 可能落在整数下方极小处，floor 前补一个远小于 1 厘秒的量
  const CS_EPS = 1e-6;
  // 时间标签：分钟可超两位，秒 1-2 位，厘秒可选（1-3 位，3 位毫秒截断为厘秒）
  const TIME_TAG = /^\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
  const WORD_TAG = /<(\d+):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
  // 元数据 offset 标签：整行只含它时生效，单位毫秒，正数整体提前
  const OFFSET_TAG = /^\[offset:\s*([+-]?\d+(?:\.\d+)?)\s*\]$/i;

  // 秒 → 厘秒整数（截断）
  const centisecs = t => Math.floor(t * 100 + CS_EPS);

  const millis = tag => (Number(tag[1]) * 60 + Number(tag[2])) * 1000 + Number((tag[3] || '').padEnd(3, '0'));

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
    let offsetMs = 0;
    const rows = [];
    for (const raw of text.split(/\r\n|\r|\n/)) {
      const om = raw.match(OFFSET_TAG);
      if (om) {
        const ms = parseFloat(om[1]);
        if (Number.isFinite(ms)) offsetMs = precise ? Math.round(ms) : Math.round(ms / 10) * 10;
        continue;
      }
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
        rows.push({ time, text: entry.text, words: entry.words, shift: time - times[0] });
      }
      if (rows.length >= MAX_LRC_LINES) break;
    }
    const ordered = rows.filter(({time}) => time >= offsetMs).sort((a, b) => a.time - b.time);
    return ordered.map(({time, text, words, shift}, index) => {
      const t = ((precise ? time : Math.floor(time / 10) * 10) - offsetMs) / 1000;
      const row = {t, text};
      if (!words?.length) return row;
      // Match times to the original tag before shifting a repeated chorus.
      const final = words.at(-1);
      const lastStart = final.from + shift;
      const next = ordered[index + 1]?.time;
      const tail = Math.max(lastStart, Math.min(lastStart + 760, next ?? Infinity));
      let previous = time;
      const clocks = [];
      for (const {text, from, to} of words) {
        const start = from + shift;
        const end = to === null ? tail : to + shift;
        if (start < previous || end < start) return row;
        clocks.push({text, startTime:(start - offsetMs) / 1000, endTime:(end - offsetMs) / 1000});
        previous = end;
      }
      row.words = clocks;
      return row;
    });
  }

  function parseYrc(text) {
    if (typeof text !== 'string') return [];
    const rows = [];
    for (const raw of text.split(/\r?\n/)) {
      const row = /^\s*\[(\d+),(\d+)\](.*)$/.exec(raw);
      if (!row) continue;
      const time = Number(row[1]), end = time + Number(row[2]);
      if (!Number.isSafeInteger(end) || end <= time) continue;
      const words = Array.from(row[3].matchAll(/\((\d+),(\d+),\d+\)(.*?)(?=\(\d+,\d+,\d+\)|$)/g), match => ({
        text:match[3], startTime:Number(match[1]) / 1000, endTime:(Number(match[1]) + Number(match[2])) / 1000
      })).filter(word => word.text);
      const text = words.map(word => word.text).join('').trim();
      if (!text || words.some((word, index) => word.startTime < time / 1000 || word.endTime > end / 1000 + .1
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
      .filter(l => l && typeof l.t === 'number' && Number.isFinite(l.t) && l.t >= 0)
      .map(l => ({ t: l.t, text: typeof l.text === 'string' ? l.text : '', words:l.words }));
    rows.sort((a, b) => a.t - b.t);
    return rows.map(row => {
      const digits = precise || row.words?.length ? 3 : 2, unit = 10 ** digits;
      const timestamp = value => {
        const total = digits === 3 ? Math.round(value * unit) : centisecs(value);
        return String(Math.floor(total / unit / 60)).padStart(2, '0') + ':' +
          String(Math.floor(total / unit) % 60).padStart(2, '0') + '.' + String(total % unit).padStart(digits, '0');
      };
      const valid = row.words?.length && row.words.every(({startTime, endTime}, i) => Number.isFinite(startTime)
        && Number.isFinite(endTime) && startTime >= (i ? row.words[i - 1].endTime : row.t) && endTime >= startTime);
      const label = valid ? row.words.map(({text, startTime, endTime}) =>
        '<' + timestamp(startTime) + '>' + text + '<' + timestamp(endTime) + '>').join('') : row.text;
      return '[' + timestamp(row.t) + ']' + label;
    }).join('\n');
  }

  function stamp(lines, index, seconds) {
    if (!Array.isArray(lines)) return lines;
    if (!Number.isInteger(index) || index < 0 || index >= lines.length) return lines;
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return lines;
    const next = lines.slice();
    const line = next[index];
    const delta = seconds - line.t;
    next[index] = {...line, t:seconds};
    if (line.words?.length) next[index].words = line.words.map(word => ({
      ...word, startTime:word.startTime + delta, endTime:word.endTime + delta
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
