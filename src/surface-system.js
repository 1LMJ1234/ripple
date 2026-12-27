/* Event-driven optical accents: no idle animation loop or layout polling. */
(() => {
  'use strict';
  const modalSurfaces=[
    '#streamLoading.show','#shortcutOverlay.show','#commandCenter.show',
    '#trackDetailOverlay.show','#queueDrawer.open','#effectPanel.open'
  ];
  function install(){
    let pending=null,target=null,point=null,press=null,reflected=null,dismissing=false;
    let illuminated=null,lightTarget=null,lightingKey='',lightingRig=null,released=null;
    const glint=document.createElement('control-glint');
    const film=document.createElement('control-film');
    let rebound=null,filmShift='',fadeTimer=0;
    glint.append(film);
    glint.className='control-glint';
    glint.setAttribute('aria-hidden','true');
    // Controls such as mute replace their text node when their action commits.
    // Keep the same animated surface through that update and only watch its host.
    function keepFilm(){
      // A reused contact layer must never carry a previous button's text.
      if(glint.firstChild!==film||glint.childNodes.length!==1)glint.replaceChildren(film);
      if(glint.hidden)glint.hidden=false;
    }
    const labelUpdates=new MutationObserver(()=>{
      keepFilm();
      if(isControl(illuminated)&&glint.parentElement!==illuminated&&
        (glint.dataset.state==='press'||glint.dataset.state==='hover'||rebound?.playState==='running')&&!quiet()){
        illuminated.append(glint);
      }
    });
    const controls='button:not([disabled],[aria-disabled="true"],[data-window="close"],[data-window="minimize"],.track-row,.queue-row-play,.queue-poster,.browse-poster,.sleeve),summary,.local-playlist-card[role="button"]';
    const popups='dialog,#settingsGroup,#quickSettings,#nightMenu,.workflow-popover,.transport-popover,.library-sort-menu,.browse-menu-popover,#libraryDiscovery,#studioMenu[data-kind="spaces"]';
    const forcedColors=matchMedia('(forced-colors: active)');
    const quiet=()=>document.hidden||forcedColors.matches||!motionAllowed()||document.body.classList.contains('app-booting');
    const isControl=node=>node?.isConnected&&node.matches(controls)&&!node.matches(':disabled')&&!node.closest('[inert],[aria-disabled="true"]');
    function controlAt(target){
      const node=target?.closest?.(controls);
      return isControl(node)?node:null;
    }
    // Keep changing room light inside the painted surfaces. A root-level
    // variable change invalidates the whole song list and inactive editor.
    const planes=[
      '.titlebar','#mainNavigation','#playerView','#miniPlayer','#playerTuning',
      '#effectPanel','#queueDrawer','#musicFinder','#studioMenu','#settingsGroup',
      '#quickSettings','#nightMenu','.transport-popover','.workflow-popover',
      '#trackDetailOverlay','.matching-dialog','.stream-loading-card','.tool-sheet',
      '.room-submenu-body','#commandCenter','dialog'
    ].join(',');
    const properties=['--room-key','--room-bounce','--room-light-x','--room-light-y',
      '--room-light-angle','--room-light-spread','--room-shadow-x','--room-shadow-y'];
    const lit=new WeakMap();
    function illuminate(host,rig){
      if(lit.get(host)===rig)return;
      if(!rig){
        if(!lit.has(host))return;
        for(const name of properties)host.style.removeProperty(name);
        host.removeAttribute('data-room-lit');
        lit.delete(host);
        return;
      }
      const values=[rig.key,rig.bounce,`${rig.x*100}%`,`${rig.y*100}%`,
        `${rig.angle}deg`,`${Math.round(rig.spread*124)}%`,
        `${rig.shadowOffset[0]}px`,`${rig.shadowOffset[1]}px`];
      host.toggleAttribute('data-room-lit',true);
      for(let i=0;i<properties.length;i++)host.style.setProperty(properties[i],values[i]);
      lit.set(host,rig);
    }
    // Native overlays receive the current rig just before painting. Avoid
    // invalidating every closed dialog and menu during a scene change.
    function lightPlane(node,rig,opening=false){
      if(!opening&&node.matches('dialog:not([open]),[popover]:not(:popover-open)'))return;
      const owner=node.parentElement?.closest('[data-room-lit]');
      illuminate(node,owner?null:rig);
    }
    function lightPlanes(rig){
      if(!rig){
        for(const node of document.querySelectorAll('[data-room-lit]'))illuminate(node,null);
        return;
      }
      // A nested popup normally inherits the light of its parent. The
      // same popup may also be detached into a separate settings surface.
      for(const node of document.querySelectorAll(planes))lightPlane(node,rig);
    }
    function syncLighting(){
      const {view,singleMode,scene,studioStage,playbackView}=document.body.dataset;
      let rig,id;
      if(view==='player'){
        if(playbackView==='collage'){id='collage';rig=SceneMaterials.stageRig(id);}
        else if(singleMode==='stage'){
          id=studioStage;
          rig=SceneMaterials.stageRig(id,StageCatalog.find(id)?.group);
        } else if(singleMode==='vinyl'||singleMode==='lyrics'){
          id=singleMode==='vinyl'?'vinyl':'reading';rig=SceneMaterials.stageRig(id);
        } else {id=scene;rig=SceneMaterials.rig(id);}
      }
      const next=rig?id:'workspace';
      if(next===lightingKey&&rig===lightingRig)return;
      lightingKey=next;
      lightingRig=rig;
      lightPlanes(rig);
      document.body.dataset.roomLighting=lightingKey;
    }
    function detachAfterFade(){
      if(!illuminated||fadeTimer)return;
      // The host may immediately be pressed again. Never remove a new contact
      // when a prior fade finishes or a button updates its own textContent.
      fadeTimer=setTimeout(()=>{
        fadeTimer=0;
        if(!glint.dataset.state||(glint.dataset.state==='release'&&!rebound))clearGlint(true);
      },Math.max(180,Math.round(195*motionStyleScale())));
    }
    function clearGlint(detach=false){
      if(rebound){
        rebound.onfinish=null;
        rebound.cancel();rebound=null;
      }
      if(glint.dataset.state)delete glint.dataset.state;
      if(!detach){detachAfterFade();return;}
      clearTimeout(fadeTimer);fadeTimer=0;
      labelUpdates.disconnect();
      glint.remove();
      illuminated?.removeAttribute('data-light-anchor');
      illuminated=null;
    }
    function shine(node,x,y,phase){
      if(!isControl(node)||quiet()){clearGlint(true);return false;}
      // Read dimensions before mutating the light or its host. Use local
      // dimensions for translation even if a parent transition scales the key.
      const box=node.getBoundingClientRect();
      if(box.width<=0||box.height<=0){clearGlint(true);return false;}
      const w=node.clientWidth||box.width,h=node.clientHeight||box.height;
      clearTimeout(fadeTimer);fadeTimer=0;
      if(node!==illuminated||glint.parentElement!==node){
        const stationary=getComputedStyle(node).position==='static';
        clearGlint(true);
        node.dataset.lightAnchor=stationary?'static':'';
        keepFilm();node.append(glint);illuminated=node;
        labelUpdates.observe(node,{childList:true});
        labelUpdates.observe(glint,{childList:true});
      }
      const fraction=(value,size)=>Math.max(0,Math.min(1,value/size));
      const localX=fraction(x-box.left,box.width),localY=fraction(y-box.top,box.height);
      const rimX=Math.round(localX*100)+'%',rimY=Math.round(localY*100)+'%';
      if(glint.style.getPropertyValue('--contact-x')!==rimX)glint.style.setProperty('--contact-x',rimX);
      if(glint.style.getPropertyValue('--contact-y')!==rimY)glint.style.setProperty('--contact-y',rimY);
      const shift=`${((localX-.5)*w).toFixed(1)}px ${((localY-.5)*h).toFixed(1)}px`;
      if(filmShift!==shift){filmShift=shift;film.style.translate=shift;}
      if(glint.dataset.state!==phase)glint.dataset.state=phase;
      return true;
    }
    function lift(node,x,y,hover,direction){
      const before=illuminated===node&&glint.parentElement===node?getComputedStyle(film):null;
      const start={transform:before?.transform||'none',opacity:Number(before?.opacity||0)};
      if(!shine(node,x,y,hover?'hover':'release'))return;
      rebound?.cancel();
      const finish=document.body.dataset.material;
      const liquid=finish==='liquid',matte=finish==='default';
      // Release stays in the film's local coordinates. The host, text and
      // hit area never animate with it, including under a held Space key.
      const motion=film.animate([
        {...start,easing:'cubic-bezier(.18,.64,.28,1)'},
        {transform:liquid?'scale(1.12,1.07)':matte?'scale(1)':'scale(1.06,1.04)',
          opacity:'var(--contact-release-opacity)',offset:.32,easing:'cubic-bezier(.19,.72,.24,1)'},
        {transform:'scale(1)',opacity:hover?'var(--contact-hover-opacity)':0}
      ],{duration:Math.round((liquid?226:matte?142:190)*motionStyleScale())});
      rebound=motion;
      motion.onfinish=()=>{
        if(rebound!==motion)return;
        rebound=null;
        if(!hover&&glint.dataset.state==='release')clearGlint(true);
      };
      ParticleMotes.interact(node,x,y,direction);
    }
    function markPress(inside){
      const next=inside?'inside':'outside';
      if(press.node.dataset.surfacePress!==next)press.node.dataset.surfacePress=next;
    }
    function release(event){
      if(!press||(event&&press.id!==event.pointerId))return;
      const {node,id,direction}=press;press=null;
      delete node.dataset.surfacePress;
      cancelPointerFrame();
      released=null;
      const accepted=!quiet()&&event?.type==='pointerup'&&controlAt(document.elementFromPoint(event.clientX,event.clientY))===node;
      if(accepted){
        const hover=event.pointerType==='mouse'||event.pointerType==='pen';
        released={node,id,hover,direction};
        shine(node,event.clientX,event.clientY,hover?'hover':'release');
        // A touch gesture can end without generating a click.
        if(!hover)detachAfterFade();
      }
      else clearGlint();
    }
    document.addEventListener('ripple:view-changed',({detail:{view,previousKey}})=>{
      if(view!==previousKey)reset();
    });
    const route=['data-view','data-single-mode','data-playback-view'];
    new MutationObserver(records=>{
      const moved=records.some(record=>route.includes(record.attributeName));
      syncLighting();
      if(quiet()||moved||(illuminated&&!isControl(illuminated)))reset();
    }).observe(document.body,{attributes:true,attributeFilter:[...route,'data-scene','data-studio-stage','class']});
    syncLighting();
    // Menus created after startup join the active light without polling.
    new MutationObserver(changes=>{
      for(const change of changes)for(const el of change.addedNodes){
        if(el.nodeType===1&&el.matches(planes))lightPlane(el,lightingRig);
      }
    }).observe(document.body,{childList:true});
    const surfaces='dialog:modal,#playerTuning,#quickSettings,#settingsGroup,#musicFinder,#nightMenu,.transport-popover,.workflow-popover,.library-sort-menu,.tool-sheet,.titlebar-tools,.sidebar,.effect-panel,.queue-drawer,.transport,.mini-player,.performance-footer,.narrative-toolbar,.library-explorer,.library-card,.room-views,[data-optical-popup]:popover-open,.room-submenu-body';
    function cancelPointerFrame(){pending?.();pending=null;}
    function stopReflection(detach=false){
      cancelPointerFrame();target=null;
      reflected?.classList.remove('liquid-engaged');reflected=null;
      lightTarget=null;clearGlint(detach===true);
    }
    document.addEventListener('pointerdown',event=>{
      if(event.button!==0||!event.isPrimary)return;
      released=null;
      const node=controlAt(event.target);
      if(!node||quiet())return;
      release();
      cancelPointerFrame();
      rebound?.cancel();rebound=null;
      const {clientX:x,clientY:y,pointerId:id}=event;
      press={node,id,startX:x,startY:y,direction:null};
      markPress(true);
      shine(node,x,y,'press');
    },{capture:true,passive:true});
    document.addEventListener('pointermove',event=>{
      if(press&&press.id!==event.pointerId)return;
      // An outside pointer can return after a release beyond the window.
      if(press&&!event.buttons)release();
      if(press?.id===event.pointerId){
        const dx=event.clientX-press.startX,dy=event.clientY-press.startY,distance=Math.hypot(dx,dy);
        if(distance>=4)press.direction={x:dx/distance,y:dy/distance};
      }
      if(quiet()||document.body.classList.contains('window-resizing')){
        if(target||reflected||illuminated||press)reset();
        return;
      }
      if(event.pointerType==='touch'&&!press)return;
      const hit=press?document.elementFromPoint(event.clientX,event.clientY):event.target;
      const node=document.body.matches('.mat-liquid')&&event.pointerType!=='touch'?hit?.closest?.(surfaces):null;
      const inside=controlAt(hit);
      const contact=press&&inside!==press.node?null:inside;
      if(press)markPress(contact===press.node);
      if(!node&&!contact){if(target||reflected||illuminated)stopReflection();return;}
      target=node;lightTarget=contact;point={x:event.clientX,y:event.clientY};
      if(pending)return;
      pending=UiMotion.requestFrame(()=>{
        pending=null;
        if(quiet()){stopReflection(true);return;}
        if(lightTarget)shine(lightTarget,point.x,point.y,lightTarget===press?.node?'press':'hover');
        else clearGlint();
        if(target?.isConnected){
          const r=target.getBoundingClientRect();
          const step=target.matches('.transport,.mini-player,.room-views')?1:3;
          const x=Math.round((point.x-r.x)/step)*step+'px',y=Math.round((point.y-r.y)/step)*step+'px';
          if(target.style.getPropertyValue('--glass-light-x')!==x)target.style.setProperty('--glass-light-x',x);
          if(target.style.getPropertyValue('--glass-light-y')!==y)target.style.setProperty('--glass-light-y',y);
        }
        if(reflected!==target){
          reflected?.classList.remove('liquid-engaged');
          reflected=target;reflected?.classList.add('liquid-engaged');
        }
      });
    },{passive:true});
    window.addEventListener('pointerup',release,{capture:true,passive:true});
    window.addEventListener('pointercancel',release,{capture:true,passive:true});
    document.addEventListener('lostpointercapture',release,{capture:true,passive:true});
    window.addEventListener('blur',()=>reset());
    document.addEventListener('keydown',event=>{
      if(![' ','Enter'].includes(event.key)||event.repeat||event.isComposing||press||quiet()||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
      const node=controlAt(event.target);
      if(!node||node!==event.target)return;
      stopReflection(true);
      const box=node.getBoundingClientRect();
      press={node,id:'keyboard',key:event.key,direction:null};
      markPress(true);
      shine(node,box.left+box.width/2,box.top+box.height/2,'press');
    });
    document.addEventListener('keyup',event=>{if(press?.id==='keyboard'&&event.key===press.key)release();},true);
    document.addEventListener('focusout',event=>{if(press?.id==='keyboard'&&press.node===event.target)release();},true);
    document.addEventListener('click',event=>{
      const node=controlAt(event.target);
      if(!node||!event.isTrusted||quiet())return;
      if(event.detail!==0){
        const gesture=released;released=null;
        if(gesture?.node===node&&gesture.id===event.pointerId)lift(node,event.clientX,event.clientY,gesture.hover,gesture.direction);
        return;
      }
      if(press?.id==='keyboard')release();
      const rect=node.getBoundingClientRect();
      if(rect.width>0&&rect.height>0)lift(node,rect.x+rect.width/2,rect.y+rect.height/2,false,null);
    },true);
    // Publish changes to the three affected surfaces only. Looking for a
    // descendant popover on the body invalidated the entire player during
    // every unrelated lyric or artwork insertion.
    const bar=document.querySelector('#playerView .transport');
    const nested='#quickSettings:popover-open,#abMenu:popover-open,#sleepMenu:popover-open,#noiseMenu:popover-open,#speedChoices:popover-open';
    // Speed and EQ close competing popovers before showing their own.
    // Keep their overflow parent mounted only during that launch click.
    let launch,returnRow;
    // An auto popover may close on pointerup, before More receives the
    // click. Remember its owner so the click returns to the visible row
    // instead of closing the still-mounted parent as well.
    const nestedRow=()=>document.querySelector('#transportPalette:popover-open [aria-expanded=true]');
    bar?.addEventListener('pointerdown',event=>{
      returnRow=event.button===0&&event.target.closest('#transportMore')&&document.querySelector(nested)
        ?{id:event.pointerId,button:nestedRow()}:null;
    },true);
    bar?.addEventListener('click',event=>{
      launch=event.target.closest('#transportPalette :is(#playbackRate,#transportFx)')?event:null;
      const row=returnRow?.id===event.pointerId?returnRow?.button:null;
      returnRow=null;
      if(!event.target.closest('#transportMore'))return;
      const child=document.querySelector(nested);
      const owner=row||(child&&nestedRow());
      if(!owner?.closest('#transportPalette:popover-open'))return;
      event.stopPropagation();
      if(child?.popover==='manual')window.UiTransportMenus.dismiss(false);
      else child?.hidePopover();
      owner.focus({preventScroll:true});
    },true);
    function markLayers(){
      const occupied=!!document.querySelector('dialog:modal,.stream-loading.show,[popover]:popover-open:not(#moteLayer,#windowExitSurface)');
      bar?.toggleAttribute('data-behind-tool',occupied);
      document.getElementById('transportPalette')?.toggleAttribute('data-behind-tool',!!document.querySelector(nested));
      document.getElementById('mainNavigation')?.toggleAttribute('data-behind-tool',!!document.querySelector('#nightMenu:popover-open'));
    }
    // While the overflow palette is suspended the lyrics are still in its
    // displaced column. Reserve the new tool's actual footprint before the
    // parent gap vanishes, without sending a synthetic resize to the stage.
    function speedSpace(){
      const speed=document.querySelector('#speedChoices.transport-popover:popover-open');
      const gap=speed&&speed.offsetLeft>=255?innerWidth-speed.offsetLeft+12:0;
      for(const item of document.querySelectorAll('#playerView :is(#coverWrap,.track-copy)')){
        if(gap)item.style.setProperty('--speed-inset',gap+'px');
        else item.style.removeProperty('--speed-inset');
      }
    }
    // The same speed button moves between the row and More. A resize can
    // move it after playback-rate.js has measured the old position.
    const rate=document.getElementById('playbackRate');
    const speedAnchor=new ResizeObserver(()=>{
      const speed=document.querySelector('#speedChoices:popover-open');
      if(!speed)return;
      const parent=rate.closest('#transportPalette');
      if(parent&&!parent.matches(':popover-open')){
        speed.hidePopover();
        document.getElementById('transportMore').focus({preventScroll:true});
      }else if(!parent&&speed.classList.contains('transport-popover')){
        speed.classList.remove('transport-popover');
        document.querySelector('#transportPalette:popover-open')?.hidePopover();
        const right=rate.getBoundingClientRect().right;
        speed.style.left=Math.max(10,Math.min(innerWidth-10,right+22)-speed.offsetWidth)+'px';
        speedSpace();
      }
    });
    const stream=document.getElementById('streamLoading');
    if(stream)new MutationObserver(markLayers).observe(stream,{attributes:true,attributeFilter:['class']});
    document.addEventListener('toggle',event=>{
      if(event.target.matches?.('dialog,[popover]:not(#moteLayer,#windowExitSurface)'))markLayers();
      if(event.target.id==='speedChoices'){
        speedSpace();
        if(event.newState==='open'){
          window.addEventListener('resize',speedSpace);
          speedAnchor.observe(rate);
        }else{
          speedAnchor.disconnect();
          window.removeEventListener('resize',speedSpace);
        }
      }
    },true);
    document.addEventListener('beforetoggle',event=>{
      const node=event.target;
      if(node.id==='speedChoices'&&event.newState==='open'){
        node.classList.toggle('transport-popover',!!document.querySelector('#transportPalette:popover-open #playbackRate'));
      }
      if(event.newState==='open'&&node.matches?.(planes))lightPlane(node,lightingRig,true);
      if(node.matches?.('dialog,[popover]:not(#moteLayer,#windowExitSurface)'))queueMicrotask(markLayers);
      if(dismissing||!node.matches?.(popups))return;
      if(event.newState==='open'){
        node.dataset.opticalPopup='';
        if(node.localName==='dialog'&&!node.hasAttribute('data-in-workspace')){
          const root=event.source||document.activeElement;
          const rect=root?.getBoundingClientRect?.();
          const edge=typeof state!=='undefined'&&state.motionStyle==='calm'?5:16;
          const dx=rect?.width?(rect.left+rect.width/2)/innerWidth-.5:0;
          const dy=rect?.height?(rect.top+rect.height/2)/innerHeight-.5:.32;
          node.style.setProperty('--sheet-start',Math.round(dx*edge*2)+'px '+Math.round(dy*edge*2)+'px');
        }else if(node.localName==='dialog')node.style.removeProperty('--sheet-start');
        if(!quiet())requestAnimationFrame(()=>{
          if(!quiet()&&node.matches(':popover-open,dialog:modal')){
            const rect=node.getBoundingClientRect();
            const [x,y]=getComputedStyle(node).transformOrigin.split(' ').map(parseFloat);
            ParticleMotes.openSurface(node,{x:rect.x+x,y:rect.y+y});
          }
        });
        return;
      }
      if(quiet()||!node.matches(':popover-open,dialog:modal'))return;
      const rect=node.getBoundingClientRect(),[x,y]=getComputedStyle(node).transformOrigin.split(' ').map(parseFloat);
      ParticleMotes.dismiss(rect,{x:rect.x+x,y:rect.y+y});
    },true);
    document.addEventListener('change',event=>{
      const node=event.target;
      if(!event.isTrusted||quiet()||node.disabled||!node.matches?.('select,input[type="checkbox"],input[type="radio"]'))return;
      const rect=node.getBoundingClientRect();
      if(rect.width>0&&rect.height>0)ParticleMotes.interact(node,rect.x+rect.width/2,rect.y+rect.height/2,null,'selection');
    },true);
    function reset(){release();released=null;stopReflection(true);}
    document.documentElement.addEventListener('pointerleave',()=>{
      if(press?.id==='keyboard')return;
      if(press)markPress(false);
      stopReflection();
    },{passive:true});
    window.addEventListener('ripple:appearance',reset);
    let finish=document.body.dataset.material;
    window.addEventListener('ripple:material',()=>{
      // Strength updates can arrive on every pointermove of a single drag.
      if(finish===document.body.dataset.material)return;
      finish=document.body.dataset.material;
      reset();
    });
    const settings=document.getElementById('effectPanel');
    if(settings){
      // Routes reuse the same dialog. A stationary pointer must not leave
      // a pressed film on a control when the next route replaces the body.
      new MutationObserver(()=>{
        if((illuminated&&!isControl(illuminated))||settings.contains(illuminated)||reflected===settings)reset();
      }).observe(settings,{attributes:true,attributeFilter:['data-settings-destination','data-directory','data-settings-layout']});
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{if(!motionAllowed())reset();});
    forcedColors.addEventListener('change',reset);
    window.SurfaceSystem={
      syncLighting,
      dismissPopovers(){
        dismissing=true;
        try{
          window.UiTransportMenus?.dismiss(false);
          window.UiWorkflow?.dismiss(false);
          window.LibraryOrder?.dismiss();
          if(document.querySelector('#studioMenu[data-kind="spaces"]:popover-open'))window.ListeningStudio?.closeMenu(true);
          for(const node of document.querySelectorAll('[popover]:popover-open:not(#moteLayer,#windowExitSurface)')){
            if(node.id==='transportPalette'&&launch?.eventPhase){launch=null;continue}
            const owner=node.closest('details[open]');
            if(owner)owner.open=false;
            node.hidePopover();
          }
        }finally{dismissing=false;}
      },
      activeModal(){
        for(const selector of modalSurfaces){
          const node=document.querySelector(selector);
          if(node)return node;
        }
      },
      inspect:()=>({pending:!!pending,pressed:!!press,lighting:lightingKey,
        contact:glint.dataset.state||null,material:document.body.classList.contains('mat-liquid')?'liquid':document.body.classList.contains('mat-frosted')?'frosted':'clear'})
    };
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();
