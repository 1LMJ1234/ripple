'use strict';

// Read the actual Web Animations keyframes after a pointer click. The names
// for these animations are also used by the UI to cancel an interrupted edit.
module.exports = async function motionPreferences({ click, runJS, wait, test, call }) {
  const quick = '#playerTuning ';
  const tool = (name) => quick + '[data-tool=' + name + ']';
  const measure = async (style, action) => {
    await runJS((style) => {
      applyMotionStyle(style, false);
      window.__journeyFrames = {};
      const pane = document.getElementById('playerTuning');
      const pin = pane.querySelector('[data-tool=pin]');
      const anchor = pane.dataset.side;
      const startEdge = pane.getBoundingClientRect()[anchor];
      const geometry = { widths: new Set(), drift: 0, distortion: 0 };
      document.getElementById('playerTuning').addEventListener(
        'click',
        () => {
          const start = performance.now();
          function sample() {
            if (pane.hasAttribute('data-tune-resize')) {
              const box = pane.getBoundingClientRect();
              geometry.widths.add(Math.round(box.width));
              geometry.drift = Math.max(geometry.drift, Math.abs(box[anchor] - startEdge));
              geometry.distortion = Math.max(
                geometry.distortion,
                Math.abs(pin.getBoundingClientRect().width - pin.offsetWidth)
              );
              window.__journeyFrames.shape = {
                widths: geometry.widths.size,
                edge: geometry.drift,
                error: geometry.distortion,
              };
            }
            for (const id of ['playerTuning', 'coverWrap']) {
              for (const animation of document.getElementById(id).getAnimations()) {
                if (!['listening-reframe', 'tune-arrive', 'tune-size', 'tune-leave'].includes(animation.id)) continue;
                const first = animation.effect.getKeyframes()[0];
                const [x, y] = String(first.translate || '0')
                  .split(' ')
                  .map(parseFloat);
                window.__journeyFrames[id] = {
                  distance: Math.hypot(x, y || 0),
                  scale: parseFloat(first.scale || '1'),
                  duration: animation.effect.getTiming().duration,
                };
              }
            }
            if (performance.now() - start < 230) requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        },
        { capture: true, once: true }
      );
    }, style);
    await click(tool(action));
    await wait(570);
    const result = await runJS(() => ({
      ...window.__journeyFrames,
      side: document.getElementById('playerTuning').dataset.side,
      width: innerWidth,
      cover: ListeningPersonalization.inspect().standardCover,
      style: state.motionStyle,
      enabled: motionAllowed(),
      detail: document.getElementById('playerTuning').hasAttribute('data-detail'),
      resizing: document.getElementById('playerTuning').hasAttribute('data-tune-resize'),
    }));
    console.log(style, action, JSON.stringify(result));
    test(style + ' active while using ' + action, result.style === style);
    return result;
  };
  await click('#duetTuning [data-tool=visual],#duetTuneVisual,#duetTunePicture');
  await wait(610);
  const left = await measure('calm', 'side');
  test(
    'calm changes edge locally',
    left.enabled && left.side === 'left' && left.playerTuning?.distance <= 10
  );
  const size = await measure('calm', 'cover-compact');
  test(
    'calm cover resizes without zoom',
    size.cover === 'compact' && size.coverWrap?.scale === 1 && size.coverWrap.distance <= 10.1
  );
  const edit = await measure('calm', 'detail');
  test('calm detail retains surface scale', edit.detail && !edit.playerTuning);
  await click(tool('return'));
  await wait(520);
  const right = await measure('fluid', 'side');
  const reverse = await measure('vivid', 'side');
  for (const sample of [right, reverse]) {
    test(sample.style + ' travels to the other edge', sample.playerTuning?.distance > sample.width * 0.28);
  }
  test(
    'different motion curves',
    right.side === 'right' &&
      reverse.side === 'left' &&
      reverse.playerTuning.duration > right.playerTuning.duration
  );
  const zoom = await measure('fluid', 'cover-normal');
  test('regular cover change keeps zoom', zoom.cover === 'normal' && zoom.coverWrap?.scale < 1);
  for (const action of ['detail', 'return']) {
    const pane = await measure('fluid', action);
    test(action + ' settled at its natural size', pane.detail === (action === 'detail') && !pane.resizing);
    if (pane.width > 1050)
      test(
        action + ' moves the inner edge without scaling controls',
        pane.playerTuning?.scale === 1 && pane.shape?.widths >= 2 && pane.shape.edge < 1 && pane.shape.error < 1
      );
  }
  await click(tool('detail'));
  await runJS(() => {
    const names = ['listening-reframe', 'tune-arrive', 'tune-size', 'tune-leave'];
    const check = () => ({
      enabled: motionAllowed(),
      detail: playerTuning.hasAttribute('data-detail'),
      geometry: playerTuning.dataset.tuneResize || '',
      active: document.getAnimations()
        .filter(fx => names.includes(fx.id))
        .map(fx => [fx.id, fx.effect.target.id || fx.effect.target.className, fx.playState]),
    });
    const since = performance.now();
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    window.__motionEvent = { before: check() };
    media.addEventListener('change', e => {
      if (!e.matches) return;
      window.__motionEvent.delivered = Math.round(performance.now() - since);
      window.__motionEvent.during = check();
      requestAnimationFrame(() => {
        window.__motionEvent.after = check();
      });
    }, { once: true });
  });
  await call('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  // Emulating the OS can update matches before the change event is delivered.
  // Verify the very first animation frame after delivery, even on high DPI.
  const event = await runJS(() => new Promise(resolve => {
    const until = performance.now() + 1900;
    function read() {
      if (window.__motionEvent.after || performance.now() >= until) resolve(window.__motionEvent);
      else setTimeout(read, 12);
    }
    read();
  }));
  console.log('reduce during resize', JSON.stringify(event));
  test('system reduction delivered', event.before.enabled && event.delivered >= 0 && !!event.after);
  const interrupted = event.after;
  test(
    'a change while expanding stops the pane and artwork together',
    !interrupted.enabled && interrupted.detail && !interrupted.geometry && !interrupted.active.length
  );
  await click(tool('return'));
  const reduced = await measure('vivid', 'side');
  test(
    'system overrides movement',
    !reduced.enabled && reduced.side === 'right' && !reduced.coverWrap && !reduced.playerTuning
  );
};
