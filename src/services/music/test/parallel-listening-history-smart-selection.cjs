'use strict';
// Only synthetic tracks, in-memory rule storage and a stub M3U bridge.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../../../smart-playlist-core');
const sources = require('../../../source-catalog');
const Local = { match: { sources: ['local'] } };
const ids = rows => rows.map(row => row.id);

test('source filters keep registered remote libraries out of local picks', () => {
  const catalog = Object.keys(sources.sources).map(source => ({ source, id: source }));
  catalog.push({ id: 'file' }, { id: 'migrated', source: 'qishui', sourceRemoved: true, sourceUnavailable: false });
  assert.deepEqual(ids(Core.select(catalog, Local)), ['studio', 'file', 'migrated']);
  assert.deepEqual(ids(Core.select(catalog, {})), ids(catalog));
  assert.deepEqual(ids(Core.select(catalog, { match: { sources: ['qq', 'netease'] } })), ['netease', 'qq']);
});

test('invalid and repeated IDs never consume a slot, including the first and last', () => {
  const tracks = [null, {}, { id: 6 }, { id: '  ' }, { id: 'gone', sourceUnavailable: true },
    { id: 'z' }, { id: 'z' }, { id: 'a' }, { id: 'b' }];
  assert.deepEqual(ids(Core.select(tracks, { limit: 1 })), ['z']);
  assert.deepEqual(ids(Core.select(tracks, { limit: 2 })), ['z', 'a']);
  assert.deepEqual(ids(Core.select(tracks, {})), ['z', 'a', 'b']);
  const many = Array.from({ length: 501 }, (_, index) => ({ id: String(index) }));
  assert.deepEqual(Core.select([...tracks.slice(0, 5), ...many], { limit: 500 }), many.slice(0, 500));
  for (const limit of [0, 1.5, 501]) assert.equal(Core.select(many, { limit }).length, 100);
});

test('title or album, artist, genre, hearts and multi-source filters combine in original order', () => {
  const rule = { match: { text: '  帆  ', artist: 'eve', genre: 'Folk', liked: true, sources: ['local', 'qq'] }, limit: 2 };
  const base = { title: '远帆', artist: 'EVE', genre: ['pop', 'folk'], liked: false };
  const rows = [{ id: 'y', ...base, liked: true }, { id: 'q', ...base, source: 'netease' },
    { id: 'g', ...base, genre: 'rock' }, { id: 's', ...base, artist: 'N' },
    { id: 'z', ...base, title: '清晨', album: '帆', source: 'qq' }, { id: 'a', ...base }];
  const liked = new Set(ids(rows.slice(1)));
  const before = JSON.stringify({ rows, rule });
  assert.deepEqual(ids(Core.select(rows, rule, liked)), ['z', 'a']);
  assert.equal(JSON.stringify({ rows, rule }), before);
  assert.deepEqual(Core.select(rows, rule, new Set()), []);
});

function studio(tracks) {
  const nodes = new Map(), saved = new Map(), queues = [], playback = [], exports = [], toasts = [];
  function get(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', hidden: false, addEventListener(event, handler) { this[event] = handler; },
      reset() {}, focus() {}, setAttribute(key, value) { this[key] = value; }
    });
    return nodes.get(id);
  }
  const source = get('source');
  source.dataset = { source: 'local' };
  source.classList = { contains: () => true, toggle() {} };
  const document = { getElementById: get, querySelectorAll: () => [source],
    addEventListener(event, handler) { if (event === 'DOMContentLoaded') handler(); } };
  const localStorage = { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value) };
  const state = { tracks, liked: new Set() };
  let refresh;
  vm.runInNewContext(fs.readFileSync(require.resolve('../../../smart-playlists'), 'utf8'), {
    document, state, localStorage, window: { SmartPlaylistCore: Core, ripple: { exportM3u: async payload => {
      exports.push(payload); return { reason: 'canceled' };
    } } },
    FeatureStudios: { register(_studio, _open, _close, callback) { refresh = callback; } },
    replacePlayQueue: queue => queues.push(Array.from(queue)), switchView() {},
    selectTrack: (index, autoplay) => playback.push([index, autoplay]), toast: text => toasts.push(text)
  });
  function setLimit(value, valid = true) {
    Object.assign(get('smartLimit'), { value: String(value), validity: { valid, badInput: !valid && !value } });
  }
  setLimit(100);
  refresh();
  return { get, state, queues, playback, exports, toasts, saved, refresh, setLimit };
}

test('an invalid limit blocks preview, listening and saving, even before the next preview frame', () => {
  const ui = studio([{ id: 's', title: '晨曦' }]);
  for (const invalid of ['0', '1.5', '501', '']) {
    ui.setLimit(invalid, false);
    ui.get('smartPreview').click();
    ui.get('smartListen').click();
    ui.get('smartForm').submit({ preventDefault() {} });
    ui.refresh();
    assert.deepEqual([ui.queues.length, ui.playback.length, ui.saved.size], [0, 0, 0]);
    assert.match(ui.get('smartMatchTitles').textContent, /500/);
    for (const id of ['smartPreview', 'smartListen']) assert.equal(ui.get(id).disabled, true);
  }
  for (const limit of ['1', '500', '']) {
    ui.setLimit(limit);
    ui.refresh();
    assert.equal(ui.get('smartListen').disabled, false);
  }
});

test('empty catalog, unusable matches and filters with no results have different guidance', () => {
  const ui = studio([]);
  assert.match(ui.get('smartMatchCount').textContent, /空|暂无歌曲/);
  assert.match(ui.get('smartMatchTitles').textContent, /导入|添加/);
  ui.state.tracks = [{ id: 'u', sourceUnavailable: true, title: '折纸' }];
  ui.refresh();
  assert.match(ui.get('smartMatchCount').textContent, /可用|失效|可播放/);
  ui.get('smartText').value = '飘雪';
  ui.refresh();
  assert.match(ui.get('smartMatchTitles').textContent, /条件|来源/);
  ui.get('smartListen').click();
  assert.deepEqual(ui.queues, []);
  assert.equal(ui.get('smartListen').disabled, true);
});

test('preview, queue, playback and saved export use the same picks against the latest tracks', () => {
  const ui = studio([{ id: 'u', sourceUnavailable: true }, { id: 'z', title: '纸船' },
    { id: 'z', title: '纸船' }, { id: 'a', title: '溪边' }, { id: 'b', title: '芦苇' }]);
  ui.setLimit(2);
  ui.refresh();
  assert.equal(ui.get('smartMatchTitles').textContent, '纸船  /  溪边');
  ui.get('smartPreview').click();
  ui.get('smartListen').click();
  assert.deepEqual(ui.queues, [['z', 'a'], ['a']]);
  assert.deepEqual(ui.playback, [[1, true]]);
  ui.get('smartForm').submit({ preventDefault() {} });
  const [rule] = JSON.parse(ui.saved.get('ripple-smart-playlists'));
  const run = action => ui.get('smartRules').click({ target: { closest(selector) {
    return selector === '[data-' + action + ']' ? { dataset: { [action]: rule.id } } : null;
  } } });
  ui.state.tracks = ui.state.tracks.slice(3);
  run('export');
  assert.deepEqual(Array.from(ui.exports[0].items, t => t.title), ['溪边', '芦苇']);
  ui.state.tracks = [];
  run('play');
  run('export');
  assert.equal(ui.exports.length, 1);
  assert.equal(ui.queues.length, 2);
  assert.match(ui.toasts.at(-1), /导入|添加/);
});
