/* Quick editors subscribe only for the lifetime of their popover. */
(() => {
  'use strict';
  const get = s => document.querySelector(s);
  const devices = { headphones:'耳机', speakers:'音箱', neutral:'中性', laptop:'笔记本', bluetooth:'蓝牙耳机' };
  let box, body, origin, release, sequence = 0;
  const visible = () => box?.matches(':popover-open');
  const eqRoute = 'audio:.eq-setting';
  const libraryRoute = 'listening:#stageLibrary';
  function syncDevice() {
    const { prefs } = SoundLab.inspect();
    const text = '调音设备 · ' + (devices[prefs.device] || '中性') + '　EQ 全局生效';
    const scope=get('#eqDeviceScope');
    if(scope)scope.textContent=text;
    if (visible() && box.dataset.task === 'eq') get('#quickScope').textContent = text;
  }
  function place() {
    if (!visible()) return;
    const stage = box.dataset.task === 'lyrics';
    const anchor = origin?.getBoundingClientRect();
    const rail = get('.transport').getBoundingClientRect();
    const bottom = rail.height && rail.top > 230 ? rail.top - 10 : innerHeight - 14;
    const compact = stage && (innerWidth < 990 || innerHeight < 720);
    box.dataset.compact = String(compact);
    const width = Math.min(compact ? 674 : stage ? 404 : 456,innerWidth - 28);
    // Keep the centre of the lyric area free, including in a short window.
    const edge = 14;
    const x = innerWidth - edge - width;
    let y = Math.min(bottom, anchor?.width && anchor.top > innerHeight * .58 ? anchor.top - 10 : bottom);
    // In standard mode the player moves the cover and lyrics beside the EQ.
    // Leave the whole height above the transport available for fine controls.
    const canShare = document.body.dataset.playerShell==='standard' && x>=285;
    if (!stage && !canShare) {
      const lyrics = get('#focusLyric')?.getBoundingClientRect();
      if (lyrics?.height && lyrics.right > x && lyrics.top > 346) y = Math.min(y, lyrics.top - 8);
    }
    box.style.width = width + 'px';
    box.style.left = Math.max(edge, x) + 'px';
    box.style.bottom = (innerHeight - y) + 'px';
    box.style.maxHeight = Math.max(150,y - 64) + 'px';
  }
  function dismiss(focus = false) {
    if (!visible()) return false;
    const source = origin;
    box.hidePopover();
    if (focus && source?.isConnected && source.getClientRects().length) source.focus({preventScroll:true});
    return true;
  }
  function enterFull(route) {
    const source = origin;
    dismiss();
    UiLayout.openDestination(route, { origin:source });
  }
  function mountEq(context = {}) {
    const saved=context.saved||Equalizer.snapshot();
    const undo=get('#quickRestore');
    undo.hidden=false;
    undo.title='恢复打开快调时的均衡器';
    undo.onclick=()=>{
      Equalizer.restore(saved,{label:'还原均衡器'});
      body.querySelector('.eq-presets .active')?.focus();
    };
    syncDevice();
    const restorePoint=(target='#quickFull')=>({
      trigger:origin,saved,target,offset:body.scrollTop,scroll:box.scrollTop,sliding:view.sliding
    });
    const expand=(target)=>{
      const snapshot=restorePoint(target);
      EditSession.handoff({kind:'eq',...snapshot});
      dismiss();
      if(!UiLayout.openDestination(eqRoute,{origin:snapshot.trigger})){
        resume(EditSession.take());return;
      }
      get('#settingsBack').title='返回均衡器快调';
      get('#effectPanel').dataset.fromTuning='quick';
    };
    const view=EqualizerView.mount(body,{quick:true,sliding:context.sliding,
      onFull:()=>expand('.eq-detail'),
      onState:value=>{undo.disabled=EqualizerCore.same(value,saved)}
    });
    get('#quickFull').textContent='完整声音设置';
    get('#quickFull').onclick=()=>expand();
    const links=get('#quickAudioLinks');
    links.hidden = false;
    links.onclick=event=>{
      const button=event.target.closest('[data-page]');
      if(!button)return;
      const entry=UiLayout.catalog().find(item=>item.id==='audio:#'+button.dataset.page);
      if(!entry?.page)return;
      const context=restorePoint('#quickAudioLinks [data-page="'+button.dataset.page+'"]');
      dismiss();
      UiWorkflow.remember(entry.id);
      void SoundLab.open({page:entry.page,returnLabel:'返回均衡器快调',onReturn(){
        resume(context);
      }});
    };
    return () => {
      Equalizer.finish();
      view.dispose();
      links.onclick=null;
      get('#quickFull').onclick=null;
    };
  }
  function resume(context){
    const from=context?.trigger;
    if(!from?.isConnected||SurfaceSystem.activeModal()||document.querySelector('dialog[open]'))return;
    open('eq',from,context);
    box.scrollTop=context.scroll||0;
    body.scrollTop=context.offset||0;
    box.querySelector(context.target)?.focus({preventScroll:true});
  }
  function mountStage() {
    get('#quickScope').textContent = '预览当前舞台，应用后保存';
    const host = document.createElement('div');
    host.id = 'quickStageBody';
    body.append(host);
    const openFull = () => enterFull(libraryRoute);
    return StageQuick.mount(host, {openFull,close:()=>dismiss(true)});
  }
  function open(kind, source, snapshot) {
    if (kind !== 'lyrics' && kind !== 'eq') return;
    if (visible() && box.dataset.task === kind) { dismiss(true); return; }
    if (get('#effectPanel.open')) closePanel();
    SurfaceSystem.dismissPopovers();
    origin = source;
    origin?.setAttribute('aria-expanded','true');
    box.dataset.task = kind;
    get('#quickTitle').textContent = kind === 'lyrics' ? '舞台快调' : '均衡器';
    get('#quickRestore').hidden = true;
    get('#quickAudioLinks').hidden = true;
    box.showPopover({source:origin});
    release = kind === 'eq' ? mountEq(snapshot) : mountStage();
    place();
    box.scrollTop = 0;
    body.scrollTop = 0;
    const target = body.querySelector('.eq-presets .active, [aria-pressed="true"]') ||
      body.querySelector('button:enabled,input:enabled') || get('#quickFull');
    target.focus({preventScroll:true});
  }
  async function toggleStage() {
    const serial = ++sequence;
    if (MusicSpace.view === 'single' && MusicSpace.mode === 'stage' && state.activeView === 'player') {
      dismiss();
      return ListeningDesign.back();
    }
    await ListeningDesign.go('stage');
    if (serial !== sequence || state.activeView !== 'player' || MusicSpace.mode !== 'stage' ||
        MusicSpace.view !== 'single' || SurfaceSystem.activeModal() || document.querySelector('dialog[open]')) return;
    open('lyrics',get('#stageQuickOpen'));
  }
  function install(panel) {
    box = document.createElement('section');
    box.id = 'quickSettings';
    box.popover = 'auto';
    box.setAttribute('role','dialog');
    box.setAttribute('aria-labelledby','quickTitle');
    box.setAttribute('aria-describedby','quickScope');
    box.innerHTML = '<header class="console-head"><strong id="quickTitle"></strong><button id="quickRestore" type="button">还原</button><button id="quickClose" aria-label="关闭快调" type="button">×</button></header>'+
      '<p id="quickScope"></p><div id="quickBody"></div><footer class="console-foot"><span id="quickAudioLinks"><button type="button" data-page="soundFieldPage">声场</button><button type="button" data-page="blindOpen">盲听</button></span><button type="button" id="quickFull"></button></footer>';
    document.body.append(box);
    body = get('#quickBody');
    get('#quickClose').onclick = () => dismiss(true);
    get('#quickRestore').setAttribute('aria-label','还原均衡器');
    box.addEventListener('beforetoggle',event => {
      if (event.newState !== 'closed') return;
      origin?.setAttribute('aria-expanded','false');
      release?.(); release = null;
      body.replaceChildren();
      get('#quickRestore').onclick = null;
    });
    box.addEventListener('keydown',e => {
      if (e.key === 'Escape' || (e.altKey && e.key === 'ArrowLeft')) {
        e.preventDefault(); dismiss(true);
      } else if (e.key === 'Tab') trapOverlayFocus(e,box);
      else if (box.dataset.task==='eq') UiTransportMenus.moveChoice(e,e.target.closest('.eq-presets'));
      else if (e.key.toLowerCase() === 'f' && box.dataset.task === 'lyrics' &&
          !e.ctrlKey && !e.altKey && !e.metaKey && !e.target.closest('input,textarea')) {
        e.preventDefault(); void toggleStage();
      }
      e.stopPropagation();
    });
    window.addEventListener('resize',place,{passive:true});
    const row = document.createElement('div');
    row.className = 'eq-links';
    row.innerHTML = '<span id="eqDeviceScope"></span><button type="button" data-page="soundFieldPage">声场</button><button type="button" data-page="blindOpen">盲听</button>';
    panel.querySelector('.eq-setting > label').after(row);
    for (const b of row.querySelectorAll('button')) b.onclick = () => UiLayout.openDestination('audio:#'+b.dataset.page);
    get('#soundLabOpen').onclick = () => UiLayout.openDestination('audio:#soundFieldPage');
    const stage = document.createElement('button');
    stage.type = 'button';
    stage.id = 'stageQuickOpen';
    stage.title = '舞台快调';
    stage.setAttribute('aria-label',stage.title);
    stage.setAttribute('aria-expanded','false');
    stage.setAttribute('aria-haspopup','dialog');
    stage.setAttribute('aria-controls',box.id);
    stage.innerHTML = '<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 7h7m4 0h5M4 17h3m4 0h9"/><circle cx="13" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></span><span>快调</span>';
    stage.onclick = () => open('lyrics',stage);
    document.addEventListener('DOMContentLoaded', () => get('.performance-footer').prepend(stage), {once:true});
  }
  window.SettingsQuick = { install, open, dismiss, syncDevice, toggleStage, resume };
})();
