/* One timeline, two presentations. A projection has no local controls. */
(() => {
  'use strict';

  function create({projection, decorate, seek, refresh}){
    let panel, list, title, note, latest, prelude, size, drag, scroll, resizeFrame=0;
    let following=true, signature='', source, current, lastTrack, lastSeek, previousArrival;
    const avatars=new WeakMap();

    function stop(){
      scroll=null;
      cancelAnimationFrame(resizeFrame);resizeFrame=0;
      if(drag&&list?.hasPointerCapture(drag.id))list.releasePointerCapture(drag.id);
      drag=null;
    }
    function pause(){
      scroll=null;
      following=false;note.textContent='浏览消息';
      latest.hidden=false;
    }
    function reset(){
      stop();
      following=true;
      signature='';
      if(latest)latest.hidden=true;
    }
    function handleKey(e,quiet){
      if(!list?.contains(e.target)||e.isComposing||e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey)return false;
      const row=e.target.closest('.chat-message');
      if(row&&['Enter',' '].includes(e.key)){
        e.preventDefault();
        if(!e.repeat)seek(Number(row.dataset.line),row);
        return true;
      }
      const by={'ArrowUp':-56,'ArrowDown':56,'PageUp':-list.clientHeight*.8,'PageDown':list.clientHeight*.8};
      if(!Object.hasOwn(by,e.key)&&e.key!=='Home'&&e.key!=='End')return false;
      e.preventDefault();pause();
      const top=e.key==='Home'?0:e.key==='End'?list.scrollHeight:list.scrollTop+by[e.key];
      list.scrollTo({top,behavior:quiet?'instant':'smooth'});
      return true;
    }

    function installBrowsing(){
      list.tabIndex=0;
      list.setAttribute('aria-label','滚动浏览歌词消息');
      latest.addEventListener('click',()=>{
        reset();refresh();
        list.focus({preventScroll:true});
      });
      list.addEventListener('wheel',pause,{passive:true});
      list.addEventListener('pointerdown',e=>{
        if(e.button||!e.isPrimary)return;
        drag={id:e.pointerId,y:e.clientY,top:list.scrollTop,moved:false};
      });
      list.addEventListener('pointermove',e=>{
        if(drag?.id!==e.pointerId)return;
        if(e.pointerType==='mouse'&&!(e.buttons&1)){drag=null;return;}
        const dy=e.clientY-drag.y;
        if(!drag.moved&&Math.abs(dy)<=7)return;
        if(!drag.moved)pause();
        drag.moved=true;
        if(e.pointerType==='mouse'){
          if(!list.hasPointerCapture(drag.id))list.setPointerCapture(drag.id);
          list.scrollTop=drag.top-dy;
        }
      });
      list.addEventListener('click',e=>{
        if(drag?.moved){e.preventDefault();e.stopPropagation();return;}
        const row=e.target.closest('.chat-message');
        if(row&&!e.defaultPrevented)seek(Number(row.dataset.line),row);
      });
      const end=e=>{
        const d=drag;
        if(d&&d.id===e.pointerId)setTimeout(()=>{if(drag===d)drag=null;},0);
      };
      window.addEventListener('pointerup',end);
      window.addEventListener('pointercancel',end);
      window.addEventListener('blur',stop);
      return ()=>{
        window.removeEventListener('pointerup',end);
        window.removeEventListener('pointercancel',end);
        window.removeEventListener('blur',stop);
      };
    }

    let unbind;
    function mount(parent){
      panel=document.createElement('section');
      panel.id='chatStage';panel.hidden=true;panel.setAttribute('aria-label','聊天歌词舞台');
      panel.innerHTML='<header class="chat-header"><i aria-hidden="true"></i><strong></strong><small></small></header>'+
        '<div id="chatMessages" class="chat-stream"></div><p id="chatPrelude" class="chat-wait"></p>';
      parent.append(panel);
      const header=panel.querySelector('header');
      title=header.querySelector('strong');note=header.querySelector('small');
      list=panel.querySelector('.chat-stream');prelude=panel.querySelector('.chat-wait');
      list.addEventListener('scroll',edges,{passive:true});
      if(!projection){
        latest=document.createElement('button');latest.id='chatFollow';
        latest.type='button';latest.textContent='回到最新';latest.hidden=true;
        header.append(latest);unbind=installBrowsing();
      }
      // Fonts and viewport size can change while the song is paused.
      let measure=false;
      size=new ResizeObserver(entries=>{
        if(panel.hidden||!current)return;
        measure||=entries.some(entry=>entry.target===list);
        if(resizeFrame)return;
        // Refitting a bubble can change both observed border boxes. Defer
        // the writes so the observer never feeds its own delivery cycle.
        resizeFrame=requestAnimationFrame(()=>{
          resizeFrame=0;
          if(panel.hidden||!current||!list.clientHeight)return;
          if(measure){measure=false;fit();}
          if(following&&!scroll)list.scrollTop=list.scrollHeight;
          edges();
        });
      });
      size.observe(list);
    }
    function show(parent,active){
      if(!panel)mount(parent);
      if(!active){stop();signature='';}
      panel.hidden=!active;
    }
    function destroy(){
      stop();size?.disconnect();unbind?.();
      panel?.remove();panel=list=latest=current=source=null;
      unbind=null;reset();
    }

    function makeRow(){
      const row=document.createElement('div');
      row.innerHTML='<img alt="" draggable="false"><div><small></small><p dir="auto"></p><div class="chat-subtitle"></div><span></span></div>';
      if(!projection){row.setAttribute('role','button');row.tabIndex=0;}
      return row;
    }
    function fill(row,item,active,track,art,metadata){
      const {own,index,text,typing}=item;
      row.dataset.line=index;
      row.className='chat-message '+(own?'own':'peer')+(active?' current':'')+(typing?' typing':'');
      row.setAttribute('aria-current',String(active));
      const [avatar,body]=row.children;
      const [name,words,aside,status]=body.children;
      avatar.hidden=own;
      if(!own&&avatars.get(avatar)!==art){
        avatars.set(avatar,art);avatar.src=art;
      }
      const who=own?'我':track?.artist||'音乐';
      name.textContent=who;
      if(!projection)row.setAttribute('aria-label',who+' · '+(typing?'正在输入':text)+'，从这一句播放');
      if(!active||words.dataset.text!==text||words.dataset.typing!==String(typing)){
        words.dataset.text=text;words.dataset.typing=String(typing);
        words.textContent=text;
        delete words.dataset.effectStamp;
        if(typing){
          const caret=document.createElement('i');caret.className='typing-caret';
          caret.setAttribute('aria-label','正在输入');words.append(caret);
        }
      }
      aside.replaceChildren();
      if(metadata)for(const {role,text} of metadata){
        const line=document.createElement('span');
        line.dataset.role=role;line.dir='auto';line.textContent=text;
        aside.append(line);
      }
      status.textContent=typing?'正在输入…':own?'已发送':'已送达';
    }
    function fit(){
      if(!current||!list.clientHeight)return;
      current.style.removeProperty('--chat-fit');
      // Only shrink a line when even the active bubble by itself exceeds
      // the viewport. Never clip text or disable browsing at the lower limit.
      const height=list.clientHeight-28;
      if(height<=0||current.offsetHeight<=height)return;
      let lo=.45,hi=1;
      for(let pass=0;pass<5;pass++){
        const ratio=(lo+hi)/2;
        current.style.setProperty('--chat-fit',ratio);
        if(current.offsetHeight>height)hi=ratio;else lo=ratio;
      }
      current.style.setProperty('--chat-fit',lo);
    }
    function edges(){
      const gap=list.scrollHeight-list.clientHeight;
      list.toggleAttribute('data-before',list.scrollTop>3);
      list.toggleAttribute('data-after',gap-list.scrollTop>3);
    }
    function align(instant){
      if(!following)return;
      const to=Math.max(0,list.scrollHeight-list.clientHeight);
      if(instant||Math.abs(to-list.scrollTop)<=1){
        scroll=null;list.scrollTop=to;
      }else if(!scroll||Math.abs(scroll.to-to)>1){
        scroll={from:list.scrollTop,to,began:performance.now()};
      }
    }

    function frame({lines,index,time,track,revision,generation,seek:seekId,quiet,seeking,emptyText},
                   {motion,translation,companions,size:scale}){
      const instant=quiet||seeking||!motion;
      const messages=ListeningEngine.chat(lines,index,time,instant);
      const last=messages.at(-1),art=RecordArt.artwork(track||{});
      if(lastTrack!==generation){reset();lastTrack=generation;}
      const jumped=lastSeek!==seekId;lastSeek=seekId;
      // Compare cover identity separately. Never build a per-frame key
      // containing embedded image bytes or put those bytes in data attributes.
      const key=[revision,index,last?.text,last?.typing,track?.title,track?.artist,
        translation,companions,scale,instant,emptyText].join('\n');
      const changed=key!==signature||art!==source||jumped;
      if(changed){
        signature=key;source=art;previousArrival=null;
        title.textContent=track?.title||'与旋律对话';
        note.textContent=following?'跟随播放':'浏览消息';
        prelude.hidden=!!messages.length;
        if(!prelude.hidden)prelude.textContent=lines.length?'前奏里，等待第一条消息。':emptyText;
        const old=new Map([...list.children].map(row=>[Number(row.dataset.line),row]));
        if(current){
          size.unobserve(current);
          current.style.removeProperty('--chat-fit');
          current=null;
        }
        // Reuse visible bubbles in time order, including an overlapping
        // backwards seek (e.g. rows 5…10 becoming 3…8).
        messages.forEach((item,i)=>{
          const row=old.get(item.index)||makeRow();
          old.delete(item.index);
          const active=item===last;
          if(active)current=row;
          const meta=active&&item.delivered?
            LyricPresentation.companionRows(companions,lines[index],null,translation,true):null;
          fill(row,item,active,track,art,meta);
          if(row!==list.children[i])list.insertBefore(row,list.children[i]||null);
        });
        for(const row of old.values())row.remove();
        if(current)size.observe(current);
      }
      if(!current)return;
      if(previousArrival!==last.arrival){
        previousArrival=last.arrival;current.style.setProperty('--arrival',last.arrival);
      }
      if(last.delivered)decorate(current.querySelector('p'),lines[index],time,lines[index+1]);
      if(changed){fit();align(instant||jumped);}
      if(scroll){
        const ms=(window.UiMotion?.timing('artwork')??240)*motion;
        const t=instant?1:Math.min(1,(performance.now()-scroll.began)/Math.max(1,ms));
        list.scrollTop=scroll.from+(scroll.to-scroll.from)*(1-(1-t)**3);
        if(t>=1)scroll=null;
      }
    }
    return {show,frame,reset,stop,destroy,handleKey,invalidate(){signature='';},
      get following(){return following;},get scrolling(){return !!scroll;}};
  }
  window.ChatStage={create};
})();
