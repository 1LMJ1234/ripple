'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { VersionedStore, MatchStore, CacheManager } = require('../../../advanced-store');
const { LibraryStore } = require('../../../library-store');
const { CacheManifest, protectCacheFiles } = require('../cache');
const { analyze } = require('../../../audio-analysis-worker');
const { attach, equalPower, normalizationGain } = require('../../../playback-engine');
const { clampOverlayBounds } = require('../../../desktop-window-state');

async function stores(directory) {
  const snapshot = new VersionedStore(path.join(directory, 'snapshots'), 'preferences');
  await snapshot.write({ scene: 'rain', volume: .3 }); await snapshot.write({ scene: 'tide', volume: .6 });
  await fs.promises.writeFile(snapshot.target, '{damaged');
  const recovered = await snapshot.read(); assert.equal(recovered.recovered, true); assert.equal(recovered.data.scene, 'rain');
  await snapshot.write({ scene: 'reeds' }); assert.equal((await snapshot.read()).data.scene, 'reeds');
  assert.equal(JSON.parse(await fs.promises.readFile(snapshot.backup, 'utf8')).data.scene, 'rain');
  await fs.promises.writeFile(snapshot.target, JSON.stringify({ version: 999, data: { scene: 'future' } }));
  assert.equal((await snapshot.read()).data.scene, 'rain');
  await snapshot.write({ scene: 'recovered' }); assert.equal(JSON.parse(await fs.promises.readFile(snapshot.backup, 'utf8')).data.scene, 'rain');
  await assert.rejects(snapshot.write([]), /无效/);
  const matches = new MatchStore(path.join(directory, 'matches'));
  await matches.set('moved-track', { platform: 'qq', id: 'selected', title: 'Correct version', lrc: '[00:01]正确歌词' });
  const match = await matches.get('moved-track'); assert.equal(match.userConfirmed, true); assert.equal(match.songId, 'selected');
  assert.match(match.lrc, /正确/); await matches.reset('moved-track'); assert.equal(await matches.get('moved-track'), null);
  await Promise.all([matches.set('moved-track', { platform: 'netease', songId: 'old-query' }), matches.reset('moved-track')]);
  assert.equal(await matches.get('moved-track'), null, 'reset executes after earlier queued confirmation');
  await matches.set('moved-track', { pure: true }); assert.equal((await matches.get('moved-track')).pure, true);
}

async function identity(directory) {
  const first = path.join(directory, 'original.mp3'), second = path.join(directory, 'moved.mp3');
  const bytes = Buffer.alloc(240000); for (let i = 0; i < bytes.length; i += 1) bytes[i] = i * 17 % 255;
  await fs.promises.writeFile(first, bytes); await fs.promises.copyFile(first, second);
  const store = new LibraryStore(path.join(directory, 'library'));
  await store.write({ tracks: [{ id: 'legacy-id', title: 'song', path: first, url: 'file:///song.mp3' }] });
  const a = await store.identify(first), b = await store.identify(second);
  assert.equal(a.id, 'legacy-id'); assert.equal(b.id, a.id); assert.equal(b.contentFingerprint, a.contentFingerprint);
  await store.flushIdentities();
  const restarted = new LibraryStore(store.directory); assert.equal((await restarted.identify(second)).id, 'legacy-id');
}

async function caches(directory) {
  const root = path.join(directory, 'profile'), media = path.join(root, 'online-audio-cache');
  await fs.promises.mkdir(media, { recursive: true });
  const playing = path.join(media, `${'a'.repeat(64)}.audio`), other = path.join(media, `${'b'.repeat(64)}.audio`);
  await fs.promises.writeFile(playing, Buffer.alloc(80)); await fs.promises.writeFile(other, Buffer.alloc(60));
  const original = path.join(directory, 'original-media.mp3'); await fs.promises.writeFile(original, Buffer.alloc(900));
  protectCacheFiles([playing]);
  const manager = new CacheManager(root, { undoMs: 60000 });
  const cleaned = await manager.clean({ scope: 'online', order: 'size' });
  assert.equal(cleaned.files, 1); assert.equal(cleaned.bytes, 60); assert.equal(cleaned.protectedFiles, 1);
  assert.equal(fs.existsSync(playing), true); assert.equal(fs.existsSync(other), false); assert.equal(fs.existsSync(original), true);
  assert.equal((await manager.stats()).online.bytes, 80);
  const restarted = new CacheManager(root); await restarted.expireTrash(); assert.equal((await restarted.stats()).undo.length, 1);
  assert.equal((await restarted.undo(cleaned.token)).restored, 1); assert.equal((await manager.stats()).online.bytes, 140);
  const limited = await manager.clean({ scope: 'online', bytes: 20 }); assert.equal(limited.files, 0); assert.equal(fs.existsSync(other), true);
  const collision = await manager.clean({ scope: 'online', bytes: 60 }); await fs.promises.writeFile(other, Buffer.alloc(33));
  assert.equal((await manager.undo(collision.token)).restored, 0); assert.equal((await fs.promises.stat(other)).size, 33, 'undo never overwrites a newer downloaded copy');
  const index = new CacheManifest(media, { maxBytes: 100, maxEntries: 10, isManagedFile: (name) => name.endsWith('.audio') });
  await index.ensure(); await index.record(other, 60);
  // Both the playing track and the newly written file are protected. Quota
  // can temporarily exceed its target rather than deleting an active song.
  assert.equal(fs.existsSync(playing), true); assert.equal(fs.existsSync(other), true);
  index.dispose(); protectCacheFiles([]);
  await fs.promises.unlink(other);
  const recovered = new CacheManifest(media, { maxBytes: 100, maxEntries: 10, isManagedFile: (name) => name.endsWith('.audio') });
  assert.equal((await recovered.stats()).bytes, 80); assert.equal((await recovered.stats()).files, 1); recovered.dispose();
}

async function loudness() {
  const sampleRate = 16000, loud = new Float32Array(sampleRate), quiet = new Float32Array(sampleRate);
  for (let i = 0; i < loud.length; i += 1) { loud[i] = Math.sin(2 * Math.PI * 440 * i / sampleRate) * .6; quiet[i] = loud[i] * .1; }
  const a = await analyze({ token: 'loud', channels: [loud], sampleRate }), b = await analyze({ token: 'quiet', channels: [quiet], sampleRate });
  assert(Math.abs((a.integratedLufs - b.integratedLufs) - 20) < .01); assert(a.peak > .59 && a.peak <= .601);
  assert(normalizationGain({ gainDb: 12, peak: 1 }, 8) < .32); assert.equal(normalizationGain({ gainDb: 12, peak: 0 }), 1);
  const { incoming, outgoing } = equalPower();
  for (let i = 0; i < incoming.length; i += 1) assert(Math.abs(incoming[i] ** 2 + outgoing[i] ** 2 - 1) < 1e-6);
}

async function scheduling() {
  class FakeAudio {
    constructor() { this.listeners = new Map(); this.currentTime = 0; this.duration = 2; this.paused = false; this.readyState = 4; }
    addEventListener(name, callback) { const callbacks = this.listeners.get(name) || []; callbacks.push(callback); this.listeners.set(name, callbacks); }
    removeEventListener(name, callback) { this.listeners.set(name, (this.listeners.get(name) || []).filter((entry) => entry !== callback)); }
    pause() { this.paused = true; }
    play() { this.paused = false; return Promise.resolve(); }
    removeAttribute() {} load() {}
  }
  const parameter = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime(value) { this.value = value; }, setTargetAtTime(value) { this.value = value; }, setValueCurveAtTime() {} });
  const source = () => ({ connect() {}, disconnect() {}, start(at, offset) { this.startedAt = at; this.offset = offset; }, stop() { this.stopped = true; } });
  const context = { currentTime: 10, createGain: () => ({ gain: parameter(), connect() {}, disconnect() {} }), createMediaElementSource: source, createBufferSource: source };
  const savedAudio = global.Audio; global.Audio = FakeAudio;
  const a = { id: 'a', path: 'a.wav', url: 'file:///a.wav' }, b = { id: 'b', path: 'b.wav', url: 'file:///b.wav' };
  let current = a, canAdvance = true, committed = '';
  const engine = attach({ audio: new FakeAudio(), context, source: source(), inputNode: {}, getTrack: () => current, getNextTrack: () => current === a ? b : null, canAdvance: () => canAdvance, commitTrack: (track) => { current = track; committed = track.id; } });
  try {
    const buffer = { duration: 2, length: 32000, numberOfChannels: 1 };
    engine.settings.gapless = true; engine.buffers.set('a', buffer); engine.buffers.set('b', buffer);
    engine.prepared = { track: b, buffer }; engine.startBuffered(a, buffer, .5);
    let state = engine.inspect(); assert.equal(state.gaplessBoundary.differenceMs, 0);
    const previousSource = engine.bufferState.source, nextSource = engine.bufferState.next.source;
    engine.pauseBuffers(); assert.equal(previousSource.stopped, true); assert.equal(nextSource.stopped, true); assert.equal(engine.bufferState.paused, true);
    engine.seekBuffered(.25); assert.equal(engine.clock(), .25);
    engine.audio.paused = false; engine.resumeBuffers(); assert.equal(engine.inspect().gaplessBoundary.differenceMs, 0);
    canAdvance = false; engine.tick(); assert.equal(engine.bufferState.next, null);
    canAdvance = true; engine.tick(); await engine.prepareNext(); context.currentTime = engine.bufferState.next.at;
    engine.promoteBuffer(); assert.equal(committed, 'b'); assert.equal(engine.bufferState.track.id, 'b');
    engine.destroy(); assert.equal(engine.buffers.size, 0); assert.equal(engine.audio.listeners.get('seeking').length, 0);
    // Only metadata is mocked. Each pair spans 153.8 MiB of stereo PCM.
    // After the first transition, the active buffer still belongs to the
    // playing source even when its cache entry has made way for the next.
    const album = Array.from({length:4},(_,i)=>({id:String(i),path:i+'.wav',album:'Live',artist:'test'}));
    const previousBridge=global.ripple;
    let slot=0, reads=0;
    global.ripple={localAudioRead:async()=>{reads++;return {ok:true,bytes:new Uint8Array(1)};}};
    context.decodeAudioData=async()=>({duration:210,length:210*48000,numberOfChannels:2});
    const chain=attach({audio:new FakeAudio(),context,source:source(),inputNode:{},
      getTrack:()=>album[slot],getNextTrack:()=>album[slot+1],canAdvance:()=>true,
      commitTrack:()=>{slot++;return true;}});
    try {
      chain.settings.albumFlow=true;
      for(let i=0;i<3;i++){
        await chain.prepareNext();
        const check=chain.inspect();
        assert.equal(check.gaplessBoundary?.differenceMs,0,'gapless at boundary '+i);
        assert.equal(check.preparedId,String(i+1));
        assert.ok(check.bufferBytes<=96*1024*1024);
        assert.equal(check.residentPcmBytes,2*210*48000*8);
        context.currentTime=chain.bufferState.next.at;
        assert.equal(chain.promoteBuffer(),true);
      }
      assert.equal(reads,4,'a playing buffer is not decoded twice');
      context.decodeAudioData=async()=>({duration:310,length:310*48000,numberOfChannels:2});
      await assert.rejects(chain.decode({id:'too-long',path:'large.wav'}),/内存/);
    } finally {
      chain.destroy();global.ripple=previousBridge;
    }
  } finally { engine.destroy(); global.Audio = savedAudio; }
}

async function revisedQueueScheduling() {
  class FakeAudio {
    constructor() { this.currentTime = 0; this.duration = 10; this.paused = false; this.ended = false; this.readyState = 4; this.loads = 0; this.listeners = new Map(); }
    addEventListener(name, callback) { this.listeners.set(name, callback); }
    removeEventListener(name) { this.listeners.delete(name); }
    pause() { this.paused = true; }
    play() { this.paused = false; return Promise.resolve(); }
    removeAttribute(name) { delete this[name]; }
    load() { this.loads += 1; }
  }
  const parameter = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime(value) { this.value = value; }, setTargetAtTime(value) { this.value = value; }, setValueCurveAtTime() {} });
  const source = () => ({ connect() {}, disconnect() { this.disconnected = true; }, start(at) { this.startedAt = at; }, stop() { this.stopped = true; } });
  const savedAudio = global.Audio; global.Audio = FakeAudio;
  const a = { id: 'a', path: 'a.wav', url: 'file:///a.wav' }, b = { id: 'b', path: 'b.wav', url: 'file:///b.wav' }, c = { id: 'c', path: 'c.wav', url: 'file:///c.wav' };
  const buffer = { duration: 10, length: 100, numberOfChannels: 1 };
  const engines = [];
  function setup() {
    const model = { current: a, next: b, allowed: true, committed: '' };
    const context = { currentTime: 1, createGain: () => ({ gain: parameter(), connect() {}, disconnect() {} }), createMediaElementSource: source, createBufferSource: source };
    const engine = attach({ audio: new FakeAudio(), context, source: source(), inputNode: {}, getTrack: () => model.current, getNextTrack: () => model.next, canAdvance: () => model.allowed,
      commitTrack: (track, transition) => {
        // Match the real adapter: queue persistence precedes selectTrack.
        model.next = track === b ? c : null; void engine.prepareNext();
        model.current = track; model.committed = track.id;
        engine.selected(track, { transition }); return true;
      } });
    clearInterval(engine.timer); engines.push(engine);
    for (const track of [a, b, c]) engine.buffers.set(track.id, buffer);
    return { engine, model, context };
  }
  try {
    {
      const { engine, model, context } = setup(); engine.settings.gapless = true;
      await engine.prepareNext(); const oldSource = engine.bufferState.next.source;
      model.next = c; await engine.prepareNext();
      assert.equal(oldSource.stopped, true, 'removed next track must stop its scheduled PCM source');
      assert.equal(oldSource.disconnected, true);
      assert.equal(engine.bufferState.next.track.id, 'c');
      assert.equal(engine.inspect().gaplessBoundary.differenceMs, 0, 'replacement retains an exact PCM boundary');
      context.currentTime = engine.bufferState.next.at; engine.tick();
      assert.equal(model.committed, 'c', 'queue edit changes the actual next song');
    }
    for (const target of [null, a]) {
      const { engine, model } = setup(); engine.settings.gapless = true;
      await engine.prepareNext(); const oldSource = engine.bufferState.next.source;
      model.next = target; await engine.prepareNext();
      assert.equal(oldSource.stopped, true, 'empty queue or single repeat invalidates the old schedule');
      assert.equal(engine.prepared, null); assert.equal(engine.bufferState.next, null);
    }
    {
      const { engine, model } = setup(); engine.settings.gapless = true;
      await engine.prepareNext(); model.allowed = false; engine.tick();
      assert.equal(engine.bufferState.next, null); assert.equal(engine.prepared, null);
      model.next = c; model.allowed = true; engine.tick(); await engine.prepareNext();
      assert.equal(engine.bufferState.next.track.id, 'c', 'canceling AB or end-of-track sleep resumes the latest next song');
    }
    {
      const { engine, model, context } = setup(); engine.settings.gapless = true;
      await engine.prepareNext(); context.currentTime = engine.bufferState.next.at;
      assert.equal(engine.promoteBuffer(), true); await Promise.resolve();
      assert.equal(model.committed, 'b'); assert.equal(engine.bufferState.track.id, 'b');
      assert.equal(engine.bufferState.source.stopped, undefined, 'reentrant queue persistence cannot cancel an accepted handoff');
    }
    {
      const { engine, model, context } = setup(); engine.settings.gapless = true;
      await engine.prepareNext(); model.next = c; context.currentTime = engine.bufferState.next.at;
      assert.equal(engine.handlesEnd(), false, 'the final boundary checks the live target even without a queue notification');
      assert.equal(model.committed, '');
    }
    {
      const { engine, model } = setup(); engine.settings = { gapless: true, crossfadeSeconds: 2 };
      let rejectOld; engine.decode = async track => track === b ? new Promise((resolve, reject) => { rejectOld = reject; }) : buffer;
      const obsolete = engine.prepareNext(); await Promise.resolve();
      model.next = c; await engine.prepareNext(); rejectOld(new Error('old decode failed')); await obsolete;
      assert.equal(engine.prepared.track.id, 'c'); assert.equal(engine.bufferState.next.track.id, 'c');
      assert.equal(engine.secondary.loads, 0, 'a stale failed decode cannot fall back to loading the old crossfade target');
    }
    {
      const { engine, model } = setup(); engine.settings.crossfadeSeconds = 2; await engine.prepareNext();
      const pending = []; engine.secondary.play = () => { engine.secondary.paused = false; return new Promise(resolve => pending.push(resolve)); };
      const oldFade = engine.startFade(2); model.next = c; await engine.prepareNext();
      const newFade = engine.startFade(2), active = engine.fade;
      pending[0](); await oldFade;
      assert.equal(engine.fade, active); assert.equal(active.timeout, undefined, 'an old play promise cannot schedule a timeout on the new fade');
      assert.equal(engine.secondary.paused, false, 'an old play promise cannot pause the new fade');
      pending[1](); await newFade; assert(active.timeout);
    }
    {
      const { engine, model } = setup(); engine.settings.crossfadeSeconds = 2; await engine.prepareNext();
      await engine.startFade(2); const loads = engine.secondary.loads;
      await engine.prepareNext(); assert.equal(engine.secondary.loads, loads, 'queue edits preserving the next song do not restart its active fade');
      engine.audio.ended = true; engine.audio.paused = true;
      engine.audio.listeners.get('pause')();
      assert.equal(engine.handlesEnd(), true); assert.equal(model.committed, 'b', 'natural pause before ended preserves the crossfade');
      assert.equal(engine.pendingPromotion.track.id, 'b'); assert.equal(engine.secondary.loads, loads, 'handoff persistence cannot replace the fading audio with the following song');
    }
    {
      const { engine, model } = setup(); engine.settings.crossfadeSeconds = 2; await engine.prepareNext();
      await engine.startFade(2);
      model.allowed = false; engine.audio.paused = true; engine.audio.ended = true;
      engine.audio.listeners.get('pause')();
      assert.equal(engine.fade, null); assert.equal(engine.handlesEnd(), false, 'an explicit stop at the boundary still cancels the fade');
    }
  } finally { for (const engine of engines) engine.destroy(); global.Audio = savedAudio; }
}

async function cancellation() {
  const saved = { Audio: global.Audio, Worker: global.Worker, ripple: global.ripple };
  class FakeAudio { constructor() { this.listeners = new Map(); this.currentTime = 0; this.duration = 2; this.paused = true; } addEventListener(name, fn) { this.listeners.set(name, fn); } removeEventListener(name) { this.listeners.delete(name); } pause() {} removeAttribute() {} }
  const parameter = () => ({ value: 1, cancelScheduledValues() {}, setTargetAtTime(value) { this.value = value; } });
  const source = () => ({ connect() {}, disconnect() {} });
  const buffer = { duration: 1, length: 16000, numberOfChannels: 1, sampleRate: 16000, getChannelData: () => new Float32Array(16000) };
  const context = { currentTime: 1, createGain: () => ({ gain: parameter(), connect() {}, disconnect() {} }), createMediaElementSource: source, decodeAudioData: async () => buffer };
  const track = { id: 'cancel', path: 'cancel.wav' }; let engine;
  try {
    global.Audio = FakeAudio;
    let releaseRead; global.ripple = { localAudioRead: () => new Promise((resolve) => { releaseRead = resolve; }) };
    const options = () => ({ audio: new FakeAudio(), context, source: source(), inputNode: {}, getTrack: () => track, getNextTrack: () => null });
    engine = attach(options()); const decode = engine.decode(track); await new Promise((resolve) => setImmediate(resolve)); engine.destroy();
    releaseRead({ ok: true, bytes: new Uint8Array(32) }); await assert.rejects(decode, /取消/); assert.equal(engine.buffers.size, 0); assert.equal(engine.bufferBytes, 0);
    const caches = [], workers = []; let writes = 0;
    global.Worker = class { constructor() { this.terminated = false; workers.push(this); } postMessage(data) { this.token = data.token; } terminate() { this.terminated = true; } };
    global.ripple = { loudnessGet: () => new Promise((resolve) => caches.push(resolve)), localAudioRead: async () => ({ ok: true, bytes: new Uint8Array(32) }), loudnessSet: async () => { writes += 1; } };
    engine = attach(options()); engine.settings.normalization = true;
    const first = engine.loadLoudness(track), second = engine.loadLoudness(track); caches.forEach((resolve) => resolve(null)); await Promise.all([first, second]);
    assert.equal(workers.length, 1, 'repeated analysis requests create a single active Worker');
    engine.configure({ normalization: false }); assert.equal(workers[0].terminated, true); assert.equal(engine.analysis, null);
    await workers[0].onmessage({ data: { token: workers[0].token, ok: true, data: { gainDb: 12, peak: .1 } } }); assert.equal(writes, 0, 'late canceled analysis cannot persist results');
    engine.destroy();
  } finally { engine?.destroy(); Object.assign(global, saved); }
}

function desktopBounds() {
  const main = { workArea: { x: 0, y: 0, width: 1280, height: 720 } }, left = { workArea: { x: -1280, y: -100, width: 1280, height: 1024 } };
  const unchanged = { x: -1000, y: 200, width: 800, height: 178 };
  assert.deepEqual(clampOverlayBounds(unchanged, [main, left], main), unchanged);
  const removed = clampOverlayBounds(unchanged, [main], main); assert.equal(removed.x, 0); assert.equal(removed.width, 800);
  const invalid = clampOverlayBounds({ x: NaN, y: Infinity, width: -1, height: 0 }, [main], main); assert(invalid.x >= 0 && invalid.y >= 0 && invalid.x + invalid.width <= 1280 && invalid.y + invalid.height <= 720);
  const highDpi = { workArea: { x: 0, y: 0, width: 640, height: 360 } }, recovered = clampOverlayBounds({ x: 9990, y: 9990, width: 2000, height: 2000 }, [highDpi], highDpi);
  assert.deepEqual(recovered, { x: 0, y: 0, width: 640, height: 360 });
  const narrow = { workArea: { x: 0, y: 0, width: 320, height: 200 } }; assert.equal(clampOverlayBounds(null, [narrow], narrow).width, 320);
}

(async () => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ripple-advanced-audio-'));
  try { await stores(directory); await identity(directory); await caches(directory); await loudness(); await scheduling(); await revisedQueueScheduling(); await cancellation(); desktopBounds(); console.log('ADVANCED_AUDIO_OK snapshots / identity / matching / protected-cache / undo / loudness / equal-power / exact-buffer-boundary / AB-pause-seek / queue-plan-replacement / asynchronous-handoff / cancellation / desktop-DPI-bounds'); }
  finally { protectCacheFiles([]); await fs.promises.rm(directory, { recursive: true, force: true }); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
