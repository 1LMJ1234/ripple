'use strict';
module.exports = async function restartMatrix({
  e,
  snap,
  go,
  test,
  ok,
  layout,
  runJS,
  escape,
  change,
  page,
  close,
  theme,
  start,
  stop,
  wait,
  click,
  call,
}) {
  const tool = (k) => '#playerTuning [data-tool="' + k + '"]',
    tap = async (k) => {
      await click(tool(k));
      await wait(285);
    };
  const back = async () => {
    await escape();
    await wait(347);
  };
  const dark = !!process.env.RIPPLE_REVIEW_DARK;
  const status = async () =>
    e(
      "({side:playerTuning.dataset.side,pin:playerTuning.hasAttribute('data-fixed'),from:effectPanel.dataset.fromTuning,layout:effectPanel.dataset.settingsLayout,choice:settingsLayout.value,detail:EditSession.preferred,rail:effectPanel.dataset.settingsRail,tool:document.activeElement.dataset.tool,focus:document.activeElement.id,active:effectPanel.dataset.settingsDestination,size:ListeningStudio.quickRead().size,local:ListeningStudio.quickRead().local.type,quick:!playerTuning.hidden,inline:playerTuning.hasAttribute('data-detail')})"
    );
  const width = async (w, h = 860) => {
    await call('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: w < 800 ? 1.5 : 1,
      mobile: false,
    });
    await wait(594);
  };
  const verify = async (where, fn) => {
    const s = await status();
    if (!fn(s)) {
      console.log('observed', s);
      await snap('failure', 125);
    }
    test(where, fn(s));
  };
  const list = (process.env.RIPPLE_REVIEW_LAYOUTS || 'page,side,float').split(',');
  await theme(dark ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  await runJS(() => {
    state.autoHide = false;
  });
  await click('#duetTuneLyrics');
  await wait(290);
  await tap('pin');
  await tap('side');
  await change(tool('size'), 117);
  if (dark) {
    await tap('scope-type');
    await change(tool('size'), 117);
  }
  await tap('close');
  const calls = [];
  for (const layoutName of list) {
    const pref = dark ? 'full' : 'inline',
      tag = layoutName + '-' + pref;
    console.log('begin', tag);
    await page('visual:#entryLayoutSettings');
    await layout(layoutName);
    await click('#quickDetailPreference button[data-value=' + pref + ']');
    await wait(220);
    await close();
    await verify('independent saved settings ' + tag, (s) => s.choice === layoutName && s.detail === pref);
    await stop();
    await start();
    await wait(590);
    await width(1480);
    await call('Network.enable');
    await call('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
    await runJS(() => {
      state.autoHide = false;
      noteUserActivity();
    });
    await go('standard');
    await click('#duetTuneLyrics');
    await wait(395);
    await verify(
      'after actual restart ' + tag,
      (s) =>
        s.quick &&
        s.side === 'left' &&
        s.pin &&
        s.size === 117 &&
        s.local === dark &&
        s.choice === layoutName &&
        s.detail === pref
    );
    await tap('other');
    await tap('once');
    if (dark) {
      await verify('temporary A ' + tag, (s) => s.inline && s.quick && s.detail === 'full');
      await back();
    } else {
      await verify(
        'temporary B ' + tag,
        (s) => s.active === '#studioSettings' && s.detail === 'inline' && !s.quick && s.from === 'quick'
      );
      await back();
    }
    await verify('one time override restored ' + tag, (s) => !s.inline && s.quick && s.tool === 'other');
    await tap('detail');
    if (!dark) {
      await verify('A next ' + tag, (s) => s.inline && s.quick);
      await tap('all');
    }
    await wait(210);
    const checkLayout = (curr, compact) =>
      verify(
        'open ' + curr + ' ' + String(compact),
        (s) =>
          !s.quick &&
          s.layout === curr &&
          s.choice === layoutName &&
          s.from === (dark ? 'quick' : 'detail') &&
          s.size === 117 &&
          s.local === dark &&
          s.active === '#studioSettings' &&
          (!compact || s.rail === 'top')
      );
    await checkLayout(layoutName, false);
    await snap(tag, 185);
    await width(772, 615);
    await checkLayout('page', true);
    await ok(
      'no overlap at 150% narrow layout',
      '(()=>{const r=SettingsPage.scrollArea().getBoundingClientRect(),p=settingsPlayback.getBoundingClientRect();return r.height>190&&r.bottom<=p.top+1.5&&p.bottom<=innerHeight+1})()'
    );
    await snap(tag + '-narrow', 175);
    await width(1480);
    await checkLayout(layoutName, false);
    await back();
    if (!dark) {
      await verify('return to exact detail ' + tag, (s) => s.inline && s.quick && s.tool === 'all');
      await back();
    }
    await verify(
      'return to exact pin ' + tag,
      (s) =>
        s.quick &&
        s.pin &&
        s.side === 'left' &&
        !s.inline &&
        s.tool === 'detail' &&
        s.size === 117 &&
        s.local === dark
    );
    await tap('close');
    calls.push([tag, await status()]);
  }
  console.log('end', JSON.stringify(calls));
};
