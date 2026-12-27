/* Search is deliberately local. Only identifiers go to the cache reader.
 * The normalized index belongs to this window and never goes to storage. */
(function (root) {
  'use strict';
  const BATCH = 12;
  const fold = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{C}\s~]+/gu,'');
  const start = (line, ms) => Number.isFinite(line?.t) ? Math.max(0, line.t + (Number(ms) || 0) / 1000) : null;
  const source = track => ({
    id: track.id, local: Boolean(track.path), platform: track.source || '',
    remote: String(track.onlineId || (track.source && typeof track.id === 'string' && track.id.split(':')[1]) || '')
  });

  // Same priorities as loadTrackLyrics. Never fetch or use an inferred match.
  async function readBatch(requests, { offline, confirmed, cached }) {
    if (!Array.isArray(requests) || requests.length > BATCH) throw new Error('歌词读取批次过大');
    const settled = await Promise.allSettled(requests.map(async request => {
      const { id, local, platform, remote } = request || {};
      if (typeof id !== 'string' || !id || id.length > 512) return null;
      const clean = (record, origin) => {
        if (!record || record.pure || record.expired || record.allowIndex === false ||
            record.expiresAt > 0 && record.expiresAt <= Date.now()) return null;
        const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
        const lrc = text(record.lrc, 400000), ylrc = text(record.ylrc, 200000);
        if (!lrc && !ylrc) return null;
        const result = { origin, lrc, ylrc, platform: text(record.platform || platform, 32) };
        if (record.expiresAt > 0) result.expiresAt = Number(record.expiresAt);
        return result;
      };
      if (local) {
        const manual = await offline('manual-lyric:' + id);
        if (manual?.lrc) return clean(manual, 'manual');
        const match = await confirmed(id);
        if (match) return clean(match, 'confirmed');
      }
      if (platform) {
        // The public providers have a shared disk cache. Account-specific
        // servers and adapters have no reusable library lyric records.
        if (!['netease','qq','kugou'].includes(platform) || typeof remote !== 'string' ||
            !/^[\w.-]{1,100}$/.test(remote) || id !== platform + ':' + remote) return null;
        return clean(await cached(platform + '-' + remote), 'cache');
      }
      return local ? clean(await offline('local-match:' + id), 'matched') : null;
    }));
    // A bad item must not discard its neighbours or expose the reader's error details.
    return settled.map(item => item.status === 'fulfilled' ? item.value : { error:true });
  }

  // Restrict whitespace repair to consecutive LRC timestamps at the start of a line.
  const repeated = /^\uFEFF?[\t\p{Zs}]*(?:\[\d+:\d{1,2}(?:[.:]\d{1,3})?\][\t\p{Zs}]*){2,}/gmu;
  const metadata = /^\[(?:ar|ti|al|by|offset|length|re|ve|id|au|la):[^\]]*\]$/i;

  function parse(record, parser, foldedLines = new Map()) {
    if (!record) return [];
    let rows = parser.parseYrc(record.ylrc);
    if (!rows.length) {
      const lrc = typeof record.lrc === 'string' ? record.lrc : '';
      const normalized = /\][\t\p{Zs}]+\[/u.test(lrc)
        ? lrc.replace(repeated, prefix => prefix.replace(/[\t\p{Zs}]+/gu, '')) : lrc;
      rows = parser.parseLrc(normalized, { precise:true });
      if (!rows.length || rows.every(row => metadata.test(row.text))) rows = parser.parsePlainLines(normalized);
    }
    const lines = [];
    let previous, seen;
    for (const row of rows) {
      const { t } = row;
      const text = t === null ? row.text.replace(/^(?:\[\d+:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+/, '') : row.text;
      if (!text || metadata.test(text)) continue;
      // Keep every untimed occurrence. Timed parsers sort simultaneous cues together.
      if (t !== null && previous?.t === t) {
        seen ??= new Set([previous.text]);
        if (seen.has(text)) continue;
        seen.add(text);
      } else seen = null;
      // Fold a repeated chorus once per read batch, without retaining a global cache.
      let folded = foldedLines.get(text);
      if (folded === undefined) {
        folded = fold(text);
        foldedLines.set(text, folded);
      }
      lines.push({ t, text, folded });
      previous = row;
    }
    return lines;
  }

  class Index {
    constructor(read, parser) {
      this.records = new Map();
      this.read = read;
      this.parser = parser;
      this.revision = 0;
    }
    invalidate(id) {
      this.revision++;
      if (id) this.records.delete(id);
      else this.records.clear();
    }
    prune(tracks) {
      const ids = new Set(tracks.map(track => track.id));
      for (const id of this.records.keys()) if (!ids.has(id)) this.records.delete(id);
    }
    async scan(tracks, query, { current, publish, pause }) {
      const term = fold(query), revision = this.revision;
      const alive = () => revision === this.revision && current();
      if (!term || !alive()) return;
      this.prune(tracks);
      let checkpoint = performance.now(), done = 0, failed = 0;
      for (let i = 0; i < tracks.length; i += BATCH) {
        if (!alive()) return;
        const batch = tracks.slice(i, i + BATCH);
        // Match results to their original slots, even if two sources share an ID.
        const docs = [], missing = [], slots = [];
        const now = Date.now();
        for (let j = 0; j < batch.length; j++) {
          const key = source(batch[j]), old = this.records.get(key.id);
          if (old && old.local === key.local && old.platform === key.platform && old.remote === key.remote &&
              (!old.expiresAt || old.expiresAt > now)) {
            docs[j] = old;
          } else {
            slots.push(j);
            missing.push(key);
          }
        }
        if (missing.length) {
          const records = await this.read(missing);
          if (!alive()) return;
          const foldedLines = new Map();
          for (let j = 0; j < missing.length; j++) {
            const key = missing[j], record = records[j];
            if (record?.error) {
              failed++;
              this.records.delete(key.id);
              continue;
            }
            const doc = { ...key, origin:record?.origin, provider:record?.platform,
              expiresAt:record?.expiresAt || 0, lines:parse(record, this.parser, foldedLines) };
            this.records.set(key.id, doc);
            docs[slots[j]] = doc;
            if (performance.now() - checkpoint >= 5) {
              await pause();
              if (!alive()) return;
              checkpoint = performance.now();
            }
          }
        }
        const hits = [];
        for (let j = 0; j < batch.length; j++) {
          const doc = docs[j];
          if (!doc || (doc.expiresAt && doc.expiresAt <= Date.now())) continue;
          for (let index = 0; index < doc.lines.length; index++) {
            if (doc.lines[index].folded.includes(term)) hits.push({ track:batch[j], doc, index });
          }
        }
        done += batch.length;
        publish(hits, done, failed);
        if (performance.now() - checkpoint >= 5) {
          await pause();
          checkpoint = performance.now();
        }
      }
    }
  }
  const api = { fold, source, start, readBatch, parse, Index, BATCH };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricLibraryCore = api;
})(typeof window === 'object' ? window : globalThis);
