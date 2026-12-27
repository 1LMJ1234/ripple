'use strict';
// Uses a fresh synthetic profile and IPv4 loopback only. No desktop, LAN or library needed.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { createRemoteControlServer } = require('../../../remote-control-server');
const root = path.resolve(__dirname, '../../../../work/parallel-remote-79/server');
fs.mkdirSync(root, { recursive: true });
const fixture = legacyConfig => {
  const configPath = path.join(fs.mkdtempSync(path.join(root, 'test-')), 'remote.json');
  if (legacyConfig) fs.writeFileSync(configPath, JSON.stringify(legacyConfig));
  const dispatched = [];
  const control = createRemoteControlServer({
    configPath, loopbackOnly: true,
    pagePath: path.resolve(__dirname, '../../../remote-page.html'),
    onCommand: command => dispatched.push(command), onPick: key => dispatched.push(key),
  });
  return { control, dispatched, configPath };
};
function bounded(promise, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(label + ' timed out')), 1800);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
function phone(status) {
  const url = new URL(status.url);
  assert.equal(url.hostname, '127.0.0.1');
  const token = url.hash.slice(4);
  const target = route => ({
    host: '127.0.0.1', port: status.port, path: '/api/' + route + '?tk=' + token,
  });
  function request(body) {
    const route = body ? 'cmd' : 'state';
    return new Promise((resolve, reject) => {
      const req = http.request({ ...target(route), method: body ? 'POST' : 'GET' }, res => {
        let text = '';
        res.on('data', chunk => text += chunk);
        res.on('error', reject);
        res.on('end', () => resolve({ code: res.statusCode, body: JSON.parse(text) }));
      });
      req.on('error', reject);
      req.end(body ? JSON.stringify(body) : undefined);
    });
  }
  const events = () => new Promise((resolve, reject) => {
    const req = http.get(target('events'), res => {
      if (res.statusCode !== 200) return reject(Error('event stream unavailable'));
      let pending = '', wake;
      const messages = [];
      res.setEncoding('utf8');
      res.on('data', chunk => {
        const blocks = (pending + chunk).split('\n\n');
        pending = blocks.pop();
        for (const block of blocks) {
          if (!block.startsWith('data: ')) continue;
          messages.push(block.slice(6));
          wake?.();
        }
      });
      resolve({
        close: () => res.destroy(),
        async expect(name) {
          if (!messages.length) await bounded(new Promise(done => { wake = done; }), name);
          wake = null;
          assert.equal(messages.shift(), name);
        },
      });
    });
    req.on('error', reject);
  });
  // Pause a normal command between headers and body. Node sends 100 Continue
  // only once this socket belongs to the listener under test.
  const pendingCommand = () => new Promise((resolve, reject) => {
    const req = http.request({ ...target('cmd'), method: 'POST', headers: { Expect: '100-continue' } });
    req.on('error', reject);
    req.once('continue', () => resolve(req));
    req.flushHeaders();
  });
  return { request, events, pendingCommand };
}
const row = { key: '7-0', title: '排队曲', artist: '合成歌手', localId: 'hidden' };
const song = {
  selection: 'synthetic-1', title: '合成曲目', artist: '合成歌手', duration: 80, position: 5,
  material: 'liquid', tint: 'rgb(23 34 45)', volume: 25, art: 'local-only',
  share: {
    allowCover: true, cover: 'data:image/jpeg;base64,AABB',
    allowLyrics: true, lyric: '合成歌词', allowQueue: true, queue: [row],
  },
};

test('enabling immediately after a cancelled start creates a new listener', async () => {
  const { control } = fixture();
  try {
    const first = control.start();
    const stopped = control.stop();
    const next = control.start();
    assert.equal(control.start(), next);
    assert.equal(await bounded(first, 'cancelled start'), false);
    await bounded(stopped, 'stop during start');
    assert.equal(await bounded(next, 'next start'), true);
    assert.equal(control.enabled, true);
    assert.equal((await phone(control.status()).request()).code, 200);
    await control.stop();
    // The TCP handle may exist one turn before Node emits "listening".
    const binding = control.start();
    const closing = new Promise(resolve => process.nextTick(() => resolve(control.stop())));
    await bounded(Promise.all([binding, closing]), 'stop before listening callback');
    assert.equal(control.enabled, false);
  } finally { await control.stop(); }
});

test('disabled and old-session publications cannot restore content or grants', async () => {
  const { control, configPath, dispatched } = fixture();
  try {
    control.setSnapshot(song);
    await control.start();
    const initial = control.status();
    const one = phone(initial);
    assert.deepEqual((await one.request()).body, { empty: true });
    assert.ok(initial.sessionId);
    const publish = sessionId => control.setSnapshot({ ...song, share: { ...song.share, sessionId } });
    publish(initial.sessionId);
    assert.deepEqual((await one.request()).body.queue, [{ key: row.key, title: row.title, artist: row.artist }]);
    assert.equal((await one.request({ action: 'pick', value: row.key })).code, 200);
    await control.stop();
    assert.equal(JSON.parse(fs.readFileSync(configPath)).port, 0);
    assert.deepEqual(control.status(), { enabled: false, port: 0, url: '', qr: '', clients: 0, sessionId: '' });
    publish(initial.sessionId);
    await control.start();
    const current = control.status();
    const two = phone(current);
    assert.notEqual(current.sessionId, initial.sessionId);
    publish(initial.sessionId);
    assert.deepEqual((await two.request()).body, { empty: true });
    control.setSnapshot({ title: '新会话', share: { sessionId: current.sessionId } });
    publish(initial.sessionId);
    assert.equal((await two.request()).body.title, '新会话');
    assert.equal((await two.request({ action: 'pick', value: row.key })).code, 403);
    assert.deepEqual(dispatched, [row.key]);
  } finally { await control.stop(); }
});

test('stream reports changes, instant revocation, privacy and explicit disconnect', async () => {
  const { control } = fixture();
  let stream;
  try {
    await control.start();
    const client = phone(control.status());
    control.setSnapshot(song);
    stream = await client.events();
    assert.equal(control.status().clients, 1);
    const update = async (snapshot, event) => {
      control.setSnapshot(snapshot);
      await stream.expect(event);
    };
    const line = { ...song, share: { ...song.share, lyric: '新一行' } };
    await update(line, 'refresh');
    const playing = { ...line, playing: true };
    await update(playing, 'refresh');
    const moved = { ...playing, position: 34 };
    await update(moved, 'refresh');
    const revoked = { ...moved, share: { ...line.share, allowCover: false, allowQueue: false } };
    await update(revoked, 'revoke');
    const partial = (await client.request()).body;
    assert.equal(partial.lyric, line.share.lyric);
    for (const key of ['cover', 'queue', 'share', 'art', 'sessionId']) assert.ok(!(key in partial));
    assert.ok(!('tint' in partial.palette));
    await update({ ...song, private: true }, 'clear');
    const hidden = { private: true, playing: false, muted: false, volume: 25 };
    assert.deepEqual((await client.request()).body, hidden);
    control.setSnapshot({ ...song, private: true, title: '私密切歌', selection: 'synthetic-2' });
    await update({ ...song, private: true, muted: true }, 'refresh');
    assert.deepEqual((await client.request()).body, { ...hidden, muted: true });
    await update({ ...song, selection: 'synthetic-3' }, 'clear');
    await update(null, 'clear');
    assert.deepEqual((await client.request()).body, { empty: true });
    await Promise.all([bounded(control.stop(), 'stream shutdown'), stream.expect('closed')]);
    assert.equal(control.status().clients, 0);
  } finally { stream?.close(); await control.stop(); }
});

test('a queued command still awaiting its body is denied after revocation', async () => {
  const { control, dispatched } = fixture();
  let pending;
  try {
    await control.start();
    control.setSnapshot(song);
    pending = await phone(control.status()).pendingCommand();
    control.setSnapshot({ ...song, share: { ...song.share, allowQueue: false } });
    const received = new Promise((resolve, reject) => {
      pending.once('response', res => { res.resume(); resolve(res.statusCode); });
      pending.once('error', reject);
    });
    pending.end(JSON.stringify({ action: 'pick', value: row.key }));
    assert.equal(await bounded(received, 'revoked command'), 403);
    assert.deepEqual(dispatched, []);
  } finally { pending?.destroy(); await control.stop(); }
});

test('disconnect drains event streams even with an unfinished request', async () => {
  const { control, dispatched } = fixture();
  let pending, stream;
  try {
    await control.start();
    const client = phone(control.status());
    stream = await client.events();
    pending = await client.pendingCommand();
    await Promise.all([bounded(control.stop(), 'unfinished request cleanup'), stream.expect('closed')]);
    assert.deepEqual(dispatched, []);
    assert.equal(control.enabled, false);
  } finally { pending?.destroy(); stream?.close(); await control.stop(); }
});

test('four polling views do not spend the shared command budget', async () => {
  const { control, dispatched } = fixture();
  try {
    await control.start();
    const client = phone(control.status());
    control.setSnapshot({ ...song, share: undefined });
    for (let tick = 0; tick < 50; tick++) {
      const views = await Promise.all(Array.from({ length: 4 }, () => client.request()));
      for (const view of views) assert.equal(view.code, 200);
    }
    assert.equal((await client.request({ action: 'mute', value: true })).code, 200);
    assert.deepEqual(dispatched, [{ action: 'mute', value: true }]);
  } finally { await control.stop(); }
});

test('restoring the enabled preference creates a fresh link and no cached grants', async () => {
  const previous = { enabled: true, token: '0'.repeat(32), port: 1234 };
  const { control, configPath } = fixture(previous);
  try {
    assert.equal(control.shouldRestore, true);
    await control.start();
    const status = control.status();
    assert.equal(control.shouldRestore, false);
    assert.ok(new URL(status.url).hash.slice(4) !== previous.token);
    assert.deepEqual(JSON.parse(fs.readFileSync(configPath)), { enabled: true, port: status.port });
    assert.deepEqual((await phone(status).request()).body, { empty: true });
    assert.equal(control.status().qr, status.qr);
  } finally { await control.stop(); }
});

test('event counts track closed pages and reconnects without carrying old subscriptions', async () => {
  const { control } = fixture();
  let one, two, replacement;
  try {
    await control.start();
    const client = phone(control.status());
    one = await client.events();
    two = await client.events();
    assert.equal(control.status().clients, 2);
    one.close();
    for (let i = 0; i < 50 && control.status().clients !== 1; i++) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(control.status().clients, 1);
    replacement = await client.events();
    assert.equal(control.status().clients, 2);
    control.setSnapshot({ ...song, private: true });
    await Promise.all([two.expect('clear'), replacement.expect('clear')]);
    const stopping = control.stop();
    assert.equal(control.status().clients, 0);
    const reopening = control.start();
    await Promise.all([stopping, two.expect('closed'), replacement.expect('closed')]);
    assert.equal(await reopening, true);
    assert.equal(control.status().clients, 0);
    assert.deepEqual((await phone(control.status()).request()).body, { empty: true });
  } finally {
    one?.close(); two?.close(); replacement?.close();
    await control.stop();
  }
});

test('control requests retain the existing limit without blocking read-only updates', async () => {
  const { control, dispatched } = fixture();
  try {
    await control.start();
    const client = phone(control.status());
    control.setSnapshot({ ...song, private: true });
    const command = { action: 'volume', value: 25 };
    for (let n = 0; n < 180; n++) assert.equal((await client.request(command)).code, 200);
    assert.equal((await client.request(command)).code, 429);
    assert.equal(dispatched.length, 180);
    assert.deepEqual((await client.request()).body, { private: true, playing: false, muted: false, volume: 25 });
  } finally { await control.stop(); }
});
