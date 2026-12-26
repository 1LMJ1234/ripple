'use strict';
module.exports = async function finder({
  e,
  snap,
  test,
  ok,
  runJS,
  escape,
  press,
  over,
  change,
  theme,
  wait,
  click,
  key,
  out,
  call,
  socket,
}) {
  const { net, close: stopProbe } = await require('./collection-data.cjs')({ runJS, socket, playlists: 15 });
  const hit = async (s, ms = 320) => {
    await click(s);
    await wait(ms);
  };
  const read = () =>
    e(
      "({open:document.querySelector('#musicFinder').open,query:document.querySelector('#musicFinder input').value,top:document.querySelector('#musicFinder .finder-results').scrollTop,count:document.querySelectorAll('.finder-row').length,title:document.getElementById('finderHeading').textContent,focus:document.activeElement.getAttribute('aria-label')||document.activeElement.id||document.activeElement.textContent.slice(0,26),target:document.activeElement.dataset.finderAction,view:state.activeView,scope:document.getElementById('mineView').dataset.playlistScope,p:__probe})"
    );
  const firstPlaylist = '.finder-group:last-child .finder-row:first-of-type [data-finder-action=playlist]';
  const open = async () => {
    await hit((await e("state.activeView==='player'")) ? '#duetFind' : '#browseFind');
    await call('Input.insertText', { text: '暮色' });
    await wait(360);
  };
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  await wait(500);
  const film =
    process.env.RIPPLE_REVIEW_FILM && (await require('./movie.cjs')({ out, call, socket, name: 'film' }));
  const mark = (label) => film?.mark(label);
  try {
    mark('open');
    await open();
    await snap('finder', 260);
    console.log(await read());
    mark('expand');
    await hit('.finder-group:first-child [data-finder-action=expand]');
    await snap('all', 250);
    const songs = await read();
    test('all local songs', songs.count === 60 && songs.query === '暮色');
    mark('more');
    await hit('.finder-group:first-child [data-finder-action=more]');
    await wait(160);
    const more = await read();
    console.log(more);
    test('more local matches', more.count > 60);
    await over('.finder-group:first-child .finder-row:nth-of-type(66) [data-finder-action=inspect]');
    await wait(350);
    const target = await read();
    await snap('deep', 50);
    mark('detail');
    await hit('.finder-group:first-child .finder-row:nth-of-type(66) [data-finder-action=inspect]');
    await snap('detail', 350);
    console.log(await read());
    console.log(
      'detail surfaces',
      await e(
        "['#musicFinder','.finder-actions [data-finder-action=play]','#musicFinder header button:last-child'].map(s=>{const a=document.querySelector(s),c=getComputedStyle(a);return [s,c.backgroundColor,c.backgroundImage.slice(0,132),c.backdropFilter.slice(0,58),a.offsetHeight]})"
      )
    );
    mark('escape detail');
    await escape();
    await wait(500);
    const restored = await read();
    console.log(restored);
    test(
      'detail returns to the same row',
      target.top > 500 &&
        Math.abs(target.top - restored.top) < 2 &&
        target.count === restored.count &&
        restored.target === 'inspect'
    );
    mark('escape all');
    await escape();
    await wait(430);
    const list = await read();
    console.log(list);
    test('back overview', list.query === '暮色' && list.title === '搜索音乐' && list.target === 'expand');
    mark('playlist');
    await hit(firstPlaylist, 570);
    await snap('playlist', 200);
    console.log('net', net, 'chosen', await read());
    console.log('history', await e('UiNavigation.inspect()'));

    await ok(
      'no online work on local playlist and result detail',
      "!__probe.mine&&!__probe.online.length&&document.getElementById('localPlaylistDetail').dataset.playlist==='demo_0'"
    );
    test('zero browser network attempts', !net.length);
    await ok('local scope', "document.querySelector('#mineView').dataset.playlistScope==='local'");
    mark('back song list');
    await hit('#pageBack', 600);
    let r = await read();
    console.log('back', r);
    test(
      'resume query and chosen list',
      r.open && r.view === 'player' && r.query === '暮色' && r.target === 'playlist' && r.count === 10
    );
    mark('keys');
    await e("document.querySelector('#musicFinder input').focus()");
    await key('ArrowDown', 'ArrowDown', 40);
    await ok('first result not the expand button', "document.activeElement.dataset.finderAction==='play'");
    await key('ArrowRight', 'ArrowRight', 39);
    await ok('keyboard detail', "document.activeElement.dataset.finderAction==='inspect'");
    await press('Enter', 'Enter', 13);
    await wait(420);
    console.log('after enter', await read());
    await ok('keyboard detail active', "document.activeElement.id==='finderBack'");
    const altLeft = async () => {
      await press('ArrowLeft', 'ArrowLeft', 37, 1);
      await wait(410);
    };
    await altLeft();
    await ok(
      'Alt-left stays within finder items',
      "document.activeElement.dataset.finderAction==='inspect'&&document.querySelector('#musicFinder').open"
    );
    await hit('.finder-group:first-child [data-finder-action=expand]');
    await hit('.finder-group:first-child [data-finder-action=more]');
    mark('toLibrary');
    await hit('#musicFinder [data-finder-action=library]', 600);
    await ok(
      'library access without sync',
      "state.activeView==='library'&&document.getElementById('librarySearch').value==='暮色'&&!__probe.mine&&!__probe.online.length"
    );
    await snap('library', 180);
    console.log(
      'library rows',
      await e(
        "[libraryRows().length,document.querySelectorAll('#trackList .track-row').length,state.libraryRevision]"
      )
    );
    await ok(
      'entire query reached library',
      'libraryRows().length===' + more.count + "&&document.querySelectorAll('#trackList .track-row').length>20"
    );
    await hit('#pageBack', 600);
    r = await read();
    console.log(r);
    test(
      'back from library to deep results',
      r.query === '暮色' &&
        r.title === '本地音乐' &&
        r.count === more.count &&
        r.top > 500 &&
        r.target === 'library'
    );
    await runJS(() => {
      window.__seq = [];
      for (const name of ['focusin', 'focusout', 'keydown', 'close'])
        document.addEventListener(
          name,
          (ev) => __seq.push([ev.type, ev.target.id || ev.target.className]),
          true
        );
    });
    await escape();
    await wait(350);
    await escape();
    await wait(300);
    console.log('after close', await read(), await e('window.__seq'));
    await ok(
      'closed finder and correct focus',
      "document.activeElement.id==='duetFind'&&!document.querySelector('#musicFinder').open"
    );
    await hit('#duetFind');
    await e("document.getElementById('musicFinder').close();document.getElementById('duetFind').click()");
    await call('Input.insertText', { text: '星海' });
    await wait(500);
    await ok(
      'no stale cleanup after reopen',
      "document.getElementById('musicFinder').open&&document.querySelector('#musicFinder input').value==='星海'&&!!document.querySelector('#musicFinder .finder-row')"
    );
    await hit('#finderErase');
    await ok(
      'clear restores local search field',
      "document.activeElement===document.querySelector('#musicFinder input')&&document.activeElement.value===''&&document.querySelector('#musicFinder footer button').disabled"
    );
    await change('#musicFinder input', '我没有找到这首歌');
    await snap('empty', 290);
    await ok('local actions do not invoke search or sync', '!__probe.mine&&!__probe.online.length');
    test('local actions do not load external artwork', !net.length);
    mark('explicit');
    await hit('#musicFinder footer button', 450);
    await ok(
      'only chosen online search once',
      "state.activeView==='online'&&document.getElementById('onlineView').dataset.onlineSection==='search'&&__probe.online.length===1&&__probe.online[0]==='我没有找到这首歌'"
    );
    await hit('#pageBack', 480);
    await ok(
      'return from online',
      "document.getElementById('musicFinder').open&&document.querySelector('#musicFinder input').value==='我没有找到这首歌'"
    );
    await escape();
    await wait(520);
    await open();
    await hit(firstPlaylist);
    await e('ExperienceTools.setPrivate(true,false);');
    await hit('#pageBack', 420);
    await ok(
      'privacy mode forgets suspended search',
      "ExperienceTools.privateMode()&&!document.querySelector('#musicFinder').open&&state.activeView==='player'"
    );
  } finally {
    stopProbe();
    if (film) await film.stop();
  }
};
