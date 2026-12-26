/* Temporary, per-device edits live here until Apply. The three listening
   positions share the same playback clock, EQ, volume and queue. */
window.SoundLayers = (() => {
  'use strict';
  const C = SoundLabCore;
  const sliders = [
    ['frontFocus','人声聚焦','收住人声两侧的反射'],
    ['instrumentSpace','乐器纵深','展开两侧，缩短尾音'],
    ['bassAnchor','低频凝聚','把低频留在中央']
  ];
  function mount(dialog, {read, preview, apply, stopAudition, range, animate}) {
    const container = document.createElement('section');
    container.id = 'soundLayers';
    container.setAttribute('aria-labelledby','layersTitle');
    container.innerHTML = `
      <div class="layers-line">
        <svg viewBox="0 0 40 36" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <circle cx="20" cy="18" r="2.8" fill="currentColor" stroke="none"/>
          <path d="M14 11q-8 7 0 14M26 11q8 7 0 14" stroke-linecap="round"/>
          <path d="M10 6Q-3 18 10 30M30 6q13 12 0 24" stroke-linecap="round" opacity=".52"/>
          <path d="M16 4q4-2 8 0M16 32q4 2 8 0" opacity=".4"/>
        </svg>
        <div class="layers-copy"><strong id="layersTitle">声场分层</strong><span id="layersSummary"></span></div>
        <button type="button" id="layersOff" hidden>停用</button>
        <button type="button" id="layersOpen" aria-controls="layersEditor" aria-expanded="false">试听调节</button>
        <button type="button" id="layersPlayback" hidden>播放当前曲</button>
        <div role="group" aria-label="切换试听声音" class="layers-options" hidden>
          <button type="button" data-listen="original" title="绕过均衡器、音效与房间校准，保留音量和峰值保护">原声</button>
          <button type="button" data-listen="current" title="沿用试听前的设置">当前</button>
          <button type="button" data-listen="edit" title="试听下方调节结果">试调</button>
        </div>
      </div>
      <div id="layersEditor" hidden>
        <div class="layers-sliders">${sliders.map(([key,label,description]) => `
          <label class="sound-slider">
            <span>${label}</span><output for="layer-${key}"></output>
            <input type="range" min="0" max="100" id="layer-${key}" data-layer="${key}" aria-label="${label}">
            <small>${description}</small>
          </label>`).join('')}
        </div>
        <div class="layers-actions">
          <span id="layersHint" role="status"></span>
          <button type="button" id="layersRestore" title="恢复本次试调的初始值">重置</button>
          <button type="button" id="layersCancel">取消</button>
          <button type="button" id="layersApply">应用</button>
        </div>
      </div>`;
    dialog.querySelector('.sound-room-choices').after(container);
    const at = s=>container.querySelector(s);
    const summary=at('#layersSummary'), hint=at('#layersHint'), editor=at('#layersEditor');
    const edit=at('#layersOpen'), off=at('#layersOff'), applyButton=at('#layersApply');
    const choices=at('.layers-options'), switches=Array.from(choices.children);
    const fields=sliders.map(([k])=>at('#layer-'+k));
    const canEdit = () => !read().mono;
    const text=(el,str)=>{if(el.textContent!==str)el.textContent=str;};
    let draft=null, start=null, mode='';
    const playback=at('#layersPlayback');
    function transport() {
      const local = state.tracks[state.current];
      const available=!!local?.path && !local.live;
      const sample=window.SoundReference?.active();
      playback.hidden=!draft || sample || (!available && audio.paused);
      text(playback,audio.paused?'播放当前曲':'暂停');
      playback.title=audio.paused?'播放当前本地曲目，切换试听保持进度':'暂停当前曲目';
    }
    playback.onclick=()=>{
      if(!draft || window.SoundReference?.active())return;
      const local=state.tracks[state.current];
      if(!audio.paused){setPlaybackIntent(false);audio.pause();}
      else if(local?.path && !local.live){setPlaybackIntent(true,{clearRecovery:true});void playAudio();}
    };
    for(const event of ['play','pause','emptied','loadedmetadata'])audio.addEventListener(event,transport);
    function moveChoice(e) {
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const index=e.key==='Home'?0:e.key==='End'?2:(switches.indexOf(e.target)+(e.key==='ArrowLeft'?2:1))%3;
      switches[index].focus();listen(switches[index].dataset.listen);
    }
    function sync() {
      transport();
      const p=read(), active=!!draft, on=p.separation && C.plan(p).layers;
      edit.hidden=active;
      edit.disabled=!canEdit();
      for(const b of dialog.querySelectorAll('[data-room]'))b.title=active?'试调此声场，应用后保存':'仅切换空间，保留音色和均衡器';
      edit.setAttribute('aria-expanded',String(active));
      off.hidden=active||!p.separation;
      choices.hidden=editor.hidden=!active;
      container.toggleAttribute('data-enabled',!!on);
      container.toggleAttribute('data-editing',active);
      if(!draft) {
        text(edit,p.separation?'调节':'试听调节');
        text(summary,p.mono?'单声道聆听中，分层已暂停':on?
          '已启用 · 聚焦 '+p.frontFocus+'%　纵深 '+p.instrumentSpace+'%　低频 '+p.bassAnchor+'%':
          p.separation?'分层已保存，环绕和强度开启后生效':'人声靠前，乐器向两侧展开');
        return;
      }
      for(const b of switches) b.setAttribute('aria-pressed',String(mode===b.dataset.listen));
      for(const field of fields) {
        const value=draft[field.dataset.layer];
        range(field,value);
        text(field.previousElementSibling,value+'%');
        field.setAttribute('aria-valuetext',value+'%');
      }
      const shape=C.rooms[C.roomFor(draft)]?.label || '自定义';
      const device=SoundLab.status().profile;
      const note=mode==='original'?'已绕过音效与房间校准':mode==='current'?'试听前的设置':
        device+' · '+shape+' · 未保存';
      text(summary,note);
      const valid=!!C.plan(draft).layers;
      applyButton.disabled=!valid;
      text(applyButton,mode==='edit'?'应用':'应用试调');
      text(hint,!valid?'请调高环绕强度和至少一项分层。':
        !p.enabled||!p.surround?'应用时将开启调音和环绕。':
        window.RoomAudio?.monitorState()?.active?'保留房间校正，共用一组空间反射。':
        '仅保存到'+device+'，切换设备将取消试调。');
    }
    function listen(next) {
      if(!draft)return;
      mode=next;
      // The original path bypasses the EQ and both sound processors.
      // Keep the trial network warm, so switching back never seeks the song.
      if(!window.RoomAudio?.reference(mode) && mode==='original')mode='current';
      preview(mode==='current'?null:draft);
      animate();
    }
    function begin() {
      if(!canEdit()||draft)return;
      stopAudition();
      const p=read();
      start=draft=C.normalize({...p,enabled:true,surround:true,separation:true,
        intensity:p.intensity||C.defaults.intensity});
      listen('edit');
      window.UiMotion?.content(editor);
      switches[2].focus({preventScroll:true});
      container.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    function patch(change) {
      if(!draft)return;
      draft=C.normalize({...draft,...change});
      listen('edit');
    }
    function end(commit=false,focus=false) {
      if(!draft)return;
      const selected=draft;
      mode='';draft=start=null;
      window.RoomAudio?.reference();
      if(commit)apply(selected);
      else preview(null);
      animate();
      if(focus)edit.focus({preventScroll:true});
    }
    edit.onclick=begin;
    off.onclick=()=>apply({separation:false});
    applyButton.onclick=()=>end(true,true);
    at('#layersCancel').onclick=()=>end(false,true);
    at('#layersRestore').onclick=()=>patch(start);
    for(const b of switches)b.onclick=()=>listen(b.dataset.listen);
    for(const f of fields)f.oninput=()=>patch({[f.dataset.layer]:Number(f.value)});
    sync();
    return {sync,transport,moveChoice,patch,cancel:(focus=false)=>end(false,focus),draft:()=>draft,mode:()=>mode};
  }
  return {mount};
})();
