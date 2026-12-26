'use strict';
module.exports = async function shortcutRace({
  e,
  test,
  layout,
  runJS,
  press,
  rect,
  send,
  theme,
  wait,
  click,
  call,
}) {
  const settle = () => require('./workspace-settled.cjs')(runJS);
  const quick = (key) => '#playerTuning [data-tool=' + key + ']';
  await layout(process.env.RIPPLE_REVIEW_PANEL || 'page');
  await theme(process.env.RIPPLE_REVIEW_LIGHT ? 'light' : 'dark', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  const tap = async (sel) => {
    const { x, y, w, h } = await rect(sel);
    await send('mousePressed', x + w / 2, y + h / 2);
    await send('mouseReleased', x + w / 2, y + h / 2);
  };
  const back = async (alt) => {
    const fields = alt
      ? { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 }
      : { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
    await call('Input.dispatchKeyEvent', { type: 'keyDown', ...fields });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...fields });
  };
  const stateNow = () =>
    runJS(() => {
      const a = document.activeElement;
      return {
        open: effectPanel.classList.contains('open'),
        hidden: playerTuning.hidden,
        deskInert: effectPanel.inert,
        quickInert: playerTuning.inert,
        stage: playerTuning.hasAttribute('data-detail'),
        focus: a.dataset.tool || a.id || a.tagName,
        where: a.closest('#playerTuning,#effectPanel')?.id || 'player',
        pending: !!EditSession.pending,
        side: playerTuning.dataset.side,
        dwell: document.body.dataset.tuneDock || document.body.dataset.tuneFloat,
        moving: document.querySelectorAll('[data-workspace-flight],[data-leaving],[data-tune-resize]').length,
        active: document.getAnimations().filter((a) => a.id.startsWith('workspace-')).length,
        value: ListeningStudio.quickRead().size,
      };
    });
  const review = async (name, kind, focus) => {
    const duration = await settle();
    const s = await stateNow(),
      closed = kind === 'idle',
      desk = kind === 'full';
    console.log('check', name, duration, JSON.stringify(s));
    test(
      name + ' ownership',
      s.open === desk &&
        s.pending === desk &&
        s.deskInert !== desk &&
        !s.quickInert &&
        s.hidden === (desk || closed) &&
        (desk || closed || s.stage === (kind === 'detail')) &&
        s.where === (closed ? 'player' : desk ? 'effectPanel' : 'playerTuning') &&
        (!focus || s.focus === focus)
    );
    test(
      name + ' animation lifetime',
      !s.moving && !s.active && s.value === 117 && (desk || closed ? !s.dwell : s.dwell === s.side)
    );
  };
  await click('#duetTuneLyrics');
  await wait(430);
  if (process.env.RIPPLE_REVIEW_SIDE === 'left') {
    await click(quick('side'));
    await wait(430);
  }
  if (process.env.RIPPLE_REVIEW_PIN) {
    await click(quick('pin'));
    await wait(330);
  }
  await click('#playerTuning [data-precision=size]');
  await press('a', 'KeyA', 65, 2);
  await call('Input.insertText', { text: '117' });
  await press('Enter', 'Enter', 13);
  await tap(quick('detail'));
  await wait(51);
  await back(false);
  await review('escape during inline resize', 'quick', 'detail');
  await tap(quick('detail'));
  await wait(66);
  await tap(quick('side'));
  await review('switch side during expansion', 'detail', 'side');
  await tap(quick('side'));
  await settle();
  await tap(quick('return'));
  await settle();
  await tap(quick('detail'));
  await wait(54);
  await tap(quick('all'));
  await review('handoff during expansion', 'full', 'modeLyricSize');
  await tap('#settingsBack');
  await settle();
  await tap(quick('all'));
  await back(false);
  await review('immediate escape', 'detail', 'all');
  await tap(quick('all'));
  await wait(48);
  await back(true);
  await back(true);
  await review('alt back twice', 'quick', 'detail');
  await click(quick('detail'));
  await settle();
  const flow = await runJS(() => {
    const flights = [];
    for (let i = 0; i < 6; i++) {
      playerTuning.querySelector('[data-tool=all]').click();
      flights.push([
        effectPanel.classList.contains('open'),
        !!EditSession.pending,
        playerTuning.hidden,
        UiMotion.status(),
      ]);
      settingsBack.click();
    }
    return flights;
  });
  test(
    'six same-task changes reached destination',
    flow.every((v) => v[0] && v[1] && v[2])
  );
  await review('rapid repeated handoffs', 'detail', 'all');
  // Sample both DOM owners in one presentation turn. The intervening
  // transfer must begin at the visible edge, even when the forward labels
  // have not arrived at their final size yet.
  const swing = await runJS(() => new Promise((resolve) => {
    const box = () => {
      const r = effectPanel.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    };
    playerTuning.querySelector('[data-tool=all]').click();
    const start = performance.now();
    const timer = setTimeout(() => resolve(null), 2100);
    const sample = () => {
      const flight = effectPanel.getAnimations().find((a) => a.id === 'workspace-in');
      const progress = flight?.effect.getComputedTiming().progress;
      if (progress > .19 && progress < .58) {
        const before = box();
        settingsBack.click();
        const after = box();
        const shift = Math.max(...before.map((v, i) => Math.abs(after[i] - v)));
        clearTimeout(timer);
        resolve({ before, after, progress, shift });
      } else if (performance.now() - start < 2100) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }));
  console.log('reversal', JSON.stringify(swing));
  test('return reverses from the in-flight setting bounds', swing && swing.shift < 1);
  await review('reversal midway', 'detail', 'all');
  await tap(quick('all'));
  await call('Emulation.setDeviceMetricsOverride', {
    width: 977,
    height: 690,
    mobile: false,
    deviceScaleFactor: 1.25,
  });
  await review('resize into full', 'full', 'modeLyricSize');
  await tap('#settingsBack');
  await back(false);
  await back(false);
  await review('esc to player', 'idle', 'duetTuneLyrics');
  await call('Emulation.clearDeviceMetricsOverride');
  await wait(540);
  await e('state.comfortMotion=true;syncComfortMotion()');
  await click('#duetTuneLyrics');
  await click(quick('detail'));
  await tap(quick('all'));
  test('instant entry', (await stateNow()).moving === 0);
  await review('reduced full', 'full', 'modeLyricSize');
  await back(true);
  test('instant return', (await stateNow()).moving === 0);
  await review('reduced detail', 'detail', 'all');
  await back(false);
  await back(false);
  await review('release', 'idle', 'duetTuneLyrics');
};
