(() => {
  'use strict';
  // The menu selects an exact rate. Shift-click retains the original cycling shortcut.
  const RATES = [1, 1.25, 1.5, 2, 0.75];
  const KEY = 'ripple-playback-rate';
  let index = 0;

  const label = (rate) => `${rate}×`;
  function apply(rate, announce = true) {
    try {
      if(audio.defaultPlaybackRate!==rate)audio.defaultPlaybackRate=rate;
      if(audio.playbackRate!==rate)audio.playbackRate=rate;
      if ('preservesPitch' in audio) audio.preservesPitch = true;
      state.playbackEngine?.setRate();
      window.QueueDrawer?.refreshNext?.();
    } catch {}
    const button = document.getElementById('playbackRate');
    if (button) {
      button.textContent = label(rate);
      button.setAttribute('aria-pressed', String(rate !== 1));
    }
    if (announce && rate !== 1) toast(`播放倍速 ${label(rate)}`);
  }

  const live=()=>!!state.tracks[state.current]?.live;
  function sync(){
    const button=document.getElementById('playbackRate');
    if(!button)return;
    button.disabled=live();
    button.title=live()?'电台按直播速度播放':'选择倍速 · Shift + 单击循环切换';
    apply(live()?1:RATES[index],false);
  }
  function cycle() {
    if(live())return;
    index = (index + 1) % RATES.length;
    const rate = RATES[index];
    localStorage.setItem(KEY, String(rate));
    apply(rate);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('playbackRate');
    if (!button) return;
    const saved = Number(localStorage.getItem(KEY));
    index = Math.max(0, RATES.indexOf(Number.isFinite(saved) && RATES.includes(saved) ? saved : 1));
    sync();
    audio.addEventListener('loadedmetadata',sync);
    const menu=document.createElement('section');
    menu.id='speedChoices';menu.popover='auto';menu.className='workflow-popover';
    menu.setAttribute('role','dialog');menu.setAttribute('aria-label','播放速度');
    const header=document.createElement('header');header.textContent='播放速度';
    const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','收起倍速');
    const dismiss=()=>{menu.hidePopover();button.focus({preventScroll:true})};
    close.onclick=dismiss;header.append(close);menu.append(header);document.body.append(menu);
    button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls',menu.id);
    button.setAttribute('aria-expanded','false');
    const opts=[...RATES].sort((a,b)=>a-b).map(rate=>{
      const pick=document.createElement('button');pick.type='button';pick.textContent=rate===1?'原速':label(rate);
      pick.dataset.rate=String(rate);
      pick.onclick=()=>{if(!live()){index=RATES.indexOf(rate);localStorage.setItem(KEY,String(rate));apply(rate)}dismiss()};
      menu.append(pick);return pick;
    });
    const note=document.createElement('small');note.textContent='变速保持音调，原速可恢复本地无缝';menu.append(note);
    function place(){
      if(!menu.matches(':popover-open'))return;
      const r=button.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
      menu.style.left=Math.max(10,Math.min(innerWidth-w-10,r.right-w+22))+'px';
      const top=button.closest('.transport')?.getBoundingClientRect().top||r.top;
      menu.style.top=Math.max(10,Math.min(innerHeight-h-10,top-h-12))+'px';
    }
    menu.ontoggle=()=>button.setAttribute('aria-expanded',String(menu.matches(':popover-open')));
    menu.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismiss();return}
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      opts[(opts.indexOf(document.activeElement)+(e.key==='ArrowLeft'?4:1))%5].focus();
    };
    window.addEventListener('resize',place);
    button.addEventListener('click',e=>{
      if(live())return;
      if(e.shiftKey){cycle();return}
      if(menu.matches(':popover-open')){dismiss();return}
      SurfaceSystem.dismissPopovers();
      for(const b of opts)b.setAttribute('aria-pressed',String(+b.dataset.rate===RATES[index]));
      menu.showPopover({source:button});place();
      opts.find(b=>+b.dataset.rate===RATES[index]).focus({preventScroll:true});
    });
  });

  window.PlaybackRate = { cycle, sync, inspect: () => ({ rate: Number(audio.playbackRate) || 1 }) };
})();
