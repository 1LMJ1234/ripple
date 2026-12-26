'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createNavidromeSource } = require('../navidrome');
const { createMusicService } = require('..');

const SERVER = 'https://music.example.test/listen/';
const USER = 'ripple-test';
const PASSWORD = 'fake-test-secret';
const SONG = 'same provider ID / 中文';
const reply = (body) => Response.json({ 'subsonic-response': { status: 'ok', ...body } });

async function run() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ripple-navidrome-'));
  const file = path.join(directory, 'auth.bin');
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value, 'utf8').reverse(),
    decryptString: (value) => value.reverse().toString('utf8')
  };
  const requests = [];
  let streamFault = '';
  let pendingSearch = false, delayPing = false;
  const fetchImpl = async (url, options) => {
    const params = url.searchParams;
    requests.push({ url, range: options.headers.Range });
    assert.equal(options.redirect, 'manual');
    assert.match(url.pathname, /^\/listen\/rest\/[A-Za-z0-9]+\.view$/);
    assert.equal(params.get('p'), null);
    assert.match(params.get('s'), /^[a-f0-9]{24}$/);
    const expected = createHash('md5').update(PASSWORD + params.get('s')).digest('hex');
    if (params.get('t') !== expected) return reply({ status: 'failed', error: { code: 40 } });
    const method = url.pathname.split('/').at(-1);
    switch (method) {
      case 'ping.view':
        if (delayPing) return new Promise((_, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
        });
        return reply();
      case 'search3.view':
        if (pendingSearch) return await new Promise((_, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
        });
        assert.equal(params.get('query'), 'test 曲目');
        return reply({ searchResult3: { song: [
          { id: SONG, title: 'First', artist: 'Ripple', duration: 9.2, coverArt: 'cover' },
          { id: 'video', title: 'Other', isVideo: true }
        ] } });
      case 'getLyricsBySongId.view':
        assert.equal(params.get('id'), SONG);
        return reply({ lyricsList: { structuredLyrics: [
          { synced: false, line: [{ value: 'Plain text' }] },
          { synced: true, line: [{ start: 1253, value: 'First line' }, { start: 61004, value: 'Next line' }] }
        ] } });
      case 'getCoverArt.view': return new Response(Uint8Array.of(137), { headers: { 'Content-Type': 'image/png' } });
      case 'stream.view':
        assert.equal(params.get('id'), SONG);
        if (streamFault === 'auth') return reply({ status: 'failed', error: { code: 50, message: PASSWORD } });
        if (streamFault === 'redirect') return new Response(null, { status: 302, headers: { Location: 'https://different.example.test/' } });
        return new Response(Uint8Array.of(1, 2), { status: 206, headers: {
          'Content-Type': 'audio/mpeg', 'Content-Range': 'bytes 0-1/1024', 'Accept-Ranges': 'bytes'
        } });
      default: throw new Error('Unexpected endpoint');
    }
  };
  const create = () => createNavidromeSource({ file, safeStorage: storage, fetchImpl });
  const provider = create();
  const credentials = { server: SERVER, username: USER, password: PASSWORD };
  const service = createMusicService({ navidrome: provider, cacheDir: directory, fileUrlFor: (value) => value });
  try {
    assert.equal((await provider.connect({ ...credentials, server: 'file:///local' })).code, 'INVALID_INPUT');
    assert.equal(requests.length, 0);
    assert.deepEqual(await provider.connect(credentials), { connected: true, server: SERVER, username: USER });
    assert.ok(!fs.readFileSync(file).includes(Buffer.from(PASSWORD)));
    const authFailure = await provider.connect({ ...credentials, password: 'wrong' });
    assert.equal(authFailure.code, 'LOGIN_REQUIRED');
    assert.equal(authFailure.connected, true);
    delayPing = true;
    const replacement = provider.connect({ ...credentials, username: 'replacement' });
    assert.equal(provider.cancelPending().username, USER);
    assert.ok((await replacement).error);
    assert.equal(provider.status().username, USER, 'cancel keeps the active connection');
    assert.equal(create().status().username, USER, 'cancel keeps the saved account');
    delayPing = false;

    const results = await service.search({ query: 'test 曲目', source: 'navidrome' });
    const [track] = results.navidrome;
    assert.equal(results.navidrome.length, 1);
    assert.equal(track.platform, 'navidrome');
    assert.equal(track.duration, 9.2);
    assert.equal((await create().search('test 曲目'))[0].id, track.id);
    assert.ok(!JSON.stringify(track).includes('example.test'));
    assert.equal(requests.filter(({ url }) => url.pathname.endsWith('/stream.view')).length, 0);

    const lyric = await service.lyric(track);
    assert.equal(lyric.lrc, '[0:01.253]First line\n[1:01.004]Next line');
    assert.equal(provider.canOpenCover(track.coverUrl), true);
    assert.equal((await provider.openCover(track.coverUrl)).headers.get('content-type'), 'image/png');
    const play = await service.stream(track);
    assert.equal(play.url, `stream://navidrome/audio/${track.id}`);
    assert.equal(requests.at(-1).range, 'bytes=0-1');
    const bytes = await provider.proxy(new Request(play.url, { headers: { Range: 'bytes=0-1' } }));
    assert.equal(bytes.status, 206);
    assert.equal(bytes.headers.get('content-range'), 'bytes 0-1/1024');
    assert.equal(bytes.headers.get('cache-control'), 'no-store');
    assert.equal(bytes.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(new Uint8Array(await bytes.arrayBuffer()), Uint8Array.of(1, 2));
    streamFault = 'auth';
    const denied = await service.stream(track);
    assert.equal(denied.code, 'PERMISSION_DENIED');
    assert.ok(!JSON.stringify(denied).includes(PASSWORD));
    streamFault = 'redirect';
    assert.equal((await service.stream(track)).code, 'INVALID_INPUT');
    streamFault = '';

    await provider.connect({ ...credentials, username: 'another-account' });
    const second = (await provider.search('test 曲目'))[0];
    assert.notEqual(second.id, track.id);
    const before = requests.length;
    assert.equal((await provider.proxy(new Request(play.url))).status, 403);
    assert.equal(requests.length, before);
    assert.equal(provider.canOpenCover(track.coverUrl), false);
    assert.equal(new Set(requests.map(({ url }) => url.searchParams.get('s'))).size, requests.length);
    pendingSearch = true;
    const request = provider.search('test 曲目');
    provider.disconnect();
    await assert.rejects(request, { name: 'AbortError' });
    assert.deepEqual(create().status(), { connected: false });
    console.log('[PASS] Navidrome connection, namespaced IDs, canceled searches, media range, timed lyrics and secret isolation');
  } finally {
    service.disposeCaches();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
