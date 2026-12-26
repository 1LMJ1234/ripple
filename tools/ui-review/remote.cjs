'use strict';
module.exports = async function remote({ e, snap, test, ok, page, theme, wait, click, out }) {
  const { phone } = require('./targets.cjs');
  const tap = async (s) => {
    await click(s);
    await wait(440);
  };
  await theme('light', 'liquid');
  await page('tools:.remote-control-setting');
  await snap('remoteOff', 470);
  await e(
    "replacePlayQueue([{trackId:state.tracks[0].id,queueEntryId:'a1'},{trackId:state.tracks[0].id,queueEntryId:'a2'},{trackId:state.tracks[1].id,queueEntryId:'b1'}])"
  );
  await tap('#remoteToggle');
  const status = await e('ripple.remoteControlStatus()');
  test('isolated listener', status.enabled && new URL(status.url).hostname === '127.0.0.1');
  const base = new URL(status.url),
    endpoint = (op) => base.origin + '/api/' + op + '?tk=' + base.hash.slice(4);
  const read = () => fetch(endpoint('state')).then((r) => r.json());
  const cmd = async (body) =>
    (await fetch(endpoint('cmd'), { method: 'POST', body: JSON.stringify(body) })).status;
  let p;
  try {
    const initial = await read();
    test(
      'shares require consent',
      initial.title === '日落之后' &&
        initial.selection &&
        !initial.queue &&
        !initial.lyric &&
        !initial.cover &&
        !initial.art
    );
    p = await phone(status.url, out);
    await wait(690);
    await p.snap('phoneOff');
    console.log('phone', await p.e('[innerWidth,innerHeight,document.getElementById("title").textContent]'));
    await tap('#allowQueue');
    await tap('#allowCover');
    await tap('#allowLyrics');
    await wait(1300);
    const all = await read();
    test(
      'three distinct queue places, cover and current lyric',
      all.queue?.length === 3 &&
        all.lyric === '风把日落写进河流' &&
        all.cover?.startsWith('data:image/') &&
        new Set(all.queue.map((t) => t.key)).size === 3
    );
    test(
      'no paths or local ids in remote rows',
      all.queue.every((row) => Object.keys(row).sort().join(',') === 'artist,key,title')
    );
    await p.click('#queue summary');
    await p.snap('phoneQueue', 360);
    await e("moveQueueItem('b1',-2)");
    await wait(125);
    const moved = await read();
    test('paused queue updates immediately', !moved.playing && moved.queue?.[0]?.title === '潮汐之间');
    test('stale pick denied', (await cmd({ action: 'pick', value: all.queue[0].key })) === 403);
    await p.at('#seek', 'mousePressed', 0.2);
    await p.at('#seek', 'mouseMoved', 0.8);
    await e('selectTrack(1,false,{deferEnrichment:true})');
    await wait(1580);
    await p.at('#seek', 'mouseReleased', 0.83);
    await wait(280);
    const second = await read();
    test(
      'new occurrence has another non-identifying key',
      second.selection !== initial.selection &&
        second.title === '潮汐之间' &&
        !second.selection.includes('local-')
    );
    await ok('remote gesture cannot spill into another selection', 'MusicSpace.clock()<.18');
    test(
      'in-flight previous selection refused',
      (await cmd({ action: 'seek', selection: initial.selection, value: 4 })) === 409
    );
    test('missing selection refused', (await cmd({ action: 'seek', value: 4 })) === 409);
    await ok(
      'stale command also rejected on renderer',
      `handlePlaybackCommand({action:"seek",selection:` +
        JSON.stringify(initial.selection) +
        `,value:5}).then(ok=>!ok&&MusicSpace.clock()<.18)`
    );
    await p.at('#seek', 'mousePressed', 0.5);
    await p.at('#seek', 'mouseReleased', 0.5);
    await wait(380);
    await ok('new remote gesture works', 'Math.abs(MusicSpace.clock()/MusicSpace.duration()-.5)<.06');
    await tap('#allowQueue');
    test('queue withdrawn immediately', !('queue' in (await read())));
    test(
      'request sent before unsharing refused',
      (await cmd({ action: 'pick', value: second.queue[0].key })) === 403
    );
    await e('ExperienceTools.setPrivate(true)');
    await wait(230);
    const hidden = await read();
    test(
      'private shape',
      Object.keys(hidden).sort().join(',') === 'muted,playing,private,volume' && hidden.private === true
    );
    test(
      'private seek unavailable',
      (await cmd({ action: 'seek', selection: second.selection, value: 2 })) === 409
    );
    test(
      'private transition precedes the next poll',
      await p.e('document.getElementById("title").textContent==="私密听歌"')
    );
    await wait(1350);
    await p.snap('phonePrivate', 310);
    test(
      'phone clears previous song and shares',
      await p.e(
        'document.getElementById("title").textContent==="私密听歌"&&document.getElementById("seek").disabled&&!document.getElementById("art").getAttribute("src")&&!document.getElementById("tracks").children.length&&!document.getElementById("line").textContent'
      )
    );
    await e('ExperienceTools.setPrivate(false)');
    await wait(290);
    test(
      'seek before private remains obsolete',
      (await cmd({ action: 'seek', selection: second.selection, value: 2 })) === 409
    );
    await tap('#remoteToggle');
    test('disconnected', !(await e('ripple.remoteControlStatus()')).enabled);
    test(
      'phone scrubs on disconnect, before the next poll',
      await p.e(
        'document.getElementById("title").textContent==="遥控已断开" && document.getElementById("next").disabled && !document.getElementById("art").hasAttribute("src") && !document.getElementById("tracks").children.length'
      )
    );
    await p.snap('phoneClosed');
    let stale = false;
    try {
      stale = (await fetch(endpoint('state'))).ok;
    } catch {}
    test('disconnected link inactive', !stale);
    test('phone no renderer errors', !p.errors.length);
  } finally {
    p?.close();
    if ((await e('ripple.remoteControlStatus()')).enabled) await e('ripple.remoteControlDisable()');
  }
};
