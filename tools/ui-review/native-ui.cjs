'use strict';
module.exports = async (ctx) => {
  const { report, runJS, test, e, wait, snap, ok, press, click, theme, page, go } = ctx;
  const { tap, shown, back, geometry } = require('./viewport.cjs')(ctx);
  // This fixture replaces the library without saving. The sidebar, search
  // results, queue index and rows must still point to the same tracks.
  const changes = await runJS(() => {
    const original = state.tracks;
    const current = state.current;
    const sample = () => {
      renderTrackList();
      const rows = libraryRows();
      const queue = queueTrackLookup();
      const ids = Array.from(document.querySelectorAll('#trackList .track-row'), (row) => row.dataset.trackId);
      return (
        Number(document.getElementById('libraryCount').textContent) === state.tracks.length &&
        rows.length === state.tracks.length &&
        ids.length === rows.length &&
        rows.every(({ track, index }, i) =>
          track === state.tracks[index] && ids[i] === track.id && queue.get(track.id) === track
        )
      );
    };
    try {
      const initial = sample();
      state.tracks = original.slice().reverse();
      state.current = state.tracks.indexOf(original[current]);
      const sameLength = sample();
      const last = state.tracks.pop();
      state.current = 0;
      const shorter = sample() && !queueTrackLookup().has(last.id);
      state.tracks.push(last);
      const longer = sample();
      return { initial, sameLength, shorter, longer };
    } finally {
      state.tracks = original;
      state.current = current;
      renderTrackList();
    }
  });
  for (const [key, match] of Object.entries(changes)) test('library and queue after ' + key, match);
  const fixtures = await require('./collection-data.cjs')(ctx);
  try {
    const visit = async (view) => {
      if (await e("state.activeView==='player'")) await tap('#duetNav');
      await tap('#mainNavigation .nav-item[data-view=' + view + ']', 640);
      test('navigated to ' + view, (await e('state.activeView')) === view);
    };
    await runJS(() => {
      state.mine.loaded = true;
      state.comfortMotion = false;
      syncComfortMotion();
      const bounds = (element) => {
        if (!element) return null;
        const { x, y, width, height } = element.getBoundingClientRect();
        return [x, y, width, height];
      };
      const part = (id) => bounds(document.getElementById(id));
      const layout = () => ['coverWrap', 'miniLyric'].map(part);
      document.addEventListener(
        'click',
        (event) => {
          const trigger = event.target.closest('#duetNav,#duetTuneLyrics');
          if (!trigger) return;
          const sample = { id: trigger.id, before: layout() };
          window.__reframe = sample;
          requestAnimationFrame(() => {
            sample.start = layout();
            sample.animations = ['coverWrap', 'miniLyric'].map((id) =>
              document
                .getElementById(id)
                .getAnimations()
                .some((fx) => fx.id === 'listening-reframe')
            );
          });
        },
        true
      );
      window.__recordMovement = () => {
        const control = document.getElementById(state.activeView === 'player' ? 'play' : 'miniPlay');
        const transport = control.getAnimations().find((a) => a.id === 'page-transport');
        const output = {
          at: performance.now(),
          play: bounds(control),
          incoming: bounds(document.querySelector('.view.active')),
          leaving: bounds(document.querySelector('.motion-outgoing')),
          playerVisible: getComputedStyle(document.getElementById('playerView')).visibility === 'visible',
          railVisible: getComputedStyle(document.getElementById('mainNavigation')).visibility === 'visible',
          progress: transport?.currentTime ?? null,
          view: state.activeView,
          motion: UiMotion.status(),
          art: document.querySelectorAll('.motion-artwork').length,
          inert: [...document.querySelectorAll('.motion-outgoing')].every(
            (p) => p.inert && p.getAttribute('aria-hidden') === 'true'
          ),
        };
        const waiting = document.querySelector('#coverWrap.motion-muted-frame .cover-aura');
        if (waiting) output.emptyGlow = Number(getComputedStyle(waiting).opacity);
        const marker = document.querySelector('.nav-active-track');
        if (marker?.getBoundingClientRect().height) {
          output.clock = marker
            .getAnimations()
            .map((f) => [f.playState, f.currentTime, f.effect?.getTiming().duration]);
          output.position = marker.getBoundingClientRect().y;
          output.target = document.querySelector('.nav-item.active').getBoundingClientRect().y;
        }
        return output;
      };
      const contentLayout = (view) => {
        if (!view || view.id === 'playerView') return null;
        const host = view.getBoundingClientRect();
        const items = view.querySelectorAll(
          '#trackList, #trackList .track-row:nth-child(8) .mini-cover, #sourceHome, #mineHome, #playlistWorkspace'
        );
        return Array.from(items).flatMap((node) => {
          const r = node.getBoundingClientRect();
          return r.width ? [r.x - host.x, r.y - host.y, r.width, r.height, node.scrollTop] : [];
        });
      };
      const capture = () => {
        window.__navigationBefore = __recordMovement();
        const view = document.querySelector('.view.active');
        const initial = contentLayout(view);
        window.__navigationBefore.content = initial;
        window.__navigationFrames = [];
        let samples = 0;
        const record = () => {
          const sample = __recordMovement();
          if (initial && view.classList.contains('motion-outgoing')) sample.content = contentLayout(view);
          window.__navigationFrames.push(sample);
          if (++samples < 20) requestAnimationFrame(record);
        };
        requestAnimationFrame(record);
      };
      document.getElementById('mainNavigation').addEventListener('click', capture, true);
    });
    const verifyDock = async (name, frames) => {
      const before = await e('__navigationBefore');
      const start = frames.find((x) => x.progress != null);
      const delta = start && Math.max(...before.play.map((v, i) => Math.abs(v - start.play[i])));
      (report.transportFlights ??= []).push({ name, before, start, delta });
      test(name + ' primary key starts at previous screen location', start && delta < 3);
      test(
        name + ' visible movement',
        frames.some((f) => f.progress > 20 && f.progress < 330)
      );
    };
    const verifyReturn = async (name) => {
      const { initial, frames, glows } = await runJS(() => ({
        initial: __navigationBefore.content,
        frames: __navigationFrames.filter((f) => f.content).map((f) => f.content),
        glows: __navigationFrames.filter((f) => f.emptyGlow != null).map((f) => f.emptyGlow),
      }));
      test(name + ' waits for the returning sleeve before lighting its frame', glows.length > 0 && glows.every((v) => v === 0));
      const drift = Math.max(
        ...frames.map((frame) =>
          frame.length === initial.length ? Math.max(...initial.map((v, i) => Math.abs(frame[i] - v))) : Infinity
        )
      );
      (report.returnLayouts ??= []).push({ name, initial, samples: frames.length, drift });
      test(
        name + ' preserves scroll, inner bounds and row position while returning to playback',
        initial.length > 0 && frames.length > 0 && drift < 1.25
      );
    };
    // Loaded lyrics can change the layout after the player's first measure.
    // Each object should depart at its current position on the very first tap.
    for (const trigger of ['duetNav', 'duetNav', 'duetTuneLyrics']) {
      await tap('#' + trigger, 710);
      const sample = await runJS(() => ({
        ...window.__reframe,
        after: ['coverWrap', 'miniLyric'].map((id) => {
          const { x, y, width, height } = document.getElementById(id).getBoundingClientRect();
          return [x, y, width, height];
        }),
      }));
      (report.layoutFlights ??= []).push(sample);
      for (const [i, name] of ['cover', 'lyrics'].entries()) {
        const { before, start, after, animations } = sample;
        test(
          trigger + ' places ' + name + ' at the measured origin',
          before[i][2] > 0 && animations?.[i] && before[i].every((v, k) => Math.abs(v - start[i][k]) < 3)
        );
        test(trigger + ' travels with ' + name, Math.abs(after[i][0] - before[i][0]) > 12);
      }
    }
    await back();
    await wait(260);
    await ok(
      'layout settled after quick edit',
      '!UiMotion.status().pending&&document.getElementById("playerTuning").hidden'
    );
    await visit('library');
    const frames = await e('__navigationFrames');
    test('one shared cover during arrival in library', Math.max(...frames.map((f) => f.art)) === 1);
    test(
      'hidden player chrome is never painted behind library',
      frames.length > 0 && frames.every((f) => !f.playerVisible)
    );
    await verifyDock('library', frames);
    const top = await runJS(() => {
      const list = document.getElementById('trackList');
      list.scrollTop = 325;
      return list.scrollTop;
    });
    await wait(370);
    const prior = await e('__recordMovement()');
    await visit('online');
    const arrival = await e('__navigationFrames');
    report.pageArrival = { prior, arrival };
    const start = arrival.find((f) => f.leaving)?.leaving;
    test(
      'no duplicate sidebar offset on departing list',
      start && prior.incoming.every((v, i) => Math.abs(v - start[i]) < 2)
    );
    test(
      'departing page is inert and hidden from accessibility',
      arrival.some((f) => f.motion.outgoing === 1) && arrival.every((f) => f.inert)
    );
    test(
      'page settles without a duplicate layer',
      await e('!UiMotion.status().outgoing&&!UiMotion.status().artwork')
    );
    if (prior.position != null)
      test(
        'selection travels between visible rows',
        arrival.some(
          (f) =>
            f.position != null && Math.abs(f.position - prior.position) > 1 && Math.abs(f.target - f.position) > 1
        )
      );
    await visit('mine');
    const history = await geometry('history', ['#pageBack', '#pageForward']);
    test(
      'navigation history targets',
      Object.values(history).every((r) => Math.min(r.width, r.height) >= 35.5)
    );
    for (const [b, to] of [
      ['pageBack', 'online'],
      ['pageBack', 'library'],
      ['pageForward', 'online'],
    ]) {
      await tap('#' + b, 540);
      test('history ' + b + ' to ' + to, (await e('state.activeView')) === to);
      if (to === 'library')
        test(
          'track list scroll restores (' + top + ')',
          top > 100 && Math.abs((await e("document.getElementById('trackList').scrollTop")) - top) < 2
        );
    }
    await e('document.activeElement?.blur()');
    await press('ArrowLeft', 'ArrowLeft', 37, 1);
    await ok('Alt+Left navigates without skipping track', 'state.activeView==="library"&&state.current===0');
    await press('ArrowRight', 'ArrowRight', 39, 1);
    await ok('Alt+Right navigates without skipping track', 'state.activeView==="online"&&state.current===0');
    await wait(460);
    await visit('player');
    const returning = await e('__navigationFrames');
    await verifyDock('player', returning);
    await verifyReturn('online');
    test(
      'return leaves the navigation drawer closed',
      returning.every((f) => !f.railVisible)
    );
    await ok('discarded forward branch', '!UiNavigation.inspect().canForward');
    await tap('#duetNav');
    await tap('#commandCenterButton');
    await tap('#commandList [data-command="page-back"]');
    await ok('history available through commands', 'state.activeView==="online"');
    await visit('player');
    for (const page of ['mine', 'library']) {
      await visit(page);
      if (page === 'library') {
        await e("document.getElementById('trackList').scrollTop=325");
        await wait(300);
      }
      await visit('player');
      await verifyReturn(page);
    }
    const id = await e('state.tracks[state.current].id');
    await e('audio.loop=true;setPlaybackIntent(true);void playAudio()');
    await wait(540);
    await ok('local WAV clock moving with output muted', '!audio.paused&&audio.currentTime>0');
    const reversal = await runJS(async () => {
      const sleep = (t) => new Promise((r) => setTimeout(r, t));
      const box = () => {
        const b = document.querySelector('.motion-artwork')?.getBoundingClientRect();
        return b ? [b.x, b.y, b.width, b.height] : null;
      };
      switchView('library');
      await sleep(94);
      const first = box();
      switchView('player');
      const next = box();
      return { first, next, count: document.querySelectorAll('.motion-artwork').length };
    });
    report.artworkReversal = reversal;
    test(
      'changing direction keeps the live cover rectangle',
      reversal.count === 1 &&
        reversal.first &&
        reversal.next &&
        reversal.first.every((v, i) => Math.abs(v - reversal.next[i]) < 1)
    );
    await wait(670);
    await ok(
      'artwork restored after reversing',
      '!UiMotion.status().artwork&&!document.querySelector(".motion-artwork-muted")'
    );
    await go('immersive');
    await wait(700);
    const scene = await runJS(async () => {
      setScene('lightsea');
      await new Promise((r) => setTimeout(r, 90));
      const first = SceneTransitions.status();
      setScene('orrery');
      return {
        first,
        after: SceneTransitions.status(),
        count: document.querySelectorAll('.scene-transition-snapshot:not(.atmosphere-transition-snapshot)')
          .length,
      };
    });
    report.sceneReversal = scene;
    test(
      'one bounded image during a scene reversal',
      scene.first.snapshot &&
        scene.after.snapshot &&
        scene.count === 1 &&
        scene.after.bytes <= (scene.after.atmosphereSnapshot ? 2 : 1) * 1280 * 960 * 4
    );
    // The first shader link is asynchronous. Measure its actual wait separately
    // from the timed fade and require release within the renderer's timeout.
    report.sceneDelay = await runJS(async () => {
      const start = performance.now();
      let link = null;
      while (performance.now() - start < 6200) {
        const s = SceneTransitions.status();
        if (link === null && s.active) link = performance.now() - start;
        if (!s.snapshot && !s.active) break;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return {
        link,
        elapsed: performance.now() - start,
        scene: state.scene,
        pending: window.SceneCinema?.pending(state.scene),
      };
    });
    await ok(
      'scene releases snapshot after transition',
      '!SceneTransitions.status().snapshot&&!SceneTransitions.status().active'
    );
    await snap('mode-immersive', 60);
    await go('standard');
    await wait(540);
    await snap('mode-standard', 80);
    const shapes = await runJS(async () => {
      const samples = [];
      for (let i = 0; i < 6; i++) {
        void ListeningDesign.go(i % 2 ? 'standard' : 'immersive');
        await new Promise((r) => setTimeout(r, 92));
        for (const s of ['.transport', '#duetModes', '#play']) {
          const n = document.querySelector(s),
            b = n.getBoundingClientRect();
          samples.push({
            s,
            width: b.width,
            height: b.height,
            scale: getComputedStyle(n).scale,
            ratio: b.width / n.offsetWidth / (b.height / n.offsetHeight),
          });
        }
      }
      return samples;
    });
    report.controlShape = shapes;
    test(
      'controls preserve their aspect during six interruptions',
      shapes.every((s) => Math.abs(1 - s.ratio) < 0.025)
    );
    await wait(820);
    await ok(
      'mode switch cleans up',
      '!UiMotion.status().active&&!UiMotion.status().pending&&!UiMotion.status().artwork'
    );
    const materials = {};
    for (const material of ['default', 'frosted', 'liquid']) {
      await theme('light', material);
      await page('tools:.performance-card');
      const parts = [
        '#effectPanel',
        '.panel-title',
        '#settingsSteps',
        '#closePanel',
      ];
      await require('./workspace-settled.cjs')(runJS, parts);
      const r = await geometry('material-' + material, parts);
      const surface = await runJS(() => {
        const panel = document.getElementById('effectPanel'),
          css = getComputedStyle(panel);
        return [
          state.material,
          css.backgroundColor,
          css.backgroundImage,
          css.boxShadow,
          css.backdropFilter,
          css.borderRadius,
        ];
      });
      test('material remains selected ' + material, surface[0] === material);
      const base = report.geometry['material-default'];
      test(
        material + ' keeps panel, header and navigation geometry',
        Object.entries(r).every(([k, v]) =>
          ['x', 'y', 'width', 'height'].every((coord) => Math.abs(base[k][coord] - v[coord]) < 1)
        )
      );
      materials[material] = surface;
      await snap('material-' + material, 110);
      await tap('#closePanel');
    }
    report.surfaces = materials;
    test(
      'three distinct material treatments',
      new Set(Object.values(materials).map((v) => JSON.stringify(v.slice(1)))).size === 3
    );
    await tap('#openPanel');
    if (!(await shown('#panelTabs'))) await tap('#settingsBack');
    const view = await e('state.activeView');
    await click('#panelTabs [data-panel-tab=audio]');
    const changes = await e('UiMotion.status()');
    report.transit = changes;
    await wait(370);
    await press('ArrowLeft', 'ArrowLeft', 37, 1);
    test(
      'Alt+Left in the settings editor does not consume music history',
      (await e('state.activeView')) === view
    );
    await wait(420);
    if (await shown('#closePanel')) await tap('#closePanel');
    await tap('#queueButton');
    await click('#queueTabHistory');
    await ok('queue history selected while changing tabs', 'state.queueTab==="history"');
    await click('#queueTabUpNext');
    await back();
    await ok('queue animation released', '!UiMotion.status().active');
    report.performance = await runJS(async () => {
      const sleep = (t) => new Promise((r) => setTimeout(r, t));
      const frames = [],
        longTasks = [];
      let last = 0,
        frame = 0,
        running = true,
        maxSurfaces = 0,
        maxEffects = 0,
        staleEffects = 0,
        maxPageOwners = 0,
        maxOutgoing = 0,
        maxArtwork = 0;
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          if (longTasks.length < 128) longTasks.push({ ms: entry.duration, at: entry.startTime });
      });
      observer.observe({ type: 'longtask', buffered: false });
      const tick = (now) => {
        if (last && frames.length < 1500) frames.push(now - last);
        last = now;
        const status = UiMotion.status({ hierarchy: true });
        const { targets, owners, stale } = status.page;
        maxEffects = Math.max(maxEffects, status.active);
        maxPageOwners = Math.max(maxPageOwners, owners);
        staleEffects = Math.max(staleEffects, stale);
        maxSurfaces = Math.max(maxSurfaces, status.active - targets + owners);
        maxOutgoing = Math.max(maxOutgoing, status.outgoing);
        maxArtwork = Math.max(maxArtwork, document.querySelectorAll('.motion-artwork').length);
        if (running) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      try {
        for (let i = 0; i < 32; i++) {
          switchView(['library', 'online', 'mine', 'player'][i % 4], { localOnly: true });
          await sleep(40);
          UiLayout.openDestination(i % 2 ? 'audio:.listening-goals' : 'tools:.performance-card');
          await sleep(40);
          closePanel();
        }
        await sleep(860);
      } finally {
        running = false;
        cancelAnimationFrame(frame);
        observer.disconnect();
      }
      const sorted = frames.slice().sort((a, b) => a - b),
        percentile = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
      return {
        window: [innerWidth, innerHeight, devicePixelRatio],
        visibility: document.visibilityState,
        samples: frames.length,
        frameIntervals: { p50: percentile(0.5), p95: percentile(0.95), max: sorted.at(-1) },
        longTasks,
        maxSurfaces,
        maxEffects,
        staleEffects,
        maxPageOwners,
        maxOutgoing,
        maxArtwork,
        settled: UiMotion.status(),
        note: 'Intervals between animation callbacks under deliberate interruption with the muted local WAV. Includes CPU scheduling.',
      };
    });
    const sample = report.performance;
    test(
      'animation timing sample is visible and sufficiently long',
      sample.visibility === 'visible' && sample.samples >= 60
    );
    test('no animation target detached or in an inactive page', sample.staleEffects === 0);
    test('at most incoming, outgoing, menu and transport during a page switch', sample.maxPageOwners <= 4);
    test(
      'bounded copies during rapid navigation',
      sample.maxOutgoing <= 1 && sample.maxArtwork <= 1 && sample.maxSurfaces <= 8
    );
    test(
      'no stale page, pending frame or hidden cover',
      !sample.settled.active && !sample.settled.outgoing && !sample.settled.artwork && !sample.settled.pending
    );
    test(
      'track continues throughout navigation',
      (await e('!audio.paused&&state.tracks[state.current].id')) === id
    );
    await ok('bounded history', 'UiNavigation.inspect().entries.length<=24');
    const reduced = await runJS(async () => {
      state.comfortMotion = true;
      syncComfortMotion();
      switchView('player');
      switchView('library');
      await new Promise(requestAnimationFrame);
      const mini = document.getElementById('miniPlayer');
      return {
        visible: mini.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
        animation: getComputedStyle(mini).animationName,
        flights: mini.getAnimations({ subtree: true }).filter((fx) => fx.id === 'page-transport').length,
        user: motionAllowed(),
      };
    });
    test(
      'comfort keeps the small transport visible without an entrance or flight',
      reduced.visible && reduced.animation === 'none' && !reduced.flights && !reduced.user
    );
    await e("UiLayout.openDestination('audio:.eq-setting')");
    await wait(105);
    await ok(
      'comfort mode releases layer work',
      '!UiMotion.status().active&&!UiMotion.status().artwork&&!UiMotion.status().outgoing&&!UiMotion.status().pending'
    );
    await tap('#closePanel');
    await snap('library-redesign', 230);
    for (const view of ['grid', 'collage', 'list']) {
      await runJS((view) => RoomExperience.browse('library', view), view);
      await wait(90);
      const available = await runJS(() => {
        const field = document.getElementById('librarySearch');
        const hint = getComputedStyle(field, '::placeholder');
        const context = document.createElement('canvas').getContext('2d');
        context.font = [hint.fontWeight, hint.fontSize, hint.fontFamily].join(' ');
        return field.clientWidth - context.measureText(field.placeholder).width;
      });
      test('library search hint fits ' + view, available >= 1);
    }
    await tap('#libraryView .cc-layout summary');
    await tap('#librarySort');
    await snap('sort-redesign', 40);
    await back();
    await e(
      'state.comfortMotion=false;syncComfortMotion();audio.loop=false;setPlaybackIntent(false);audio.pause()'
    );
    await visit('player');
  } finally {
    fixtures.close();
  }
};
