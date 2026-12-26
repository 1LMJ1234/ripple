'use strict';
module.exports = async function curves({
  e,
  snap,
  test,
  ok,
  layout,
  escape,
  press,
  rect,
  send,
  over,
  page,
  close,
  theme,
  wait,
  click,
  call,
}) {
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  const b = (k) => '#eqPresets [data-eq=' + k + ']',
    plot = '#equalizerPlot',
    current = async () => JSON.stringify(await e('Equalizer.snapshot()'));
  await e('EditSession.clear()');
  const initial = await current();
  await page('audio:.eq-setting');
  if (process.env.RIPPLE_REVIEW_LAYOUT) await layout(process.env.RIPPLE_REVIEW_LAYOUT);
  await snap('start', 330);
  const controlOffsets = () =>
    e(`(() => {
    const rail = document.querySelector('#equalizerPlot .ps-eq-rail').getBoundingClientRect();
    return [...document.querySelectorAll('#equalizerPlot .ps-eq-rail button')].map((button) => {
      const r = button.getBoundingClientRect();
      return [r.x - rail.x, r.y - rail.y, r.width, r.height];
    });
  })()`);
  const atRest = await controlOffsets();
  await over(b('pop'));
  await wait(140);
  await ok(
    'noncommitting preview',
    "document.querySelector('#equalizerPlot').hasAttribute('data-preview')&&document.querySelector('#equalizerPlot .eq-ghost').getAttribute('d')===document.querySelector('#eqPresets [data-eq=pop] .eq-sample').getAttribute('d')"
  );
  test('no change while hovering', initial === (await current()));
  test(
    'preview keeps field, blind comparison and detail at rest',
    JSON.stringify(atRest) === JSON.stringify(await controlOffsets())
  );
  await ok(
    'fixed preview indicator',
    "document.querySelector('#eqPresetValue').textContent.startsWith('预览')"
  );
  await snap('try', 160);
  await click(b('pop'));
  await wait(240);
  await snap('applied', 160);
  await ok(
    'selected preset plot',
    "Equalizer.snapshot().preset==='pop'&&document.querySelector('#equalizerPlot .eqShape').getAttribute('d')===document.querySelector('#eqPresets [data-eq=pop] .eq-sample').getAttribute('d')"
  );
  await click('#settingsUndo');
  test('undo chosen only', initial === (await current()));
  await click(b('vocal'));
  await click(plot + ' .eq-detail');
  await wait(280);
  const dot = '#equalizerPlot .curve-handle[aria-label="125 Hz 增益"]';
  await over(dot);
  await snap('fine', 220);
  const r = await rect(dot);
  await call('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: r.x + r.w / 2,
    y: r.y + r.h / 2,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });
  await call('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: r.x + r.w / 2,
    y: r.y + r.h / 2 - 20,
    button: 'left',
    buttons: 1,
  });
  await wait(210);
  await snap('drag', 60);
  await send('mouseReleased', r.x + r.w / 2, r.y + r.h / 2 - 20);
  await wait(135);
  await ok(
    'gesture and custom mini plot stay in sync',
    "state.eqGains[2]>-1&&document.querySelector('#equalizerPlot .eqShape').getAttribute('d')===document.querySelector('#eqPresets [data-eq=custom] .eq-sample').getAttribute('d')"
  );
  await press('0', 'Digit0', 48);
  await ok('zero on 0', 'state.eqGains[2]===0');
  await click(plot + ' .eq-detail');
  await close();
  await click('#transportFx');
  await wait(550);
  const old = await current();
  await over('#quickEqPresets [data-eq=sleep]');
  await snap('quick', 250);
  test('quick preview side effect free', old === (await current()));
  await escape();
  await wait(430);
};
