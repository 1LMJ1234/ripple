'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');
const { createHttp, redactSecrets } = require('../http');
const { createMusicService, ERROR_CODES } = require('..');
const { createNeteaseProvider } = require('../netease');
const { createQQProvider } = require('../qq');
const { createKugouProvider } = require('../kugou');
const { createAuthSessionManager } = require('../../auth-session');
const { createNetworkTaskManager } = require('../../network-tasks');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => { let resolve; let reject; const promise = new Promise((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
let passed = 0;
async function check(name, test) { await test(); passed += 1; console.log(`[PASS] ${name}`); }

async function main() {
  await check('A media probe returns when headers arrive even if body cancellation hangs', async () => {
    let closed = 0;
    const stream = createHttp({ fetchImpl: async () => ({
      status: 206, url: 'https://unit.invalid/final.mp3', headers: new Headers({ 'content-type': 'audio/mpeg' }),
      body: { cancel: () => { closed++; return new Promise(() => {}); } }
    }) });
    const result = await Promise.race([stream.probeStream('https://unit.invalid/start'),new Promise(resolve=>setTimeout(resolve,100))]);
    assert.equal(result?.finalUrl, 'https://unit.invalid/final.mp3');
    assert.equal(result.ok, true);
    assert.equal(closed, 1);
  });
  await check('HTTP authorization refusals do not switch transports; retryable failures can recover', async () => {
    for (const status of [401, 403, 429, 404]) {
      let bareRequests = 0;
      const http = createHttp({ getSessionFetch: () => async () => json({}, status), fetchImpl: async () => { bareRequests += 1; return json({}); } });
      await assert.rejects(http.fetchJson('https://unit.invalid/api', { platform: 'qq' }), (error) => {
        assert.equal(error.status, status);
        assert.equal(error.code, status === 401 ? ERROR_CODES.LOGIN_REQUIRED : status === 403 ? ERROR_CODES.PERMISSION_DENIED : status === 429 ? ERROR_CODES.RATE_LIMITED : ERROR_CODES.NOT_FOUND);
        return true;
      });
      assert.equal(bareRequests, 0);
    }
    let bareRequests = 0;
    const recovery = createHttp({ getSessionFetch: () => async () => json({}, 503), fetchImpl: async () => { bareRequests += 1; return json({ recovered: true }); } });
    assert.deepEqual(await recovery.fetchJson('https://unit.invalid/api', { platform: 'qq' }), { recovered: true });
    assert.equal(bareRequests, 1);
  });

  await check('Request timeout and explicit cancellation abort the active transport', async () => {
    let aborted = false;
    const http = createHttp({ fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); }, { once: true });
    }) });
    const timeout = http.fetchJson('https://unit.invalid/hang', { timeoutMs: 20 });
    // AbortSignal.timeout is unref'ed in Node: hold the test event loop briefly.
    await Promise.all([assert.rejects(timeout, /timeout/i), new Promise((resolve) => setTimeout(resolve, 40))]);
    assert.equal(aborted, true);
    const controller = new AbortController();
    const request = http.fetchJson('https://unit.invalid/hang', { signal: controller.signal });
    controller.abort(new Error('explicit cancel'));
    await assert.rejects(request, /explicit cancel/);
  });

  await check('Local cookies alone never prove an account; official renewal and identity do', async () => {
    const neteaseCookies = [{ name: 'MUSIC_U', value: 'credential', domain: '.music.163.com' }];
    const netease = createNeteaseProvider({ getCookies: async () => neteaseCookies, cookieHeaderFor: async () => 'MUSIC_U=credential', http: { fetchJson: async () => ({ code: 200 }) } });
    assert.equal((await netease.authStatus()).logged, false);
    const known = createNeteaseProvider({ getCookies: async () => neteaseCookies, cookieHeaderFor: async () => '', http: { fetchJson: async () => ({ code: 200, account: { id: 123 }, profile: { userId: 123, nickname: 'Fixture' } }) } });
    assert.equal((await known.authStatus()).verified, true);
    const offline = createNeteaseProvider({ getCookies: async () => neteaseCookies, http: { fetchJson: async () => { throw new Error('fetch failed'); } } });
    assert.deepEqual({ logged: (await offline.authStatus()).logged, unavailable: (await offline.authStatus()).verificationUnavailable }, { logged: false, unavailable: true });
    const cookies = [{ name: 'uin', value: 'o123456', domain: '.qq.com' }, { name: 'p_skey', value: 'local-key', domain: '.qq.com' }, { name: 'qqmusic_key', value: 'local-music-key', domain: '.qq.com' }];
    let profileRequests = 0;
    const qq = createQQProvider({ getCookies: async () => cookies, http: { fetchJson: async () => ({ code: 1 }), request: async () => { profileRequests += 1; return json({ req_0: { code: 0, data: { infoMap: { 123456: {} } } }, req_1: { code: 0, data: { map_userinfo: { 123456: { nick: 'public profile' } } } } }); } } });
    assert.equal((await qq.authStatus()).logged, false);
    assert.equal(profileRequests, 1, 'The saved key is checked; public profile alone cannot promote it');
    const verified = createQQProvider({ getCookies: async () => cookies, setCookies: async () => {}, http: {
      fetchJson: async () => ({ code: 0, music_key: 'remote-key', musicuin: 123456 }),
      request: async () => json({ req_0: { code: 0, data: { infoMap: { 123456: { vip: 1 } } } }, req_1: { code: 0, data: { map_userinfo: { 123456: { nick: 'Fixture' } } } } })
    } });
    assert.equal((await verified.authStatus()).logged, true);
    const unsupportedCtx = { getCookies: async () => [{ name: 'userid', value: '123' }, { name: 'token', value: 'saved' }, { name: 'sessionid', value: 'saved' }], http: {} };
    assert.equal((await createKugouProvider(unsupportedCtx).authStatus()).logged, false);
  });

  await check('An account switch or logout cannot accept a pending QQ key renewal', async () => {
    for (const replacement of [[], [{ name: 'uin', value: 'o654321', domain: '.qq.com' }, { name: 'p_skey', value: 'replacement', domain: '.qq.com' }]]) {
      let cookies = [{ name: 'uin', value: 'o123456', domain: '.qq.com' }, { name: 'p_skey', value: 'old', domain: '.qq.com' }];
      const pending = deferred(); let writes = 0; let profiles = 0;
      const provider = createQQProvider({ getCookies: async () => cookies, setCookies: async () => { writes += 1; }, http: {
        fetchJson: async () => pending.promise, request: async () => { profiles += 1; return json({}); }
      } });
      const status = provider.authStatus(); await tick(); cookies = replacement;
      pending.resolve({ code: 0, music_key: 'old-account-key', musicuin: '123456' });
      assert.equal((await status).logged, false);
      assert.equal(writes, 0); assert.equal(profiles, 0);
    }
  });

  await check('All three providers reach the official web fallback after a recoverable miss and preserve access refusals', async () => {
    let blocked = false;
    const fallbackCalls = [];
    const ctx = {
      getCookies: async (platform) => platform === 'kugou'
        ? [{ name: 'userid', value: '123', domain: '.kugou.com' }, { name: 'token', value: 'fixture', domain: '.kugou.com' }]
        : [],
      cookieHeaderFor: async () => blocked ? 'MUSIC_U=fixture' : '',
      sniff: async (platform) => {
        fallbackCalls.push(platform);
        return { url: 'https://example.test/official.mp3' };
      },
      http: {
        request: async () => blocked ? json({}, 403) : json({ code: 0, req_0: { code: 0, data: { midurlinfo: [] } } }),
        fetchJson: async (url) => url.includes('163.com') ? { code: 403 } : { data: blocked ? { privilege: 8 } : {} },
        probeStream: async () => ({ ok: false, status: 404 })
      }
    };
    const providers = [
      ['qq', createQQProvider(ctx), { id: 'qq-song', mediaMid: 'media-qq-song' }],
      ['netease', createNeteaseProvider(ctx), { id: '12345' }],
      ['kugou', createKugouProvider(ctx), { id: 'kg-song', extra: { hash: 'cached-hash' } }]
    ];
    for (const [, provider, payload] of providers) assert.equal((await provider.stream(payload)).via, 'official-page');
    assert.deepEqual(fallbackCalls, ['qq', 'netease', 'kugou']);
    blocked = true;
    for (const [, provider, payload] of providers) {
      await assert.rejects(provider.stream(payload), error => [ERROR_CODES.PERMISSION_DENIED, ERROR_CODES.VIP_REQUIRED].includes(error.code));
    }
    assert.equal(fallbackCalls.length, 3);
  });

  await check('Logout rejects stale verification, and failed rechecks replace prior logged state', async () => {
    const cookies = new EventEmitter();
    const sessionObject = { cookies, setUserAgent() {}, setPermissionRequestHandler() {}, flushStorageData() {}, clearStorageData: async () => {}, clearCache: async () => {} };
    let current = deferred(); const events = []; const logs = [];
    const manager = createAuthSessionManager({ session: { fromPartition: () => sessionObject }, BrowserWindow: class {}, configs: { qq: { name: 'QQ', partition: 'persist:qa', hosts: ['qq.com'] } }, getUserAgent: () => 'QA', getAuthStatus: () => current.promise, emit: (state) => events.push(state), log: (line) => logs.push(line) });
    const pending = manager.verify('qq'); await tick(); await manager.logout('qq');
    const boundary = events.length; current.resolve({ logged: true, verified: true, nickname: 'Old' });
    assert.equal((await pending).logged, false);
    assert.equal(events.slice(boundary).some((state) => state.logged), false);
    current = { promise: Promise.resolve({ logged: true, verified: true }) };
    assert.equal((await manager.verify('qq')).logged, true);
    current = { promise: Promise.reject(new Error('fetch failed MUSIC_U=private-cookie')) };
    const failed = await manager.verify('qq');
    assert.equal(failed.logged, false); assert.equal(failed.verificationUnavailable, true);
    assert.equal(logs.some((line) => line.includes('private-cookie')), false);
  });

  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ripple-online-qa-'));
  const service = createMusicService({ cacheDir, fileUrlFor: (file) => pathToFileURL(file).href, getCookies: async () => [], cookieHeaderFor: async () => '', fetchImpl: async () => { throw new Error('Unexpected network'); } });
  try {
    await check('A source lookup filters versions, preserves candidate platform IDs and never starts a stream', async () => {
      const original = { platform: 'netease', title: '城市 ＦＭ', artist: '北岸 / 蓝灯', album: '入夜', duration: 201 };
      const searched = [];
      const candidate = { id: 'same-id', title: '城市 FM', artist: '蓝灯、北岸', album: '合辑', duration: 200 };
      const qq = service.providers.qq.search;
      const kugou = service.providers.kugou.search;
      const netease = service.providers.netease.search;
      const stream = service.providers.qq.stream;
      service.providers.netease.search = async () => { throw new Error('Should skip the original platform'); };
      service.providers.qq.stream = () => { throw new Error('Should only search'); };
      service.providers.qq.search = async (query) => {
        searched.push(query);
        return [
          candidate,
          { ...candidate, id: 'alternate-album', album: '入夜', duration: 204, mediaMid: 'provider-media' },
          { ...candidate, id: 'cover', artist: '别的歌手' },
          { ...candidate, id: 'live', album: '入夜 Live' },
          { ...candidate, id: 'remix', title: '城市 FM (Remix)' },
          { ...candidate, id: 'short', duration: 27 },
          { ...candidate, id: 'unknown-length', duration: null },
          { ...candidate }
        ];
      };
      service.providers.kugou.search = async () => { throw new Error('Network timeout'); };
      try {
        const result = await service.findStreamAlternates(original);
        assert.deepEqual(searched, ['城市 ＦＭ 北岸 / 蓝灯']);
        assert.deepEqual(result.candidates.map(({ platform, id }) => [platform, id]), [['qq', 'alternate-album'], ['qq', 'same-id']]);
        assert.equal(result.candidates[0].mediaMid, 'provider-media');
        assert.deepEqual(result.unavailable, ['kugou']);
        assert.equal((await service.findStreamAlternates({ ...original, duration: 0 })).code, ERROR_CODES.INVALID_INPUT);
        assert.equal((await service.findStreamAlternates({ ...original, artist: '未知歌手' })).code, ERROR_CODES.INVALID_INPUT);
        assert.equal(searched.length, 1);
        const controller = new AbortController();
        const signals = [];
        service.providers.qq.search = service.providers.kugou.search = async (_query, { signal }) => {
          signals.push(signal);
          return new Promise(() => {});
        };
        const pending = service.findStreamAlternates({ ...original, title: '待取消' }, { signal: controller.signal });
        controller.abort();
        await assert.rejects(pending, { name: 'AbortError' });
        assert.equal(signals.length, 2);
        assert(signals.every((signal) => signal.aborted));
      } finally {
        service.providers.netease.search = netease;
        service.providers.qq.search = qq;
        service.providers.kugou.search = kugou;
        service.providers.qq.stream = stream;
      }
    });
    await check('Authorization and malformed lyric responses never become a negative lyric cache', async () => {
      let calls = 0;
      const provider = createNeteaseProvider({ getCookies: async () => [], cookieHeaderFor: async () => '', http: { fetchJson: async () => {
        calls += 1; return calls === 1 ? { code: 403 } : calls === 2 ? { code: 200 } : { code: 200, lrc: { lyric: '[00:01.00]Recovered' } };
      } } });
      service.providers.netease.lyric = provider.lyric;
      const payload = { platform: 'netease', id: '1234' };
      assert.equal((await service.lyric(payload)).code, ERROR_CODES.PERMISSION_DENIED);
      assert.equal((await service.lyric(payload)).code, ERROR_CODES.API_CHANGED);
      assert.match((await service.lyric(payload)).lrc, /Recovered/);
      assert.equal(calls, 3);
    });
    await check('Confirmed absent lyrics have a bounded cache and allow an explicit retry', async () => {
      let calls = 0;
      service.providers.netease.lyric = async () => { calls += 1; return calls === 1 ? { lrc: '' } : { lrc: '[00:02.00]New lyric' }; };
      const payload = { platform: 'netease', id: '5678' };
      assert.match((await service.lyric(payload)).error, /暂无歌词/);
      assert.match((await service.lyric(payload)).error, /暂无歌词/); assert.equal(calls, 1);
      assert.match((await service.lyric(payload, { force: true })).lrc, /New lyric/); assert.equal(calls, 2);
    });
    await check('Official timed lyrics and phonetic lines survive the provider cache', async () => {
      const ylrc='[1000,800](1000,300,0)雨(1340,460,0)音';
      const rlrc='[00:01.00]ame oto',tlrc='[00:01.00]Rain sounds';
      let calls=0;
      service.providers.netease.lyric=createNeteaseProvider({getCookies:async()=>[],cookieHeaderFor:async()=>'',http:{fetchJson:async url=>{
        calls++;
        assert.match(url,/yv=1/);
        return {code:200,yrc:{lyric:ylrc},yromalrc:{lyric:rlrc},ytlrc:{lyric:tlrc}};
      }}}).lyric;
      const request={platform:'netease',id:'991001'};
      assert.deepEqual(await service.lyric(request),{lrc:'',tlrc,ylrc,rlrc});
      assert.deepEqual(await service.lyric(request),{lrc:'',tlrc,ylrc,rlrc});
      assert.equal(calls,1);
    });
    await check('Failed search results recover immediately without hiding the failed provider', async () => {
      let calls = 0;
      service.providers.qq.search = async () => { calls += 1; if (calls === 1) throw new Error('fetch failed'); return [{ platform: 'qq', id: 'restored' }]; };
      assert.equal((await service.search({ query: 'recover', source: 'qq' })).diagnostics.qq.code, ERROR_CODES.NETWORK_ERROR);
      assert.equal((await service.search({ query: 'recover', source: 'qq' })).qq[0].id, 'restored'); assert.equal(calls, 2);
    });
    await check('Canceling one same-song stream does not cancel the other stream operation', async () => {
      let calls = 0; const pending = [];
      service.providers.qq.stream = (_payload, { signal }) => { calls += 1; const task = deferred(); pending.push(task); signal.addEventListener('abort', () => task.reject(signal.reason), { once: true }); return task.promise; };
      const firstController = new AbortController(); const secondController = new AbortController();
      const first = service.stream({ platform: 'qq', id: 'same' }, { signal: firstController.signal });
      const second = service.stream({ platform: 'qq', id: 'same' }, { signal: secondController.signal }); await tick();
      assert.equal(calls, 2); firstController.abort(new Error('first canceled'));
      await assert.rejects(first, /first canceled/);
      pending[1].resolve({ url: 'https://dl.stream.qqmusic.qq.com/fixture.mp3', verified: true });
      assert.match((await second).url, /fixture/);
    });
    await check('Validated streams reuse only the same platform, quality and session before expiry', async () => {
      for (const platform of ['netease', 'qq', 'kugou']) {
        const payload = { platform, id: 'cache-fixture', quality: 'standard' };
        const url = 'https://example.test/' + platform + '.mp3';
        let calls = 0;
        const stream = async () => ({ url, verified: true, expiresAt: Date.now() + 60_000, bitrate: ++calls });
        service.providers[platform].stream = stream;
        const cold = await service.stream(payload);
        assert.equal(cold.bitrate, 1);
        assert(cold.expiresAt > Date.now() && cold.expiresAt <= Date.now() + 60_000);
        assert.equal((await service.stream(payload)).cacheHit, true);
        assert.equal((await service.stream({ ...payload, quality: 'high' })).bitrate, 2);
        assert.equal((await service.stream({ ...payload, refresh: true })).bitrate, 3);
        service.invalidateStreamUrl(url);
        assert.equal((await service.stream(payload)).bitrate, 4);
        service.invalidatePlatform(platform);
        service.providers[platform].stream = stream;
        assert.equal((await service.stream(payload)).bitrate, 5);
        service.providers[platform].stream = async () => ({ url, verified: true, expiresAt: Date.now() - 1, bitrate: ++calls });
        assert.equal((await service.stream({ ...payload, refresh: true })).bitrate, 6);
        assert.equal((await service.stream(payload)).bitrate, 7);
      }
    });
    await check('Direct preflight warms the verified cache without changing quality or evicting it on a skipped refresh', async () => {
      const payload = { platform: 'netease', id: 'preflight-case', quality: 'high' };
      let calls = 0;
      service.providers.netease.stream = async (_payload, options) => {
        calls++;
        assert.equal(options.directOnly, true);
        return { url: 'https://unit.invalid/next.mp3', verified: true };
      };
      assert((await service.stream(payload, { preflight: true })).url);
      assert((await service.stream({ ...payload, refresh: true }, { preflight: true })).skipped);
      assert.equal((await service.stream(payload)).cacheHit, true);
      assert.equal(calls, 1);
    });
    await check('Preflight excludes webpage playback, but a direct user request can still fall back', async () => {
      let sniffs = 0;
      const provider = createNeteaseProvider({
        cookieHeaderFor: async () => '',
        sniff: async () => { sniffs++; return { url: 'https://unit.invalid/web.mp3' }; },
        http: { probeStream: async () => ({ ok: false, status: 404 }) }
      });
      const payload = { id: '123' };
      await assert.rejects(provider.stream(payload, { directOnly: true }));
      assert.equal(sniffs, 0);
      assert.equal((await provider.stream(payload)).via, 'official-page');
      assert.equal(sniffs, 1);
    });
    await check('An old session cannot publish a verified result after switching accounts', async () => {
      const pending = deferred();
      const payload = { platform: 'qq', id: 'switch-stream' };
      service.providers.qq.stream = () => pending.promise;
      const previous = service.stream(payload);
      await tick();
      service.invalidatePlatform('qq');
      service.providers.qq.stream = async () => ({ url: 'https://example.test/current.mp3', verified: true });
      assert.match((await service.stream(payload)).url, /current/);
      pending.resolve({ url: 'https://example.test/previous.mp3', verified: true });
      assert.equal((await previous).code, ERROR_CODES.LOGIN_REQUIRED);
      assert.match((await service.stream(payload)).url, /current/);
    });
    await check('Late canceled lyrics cannot publish or populate disk cache', async () => {
      const task = deferred(); let calls = 0;
      service.providers.qq.lyric = async () => { calls += 1; return calls === 1 ? task.promise : { lrc: '[00:03.00]Current' }; };
      const controller = new AbortController(); const request = service.lyric({ platform: 'qq', id: 'late' }, { signal: controller.signal }); await tick();
      for (let i = 0; calls === 0 && i < 50; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
      assert.equal(calls, 1, 'The pending provider request must be active before cancellation');
      controller.abort(new Error('view changed')); await assert.rejects(request, /view changed/);
      task.resolve({ lrc: '[00:01.00]Stale' }); await tick();
      assert.match((await service.lyric({ platform: 'qq', id: 'late' })).lrc, /Current/); assert.equal(calls, 2);
    });
    await check('Private playlist refusal is structured and never invokes scraping fallbacks', async () => {
      const cookies = [{ name: 'uin', value: 'o123456', domain: '.qq.com' }, { name: 'p_skey', value: 'local', domain: '.qq.com' }];
      let requests = 0; let scraped = 0;
      const provider = createQQProvider({ getCookies: async () => cookies, setCookies: async () => {}, scrapeQQPlaylistTracks: async () => { scraped += 1; return [{ id: 'incorrect' }]; }, http: {
        fetchJson: async () => ({ code: 0, music_key: 'remote', musicuin: '123456' }),
        request: async () => { requests += 1; return json({ req_0: { code: 4000, message: '歌单被主人设为隐私' } }); }
      } });
      service.providers.qq.playlistTracks = provider.playlistTracks;
      const result = await service.playlistTracks({ platform: 'qq', id: '201', dirId: '201', special: 'liked' });
      assert.equal(result.code, ERROR_CODES.PERMISSION_DENIED); assert.deepEqual(result.tracks, []);
      assert.equal(requests, 1); assert.equal(scraped, 0);
    });
  } finally {
    service.disposeCaches();
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
  await check('Secret redaction preserves useful diagnostics without cookies or media keys', async () => {
    const value = redactSecrets('Cookie: MUSIC_U=abc; qqmusic_key=secret&vkey=hidden token=concealed');
    for (const secret of ['abc', 'secret', 'hidden', 'concealed']) assert.equal(value.includes(secret), false);
  });
  await check('QQ official search fallback preserves metadata and never labels a filtered reply as no results', async () => {
    let filtered = false;
    const provider = createQQProvider({ getCookies: async () => [], http: {
      fetchJson: async () => { throw new Error('HTTP 500'); },
      request: async () => json({ code: 0, req_0: { code: 0, data: {
        meta: { is_filter: filtered ? -2 : 0, sum: filtered ? 0 : 1 },
        body: { song: { list: filtered ? [] : [{ mid: 'official-mid', name: 'Official', singer: [{ name: 'Artist' }],
          album: { mid: 'album', name: 'Album' }, file: { media_mid: 'media', size_128mp3: 4096 } }] } }
      } } })
    } });
    assert.equal((await provider.search('fixture'))[0].extra.mediaMid, 'media');
    filtered = true;
    await assert.rejects(provider.search('fixture'), (error) => error.code === ERROR_CODES.API_CHANGED && error.retryable);
  });
  await check('Main network tasks are sender-owned, independently canceled, and discard replaced replies', async () => {
    const manager = createNetworkTaskManager();
    const sender = new EventEmitter(); sender.isDestroyed = () => false;
    const otherSender = new EventEmitter(); otherSender.isDestroyed = () => false;
    const oldReply = deferred();
    const first = manager.run({ sender, operationId: 'lyric:current', kind: 'lyric' }, () => oldReply.promise);
    await tick(); assert.equal(manager.pending, 1);
    assert.equal(manager.cancel('lyric:current', otherSender), false);
    const foreign = await manager.run({ sender: otherSender, operationId: 'lyric:current', kind: 'lyric' }, async () => ({}));
    assert.equal(foreign.code, ERROR_CODES.PERMISSION_DENIED);
    const replaced = manager.run({ sender, operationId: 'lyric:current', kind: 'lyric' }, async () => ({ lrc: 'Current' }));
    assert.equal((await first).canceled, true); assert.equal((await replaced).lrc, 'Current');
    oldReply.resolve({ lrc: 'Old' }); await tick(); assert.equal(manager.pending, 0);
    assert.equal(sender.listenerCount('destroyed'), 0);
    const firstReply = deferred(); const secondReply = deferred();
    const independentA = manager.run({ sender, operationId: 'search:1', kind: 'search' }, () => firstReply.promise);
    const independentB = manager.run({ sender, operationId: 'search:2', kind: 'search' }, () => secondReply.promise);
    assert.equal(manager.cancel('search:1', sender), true);
    assert.equal((await independentA).canceled, true);
    secondReply.resolve({ qq: [{ id: 'same-song' }] });
    assert.equal((await independentB).qq[0].id, 'same-song');
    firstReply.resolve({ qq: [{ id: 'ignored' }] }); await tick();
    assert.equal(manager.pending, 0); assert.equal(sender.listenerCount('destroyed'), 0);
  });
  await check('Main network timeout, window destruction and task limit release timers/listeners', async () => {
    const manager = createNetworkTaskManager({ maxTasks: 2 });
    const sender = new EventEmitter(); let destroyed = false; sender.isDestroyed = () => destroyed;
    let signal;
    const timeout = await manager.run({ sender, operationId: 'search:timeout', kind: 'search', timeoutMs: 20 }, (current) => {
      signal = current; return new Promise(() => {});
    });
    assert.equal(timeout.timedOut, true); assert.equal(timeout.canceled, false); assert.equal(signal.aborted, true);
    assert.deepEqual(timeout.qq, []); assert.match(timeout.errors.network, /超时/); assert.equal(manager.pending, 0);
    const a = manager.run({ sender, operationId: 'playlist:a', kind: 'playlist' }, () => new Promise(() => {}));
    const b = manager.run({ sender, operationId: 'playlist:b', kind: 'playlist' }, () => new Promise(() => {}));
    const full = await manager.run({ sender, operationId: 'playlist:c', kind: 'playlist' }, async () => ({}));
    assert.equal(full.code, ERROR_CODES.RATE_LIMITED);
    destroyed = true; sender.emit('destroyed');
    assert.equal((await a).canceled, true); assert.equal((await b).canceled, true);
    assert.equal(manager.pending, 0); assert.equal(sender.listenerCount('destroyed'), 0);
  });
  await check('Preload network API forwards explicit task IDs without changing legacy payloads', async () => {
    const vm = require('node:vm'); const calls = []; let api;
    const ipcRenderer = { invoke: (...args) => { calls.push(args); return Promise.resolve({}); }, on() {}, removeListener() {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../../preload.js'), 'utf8'), {
      require: () => ({ contextBridge: { exposeInMainWorld: (_name, exposed) => { api = exposed; } }, ipcRenderer, webUtils: {} })
    });
    api.netSearch({ query: 'fixture', source: 'qq' }, 'search:7');
    api.netLyric({ platform: 'netease', id: '123' }, { operationId: 'lyric:123:7', force: true });
    api.playlistTracks({ platform: 'qq', id: '201' }, { operationId: 'playlist:8' });
    api.netTaskCancel('search:7');
    api.netStreamAlternates({ platform: 'qq', title: 'Fixture' }, { operationId: 'alternate:1' });
    assert.equal(calls[0][0], 'net:search'); assert.equal(calls[0][2].operationId, 'search:7');
    assert.equal(calls[1][2].force, true); assert.equal(calls[2][2].operationId, 'playlist:8');
    assert.deepEqual(calls[3], ['net:taskCancel', 'search:7']);
    assert.equal(calls[4][0], 'net:streamAlternates');
    assert.equal(calls[4][2].operationId, 'alternate:1');
  });
  console.log(`[ONLINE RELIABILITY] ${passed} behavioral cases passed`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
