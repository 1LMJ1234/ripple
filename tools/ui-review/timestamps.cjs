'use strict';
// Simulate long metadata and positions in the isolated player. The pointer
// takes the real UI route, while Escape cancels before committing a seek.
module.exports = async function timestamps({
  theme,
  runJS,
  rect,
  report,
  send,
  call,
  snap,
  escape,
  wait,
  test,
  e,
  go,
}) {
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  await runJS(() => {
    state.autoHide = false;
    state.comfortMotion = true;
    syncComfortMotion();
    window.__reviewClock = { orig: [MusicSpace.clock, MusicSpace.duration], total: 45221, elapsed: 123 };
    MusicSpace.duration = () => __reviewClock.total;
    MusicSpace.clock = () => __reviewClock.elapsed;
  });
  const inspect = async (view, times) =>
    runJS(
      (view, times) => {
        const mini = state.activeView !== 'player';
        const ids = mini ? ['miniCurrentTime', 'miniSeek', 'miniDuration'] : ['currentTime', 'seek', 'duration'];
        const parts = ids.map((id) => document.getElementById(id));
        const row = mini ? parts[1].closest('.mini-player-timeline') : parts[0].parentElement;
        return times.map(([total, elapsed]) => {
          __reviewClock.total = total;
          __reviewClock.elapsed = elapsed;
          updateProgress();
          const boxes = parts.map((n) => n.getBoundingClientRect());
          const middle = boxes[1],
            end = boxes[2];
          const track = row.getBoundingClientRect();
          return {
            view,
            elapsed,
            labels: [parts[0].textContent, parts[2].textContent],
            input: [middle.x, middle.width].map((n) => +n.toFixed(1)),
            widths: boxes.map((b) => +b.width.toFixed(1)),
            overflow: parts.map((n) => n.scrollWidth - n.clientWidth),
            frame: [track.width, track.height, Math.max(0, track.x - boxes[0].x, end.right - track.right)].map(
              (n) => +n.toFixed(1)
            ),
          };
        });
      },
      view,
      times
    );
  const dragClock = async (target) => {
    const [base] = await inspect(target, [[4521, 47]]);
    const mini = target === 'library';
    const slider = mini ? '#miniSeek' : '#seek',
      label = mini ? '#miniCurrentTime' : '#currentTime';
    const r = await rect(slider);
    const read = () =>
      runJS(
        (slider, label) => {
          const n = document.querySelector(slider),
            box = n.getBoundingClientRect();
          return {
            label: document.querySelector(label).textContent,
            input: [box.x, box.width],
            preview: PlaybackTimeline.isPreviewing(n),
            cue: n.getAttribute('aria-valuetext'),
          };
        },
        slider,
        label
      );
    const y = r.y + r.h / 2;
    const points = [];
    try {
      await send('mousePressed', r.x + r.w * 0.68, y);
      for (const f of [0.72, 0.79, 0.81, 0.92]) {
        await call('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: r.x + r.w * f,
          y,
          button: 'left',
          buttons: 1,
        });
        await wait(85);
        points.push(await read());
      }
      if (target === 'standard') await snap('after-hour', 95);
      await escape();
    } finally {
      await send('mouseReleased', r.x + r.w * 0.92, y);
    }
    await wait(190);
    const end = await read();
    test(
      target + ' both sides of hour reached',
      points.every((p) => p.preview && p.label === p.cue) &&
        points[0].label.split(':').length === 2 &&
        points.at(-1).label.split(':').length === 3
    );
    test(
      target + ' seek stays under pointer',
      points.every((p) => p.input.every((pos, i) => Math.abs(pos - base.input[i]) < 0.2))
    );
    test(target + ' Escape restores elapsed value', !end.preview && end.label === '00:47' && end.cue === '00:47');
  };
  const states = [];
  try {
    for (const target of ['standard', 'immersive', 'lyrics', 'vinyl', 'collage', 'stage', 'library']) {
      if (target === 'library') {
        await e("switchView('library')");
        await wait(420);
        test(
          'library transport stays with the imported tracks',
          await e("state.tracks.length === 2 && document.querySelectorAll('#trackList .track-row').length === 2")
        );
      } else await go(target);
      const info = await inspect(target, [
        [4521, 3589],
        [4521, 3655],
        [45221, 40],
        [45221, 42705],
        [220, 113],
      ]);
      states.push(info);
      console.log(
        target,
        info.map((p) => p.input.join('/')).join(' '),
        Math.max(...info.flatMap((p) => [...p.overflow, p.frame[2]]))
      );
      test(
        target + ' no overlap at hour or ten hours',
        info.every((p) => p.frame[2] <= 1 && p.overflow.every((n) => n <= 1) && p.input[1] > 85)
      );
      test(
        target + ' no track jump within a recording',
        [0, 2].every((i) => info[i].input.every((v, k) => Math.abs(v - info[i + 1].input[k]) < 0.2))
      );
      test(target + ' normal track takes back the extra width', info[4].input[1] > info[3].input[1]);
      if (target !== 'library')
        test(
          target + ' shares the standard timeline',
          info.every((sample, i) => sample.input.every((v, j) => Math.abs(v - states[0][i].input[j]) < 0.5))
        );
      if (['standard', 'immersive', 'library'].includes(target)) await dragClock(target);
      await inspect(target, [[45221, 42705]]);
      if (['standard', 'immersive', 'library'].includes(target)) await snap(target, 95);
    }
  } finally {
    await runJS(() => {
      [MusicSpace.clock, MusicSpace.duration] = __reviewClock.orig;
      delete window.__reviewClock;
      updateProgress();
    });
  }
  report.timestamps = states;
};
