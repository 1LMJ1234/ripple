'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');
const { createNetworkTaskManager } = require('../../network-tasks');
const { MatchStore, safeId } = require('../../../advanced-store');
const { createMusicService } = require('..');
const { httpError, ERROR_CODES } = require('../errors');

const mainSource = fs.readFileSync(path.join(__dirname, '../../../main.js'), 'utf8');
const helpers = mainSource.slice(mainSource.indexOf('function advanceMatchTask('), mainSource.indexOf('function buildMusicService('));
const handlers = mainSource.slice(mainSource.indexOf("  registerMainCapability('match:get'"), mainSource.indexOf("  ipcMain.handle('settings:export'"));
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };
let passed = 0;
async function check(name, callback) { await callback(); passed++; console.log(`[PASS] ${name}`); }

function harness() {
  const sender = new EventEmitter(); let destroyed = false; sender.isDestroyed = () => destroyed;
  const calls = [], commits = [], capabilities = new Map();
  const service = { search: async () => ({ netease: [{ id: 'candidate', title: 'Current song' }] }), lyric: async () => ({ lrc: '[00:01]Current' }) };
  const store = { get: async () => null, set: async (id, match, options) => {
    if (!options.isCurrent()) { const error = new Error('stale'); error.name = 'AbortError'; throw error; }
    commits.push({ id, match }); return match;
  }, reset: async id => { commits.push({ id, reset: true }); return { ok: true }; } };
  const context = { matchTasks: createNetworkTaskManager(), matchGenerations: new Map(), matchCandidateSets: new Map(),
    localAudioPaths: new Map([['track-a', 'a.wav'], ['track-b', 'b.wav']]), safeId,
    buildMusicService: () => service, appMatchStore: () => store,
    appRecordCache: () => ({ delete: async () => {} }), cacheRecordDigest: value => value,
    cacheOfflineCover: async (_url, _key, options) => { calls.push({ coverSignal: options.signal }); return { url: 'file:///cover.png' }; },
    registerMainCapability: (name, callback) => capabilities.set(name, callback), Date, Map, Error };
  vm.createContext(context); vm.runInContext(helpers + handlers, context);
  return { context, service, store, calls, commits, sender, invoke: (name, request) => capabilities.get(name)({ sender }, request),
    destroy: () => { destroyed = true; sender.emit('destroyed'); } };
}

async function main() {
  await check('A newer query aborts actual search and discards an ignored late reply', async () => {
    const h = harness(), old = deferred(); let oldSignal;
    h.service.search = async ({ query }, { signal }) => { if (query === 'old') { oldSignal = signal; return old.promise; } return { netease: [{ id: query }] }; };
    const previous = h.invoke('match:candidates', { id: 'track-a', query: 'old' }); await tick();
    const current = await h.invoke('match:candidates', { id: 'track-a', query: 'new' });
    assert.equal(oldSignal.aborted, true); assert.equal((await previous).canceled, true);
    assert.equal(current.candidates[0].id, 'new'); old.resolve({ netease: [{ id: 'stale' }] }); await tick();
    assert.equal(h.context.matchCandidateSets.get('track-a').has('netease:stale'), false);
    assert.equal(h.context.matchTasks.pending, 0); assert.equal(h.sender.listenerCount('destroyed'), 0);
  });
  await check('Closing matching cancels one track without stopping another track query', async () => {
    const h = harness(), a = deferred(), b = deferred(), signals = new Map();
    h.service.search = async ({ query }, { signal }) => { signals.set(query, signal); return query === 'a' ? a.promise : b.promise; };
    const first = h.invoke('match:candidates', { id: 'track-a', query: 'a' });
    const other = h.invoke('match:candidates', { id: 'track-b', query: 'b' }); await tick();
    await h.invoke('match:cancel', 'track-a'); assert.equal((await first).canceled, true);
    assert.equal(signals.get('a').aborted, true); assert.equal(signals.get('b').aborted, false);
    b.resolve({ qq: [{ id: 'b' }] }); assert.equal((await other).candidates[0].id, 'b');
    a.resolve({ qq: [{ id: 'late' }] }); await tick(); assert.equal(h.context.matchTasks.pending, 0);
  });
  await check('A canceled confirmation aborts its lyric request and never commits late metadata', async () => {
    const h = harness(), lyric = deferred(); let lyricSignal;
    await h.invoke('match:candidates', { id: 'track-a', query: 'candidate' });
    h.service.lyric = (_candidate, { signal }) => { lyricSignal = signal; return lyric.promise; };
    const pending = h.invoke('match:select', { trackId: 'track-a', platform: 'netease', songId: 'candidate' }); await tick();
    await h.invoke('match:cancel', 'track-a'); assert.equal((await pending).canceled, true); assert.equal(lyricSignal.aborted, true);
    lyric.resolve({ lrc: 'Stale lyric' }); await tick(); assert.equal(h.commits.length, 0);
  });
  await check('Lyric and cover share one abort lifecycle and late covers cannot commit', async () => {
    const h = harness(), cover = deferred(); let lyricSignal, coverSignal;
    h.service.search = async () => ({ qq: [{ id: 'cover', coverUrl: 'https://y.gtimg.cn/cover.png' }] });
    await h.invoke('match:candidates', { id: 'track-a', query: 'candidate' });
    h.service.lyric = async (_candidate, { signal }) => { lyricSignal = signal; return { lrc: 'Real lyric' }; };
    h.context.cacheOfflineCover = (_url, _key, { signal }) => { coverSignal = signal; return cover.promise; };
    const pending = h.invoke('match:select', { trackId: 'track-a', platform: 'qq', songId: 'cover' }); await tick();
    assert.equal(coverSignal, lyricSignal); await h.invoke('match:cancel', 'track-a'); assert.equal(coverSignal.aborted, true);
    assert.equal((await pending).canceled, true); cover.resolve({ url: 'file:///late.png' }); await tick(); assert.equal(h.commits.length, 0);
  });
  await check('A replacement confirmation aborts the previous lyric and persists only the current selection', async () => {
    const h = harness(), old = deferred(); let oldSignal;
    h.service.search = async () => ({ netease: [{ id: 'old' }, { id: 'new' }] });
    await h.invoke('match:candidates', { id: 'track-a', query: 'candidate' });
    h.service.lyric = async (candidate, { signal }) => { if (candidate.id === 'old') { oldSignal = signal; return old.promise; } return { lrc: 'New lyric' }; };
    const previous = h.invoke('match:select', { trackId: 'track-a', platform: 'netease', songId: 'old' }); await tick();
    const current = await h.invoke('match:select', { trackId: 'track-a', platform: 'netease', songId: 'new' });
    assert.equal(current.ok, true); assert.equal((await previous).canceled, true); assert.equal(oldSignal.aborted, true);
    old.resolve({ lrc: 'Old lyric' }); await tick(); assert.equal(h.commits.length, 1); assert.equal(h.commits[0].match.songId, 'new');
  });
  await check('Pure-local confirmation and reset abort unfinished remote matching', async () => {
    for (const action of ['pure', 'reset']) {
      const h = harness(), search = deferred(); let signal;
      h.service.search = (_query, options) => { signal = options.signal; return search.promise; };
      const pending = h.invoke('match:candidates', { id: 'track-a', query: 'pending' }); await tick();
      const reply = action === 'pure' ? await h.invoke('match:select', { trackId: 'track-a', pure: true }) : await h.invoke('match:reset', 'track-a');
      assert.equal(reply.ok, true); assert.equal(signal.aborted, true); assert.equal((await pending).canceled, true);
      search.resolve({ netease: [{ id: 'stale' }] }); await tick(); assert.equal(h.context.matchCandidateSets.has('track-a'), false);
      assert.equal(h.commits.length, 1);
    }
  });
  await check('Window destruction and application close abort providers and clean pending listeners', async () => {
    for (const action of ['destroy', 'close']) {
      const h = harness(), search = deferred(); let signal;
      h.service.search = (_query, options) => { signal = options.signal; return search.promise; };
      const pending = h.invoke('match:candidates', { id: 'track-a', query: 'pending' }); await tick();
      if (action === 'destroy') h.destroy(); else h.context.cancelAllMatchTasks('shutdown');
      assert.equal((await pending).canceled, true); assert.equal(signal.aborted, true);
      search.resolve({ netease: [{ id: 'stale' }] }); await tick();
      assert.equal(h.context.matchCandidateSets.size, 0); assert.equal(h.context.matchTasks.pending, 0); assert.equal(h.sender.listenerCount('destroyed'), 0);
    }
  });
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ripple-match-cancel-'));
  try {
    await check('Queued stale confirmation is rejected before atomic replacement; current records remain valid', async () => {
      const store = new MatchStore(path.join(directory, 'matches'));
      await store.set('track', { pure: true }); const writer = store.store('track'), gate = deferred(); writer.queue = gate.promise;
      let current = true; const stale = store.set('track', { platform: 'qq', songId: 'old' }, { isCurrent: () => current });
      current = false; gate.resolve(); await assert.rejects(stale, error => error.name === 'AbortError');
      assert.equal((await store.get('track')).pure, true);
      await store.set('track', { platform: 'netease', songId: 'current' }, { isCurrent: () => true });
      assert.equal((await store.get('track')).songId, 'current');
      assert.equal(JSON.parse(fs.readFileSync(writer.target, 'utf8')).data.match.songId, 'current');
      assert.equal(JSON.parse(fs.readFileSync(writer.backup, 'utf8')).data.match.pure, true);
    });
    await check('Canceled late cover bytes are not cached and same-URL requests remain independent', async () => {
      const first = deferred(), second = deferred(), signals = []; let calls = 0;
      const service = createMusicService({ cacheDir: path.join(directory, 'covers'), fileUrlFor: file => pathToFileURL(file).href,
        fetchImpl: async (_url, options) => { signals.push(options.signal); const index = calls++; await (index ? second.promise : first.promise);
          return new Response(Buffer.from([1, 2, 3]), { headers: { 'content-type': 'image/png' } }); } });
      try {
        const a = new AbortController(), b = new AbortController(), url = 'https://y.gtimg.cn/fixture-cover.png';
        const canceled = service.cover(url, { signal: a.signal }), independent = service.cover(url, { signal: b.signal }); await tick();
        a.abort(new Error('match view closed')); await assert.rejects(canceled, /match view closed/);
        assert.equal(signals[0].aborted, true); assert.equal(signals[1].aborted, false);
        first.resolve(); await tick(); assert.equal((await service.cacheStats()).covers.files, 0);
        second.resolve(); assert.match((await independent).url, /^file:/); assert.equal((await service.cacheStats()).covers.files, 1);
        assert.equal(calls, 2);
      } finally { service.disposeCaches(); }
    });
    await check('Diagnostic provider preserves actual HTTP authorization and forwards the abort signal', async () => {
      const begin = mainSource.indexOf("      if (platform === 'netease') provider.lyric = async");
      const end = mainSource.indexOf('\n    }\n    const originalCover', begin);
      assert(begin > 0 && end > begin); const provider = {}; let seenSignal;
      vm.runInNewContext(mainSource.slice(begin, end), { platform: 'netease', provider, fixtureBase: 'http://127.0.0.1:9999/', httpError,
        global: { fetch: async (_url, { signal }) => { seenSignal = signal; return new Response('{}', { status: 403 }); } } });
      const controller = new AbortController(); await assert.rejects(provider.lyric({ id: 'private' }, { signal: controller.signal }), error => error.code === ERROR_CODES.PERMISSION_DENIED && error.status === 403);
      assert.equal(seenSignal, controller.signal);
    });
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  console.log(`[MATCH CANCELLATION] ${passed} behavioral cases passed`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
