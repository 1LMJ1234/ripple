'use strict';
module.exports = async function workshop({
  e,
  snap,
  go,
  ok,
  runJS,
  escape,
  press,
  theme,
  wait,
  click,
  report,
  out,
  call,
}) {
  const { attach } = require('./targets.cjs');
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  const hit = async (s, t = 240) => {
    await click(s);
    await wait(t);
  };
  const esc = async (t = 250) => {
    await escape();
    await wait(t);
  };
  const area = '#lyricEditorText',
    source = '#lyricEditorPlain',
    stamp = '#lyricEditorStamp',
    draft = '$("#workshopExit").open';
  const type = async (text) => {
    await hit(area);
    await press('a', 'KeyA', 65, 2);
    await call('Input.insertText', { text });
    await wait(240);
  };
  const clock = async (n) => {
    await e('MusicSpace.seek(' + n + ')');
    await wait(230);
  };
  const open = async () => {
    await hit('#lyricEditorOpen', 470);
  };
  const reportState = async (name) => {
    const r = await runJS(() => {
      const q = document.activeElement;
      const rect = (n) =>
        Array.from(document.querySelectorAll(n))
          .filter((a) => a.getClientRects().length)
          .map((n) => {
            const b = n.getBoundingClientRect();
            return [
              n.id || n.className,
              ...[b.x, b.y, b.width, b.height].map(Math.round),
              n.scrollHeight - n.clientHeight,
            ];
          });
      return [
        q.id || q.className || q.nodeName,
        $('#lyricEditorStatus').textContent,
        state.current,
        state.playQueue.map((t) => t.queueEntryId),
        rect(
          '.lyric-editor,#lyricEditorLines,.lyric-editor-line.cursor,#lyricEditorText,#lyricEditorSave,#workshopExit'
        ),
      ];
    });
    console.log(name, JSON.stringify(r));
  };
  const snapState = async (name) => {
    await snap(name, 380);
    await reportState(name);
  };
  const words = [
    '灯光慢慢划过河面',
    '我们顺着潮汐前行',
    '海风把深夜吹进每一扇没来得及关上的窗，穿过钢铁与玻璃，一直抵达清晨。',
    '窗台上，光刚好',
    '日落还在等我们',
  ];
  const text = Array.from({ length: 21 }, (_, i) => words[i % words.length]).join('\n');
  await e(
    "replacePlayQueue([{trackId:state.tracks[1].id,queueEntryId:'copy01'},{trackId:state.tracks[1].id,queueEntryId:'copy02'}])"
  );
  await go('lyrics');
  await snap('reading', 600);
  await open();
  await snapState('start');
  await type(text);
  await hit(source);
  await snapState('timing');
  await clock(1.24);
  await hit(stamp);
  await clock(2.5);
  await press(' ', 'Space', 32);
  await snapState('mark');
  await ok('two marks', '$("#lyricEditorStatus").textContent.includes("2 / 21")');
  await hit('#lyricEditorUndoStamp');
  await ok('undo once', '$("#lyricEditorStatus").textContent.includes("1 / 21")');
  await hit('#lyricEditorBackInput');
  await snapState('sourceBack');
  await hit(source);
  await ok('resume existing timing', '$("#lyricEditorStatus").textContent.includes("1 / 21")');
  await e('window.ripple.miniPlayerToggle()');
  const mini = await attach(report.port, 'mini-player.html', out);
  try {
    await wait(790);
    await mini.over('#card');
    await mini.click('#next', 480);
    await snapState('prompt');
    await ok(
      'pending switch preserves queue',
      draft +
        '&&state.current===0&&state.playQueue.length===2&&!localStorage.getItem("lyric-workshop:draft:v1:"+state.tracks[0].id)'
    );
    await esc(480);
    await ok(
      'escape continues',
      '!' +
        draft +
        '&&$("#lyricEditorStatus").textContent.includes("1 / 21")&&state.current===0&&state.playQueue.length===2'
    );
    await mini.over('#card');
    await mini.click('#next', 360);
    await hit('#draftSave', 680);
    await e('setPlaybackIntent(false);audio.pause()');
    await ok(
      'save and resume consumes one',
      'state.current===1&&state.currentQueueEntryId==="copy01"&&state.playQueue.length===1&&state.playQueue[0].queueEntryId==="copy02"&&JSON.parse(localStorage.getItem("lyric-workshop:draft:v1:"+state.tracks[0].id)).cursor===1'
    );
    await ok(
      'draft did not touch formal lyrics',
      'window.ripple.cacheGet("offline","manual-lyric:"+state.tracks[0].id).then(v=>!v?.lrc)'
    );
    await e('selectTrack(0,false,{deferEnrichment:true})');
    await wait(710);
    await go('lyrics');
    await open();
    await snapState('restored');
    await ok(
      'same line restored',
      '!$("#workshopSaved").hidden&&$("#lyricEditorStatus").textContent.includes("1 / 21")&&$("#lyricEditorLines").children[1].classList.contains("cursor")'
    );
    await hit(stamp);
    await esc();
    await hit('#draftContinue');
    await ok(
      'button continues',
      '!$("#lyricEditorOverlay").hidden&&$("#lyricEditorStatus").textContent.includes("2 / 21")'
    );
    await esc();
    await hit('#draftDiscard');
    await ok(
      'discard returns to reading',
      '$("#lyricEditorOverlay").hidden&&!localStorage.getItem("lyric-workshop:draft:v1:"+state.tracks[0].id)&&document.activeElement.id==="lyricEditorOpen"'
    );
    await open();
    await type('[00:00.240]<00:00.240>灯光<00:01.032>慢慢<00:02.061>\n[00:02.461]海边的清晨');
    await hit('#lyricEditorParse');
    await snapState('parsed');
    await hit('#lyricEditorSave', 840);
    await ok(
      'precise lyrics written only by Save',
      'window.ripple.cacheGet("offline","manual-lyric:"+state.tracks[0].id).then(v=>v.lrc.includes("<00:01.032>")&&v.lrc.includes("[00:02.461]"))'
    );
    await snap('saved', 400);
  } finally {
    mini.close();
    await e('window.ripple.miniPlayerToggle()');
  }
};
