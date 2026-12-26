/* Shared player tools. Keep each original audio control, including its event
   listeners, slider and popover anchor. Storage only contains control IDs. */
(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const body=document.body;
  const node=(tag,cls,text)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text)el.textContent=text;
    return el;
  };
  const button=(label,run,title)=>{
    const b=node('button','',label);b.type='button';b.onclick=run;
    if(title){b.title=title;b.setAttribute('aria-label',title);}
    return b;
  };
  const read=key=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
  const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
  const shown=el=>el.matches(':popover-open');
  const close=el=>{if(shown(el))el.hidePopover();};

  function installTransport(){
    const bar=document.querySelector('#playerView .transport');
    const row=bar.querySelector('.controls-row');
    const left=row.querySelector('.transport-intelligence'),right=row.querySelector('.transport-utilities');
    const key='ripple-transport-order-v1';
    const {names,normalize:normalized}=TransportLayout;
    const labels={left:'播放键左侧',right:'播放键右侧',more:'更多工具'};
    bar.querySelector('.volume-control').id='volumeGroup';
    const ids=Object.keys(names),tools=new Map(ids.map(id=>[id,byId(id)]));
    let order=normalized(read(key)),last='',pending=false;
    const more=button('',()=>{if(shown(palette))close(palette);else openTools();},'更多工具和自定义播放条');
    more.id='transportMore';more.className='control';more.setAttribute('aria-haspopup','dialog');
    more.innerHTML='<svg viewBox="0 0 24 24" class="ui-glyph" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.45"/><circle cx="12" cy="12" r="1.45"/><circle cx="19" cy="12" r="1.45"/></svg>';
    const palette=node('div','player-flyout'),list=node('div','tool-overflow transport-cluster');
    palette.id='transportPalette';palette.popover='manual';palette.setAttribute('role','dialog');
    palette.setAttribute('aria-label','播放工具');
    more.setAttribute('aria-controls',palette.id);more.setAttribute('aria-expanded','false');
    const customize=button('自定义播放条',edit);customize.id='customizeTransport';
    palette.append(list,customize);bar.append(palette);
    const editor=node('dialog','player-flyout');editor.id='transportOrder';
    editor.setAttribute('aria-label','自定义播放条');
    body.append(editor);
    left.setAttribute('aria-label',labels.left);right.setAttribute('aria-label',labels.right);
    row.prepend(left);right.append(more);
    const holders=new Map();
    for(const [name,control] of tools){
      const holder=node('div','more-tool');holder.dataset.control=name;
      const tag=node('span','tool-name',names[name]);
      tag.setAttribute('aria-hidden','true');
      holder.append(tag);
      holder.onclick=e=>{if(e.target===tag||e.target===holder)(name==='volumeGroup'?byId('volumeMute'):control).click();};
      holders.set(name,holder);
    }
    function fit(prefs){
      return TransportLayout.fit(prefs,row.clientWidth,byId('play').offsetWidth,!!byId('queueButton').dataset.count,body.dataset.controlDensity);
    }
    function layout(){
      if(!body.dataset.playerShell){close(palette);return;}
      if(!row.clientWidth)return;
      const plan=fit(order);
      const {left:lhs,right:rhs,more:folded}=plan;
      row.toggleAttribute('data-roomy',plan.roomy);
      row.toggleAttribute('data-small',plan.small);
      const sizes={'rp-control':plan.unit,'bar-gap':plan.gap,'play-gap':plan.centre,
        'volume-width':plan.volume,'more-width':plan.moreWidth,'queue-width':plan.queueWidth};
      for(const [property,value] of Object.entries(sizes)){
        const key='--'+property;
        if(row.style.getPropertyValue(key)!==value+'px')row.style.setProperty(key,value+'px');
      }
      if(editor.open)drawPreview();
      const signature=JSON.stringify([lhs,rhs,folded]);
      if(last===signature){pending=false;if(shown(palette))place();return;}
      if(window.UiTransportMenus?.menuOpen()||byId('transportFx').getAttribute('aria-expanded')==='true'){
        pending=true;return;
      }
      last=signature;pending=false;
      const focused=document.activeElement;
      const held=bar.contains(focused)&&focused.matches(':focus-visible');
      for(const name of lhs)left.append(tools.get(name));
      for(const name of rhs)right.insertBefore(tools.get(name),more);
      list.replaceChildren();
      for(const name of folded){
        const slot=holders.get(name);slot.prepend(tools.get(name));list.append(slot);
      }
      list.hidden=!folded.length;more.dataset.count=folded.length;
      if(shown(palette))place();
      if(held)(focused.getClientRects().length?focused:more).focus({preventScroll:true});
    }
    function place(){
      const box=bar.getBoundingClientRect();
      palette.style.right=Math.max(12,innerWidth-box.right)+'px';
      palette.style.bottom=Math.ceil(innerHeight-box.top+8)+'px';
    }
    function openTools(){
      noteUserActivity();place();palette.showPopover({source:more});
      more.setAttribute('aria-expanded','true');
      (list.querySelector('button:not([disabled])')||customize).focus({preventScroll:true});
    }
    palette.addEventListener('toggle',()=>{
      if(!shown(palette)){more.setAttribute('aria-expanded','false');scheduleFocusVisibilityCheck();}
    });
    const suspended=()=>window.UiTransportMenus?.menuOpen()||byId('transportFx').getAttribute('aria-expanded')==='true';
    document.addEventListener('pointerdown',e=>{
      if(shown(palette)&&!palette.contains(e.target)&&!more.contains(e.target)&&!e.target.closest('.transport-popover,#quickSettings'))close(palette);
    },true);
    document.addEventListener('keydown',e=>{
      if(!shown(palette)||suspended())return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(palette);more.focus({preventScroll:true});}
      else if(palette.contains(e.target)&&!e.target.matches('input,select')&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
        const all=[...palette.querySelectorAll('button:enabled,input:enabled')].filter(b=>b.offsetWidth);
        const i=all.indexOf(e.target),n=all.length;
        e.preventDefault();e.stopPropagation();
        all[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowDown'?1:-1)+n)%n]?.focus();
      }
      else if(e.key==='Tab'&&palette.contains(e.target)){
        const controls=Array.from(palette.querySelectorAll('button:enabled,input:enabled')).filter(el=>el.offsetWidth);
        const pos=controls.indexOf(e.target);
        if((e.shiftKey&&pos===0)||(!e.shiftKey&&pos===controls.length-1)){e.preventDefault();close(palette);more.focus({preventScroll:true});}
      }
    },true);
    byId('queueButton').addEventListener('click',()=>close(palette),true);
    const watch=new MutationObserver(()=>{if(pending&&!suspended())layout();});
    for(const id of ['transportFx','noiseQuick','listeningToolsButton','sleepTimer'])watch.observe(byId(id),{attributes:true,attributeFilter:['aria-expanded']});
    const resize=new ResizeObserver(layout);
    resize.observe(row);resize.observe(byId('play'));
    new MutationObserver(layout).observe(byId('queueButton'),{attributes:true,attributeFilter:['data-count']});
    // Switching between player modes does not change the available row
    // width. ResizeObserver covers a real change and the return from browsing.
    new MutationObserver(records=>{
      if(!body.dataset.playerShell)close(palette);
      else if(records.some(r=>r.attributeName==='data-control-density'))layout();
    }).observe(body,{attributes:true,attributeFilter:['data-player-shell','data-control-density']});
    new MutationObserver(()=>{if(body.classList.contains('panel-open'))close(palette);}).observe(body,{attributes:true,attributeFilter:['class']});
    bar.addEventListener('contextmenu',event=>{
      if(event.target.closest('input,.timeline-row')||suspended())return;
      event.preventDefault();edit();
    });
    // The draft can be edited by drag, Tab + buttons or a destination selector.
    let draft,moving;
    const columns=node('div','tool-columns'),header=node('header'),footer=node('footer');
    const preview=node('div','tool-preview');
    preview.setAttribute('role','img');
    const description=node('output','tool-position');
    description.setAttribute('aria-live','polite');
    function drawPreview(){
      const {left,right,more}=fit(draft);
      const slot=(id,cls='')=>{
        const item=node('i',cls),control=id==='volumeGroup'?byId('volumeMute'):byId(id);
        const graphic=control?.querySelector('svg');
        if(graphic){
          const icon=graphic.cloneNode(true);
          for(const n of icon.querySelectorAll('[id]'))n.removeAttribute('id');
          icon.removeAttribute('id');item.append(icon);
        }else item.textContent=({listeningToolsButton:'A/B',transportFx:'EQ',playbackRate:'1×',recommendPlay:'✦',play:'▶'})[id]||names[id]?.slice(0,1)||'…';
        item.dataset.slot=id;
        item.title=names[id]|| (id==='play'?'播放键固定居中':'更多工具');
        return item;
      };
      const l=node('div'),r=node('div');
      l.append(...left.map(id=>slot(id)));
      r.append(...right.map(id=>slot(id)),slot('transportMore'));
      const main=node('i','preview-primary','▶');main.dataset.slot='play';main.title='播放键固定居中';
      preview.replaceChildren(l,main,r);
      preview.setAttribute('aria-label',[...left,'play',...right].map(id=>names[id]||'播放').join('、'));
      description.textContent=more.length?'当前窗口的「更多」中有'+more.length+'项 · '+more.map(id=>names[id]).join('、'):'当前窗口可放下所有已选工具';
    }
    const restore=button('恢复默认',()=>{draft=normalized();draw();});
    const cancel=button('取消',()=>editor.close());
    const done=button('完成',()=>{order=normalized(draft);write(key,order);editor.close();layout();});
    header.append(node('h2','','自定义播放条'),node('p','','拖动或用箭头排序。播放键固定在中间，小窗放不下的工具会暂存到「更多」。'));
    footer.append(restore,cancel,done);
    editor.append(header,preview,description,columns,footer);
    editor.onclose=()=>{more.focus({preventScroll:true});noteUserActivity();};
    function edit(){
      close(palette);draft=normalized(order);draw();editor.showModal();
    }
    function move(name,area,index,focus){
      draft=TransportLayout.move(draft,name,area,index);
      draw();
      const item=columns.querySelector('[data-item="'+name+'"]');
      if(item)(item.querySelector(focus+':enabled')||item.querySelector('select')).focus({preventScroll:true});
    }
    function draw(){
      drawPreview();
      columns.replaceChildren();
      for(const [area,label] of Object.entries(labels)){
        const group=node('section'),items=draft[area];
        group.append(node('h3','',label));
        if(!items.length)group.append(node('p','empty-position','把工具拖到这里'));
        group.ondragover=e=>{if(moving){e.preventDefault();e.dataTransfer.dropEffect='move';}};
        group.ondrop=e=>{
          e.preventDefault();if(!moving)return;
          const peers=[...group.querySelectorAll('[data-item]')].filter(el=>el.dataset.item!==moving);
          const before=peers.findIndex(el=>{const r=el.getBoundingClientRect();return e.clientY<r.y+r.height/2;});
          move(moving,area,before<0?items.length:before,'select');moving='';
        };
        items.forEach((name,index)=>{
          const item=node('div','tool-item');item.draggable=true;item.dataset.item=name;
          item.onkeydown=event=>{
            if(!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return;
            event.preventDefault();event.stopPropagation();
            const target=index+(event.key==='ArrowUp'?-1:1);
            if(target>=0&&target<items.length)move(name,area,target,'select');
          };
          item.ondragstart=e=>{moving=name;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',name);};
          item.ondragend=()=>{moving='';};
          const destination=node('select');
          destination.setAttribute('aria-label',names[name]+'的位置');
          for(const k in labels)destination.add(new Option(k==='left'?'左侧':k==='right'?'右侧':'更多',k));
          destination.value=area;
          destination.onchange=()=>move(name,destination.value,draft[destination.value].length,'select');
          item.append(node('span','',names[name]),destination);
          for(const [delta,glyph,title,cls] of [[-1,'↑','前移','up'],[1,'↓','后移','down']]){
            const b=button(glyph,()=>move(name,area,index+delta,'.'+cls),names[name]+title);
            b.className=cls;b.disabled=index+delta<0||index+delta>=items.length;item.append(b);
          }
          group.append(item);
        });
        columns.append(group);
      }
    }
    function highlight(target){
      const item=target?.closest('.tool-item');
      for(const slot of preview.querySelectorAll('[data-slot]')){
        slot.toggleAttribute('data-selected',slot.dataset.slot===item?.dataset.item);
      }
    }
    columns.addEventListener('pointerover',event=>highlight(event.target));
    columns.addEventListener('focusin',event=>highlight(event.target));
    columns.addEventListener('pointerleave',()=>highlight(document.activeElement));
    layout();
  }

  function installLayout(){
    const identity=document.querySelector('#playerView .jacket-caption');
    const prepareCaption=PlaybackCaption.install(identity);
    const rail=byId('mainNavigation'),tuner=byId('playerTuning');
    const roomItems=document.querySelectorAll('#playerView :is(#coverWrap,.track-copy)');
    // A fixed panel keeps its saved position. Borrow its space temporarily
    // when the navigator is open, then return it without changing the pin.
    // Only reflow the jacket for an overlapping popover. Keep that decision
    // until close, otherwise the first successful reflow would undo itself.
    const floatingTools='#quickSettings,#noiseMenu,#abMenu,#sleepMenu,#speedChoices,#playbackTimelineMenu,#transportPalette';
    const menus=new Set(),avoid=new Set();
    let scheduled=0;
    const schedule=()=>{if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;measure();});};
    const sizes=new ResizeObserver(schedule),positions=new MutationObserver(schedule);
    const notice=byId('toast'),transport=document.querySelector('#playerView .transport');
    // Use the free side of the player for feedback, including an undo action.
    // The overflow menu is visually suspended while its child is open.
    function placeNotice(){
      let gap=[0,innerWidth];
      if(body.dataset.playerShell&&menus.size&&notice.classList.contains('show')){
        const box=notice.getBoundingClientRect();
        for(const menu of menus){
          if(menu.id==='transportPalette'&&menus.size>1)continue;
          const r=menu.getBoundingClientRect();
          if(!r.width||box.top>r.bottom+10||box.bottom<r.top-10)continue;
          if(r.left-gap[0]>=gap[1]-r.right)gap[1]=Math.min(gap[1],r.left);
          else gap[0]=Math.max(gap[0],r.right);
        }
      }
      const room=gap[1]-gap[0];
      if(room<innerWidth&&room>=190){
        const bottom=Math.ceil(innerHeight-transport.getBoundingClientRect().top)+10;
        notice.style.setProperty('--notice-bottom',bottom+'px');
        notice.style.setProperty('--notice-x',Math.round((gap[0]+gap[1])/2)+'px');
        notice.style.setProperty('--notice-width',Math.min(560,Math.floor(room)-28)+'px');
      }else{
        notice.style.removeProperty('--notice-bottom');
        notice.style.removeProperty('--notice-x');
        notice.style.removeProperty('--notice-width');
      }
    }
    new MutationObserver(schedule).observe(notice,{attributes:true,attributeFilter:['class']});
    document.addEventListener('toggle',event=>{
      const menu=event.target;
      if(!menu.matches(floatingTools))return;
      if(shown(menu)){menus.add(menu);sizes.observe(menu);}
      else {menus.delete(menu);avoid.delete(menu);sizes.unobserve(menu);}
      positions.disconnect();
      for(const open of menus)positions.observe(open,{attributes:true,attributeFilter:['style']});
      schedule();
    },true);
    // When a panel takes part of the window, keep the original sleeve and
    // words in motion. Only read layout at the two ends, never while scrubbing.
    const jacket=byId('coverWrap');
    // Include the source, live station and episode controls. If any of these
    // jump straight to the new column they can appear on top of a moving sleeve.
    const lyric=byId('miniLyric'),source=byId('sourceLabel');
    const copy=identity.parentElement;
    const credits=[byId('trackTitle'),...identity.querySelector('.track-identity').children];
    const lines=[lyric,byId('miniLyricNext'),byId('airBand'),byId('episodeActions'),byId('playerStart')];
    const parts={jacket,source,credits,lines};
    const pieces=[jacket,source,...credits,...lines];
    const reduce=matchMedia('(prefers-reduced-motion: reduce)');
    const moves=new Map();
    let settled=null,layoutKey='',changedDuringMove=false;
    function sampleLayout(right=settled?.right??innerWidth){
      const positions=new Map();
      for(const part of pieces){
        const {x,y,width,height}=part.getBoundingClientRect();
        if(!width||!height)continue;
        const rect={x,y,width,height};
        if(part===jacket)rect.radius=parseFloat(getComputedStyle(part).borderTopLeftRadius)||0;
        positions.set(part,rect);
      }
      return {boxes:positions,compact:body.hasAttribute('data-player-compact'),right,
        floor:innerHeight-(parseFloat(getComputedStyle(copy).paddingBottom)||0)};
    }
    // A track or a typeface may arrive well after the first layout. Keep the
    // actual origin of the next movement, without sampling a moving glyph.
    const contentSize=new ResizeObserver(changes=>{
      if(menus.size&&changes.some(entry=>entry.target===lyric))schedule();
      if(!settled||body.dataset.playerShell!=='standard')return;
      if(moves.size)changedDuringMove=true;
      else settled=sampleLayout();
    });
    for(const part of pieces)contentSize.observe(part);
    function stopMoves(){
      for(const move of moves.values())move.fx.cancel();
      moves.clear();
      changedDuringMove=false;
    }
    function reframe(start,end){
      const enabled=body.dataset.playerShell==='standard'&&
        !document.hidden&&motionAllowed();
      const key=enabled?[innerWidth,innerHeight,Math.round(start),Math.round(end),body.hasAttribute('data-player-compact'),body.dataset.standardCover].join('/'):'';
      if(key===layoutKey)return;
      const oldKey=layoutKey;layoutKey=key;
      if(!enabled){stopMoves();settled=null;return;}
      const from=settled;
      // A second command picks up the visible position of a running flight.
      for(const [el,{fx,points}] of moves){
        const progress=fx.effect.getComputedTiming().progress??0;
        const frame=PlaybackLayout.position(points,progress);
        if(el===jacket){
          const style=getComputedStyle(el);
          frame.radius=(parseFloat(style.borderTopLeftRadius)||0)*(parseFloat(style.scale)||1);
        }
        from.boxes.set(el,frame);
      }
      stopMoves();
      if(from)prepareCaption();
      settled=sampleLayout(innerWidth-end);
      if(!from||oldKey.split('/',2).join('/')!==key.split('/',2).join('/')||body.matches('.window-resizing,.app-booting'))return;
      const calm=state.motionStyle==='calm';
      const paths=PlaybackLayout.plan(from,settled,parts,calm,UiMotion.reframeGeometry);
      const options={duration:UiMotion.timing(calm?'menu':'mode'),easing:UiMotion.layoutEasing};
      for(const [el,{frames,points}] of paths){
        const fx=el.animate(frames,options);
        fx.id='listening-reframe';moves.set(el,{fx,points});
        const release=()=>{
          if(moves.get(el)?.fx!==fx)return;
          moves.delete(el);
          if(!moves.size&&changedDuringMove){
            changedDuringMove=false;
            settled=sampleLayout();
          }
        };
        fx.finished.then(release,release);
      }
      UiMotion.alignLayout(...Array.from(moves.values(),move=>move.fx));
    }
    reduce.addEventListener('change',stopMoves);
    document.addEventListener('visibilitychange',stopMoves);
    const measure=()=>{
      placeNotice();
      if(!body.dataset.playerShell){reframe(0,0);return;}
      const left=body.classList.contains('duet-navigation')?rail.offsetWidth+36:0;
      // Floating controls occupy the same space as pinned controls in every mode.
      const {tuneDock,tuneFloat}=body.dataset;
      const side=tuneDock||tuneFloat;
      const width=side&&!left?(Number(tuner.dataset.tuneResize)||tuner.offsetWidth):0;
      const dock=width?width+Math.max(14,Math.min(36,innerWidth*.02))+(tuneDock?20:14):0;
      let start=left+(side==='left'?dock:0),end=side==='right'?dock:0;
      if(body.matches('.panel-open[data-settings-layout=side]:is([data-player-shell=standard],[data-player-shell=immersive])')){
        start=0;
        end=parseFloat(body.style.getPropertyValue('--settings-side-space'))||0;
      }
      // Keep the in-stage quick mixer clear of the live text. Its short
      // layout spans most of the window, so reserve the bottom edge there.
      const mixer=byId('quickSettings');
      const adjust=body.dataset.playerShell==='stage'&&menus.has(mixer)&&mixer.dataset.task==='lyrics';
      if(adjust){
        const box=mixer.getBoundingClientRect();
        const below=mixer.dataset.compact==='true'||box.left-start<370;
        body.dataset.stageMixer=below?'bottom':'right';
        body.style.setProperty('--mixer-gap',Math.round((below?innerHeight-box.top:innerWidth-box.left)+12)+'px');
      }else if(body.dataset.stageMixer){
        delete body.dataset.stageMixer;body.style.removeProperty('--mixer-gap');
      }
      if(body.dataset.playerShell==='standard'&&menus.size){
        const lyrics=[lyric,byId('miniLyricNext'),jacket].map(el=>el.getBoundingClientRect());
        for(const open of menus){
          if(open.id==='transportPalette'&&menus.size>1)continue;
          const r=open.getBoundingClientRect();
          if(!r.width||!r.height)continue;
          if(!avoid.has(open)&&!lyrics.some(l=>l.width&&l.height&&r.top<l.bottom+10&&r.bottom>l.top-10&&r.left<l.right+12&&r.right>l.left-12))continue;
          avoid.add(open);
          const spareLeft=r.left-start,spareRight=innerWidth-end-r.right;
          if(Math.max(spareLeft,spareRight)<255)continue;
          if(spareLeft>=spareRight)end=Math.max(end,innerWidth-r.left+12);
          else start=Math.max(start,r.right+12);
        }
      }
      const displaced=menus.size&&body.dataset.playerShell==='standard'&&avoid.size;
      for(const [name,gap] of [['--tools-left',start],['--tools-right',end]]){
        const space=displaced?Math.round(gap)+'px':'';
        for(const item of roomItems){
          if(item.style.getPropertyValue(name)!==space)item.style.setProperty(name,space);
        }
      }
      body.toggleAttribute('data-player-compact',innerWidth-start-end<864);
      body.toggleAttribute('data-player-tight',innerWidth-start-end<705);
      SceneViewport.space(start,end);
      reframe(start,end);
    };
    new MutationObserver(()=>{
      if(settled&&body.dataset.playerShell==='standard')measure();
      else schedule();
    }).observe(body,{attributes:true,attributeFilter:['data-player-shell','data-tune-dock','data-tune-float','data-tune-detail','data-standard-cover']});
    let nav='';
    new MutationObserver(()=>{
      const state=['duet-navigation','nav-rail','panel-open','comfort-motion'].map(name=>body.classList.contains(name)).join('/');
      if(nav!==state){nav=state;measure();}
    }).observe(body,{attributes:true,attributeFilter:['class']});
    window.addEventListener('resize',measure,{passive:true});
    window.addEventListener('ripple-settings-layout',schedule);
    measure();
  }
  function installDeck(){
    const room=byId('vinylRoom'),shelf=room.querySelector('.record-shelf'),album=byId('deckAlbum');
    const heading=shelf.querySelector('.rack-heading'),rack=byId('recordShelf');
    const tools=node('div','deck-library-tools');
    const mode=button('翻唱片',()=>{
      const browsing=room.toggleAttribute('data-browsing');
      mode.setAttribute('aria-pressed',String(browsing));mode.textContent=browsing?'返回唱机':'翻唱片';
      if(browsing)rack.querySelector('.on-deck')?.scrollIntoView({block:'nearest'});
    });
    mode.id='deckBrowse';mode.setAttribute('aria-pressed','false');
    const recordKey='ripple-vinyl-picture-disc';
    const select=button('',()=>finish(!room.hasAttribute('data-picture-disc'),true));
    select.id='deckPressing';select.title='切换黑胶与全幅图案唱片';
    function finish(picture,save){
      room.toggleAttribute('data-picture-disc',picture);
      select.setAttribute('aria-pressed',String(picture));
      select.textContent=picture?'换黑胶':'换彩胶';
      const r=picture?184:61,clip=byId('labelClip').querySelector('circle'),art=byId('vinylLabel');
      clip.setAttribute('r',r);
      for(const [name,value] of Object.entries({x:270-r,y:240-r,width:r*2,height:r*2}))art.setAttribute(name,value);
      if(save){write(recordKey,picture);window.RecordPlayer3D?.requestFinish();}
    }
    tools.append(mode,select);heading.before(album,tools);finish(read(recordKey)===true);
    room.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&room.hasAttribute('data-browsing')&&byId('pickedRecord').hidden&&!e.target.matches('input,select')){
        e.preventDefault();e.stopPropagation();mode.click();mode.focus({preventScroll:true});
      }
    });
  }

  function installDialogs(){
    const dialog=byId('sourceDialog'),panel=byId('sourcePanel');
    let returnTo='';
    dialog.addEventListener('click',e=>{
      const tile=e.target.closest('[data-tile]');
      if(tile)returnTo=tile.dataset.tile;
    },true);
    dialog.addEventListener('close',()=>{returnTo='';});
    // The source list is recreated when returning from a connection form.
    // Restore its family and item without selecting or connecting to it.
    new MutationObserver(()=>{
      if(!dialog.open||dialog.dataset.page!=='browse')return;
      const previous=returnTo&&Array.from(panel.querySelectorAll('[data-tile]')).find(b=>b.dataset.tile===returnTo);
      returnTo='';
      if(previous){
        previous.closest('details').open=true;
        previous.focus({preventScroll:true});previous.scrollIntoView({block:'nearest'});
      }else if(document.activeElement===byId('sourceClose')){
        panel.querySelector('summary')?.focus({preventScroll:true});
      }
    }).observe(panel,{childList:true});
    panel.addEventListener('keydown',e=>{
      if(!e.target.matches('summary')||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
      const choices=Array.from(panel.querySelectorAll('summary')),count=choices.length,at=choices.indexOf(e.target);
      const next={ArrowUp:(at+count-1)%count,ArrowDown:(at+1)%count,Home:0,End:count-1}[e.key];
      if(next===undefined)return;
      e.preventDefault();e.stopPropagation();choices[next].focus();
    });
    const drop=byId('dropOverlay').querySelector('.drop-overlay-card > span[aria-hidden]');
    if(drop)drop.innerHTML='<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5v19m-7-7 7 7 7-7M6 25v5a4 4 0 0 0 4 4h20a4 4 0 0 0 4-4v-5"/></svg>';
  }

  function install(){
    if(!byId('duetPin'))return;
    installLayout();installTransport();installDeck();installDialogs();
  }
  if(document.readyState==='loading')window.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
