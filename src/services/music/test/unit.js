'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createMusicService, PLATFORMS } = require('..');
const { createQQProvider } = require('../qq');
const { createSniffer } = require('../sniff');
const { createHttp } = require('../http');
const { LibraryStore } = require('../../../library-store');

async function testProviderFailureIsolation() {
  assert.deepStrictEqual(PLATFORMS, ['netease', 'qq', 'kugou']);
  const service = createMusicService({
    cacheDir: path.join(os.tmpdir(), `ripple-unit-${process.pid}`),
    fileUrlFor: (file) => `file://${file}`,
    getCookies: async () => [],
    cookieHeaderFor: async () => '',
    fetchImpl: async () => { throw new Error('unexpected network access'); }
  });
  for (const platform of PLATFORMS) {
    service.providers[platform].search = async () => [{
      platform, id: `${platform}-1`, title: platform, artist: 'test', album: '', pageUrl: '', qualities: []
    }];
  }
  let kugouCalls = 0;
  service.providers.kugou.search = async () => {
    kugouCalls += 1;
    throw new Error('kugou unavailable');
  };
  const result = await service.search({ query: '隔离测试', source: 'all' });
  assert.strictEqual(result.netease.length, 1);
  assert.strictEqual(result.qq.length, 1);
  assert.strictEqual(result.kugou.length, 0);
  assert.match(result.errors.kugou, /unavailable/);
  service.providers.kugou.search = async () => {
    kugouCalls += 1;
    return [{ platform: 'kugou', id: 'kugou-recovered', title: 'recovered', artist: 'test' }];
  };
  const recovered = await service.search({ query: '隔离测试', source: 'all' });
  assert.strictEqual(kugouCalls, 2);
  assert.strictEqual(recovered.kugou[0]?.id, 'kugou-recovered');
}

async function testHttpFallbackOnRetryableStatus() {
  let sessionCalls = 0;
  let baseCalls = 0;
  const http = createHttp({
    getSessionFetch: () => async () => {
      sessionCalls += 1;
      return new Response('temporary upstream unavailable', { status: 503 });
    },
    fetchImpl: async () => {
      baseCalls += 1;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }
  });
  const result = await http.fetchJson('https://example.test/api', { platform: 'qq' });
  assert.deepStrictEqual(result, { ok: true });
  assert.strictEqual(sessionCalls, 1);
  assert.strictEqual(baseCalls, 1);

  baseCalls = 0;
  const deterministic = createHttp({
    getSessionFetch: () => async () => new Response('missing', { status: 404 }),
    fetchImpl: async () => {
      baseCalls += 1;
      return new Response('{}', { status: 200 });
    }
  });
  await assert.rejects(deterministic.fetchJson('https://example.test/missing', { platform: 'qq' }), /HTTP 404/);
  assert.strictEqual(baseCalls, 0);
}

async function testAtomicLibraryStoreRecovery() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ripple-library-store-'));
  const store = new LibraryStore(directory, { maxTracks: 5, maxBytes: 1024 * 1024 });
  const track = (id) => ({ id, title: `track-${id}`, url: `file:///${id}.mp3` });
  try {
    await store.write({ tracks: [track('a')] });
    await store.write({ tracks: [track('b')] });
    assert.deepStrictEqual(JSON.parse((await store.read('primary')).raw).map((item) => item.id), ['b']);
    assert.deepStrictEqual(JSON.parse((await store.read('backup')).raw).map((item) => item.id), ['a']);

    fs.writeFileSync(store.primaryPath, '{corrupted', 'utf8');
    assert.deepStrictEqual(JSON.parse((await store.read('backup')).raw).map((item) => item.id), ['a']);
    await store.write({ tracks: [track('c')], preserveBackup: true });
    assert.deepStrictEqual(JSON.parse((await store.read('primary')).raw).map((item) => item.id), ['c']);
    assert.deepStrictEqual(JSON.parse((await store.read('backup')).raw).map((item) => item.id), ['a']);

    await Promise.all([
      store.write({ tracks: [track('d')] }),
      store.write({ tracks: [track('e')] })
    ]);
    assert.deepStrictEqual(JSON.parse((await store.read('primary')).raw).map((item) => item.id), ['e']);
    assert.deepStrictEqual(JSON.parse((await store.read('backup')).raw).map((item) => item.id), ['d']);
    await assert.rejects(store.write({ tracks: null }), /数据无效/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

async function testNegativeLyricCacheExpires() {
  const cacheDir = path.join(os.tmpdir(), `ripple-negative-lyric-${process.pid}-${Date.now()}`);
  const service = createMusicService({
    cacheDir,
    fileUrlFor: (file) => `file://${file}`,
    getCookies: async () => [],
    cookieHeaderFor: async () => '',
    fetchImpl: async () => { throw new Error('unexpected network access'); }
  });
  let calls = 0;
  service.providers.netease.lyric = async () => {
    calls += 1;
    return calls === 1 ? { lrc: '', tlrc: '' } : { lrc: '[00:01.00]已恢复', tlrc: '' };
  };
  const first = await service.lyric({ platform: 'netease', id: 'negative-cache-test' });
  const second = await service.lyric({ platform: 'netease', id: 'negative-cache-test' });
  assert.match(first.error, /暂无歌词/);
  assert.match(second.error, /暂无歌词/);
  assert.strictEqual(calls, 1);
  const realNow = Date.now;
  const base = realNow();
  try {
    Date.now = () => base + 6 * 60 * 60 * 1000 + 100;
    const recovered = await service.lyric({ platform: 'netease', id: 'negative-cache-test' });
    assert.match(recovered.lrc, /已恢复/);
    assert.strictEqual(calls, 2);
  } finally {
    Date.now = realNow;
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
}

async function testStreamOperationCancellation() {
  const service = createMusicService({
    cacheDir: path.join(os.tmpdir(), `ripple-stream-cancel-${process.pid}`),
    fileUrlFor: (file) => `file://${file}`,
    getCookies: async () => [],
    cookieHeaderFor: async () => '',
    fetchImpl: async () => { throw new Error('unexpected network access'); }
  });
  let firstAborted = false;
  service.providers.qq.stream = (payload, { onStage, signal }) => {
    onStage(payload.id === 'first' ? 'sniff' : 'connect');
    if (payload.id === 'second') {
      return Promise.resolve({
        url: 'https://dl.stream.qqmusic.qq.com/unit-test.m4a',
        verified: true,
        quality: 'standard'
      });
    }
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => {
        firstAborted = true;
        reject(signal.reason);
      }, { once: true });
    });
  };
  const controller = new AbortController();
  const first = service.stream({ platform: 'qq', id: 'first' }, {
    operationId: 'unit-first',
    signal: controller.signal,
    onStage: () => {}
  });
  await new Promise((resolve) => setImmediate(resolve));
  const cancelReason = new Error('unit stream canceled');
  cancelReason.name = 'AbortError';
  controller.abort(cancelReason);
  await assert.rejects(first, /unit stream canceled/);
  assert.strictEqual(firstAborted, true);
  const second = await service.stream({ platform: 'qq', id: 'second' }, {
    operationId: 'unit-second',
    signal: new AbortController().signal,
    onStage: () => {}
  });
  assert.match(second.url, /unit-test\.m4a$/);

  const windows = [];
  let responseListener;
  const fakeSession = {
    fromPartition: () => ({
      webRequest: {
        onHeadersReceived: (_filter, listener) => { responseListener = listener; }
      }
    })
  };
  class FakeBrowserWindow {
    constructor() {
      this.destroyed = false;
      this.webContents = {
        setAudioMuted: () => {},
        executeJavaScript: async () => 'waiting'
      };
      windows.push(this);
    }
    loadURL() { return new Promise(() => {}); }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; }
  }
  const sniffer = createSniffer({
    session: fakeSession,
    BrowserWindow: FakeBrowserWindow,
    partitions: { qq: 'persist:test-qq' },
    getUserAgent: () => 'unit-test',
    log: () => {}
  });
  const firstSniffController = new AbortController();
  const firstSniff = sniffer.sniff('qq', 'first', '', { signal: firstSniffController.signal });
  await new Promise((resolve) => setImmediate(resolve));
  assert.strictEqual(windows.length, 1);
  firstSniffController.abort(cancelReason);
  await assert.rejects(firstSniff, /unit stream canceled/);
  assert.strictEqual(windows[0].destroyed, true);

  const secondSniffController = new AbortController();
  const secondSniff = sniffer.sniff('qq', 'second', '', { signal: secondSniffController.signal });
  await new Promise((resolve) => setImmediate(resolve));
  assert.strictEqual(windows.length, 2, '下一嗅探请求应在取消后立即取得队列');
  secondSniffController.abort(cancelReason);
  await assert.rejects(secondSniff, /unit stream canceled/);
  assert.strictEqual(windows[1].destroyed, true);

  const fallback = sniffer.sniff('qq', 'fallback');
  await new Promise((resolve) => setImmediate(resolve));
  const url = 'https://dl.stream.qqmusic.qq.com/valid.m4a';
  responseListener({ url: url.replace('valid', 'blocked'), statusCode: 403, responseHeaders: { 'Content-Type': ['audio/mp4'] } }, () => {});
  responseListener({ url: url.replace('valid', 'redirect'), statusCode: 200, responseHeaders: { 'Content-Type': ['text/html'] } }, () => {});
  responseListener({ url, statusCode: 206, responseHeaders: { 'Content-Type': ['audio/mp4'] } }, () => {});
  assert.equal((await fallback).url, url);
  assert.equal(responseListener, undefined);
  assert.equal(windows[2].destroyed, true);
}

async function testQQLikedPlaylistDirIdFallback() {
  const cookies = [
    { name: 'uin', value: 'o123456', domain: '.qq.com' },
    { name: 'p_skey', value: 'test-skey', domain: '.qq.com' },
    { name: 'qqmusic_key', value: 'test-key', domain: '.qq.com' }
  ];
  const jsonResponse = (data) => ({ ok: true, status: 200, json: async () => data });
  const http = {
    fetchJson: async (url) => url.includes('login_get_musickey')
      ? { code: 0, music_key: 'confirmed-test-key', musicuin: '123456' }
      : { code: 1 },
    request: async (_url, options) => {
      const body = JSON.parse(options.body);
      const module = body.req_0?.module;
      if (module === 'userInfo.VipQueryServer') {
        return jsonResponse({
          req_0: { code: 0, data: { infoMap: { 123456: { vip: 0 } } } },
          req_1: { code: 0, data: { map_userinfo: { 123456: { nick: '测试账号' } } } }
        });
      }
      if (module === 'music.musicasset.PlaylistBaseRead') {
        return jsonResponse({ req_0: { code: 0, data: { v_playlist: [
          { tid: 0, dirId: 201, dirName: '我喜欢', songNum: 1 }
        ] } } });
      }
      if (module === 'music.musicasset.PlaylistDetailRead') {
        return jsonResponse({ req_0: { code: 0, data: { v_songInfo: [{
          mid: 'liked-song-mid', name: '收藏歌曲', singer: [{ name: '测试歌手' }],
          album: { name: '测试专辑', mid: 'album-mid' }, file: { media_mid: 'media-mid', size_128mp3: 1024 }
        }] } } });
      }
      return jsonResponse({ req_0: { code: 1, data: {} } });
    }
  };
  const provider = createQQProvider({
    http,
    getCookies: async () => cookies,
    setCookies: async () => {},
    scrapeQQPlaylists: async () => [],
    scrapeQQPlaylistTracks: async () => []
  });
  const mine = await provider.myPlaylists();
  assert.strictEqual(mine.logged, true);
  assert.strictEqual(mine.playlists.length, 1);
  assert.deepStrictEqual(
    { id: mine.playlists[0].id, dirId: mine.playlists[0].dirId, special: mine.playlists[0].special },
    { id: '201', dirId: '201', special: 'liked' }
  );
  const detail = await provider.playlistTracks(mine.playlists[0]);
  assert.strictEqual(detail.tracks.length, 1);
  assert.strictEqual(detail.tracks[0].id, 'liked-song-mid');
}

function testWallpaperEngineNativeFlow() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(html, /data-wallpaper-layer="wallpaper"/);
  assert.match(html, /data-wallpaper-layer="hybrid"/);
  assert.match(html, /id="weLibrary"/);
  assert.match(html, /id="weInteraction"/);
  assert.match(html, /id="wallpaperInteractionExit"/);
  assert.match(renderer, /function loadWallpaperEngineLibrary/);
  assert.match(renderer, /function activateEmbeddedWallpaper/);
  assert.match(renderer, /function syncWallpaperInteraction/);
  assert.match(renderer, /function setWallpaperInteractionMode/);
  assert.match(renderer, /ripple-wallpaper-exit/);
  assert.match(renderer, /embeddedHtml/);
  assert.match(renderer, /ripple-wallpaper-audio/);
  assert.match(preload, /wallpaperEngineLibrary/);
  assert.match(preload, /wallpaperEngineActivate/);
  assert.match(mainSource, /discoverWallpaperEngineProjects/);
  assert.match(mainSource, /function prepareEmbeddedWallpaper/);
  assert.match(mainSource, /projects', 'myprojects'/);
  assert.match(mainSource, /CommandOrControl\+Shift\+W/);
  assert.doesNotMatch(mainSource, /openWallpaper/);
  assert.match(mainSource,/execFile\('reg\.exe',\['query'/);
  assert.equal([...mainSource.matchAll(/\bexecFile\s*\(/g)].length,1,'Only read-only Steam registry detection may invoke a process');
  assert.match(styles, /html\.we-native-wallpaper/);
  assert.match(styles, /body\.wallpaper-layer-only #visualizer/);
  assert.match(styles, /\.wallpaper-interaction-exit/);
  assert.doesNotMatch(styles, /wallpaper-interaction \.app-shell,[\s\S]{0,200}visibility: hidden/);
}

function testSingleInstanceGuard() {
  const main = fs.readFileSync(path.join(__dirname, '../../../main.js'), 'utf8');
  assert.match(main, /requestSingleInstanceLock/);
  assert.match(main, /app\.on\('second-instance'/);
  assert.match(main, /pendingActivation = false/);
  assert.match(main, /if \(closingApp\) return/);
  assert.match(main, /app\.on\('before-quit'/);
  assert.match(main, /mainWindow\.isMinimized\(\)/);
  assert.match(main, /mainWindow\.focus\(\)/);
}

function testShortcutGuide() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  assert.match(html, /id="shortcutGuideButton"/);
  assert.match(html, /id="shortcutOverlay"/);
  assert.match(html, /<table class="shortcut-table">/);
  assert.match(renderer, /function toggleShortcutGuide/);
  assert.match(renderer, /event\.key === '\?'/);
}

function testLibraryAudioAndThemeExpansion() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const cyber = fs.readFileSync(path.join(root, 'cyber-gl.js'), 'utf8');
  assert.match(html, /id="libraryFacet"/);
  assert.match(html, /data-library-facet="artists"/);
  assert.match(html, /data-library-facet="genres"/);
  assert.match(html, /id="likedSourceTabs"/);
  assert.match(html, /id="aiRadioStudio"/);
  assert.strictEqual((html.match(/data-radio-style="/g) || []).length, 6);
  assert.match(html, /id="recommendPlay"/);
  assert.strictEqual((html.match(/data-eq-band="/g) || []).length, 10);
  assert.strictEqual((html.match(/data-noise-preset="/g) || []).length, 12);
  assert.doesNotMatch(html, /data-scene="(?:echo|noir|museum)"/);
  assert.match(html, /data-scene="lightsea"/);
  assert.match(html, /data-scene="lunar"/);
  assert.match(html, /data-scene="gallery"/);
  assert.doesNotMatch(html, /data-scene="bloom"/);
  assert.match(renderer, /function renderLibraryGroups/);
  assert.match(renderer, /function applyAmbientPreset/);
  assert.match(renderer, /function drawLunarTide/);
  assert.match(renderer, /function drawObsidianGallery/);
  assert.match(cyber, /uniform float uTreble/);
  assert.match(cyber, /Sonic Topography mapping/);
  assert.match(cyber, /instanceRandom\(int\(aCellIndex\)\)/);
  assert.match(renderer, /function compositeCyberFrame/);
  assert.match(renderer, /oceanDeep: \{ label: '沧蓝深海'/);
  assert.match(renderer, /function spawnCyberRipple\(macroBand = 0, point = null\)/);
  assert.match(renderer, /function spawnCyberGpuMeteor/);
}

function testDesktopLyricsAndTrackProfile() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const desktopPreload = fs.readFileSync(path.join(root, 'desktop-lyrics-preload.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const desktopHtml = fs.readFileSync(path.join(root, 'desktop-lyrics.html'), 'utf8');
  assert.match(html, /id="desktopLyricsToggle"/);
  assert.match(html, /id="desktopLyricScale"/);
  assert.match(html, /id="minePlayAll"/);
  assert.match(html, /id="trackDetailOverlay"/);
  assert.match(preload, /desktopLyricsToggle/);
  assert.match(preload, /onDesktopLyricsCommand/);
  assert.match(preload, /cacheOfflineCover/);
  assert.match(mainSource, /function createDesktopLyricsWindow/);
  assert.match(mainSource, /preload: path\.join\(__dirname, 'desktop-lyrics-preload\.js'\)/);
  assert.match(mainSource, /event\.sender !== desktopLyricsWindow\.webContents/);
  assert.match(mainSource, /alwaysOnTop: true/);
  assert.match(mainSource, /setIgnoreMouseEvents/);
  assert.match(desktopHtml, /id="mainLine"/);
  assert.match(desktopHtml, /data-action="lock"/);
  assert.match(desktopHtml, /data-action="fontUp"/);
  assert.match(desktopHtml, /data-action="resize"/);
  assert.match(desktopPreload, /desktopLyricsControl/);
  assert.doesNotMatch(desktopPreload, /cacheClear|authLogout|wallpaperEngineActivate|chooseAudio/);
}

function testCacheAndQueueIntegration() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(html, /id="clearOnlineCache"/);
  assert.match(html, /id="clearOfflineCache"/);
  assert.match(html, /<button id="trackTitle"/);
  assert.match(styles, /\.track-copy #trackTitle[\s\S]*?width: fit-content/);
  assert.match(renderer, /function queueOnlineNext/);
  assert.match(renderer, /function playAllMineTracks/);
  assert.match(renderer, /url: cached\.url/);
  assert.match(renderer, /纯音乐，请欣赏/);
  assert.match(renderer, /\['netease', 'qq', 'kugou'\][\s\S]*?flatMap/);
  assert.match(preload, /cacheStats/);
  assert.match(preload, /cacheClear/);
  assert.match(mainSource, /online-media-cache/);
  assert.match(mainSource, /offline-library-cache/);
  assert.match(mainSource, /cache:clear/);
  assert.match(mainSource, /track\.coverUrl = await cacheCover\(track\.id/);
  assert.match(mainSource, /const key = cacheRecordDigest\(trackId\);[\s\S]*?appOfflineCoverCache\(\)/);
  assert.doesNotMatch(mainSource, /Buffer\.from\(trackId\)\.toString\('base64url'\)\.slice/);
  assert.match(renderer, /const MAX_PLAY_QUEUE_TRACKS = MAX_LIBRARY_TRACKS;/);
  assert.match(renderer, /const QUEUE_DRAWER_RENDER_LIMIT = 200;/);
  // Projection pagination and searching beyond the first page have behavioral
  // coverage in queue-view.js; the drawer must actually load that module.
  assert.match(html, /src="queue-view.js"/);
}

function testWorldClassExperiencePass() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const cyber = fs.readFileSync(path.join(root, 'cyber-gl.js'), 'utf8');
  assert.match(html, /id="queueDrawer"/);
  assert.match(html, /id="sceneFavoriteToggle"/);
  assert.match(html, /id="toggleComfort"/);
  assert.match(html, /id="dropOverlay"/);
  assert.match(renderer, /playQueue:/);
  assert.match(renderer, /function dequeueNextTrackIndex/);
  assert.match(renderer, /function syncSceneCuration/);
  assert.match(renderer, /function syncComfortMotion/);
  assert.match(renderer, /function trapOverlayFocus/);
  assert.match(renderer, /const MAX_LIBRARY_TRACKS = 5000/);
  assert.match(renderer, /slice\(0, MAX_LIBRARY_TRACKS\)/);
  assert.match(renderer, /function recommendedAmbientPresetName/);
  assert.match(renderer, /function buildAiRadio/);
  assert.match(renderer, /function scoreRadioTrack/);
  assert.match(renderer, /function handleRadioFeedback/);
  assert.match(renderer, /function nextRadioTrackIndex/);
  assert.match(renderer, /function suggestSceneFromTrackProfile/);
  assert.match(renderer, /audioProfile/);
  assert.match(renderer, /onlinePlayOperation/);
  assert.match(preload, /webUtils\.getPathForFile/);
  assert.match(preload, /function subscribe/);
  assert.match(mainSource, /library:importPaths/);
  assert.match(mainSource, /const LIBRARY_IMPORT_LIMIT = 5000/);
  assert.match(mainSource, /async function appCacheStats\(\)[\s\S]*?appRecordCache\('online'\)\.stats\(\)[\s\S]*?buildMusicService\(\)\.cacheStats\(\)[\s\S]*?appOfflineCoverCache\(\)\.stats\(\)/);
  assert.match(styles, /\.queue-drawer/);
  assert.match(styles, /\.drop-overlay/);
  assert.match(cyber, /valueNoise/);
  assert.match(cyber, /cellNoise/);
  assert.match(cyber, /lowLift = min\(lowLift, 7\.60 \* lowRegion\)/);
  assert.match(cyber, /midLift = min\(midLift, 5\.20 \* midRegion\)/);
  assert.match(cyber, /highLift = min\(highLift, 3\.10 \* highRegion\)/);
  assert.match(cyber, /spiral/);
}

function testStreamTimeoutExitFlow() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'services/music/index.js'), 'utf8');
  const sniffer = fs.readFileSync(path.join(root, 'services/music/sniff.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(html, /id="streamLoading" role="status" aria-live="polite"/);
  assert.match(renderer, /const STREAM_REQUEST_TIMEOUT_MS = 25000/);
  assert.match(renderer, /Promise\.race\(\[request, timeout\]\)/);
  assert.match(renderer, /function showStreamFailure/);
  assert.match(renderer, /获取音源超时，请检查网络后重试/);
  assert.match(renderer, /STREAM_FAILURE_VISIBLE_MS/);
  assert.match(renderer, /activeStreamOperationId/);
  assert.match(renderer, /setStreamStage\(data\?\.stage, data\?\.operationId\)/);
  assert.match(renderer, /function setStreamStage\(stage, operationId\) \{\s*if \(!operationId \|\| operationId !== state\.activeStreamOperationId\) return;/);
  assert.match(renderer, /netStreamCancel\?\.\(operationId, 'timeout'\)/);
  assert.match(preload, /netStreamCancel: \(operationId, reason\) => ipcRenderer\.invoke\('net:streamCancel'/);
  assert.match(mainSource, /const activeStreamOperations = new Map\(\)/);
  assert.match(mainSource, /STREAM_OPERATION_TIMEOUT_MS = 25000/);
  assert.match(mainSource, /event\.sender\.send\('net:streamProgress', \{ operationId, stage \}\)/);
  assert.match(mainSource, /ipcMain\.handle\('net:streamCancel'/);
  assert.match(mainSource, /event\.sender\.once\('destroyed', record\.onSenderDestroyed\)/);
  assert.match(service, /provider\.stream\(payload, \{ onStage, signal, operationId, directOnly: Boolean\(options\.preflight\) \}\)/);
  assert.match(sniffer, /signal\?\.addEventListener\('abort', onAbort, \{ once: true \}\)/);
  assert.match(sniffer, /if \(!sniffWindow\.isDestroyed\(\)\) sniffWindow\.destroy\(\)/);
  assert.match(styles, /\.stream-loading\.failed/);
}

function testWallpaperDisableFlow() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  assert.match(html, /id="weDisableWallpaper"/);
  assert.match(html, /关闭壁纸会保留工程文件/);
  assert.match(renderer, /function disableWallpaper/);
  assert.match(renderer, /setWallpaperLayerMode\('hybrid', false\)/);
  assert.match(renderer, /localStorage\.removeItem\('ripple-wallpaper-active-project'\)/);
  assert.match(renderer, /applyWallpaper\(\{ url: '', type: 'image' \}\)/);
}

function testFiveZeroPerformanceArchitecture() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(html, /id="startupLoaderText"/);
  assert.match(html, /id="connectivityStatus"/);
  assert.match(html, /data-frame-limit="25"/);
  assert.match(renderer, /function indexedLibraryText/);
  assert.match(renderer, /const librarySearchIndex = new WeakMap/);
  assert.match(renderer, /function hydrateLibraryCovers/);
  assert.match(renderer, /new IntersectionObserver/);
  assert.match(renderer, /function handleLibraryListAction/);
  assert.match(renderer, /function handleOnlineListAction/);
  assert.match(renderer, /ripple-active-view/);
  assert.match(renderer, /function syncConnectivityStatus/);
  assert.match(renderer, /当前设备离线，无法获取新的在线音源/);
  assert.match(styles, /content-visibility: auto/);
  assert.match(styles, /\.connectivity-status\.offline/);
}

function testFiveOneInteractionSystem() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  assert.match(html, /class="transport-cluster transport-primary" role="group"/);
  assert.match(html, /class="transport-cluster transport-intelligence" role="group"/);
  assert.match(html, /class="transport-cluster transport-utilities" role="group"/);
  assert.match(styles, /\.controls-row\s*\{[\s\S]*grid-template-columns: auto auto minmax\(0,\s*1fr\)/);
  assert.match(renderer, /UiMotion\.playbackIcon\(\$\('#playIcon'\)\)/);
  assert.match(styles, /@keyframes uiPanelContentEnter/);
  assert.match(renderer, /UiMotion\.preparePage\(previousKey, view\)/);
  assert.doesNotMatch(styles, /panelElementIn|listItemIn/);
  assert.match(styles, /body\.comfort-motion/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
}

function testFiveTwoCrossViewPlayback() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(html, /id="miniPlayer"[^>]*hidden/);
  assert.match(html, /id="miniSeek"/);
  assert.match(html, /id="miniPlay"/);
  assert.match(renderer, /function syncMiniPlayer\(\)/);
  assert.match(renderer, /state\.activeView !== 'player'/);
  const timeline = fs.readFileSync(path.join(root, 'playback-timeline.js'), 'utf8');
  assert.match(renderer, /PlaybackTimeline\.init\(\)/);
  assert.match(timeline, /bindRange\(\$\('#miniSeek'\)/);
  assert.match(timeline, /input\.addEventListener\('change'/);
  assert.match(renderer, /requestAnimationFrame\(\(\) => requestAnimationFrame/);
  assert.match(renderer, /const finishBoot = \(\) => \{\s*renderTunePanel\(\);\s*\}/);
  assert.match(renderer, /function hydratePanelTab\(tab\)/);
  assert.match(renderer, /const TUNE_DEF_INDEX = Object\.fromEntries/);
  assert.match(renderer, /trackTuneUsage = true;[\s\S]*?trackTuneUsage = false;/);
  assert.doesNotMatch(renderer, /const finishBoot = \(\) => \{[\s\S]{0,160}refreshCacheStats\(/);
  assert.match(styles, /body\.show-mini-player #libraryList/);
  assert.match(styles, /body\.comfort-motion \.mini-player/);
}

function testSixZeroListeningSession() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(html, /id="queueTabUpNext"/);
  assert.match(html, /id="queueTabHistory"/);
  assert.match(html, /id="toastAction"[^>]*hidden/);
  assert.match(html, /id="streamLoadingCancel"/);
  assert.match(renderer, /function bindQueueReorderRow/);
  assert.match(renderer, /Alt \+ ↑ \/ ↓/);
  assert.match(renderer, /function clearActiveQueueTab/);
  assert.match(renderer, /actionLabel: '撤销'/);
  assert.match(renderer, /function saveViewScroll/);
  assert.match(renderer, /function restoreViewScroll/);
  assert.match(renderer, /function cancelStreamLoading/);
  assert.match(renderer, /streamCancelGeneration/);
  assert.match(renderer, /Restoring the last track during startup is not a real listening event/);
  assert.match(renderer, /function persistPlaybackPosition/);
  assert.match(renderer, /function restorePlaybackPosition/);
  assert.match(renderer, /function clearPlaybackPosition/);
  assert.match(renderer, /ripple-resume-positions/);
  assert.match(styles, /\.queue-row\.drag-target/);
  assert.match(styles, /--workflow-focus/);
}

function testSixZeroOneLyricReadability() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(html, /id="lyricScaleImmersive"[^>]*min="90"[^>]*max="180"/);
  assert.match(html, /id="lyricScaleLite"[^>]*min="90"[^>]*max="180"/);
  assert.match(renderer, /const LYRIC_EMPTY_COPY/);
  assert.match(renderer, /miniLyric\.classList\.add\('show', 'is-status'\)/);
  assert.match(renderer, /const index = Math\.max\(0, timelineIndex\)/);
  assert.match(renderer, /immersive \? 340 : 260/);
  assert.match(renderer, /ripple-always-lyric'\) !== '0'/);
  assert.match(renderer, /if \(hidden\) \{\s*state\.lyricIndex = -2;\s*updateLyricsDisplay\(\);/);
  assert.match(styles, /body\.stage-short #playerView \.track-copy \.mini-lyric/);
  assert.match(styles, /body\.stage-narrow \.cover-wrap \{ width: var\(--adaptive-cover\); \}/);
  assert.match(styles, /body\.focus-hide:not\(\.lite\) \.focus-lyric\.has-text/);
}

function testPlaybackReliabilityRegressions() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.match(renderer, /function bindQueueReorderRow[\s\S]*?event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*moveQueueItem/);
  assert.match(renderer, /function keyboardShortcuts\(event\)\s*\{[\s\S]{0,180}?if \(event\.defaultPrevented\) return;/);
  assert.match(renderer, /async function restoreStreamPosition\(trackId, position, selectionGeneration[^)]*\)[\s\S]*?audio\.currentTime\s*=/);
  assert.match(renderer, /async function refreshOnlineTrackStream\(track, options = \{\}\)[\s\S]*?const restoreAt = [^\n]*publishedMedia\(\)\.position[\s\S]*?audio\.src = track\.url;[\s\S]*?await restoreStreamPosition\(key, restoreAt, selectionGeneration\)/);
  assert.match(renderer, /await restoreStreamPosition\(key, restoreAt, selectionGeneration\)[\s\S]*?state\.trackSelectionGeneration !== selectionGeneration\) return false/);
  assert.match(renderer, /window\.addEventListener\('beforeunload', \(\) => \{[\s\S]*?window\.NarrativeScenes\?\.deactivate\(\);[\s\S]*?state\.playbackEngine\?\.destroy\(\);\s*\}\);/);
  assert.doesNotMatch(renderer, /window\.addEventListener\('beforeunload', \(\) => \{[\s\S]*?(?:forceContextLoss|NarrativeScenes\?\.dispose\()[\s\S]*?state\.playbackEngine\?\.destroy\(\);/);
  assert.match(renderer, /function setPlaybackIntent\(wanted, options = \{\}\)/);
  assert.match(renderer, /function handleAutoAdvanceFailure\(track\)[\s\S]*?session\.failures >= 3/);
  assert.match(renderer, /function recoverPendingOnlinePlayback[\s\S]*?playbackIntentGeneration[\s\S]*?schedulePendingPlaybackRecovery/);
  assert.match(renderer, /function scheduleRenderTick[\s\S]*?delay - 2/);
  assert.match(renderer, /state\.nextRenderAt \+= targetFrameMs/);
  assert.match(renderer, /glassSceneRevision \+= 1/);
  assert.match(renderer, /sceneRevision: state\.glassSceneRevision/);
  assert.match(renderer, /function appendMineDetailRows[\s\S]*?state\.mineDetailRows\.slice\(start, end\)/);
  assert.match(renderer, /function appendSheetRows[\s\S]*?sheetRows\.slice\(start, end\)/);
  assert.match(renderer, /function appendLibraryTrackRows[\s\S]*?rows\.slice\(start, end\)/);
  assert.match(renderer, /function appendLibraryGroupRows[\s\S]*?libraryGroupEntries\.slice\(start, end\)/);
  assert.doesNotMatch(renderer, /renderMinePlaylistTracks\([^)]*renderLimit \+ 120/);
  assert.doesNotMatch(renderer, /renderSheetTracks\([^)]*renderLimit \+ 120/);
  assert.match(renderer, /function renderListSkeleton\(target, count = 6\)/);
  assert.match(styles, /\.list-skeleton-row/);
  assert.match(renderer, /return Math\.max\(25, Math\.min\(60, state\.frameRateLimit \|\| 60\)\)/);
  assert.match(renderer, /now - state\.qualityLastChangedAt >= 12000/);
  assert.match(renderer, /function timeCorrectedAlpha\(frameAlpha, dt = state\.dt\)/);
  assert.match(renderer, /const lowAlpha = timeCorrectedAlpha\(smoothing \* \(state\.low > state\.smoothedLow \? 3\.3 : 1\.45\), dt\)/);
  assert.match(renderer, /const alpha = timeCorrectedAlpha\(response \* \(rising \? 1 : \.48\), state\.dt\)/);
  assert.match(renderer, /function organicParticleFlow\(index, now, speed = 1\)/);
  assert.match(renderer, /function beginVisualTransition\(kind = 'scene'\)/);
  assert.match(renderer, /window\.SceneTransitions\.start\(targets, kind/);
  assert.match(renderer, /state\.parallaxX \+= \(state\.parallaxTargetX - state\.parallaxX\) \* parallaxAlpha/);
  assert.match(renderer, /const SAKURA_SIZES = \[3\.2, 4\.8, 6\.9, 9\.4\]/);
  assert.match(renderer, /const flipLight = \.64 \+ Math\.abs\(Math\.cos/);
  assert.match(renderer, /const envelope = Math\.min\(1, life \* 13, \(1 - life\) \* 11\)/);
  assert.match(renderer, /const ringTravel = 1 - Math\.pow\(1 - delayedAge, 2\.2\)/);
  assert.match(renderer, /const ringPoints = \[\]/);
  assert.match(renderer, /const portal = ctx\.createRadialGradient\(vx, vy, 0, vx, vy/);
  assert.match(renderer, /const cloudCount = state\.qualityLevel === 0 \? 3 : state\.qualityLevel === 1 \? 4 : 5/);
  assert.match(renderer, /const spectral = ctx\.createLinearGradient/);
  assert.match(renderer, /if \(!eco && depth > \.55 && index % 5 === 0\)/);
  assert.match(renderer, /const curtain = new Path2D\(\)/);
  assert.match(renderer, /const silkCore = ctx\.createRadialGradient/);
  assert.match(renderer, /const envelope = Math\.min\(1, cycle \* 12, \(1 - cycle\) \* 10\)/);
  assert.match(renderer, /const travelSpan = w \+ 180/);
  assert.match(renderer, /organicParticleFlow\(index \+ 211, now/);
  assert.match(renderer, /const galaxyArmSteps = state\.qualityLevel === 0 \? 24 : state\.qualityLevel === 1 \? 34 : 44/);
  assert.match(renderer, /const ringSpine = new Path2D\(\)/);
  assert.match(renderer, /organicParticleFlow\(index \+ 307, now/);
  assert.match(renderer, /organicParticleFlow\(index \+ 349, now/);
  assert.match(renderer, /coverSourceUrl/);
  assert.match(renderer, /async function runScopedCacheMutation[\s\S]*?cacheMutationJobs/);
  assert.match(renderer, /async function clearCacheScope[\s\S]*?Promise\.allSettled\(\[\.\.\.state\.cacheMutationJobs\[normalizedScope\]\]\)/);
  assert.match(mainSource, /async function runCacheMutation[\s\S]*?cacheMutationJobs/);
  assert.match(mainSource, /async function clearAppCache[\s\S]*?cacheClearingScopes\.add\(scope\)[\s\S]*?Promise\.allSettled\(\[\.\.\.cacheMutationJobs\[scope\]\]\)/);
  assert.match(renderer, /async function loadTrackLyrics\(track\)[\s\S]*?try \{[\s\S]*?\} catch \(error\) \{\s*if \(token !== state\.lyricToken[\s\S]*?setLyrics\(\[\], navigator\.onLine/);
  assert.match(html, /<div(?=[^>]*id="lyricStage")(?=[^>]*role="dialog")(?=[^>]*aria-modal="true")(?=[^>]*\binert\b)[^>]*>/);
  assert.match(html, /<aside(?=[^>]*id="queueDrawer")(?=[^>]*role="dialog")(?=[^>]*aria-modal="true")(?=[^>]*\binert\b)[^>]*>/);
  assert.match(renderer, /stage\.inert = !open/);
  assert.match(renderer, /function openPlayQueue\([\s\S]*?const drawer = \$\('#queueDrawer'\);[\s\S]*?drawer\.inert = false/);
  assert.match(renderer, /function closePlayQueue\([\s\S]*?\$\('#queueDrawer'\)\.inert = true/);
}

function testLibraryFacetsAndSettingsBackup() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.match(html, /data-library-facet="resume"/);
  assert.match(html, /data-library-facet="added"/);
  assert.match(renderer, /state\.libraryFacet === 'resume'[\s\S]*?normalizeResumeRecord\(state\.resumePositions\?\.\[track\.id\]\)\.position >= 8/);
  assert.match(renderer, /state\.libraryFacet === 'added'[\s\S]*?Number\(b\.track\.addedAt\)/);
  assert.match(renderer, /addedAt: Number\([^)]*\.addedAt\) \|\| Date\.now\(\)/);
  assert.match(html, /id="settingsExport"/);
  assert.match(html, /id="settingsImport"/);
  assert.match(renderer, /function collectPortableSettings/);
  assert.match(renderer, /window\.ripple\.exportSettings\?\.\(settings\)/);
  assert.match(renderer, /window\.ripple\.importSettings\?\.\(\)/);
  assert.match(preload, /exportSettings: \(payload\) => ipcRenderer\.invoke\('settings:export', payload\)/);
  assert.match(preload, /importSettings: \(\) => ipcRenderer\.invoke\('settings:import'\)/);
  assert.match(mainSource, /const SETTINGS_BACKUP_SCHEMA = 'ripple\.settings\.backup'/);
  assert.match(mainSource, /ipcMain\.handle\('settings:export'/);
  assert.match(mainSource, /ipcMain\.handle\('settings:import'/);
}

function testSixThreeCinematicArchitectureSystem() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const monolith = fs.readFileSync(path.join(root, 'monolith-gl.js'), 'utf8');

  assert.match(html, /<canvas id="monolithVisualizer" aria-hidden="true"><\/canvas>/);
  assert.match(html, /<script src="monolith-gl\.js"><\/script>[\s\S]*?<script src="renderer\.js"><\/script>/);
  assert.match(monolith, /class MonolithAtriumRenderer/);
  assert.match(monolith, /constructor\(canvas, options = \{\}\)/);
  assert.match(monolith, /getContext\('webgl2'/);
  assert.match(monolith, /setVisible\(visible\)/);
  assert.match(monolith, /resize\(width, height, dpr = 1\)/);
  assert.match(monolith, /render\(params = \{\}\)/);
  assert.match(monolith, /destroy\(\)/);
  assert.match(monolith, /window\.MonolithAtriumRenderer = MonolithAtriumRenderer/);

  assert.match(html, /data-scene="sanctum"/);
  assert.doesNotMatch(html, /data-ambient-preset="curator"/);
  assert.match(html, /data-scene="eclipse"/);
  assert.match(html, /data-theme="atelier"/);
  assert.match(html, /data-theme="ivory"/);
  assert.match(html, /data-theme="abyss"/);
  assert.match(html, /data-theme="opal"/);
  assert.match(html, /data-theme="eclipse"/);
  assert.match(html, /id="motionStyleSwitch"/);
  assert.strictEqual((html.match(/data-motion-style="/g) || []).length, 3);

  const registered = require('../../../scene-registry').build([]);
  assert(registered.some(item => item.id === 'sanctum') && registered.some(item => item.id === 'eclipse'));
  assert.match(renderer, /const TUNE_DEFS = \{[\s\S]*?sanctum: \[[\s\S]*?eclipse: \[/);
  assert.match(renderer, /sanctuary: \{ label: '[^']+', theme: 'ivory', scene: 'sanctum', atmosphere: 'haze' \}/);
  assert.match(renderer, /instrument: \{ label: '[^']+', theme: 'opal', scene: 'orrery', atmosphere: 'dust' \}/);
  assert.match(renderer, /afterdark: \{ label: '[^']+', theme: 'eclipse', scene: 'eclipse', atmosphere: 'moondust' \}/);
  assert.match(renderer, /new window\.MonolithAtriumRenderer\(monolithCanvas/);
  assert.match(renderer, /function isArchitectureScene\(scene = state\.scene\)[\s\S]*?scene === 'sanctum'/);
  assert.match(renderer, /function drawArchitectureGpu\(now, intensity\)[\s\S]*?renderer\.render\(\{[\s\S]*?variant,/);
  assert.match(renderer, /const architectureRendered = isArchitectureScene\(\) && intensity > 0[\s\S]*?drawArchitectureGpu\(now, intensity\)/);
  assert.match(renderer, /if \(state\.scene === 'eclipse'\) drawVelvetEclipse\(now, intensity\)/);
  assert.match(renderer, /function drawVelvetEclipse\(now, intensity\)[\s\S]*?getTune\('eclipse', 'corona'\)/);

  assert.match(monolith, /function roundedBoxGeometry\(bevel = \.065, qualityLevel = 1\)/);
  assert.match(monolith, /const coordinates = qualityLevel === 0[\s\S]*?qualityLevel === 1/);
  assert.match(monolith, /if \(this\.meshQuality !== level && this\.architectureVao\)/);
  assert.match(monolith, /local\.xy = mat2\(cosZ, sinZ, -sinZ, cosZ\)/);
  assert.match(monolith, /addInstance\(frameX, 2\.4, z - 1\.18, 3\.78, 7\.75, \.16, 6/);
  assert.match(monolith, /const dt = clamp\(rawDt, 1 \/ 240, \.05\)/);
  assert.match(monolith, /const midSmoothing = 1 - Math\.exp\(-dt \* 5\.2\)/);
  assert.match(monolith, /gl\.vertexAttribPointer\(5, 2, gl\.FLOAT, false, stride, 10 \* 4\)/);
  assert.match(monolith, /rebuildScene\(level, variant = this\.sceneVariant\)/);
  assert.match(monolith, /\['monolith', 'sanctum', 'abyss', 'museum'\]\.includes\(variant\)/);
  assert.match(monolith, /'uIntensity', 'uDetail', 'uVariant'/);
  assert.match(monolith, /gl\.uniform1f\(uniforms\.uVariant, variantCode\)/);

  assert.match(renderer, /function rainEffectAllowed\(\) \{\s*return state\.intensity > 0 && state\.wallpaperLayerMode !== 'wallpaper';/);
  assert.match(renderer, /function rainComfortScale\(\)[\s\S]*?return reduced \? \.42 : 1;/);
  assert.match(renderer, /function syncComfortMotion\(\)[\s\S]*?state\.glassTrails\.length = 0;[\s\S]*?ensureRainRenderer\(\)\?\.setVisible\(rainEffectAllowed\(\)\)/);
  assert.match(renderer, /function setAtmosphere\(atmosphere, updatePanel = true\)[\s\S]*?rain\?\.setVisible\([\s\S]*?rainEffectAllowed\(\)\)/);
  assert.match(renderer, /function drawGlassRainGpu\(now, intensity\) \{\s*if \(!rainEffectAllowed\(\) \|\| !rainRenderer\?\.ready\)/);
  assert.match(renderer, /function drawGlassRain\(now, intensity\) \{\s*if \(!rainEffectAllowed\(\)\)/);
}

function testSixSixOneRainGlassVisibilityRecovery() {
  const root = path.join(__dirname, '../../..');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const rain = fs.readFileSync(path.join(root, 'rain-gl.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

  assert.match(rain, /this\.visibleRequested = false/);
  assert.match(rain, /applyVisibility\(\)[\s\S]*?this\.canvas\.classList\.toggle\('is-visible', visible\)/);
  assert.match(rain, /handleContextLost[\s\S]*?this\.applyVisibility\(\)/);
  assert.match(rain, /initializeGl\(\)[\s\S]*?this\.ready = true;[\s\S]*?this\.applyVisibility\(\)/);
  assert.match(rain, /this\.lastWaterAt = 0/);
  assert.match(rain, /shouldUpdateWater[\s\S]*?this\.waterRevision \+= 1/);
  assert.match(rain, /this\.upload\(2, water, effectiveWaterRevision\)/);
  assert.match(renderer, /document\.body\.classList\.toggle\('rain-atmosphere', state\.atmosphere === 'glass'\)/);
  assert.match(css, /#rainVisualizer\.is-visible \{[\s\S]*?opacity: 1;[\s\S]*?visibility: visible;/);
  assert.match(css, /body\.lite\.rain-atmosphere:not\(\.reduced-motion\):not\(\.wallpaper-layer-only\) #rainVisualizer\.is-visible/);
}

function testSixSevenContentFirstLiquidMotionSystem() {
  const root = path.join(__dirname, '../../..');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const surfaces=fs.readFileSync(path.join(root,'surface-system.js'),'utf8');
  const surfaceStyle=fs.readFileSync(path.join(root,'surface-system.css'),'utf8');

  assert.match(css, /Ripple unified design system/);
  assert.match(css, /--ui-radius-window: 26px;[\s\S]*?--ui-radius-surface: 20px;[\s\S]*?--ui-radius-card: 15px;[\s\S]*?--ui-radius-control: 13px;/);
  assert.match(css, /body\.mat-liquid \.content \.glass::before \{ content: none; \}/);
  assert.match(css, /body\.mat-liquid :is\([\s\S]*?\.sidebar,[\s\S]*?\.transport,[\s\S]*?\.effect-panel,[\s\S]*?\.queue-drawer,[\s\S]*?\.titlebar-tools[\s\S]*?\) \{/);
  assert.match(surfaces, /function stopReflection\(detach=false\)[\s\S]*?target\.getBoundingClientRect\(\)[\s\S]*?--glass-light-x[\s\S]*?liquid-engaged/);
  assert.doesNotMatch(renderer,/activeLiquidSurface|liquidPointerFrame/);
  assert.match(renderer, /classList\.remove\('app-booting'\)[\s\S]*?EntryMotion\.start\(\)/);
  assert.match(css, /body\.panel-open :is\(\.app-shell,\.content,#playerView,\.player-stage\)[\s\S]*?transform: none !important;[\s\S]*?filter: none !important;/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\] \.content \{\s*position: absolute;\s*inset: 0;/);
  assert.match(surfaceStyle,/body :is\(\.effect-panel,\.queue-drawer\)\.open \{ translate:0 0; \}/);
  assert.match(css, /\.effect-panel\.open \.panel-tabs button,[\s\S]*?visibility: visible;/);
  assert.match(renderer, /function beginViewTransition\(activeView, snapshot\)/);
  assert.match(renderer, /UiMotion\.preparePage\(previousKey, view\)/);
  assert.match(renderer, /UiMotion\.page\(activeView, snapshot\)/);
  assert.match(renderer, /function beginModeTransition\(previousMode, nextMode, snapshot\)/);
  assert.match(css, /body\.mode-changing #playerView\.active/);
  assert.doesNotMatch(css, /view-entering|uiViewForward|uiViewBackward/);
  assert.doesNotMatch(css, /viewEnterV5|panelElementIn|listItemIn|r62ViewIn|r64PlayerReveal|r67ViewIn/);
  assert.doesNotMatch(css, /^\s*Ripple \d|--(?:r6|r62|r63|r64|r66|r67|v4)-/m);
}

function testSixFourTrueImmersionAndStablePlaybackSurfaces() {
  const root = path.join(__dirname, '../../..');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const monolith = fs.readFileSync(path.join(root, 'monolith-gl.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

  assert.match(css, /body:not\(\.lite\)\[data-view="player"\] #playerView \.track-copy \{[\s\S]*?display: none/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\] \.content \{[\s\S]*?background: transparent[\s\S]*?box-shadow: none/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\] \.transport \{[\s\S]*?position: absolute[\s\S]*?transform: translateX\(-50%\) !important/);
  assert.match(css, /\.queue-drawer \{ position: fixed; contain: layout paint; \}/);
  assert.match(css, /\.mini-player \{\s*position: absolute;[\s\S]*?transform: none !important/);
  assert.doesNotMatch(css, /body\.mat-liquid \.glass \{\s*position: relative;/);

  assert.match(renderer, /function openPlayQueue[\s\S]*?focus\(\{ preventScroll: true \}\)/);
  assert.match(renderer, /function closePlayQueue[\s\S]*?resetParallax\(\);[\s\S]*?requestAnimationFrame\(\(\) => \{[\s\S]*?updateAdaptivePlayerLayout\(\);[\s\S]*?resizeCanvas\(\);/);
  assert.match(renderer, /document\.body\.dataset\.view = view;[\s\S]*?#mineView'\)\.classList\.toggle\('active', view === 'mine'\);\s*syncMiniPlayer\(\)/);

  assert.match(monolith, /float antialias = max\(fwidth\(value\)/);
  assert.match(monolith, /uniform float uVariant;[\s\S]*?out float vVariant;/);
  assert.match(monolith, /gl\.uniform1f\(sparkUniforms\.uVariant, variantCode\)/);
  assert.match(monolith, /sceneVariant === 'museum'/);
  assert.match(css, /\.museum-preview \{/);
}

function testSixFourOneImmersiveLyricsAndWallpaperCompatibility() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

  assert.doesNotMatch(html, /data-scene="(?:monolith|abyss)"/);
  assert.doesNotMatch(renderer, /(?:monolith|abyss): '[^']*(?:黑曜回廊|沉渊神殿)'/);
  assert.doesNotMatch(renderer, /(?:architecture|abyssal): \{[^}]*scene: '(?:monolith|abyss)'/);
  assert.match(renderer, /function isArchitectureScene\(scene = state\.scene\) \{\s*return scene === 'sanctum';/);

  assert.match(css, /body:not\(\.lite\)\[data-view="player"\] \.sidebar \{[\s\S]*?position: fixed;[\s\S]*?opacity: 1;[\s\S]*?visibility: visible/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\]\.focus-hide \.sidebar \{[\s\S]*?opacity: 0;[\s\S]*?pointer-events: none/);
  assert.match(renderer, /window\.addEventListener\('pointermove',[\s\S]*?noteUserActivity\(\)/);
  assert.match(renderer, /const idle = performance\.now\(\) - state\.lastMouseMove >= FOCUS_HIDE_DELAY_MS/);
  assert.doesNotMatch(renderer, /const shouldHide = state\.mode === 'immersive'[\s\S]{0,160}&& state\.playing/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\] \.focus-lyric\.has-text \{[\s\S]*?opacity: 1;[\s\S]*?visibility: visible/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\]\.focus-hide \.focus-lyric\.has-text \{[\s\S]*?opacity: 1/);

  assert.match(mainSource, /scheme: 'ripple-wallpaper'[\s\S]*?standard: true[\s\S]*?supportFetchAPI: true/);
  assert.match(html, /frame-src[^;]*ripple-wallpaper:/);
  assert.match(mainSource, /protocol\.handle\('ripple-wallpaper', handleWallpaperResource\)/);
  assert.match(mainSource, /function wallpaperResourceUrl/);
  assert.match(mainSource, /function handleWallpaperResource/);
  assert.match(mainSource, /return net\.fetch\(pathToFileURL\(target\)\.href/);
  assert.match(mainSource, /wallpaperRegisterMediaPropertiesListener/);
  assert.match(mainSource, /applyUserProperties\?\.\(initialProperties\)/);
}

function testSixFiveCorePolish() {
  const root = path.join(__dirname, '../../..');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const cache = fs.readFileSync(path.join(root, 'services/music/cache.js'), 'utf8');
  const cyber = fs.readFileSync(path.join(root, 'cyber-gl.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

  assert.match(renderer, /libraryRowsKey: ''/);
  assert.match(renderer, /const renderKey = \[\s*state\.libraryRowsKey,\s*state\.libraryRenderLimit/);
  assert.match(renderer, /if \(renderKey === state\.libraryRenderKey\) \{\s*syncLibraryActiveRow\(\);/);
  assert.match(renderer, /localMatchJobs: new Map\(\)/);
  assert.match(renderer, /const result = await job;\s*if \(token !== state\.lyricToken/);
  assert.match(renderer, /LOCAL_MATCH_NEGATIVE_TTL = 6 \* 60 \* 60 \* 1000/);
  assert.match(renderer, /function hydratePanelTab\(tab\)/);
  assert.match(renderer, /function schedulePlaybackStallRecovery\(\)/);
  assert.match(renderer, /playbackStallTimer = window\.setTimeout\(async \(\) =>/);
  assert.match(renderer, /function cancelActiveStreamOperation/);
  assert.match(renderer, /setStreamStage\(data\?\.stage, data\?\.operationId\)/);
  assert.match(preload, /netStreamCancel: \(operationId, reason\)/);
  assert.match(mainSource, /const activeStreamOperations = new Map\(\)/);
  assert.match(mainSource, /event\.sender\.once\('destroyed', record\.onSenderDestroyed\)/);
  assert.match(mainSource, /canonicalContainedFile/);
  assert.match(mainSource, /function appRecordCache\(scope\)/);
  assert.match(mainSource, /buildMusicService\(\)\.cacheStats\(\)/);
  assert.doesNotMatch(mainSource, /function cacheDirectoryStats\(/);
  assert.match(mainSource, /event\.data\?\.type === 'ripple-wallpaper-media'/);
  assert.match(renderer, /function pushWallpaperTrackMedia\(track = state\.tracks\[state\.current\]\)/);
  assert.match(renderer, /function pushWallpaperTimeline\(force = false\)[\s\S]*?const media = publishedMedia\(\);[\s\S]*?postWallpaperMedia\('timeline', \{\s*position: media\.position/);
  assert.doesNotMatch(renderer, /function pushWallpaperTimeline\(force = false\)[\s\S]*?audio\.currentTime[\s\S]*?function pushWallpaperThumbnail/);
  assert.match(renderer, /pushWallpaperTrackMedia\(state\.tracks\[state\.current\]\)/);

  assert.match(cache, /class CacheManifest/);
  assert.match(cache, /async enforceQuota\(protectedName\)/);
  assert.match(cache, /async stats\(\)/);
  assert.match(cyber, /float lowRegion = 1\.0 - smoothstep/);
  assert.match(cyber, /float midRegion = smoothstep/);
  assert.match(cyber, /float highRegion = smoothstep/);
  assert.match(cyber, /float seaWave = crest - trailingTrough \* 0\.28 \+ softWake \* 0\.18/);
  assert.match(cyber, /fwidth\(edgeDistance\)/);
  assert.match(css, /--player-immersive-cover-left: clamp\(216px, 18vw, 272px\)/);
  assert.match(css, /\.lyric-line\.active \{ will-change: transform, opacity, filter; \}/);
  assert.match(css, /body\.wallpaper-layer-only #wallpaper\.web \{[\s\S]*?filter: brightness\(clamp\(\.72,/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\] \.transport \{[\s\S]*?left: max\(216px, calc\(\(100% - 1120px\) \/ 2\)\);[\s\S]*?right: max\(28px, calc\(\(100% - 1120px\) \/ 2\)\);/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\] :is\(\.sidebar, \.transport\) \{[\s\S]*?transition-duration: \.34s, \.44s, \.32s, 0s;[\s\S]*?cubic-bezier\(\.16,\.84,\.24,1\)/);
  assert.match(css, /body:not\(\.lite\)\[data-view="player"\]\.focus-hide :is\(\.sidebar, \.transport\) \{[\s\S]*?opacity: 0;[\s\S]*?visibility: hidden;[\s\S]*?pointer-events: none;/);
  assert.match(css, /:is\(\.cover-art\.has-art, \.mini-cover, \.mini-player-cover\.has-art, \.track-detail-cover\.has-art, \.playlist-cover, \.library-group-cover\) \{[\s\S]*?background-size: cover !important;/);
  assert.match(renderer, /focused\.matches\?\.\(':focus-visible'\)[\s\S]*?focused\.closest\?\.\('\.titlebar, \.sidebar, \.mode-header, \.transport/);
}

function testSixSixUnifiedInterfaceGeometry() {
  const root = path.join(__dirname, '../../..');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

  assert.match(css, /Ripple unified design system/);
  assert.match(css, /--ui-radius-window: 26px;[\s\S]*?--ui-radius-surface: 20px;[\s\S]*?--ui-radius-card: 15px;[\s\S]*?--ui-radius-control: 13px;/);
  assert.match(css, /body:is\(\[data-view="library"\],\[data-view="online"\],\[data-view="mine"\]\) \.app-shell \{[\s\S]*?grid-template-columns: 208px minmax\(0, 1fr\);/);
  assert.match(css, /\.personal-dock,[\s\S]*?#mineView \.mine-scroll \{[\s\S]*?margin-left: var\(--ui-page-gutter\);[\s\S]*?border-radius: var\(--ui-radius-surface\);/);
  assert.match(css, /\.effect-panel,[\s\S]*?\.queue-drawer \{[\s\S]*?top: 66px;[\s\S]*?right: 12px;[\s\S]*?border-radius: var\(--ui-radius-window\);/);
  assert.match(css, /\.mini-player \{[\s\S]*?left: var\(--ui-page-gutter\);[\s\S]*?right: var\(--ui-page-gutter\);[\s\S]*?border-radius: var\(--ui-radius-surface\);/);
}

function testSixEightRuntimeAccessibilityAndResilience() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(html, /id="nowPlayingStatus" role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(html, /id="libraryView" class="view" aria-hidden="true" inert/);
  assert.match(renderer, /function startRenderLoop\(\)/);
  assert.match(renderer, /function stopRenderLoop\(\)/);
  assert.match(renderer, /if \(document\.hidden\) \{[\s\S]*?stopRenderLoop\(\);/);
  assert.match(renderer, /state\.renderFrame = requestAnimationFrame\(draw\)/);
  assert.doesNotMatch(renderer, /setInterval\(updateFocusVisibility/);
  assert.match(renderer, /const FOCUS_HIDE_DELAY_MS = 3200;[\s\S]*?const DIRECTOR_ROTATION_DELAY_MS = 90000;/);
  assert.match(renderer, /state\.focusVisibilityDueAt <= dueAt \+ 24/);
  assert.match(renderer, /function scheduleSleepTimerTick\(\)[\s\S]*?minuteBoundary = remaining % 60000/);
  assert.doesNotMatch(renderer, /setInterval\(tickSleepTimer/);
  assert.match(renderer, /function migrateSettingsSchema\(\)[\s\S]*?ripple-settings-schema/);
  assert.match(renderer, /LEGACY_CYBER_MIGRATION_KEYS\.forEach\(\(key\) => localStorage\.removeItem\(key\)\)/);
  assert.match(renderer, /playbackRecoveryPending: ''/);
  assert.match(renderer, /function recoverPendingOnlinePlayback\(\)/);
  assert.match(renderer, /wallpaperVideoResumeOnVisible/);
  assert.match(renderer, /button\.setAttribute\('aria-current', 'page'\)/);
  assert.match(renderer, /function syncTransportAvailability\(\)/);
  assert.match(renderer, /addEventListener\('unhandledrejection'/);
  assert.match(renderer, /setAttribute\('aria-busy', 'true'\)/);
  assert.match(styles, /\.view\[aria-hidden="true"\] \{ pointer-events: none; \}/);
  assert.match(styles, /scrollbar-gutter: stable/);
  assert.match(styles, /@media \(prefers-contrast: more\)/);
  assert.match(styles, /@media \(forced-colors: active\)/);
}

function testSixNineWorkerLibraryAndPrecisionNavigation() {
  const root = path.join(__dirname, '../../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'library-worker.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(renderer, /async function restoreLibrary\(\)/);
  assert.match(renderer, /new Worker\('library-worker\.js'\)/);
  assert.match(renderer, /state\.libraryRestoreMode = 'worker'/);
  assert.match(renderer, /await restoreLibrary\(\)/);
  assert.match(renderer, /const validTrackIds = new Set/);
  assert.match(fs.readFileSync(path.join(root, 'queue-view.js'), 'utf8'), /const lookup = new Map/);
  assert.match(worker, /JSON\.parse\(raw\)/);
  assert.match(worker, /\.slice\(0, maxTracks\)/);
  assert.match(renderer, /function handleRovingTabs/);
  assert.match(renderer, /function moveListFocus/);
  assert.match(html, /id="panelTabs" role="tablist"/);
  assert.match(renderer, /navigator\.mediaSession\.setPositionState/);
  assert.match(renderer, /metadata\.artwork = \[\{ src: artworkUrl \}\]/);
  assert.match(renderer, /window\.ripple\.mediaArtwork\?\.\(coverUrl\)/);
  assert.match(preload, /mediaArtwork: \(url\) => ipcRenderer\.invoke\('media:artwork', url\)/);
  assert.match(mainSource, /async function mediaArtworkDataUrl[\s\S]*?5 \* 1024 \* 1024/);
  assert.match(renderer, /async function runLibraryImport/);
  assert.match(renderer, /body\.classList\.toggle\('library-importing'/);
  // Frame-budget behavior is exercised in real-window QA at 25/30/45/60 FPS.
  // The former idle-only 30 FPS source assertion enforced a retired policy.
  assert.match(styles, /touch-action: manipulation/);
}

async function main() {
  await testProviderFailureIsolation();
  await testHttpFallbackOnRetryableStatus();
  await testAtomicLibraryStoreRecovery();
  await testNegativeLyricCacheExpires();
  await testStreamOperationCancellation();
  await testQQLikedPlaylistDirIdFallback();
  testSingleInstanceGuard();
  testShortcutGuide();
  testLibraryAudioAndThemeExpansion();
  testDesktopLyricsAndTrackProfile();
  testCacheAndQueueIntegration();
  testWorldClassExperiencePass();
  testStreamTimeoutExitFlow();
  testWallpaperDisableFlow();
  testFiveZeroPerformanceArchitecture();
  testFiveOneInteractionSystem();
  testFiveTwoCrossViewPlayback();
  testSixZeroListeningSession();
  testSixZeroOneLyricReadability();
  testPlaybackReliabilityRegressions();
  testLibraryFacetsAndSettingsBackup();
  testSixThreeCinematicArchitectureSystem();
  testSixFourTrueImmersionAndStablePlaybackSurfaces();
  testSixFourOneImmersiveLyricsAndWallpaperCompatibility();
  testSixFiveCorePolish();
  testSixSixUnifiedInterfaceGeometry();
  testSixSixOneRainGlassVisibilityRecovery();
  testSixSevenContentFirstLiquidMotionSystem();
  testSixEightRuntimeAccessibilityAndResilience();
  testSixNineWorkerLibraryAndPrecisionNavigation();
  testWallpaperEngineNativeFlow();
  console.log('[PASS] existing music providers remain failure-isolated');
  console.log('[PASS] negative lyric cache expires and recovers after transient no-result states');
  console.log('[PASS] stream operation cancellation releases service and sniffer queues');
  console.log('[PASS] single-instance activation is consumed once and rejected during shutdown');
  console.log('[PASS] top shortcut guide contains a keyboard-accessible shortcut table');
  console.log('[PASS] library facets, ten-band EQ, ambient presets and new scenes are wired');
  console.log('[PASS] desktop lyrics and cover-driven track profile are exposed through isolated IPC');
  console.log('[PASS] cache scopes, offline matching and playlist queue actions are separated');
  console.log('[PASS] Up Next, scene curation, comfort motion and secure drag import are wired');
  console.log('[PASS] online stream timeout shows failure and automatically exits the loading overlay');
  console.log('[PASS] Wallpaper can be disabled without deleting discovered projects');
  console.log('[PASS] 5.0 startup, indexed library, lazy covers and offline state are wired');
  console.log('[PASS] 5.1 transport hierarchy, tactile controls and reduced-motion fallbacks are wired');
  console.log('[PASS] 5.2 cross-view mini player, fast startup reveal and workspace spacing are wired');
  console.log('[PASS] 6.0 listening history, reorderable queue, undo actions, cancellable streams and scroll restoration are wired');
  console.log('[PASS] 6.0.1 keeps lyrics visible and readable with square adaptive cover art in both player modes');
  console.log('[PASS] playback reliability guards preserve queue shortcuts, stream position, lyric fallback and modal focus isolation');
  console.log('[PASS] resume/added library facets and portable settings backup IPC are wired');
  console.log('[PASS] rounded architecture WebGL, retained sanctum scene, motion styles and comfort-motion cleanup are wired');
  console.log('[PASS] 6.4 true immersion, stable queue/library playback surfaces and anti-aliased architecture materials are wired');
  console.log('[PASS] 6.4.1 keeps immersive lyrics/sidebar activity visible, removes retired scenes and runs modular Wallpaper projects');
  console.log('[PASS] 6.5 core polish caches library rows, deduplicates lyric jobs, bounds caches and isolates stream operations');
  console.log('[PASS] 6.6 unifies shell, page, card, control and secondary-panel geometry');
  console.log('[PASS] 6.6.1 keeps rain-on-glass visible across comfort mode, lite mode and WebGL recovery');
  console.log('[PASS] 6.7 unifies content-first Liquid Glass, local optical response, entrance motion and stable player geometry');
  console.log('[PASS] 6.8 suspends hidden rendering, synchronizes semantic state and hardens recovery');
  console.log('[PASS] 6.9 moves library parsing off-thread, indexes queues and sharpens keyboard/media integration');
  console.log('[PASS] runtime music platform list contains exactly three providers');
  console.log('[PASS] QQ liked songs use dirId 201 and private musicasset detail fallback');
  console.log('[PASS] Wallpaper project discovery, in-app interaction and dual-layer modes are wired without launching Wallpaper Engine');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
