/* Search is deliberately local. Only identifiers go to the cache reader.
 * The normalized index belongs to this window and never goes to storage. */
(function (root) {
  'use strict';
  const BATCH = 12;
  const fold = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{C}\s]+/gu,'');
  const start = (line, ms) => Number.isFinite(line?.t) ? Math.max(0, line.t + (Number(ms) || 0) / 1000) : null;
  const source = track => ({
    id: track.id, local: Boolean(track.path), platform: track.source || '',
    remote: String(track.onlineId || (track.source && track.id.split(':')[1]) || '')
  });

  // Same priorities as loadTrackLyrics. Never fetch or use an inferred match.
  async function readBatch(requests, { offline, confirmed, cached }) {
    if (!Array.isArray(requests) || requests.length > BATCH) throw new Error('歌词读取批次过大');
    return Promise.all(requests.map(async request => {
      const { id, local, platform, remote } = request || {};
      if (typeof id !== 'string' || !id || id.length > 512) return null;
      const clean = (record, origin) => {
        if (!record || record.pure || record.expired || record.allowIndex === false ||
            record.expiresAt > 0 && record.expiresAt <= Date.now()) return null;
        const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
        const lrc = text(record.lrc, 400000), ylrc = text(record.ylrc, 200000);
        return lrc || ylrc ? { origin, lrc, ylrc, platform: text(record.platform || platform, 32) } : null;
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
  }

  function parse(record, parser) {
    if (!record) return [];
    let rows = parser.parseYrc(record.ylrc);
    if (!rows.length) rows = parser.parseLrc(record.lrc, { precise: true });
    if (!rows.length) {
      rows = parser.parsePlainLines(record.lrc)
        .filter(row => !/^\[(ar|ti|al|by|offset|length|re|ve|id):[^\]]*\]$/i.test(row.text));
    }
    return rows.filter((row,i) => !i || row.text !== rows[i-1].text || row.t !== rows[i-1].t)
      .map(({ t, text }) => ({ t, text, folded: fold(text) }));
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
      let checkpoint = performance.now(), done = 0;
      for (let i = 0; i < tracks.length; i += BATCH) {
        if (!alive()) return;
        const batch = tracks.slice(i, i + BATCH);
        const missing = batch.map(source).filter(item => {
          const old = this.records.get(item.id);
          return !old || old.local !== item.local || old.platform !== item.platform || old.remote !== item.remote;
        });
        if (missing.length) {
          const records = await this.read(missing);
          if (!alive()) return;
          for (let j = 0; j < missing.length; j++) {
            const key = missing[j], record = records[j];
            this.records.set(key.id, { ...key, origin:record?.origin, provider:record?.platform, lines:parse(record, this.parser) });
            if (performance.now() - checkpoint >= 5) {
              await pause();
              if (!alive()) return;
              checkpoint = performance.now();
            }
          }
        }
        const hits = [];
        for (const track of batch) {
          const doc = this.records.get(track.id);
          doc.lines.forEach((line, index) => {
            if (line.folded.includes(term)) hits.push({ track, doc, index });
          });
        }
        done += batch.length;
        publish(hits, done);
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
