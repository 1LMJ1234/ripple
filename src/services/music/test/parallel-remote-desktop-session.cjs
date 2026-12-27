'use strict';
// Run the actual desktop module and playback publisher, with no Electron profile,
// network, clipboard access, user media, or system clock dependencies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const PlaybackClock = require('../../../playback-clock');
const source = fs.readFileSync(path.join(__dirname, '../../../remote-control.js'), 'utf8');
const turn = () => new Promise(resolve => setImmediate(resolve));
const offline = { enabled: false, sessionId: '', clients: 0, url: '', qr: '' };
const online = id => ({ enabled: true, sessionId: id, clients: 0, url: 'mock:' + id, qr: '<svg/>' });

function desktop(initial = offline) {
  const nodes = new Map(), packets = [], picks = [], images = [], notices = [], timers = new Set();
  const by = id => nodes.get(id);
  function add(id) {
    const node = new EventTarget();
    Object.assign(node, { textContent: '', innerHTML: '', checked: false, disabled: false,
      replaceChildren() { node.innerHTML = ''; },
      insertAdjacentHTML(_, markup) { for (const match of markup.matchAll(/id="([^"]+)"/g)) add(match[1]); },
      setAttribute() {}, getClientRects: () => [{}]
    });
    nodes.set(id, node);
    return node;
  }
  ['remoteStatus', 'remoteToggle', 'remoteCopy', 'remoteShare', 'remoteQr', 'remoteUrl', 'volume'].forEach(add);
  const document = new EventTarget(), audio = new EventTarget(), window = new EventTarget();
  const state = {
    current: 0, tracks: [{ id: 'local-1', title: '晴', art: 'demo-art' }, { id: 'local-2', title: '雨', art: 'demo-art-2' }],
    trackSelectionGeneration: 1, libraryRevision: 1, lyrics: [{ text: '甲' }, { text: '乙' }], volume: 38
  };
  let privateMode = false, status = initial, nextKey = 0, pick, observe, volumeChanged, clock = 0;
  document.getElementById = by;
  document.createElement = () => ({
    getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,QQ=='
  });
  window.ExperienceTools = { privateMode: () => privateMode };
  window.ripple = {
    remoteControlStatus: async () => status,
    remoteControlEnable: async () => (status = online('first')),
    remoteControlDisable: async () => (status = offline),
    remoteControlPush: snapshot => packets.push(structuredClone(snapshot)),
    onRemotePick: handler => { pick = handler; }
  };
  const observer = class {
    constructor(callback) { this.callback = callback; }
    observe(element) {
      if (element === by('volume')) volumeChanged = this.callback;
      else observe = this.callback;
    }
  };
  window.IntersectionObserver = observer;
  vm.runInNewContext(source, {
    window, audio, document, state, PlaybackClock, queueMicrotask,
    navigator: { clipboard: { writeText: async () => { throw Error('clipboard denied'); } } },
    crypto: { randomUUID: () => 'key-' + (++nextKey) },
    MusicSpace: { clock: () => clock, timing: () => ({
      duration: 70, position: clock, clockRunning: false, playing: false
    }) },
    RecordArt: { artwork: track => track.art || 'fallback' }, ListeningTools: { offset: () => 0 },
    motionAllowed: () => true, lyricIndexAt: () => clock >= 1 ? 1 : 0,
    currentLibraryRevision: () => state.libraryRevision,
    queueSlotLookup: () => new Map([['a', state.tracks[0]], ['b', state.tracks[0]]]),
    playQueueEntry: id => picks.push(id),
    MutationObserver: observer, IntersectionObserver: observer,
    Image: class { constructor() { images.push(this); } },
    toast: message => notices.push(message),
    setInterval: (fn, delay) => { const t = { fn, delay }; timers.add(t); return t; },
    clearInterval: t => timers.delete(t)
  });
  const fire = type => document.dispatchEvent(new Event(type));
  fire('DOMContentLoaded');
  return { by, state, window, packets, picks, images, notices, fire, audio, get last() { return packets.at(-1); },
    pick: key => pick(key), toggle: () => by('remoteToggle').dispatchEvent(new Event('click')),
    permission(key, value) { const box = by(key); box.checked = value; box.onchange(); },
    privacy(value) { privateMode = value; fire('ripple:privacy-changed'); },
    volume(value) { state.volume = value; volumeChanged?.(); },
    time(value) { clock = value; audio.dispatchEvent(new Event('timeupdate')); },
    status(next) { status = next; },
    visible(value) { observe?.([{ isIntersecting: value }]); },
    tick() { for (const { fn } of [...timers]) fn(); }
  };
}

test('off and starting states cannot pre-authorise content, local mini snapshot stays usable', async () => {
  const d = desktop();
  await turn();
  assert.equal(d.last.title, '晴');
  assert.equal(d.window.RemoteControlUI.owns(d.last.selection), true);
  assert.equal(d.by('remoteAccess').disabled, true);
  d.permission('allowQueue', true);
  d.toggle();
  d.permission('allowLyrics', true);
  await turn();
  assert.equal(d.last.share.sessionId, 'first');
  for (const key of ['allowCover', 'allowLyrics', 'allowQueue']) {
    assert.equal(d.last.share[key], false);
    assert.equal(d.by(key).checked, false);
  }
});

test('each grant is independent, including duplicate queue slots and delayed cover loads', async () => {
  const d = desktop(online('restore'));
  await turn();
  d.permission('allowQueue', true);
  const rows = d.last.share.queue;
  assert.notEqual(rows[0].key, rows[1].key);
  d.permission('allowCover', true);
  d.images[0].onload();
  d.permission('allowLyrics', true);
  assert.deepEqual(d.last.share.queue, rows);
  assert.ok(d.last.share.cover);
  assert.equal(d.images.length, 1);
  d.pick(rows[1].key);
  assert.deepEqual(d.picks, ['b']);
  d.permission('allowLyrics', false);
  assert.equal(d.last.share.lyric, undefined);
  assert.ok(d.last.share.cover);
  d.permission('allowCover', false);
  assert.equal(d.last.share.cover, undefined);
  assert.deepEqual(d.last.share.queue, rows);
  d.fire('ripple:queue-changed');
  d.pick(rows[0].key);
  await turn();
  assert.notEqual(d.last.share.queue[0].key, rows[0].key);
  assert.deepEqual(d.picks, ['b']);
});

test('privacy locks grants, rejects delayed picks and artwork, restores only this session', async () => {
  const d = desktop(online('same'));
  await turn();
  for (const key of ['allowCover', 'allowLyrics', 'allowQueue']) d.permission(key, true);
  const old = d.last, finishCover = d.images.at(-1).onload;
  let deferred;
  d.window.LyricWorkshop = { deferSwitch: fn => { deferred = fn; return true; } };
  d.pick(old.share.queue[0].key);
  d.privacy(true);
  assert.equal(d.last.private, true);
  assert.equal(d.by('remoteAccess').disabled, true);
  assert.deepEqual(d.last.share, { sessionId: 'same' });
  d.privacy(false);
  d.window.LyricWorkshop = undefined;
  deferred();
  finishCover();
  assert.deepEqual(d.picks, []);
  assert.ok(!d.last.share.cover);
  assert.equal(d.last.share.lyric, '甲');
  assert.notEqual(d.last.share.queue[0].key, old.share.queue[0].key);
  assert.equal(d.window.RemoteControlUI.owns(old.selection), false);
  d.images.at(-1).onload();
  assert.ok(d.last.share.cover);
});

test('selection, volume and lyrics follow playback independently of visible desktop lyrics', async () => {
  const d = desktop(online('live'));
  await turn();
  d.permission('allowLyrics', true);
  d.time(2);
  await turn();
  assert.equal(d.last.share.lyric, '乙');
  d.volume(47);
  await turn();
  assert.equal(d.last.volume, 47);
  const old = d.last.selection;
  d.state.current = 1;
  d.state.trackSelectionGeneration++;
  d.state.lyrics = [];
  d.fire('ripple:selection-changed');
  assert.equal(d.window.RemoteControlUI.owns(old), false);
  await turn();
  assert.equal(d.last.title, '雨');
  assert.equal(d.last.share.lyric, '');
});

test('disconnect revokes immediately, even with a pending poll, and cannot carry into a new link', async () => {
  const d = desktop(online('before'));
  await turn();
  d.permission('allowQueue', true);
  const old = d.last;
  let finishPoll, finishStop;
  d.window.ripple.remoteControlStatus = () => new Promise(resolve => { finishPoll = resolve; });
  d.visible(true);
  d.tick();
  d.window.ripple.remoteControlDisable = () => new Promise(resolve => { finishStop = resolve; });
  d.toggle();
  d.pick(old.share.queue[0].key);
  assert.deepEqual(d.picks, []);
  assert.equal(d.by('remoteUrl').textContent, '');
  assert.equal(d.by('remoteAccess').disabled, true);
  assert.ok(!d.last.share.queue);
  finishStop(offline);
  await turn();
  d.toggle();
  await turn();
  finishPoll(online('before'));
  await turn();
  assert.equal(d.by('remoteUrl').textContent, 'mock:first');
  assert.equal(d.last.share.allowQueue, false);
  assert.notEqual(d.last.selection, old.selection);
  assert.equal(d.window.RemoteControlUI.owns(old.selection), false);
});

test('visible status follows active pages without refreshing grants, new session clears them', async () => {
  const d = desktop(online('s1'));
  await turn();
  d.permission('allowQueue', true);
  const previous = d.last;
  d.status({ ...online('s1'), clients: 2 });
  d.visible(true);
  d.tick();
  await turn();
  assert.match(d.by('remoteStatus').textContent, /2/);
  assert.equal(d.last, previous);
  d.status(online('s2'));
  d.tick();
  await turn();
  assert.equal(d.last.share.sessionId, 's2');
  assert.equal(d.last.share.allowQueue, false);
  d.pick(previous.share.queue[0].key);
  assert.deepEqual(d.picks, []);
  d.visible(false);
  d.status(offline);
  d.tick();
  await turn();
  assert.equal(d.by('remoteUrl').textContent, 'mock:s2');
});

test('failed disconnect reports the active service with all optional sharing withdrawn', async () => {
  const d = desktop(online('still-on'));
  await turn();
  d.permission('allowQueue', true);
  d.window.ripple.remoteControlDisable = async () => { throw new Error('unavailable'); };
  d.toggle();
  await turn();
  assert.equal(d.by('remoteToggle').disabled, false);
  assert.equal(d.by('remoteUrl').textContent, 'mock:still-on');
  assert.equal(d.last.share.allowQueue, false);
  assert.equal(d.by('allowQueue').checked, false);
  assert.match(d.notices.at(-1), /未能|失败|重试/);
});

test('when both stop and status lookup fail the next click retries stop, never enable', async () => {
  const d = desktop(online('pending'));
  await turn();
  d.permission('allowLyrics', true);
  d.window.ripple.remoteControlStatus = async () => { throw Error('no status'); };
  let attempts = 0;
  d.window.ripple.remoteControlDisable = async () => {
    if (++attempts === 1) throw Error('not confirmed');
    return offline;
  };
  d.toggle();
  await turn();
  assert.equal(d.last.share.lyric, undefined);
  assert.equal(d.by('remoteAccess').disabled, true);
  assert.equal(d.by('remoteUrl').textContent, '');
  assert.match(d.by('remoteToggle').textContent, /关闭/);
  d.toggle();
  await turn();
  assert.equal(attempts, 2);
  assert.equal(d.last.share.sessionId, '');
  assert.equal(d.by('remoteStatus').textContent, '未开启');
});

test('clipboard errors do not expose a connection link in a global toast', async () => {
  const d = desktop(online('synthetic-only'));
  await turn();
  d.by('remoteCopy').dispatchEvent(new Event('click'));
  await turn();
  assert.match(d.notices.at(-1), /复制失败/);
  assert.ok(!d.notices.at(-1).includes('synthetic-only'));
});
