/* Keep the desktop preview on the exact floating window layout and media
   clock. Only attach its DOM while this editor is actually showing. */
(() => {
  'use strict';
  const by=id=>document.getElementById(id);
  const panel=by('effectPanel');
  const desktop=panel.querySelector('.desktop-lyrics-setting');
  let previewFrame,appearance='';
  const finish=()=>{
    const {design,finish,accent,titleMode}=document.body.dataset,style=document.body.style;
    const strength=Number(state.matStrength);
    const material=['frosted','liquid'].includes(state.material)?state.material:'default';
    const surfaceStrength=Number.isFinite(strength)?Math.max(.3,Math.min(1.5,strength/100)):1;
    const uiFont=style.getPropertyValue('--finish-font');
    const fontKind=uiFont.match(/(monospace|sans-serif|serif|cursive)\s*$/i)?.[1]||'auto';
    const fixedInk=style.getPropertyValue('--fixed-ink');
    return {design,finish,material,surfaceStrength,accentMode:accent,titleMode,uiFont,fontKind,
      tint:style.getPropertyValue('--album-key'),fixedInk,fixedColor:fixedInk.match(/#[0-9a-f]{6}\b/i)?.[0]};
  };
  function render(payload) {
    previewFrame?.contentWindow?.showTrial?.({...payload,form:by('desktopFormat').value,
      surface:by('desktopFinish').value,tools:by('desktopLockMode').value==='tools'});
  }
  window.Auxiliary={finish,preview:()=>previewFrame?render:null};
  function refresh(){
    const open=panel.classList.contains('open')&&!panel.hasAttribute('data-directory')&&
      panel.dataset.settingsDestination==='.desktop-lyrics-setting';
    if(!open){
      if(previewFrame){previewFrame.remove();previewFrame=null;}
      return;
    }
    if(previewFrame)return;
    const frame=document.createElement('iframe');
    frame.src='desktop-lyrics.html';frame.title='当前桌面歌词试排';frame.tabIndex=-1;
    frame.onload=()=>{if(frame===previewFrame)syncDesktopLyrics(true);};
    previewFrame=frame;
    by('desktopProof').append(frame);
  }
  function options(data){
    if(!data)return;
    by('desktopFinish').value=data.surface==='panel'?'panel':'clear';
    by('desktopLockMode').value=data.tools===false?'clear':'tools';
    if(previewFrame)syncDesktopLyrics(true);
  }
  function mount(){
    desktop.querySelector('.desktop-lyrics-card').insertAdjacentHTML('afterend',
      '<div id="desktopProof"></div><div id="desktopTrialControls">'+
      '<label>浮窗版式<select id="desktopFormat"><option value="stage">透明舞台</option><option value="stack">双行</option><option value="line">单行</option><option value="card">卡片</option><option value="ribbon">错落</option><option value="cinema">字幕</option></select></label>'+
      '<label>底板<select id="desktopFinish"><option value="clear">透明</option><option value="panel">跟随界面材质</option></select></label>'+
      '<label>锁定后<select id="desktopLockMode"><option value="tools">保留小控件</option><option value="clear">完全穿透</option></select></label></div>'+
      '<small class="setting-note">完全穿透后，可从本页解除锁定。</small>');
    const form=by('desktopFormat'),key='ripple-desktop-lyric-form';
    function readForm(){
      form.value=localStorage.getItem(key)||'stage';if(!form.value)form.value='stage';
      if(previewFrame)syncDesktopLyrics(true);
    }
    readForm();
    addEventListener('storage',event=>{if(event.key===key)readForm();});
    form.onchange=()=>{localStorage.setItem(key,form.value);syncDesktopLyrics(true);};
    function send(){
      syncDesktopLyrics(true);
      window.ripple.desktopLyricsOptions({surface:by('desktopFinish').value,tools:by('desktopLockMode').value==='tools'})
        .then(options).catch(()=>toast('桌面歌词选项暂时无法保存'));
    }
    by('desktopFinish').onchange=send;
    by('desktopLockMode').onchange=send;
    window.ripple?.desktopLyricsOptions?.().then(options).catch(()=>{});
    window.ripple?.onDesktopLyricsStatus?.(options);
    new MutationObserver(refresh).observe(panel,{attributes:true,attributeFilter:['class','data-directory','data-settings-destination']});
    const syncFinish=()=>{
      const next=JSON.stringify(finish());
      if(next===appearance)return;
      appearance=next;
      window.RemoteControlUI?.push(true);
      syncDesktopLyrics(true);
    };
    new MutationObserver(syncFinish).observe(document.body,{attributes:true,attributeFilter:['data-design','data-finish','data-accent','data-title-mode','data-material','style']});
    window.addEventListener('ripple:material',syncFinish);
    syncFinish();refresh();
  }
  if(desktop)document.addEventListener('DOMContentLoaded',mount,{once:true});
})();
