/* Event-driven optical accents: no idle animation loop or layout polling. */
(() => {
  'use strict';
  const modalSurfaces=[
    '#streamLoading.show','#lyricEditorOverlay:not([hidden])','#commandCenter.show',
    '#trackDetailOverlay.show','#shortcutOverlay.show','#queueDrawer.open','#effectPanel.open'
  ];
  function install(){
    let pending=null,menuPending=null,target=null,point=null,press=null,reflected=null,dismissing=false;
    let illuminated=null,lightTarget=null,lightingKey='',lightingRig=null,released=null;
    const glint=document.createElement('control-glint');
    const film=document.createElement('control-film');
    let rebound=null,filmShift='';
    glint.append(film);
    glint.className='control-glint';
    glint.setAttribute('aria-hidden','true');
    // Controls such as mute replace their text node when their action commits.
    // Keep the same animated surface through that update and only watch its host.
    const labelUpdates=new MutationObserver(()=>{
      if(isControl(illuminated)&&glint.parentElement!==illuminated&&
        (glint.dataset.state==='press'||glint.dataset.state==='hover'||rebound?.playState==='running')&&!quiet()){
        illuminated.append(glint);
      }
    });
    const controls='button:not([disabled],[aria-disabled="true"],[data-window="close"],[data-window="minimize"],.track-row,.queue-row-play,.queue-poster,.browse-poster,.sleeve),summary';
    const popups='.workflow-popover,.transport-popover,.library-sort-menu,.browse-menu-popover,.optical-menu,.settings-jump-nav,#libraryDiscovery,#studioMenu[data-kind="spaces"]';
    const forcedColors=matchMedia('(forced-colors: active)');
    const quiet=()=>document.hidden||forcedColors.matches||!motionAllowed()||document.body.classList.contains('app-booting');
    const isControl=node=>node?.isConnected&&node.matches(controls)&&!node.matches(':disabled')&&!node.closest('[inert],[aria-disabled="true"]');
    function controlAt(target){
      const node=target?.closest?.(controls);
      return isControl(node)?node:null;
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
      const style=document.body.style;
      if(rig){
        style.setProperty('--room-key',rig.key);
        style.setProperty('--room-bounce',rig.bounce);
        style.setProperty('--room-light-x',`${rig.x*100}%`);
        style.setProperty('--room-light-y',`${rig.y*100}%`);
        style.setProperty('--room-light-angle',`${rig.angle}deg`);
        style.setProperty('--room-light-spread',`${Math.round(rig.spread*124)}%`);
        style.setProperty('--room-shadow-x',`${rig.shadowOffset[0]}px`);
        style.setProperty('--room-shadow-y',`${rig.shadowOffset[1]}px`);
      }else{
        for(const key of ['--room-key','--room-bounce','--room-light-x','--room-light-y','--room-light-angle',
          '--room-light-spread','--room-shadow-x','--room-shadow-y'])style.removeProperty(key);
      }
      document.body.dataset.roomLighting=lightingKey;
    }
    function clearGlint(detach=false){
      delete glint.dataset.state;
      if(!detach)return;
      labelUpdates.disconnect();
      rebound?.cancel();
      rebound=null;
      glint.remove();
      illuminated?.removeAttribute('data-light-anchor');
      illuminated=null;
    }
    function shine(node,x,y,phase){
      if(!isControl(node)||quiet()){
        clearGlint();return;
      }
      const box=node.getBoundingClientRect();
      if(box.width<=0||box.height<=0){clearGlint();return;}
      if(node!==illuminated||glint.parentElement!==node){
        clearGlint(true);
        node.dataset.lightAnchor=getComputedStyle(node).position==='static'?'static':'';
        node.append(glint);illuminated=node;
        labelUpdates.observe(node,{childList:true});
      }
      const fraction=(value,size)=>Math.max(0,Math.min(1,value/size));
      const localX=fraction(x-box.left,box.width),localY=fraction(y-box.top,box.height);
      const rimX=Math.round(localX*100)+'%',rimY=Math.round(localY*100)+'%';
      if(glint.style.getPropertyValue('--contact-x')!==rimX)glint.style.setProperty('--contact-x',rimX);
      if(glint.style.getPropertyValue('--contact-y')!==rimY)glint.style.setProperty('--contact-y',rimY);
      // Keep the painted film centred on the pointer in the control's own box,
      // even while a page transition is scaling that box on screen.
      const shift=`${((localX-.5)*glint.clientWidth).toFixed(1)}px ${((localY-.5)*glint.clientHeight).toFixed(1)}px`;
      if(filmShift!==shift){filmShift=shift;film.style.translate=shift;}
      glint.dataset.state=phase;
    }
    function lift(node,x,y,hover,direction){
      // Read the visible film so a fast click or an interrupted return has no luminance jump.
      const before=illuminated===node&&glint.parentElement===node?getComputedStyle(film):null;
      const start={transform:before?.transform||'none',opacity:Number(before?.opacity||0)};
      shine(node,x,y,hover?'hover':'release');
      if(illuminated!==node||quiet())return;
      rebound?.cancel();
      rebound=film.animate([
        {...start,easing:'cubic-bezier(.2,.7,.26,1)'},
        {transform:'scale(1.008,1.018)',opacity:'var(--contact-release-opacity)',offset:.34,easing:'cubic-bezier(.22,.65,.28,1)'},
        {transform:'scale(1)',opacity:hover?'var(--contact-hover-opacity)':0}
      ],{duration:Math.round(188*motionStyleScale())});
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
      }
      else clearGlint();
    }
    const menus=[];
    for(const details of document.querySelectorAll('#deckOptions')){
      const panel=details.querySelector(':scope > .room-submenu-body'),anchor=details.querySelector(':scope > summary');if(!panel||!anchor||panel.hasAttribute('popover'))continue;
      panel.setAttribute('popover','manual');panel.classList.add('optical-menu');anchor.setAttribute('aria-expanded','false');
      const position=()=>{
        if(!details.open||!panel.matches(':popover-open'))return;
        const parent=details.parentElement.closest('.optical-menu'),r=anchor.getBoundingClientRect(),clip=parent?.getBoundingClientRect();
        if(!anchor.getClientRects().length||clip&&(r.bottom<=clip.top||r.top>=clip.bottom)){details.open=false;return;}
        SurfaceGeometry.place(panel,r,{width:280,side:!!parent,preferred:'above'});
      };
      details.addEventListener('toggle',()=>{if(details.open&&anchor.getClientRects().length){panel.showPopover();position();}else{details.open=false;panel.hidePopover();for(const sub of panel.querySelectorAll('details[open]'))sub.open=false;}anchor.setAttribute('aria-expanded',String(details.open));});menus.push({details,panel,anchor,position});
    }
    document.addEventListener('pointerdown',event=>{
      const child=event.target.closest?.('.transport-popover:popover-open');
      for(const {details} of menus){
        if(!details.open||details.contains(event.target))continue;
        if(child&&details.querySelector(`[aria-controls="${CSS.escape(child.id)}"]`))continue;
        details.open=false;
      }
    },true);
    const followAnchors=()=>{if(menuPending||!menus.some(m=>m.details.open))return;menuPending=UiMotion.requestFrame(()=>{menuPending=null;menus.forEach(m=>m.position());});};
    window.addEventListener('resize',followAnchors,{passive:true});
    document.addEventListener('scroll',followAnchors,{capture:true,passive:true});
    document.addEventListener('keydown',event=>{
      if(event.target.matches?.('input,select,textarea,[contenteditable]')||event.altKey||event.ctrlKey||event.metaKey)return;
      const panel=event.target.closest?.('.optical-menu');
      const menu=menus.find(m=>m.panel===panel||m.anchor===event.target);
      if(!menu?.panel.matches(':popover-open'))return;
      if(event.key==='Escape'||event.key==='ArrowLeft'){
        event.preventDefault();event.stopImmediatePropagation();menu.details.open=false;menu.anchor.focus({preventScroll:true});return;
      }
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      const rows=[...menu.panel.querySelectorAll('button:not(:disabled),summary')].filter(n=>n.closest('.optical-menu')===menu.panel&&n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden');
      if(!rows.length)return;event.preventDefault();event.stopImmediatePropagation();
      const index=rows.indexOf(document.activeElement);
      const backwards=event.key==='ArrowUp';
      const next=event.key==='Home'?0:event.key==='End'?rows.length-1:
        index<0?(backwards?rows.length-1:0):(index+(backwards?-1:1)+rows.length)%rows.length;
      rows[next].focus({preventScroll:true});rows[next].scrollIntoView({block:'nearest'});
    },true);
    const route=['data-view','data-single-mode','data-playback-view'];
    new MutationObserver(records=>{
      const moved=records.some(record=>route.includes(record.attributeName));
      if(moved)for(const m of menus)m.details.open=false;
      syncLighting();
      if(quiet()||moved||(illuminated&&!isControl(illuminated)))reset();
    }).observe(document.body,{attributes:true,attributeFilter:[...route,'data-scene','data-studio-stage','class']});
    syncLighting();
    const surfaces='.titlebar-tools,.sidebar,.effect-panel,.queue-drawer,.transport,.mini-player,.deck-console,.performance-footer,.narrative-toolbar,.library-explorer,.library-card,.command-dialog,.track-detail,.room-views,[data-optical-popup]:popover-open,.room-submenu-body';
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
      rebound?.cancel();
      const {clientX:x,clientY:y,pointerId:id}=event;
      press={node,id,startX:x,startY:y,direction:null};
      markPress(true);
      shine(node,x,y,'press');
    },{capture:true,passive:true});
    document.addEventListener('pointermove',event=>{
      if(press&&press.id!==event.pointerId)return;
      // An outside pointer can return after a release beyond the window.
      if(press&&!event.buttons&&press.node.dataset.surfacePress==='outside')release();
      if(press?.id===event.pointerId){
        const dx=event.clientX-press.startX,dy=event.clientY-press.startY,distance=Math.hypot(dx,dy);
        if(distance>=4)press.direction={x:dx/distance,y:dy/distance};
      }
      if(quiet()||document.body.classList.contains('window-resizing')){
        if(target||reflected||illuminated||press)reset();
        return;
      }
      if(event.pointerType==='touch'&&!press)return;
      const hit=press&&event.pointerType!=='mouse'?document.elementFromPoint(event.clientX,event.clientY):event.target;
      const node=document.body.matches('.mat-liquid,.mat-frosted')&&event.pointerType!=='touch'?hit?.closest?.(surfaces):null;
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
    document.addEventListener('beforetoggle',event=>{
      const node=event.target;
      if(dismissing||!node.matches?.(popups))return;
      if(event.newState==='open'){
        node.dataset.opticalPopup='';
        if(!quiet())requestAnimationFrame(()=>{
          if(!quiet()&&node.matches(':popover-open')){
            const rect=node.getBoundingClientRect();
            const [x,y]=getComputedStyle(node).transformOrigin.split(' ').map(parseFloat);
            ParticleMotes.openSurface(node,{x:rect.x+x,y:rect.y+y});
          }
        });
        return;
      }
      if(quiet()||!node.matches(':popover-open'))return;
      const rect=node.getBoundingClientRect(),[x,y]=getComputedStyle(node).transformOrigin.split(' ').map(parseFloat);
      ParticleMotes.dismiss(rect,{x:rect.x+x,y:rect.y+y});
    },true);
    document.addEventListener('change',event=>{
      const node=event.target;
      if(!event.isTrusted||quiet()||node.disabled||!node.matches?.('select,input[type="checkbox"],input[type="radio"]'))return;
      const rect=node.getBoundingClientRect();
      if(rect.width>0&&rect.height>0)ParticleMotes.interact(node,rect.x+rect.width/2,rect.y+rect.height/2,null,'selection');
    },true);
    function reset(){release();released=null;stopReflection(true);menuPending?.();menuPending=null;}
    document.documentElement.addEventListener('pointerleave',()=>{
      if(press?.id==='keyboard')return;
      if(press)markPress(false);
      stopReflection();
    },{passive:true});
    window.addEventListener('ripple:appearance',reset);
    window.addEventListener('ripple:material',reset);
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
      inspect:()=>({pending:!!pending||!!menuPending,pressed:!!press,menus:menus.length,lighting:lightingKey,
        contact:glint.dataset.state||null,material:document.body.classList.contains('mat-liquid')?'liquid':document.body.classList.contains('mat-frosted')?'frosted':'clear'})
    };
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();
