'use strict';
// End-to-end selection logic with an isolated, controllable media probe.
// No IPC, files, user profile, account, hardware or network are used by the player.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../../../lyric-library-core');
const parser = require('../../../lyric-editor-core');
const source = fs.readFileSync(require.resolve('../../../lyric-library-play'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const timed = { lrc:'[00:01.005][00:03.125]小船捎来一盒纸风车' };

function fixture(options = {}) {
  const tracks = ['studio', 'stage'].map(id => ({
    title:'手绘小船', artist:'测试', id, path:id + '.wav', url:'file:///' + id + '.wav'
  }));
  const [first, target] = tracks;
  if (options.remote) Object.assign(target, {
    path:'', source:'qq', onlineId:'11', id:'qq:11', url:''
  });
  const state = {
    tracks, current:0, activeView:'library', trackSelectionGeneration:1, playbackIntentGeneration:1,
    onlinePlayOperation:0, audioQuality:'standard', pendingResumeTrack:first.id
  };
  const audio = {readyState:4, currentSrc:first.url, paused:true, duration:24, currentTime:2};
  const events = { selected:[], seeks:[], urls:[], release:[], status:[], read:[], changed:[],
    network:[], stopped:[], text:[], played:0, selecting:0, cancelled:0, offsets:new Map() };
  const doc = (track, record) => ({ ...Core.source(track), lines:Core.parse(record, parser) });
  const hit = (track = target, index = 1, record = options.record || timed) => ({ track, doc:doc(track, record), index });
  const read = {
    libraryLyrics: async batch => {
      events.read.push(batch[0]);
      return options.read ? options.read(batch[0]) : [options.record || timed];
    },
    cacheAudioGet: async id => options.cached?.(id),
    netStream: async (params, id) => {
      events.network.push(params);
      return options.stream?.(id) ?? { url:'mock-audio' };
    },
    netStreamCancel: async (id, reason) => events.stopped.push([id, reason])
  };
  class Probe {
    set src(value) {
      assert.equal(this.muted, true);
      this.url = value;
      events.urls.push(value);
      queueMicrotask(() => {
        this.readyState = 4;
        this.duration = options.duration ?? 24;
        this.onloadedmetadata?.();
        options.probe?.(this);
        if (!options.wait) this.oncanplay?.();
      });
    }
    removeAttribute() { events.release.push(this.url); }
    load() {}
  }
  const context = {
    window:{LyricLibraryCore:Core}, document:new EventTarget(), state, audio, Audio:Probe,
    AbortController, setTimeout, clearTimeout, ripple:read, LyricEditorCore:parser, Date:options.clock || Date,
    MusicSpace:{
      duration:() => options.engineDuration ?? audio.duration,
      seek(seconds) {
        if (options.failSeek) return false;
        audio.currentTime = Math.min(seconds, this.duration());
        events.seeks.push(audio.currentTime);
        return true;
      }
    },
    ListeningTools:{offset:id => events.offsets.get(id) || 0, canSeek:() => true},
    setPlaybackIntent:wanted => { state.playbackWanted = wanted; state.playbackIntentGeneration++; },
    playAudio:async () => { events.played++; },
    switchView:view => { state.activeView = view; },
    selectTrack(index, autoplay, settings) {
      if (tracks[index].sourceUnavailable) return;
      assert.equal(autoplay, true);
      assert.equal(settings.startFromBeginning, true);
      events.selected.push([tracks[index].id, settings.startAt]);
      state.current = index;
      state.trackSelectionGeneration++;
      context.document.dispatchEvent(new Event('ripple:selection-changed'));
    },
    navigator:{ onLine:!!options.online }, PLATFORM_LABELS:{qq:'示例'},
    MusicSearch:{trackAccess:() => options.access},
    streamIsFresh:(track, reserve = 0) => !!track.url && track.streamResolvedAt > Date.now() - 120000 + reserve
      && (!track.streamExpiresAt || track.streamExpiresAt > Date.now() + reserve),
    nextStreamOperationId:() => 'mock:1', STREAM_REQUEST_TIMEOUT_MS:options.timeout || 500,
    makeStreamProxyUrl:url => 'stream://' + url, toast:message => events.status.push(message)
  };
  context.window.document = context.document;
  vm.runInNewContext(source, context, {filename:'lyric-library-play.js'});
  const player = context.window.LyricLibraryPlay;
  const open = (result = hit()) => player.open(result, {
    selecting:() => { events.selecting++; }, changed:id => events.changed.push(id),
    cancelled:() => { events.cancelled++; },
    readText:lines => events.text.push(lines), status:message => events.status.push(message)
  });
  function untouched() {
    assert.deepEqual(events.selected, []);
    assert.deepEqual(events.seeks, []);
    assert.equal(events.selecting, 0);
    assert.equal(events.played, 0);
    assert.equal(state.activeView, 'library');
    assert.equal(audio.currentTime, 2);
    assert.equal(state.pendingResumeTrack, first.id);
  }
  return { state, audio, document:context.document, first, target, events, open, hit, untouched, cancel:player.cancel };
}

test('same title and repeated text select the exact recording, line and per-track offset', async () => {
  const f = fixture();
  f.events.offsets.set(f.target.id, 200);
  f.events.offsets.set(f.first.id, -500);
  await f.open();
  assert.deepEqual(f.events.selected, [['stage', 3.325]]);
  assert.deepEqual(f.events.urls, [f.target.url]);
  assert.deepEqual(f.events.release, f.events.urls);
  assert.deepEqual(f.events.read, [Core.source(f.target)]);
  assert.equal(f.state.activeView, 'player');
  assert.equal(f.events.cancelled, 0);
});

test('same recording can seek to zero, with resume disabled and no redundant probe', async () => {
  const f = fixture();
  f.events.offsets.set(f.first.id, -2000);
  await f.open(f.hit(f.first, 0));
  assert.deepEqual(f.events.seeks, [0]);
  assert.deepEqual(f.events.urls, []);
  assert.equal(f.events.played, 1);
  assert.equal(f.state.pendingResumeTrack, '');
});

test('plain lyric opens only text, even if the audio is unavailable', async () => {
  const f = fixture({record:{lrc:'纸船停靠\n风车码头\n淡绿色的锚'}});
  f.target.sourceUnavailable = true;
  await f.open();
  f.untouched();
  assert.equal(f.events.text[0][1].text, '风车码头');
  assert.deepEqual(f.events.urls, []);
});

test('a changed cache record or expired document cannot start playback', async () => {
  for (const record of [null, {lrc:'[00:00]新词\n[00:06]小船捎来一盒纸风车'}]) {
    const f = fixture({read:() => [record]});
    await f.open();
    f.untouched();
    assert.deepEqual(f.events.changed, [f.target.id]);
  }
});

test('a temporary lyric read failure preserves the old index for retry', async () => {
  const f = fixture({read:() => [{error:true}]});
  await f.open();
  f.untouched();
  assert.deepEqual(f.events.changed, []);
  assert.match(f.events.status.at(-1), /重试/);
});

test('swapped recording with identical text and timestamp cannot reuse another hit', async () => {
  const f = fixture();
  const result = f.hit();
  result.track = f.first;
  await f.open(result);
  f.untouched();
  assert.deepEqual(f.events.urls, []);
});

test('media still playing another source must not be sought directly', async () => {
  const f = fixture();
  f.audio.currentSrc = f.target.url;
  await f.open(f.hit(f.first));
  assert.deepEqual(f.events.seeks, []);
  assert.deepEqual(f.events.selected, [['studio', 3.125]]);
});

test('failed seek does not resume, clear saved position or leave the library', async () => {
  const f = fixture({failSeek:true});
  await f.open(f.hit(f.first));
  f.untouched();
});

test('probe bounds and offset changes preserve selection', async () => {
  const tooShort = fixture({duration:3.125});
  await tooShort.open();
  tooShort.untouched();
  assert.match(tooShort.events.status.at(-1), /超出可播放/);
  const f = fixture({probe:() => f.events.offsets.set(f.target.id, 500)});
  await f.open();
  f.untouched();
});

for (const change of [{url:'file:///replaced.wav'}, {live:true}, {sourceUnavailable:true}]) {
  test('probe cannot overwrite an in-place change to ' + Object.keys(change)[0], async () => {
    const f = fixture({probe:() => Object.assign(f.target, change)});
    await f.open();
    f.untouched();
    for (const [key, value] of Object.entries(change)) assert.equal(f.target[key], value);
  });
}

test('only the latest click wins, even if the old lyric read finishes last', async () => {
  const gate = Promise.withResolvers();
  const f = fixture({read:({id}) => id === 'stage' ? gate.promise : [timed]});
  const slow = f.open();
  await f.open(f.hit(f.first, 0));
  gate.resolve([timed]);
  await slow;
  assert.deepEqual(f.events.seeks, [1.005]);
  assert.deepEqual(f.events.urls, []);
  assert.deepEqual(f.events.selected, []);
});

test('explicit cancel releases a pending media probe', async () => {
  const f = fixture({wait:true});
  const pending = f.open();
  await flush();
  f.cancel();
  await pending;
  f.untouched();
  assert.deepEqual(f.events.release, [f.target.url]);
});

test('external selection releases a pending media probe immediately', async () => {
  const f = fixture({wait:true});
  const pending = f.open();
  await flush();
  f.state.trackSelectionGeneration++;
  f.document.dispatchEvent(new Event('ripple:selection-changed'));
  const released = f.events.release.length;
  f.cancel();
  await pending;
  f.untouched();
  assert.equal(released, 1);
  assert.equal(f.events.cancelled, 1);
});

test('later pause, selection or online intent during cache lookup must prevent a new stream request', async () => {
  for (const key of ['playbackIntentGeneration','trackSelectionGeneration','onlinePlayOperation']) {
    const gate = Promise.withResolvers();
    const f = fixture({remote:true, online:true, cached:() => gate.promise});
    const pending = f.open();
    await flush();
    f.state[key]++;
    gate.resolve(null);
    await pending;
    f.untouched();
    assert.equal(f.events.network.length, 0, key);
  }
});

test('offline streaming URL is not probed; downloaded audio stays playable', async () => {
  const f = fixture({remote:true});
  Object.assign(f.target, {url:'stream://fixture', streamResolvedAt:Date.now()});
  await f.open();
  f.untouched();
  assert.deepEqual(f.events.urls, []);
  assert.equal(f.events.network.length, 0);
  const cached = fixture({remote:true, cached:() => ({url:'file:///download.wav'})});
  await cached.open();
  assert.deepEqual(cached.events.urls, ['file:///download.wav']);
  assert.deepEqual(cached.events.selected, [['qq:11', 3.125]]);
  assert.equal(cached.events.network.length, 0);
});

test('stream expiring during probe cannot fall through to zero-position reload', async () => {
  const f = fixture({remote:true, online:true, probe:() => { f.target.streamExpiresAt = Date.now() - 1; }});
  Object.assign(f.target, {url:'stream://fixture', streamResolvedAt:Date.now()});
  await f.open();
  f.untouched();
});

test('an expiring cache entry cannot outlive its authorization during a probe', async () => {
  let now = 1000;
  const f = fixture({record:{...timed, expiresAt:1500}, clock:{now:() => now}, probe:() => { now = 1500; }});
  await f.open();
  f.untouched();
  assert.deepEqual(f.events.changed, [f.target.id]);
});

test('shorter active engine duration cannot clamp the requested line to a different position', async () => {
  const f = fixture({engineDuration:2});
  await f.open(f.hit(f.first));
  f.untouched();
});

test('a second click on the same version releases its old probe and uses the new line', async () => {
  let probe;
  const f = fixture({wait:true, probe:media => { probe = media; }});
  const first = f.open(f.hit(f.target, 0));
  await flush();
  const old = probe;
  const second = f.open();
  await flush();
  assert.equal(old.oncanplay, null);
  probe.oncanplay();
  await Promise.all([first, second]);
  assert.deepEqual(f.events.selected, [['stage', 3.125]]);
  assert.deepEqual(f.events.release, [f.target.url, f.target.url]);
  assert.equal(f.events.cancelled, 0);
});

test('access checks block locked and live sources without probing media', async () => {
  for (const type of ['login', 'restricted']) {
    const f = fixture({remote:true, online:true, access:{type}});
    await f.open();
    f.untouched();
    assert.deepEqual(f.events.network, []);
    assert.deepEqual(f.events.urls, []);
  }
  const live = fixture({remote:true, online:true, stream:() => ({url:'live',live:true})});
  await live.open();
  live.untouched();
  assert.deepEqual(live.events.urls, []);
});

test('a refreshed source can start at the chosen time without carrying any lyric text', async () => {
  const f = fixture({remote:true, online:true});
  await f.open();
  assert.deepEqual(f.events.selected, [['qq:11', 3.125]]);
  assert.deepEqual(f.events.urls, ['stream://mock-audio']);
  assert.equal(f.target.url, 'stream://mock-audio');
  assert.deepEqual(JSON.parse(JSON.stringify(f.events.network)), [{platform:'qq',id:'11',quality:'standard'}]);
});

test('a successful late response after timeout is ignored', async () => {
  const gate = Promise.withResolvers();
  const f = fixture({remote:true, online:true, timeout:10, stream:() => gate.promise});
  const pending = f.open();
  await flush();
  await new Promise(resolve => setTimeout(resolve, 35));
  gate.resolve({url:'expired'});
  await pending;
  f.untouched();
  assert.deepEqual(f.events.urls, []);
  assert.deepEqual(f.events.stopped, [['mock:1', 'timeout']]);
});

test('an explicitly cancelled stream never reaches media and sends only allowed fields', async () => {
  const gate = Promise.withResolvers();
  const f = fixture({remote:true, online:true, stream:() => gate.promise});
  const pending = f.open();
  await flush();
  f.cancel();
  gate.resolve({url:'stale'});
  await pending;
  f.untouched();
  assert.deepEqual(f.events.urls, []);
  assert.deepEqual(f.events.stopped, [['mock:1','superseded']]);
  assert.deepEqual(JSON.parse(JSON.stringify(f.events.network)), [{platform:'qq',id:'11',quality:'standard'}]);
});