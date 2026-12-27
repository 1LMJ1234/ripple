'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../../../listening-stats-core');
const source = name => fs.readFileSync(require.resolve('../../../listening-stats-' + name + '.js'), 'utf8');
const event = (id, t) => ({ id, t, title: '小径', artist: '橡树' });
const local = (y, m, d) => +new Date(y, m - 1, d);

function checkEvents() {
  const t = local(2024, 3, 1), first = event('a', t);
  const rows = [first, event('a', t - 1), { ...first }, event('a', t + 1), event('b', t), event('bad', 1e18)];
  const stats = Core.aggregate(rows, { now: t + 1, days: 2 });
  assert.equal(stats.total, 4);
  assert.deepEqual(stats.days, [{ day: '2024-02-29', count: 1 }, { day: '2024-03-01', count: 3 }]);
  assert.deepEqual(stats.span, { from: t - 1, to: t + 1 });
  assert.deepEqual(stats.topTracks.map(row => row.count), [3, 1]);
  assert.equal(stats.topArtists[0].count, 4);
  const normalized = Core.normalize({ events: rows }).events;
  assert.equal(normalized.length, 4);
  assert.equal(Core.append(normalized, first), normalized);
  assert.equal(Core.append(normalized, event('bad', 1e18)), normalized);
  assert.equal(Core.append(normalized, event('a', t + 2)).length, 5);
  const full = Array.from({ length: 2000 }, (_, i) => event('x', t + i));
  assert.deepEqual(Core.normalize({ events: [...full, full[1]] }).events, full);
  assert.equal(Core.append(full, full[0]), full);
  const missing = { id: 'a', t: t - 1 };
  assert.equal(Core.aggregate([missing, first]).topTracks[0].artist, first.artist);
  assert.equal(missing.artist, undefined);
}

// Load both browser modules with a local clock, an in-memory store and an inert hidden panel.
function session(now, initial = null) {
  let value = initial, reads = 0, writes = 0, timer, undo, privateMode = false;
  const nodes = new Map(), actions = [];
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, new EventTarget());
    return nodes.get(id);
  };
  get('statsStudio').hidden = true;
  const document = new EventTarget();
  document.getElementById = get;
  const key = 'ripple-listening-log';
  const window = { ExperienceTools: { canRecord: () => !privateMode } };
  const context = vm.createContext({
    window, document,
    Date: class extends Date { static now() { return now; } },
    setTimeout(fn, delay) { timer = { fn, delay }; },
    localStorage: {
      getItem(k) { assert.equal(k, key); reads++; return value; },
      setItem(k, v) { assert.equal(k, key); writes++; value = v; }
    },
    FeatureStudios: { register() {} },
    state: { tracks: [{ id: 'removed', sourceUnavailable: true }, { id: 'ready' }] },
    switchView(view) { actions.push(view); },
    selectTrack(index, play) { actions.push([index, play]); },
    toast(message, options) { undo = options?.action; actions.push(message); }
  });
  for (const name of ['core', 'ui']) vm.runInContext(source(name), context);
  document.dispatchEvent(new Event('DOMContentLoaded'));
  return {
    clickTrack(trackId) {
      const tracks = get('statsTopTracks');
      tracks.closest = () => ({ dataset: { trackId } });
      tracks.dispatchEvent(new Event('click'));
      return actions.splice(0);
    },
    record(id) { window.ListeningStatsUI.record({ id }); },
    privacy(enabled) { privateMode = enabled; },
    clear() { get('statsClear').dispatchEvent(new Event('click')); },
    undo() { undo(); },
    nextDay() { now += timer.delay; timer.fn(); },
    get badge() { return get('quickStatsMeta').textContent; },
    get delay() { return timer.delay; },
    get value() { return value; },
    get io() { return [reads, writes]; }
  };
}

function checkStorage() {
  const now = local(2027, 1, 1) - 1;
  const log = session(now, JSON.stringify({ version: 1, events: [event('old', local(2026, 12, 25))] }));
  assert.equal(log.delay, 1);
  assert.deepEqual(log.clickTrack('missing'), ['这首歌已不在曲库中']);
  assert.deepEqual(log.clickTrack('removed'), ['来源已移除，收听记录已保留']);
  assert.deepEqual(log.clickTrack('ready'), ['player', [1, true]]);
  log.privacy(true);
  const before = log.io;
  log.record('private');
  assert.deepEqual(log.io, before);
  log.privacy(false);
  log.record('same');
  log.record('same');
  log.record('other');
  assert.equal(log.io[1], 2);
  assert.equal(log.badge, '累计 3 次 · 近 7 天 3 次');
  log.nextDay();
  assert.equal(log.badge, '累计 3 次 · 近 7 天 2 次');
  log.clear();
  assert.equal(JSON.parse(log.value).events.length, 0);
  log.record('same');
  log.undo();
  assert.deepEqual(JSON.parse(log.value).events.map(e => e.id), ['old', 'same', 'other', 'same']);
  assert.equal(log.badge, '累计 4 次 · 近 7 天 3 次');
  for (const bad of ['{', '{"events":{}}', 'null']) {
    const broken = session(now, bad);
    broken.record('new');
    broken.clear();
    assert.equal(broken.value, bad);
    assert.equal(broken.io[1], 0);
    assert.match(broken.badge, /无法读取/);
  }
}

const zone = process.env.TZ;
try {
  process.env.TZ = 'Asia/Shanghai';
  checkEvents();
  checkStorage();
  process.env.TZ = 'America/New_York';
  checkEvents();
  checkStorage();
  for (const [m, d, hours] of [[3, 10, 23], [11, 3, 25]]) {
    const midnight = local(2024, m, d), next = local(2024, m, d + 1);
    assert.equal(session(midnight).delay, hours * 3600000);
    const rows = [midnight - 1, midnight, next - 1, next].map(t => event('x', t));
    assert.deepEqual(Core.aggregate(rows, { now: next, days: 3 }).days.map(day => day.count), [1, 2, 1]);
  }
  console.log('Stats passed: leap day, year rollover, 23/25 h days, event identity, cap, privacy, clear/undo, malformed storage, unavailable source.');
} finally {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
}
