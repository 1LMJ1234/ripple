'use strict';
module.exports = async function queueEdges({
  e,
  snap,
  test,
  ok,
  runJS,
  escape,
  press,
  theme,
  wait,
  click,
  socket,
}) {
  const fx = await require('./collection-data.cjs')({ runJS, socket, count: 10 });
  const long = await runJS(() => {
    const n = 1009;
    state.tracks[0].title += ' · 在海边 · 为了一个长到超过整个窗口长度的录音名字再向前走一点 · 现场录音 2026';
    state.tracks[0].artist = '北方爱乐乐团 / 宁安 / 沈屿与朋友们 / 暮色列车制作组';
    state.tracks[1].title = 'Moonrise in a Quiet City · 测试极长歌曲名与极长专辑名 · 这份手稿还没有完成'.repeat(
      2
    );
    state.tracks[1].artist = '南弦 / 何亚 / 余音青青 / 北渡与乐团 / ARK';
    state.tracks[1].album = '在潮汐之间回来的人 · 灯塔前的故事 (现场实况录音版)';
    state.tracks[4].sourceUnavailable = true;
    state.tracks[5].title = '℗ A long album without breaks'.repeat(3);
    const queue = Array.from({ length: n }, (_, i) => ({
      queueEntryId: 'occ-' + i,
      trackId: state.tracks[1 + (i % 8)].id,
    }));
    replacePlayQueue(queue);
    queueEdits.reset(state.playQueue);
    state.recentTracks = state.tracks.slice(0, 5).map((x) => x.id);
    window.focusTrace = [];
    for (const type of ['focusin', 'focusout', 'click', 'pointerdown'])
      document.addEventListener(
        type,
        (event) => {
          const item = (node) =>
            node?.id || node?.className?.baseVal || String(node?.className || node?.tagName || '');
          focusTrace.push(
            [Math.round(performance.now()), type, item(event.target), item(event.relatedTarget)].join(' ')
          );
        },
        true
      );
    return n;
  });
  const geometry = () =>
    runJS(() => {
      const scope = document.getElementById('queueDrawer');
      const keys = [
        '#queueSearch',
        '.queue-search',
        '#queueEditActions',
        '#queueUndo',
        '#queueMulti',
        '#queueNowTitle',
        '#queueNowArtist',
        '#queueUpcoming',
        '#queueTabs',
        '#queueTabUpNext',
        '#queueExpand',
        '#queueList',
        '.queue-row-play',
        '.queue-promote',
        '.queue-row-remove',
        '.queue-row .queue-row-drag',
        'footer',
      ];
      const box = (el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x, y, width, height, el.scrollWidth - el.clientWidth].map(Math.round);
      };
      const rects = Object.fromEntries(keys.map((k) => [k, box(scope.querySelector(k))]));
      const hits = [...scope.querySelectorAll('button,input,.queue-search')].filter(
        (e) =>
          e.offsetWidth > 0 &&
          e.offsetHeight > 0 &&
          !e.matches('.queue-row *,#queueSearch,#queueSearchClear,input')
      );
      const overlaps = [];
      for (let i = 0; i < hits.length; i++) {
        const a = hits[i].getBoundingClientRect();
        for (let j = i + 1; j < hits.length; j++) {
          const b = hits[j].getBoundingClientRect();
          if (
            Math.min(a.right, b.right) > Math.max(a.left, b.left) + 0.9 &&
            Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 0.9
          )
            overlaps.push([hits[i].id || hits[i].className, hits[j].id || hits[j].className]);
        }
      }
      return { rects, overlaps };
    });
  try {
    await theme('dark', 'liquid');
    const passes = [];
    for (let i = 0; i < 10; i++) {
      await click('#queueButton');
      await wait(215);
      if (i === 0) {
        await snap('long', 240);
        passes.push(await geometry());
        await click('#queueExpand');
        await wait(320);
        await snap('longGrid', 200);
        passes.push(await geometry());
        const el = '#queueLoadMore';
        await click(el);
        await wait(300);
        await ok(
          '201st song keeps focus',
          "document.activeElement.closest('.queue-row')?.dataset.queueId==='occ-200'"
        );
        await snap('page2', 60);
        await click('#queueTabUpNext');
        await press('ArrowRight', 'ArrowRight', 39);
        await ok(
          'history shortcut',
          "state.queueTab==='history'&&document.activeElement.id==='queueTabHistory'"
        );
        await snap('longHistory', 310);
        await press('ArrowLeft', 'ArrowLeft', 37);
        await wait(290);
        await click('#queueExpand');
        await wait(320);
      }
      if (i % 3 === 0) {
        await click('#queueList .queue-row-remove');
        await wait(300);
        await click('#toastAction');
        await wait(260);
      } else if (i % 3 === 1) {
        await click('#queueMulti');
        await click('#queueList .queue-select');
        await escape();
        await wait(80);
      } else {
        await click('#queueExpand');
        await wait(90);
        await click('#queueExpand');
        await wait(160);
      }
      if (i === 0) console.log('overlap probe', JSON.stringify(passes));
      if (i % 2) await escape();
      else await click('#queueClose');
      await wait(340);
      const details = await e(
        "({actual:document.activeElement.id,drawer:document.getElementById('queueDrawer').className,count:state.playQueue.length,log:focusTrace.slice(-8)})"
      );
      if (details.actual !== 'queueButton' || details.count !== long) {
        console.log('lost', i, details);
        await snap('lost' + i, 125);
      }
      test('loop ' + i, details.actual === 'queueButton' && details.count === long);
    }
    console.log('geometry', JSON.stringify(passes));
    test(
      'no overlap between edit actions and search',
      passes.every((p) => !p.overlaps.length)
    );
  } finally {
    fx.close();
  }
};
