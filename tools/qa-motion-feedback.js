'use strict';

module.exports = async ({ evaluate, call, assert, capture, wait, report, seek }) => {
  const audit = report.motion = {};
  const identity = () => evaluate('JSON.stringify([state.tracks[state.current]?.id,state.trackSelectionGeneration,audio.currentSrc,audio.playbackRate,state.playQueue])');
  async function until(expression, limit = 3200) {
    for (const started = Date.now(); Date.now() - started < limit;) {
      const result = await evaluate(expression);
      if (result) return result;
      await wait(18);
    }
    return null;
  }
  const pointer = (type, point, buttons = 0) => call('Input.dispatchMouseEvent', {
    type, ...point, button: type === 'mouseMoved' ? 'none' : 'left', buttons,
    clickCount: type === 'mouseMoved' ? 0 : 1
  });

  await evaluate(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('standard');Appearance.set('dark');
    applyMaterial('liquid',false);setFocusHidden(false);state.comfortMotion=false;syncComfortMotion();})()`);
  assert(await until('!document.hidden'), 'the new feedback is exercised in a visible player');
  const hit = await until(`(()=>{const node=$('#play'),r=node.getBoundingClientRect(),y=r.y+r.height*.52;
    const points=[.32,.68].map(p=>({x:r.x+r.width*p,y}));
    if(!points.every(p=>node.contains(document.elementFromPoint(p.x,p.y))))return null;
    return {points,mid:{x:r.x+r.width/2,y},outside:{x:r.x+r.width/2,y:r.y-18}};
  })()`);
  assert(hit, 'both sides of the play key are pointer targets');
  const filmX = `(()=>{const film=$('#play .control-glint[data-state="hover"] control-film');
    return film ? parseFloat(film.style.translate) : null;})()`;
  await pointer('mouseMoved', hit.points[0]);
  assert(await until(`${filmX} < -2`), 'the optical film follows a move to the left of the key');
  await pointer('mouseMoved', hit.points[1]);
  assert(await until(`${filmX} > 2`), 'a sweep reverses the film position without moving the hitbox');

  await pointer('mousePressed', hit.mid, 1);
  try {
    assert(await until('SurfaceSystem.inspect().pressed && $("#play").dataset.surfacePress==="inside"'), 'the key depresses under a held mouse');
    await capture('01-control-contact');
  } finally {
    await pointer('mouseReleased', hit.mid);
  }
  assert(await until('!SurfaceSystem.inspect().pressed && !audio.paused'), 'releasing the key commits actual playback once');
  assert(await evaluate("ParticleMotes.inspect().reactions.includes('play')"),'the initial click opens the play arc');
  await pointer('mousePressed', hit.mid, 1);
  await pointer('mouseMoved', hit.outside, 1);
  await pointer('mouseReleased', hit.outside);
  assert(await until('!SurfaceSystem.inspect().pressed && !audio.paused'), 'dragging outside cancels the press without sending a playback action');
  await wait(95);
  await pointer('mouseMoved',hit.points[0]);
  await pointer('mousePressed',hit.points[0],1);
  await pointer('mouseReleased',hit.points[0]);
  assert(await until("audio.paused&&ParticleMotes.inspect().reactions.includes('pause')"),'an off-center pause click closes the twin light bars');
  await capture('01b-pause');
  const like=await evaluate(`(()=>{const b=$('#likeButton'),r=b.getBoundingClientRect();return {x:r.x+r.width*.56,y:r.y+r.height*.54};})()`);
  for(const wanted of ['like','unlike']){
    await pointer('mouseMoved',like);await pointer('mousePressed',like,1);await pointer('mouseReleased',like);
    assert(await until(`$('#likeButton').getAttribute('aria-pressed')==='${wanted==='like'}'&&ParticleMotes.inspect().reactions.at(-1)==='${wanted}'`),
      wanted+' has its own response and updates the real favorite state');
    await capture('01c-'+wanted);
  }

  await evaluate(`setPlaybackIntent(false);audio.pause();ListeningStudio.set('lyricHandoff','glide');
    setLyrics([{t:0,text:'风把一盏灯留在窗边',trans:'A light stays in the window.'},
      {t:.72,text:'我循着光听见你',trans:'I hear you through the light.'},{t:1.78,text:'我循着光听见你'},
      {t:3.36,text:'晚风越过屋檐'}],'');`);
  await seek(.38);
  await evaluate('setPlaybackIntent(true);playAudio()');
  audit.handoff = await until(`(()=>{const old=$('.player-lyric-outgoing'),host=old?.parentElement;
    if(!old)return null;
    return {time:audio.currentTime,host:host.id,current:host.querySelector('.studio-line,#focusLyricMain')?.textContent,prior:old.textContent,
      incoming:Number(host.style.getPropertyValue('--cue-in-alpha')),outgoing:Number(old.style.opacity)};
  })()`);
  if(!audit.handoff) audit.handoffState = await evaluate(`({time:MusicSpace.clock(),index:state.lyricIndex,lines:state.lyrics.length,
    playing:state.playing,paused:audio.paused,visible:!document.hidden,single:MusicSpace.view,mode:MusicSpace.mode,
    motion:motionAllowed(),seeking:audio.seeking,dragging:state.draggingSeek,stage:state.lyricStage,
    copy:$('#miniLyric').textContent,boxes:$('#miniLyric').getClientRects().length,style:ListeningStudio.handoffStyle()})`);
  assert(audit.handoff?.current==='我循着光听见你' && audit.handoff.prior.startsWith('风把') &&
    audit.handoff.incoming>=.78 && audit.handoff.outgoing>0 && audit.handoff.outgoing<=.44,
    'the new media cue gets the highest contrast immediately');
  assert(await until('audio.currentTime>1.82 && state.lyricIndex===2 && !$(".player-lyric-outgoing")'),
    'a repeated line keeps reading focus without a second silhouette');
  await evaluate('setPlaybackIntent(false);audio.pause();');
  await seek(3.62);
  assert(await until('$("#focusLyricMain")?.textContent==="晚风越过屋檐" && !$(".player-lyric-outgoing")'),
    'a paused seek replaces the cue immediately');

  await evaluate(`(async()=>{replacePlayQueue([state.tracks[1].id]);await ListeningDesign.go('collage');
    MusicSpace.focusCurrent(true);MusicSpace.clearSelection();MusicSpace.setAtmosphere({mode:'center'});})()`);
  const original = await identity();
  const area = await evaluate(`(()=>{const r=$('#collageViewport').getBoundingClientRect();
    return {x:r.x,y:r.y,w:r.width,h:r.height};})()`);
  assert(area.w>260 && area.h>240, 'a real collage viewport is open');
  for (const offset of [.28,.59,.42]) {
    const point = { x: Math.round(area.x+area.w*offset), y: Math.round(area.y+area.h*.46) };
    await pointer('mouseMoved',point);
    assert(await until(`(()=>{const m=MusicSpace.inspect(),p=m.blurFocus;
      return p && Math.hypot(p.x-${point.x-area.x},p.y-${point.y-area.y})<1 && !m.blurRaf;
    })()`,340), 'the focal aperture follows a live mouse sample');
  }
  await capture('02-collage-follow');
  await pointer('mouseMoved',{x:15,y:30});
  audit.collageSettled = Boolean(await until(`(()=>{const m=MusicSpace.inspect();
    return !m.blurRaf && m.blurFocus && Math.hypot(m.blurFocus.x-m.blurTarget.x,m.blurFocus.y-m.blurTarget.y)<.5;
  })()`,700));
  assert(audit.collageSettled && await identity()===original, 'leaving the wall settles the aperture while preserving the playback selection');

  await evaluate(`(async()=>{await ListeningDesign.go('stage');ListeningStudio.set('stageStyle','folio_voice');})()`);
  assert(await until('$(".folio-stage[data-layout=folio_voice]")?.getClientRects().length'), 'a lyric composition is available to swap');
  await until('!SceneTransitions.status().stageWaiting && !SceneTransitions.status().stageCopy');
  try {
    await evaluate(`(()=>{const animate=Element.prototype.animate;
      window.__motionUnsettled=0;
      window.__motionRestore=()=>{Element.prototype.animate=animate;};
      Element.prototype.animate=function(...args){const animation=animate.apply(this,args);
        if(this.matches('.stage-layout-copy')){
          window.__motionUnsettled++;
          Object.defineProperty(animation,'finished',{value:new Promise(()=>{})});
        }
        return animation;
      };
      ListeningStudio.set('stageStyle','folio_glow');
    })()`);
    assert(await until('window.__motionUnsettled===1'), 'the stage exercises a missing transition completion callback');
  } finally {
    await evaluate('window.__motionRestore?.()');
  }
  assert(await until('!SceneTransitions.status().stageCopy && !SceneTransitions.status().stageWaiting && !SceneTransitions.status().stageAnimations',900),
    'the lyric stage releases the old layout when completion is lost');
  for (const style of ['folio_press','folio_glow','folio_steps','folio_voice','folio_glow']) {
    await evaluate(`ListeningStudio.set('stageStyle',${JSON.stringify(style)})`);
    await wait(34);
  }
  assert(await until(`ListeningStudio.inspect().prefs.stageStyle==='folio_glow' &&
    !SceneTransitions.status().stageCopy && !SceneTransitions.status().stageWaiting && !SceneTransitions.status().stageLiveLayers`),
    'rapid reversals settle to the last requested stage and release earlier layouts');
  await capture('03-lyric-stage-settled');

  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate(`ListeningStudio.set('stageStyle','folio_voice');`);
  audit.quiet = await evaluate(`({visible:!$('#performanceStage').hidden,transition:SceneTransitions.status(),glint:SurfaceSystem.inspect().contact})`);
  assert(audit.quiet.visible && !audit.quiet.transition.stageCopy && !audit.quiet.transition.stageWaiting && audit.quiet.glint===null,
    'reduced motion removes transient decoration while keeping the lyric stage visible');
  await call('Emulation.setEmulatedMedia',{features:[]});
  assert(await identity()===original,'all motion retargeting keeps the same transport, source, and queue');
};
