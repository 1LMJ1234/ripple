'use strict';
// This route uses the existing isolated, muted local fixtures. No arguments
// are forwarded to the real profile or to a catalogue provider.
module.exports = async function journey(ctx) {
  const { e, runJS, test, ok, go, click, send, wait, escape, call, snap, socket, out, theme, press, report } = ctx;
  const fixtures = await require('./collection-data.cjs')(ctx);
  const recording = !!process.env.RIPPLE_REVIEW_FILM;
  const settle = () => require('./workspace-settled.cjs')(runJS);
  const tool = (name) => '#playerTuning [data-tool=' + name + ']';
  const mode = (name) => '#duetModes [data-duet=' + name + ']';
  const detail = '#playerTuning .qt-content';
  const shots = [];
  let film;
  async function start(name) {
    if (!recording) return;
    film = await require('./movie.cjs')({ out, call, socket, name, maxWidth: 1480, maxHeight: 860, quality: 93 });
    await wait(430);
  }
  async function finish() {
    if (!film) return;
    await wait(505);
    await film.stop();
    film = null;
  }
  async function idle(full = false) {
    const stable = await runJS(async (deck) => {
      const stop = performance.now() + 6000;
      let calm = 0;
      do {
        await new Promise((r) => requestAnimationFrame(r));
        const m = UiMotion.status();
        const ready = !m.active && !m.outgoing && !m.artwork && !m.pending && !m.transition &&
          (!deck || (RecordPlayer3D.ready && !RecordPlayer3D.inspect().morphing && RecordPlayer3D.inspect().sceneOpacity === 1));
        calm = ready ? calm + 1 : 0;
        if (calm >= 2) return true;
      } while (performance.now() < stop);
      return false;
    }, full);
    test('editing and page animations complete', stable);
  }
  async function tap(selector, ms = 130) {
    film?.mark(selector);
    await click(selector);
    if (ms) await wait(ms);
  }
  async function view(label, name) {
    await idle(name === 'vinyl');
    const sample = await runJS(() => {
      const selected = document.querySelector('#duetModes [aria-pressed=true]');
      const focus = document.activeElement;
      const panel = document.querySelector('.view.active');
      return {
        page: state.activeView, mode: document.body.dataset.playerShell, selection: selected?.dataset.duet,
        view: panel?.id, track: state.current,
        focus: focus.dataset.duet || focus.dataset.tool || focus.id || focus.tagName,
        accessible: !focus.closest('[inert],[hidden],[aria-hidden=true]'),
        scroll: document.getElementById('trackList').scrollTop,
        art: document.querySelectorAll('.motion-artwork,.motion-outgoing').length,
      };
    });
    shots.push({ label, ...sample });
    console.log(label, JSON.stringify(sample));
    test(label + ' keeps the current track and a single active view', sample.page === 'player' &&
      sample.view === 'playerView' && sample.mode === name && sample.selection === name &&
      sample.track === 0 && !sample.art && sample.accessible && sample.focus !== 'BODY');
    if (film) await wait(510);
  }
  async function wheel(selector, delta) {
    const p = await runJS((s) => {
      const area = document.querySelector(s);
      const r = area.getBoundingClientRect();
      return { x: r.left + 18, y: r.bottom - 50 };
    }, selector);
    await send('mouseMoved',p.x,p.y,'none');
    await call('Input.dispatchMouseEvent', { type:'mouseWheel', ...p, deltaX:0, deltaY:delta });
    await wait(430);
    return runJS((s) => {
      const n = document.querySelector(s);
      return { top: n.scrollTop, height:n.clientHeight, max: n.scrollHeight-n.clientHeight };
    }, selector);
  }
  async function focus(name, expected) {
    await settle();
    const current = await runJS(() => {
      const target = document.activeElement;
      const content = document.querySelector('#playerTuning .qt-content');
      return {
        key: target.dataset.tool || target.id || target.tagName,
        valid: !target.closest('[inert],[hidden],[aria-hidden=true]'),
        top: content.scrollTop,
      };
    });
    console.log(name, JSON.stringify(current));
    test(name + ' owns keyboard focus', current.key === expected && current.valid);
    if (film) await wait(360);
    return current;
  }
  const alt = async (right = false) => {
    film?.mark(right ? 'Forward' : 'Back');
    await press(right ? 'ArrowRight' : 'ArrowLeft', right ? 'ArrowRight' : 'ArrowLeft', right ? 39 : 37, 1);
  };
  try {
    await theme('dark','liquid');
    await runJS(() => {
      EditSession.prefer('inline');
      state.autoHide = false;
      state.mine.loaded = true;
      const words = ['风把日落写进河流','芦苇在岸边轻轻点头','等一盏灯亮起','我们就顺着光往前走',
        '浅滩留下脚印','渡船把暮色带回家','三两盏灯还在对岸','潮水托起小小的光'];
      setLyrics(words.map((text, i) => ({ t:i*.9, text })));
      MusicSpace.seek(2.85);
      setScene('reeds',false,false);
      ListeningStudio.setReadingStyle('depthway');
      ListeningStudio.set('stageStyle','glass_type');
      const tracks=state.tracks.slice(2,23);
      tracks.splice(7,1,state.tracks[state.current]);
      replacePlayQueue(tracks.map(({id},i)=>({ trackId:id,queueEntryId:'wall-'+i })));
      queueEdits.reset(state.playQueue);
      MusicSpace.refresh();
    });
    await go('standard');
    await idle();
    await start('tuning');
    await tap('#duetTuneLyrics');
    await settle();
    const primary = await wheel(detail,230);
    await tap(tool('detail'));
    await settle();
    const expanded = await wheel(detail,380);
    console.log('quick/detail offsets', primary, expanded);
    test('native wheel scrolls expanded controls',expanded.max < 35 || expanded.top > 25);
    await snap('journey-expanded', 90);
    await tap(tool('all'));
    await focus('full editor','modeLyricSize');
    await snap('journey-settings', 70);
    await tap('#settingsBack');
    const step = await focus('full back to inline','all');
    test('restore expanded editor scroll',Math.abs(step.top - expanded.top) < 2);
    await tap(tool('return'));
    const compact = await focus('inline back to quick','detail');
    test('restore quick editor scroll',Math.abs(compact.top - primary.top) < 2);
    await tap(tool('other'));
    await tap(tool('once'));
    await focus('one-shot route','modeLyricSize');
    await alt();
    await focus('one-shot return','other');
    await escape();
    await focus('return to player','duetTuneLyrics');
    await view('editor round trip','standard');
    await finish();

    await start('modes');
    const rooms=['immersive','lyrics','stage','vinyl','collage','standard'];
    for (const name of rooms) {
      await tap(mode(name));
      await view('room '+name,name);
    }
    await finish();
    await start('library');
    await tap('#duetNav',420);
    await tap('#mainNavigation [data-view=library]');
    await idle();
    const offset = await wheel('#trackList',490);
    console.log('library wheel',offset);
    test('scrolled song list away from playing row',offset.top>150);
    await tap('#miniPlayerOpen');
    await view('shelf to player','standard');
    await alt();await idle();
    const returned = await e("document.getElementById('trackList').scrollTop");
    console.log('list restored',returned);
    test('library history resumes exact scroll',Math.abs(returned-offset.top)<2);
    await ok('mini player regains keyboard focus', "document.activeElement.id==='miniPlayerOpen'");
    await alt(true);await view('shelf forward','standard');
    await tap('#duetFind',290);
    await call('Input.insertText',{text:'暮色'});
    await wait(545);
    await tap('.finder-group:last-child .finder-row:first-of-type [data-finder-action=playlist]',650);
    await idle();
    await ok('opens local playlist',"state.activeView==='mine'&&document.getElementById('localPlaylistDetail').dataset.playlist==='demo_0'");
    await snap('journey-playlist', 80);
    await tap('#pageBack',680);
    await idle();
    await ok('history restores query, selection and playlist context',
      "state.activeView==='player'&&musicFinder.open&&musicFinder.querySelector('input').value==='暮色'&&document.activeElement.dataset.finderAction==='playlist'");
    await snap('journey-finder', 80);
    await escape();
    await view('finder closes to player','standard');
    await finish();
    for (const [i,name] of rooms.entries()) {
      const digit = ((i+1)%6)+1;
      await press(String(digit),'Digit'+digit,48+digit,1);
      await view('shortcut '+name,name);
      await tap('#duetNav',440);
      await tap('#mainNavigation [data-view=library]');
      await idle();
      await ok(name+' reached library',"state.activeView==='library'&&!document.querySelector('#miniPlayer').hidden");
      await tap('#miniPlayerOpen');
      await view('shelf returns to '+name,name);
    }
    // Also take the direct route from a scrolled playlist. Going back should
    // open this same detail page without replacing it with the search sheet.
    await tap('#duetFind',290);
    await press('a','KeyA',65,2);
    await call('Input.insertText',{text:'暮色'});
    await wait(405);
    await tap('.finder-group:last-child .finder-row:first-of-type [data-finder-action=playlist]',650);
    await idle();
    const songs = '#localPlaylistDetail .local-playlist-rows';
    const before = await wheel(songs,420);
    test('local playlist rows are scrolled',before.top>140);
    await tap('#miniPlayerOpen');
    await view('local playlist to player','standard');
    await alt();
    await idle();
    const restored=await runJS((s)=>{
      const rows=document.querySelector(s);
      return {view:state.activeView,opened:musicFinder.open,
        id:document.querySelector('#localPlaylistDetail').dataset.playlist,top:rows.scrollTop,
        focus:document.activeElement.id};
    },songs);
    console.log('playlist history',before.top,JSON.stringify(restored));
    test('direct playlist history resumes its own song list',restored.view==='mine'&&!restored.opened &&
      restored.id==='demo_0'&&restored.focus==='miniPlayerOpen'&&Math.abs(restored.top-before.top)<2);
    await alt(true);
    await view('forward from restored playlist','standard');

    // Explicit song activation follows the chosen row, not the mini-player
    // origin used by the earlier route. Keep a real offscreen predecessor.
    await tap('#duetNav',440);
    await tap('#mainNavigation [data-view=library]');
    await idle();
    await wheel('#trackList',360);
    const picked=await runJS(()=>{
      const list=document.getElementById('trackList'), box=list.getBoundingClientRect();
      const row=Array.from(list.querySelectorAll('.track-row')).find(r=>{
        const rect=r.getBoundingClientRect();
        return rect.top>box.top+12 && rect.bottom<box.bottom-12;
      });
      return {id:row.dataset.trackId,index:Number(row.dataset.index),top:list.scrollTop};
    });
    await tap('#trackList .track-row[data-index="'+picked.index+'"]',360);
    await idle();
    const chosen=await runJS(()=>({view:state.activeView,id:state.tracks[state.current]?.id,focus:document.activeElement.id}));
    test('selecting a song moves focus into playback',chosen.view==='player'&&chosen.id===picked.id&&chosen.focus==='play');
    await alt();await idle();
    const back=await runJS(()=>({view:state.activeView,id:document.activeElement.dataset.trackId,top:document.getElementById('trackList').scrollTop}));
    console.log('selected song restored',picked,back);
    test('back returns to the selected row at the same position',
      back.view==='library'&&back.id===picked.id&&Math.abs(back.top-picked.top)<2);
    await ok('local routes do not request catalogue or sync','!__probe.mine&&!__probe.online.length');
    test('local paths do not send browser requests',!fixtures.net.length);
  } finally {
    await finish();
    report.journeys = shots;
    fixtures.close();
  }
};
