/* The same commands back the home shelf, the keyboard and complete settings. */
(()=>{
  'use strict';
  const options={
    autoHide:{id:'toggleAutoHide',storage:'ripple-auto-hide',name:'自动隐藏播放控件',hint:'移动鼠标或按键唤回',
      apply(value){if(!value)setFocusHidden(false);scheduleFocusVisibilityCheck()}},
    lyricTrans:{id:'toggleTrans',storage:'ripple-lyric-trans',name:'歌词翻译',hint:'有译文时双行显示',
      apply(value){
        if(window.ListeningStudio?.ready)ListeningStudio.set('translation',value);
        state.lyricIndex=-2;setLyrics(state.lyrics);
      }},
    comfortMotion:{id:'toggleComfort',storage:'ripple-comfort-motion',name:'舒适动效',hint:'减弱强光、缩放与粒子',
      apply(){syncComfortMotion();scheduleFocusVisibilityCheck()}}
  };
  function reflect(){
    for(const [key,item] of Object.entries(options)){
      const on=!!state[key];
      for(const b of document.querySelectorAll('[data-quick-toggle="'+item.id+'"]'))b.setAttribute('aria-checked',String(on));
    }
  }
  function set(key,value){
    const opt=options[key];
    if(!opt)return;
    EditSession.apply('playback.'+key,()=>!!state[key],next=>{
      state[key]=next;
      localStorage.setItem(opt.storage,next?'1':'0');
      opt.apply(next);
      syncToggleButtons();
    },!!value,{label:opt.name});
  }
  function bind(){
    for(const [key,item] of Object.entries(options)){
      const button=document.getElementById(item.id);
      button.dataset.editOwner='playback';
      button.addEventListener('click',()=>set(key,!state[key]));
    }
  }
  const rows=Object.entries(options).map(([key,o])=>[o.id,key,o.name,o.hint]);
  window.PlaybackPreferences={bind,set,reflect,rows};
})();
