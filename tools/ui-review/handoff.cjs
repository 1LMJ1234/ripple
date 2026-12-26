'use strict';

// Sample displayed opacity at the compositor time seen by each animation
// frame. The return and the forward route must each show one editor.
module.exports = async function handoff({ click, layout, runJS, wait, test, theme, change }) {
  await theme(process.env.RIPPLE_REVIEW_LIGHT ? 'light' : 'dark', 'liquid');
  const tool = (k) => '#playerTuning [data-tool=' + k + ']';
  await click('#duetTuneLyrics');
  await wait(560);
  await change(tool('size'), 117);
  await runJS(() => EditSession.prefer('full'));
  for (const [i, kind] of ['page', 'side', 'float'].entries()) {
    if (i) {
      await click(tool('side'));
      await wait(550);
    }
    await layout(kind);
    const style = ['fluid', 'vivid', 'calm'][i];
    await runJS((id) => {
      applyMotionStyle(id, false);
    }, style);
    for (const forward of [true, false]) {
      const entry = forward ? tool('detail') : '#settingsBack';
      await runJS((selector) => {
        const quick = document.getElementById('playerTuning');
        const desk = document.getElementById('effectPanel');
        const content = quick.querySelector('.qt-content');
        const editor = desk.querySelector('.panel-navigation');
        const toolbar = document.getElementById('duetModes');
        const dock = document.querySelector('#playerView .transport');
        const lyric = document.querySelector('#playerView .track-copy');
        const alpha = (el) => {
          if (!el.checkVisibility({ visibilityProperty: true })) return 0;
          return Number(getComputedStyle(el).opacity);
        };
        window.__crossing = [];
        document.querySelector(selector).addEventListener('click', () => {
          const start = performance.now();
          function sample() {
            const active = desk.dataset.workspaceFlight;
            const elapsed = Math.round(performance.now() - start);
            const a = quick.getBoundingClientRect(), b = desk.getBoundingClientRect();
            const separation = Math.max(...['left', 'top', 'width', 'height'].map(k => Math.abs(a[k] - b[k])));
            __crossing.push({
              elapsed, active, layout: desk.dataset.settingsLayout, separation,
              surface: alpha(quick), text: alpha(quick) * alpha(content), sheet: alpha(desk),
              labels: alpha(editor) * alpha(desk), scale: getComputedStyle(desk).scale,
              filter: getComputedStyle(quick).backdropFilter,
              single: quick.hasAttribute('data-shared-glass') && getComputedStyle(quick).backdropFilter === 'none',
              toolbar: alpha(toolbar), dock: alpha(dock), lyric: alpha(lyric),
              inert: active === 'in' ? quick.inert : desk.inert,
            });
            if (active && elapsed < 1200) requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        }, { capture: true, once: true });
      }, entry);
      await click(entry);
      // Refraction is rebuilt asynchronously after the last moving edge.
      // Observe the actual handoff and the filter becoming available. Count
      // two presented frames so a transient owner cannot satisfy the check.
      const settled = await runJS((target) => new Promise(resolve => {
        const start = performance.now();
        let stable = 0;
        const timer = setTimeout(() => resolve(false), 2400);
        function sample() {
          if (performance.now() - start >= 2400) return;
          const local = document.body.dataset.glassBudget === 'local' &&
            !matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)').matches;
          const panel = document.getElementById(target);
          const pixels = panel.offsetWidth * panel.offsetHeight * devicePixelRatio ** 2;
          const filter = getComputedStyle(panel).backdropFilter;
          const settled = pixels > 720000 ?
            !document.querySelector('[data-optic]') && !filter.includes('rippleSheet') &&
            filter.includes('blur(') && filter.includes('saturate(') :
            panel.hasAttribute('data-optic') && filter.includes('rippleSheet');
          const done = window.__crossing.length && !window.__crossing.at(-1).active &&
            !document.querySelector('[data-workspace-flight],[data-shared-glass]') &&
            (!local || settled);
          stable = done ? stable + 1 : 0;
          if (stable >= 2) {
            clearTimeout(timer);
            resolve(true);
          } else requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      }), forward ? 'effectPanel' : 'playerTuning');
      const result = await runJS((id) => ({
        frames: window.__crossing,
        focus: document.activeElement.dataset.tool,
        size: ListeningStudio.quickRead().size,
        area: document.getElementById(id).offsetWidth * document.getElementById(id).offsetHeight * devicePixelRatio ** 2,
        blur: getComputedStyle(document.getElementById(id)).backdropFilter,
        background: getComputedStyle(document.getElementById(id)).backgroundColor,
        edge: getComputedStyle(document.getElementById(id)).boxShadow,
        refraction: document.querySelector('[data-optic]')?.id,
        canRefract: document.body.dataset.glassBudget === 'local' &&
          !matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)').matches,
        pending: document.querySelectorAll('[data-workspace-flight],[data-shared-glass]').length,
        active: document.getAnimations().filter((a) => a.id.startsWith('workspace-')).length,
      }), forward ? 'effectPanel' : 'playerTuning');
      const frames = result.frames.filter((a) => a.active);
      const label = kind + ' ' + style + (forward ? ' in' : ' out');
      const last = result.frames.at(-1);
      const overlap = Math.max(...frames.map((a) => Math.min(a.text, a.labels)));
      const open = frames.some((a) => a.surface > 0 && a.surface < 1);
      const eased = (key) => frames.some((a) => a[key] > 0 && a[key] < .999);
      console.log(label, frames.length, overlap, 'last', JSON.stringify(last));
      test(label + ' reach and retain the final surface', settled);
      test(label + ' shared motion', frames.length > 2 && open && frames.every((a) => a.inert));
      test(label + ' legible controls', overlap < .006 && frames.some((a) => a.labels > .05));
      if (style !== 'calm') {
        const bad = frames.find((a) => !a.single || a.sheet <= .99);
        if (bad) console.log(label + ' not shared', JSON.stringify(bad));
        test(label + ' single backdrop', frames.every((a) => a.single && a.sheet > .99));
        const error = Math.min(...frames.map(a => a.separation));
        console.log('tool outline at rest', error);
        test(label + ' outline starts or ends at the tool', error < 1);
        test(label + ' full-size labels', frames.every((a) => a.labels <= .006 || a.scale === '1'));
        test(label + ' uses real bounds', frames.some((a) => a.scale !== '1' && a.scale !== 'none'));
      } else {
        test(label + ' local transition', frames.every((a) => !a.single && a.scale === 'none'));
      }
      test(label + ' glass continuity', frames.every((a) => a.surface + a.sheet > .98));
      test(label + ' value, cleanup and focus', result.size === 117 && !result.pending &&
        !result.active && (forward || result.focus === 'detail'));
      if (result.canRefract) {
        console.log('refraction', result.refraction, result.area, result.blur, result.background);
        if (result.area <= 720000) {
          test(label + ' refraction restored', result.refraction === (forward ? 'effectPanel' : 'playerTuning') &&
            result.blur.includes('rippleSheet'));
        } else {
          const transparent = /(?:rgba\(.+, |\/ )0?\.\d+\)/.test(result.background);
          test(label + ' large translucent surface with optical lip', !result.refraction &&
            !result.blur.includes('rippleSheet') && result.blur.includes('blur(') &&
            result.blur.includes('saturate(') && transparent && result.edge !== 'none');
        }
      }
      const actual = frames[0].layout;
      if (actual !== 'side') {
        test(label + ' transport handoff', eased('dock') && (forward ? last.dock === 0 : last.dock > .94));
      }
      if (actual === 'page') {
        test(label + ' header handoff', eased('toolbar') && (forward ? last.toolbar === 0 : last.toolbar > .94));
      }
    }
  }
};
