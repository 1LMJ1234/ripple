'use strict';
// Run with node. Real Chromium sliders, timeline and popover. Fake media clock, no Ripple boot.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const work = path.join(root, 'work/parallel-timeline-79/display');
const read = file => fs.readFileSync(path.join(root, 'src', file), 'utf8');

if (!process.versions.electron) {
  fs.mkdirSync(work, { recursive: true });
  const dir = fs.mkdtempSync(path.join(work, 'run-'));
  const env = { ...process.env, APPDATA: dir, LOCALAPPDATA: dir, TEMP: dir, TMP: dir, TMPDIR: dir };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'), [
    '--user-data-dir=' + dir, '--disable-background-networking', '--mute-audio', __filename
  ], { cwd: root, env, stdio: 'inherit', windowsHide: true, timeout: 90000 });
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const { app, BrowserWindow, session } = require('electron');
  const dir = process.env.TEMP;
  assert.equal(path.dirname(dir), work);
  app.setPath('userData', dir);
  app.setPath('sessionData', dir);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const isolated = session.fromPartition('timeline-display');
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_wc, _permission, done) => done(false));
    isolated.webRequest.onBeforeRequest({ urls: ['https://*/*', 'http://*/*'] }, (_d, cb) => cb({ cancel: true }));
    const win = new BrowserWindow({ show: false, width: 820, height: 620, useContentSize: true, frame: false,
      webPreferences: { offscreen: true, session: isolated, backgroundThrottling: false, sandbox: true } });
    const web = win.webContents;
    const html = read('index.html');
    const css = html.match(/<link rel="stylesheet" href="[^"]+\.css"[^>]*>/g).join('\n');
    const main = html.slice(html.indexOf('<div class="timeline-row">'), html.indexOf('<div class="controls-row">', html.indexOf('<div class="timeline-row">')));
    const mini = html.match(/<div class="mini-player-timeline">[\s\S]*?<\/div>/)[0];
    const base = require('node:url').pathToFileURL(path.join(root, 'src') + path.sep);
    const fixture = path.join(dir, 'display.html');
    fs.writeFileSync(fixture, '<!doctype html><html lang="zh-CN" data-theme="light"><meta charset="utf-8">' +
      '<base href="' + base + '">' + css + '<body data-design="glass" data-finish="clear" data-material="liquid" ' +
      'data-player-shell="standard" data-view="player" class="reduced-motion">' +
      '<div id="playerView"><div class="player-stage"><div class="transport glass" ' +
      'style="position:fixed!important;inset:auto 12px 8px 12px!important;width:auto!important;height:80px!important;transform:none!important;translate:none!important">' +
      main + '</div></div></div><button id="miniCue"></button><button id="play"></button>' + mini +
      '<div id="performanceStage"></div><div id="noiseMenu" hidden></div><div id="sleepMenu" hidden></div><div id="abMenu" hidden></div>' +
      '<button id="noiseQuick" hidden></button><button id="sleepTimer" hidden></button><button id="listeningToolsButton" hidden></button>');
    await win.loadFile(fixture);
    const run = code => web.executeJavaScript(code);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const renderer = read('renderer.js');
    for (const name of ['updateProgress', 'formatTime', 'syncRange', 'focusListItem', 'lyricIndexAt']) {
      const source = renderer.match(new RegExp('function ' + name + '\\([^]*?\\n\\}'))[0];
      await run('window.' + name + '=' + source + ';void 0');
    }
    await run('(' + setup.toString() + ')()');
    for (const name of ['listening-engine', 'surface-geometry', 'transport-popovers', 'playback-timeline']) await run(read(name + '.js'));
    await run('UiTransportMenus.install(); PlaybackTimeline.init(); sample(8, 2);');
    web.debugger.attach('1.3');
    const input = (name, params) => web.debugger.sendCommand('Input.' + name, params);
    async function key(key, vk) {
      for (const type of ['rawKeyDown', 'keyUp']) await input('dispatchKeyEvent', { type, key, code:key, windowsVirtualKeyCode:vk });
    }
    async function snapshot(name) {
      web.invalidate();
      await wait(120);
      fs.writeFileSync(path.join(dir, name + '.png'), (await web.capturePage()).toPNG());
    }
    console.log(dir);
    const keys = [];
    for (const id of ['seek', 'miniSeek']) {
      await run("sample(8,2); $('#" + id + "').focus()");
      await key('ArrowRight', 39);
      keys.push(await run('[audio.currentTime, seek.value, miniSeek.value]'));
    }
    console.log('keyboard', JSON.stringify(keys));
    const mouse = (type, point) => input('dispatchMouseEvent', { type, ...point, button:'left', clickCount:1 });
    const point = await run("sample(120,4); (r=>({x:Math.round(r.left+.7*r.width), y:Math.round(r.top+r.height/2)}))(seek.getBoundingClientRect())");
    await mouse('mousePressed', point);
    await key('ArrowRight', 39);
    const drag = await run('[state.draggingSeek, audio.currentTime]');
    await key('Tab', 9);
    await mouse('mouseReleased', point);
    drag.push(...await run('[state.draggingSeek, audio.currentTime]'));
    await mouse('mousePressed', point);
    await mouse('mouseReleased', point);
    drag.push(await run('audio.currentTime > 80 && audio.currentTime < 90'));
    await run('sample(120,4)');
    await mouse('mousePressed', point);
    await key('Escape', 27);
    await key('ArrowRight', 39);
    await mouse('mouseReleased', point);
    drag.push(await run('audio.currentTime'));
    await key('ArrowRight', 39);
    drag.push(await run('audio.currentTime'));
    console.log('pointer', JSON.stringify(drag));
    const capture = await run('probeCapture()');
    const preview = await run('probePreview()');
    console.log('preview', JSON.stringify(preview));
    const lost = await run('probeLost()');
    console.log('lost', JSON.stringify(lost));
    const seeking = await run('probeSeeking()');
    console.log('seeking', JSON.stringify(seeking));
    const switchResult = await run('probeSelection()');
    console.log('selection', JSON.stringify(switchResult));
    const layout = [];
    for (const zoom of [1, 1.5, 2]) {
      web.setZoomFactor(zoom);
      await wait(80);
      await run("sample(43200,40000); $('#currentTime').click()");
      await snapshot('menu-' + zoom);
      const dimensions = await run('measure()');
      await run("$('#playbackTimelineLocate').click()");
      await wait(80);
      dimensions.located = await run('visible($("#playbackTimelineRows [aria-current]"))');
      if (zoom === 2) await snapshot('located');
      await run("$('#playbackTimelineSearch').focus()");
      await key('ArrowUp', 38);
      await wait(80);
      dimensions.focused = await run('document.activeElement === playbackTimelineRows.lastElementChild && visible(document.activeElement)');
      if (zoom === 2) await snapshot('focused');
      await key('Escape', 27);
      dimensions.dismissed = await run('playbackTimelineMenu.hidden && document.activeElement === currentTime');
      console.log('layout', JSON.stringify(dimensions));
      layout.push(dimensions);
    }
    const errors = await run('failures');
    assert.deepEqual(errors, []);
    assert.deepEqual(keys, [[2.008, '251', '251'], [2.008, '251', '251']]);
    assert.deepEqual(drag, [true, 4, false, 4, true, 4, 4.08]);
    assert.deepEqual(capture, [4, 60]);
    assert.deepEqual(preview, { hover:'1:07:30', held:'1:07:30', a:'00:00.200', b:'00:00.600' });
    assert.deepEqual(switchResult, [true, 4, false]);
    assert.deepEqual(lost, [true, true, false, false, true]);
    assert.deepEqual(seeking, [true, false]);
    for (const row of layout) {
      assert.equal(row.overflow, false);
      assert.ok(row.located && row.focused && row.dismissed);
    }
    console.log('PASS timeline preview, keyboard, media changes, zoom and focus');
    app.exit(0);
  }).catch(error => { console.error(error); app.exit(1); });
}

function setup() {
  const noop = () => {};
  window.failures = [];
  window.addEventListener('error', event => failures.push(event.message));
  const $ = window.$ = selector => document.querySelector(selector);
  playbackTimelineMenu.dataset.console = 'playbackTimelineMenu';
  playbackTimelineMenu.querySelector('button').classList.add('console-x');
  const state = window.state = { current:0, tracks:[{ id:'a', title:'雾面回声 · 试录' }], trackSelectionGeneration:1, lyrics:[] };
  const audio = window.audio = Object.assign(new EventTarget(), { currentTime:0, currentSrc:'fixture', readyState:1, hasAttribute:() => true });
  Object.assign(window, {
    MusicSpace:{ clock:() => audio.currentTime, duration:() => Number.isFinite(audio.duration) ? audio.duration : 0 },
    ListeningTools:{ offset:() => 0, canSeek:() => true, looping:() => false },
    SegmentBookmarks:{ list:() => [], lyricRange:() => null },
    LyricPresentation:{ tagLanguage:noop }, LibrarySearch:{ terms:() => [] },
    UiMotion:{ requestFrame:fn => { const id = requestAnimationFrame(fn); return () => cancelAnimationFrame(id); } },
    LiveSignal:{ episodePosition:noop }, persistPlaybackPosition:noop, updateLyricsDisplay:noop, syncDesktopLyrics:noop,
    syncMediaPositionState:noop, pushWallpaperTimeline:noop, maybePreflightNextStream:noop
  });
  const fire = (name, id = 1, x = 0) => seek.dispatchEvent(new PointerEvent(name, { pointerId:id, isPrimary:true, clientX:x, bubbles:true }));
  const flush = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  window.sample = (duration, time) => {
    audio.duration = duration; audio.currentTime = time;
    state.lyrics = Array.from({length:25}, (_, i) => ({t:duration*i/25, text:'第 ' + (i + 1) + ' 句 · 水纹环绕'}));
    audio.dispatchEvent(new Event('loadedmetadata'));
    updateProgress();
  };
  function move(value) { seek.value = value; seek.dispatchEvent(new Event('input')); }
  window.probePreview = async () => {
    sample(10800, 0);
    const rect = seek.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(seek).getPropertyValue('--range-thumb-size'));
    fire('pointermove', 1, rect.left + size/2 + .3754*(rect.width - size));
    const stamp = () => seekPreview.firstElementChild.textContent;
    await flush();
    const hover = stamp();
    fire('pointerdown'); move(375);
    await flush();
    const held = stamp();
    fire('pointercancel');
    sample(.8, 0);
    fire('pointerdown'); move(250);
    await flush();
    const a = stamp(); move(750);
    await flush();
    const b = stamp(); fire('pointercancel');
    return { hover, held, a, b };
  };
  window.probeLost = async () => {
    sample(120, 4); fire('pointerdown'); move(825); await flush();
    audio.duration = NaN; audio.dispatchEvent(new Event('durationchange'));
    const result = [seek.disabled, miniSeek.disabled, state.draggingSeek, seek.hasAttribute('data-seek-hold'), seekPreview.hidden];
    fire('pointercancel');
    return result;
  };
  window.probeCapture = () => {
    sample(120, 4);
    fire('pointerdown'); move(500); fire('lostpointercapture');
    seek.dispatchEvent(new Event('change'));
    const before = audio.currentTime;
    fire('pointerdown'); move(500); fire('pointerup'); fire('lostpointercapture');
    seek.dispatchEvent(new Event('change'));
    return [before, audio.currentTime];
  };
  window.probeSeeking = () => {
    sample(120, 4);
    PlaybackTimeline.jump(16);
    fire('pointerdown'); move(500);
    audio.dispatchEvent(new Event('seeking'));
    const held = state.draggingSeek;
    audio.currentTime = 42;
    audio.dispatchEvent(new Event('seeking'));
    const interrupted = state.draggingSeek;
    fire('pointercancel');
    return [held, interrupted];
  };
  window.probeSelection = () => {
    sample(120, 4);
    fire('pointerdown'); move(500);
    // The next queue item may share the same media URL.
    state.trackSelectionGeneration++;
    PlaybackTimeline.selectionChanged(state.tracks[0]);
    sample(120, 4);
    const key = new KeyboardEvent('keydown', { key:'ArrowRight', bubbles:true, cancelable:true });
    seek.dispatchEvent(key);
    move(600);
    fire('pointerup');
    seek.dispatchEvent(new Event('change'));
    return [key.defaultPrevented, audio.currentTime, state.draggingSeek];
  };
  window.visible = node => {
    const r = node.getBoundingClientRect(), outer = playbackTimelineMenu.getBoundingClientRect();
    const inner = playbackTimelineRows.getBoundingClientRect();
    return r.top >= Math.max(inner.top, outer.top) - 1 && r.bottom <= Math.min(inner.bottom, outer.bottom) + 1;
  };
  window.measure = () => {
    const r = playbackTimelineMenu.getBoundingClientRect();
    const time = playbackTimelineRows.querySelector('[aria-current] time');
    const label = time.nextElementSibling;
    const actions = [...document.querySelectorAll('.playback-timeline-actions button')];
    return { width:innerWidth, height:innerHeight, menu:[r.left,r.top,r.width,r.height], time:[time.clientWidth,time.scrollWidth],
      overflow: time.clientHeight > parseFloat(getComputedStyle(time).lineHeight) + 1 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || time.scrollWidth > time.clientWidth + 1 ||
        time.getBoundingClientRect().left + time.scrollWidth > label.getBoundingClientRect().left ||
        actions.some(button => button.scrollWidth > button.clientWidth+1) };
  };
}
