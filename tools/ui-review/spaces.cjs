'use strict';
module.exports = async function spaces({
  e,
  snap,
  go,
  test,
  ok,
  runJS,
  theme,
  wait,
  click,
  out,
  call,
  socket,
}) {
  const fs = require('node:fs'),
    path = require('node:path');
  const modes = process.env.RIPPLE_REVIEW_MODES?.split(',') || [
    'immersive',
    'standard',
    'vinyl',
    'lyrics',
    'vinyl',
    'collage',
    'stage',
    'standard',
  ];
  const light = !!process.env.RIPPLE_REVIEW_LIGHT,
    sceneId = process.env.RIPPLE_REVIEW_SCENES || 'sleeve_exhibit',
    hold = Number(process.env.RIPPLE_REVIEW_HOLD) || 1080;
  const populated = !!process.env.RIPPLE_REVIEW_POPULATED;
  if (populated) {
    const fixture = await require('./collection-data.cjs')({ runJS, socket, count: 40, playlists: 2 });
    fixture.close();
    await runJS(() => {
      const tracks = state.tracks.slice(2, 23);
      tracks.splice(7, 1, state.tracks[state.current]);
      replacePlayQueue(tracks.map(({ id }, i) => ({ trackId: id, queueEntryId: 'wall-' + i })));
      queueEdits.reset(state.playQueue);
      MusicSpace.refresh();
    });
  }
  await theme(light ? 'light' : 'dark', 'liquid');
  await runJS(
    (id, style, motion) => {
      if (motion) applyMotionStyle(motion, false);
      applySceneFromBrowser(id);
      ListeningStudio.set('stageStyle', style);
      MusicSpace.seek(2.1);
      state.autoHide = false;
    },
    sceneId,
    process.env.RIPPLE_REVIEW_STAGE_LIST || 'glass_type',
    process.env.RIPPLE_REVIEW_MOTION_STYLE || ''
  );
  await go('standard');
  await wait(1100);
  if (process.env.RIPPLE_REVIEW_WARM) {
    for (const mode of new Set(modes)) {
      if (mode === 'standard') continue;
      await click('#duetModes [data-duet=' + mode + ']');
      await wait(mode === 'vinyl' ? 2370 : 1260);
    }
    await go('standard');
    await wait(1220);
  }
  const film =
    process.env.RIPPLE_REVIEW_FILM &&
    (await require('./movie.cjs')({ out, call, socket, maxWidth: 1480, maxHeight: 860, quality: 93 }));
  await runJS(() => {
    window.__picks = [];
    window._seq = 0;
    window.__watch = true;
    const stage = document.getElementById('performanceStage');
    const wall = document.getElementById('collageViewport');
    const tools = document.getElementById('collageTools');
    const player = document.getElementById('playerView');
    const copy = player.querySelector('.track-copy');
    const sleeve = document.getElementById('coverWrap');
    const rect = (node) => {
      const r = node.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    };
    const alpha = (node) => Number(getComputedStyle(node).opacity);
    const poll = (t) => {
      const seq = window._seq,
        scene = SceneTransitions.status(),
        mode = document.body.dataset.playerShell;
      const ui = UiMotion.status(),
        anim = ListeningDesign.inspect().journey;
      const mover = document.querySelector('.motion-artwork');
      const box = (node) => {
        if (!node?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
        const r = node.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height, Number(getComputedStyle(node).opacity) * 100].map(Math.round);
      };
      const leaving = player.classList.contains('wall-leaving');
      const frame = mode === 'standard' && player.querySelector('.stage-frame,.stage-departure');
      const room = leaving ? {
        wall: rect(wall), stage: rect(stage), screen: [0, 0, innerWidth, innerHeight],
        before: alpha(wall), after: alpha(stage),
        inactive: wall.inert && tools.inert && wall.hidden && tools.hidden,
      } : null;
      window.__picks.push({
        room,
        caption: frame ? [
          alpha(frame),
          alpha(copy),
          sleeve.classList.contains('motion-muted-frame') ? 0 : alpha(sleeve),
          frame.getAttribute('aria-hidden') === 'true' && getComputedStyle(frame).pointerEvents === 'none',
          !frame.querySelector('[id]'),
        ] : null,
        t: Math.round(t),
        seq,
        mode,
        anim,
        move: box(mover),
        art: ui.artwork,
        space: ui.space,
        scene: scene.snapshot,
        stage: scene.stageWaiting || scene.stageCopy,
        sleeve: box(document.querySelector('#sleeveTarget')),
        cover: box(document.querySelector('#cover')),
        deck: box(document.querySelector('#deckModel')),
        delay: document.querySelectorAll('.motion-artwork,.scene-transition-snapshot').length,
        muted: document.querySelectorAll('.motion-artwork-muted').length,
      });
      if (window.__watch) requestAnimationFrame(poll);
    };
    document.getElementById('duetModes').addEventListener(
      'click',
      (ev) => {
        if (!ev.target.closest('button[data-duet]')) return;
        window._seq++;
        const from = document.body.dataset.playerShell;
        window.__picks.push({
          start: performance.now(), seq: window._seq, from,
          wall: from === 'collage' ? rect(wall) : null,
          poster: from === 'collage' && !!ListeningDesign.artworkSurface()?.node?.getClientRects().length,
          cue: from === 'stage' && [...stage.querySelectorAll(
            '.feature-stage canvas,.book-view,.song-picture,.folio-stage,#chatStage,#pvStageCaption,.performance-poem'
          )].some(node => node.checkVisibility({ visibilityProperty: true, opacityProperty: true })),
        });
      },
      true
    );
    requestAnimationFrame(poll);
  });
  const summary = [];
  try {
    await wait(400);
    for (const [i, mode] of modes.entries()) {
      if (film) film.mark(mode);
      await click('#duetModes [data-duet=' + mode + ']');
      await wait((i === 2 ? hold * 1.46 : hold) - 105);
      const result = await runJS(() => ({
        mode: document.body.dataset.playerShell,
        picked: document.querySelector('#duetModes [aria-pressed=true]')?.dataset?.duet,
        live: ListeningDesign.inspect().journey,
        wall: !!document.querySelector('#playerView.wall-leaving,#collageViewport[inert],#collageTools[inert]'),
        departure: !!document.querySelector('.stage-departure'),
        ui: UiMotion.status(),
        scene: SceneTransitions.status(),
        deck: RecordPlayer3D?.mode,
      }));
      summary.push({ mode, result });
      if (!film) await snap(i + '-' + mode, 70);
    }
  } finally {
    if (film) await film.stop();
  }
  const records = await e('window.__watch=false;window.__picks');
  fs.writeFileSync(path.join(out, 'spaces.json'), JSON.stringify({ summary, records }));
  const per = summary.map(({ mode, result }, i) => {
    const samples = records.filter((q) => q.seq === i + 1),
      start = samples.shift()?.start || 0;
    const d = samples.map((p, j) => p.t - (j === 0 ? start : samples[j - 1].t));
    return [
      mode,
      result.mode,
      result.picked,
      Math.round(samples[0]?.t - start),
      Math.round(Math.max(...d)),
      samples.filter((r) => r.move).length,
      samples.filter((r) => r.scene).length,
      Math.round((samples.filter((p) => p.anim || p.art || p.scene).at(-1)?.t || start) - start),
      result.ui.pending,
      result.scene.active,
      result.deck,
    ].join(' ');
  });
  console.log(per);
  const fits = (box, target) => target.every((v, i) => Math.abs(box[i] - v) < 1);
  for (const [i, to] of modes.entries()) {
    const segment = records.filter((p) => p.seq === i + 1);
    const route = segment[0];
    if (route?.from === 'collage' && to === 'stage') {
      const rooms = segment.map((p) => p.room).filter(Boolean);
      test('wall stays visible while the stage appears', rooms.some((r) => r.before > .8 && r.after < .15));
      test('outgoing wall cannot receive input', rooms.every((r) => r.inactive));
      test('wall stays in its original bounds', rooms.every((r) => fits(r.wall, route.wall)));
      test('incoming stage always fills the viewport', rooms.every((r) => fits(r.stage, r.screen)));
      test('wall clears before the new cue', rooms.every((r) => Math.min(r.before, r.after) < .006));
      if (populated) test('departing wall has the active sleeve', route.poster);
      if (!process.env.RIPPLE_REVIEW_STAGE_LIST || process.env.RIPPLE_REVIEW_STAGE_LIST === 'glass_type') {
        test('no separate artwork crosses glass lyrics', !segment.some((p) => p.move || p.art));
      }
    }
    if (route?.cue && to === 'standard') {
      const cues = segment.map((p) => p.caption).filter(Boolean);
      test('last frame survives the return', cues.some(([old]) => old > .9));
      test('old stage is inert and has no duplicate controls', cues.every(([, , , inert, unique]) => inert && unique));
      test('no duplicate lyrics during return', cues.every(([old, next]) => Math.min(old, next) < .006));
      test('returning sleeve clears the stage text', cues.every(([old, , cover]) => Math.min(old, cover) < .006));
    }
  }
  test(
    'six targets and controls agree',
    summary.every((s) => s.mode === s.result.picked && s.mode === s.result.mode)
  );
  test(
    'late layers released',
    summary.every(
      ({ result }) =>
        !result.live &&
        !result.wall &&
        !result.departure &&
        !result.ui.artwork &&
        !result.ui.space &&
        !result.scene.snapshot &&
        !result.scene.stageCopy
    )
  );
  if (!process.env.RIPPLE_REVIEW_PLAYONLY) {
    await runJS(() => {
      for (const id of [
        'vinyl',
        'standard',
        'immersive',
        'lyrics',
        'stage',
        'vinyl',
        'collage',
        'stage',
        'collage',
        'standard',
        'immersive',
      ])
        ListeningDesign.go(id);
    });
    await wait(1150);
    await ok(
      'rapid changes leave latest route only',
      "document.body.dataset.playerShell==='immersive'&&!document.querySelector('.motion-artwork,.motion-artwork-muted,.scene-transition-snapshot,.motion-reading-outgoing,.stage-departure,.wall-leaving,#collageViewport[inert],#collageTools[inert]')&&!ListeningDesign.inspect().journey"
    );
    await e('state.comfortMotion=true;syncComfortMotion()');
    for (const mode of modes) {
      await click('#duetModes [data-duet=' + mode + ']');
      await ok(
        'quiet ' + mode,
        "!UiMotion.status().artwork&&!UiMotion.status().space&&!SceneTransitions.status().snapshot&&!document.querySelector('.motion-outgoing,.motion-reading-outgoing,.stage-departure,.wall-leaving,#collageViewport[inert],#collageTools[inert]')"
      );
    }
  }
};
