'use strict';
module.exports = async function desktop({ e, snap, test, ok, change, page, theme, wait, click, report, out }) {
  const { attach } = require('./targets.cjs');
  await theme('dark', 'liquid');
  await page('listening:.desktop-lyrics-setting');
  await e(
    'state.lyricTrans=true;setLyrics([{text:"风把日落写进河流",t:0,trans:"Dusk flows down the river",words:[{text:"风把",t:0,duration:1},{text:"日落",t:1,duration:1},{text:"写进河流",t:2,duration:4}]},{text:"芦苇在岸边轻轻点头",t:6,trans:"Reeds sway gently"}]);syncDesktopLyrics(true)'
  );
  await change('#desktopFinish', 'panel');
  await change('#desktopLyricLayout', 'current-next');
  await wait(300);
  await snap('desktopPage', 480);
  await click('#desktopLyricsToggle');
  await wait(360);
  await e('ripple.desktopLyricsLock(false)');
  await e('syncDesktopLyrics(true)');
  const d = await attach(report.port, 'desktop-lyrics.html', out);
  try {
    const control = async (id) => {
      await d.over('#lyricShell');
      await d.click('.toolbar [data-action="' + id + '"]', 365);
    };
    const metrics = () =>
      d.e(
        '(' +
          function () {
            const $ = (id) => document.getElementById(id);
            return [
              document.documentElement.dataset.form,
              innerWidth,
              innerHeight,
              document.body.dataset.surface,
              $('lyricShell').className,
              $('mainLine').innerText,
              $('nextLine').innerText,
              ['mainLine', 'transLine', 'nextLine', 'nextTransLine']
                .map((id) => $(id))
                .filter((n) => n.clientWidth)
                .map((n) => [
                  n.id,
                  Math.round(n.getBoundingClientRect().y),
                  n.offsetHeight,
                  n.scrollWidth - n.clientWidth,
                  n.scrollHeight - n.clientHeight,
                ]),
            ];
          } +
          ')()'
      );
    await d.over('#lyricShell');
    await d.snap('d0', 460);
    const initial = await metrics();
    console.log('initial', initial);
    test(
      'same line and following',
      initial[5].replace(/\s/g, '') === '风把日落写进河流' && initial[6] === '芦苇在岸边轻轻点头'
    );
    await ok(
      'desktop setting preview mounted',
      '!!Auxiliary.preview()&&document.querySelector("#desktopProof iframe").contentDocument.getElementById("mainLine").innerText.replace(/\\s/g,"")==="风把日落写进河流"'
    );
    for (let i = 1; i <= 6; i++) {
      await control('form');
      await d.snap('d' + i, 160);
      const m = await metrics();
      console.log('form', m[0], m[7]);
      test(
        'line fits ' + m[0],
        m[7].every((row) => row[1] >= 0 && row[1] + row[2] <= m[2] && row[3] <= 1 && row[4] <= 1)
      );
      test('settings follows ' + m[0], (await e('document.querySelector("#desktopFormat").value')) === m[0]);
    }
    await control('surface');
    await ok('clear plate from window', 'document.querySelector("#desktopFinish").value==="clear"');
    await d.snap('translucent', 210);
    await change('#desktopFinish', 'panel');
    await change('#desktopLyricLayout', 'current');
    await wait(460);
    test(
      'single and panel',
      await d.e('document.getElementById("nextLine").textContent===""&&document.body.dataset.surface==="panel"')
    );
    await control('fontUp');
    await wait(460);
    await ok('larger from desktop', 'state.desktopLyricScale>100');
    await change('#desktopLyricLayout', 'groups');
    await change('#desktopLyricGroupCount', '2');
    await change('#desktopLyricScale', 140);
    await e(
      'setLyrics([{text:"从街角走到深蓝色的港湾，等晚霞把最后一班渡船送到对岸",t:0,trans:"Across the water, the last ferry comes into view"},{text:"侧耳听清远处传来的钟声",t:6,trans:"Hear the distant chime"}]);syncDesktopLyrics(true)'
    );
    for (let i = 0; i < 3; i++) {
      await control('resize');
      await d.snap('long' + i, 220);
      console.log('resized', await metrics());
    }
    await control('lock');
    await wait(380);
    test(
      'small tools when locked',
      await d.e('document.getElementById("desktopLockedControls").offsetWidth>0')
    );
    await d.snap('locked', 200);
    await change('#desktopLockMode', 'clear');
    await wait(330);
    test(
      'full passthrough mode UI',
      await d.e(
        'document.getElementById("desktopLockedControls").offsetWidth===0&&document.body.hasAttribute("data-fully-clear")'
      )
    );
    await d.snap('pass', 200);
    await snap('desktopGroups', 440);
    await click('#desktopLyricsLock');
    await wait(430);
    test('main unlock', await d.e('!document.getElementById("lyricShell").classList.contains("locked")'));
    await change('#desktopLyricLayout', 'current-next');
    await e(
      "replacePlayQueue([{trackId:state.tracks[1].id,queueEntryId:'b1'},{trackId:state.tracks[1].id,queueEntryId:'b2'}])"
    );
    await control('next');
    await wait(280);
    await ok('desktop consumes one duplicate', 'state.currentQueueEntryId==="b1"&&state.playQueue.length===1');
    await e('setPlaybackIntent(false);audio.pause()');
    await control('close');
    await wait(600);
    await ok('desktop closed', '!state.desktopLyrics.visible');
    test('desktop clean', !d.errors.length);
  } finally {
    d.close();
    if (await e('state.desktopLyrics.visible')) await e('ripple.desktopLyricsToggle(false)');
  }
};
