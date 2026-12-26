'use strict';
module.exports = async function steps({
  e,
  snap,
  test,
  ok,
  escape,
  press,
  over,
  theme,
  wait,
  click,
  out,
  call,
  socket,
}) {
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', 'liquid');
  const doc = process.env.RIPPLE_REVIEW_TAKE || 'menu',
    q = (k) => '#playerTuning [data-tool="' + k + '"]';
  const short = process.env.RIPPLE_REVIEW_QUICK,
    waitFor = (t) => wait(short ? Math.max(405, t * 0.5) : t);
  const begin = process.env.RIPPLE_REVIEW_FILM
    ? await require('./movie.cjs')({ out, call, socket, maxWidth: 1480, maxHeight: 860, quality: 93 })
    : null;
  const action = async (tag, s, ms = 730) => {
    await over(s);
    await wait(100);
    begin?.mark(tag);
    await click(s);
    await waitFor(ms);
  };
  const leave = async (tag) => {
    begin?.mark(tag);
    await escape();
    await waitFor(675);
  };
  const tune = async (tag, k, t) => action(tag, q(k), t);
  const shot = async (name, delay = 160) => !begin && (await snap(name, delay));
  try {
    await waitFor(840);
    if (doc === 'menu') {
      await action('导航', '#duetNav', 1090);
      await shot('nav');
      await action('收起导航', '#duetNav', 490);
      await action('更多播放工具', '#transportMore', 1075);
      await shot('more');
      await action('自定义播放栏', '#customizeTransport', 1245);
      await shot('order');
      await leave('返回播放');
      const base = await e('coverWrap.offsetWidth');
      await action('画面快调', '#duetTuneVisual', 940);
      await shot('look');
      const normal = await e('coverWrap.offsetWidth');
      await tune('缩小封面', 'cover-compact', 935);
      test('compact in room', (await e('coverWrap.offsetWidth')) < normal);
      await tune('撤销大小', 'undo', 840);
      test('restore size', (await e('coverWrap.offsetWidth')) === normal);
      await tune('左侧快调', 'side', 826);
      await shot('left');
      await tune('回到右侧', 'side', 685);
      await tune('舞台预览', 'stage', 930);
      begin?.mark('指向缩略图');
      await over('.qt-stage:nth-child(2)');
      await waitFor(1030);
      await shot('stage');
      await ok('single preview', 'document.querySelectorAll("#playerTuning .qt-live").length===1');
      await tune('返回标准', 'close', 1000);
      test(
        'no implicit mode change',
        await e("document.body.dataset.playerShell==='standard'&&coverWrap.offsetWidth===" + base)
      );
    } else if (doc === 'edit') {
      await action('歌词快调', '#duetTuneLyrics', 828);
      await action('输入字号', '#playerTuning [data-precision=size]', 436);
      await press('a', 'KeyA', 65, 2);
      await call('Input.insertText', { text: '117' });
      await wait(275);
      begin?.mark('应用 117%');
      await press('Enter', 'Enter', 13);
      await waitFor(703);
      await shot('value');
      await ok('typed 117', 'ListeningStudio.quickRead().size===117');
      await tune('原处精调', 'detail', 1030);
      await shot('detail');
      await tune('进入完整设置', 'all', 1189);
      await shot('full');
      await ok(
        'same setting full',
        'ListeningStudio.quickRead().size===117&&effectPanel.dataset.fromTuning==="detail"'
      );
      await action('返回精调', '#settingsBack', 905);
      await tune('返回快调', 'return', 810);
      await tune('精调方式', 'other', 972);
      await shot('choice');
      await tune('本次直达完整设置', 'once', 1290);
      await shot('full-once');
      await ok(
        'direct full at 117',
        'ListeningStudio.quickRead().size===117&&effectPanel.dataset.fromTuning==="quick"'
      );
      await action('回到快调', '#settingsBack', 943);
      await ok(
        'temporary choice',
        'EditSession.preferred==="inline"&&!playerTuning.hidden&&!playerTuning.hasAttribute("data-detail")'
      );
      await tune('撤销字号', 'undo', 796);
      await ok('restore size', 'ListeningStudio.quickRead().size===100');
      await tune('回到播放', 'close', 951);
    }
  } finally {
    await begin?.stop();
  }
};
