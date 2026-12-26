'use strict';
module.exports = async function personal({
  e,
  snap,
  go,
  test,
  ok,
  runJS,
  press,
  drag,
  change,
  page,
  close,
  theme,
  start,
  stop,
  wait,
  click,
}) {
  const tap = async (s) => {
    await click(s);
    await wait(182);
  };
  const undo = () => tap('#settingsUndo');
  const pick = (key, value) => tap('[data-pref="' + key + '"][data-value="' + value + '"]');
  const pref = () => e('ListeningPersonalization.inspect()');
  const exact = async (tag, required) => {
    const current = await pref();
    console.log(tag, JSON.stringify(required));
    test(
      tag,
      Object.entries(required).every(([k, v]) => v === current[k])
    );
  };
  const open = async () => {
    await page('visual.entry');
    await wait(110);
  };
  const caption = async () => {
    await page('listening:#captionSettings');
    await wait(320);
  };
  const group = async (s) => {
    if (!(await runJS((s) => document.querySelector(s).closest('details').open, s))) await tap(s);
  };
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', 'liquid');
  await go('immersive');
  await caption();
  await snap('initial', 220);
  await ok(
    'single mounted section',
    "document.querySelectorAll('#captionSettings').length===1&&!captionSettings.hidden"
  );
  await pick('captionLayout', 'compact');
  await ok('compact owns its own size', 'captionCoverSizeControl.hidden');
  await undo();
  await exact('restore layout', { captionLayout: 'centered' });
  const slider = '#personal-captionSize';
  await drag(slider, 0.3, 0.86);
  await wait(240);
  const after = (await pref()).captionSize;
  test('live drag', after > 100);
  await undo();
  await exact('one undo for the drag', { captionSize: 100 });
  await runJS((s) => document.querySelector(s).focus(), slider);
  await press('ArrowRight', 'ArrowRight', 39);
  await exact('keyboard increments by one', { captionSize: 105 });
  await snap('caption', 130);
  await group('#captionSettings details:nth-of-type(2)>summary');
  await pick('coverSize', 'compact');
  await tap('#captionSettings [data-pref=showNext]');
  await tap('#captionSettings .personal-reset');
  await exact('reset caption', { showNext: true, coverSize: 'normal', captionSize: 100 });
  await undo();
  await exact('restore entire caption at once', { showNext: false, coverSize: 'compact', captionSize: 105 });
  await open();
  await pick('quickDetail', 'full');
  await pick('entryPace', '1900');
  await pick('controlDensity', 'compact');
  await pick('standardCover', 'compact');
  await tap('#entryLayoutSettings .personal-reset');
  await exact('only reset entry', {
    controlDensity: 'comfortable',
    standardCover: 'normal',
    entryPace: 1400,
    showNext: false,
    coverSize: 'compact',
  });
  await ok('detail choice stays independent', "EditSession.preferred==='full'");
  await undo();
  await exact('restore entire entry', { controlDensity: 'compact', entryPace: 1900, standardCover: 'compact' });
  await group('#entryLayoutSettings details:nth-of-type(2)>summary');
  await change('select[name=menuDock]', 'right');
  await change('select[name=statusDock]', 'center');
  await wait(140);
  await snap('dock', 180);
  await ok(
    'live positions',
    "document.body.dataset.menuDock==='right'&&document.body.dataset.statusDock==='center'"
  );
  await caption();
  await undo();
  await ok(
    'undo hidden dropdown',
    "document.body.dataset.statusDock==='right'&&document.body.dataset.menuDock==='right'"
  );
  await close();
  await go('standard');
  await snap('standard', 410);
  await ok(
    'main button remains centered',
    "Math.abs(document.getElementById('play').getBoundingClientRect().x+document.getElementById('play').offsetWidth/2-innerWidth/2)<1"
  );
  await stop();
  await start();
  await wait(780);
  await exact('restart', {
    captionSize: 105,
    coverSize: 'compact',
    standardCover: 'compact',
    entryPace: 1900,
    controlDensity: 'compact',
    showNext: false,
  });
  await ok(
    'restart positions',
    "document.body.dataset.statusDock==='right'&&document.body.dataset.menuDock==='right'&&EditSession.preferred==='full'"
  );
};
