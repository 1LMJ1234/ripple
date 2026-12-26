/* Quick comparison in the normal playback view. The laboratory owns
 * audio, undo and persistence. This popover only requests a user choice. */
(()=>{
  'use strict';
  const C=SoundLabCore;
  function mount(){
    const trigger=document.querySelector('#dailyRoomToggle');
    const box=document.createElement('section');
    box.id='dailyRooms';box.popover='auto';box.setAttribute('aria-label','快选声场');
    box.setAttribute('role','dialog');
    box.innerHTML='<header><strong>声场</strong><span></span><button type="button" data-restore>还原</button></header>'+
      '<div role="group" aria-label="只切换声场">'+Object.entries(C.rooms).map(([key,v])=>
        '<button type="button" data-space-choice="'+key+'" aria-pressed="false">'+SoundStage.roomMark(key)+'<b>'+v.label+'</b><small>'+v.note.split(' · ').at(-1)+'</small></button>'
      ).join('')+'</div><footer><button type="button" data-space-choice="dry" aria-pressed="false">原声对照</button>'+
      '<button type="button" data-blind-entry>盲听</button><button type="button" data-more>更多</button>'+
      '<button type="button" data-apply-room disabled>应用</button></footer>';
    document.body.append(box);
    const choices=[...box.querySelectorAll('[data-space-choice]')],restore=box.querySelector('[data-restore]');
    const note=box.querySelector('header span'),more=box.querySelector('[data-more]');
    const stage=document.querySelector('#playerView .player-stage'),title=document.querySelector('#trackTitle');
    const visible=()=>box.matches(':popover-open');
    const apply=box.querySelector('[data-apply-room]');
    let saved='',preview='',latest=null,frame=0,tuning='';
    const style=new ResizeObserver(()=>{if(visible())place();});
    function place(){
      const a=trigger.getBoundingClientRect();
      if(a.width<1||a.height<1){box.hidePopover();return;}
      const copy=title.getBoundingClientRect();
      const compact=copy.top-a.bottom<211&&copy.right>a.right-360;
      box.dataset.compact=String(compact);
      const short = compact && copy.top - a.bottom < 145;
      box.dataset.short=String(short);
      const width = short ? 424 : 360;
      const anchor = short ? {top:a.top,bottom:a.bottom,left:a.left,right:Math.min(innerWidth-16,a.right+105)} : a;
      SurfaceGeometry.place(box,anchor,{width,edge:16,ceiling:61,gap:9});
      if(!frame&&SurfaceGeometry.anchorMoving(trigger))frame=requestAnimationFrame(()=>{frame=0;if(visible())place();});
    }
    function paint(){
      const selected=preview||saved;
      for(const button of choices)button.setAttribute('aria-pressed',String(selected===button.dataset.spaceChoice));
      apply.disabled=restore.disabled=!preview;
      apply.textContent=preview==='dry'?'关闭环绕':'应用';
      const output=SoundLab.inspect().actualOutputLabel;
      note.textContent=latest.mono?'单声道聆听中':output+' · '+tuning+(preview?' · 试听':'');
      note.title='实际输出 · '+output+'，调音设备 · '+tuning;
      trigger.dataset.space=selected;
      document.querySelector('#dailySound').dataset.space=selected;
    }
    function cancel(){
      if(!preview)return;
      preview='';
      SoundLab.cancelRoom();
      paint();
    }
    function sync(p,active,device){
      if(latest!==p)preview='';
      latest=p;tuning=device;
      saved=active?C.roomFor(p):'';
      for(const button of choices){
        button.disabled=p.mono;
        button.title=C.rooms[button.dataset.spaceChoice]?.note||'临时关闭空间处理，保留均衡器和音色';
      }
      paint();
      trigger.title='快选声场 · '+(p.mono?'单声道聆听中':C.rooms[saved]?.label||(active?'自定义':'保留当前音色'));
      trigger.setAttribute('aria-label',trigger.title);
    }
    for(const button of choices)button.onclick=()=>{
      const id=button.dataset.spaceChoice;
      if(button.getAttribute('aria-pressed')==='true')return;
      if(id===saved){cancel();return;}
      ensureAudioAnalysis();
      if(SoundLab.previewRoom(id)){preview=id;paint();}
    };
    restore.onclick=()=>{
      cancel();
      (choices.find(b=>b.getAttribute('aria-pressed')==='true')||choices[0]).focus({preventScroll:true});
    };
    apply.onclick=()=>{
      if(!preview)return;
      preview='';
      SoundLab.applyRoom();
      box.hidePopover();
      trigger.focus({preventScroll:true});
    };
    const enter=destination=>{
      box.hidePopover();
      UiLayout.openDestination(destination,{origin:trigger});
    };
    more.onclick=()=>enter('audio:#soundFieldPage');
    box.querySelector('[data-blind-entry]').onclick=()=>enter('audio:#blindOpen');
    box.addEventListener('beforetoggle',event=>{if(event.newState==='closed')cancel();});
    box.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.key==='Escape'||event.altKey&&event.key==='ArrowLeft'){
        event.preventDefault();box.hidePopover();trigger.focus({preventScroll:true});return;
      }
      if(event.key==='Tab'){trapOverlayFocus(event,box);return;}
      const n=choices.indexOf(event.target);
      if(n===-1||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
      event.preventDefault();
      const i=event.key==='Home'?0:event.key==='End'?choices.length-1:(n+choices.length+(event.key==='ArrowRight'?1:-1))%choices.length;
      choices[i].focus({preventScroll:true});
    });
    box.addEventListener('toggle',()=>{
      const shown=visible();
      trigger.setAttribute('aria-expanded',String(shown));
      if(shown){
        paint();
        for(const token of ['--daily-key','--daily-foil'])box.style.setProperty(token,stage.style.getPropertyValue(token));
        place();
        if(!visible())return;
        style.observe(trigger);
        style.observe(title);
        window.addEventListener('resize',place);
        const target=latest.mono?more:(choices.find(b=>b.getAttribute('aria-pressed')==='true')||choices[0]);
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
