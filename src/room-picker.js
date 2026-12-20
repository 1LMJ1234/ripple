/* Quick comparison in the normal playback view. The laboratory owns
 * audio, undo and persistence. This popover only requests a user choice. */
(()=>{
  'use strict';
  const C=SoundLabCore;
  function mount({choose,set,open}){
    const trigger=document.querySelector('#dailyRoomToggle');
    const box=document.createElement('section');
    box.id='dailyRooms';box.popover='auto';box.setAttribute('aria-label','快选声场');
    box.innerHTML='<header><strong>声场</strong><span></span><button type="button" data-restore>还原</button></header>'+
      '<div role="group" aria-label="只切换声场">'+Object.entries(C.rooms).map(([key,v])=>
        '<button type="button" data-space-choice="'+key+'" aria-pressed="false">'+SoundStage.roomMark(key)+'<b>'+v.label+'</b><small>'+v.note.split(' · ').at(-1)+'</small></button>'
      ).join('')+'</div><button type="button" data-more hidden>前往声音实验室</button>';
    document.body.append(box);
    const choices=[...box.querySelectorAll('[data-space-choice]')],restore=box.querySelector('[data-restore]');
    const note=box.querySelector('header span'),more=box.querySelector('[data-more]');
    const stage=document.querySelector('#playerView .player-stage'),title=document.querySelector('#trackTitle');
    const visible=()=>box.matches(':popover-open');
    let original=null,latest=null,own=false,frame=0,painted='';
    const style=new ResizeObserver(()=>{if(visible())place();});
    function place(){
      const a=trigger.getBoundingClientRect();
      if(a.width<1||a.height<1){box.hidePopover();return;}
      const copy=title.getBoundingClientRect();
      const compact=copy.top-a.bottom<164&&copy.right>a.right-324;
      box.dataset.compact=String(compact&&more.hidden);
      SurfaceGeometry.place(box,a,{width:324,edge:16,ceiling:61,gap:9});
      if(!frame&&SurfaceGeometry.anchorMoving(trigger))frame=requestAnimationFrame(()=>{frame=0;if(visible())place();});
    }
    function reset(){original=null;if(!restore.disabled)restore.disabled=true;}
    function sync(p,active,device){
      // Keep an immutable snapshot only for this visit. A track recall,
      // device change or independent lab edit cancels the restore.
      if(!own&&latest!==p)reset();
      latest=p;
      const selected=active?C.roomFor(p):'';
      const key=[selected,p.mono,device].join('|');
      if(key===painted)return;
      painted=key;
      trigger.dataset.space=selected;
      document.querySelector('#dailySound').dataset.space=selected;
      for(const button of choices){
        button.disabled=p.mono;
        button.title=C.rooms[button.dataset.spaceChoice].note;
        button.setAttribute('aria-pressed',String(selected===button.dataset.spaceChoice));
      }
      more.hidden=!p.mono;
      note.textContent=p.mono?'单声道聆听中':device+' · 保留音色';
      trigger.title='快选声场 · '+(p.mono?'单声道聆听中':C.rooms[selected]?.label||(active?'自定义':'保留当前音色'));
      trigger.setAttribute('aria-label',trigger.title);
    }
    for(const button of choices)button.onclick=()=>{
      const id=button.dataset.spaceChoice;
      if(button.getAttribute('aria-pressed')==='true')return;
      if(!original)original=latest;
      own=true;
      try{ensureAudioAnalysis();choose(id);restore.disabled=!original;}finally{own=false;}
    };
    restore.onclick=()=>{
      if(!original)return;
      const saved=original;reset();set(saved);
      (choices.find(b=>b.getAttribute('aria-pressed')==='true')||choices[0]).focus({preventScroll:true});
    };
    more.onclick=()=>{box.hidePopover();trigger.focus({preventScroll:true});void open();};
    box.addEventListener('keydown',event=>{
      const n=choices.indexOf(event.target);
      if(n===-1||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
      event.preventDefault();
      const i=event.key==='Home'?0:event.key==='End'?choices.length-1:(n+choices.length+(event.key==='ArrowRight'?1:-1))%choices.length;
      choices[i].focus({preventScroll:true});
    });
    box.addEventListener('toggle',()=>{
      const shown=visible();
      trigger.setAttribute('aria-expanded',String(shown));
      reset();
      if(shown){
        for(const token of ['--daily-key','--daily-foil'])box.style.setProperty(token,stage.style.getPropertyValue(token));
        place();
        if(!visible())return;
        style.observe(trigger);
        style.observe(title);
        window.addEventListener('resize',place);
        const target=more.hidden?(choices.find(b=>b.getAttribute('aria-pressed')==='true')||choices[0]):more;
        target.focus({preventScroll:true});
      }else{
        style.disconnect();window.removeEventListener('resize',place);
        cancelAnimationFrame(frame);frame=0;
      }
    });
    return {sync,dismiss(){if(visible())box.hidePopover();}};
  }
  window.RoomPicker={mount};
})();
