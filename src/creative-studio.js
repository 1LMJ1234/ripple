/* Scene photography and quiet presentation share Ripple's existing visual engine. */
(() => {
  'use strict';
  const C=CreativeCore;
  let ready=false,opened=false,capturing=false,busy=false,desk=false,dialog,canvas,status,returnFocus,previewRaf=0,revision=0,paintCount=0,clockTimer=0;
  let background=null,cover=null,backgroundData='',coverData='',createdAt='',sourceSize=null,resumeVideo=false;
  let design=C.normalize(),deskPrefs={clock:true,note:'留一点空白，给自己。'};
  try{design=C.normalize(JSON.parse(localStorage.getItem('ripple-creative-prefs')||'{}'));}catch{}
  try{const p=JSON.parse(localStorage.getItem('ripple-creative-desk')||'{}');deskPrefs={clock:p.clock!==false,note:typeof p.note==='string'?p.note.slice(0,80):deskPrefs.note};}catch{}
  let edits=C.history(design),restored=false,draftTimer=0,draftEpoch=0,savedEpoch=0,queuedEpoch=0,draftPending=0,draftTail=Promise.resolve(),gallery=false,galleryRevision=0,staticDesk=false;
  let view,finishDrag,thumbCover,thumbScene,thumbKey='',finishFlight,deskWork=null;
  const $s=s=>dialog.querySelector(s);
  const current=()=>state.tracks[state.current];
  function setStatus(text){status.textContent=text;}

  function draftStatus(text,failed=false){
    $s('#creativeDraftStatus').textContent=text;
    const retry=$s('#creativeDraftRetry');
    retry.hidden=!failed;
    retry.textContent=restored?'重试保存':background?'替换旧草稿':'重试恢复';
  }
  function workName(){
    return $s('#creativeWorkName').value.trim()||
      (design.template==='lyric'&&design.quote.trim())||design.title.trim()||design.quote.trim()||'未命名作品';
  }
  function thumbnail(){const c=document.createElement('canvas');C.paint(c,design,background,cover,320);const data=c.toDataURL('image/png');c.width=c.height=1;return data;}

  function changed(key=''){edits.push(design,key,Date.now(),cover);savePrefs();queueDraft();sync();}
  function queueDraft(){
    if(!background)return;
    ++draftEpoch;clearTimeout(draftTimer);draftTimer=0;
    if(!restored){draftStatus('旧草稿未读取，自动保存已暂停',true);return;}
    draftStatus('修改待保存');
    draftTimer=setTimeout(()=>{draftTimer=0;void flushDraft();},1200);
  }
  function flushDraft(){
    clearTimeout(draftTimer);draftTimer=0;
    if(!background||draftEpoch<=savedEpoch||draftEpoch<=queuedEpoch)return draftTail;
    if(!restored)return Promise.resolve();
    const epoch=draftEpoch;
    let request;
    try{
      request={action:'draft',project:project(),thumbnail:thumbnail(),name:workName(),customName:!!$s('#creativeWorkName').value.trim()};
    }catch{
      draftStatus('草稿预览生成失败',true);
      return draftTail;
    }
    draftPending++;draftStatus('正在保存草稿…');
    queuedEpoch=epoch;
    const job=draftTail.then(async()=>{
      if(epoch<savedEpoch)return;
      try{
        const r=await ripple.creativeLibrary(request);
        if(!r?.ok)throw Error(r?.error||'本地草稿保存失败');
        savedEpoch=epoch;
        if(epoch===draftEpoch)draftStatus('草稿已保存');
      }catch(e){
        if(queuedEpoch===epoch)queuedEpoch=savedEpoch;
        if(epoch===draftEpoch)draftStatus(e.message,true);
      }
    });
    draftTail=job.finally(()=>{draftPending--;});return draftTail;
  }
  async function beforeReplace(){
    finishDrag(false);
    await flushDraft();
    if(draftEpoch>savedEpoch)throw Error('当前草稿尚未保存，请先处理草稿提示');
  }
  function undo(delta){
    if(busy||!opened||gallery||finishDrag(true))return;
    const h=edits.inspect();
    if(!(delta<0?h.undo:h.redo))return;
    design=edits.move(delta);cover=edits.attachment();coverData=cover?.src||'';
    savePrefs();queueDraft();sync();
  }
  function resetEdits(){edits=C.history(design,48,cover);}
  async function showGallery(show=true){
    if(busy)return;finishDrag(false);const ticket=++galleryRevision;gallery=show;$s('.creative-body').hidden=gallery;$s('#creativeGallery').hidden=!gallery;$s('#creativeGalleryToggle').setAttribute('aria-pressed',String(gallery));$s('#creativeGalleryToggle').textContent=gallery?'返回编辑':'作品集';
    if(gallery){cancelAnimationFrame(previewRaf);previewRaf=0;}
    sync();
    UiMotion.content($s(gallery?'#creativeGallery':'.creative-body'),gallery?1:-1);
    if(!gallery){setStatus('可继续编辑当前作品');return;}
    setStatus('只保存在这台电脑上');
    $s('#creativeWorks').replaceChildren();$s('#creativeLibraryInfo').textContent='正在打开本地作品…';
    try{
      const r=await ripple.creativeLibrary({action:'list'});if(!opened||!gallery||ticket!==galleryRevision)return;if(!r?.ok)throw Error(r?.error||'作品集读取失败');
      $s('#creativeLibraryInfo').textContent=`${r.works.length} / ${r.limit} 件作品 · ${(r.bytes/1048576).toFixed(1)} MB / ${Math.round(r.maxBytes/1048576)} MB · 保存在此设备`;
      if(!r.works.length){const p=document.createElement('p');p.className='creative-empty';p.textContent='还没有收藏的画面。返回编辑，给作品起个名字，再存入作品集。';$s('#creativeWorks').append(p);}
      for(const entry of r.works){
        const card=document.createElement('article');card.className='creative-work';card.dataset.work=entry.id;

        const img=document.createElement(entry.thumbnail?'img':'div');
        if(entry.thumbnail){img.src=entry.thumbnail;img.alt=entry.name;img.loading='lazy';}
        else{img.className='creative-placeholder';img.textContent='暂无预览';}
        const heading=document.createElement('h4');heading.textContent=entry.name;const time=document.createElement('time');time.textContent=new Date(entry.updatedAt).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
        if(entry.unavailable)time.textContent+=' · '+entry.unavailable;
        const buttons=document.createElement('div');for(const [label,action]of [['继续编辑','edit'],['展映','present'],['移除','remove']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.workAction=action;b.setAttribute('aria-label',label+'：'+entry.name);buttons.append(b);}card.append(img,heading,time,buttons);$s('#creativeWorks').append(card);
      }
    }catch(e){if(opened&&gallery&&ticket===galleryRevision)$s('#creativeLibraryInfo').textContent=e.message;}
  }
  async function keepWork(){
    if(busy||!background||gallery)return;busy=true;sync();setStatus('正在存入本地作品集…');
    try{const r=await ripple.creativeLibrary({action:'save',project:project(),thumbnail:thumbnail(),name:workName()});if(!r?.ok)throw Error(r?.error||'作品保存失败');if(opened)setStatus('已存入作品集 · 可以继续编辑，或打开作品集展映');}
    catch(e){if(opened)setStatus(e.message);}finally{busy=false;if(opened)sync();}
  }
  async function workAction(e){
    const b=e.target.closest('[data-work-action]');if(!b||busy)return;const card=b.closest('[data-work]'),id=card.dataset.work,action=b.dataset.workAction;
    if(action==='remove'&&b.dataset.confirm!=='yes'){b.dataset.confirm='yes';b.textContent='确认移除';b.title='再次点击只移除此设备中的这件作品';return;}
    busy=true;sync();const ticket=++revision;
    try{
      if(action==='remove'){const r=await ripple.creativeLibrary({action:'remove',id});if(!r?.ok)throw Error(r?.error||'移除失败');busy=false;if(opened){await showGallery();$s('#creativeGalleryToggle').focus({preventScroll:true});}return;}

      const r=await ripple.creativeLibrary({action:'load',id});
      if(!r?.ok)throw Error(r?.error||'作品打开失败');
      const work=await decodeWork(r.project,r.entry.name);
      if(ticket!==revision||!opened)return;
      if(action==='present'){
        busy=false;
        await showGallery(false);
        present(true,work);
      }else{
        await beforeReplace();
        if(ticket!==revision||!opened)return;
        applyWork(work);
        busy=false;
        await showGallery(false);
        focusText();
      }
    }catch(error){if(opened)setStatus(error.message+'，当前编辑已保留');}finally{busy=false;if(opened)sync();}
  }
  function focusText(){
    view.select('text');
    $s(design.template==='lyric'?'#creativeQuote':'#creativeTitle').focus();
  }
  function savePrefs(){try{const {template,format,tone,position,font,shade,zoom,panX,panY,showCredit}=design;localStorage.setItem('ripple-creative-prefs',JSON.stringify({template,format,tone,position,font,shade,zoom,panX,panY,showCredit}));localStorage.setItem('ripple-creative-desk',JSON.stringify(deskPrefs));}catch{setStatus('偏好未能保存，当前编辑不受影响');}}
  function image(data){return new Promise((resolve,reject)=>{const img=new Image(),timer=setTimeout(()=>{img.src='';reject(Error('图片加载超时'));},6000);img.onload=()=>{clearTimeout(timer);img.width&&img.height?resolve(img):reject(Error('画面数据无法读取'));};img.onerror=()=>{clearTimeout(timer);reject(Error('画面数据无法读取'));};img.src=data;});}
  async function artwork(track){
    try{
      let src=RecordArt.artwork(track||{});if(src.startsWith('file:'))src=await ripple.mediaArtwork(src);if(!src)return '';
      if(!src.startsWith('data:'))return '';
      const img=await image(src),c=document.createElement('canvas'),size=600;c.width=size;c.height=size;const width=img.naturalWidth||img.width,height=img.naturalHeight||img.height,scale=Math.max(size/width,size/height);c.getContext('2d').drawImage(img,(size-width*scale)/2,(size-height*scale)/2,width*scale,height*scale);return c.toDataURL('image/png');
    }catch{return '';}
  }
  function sync(){
    for(const el of dialog.querySelectorAll('[data-design]')){const key=el.dataset.design;if(el.type==='checkbox')el.checked=design[key];else el.value=design[key];el.disabled=busy;}
    for(const b of dialog.querySelectorAll('[data-template]'))b.setAttribute('aria-pressed',String(b.dataset.template===design.template));
    $s('#creativeDeskClock').checked=deskPrefs.clock;$s('#creativeDeskNote').value=deskPrefs.note;
    $s('#creativeQuote').closest('label').hidden=design.template!=='lyric';
    $s('#creativeTitle').closest('label').hidden=design.template==='lyric';
    $s('#creativeSource').textContent=sourceSize?`取景 ${sourceSize.width} × ${sourceSize.height} · 输出 ${C.FORMATS[design.format].join(' × ')}`:'取景后开始创作，也可以打开工程';
    $s('#creativeCapture').disabled=busy;
    $s('#creativeWorkName').disabled=busy;
    $s('#creativeDraftRetry').disabled=busy;
    $s('#creativeFillSong').disabled=busy;
    for(const b of dialog.querySelectorAll('[data-template]'))b.disabled=busy;
    const sleeve=$s('[data-template="sleeve"]');sleeve.disabled=busy||!cover;sleeve.title=cover?'':'当前封面暂不可用，可先选择留白壁纸或歌词画笺';
    $s('#creativeStage').setAttribute('aria-busy',String(busy));
    const h=edits.inspect();$s('#creativeUndo').disabled=busy||gallery||!h.undo;$s('#creativeRedo').disabled=busy||gallery||!h.redo;
    $s('#creativeKeep').disabled=busy||gallery||!background;$s('#creativeImport').disabled=busy||gallery;$s('#creativeGalleryToggle').disabled=busy;
    for(const b of dialog.querySelectorAll('[data-work-action]'))b.disabled=busy;
    for(const b of dialog.querySelectorAll('[data-needs-image]'))b.disabled=busy||gallery||!background;
    $s('#creativePresent').disabled=busy||gallery;
    $s('#creativeClose').disabled=busy;
    for(const id of ['creativeUndo','creativeRedo','creativeImport','creativePresent','creativeSaveProject','creativeExport'])$s('#'+id).hidden=gallery;
    for(const o of dialog.querySelectorAll('output[data-for]')){
      const key=o.dataset.for;
      o.value=design[key]+'%';
      const slider=$s('[data-design='+key+']');
      slider.style.setProperty('--position',(design[key]-slider.min)/(slider.max-slider.min)*100+'%');
    }
    requestPaint();
  }
  function requestPaint(){
    if(!opened||gallery||previewRaf)return;
    previewRaf=requestAnimationFrame(()=>{
      previewRaf=0;
      if(!opened||gallery)return;
      const area=$s('.creative-space'),[w,h]=C.FORMATS[design.format];
      const width=Math.max(1,Math.min(area.clientWidth,area.clientHeight*w/h));
      const wrap=$s('.creative-preview-wrap');
      wrap.style.width=width+'px';
      wrap.style.height=width*h/w+'px';
      const quality=Math.min(1920,Math.max(1100,Math.ceil(Math.max(width,width*h/w)*devicePixelRatio)));

      const {truncated}=C.paint(canvas,design,background,cover,quality);
      const hint=$s('#creativeTruncation'),labels={title:'标题',quote:'短句',subtitle:'副标题',note:'落款'};
      const text=truncated.length?truncated.map(key=>labels[key]).join('、')+'有省略':'';
      if(hint.textContent!==text)hint.textContent=text;
      hint.hidden=!text;
      const crop=background&&C.crop(background.width,background.height,w,h,design);
      canvas.dataset.panAxes=crop&&((background.width-crop.width>=.01?'x':'')+(background.height-crop.height>=.01?'y':''))||'none';
      paintCount++;
      // Small previews use the current palette and framing. Redraw only
      // for changes visible in the template picker, never on a clock tick.
      const next=JSON.stringify({...design,template:null});
      if(view.active()==='picture'&&!canvas.hasAttribute('data-dragging')&&background&&(next!==thumbKey||cover!==thumbCover||background!==thumbScene)){
        thumbScene=background;thumbCover=cover;thumbKey=next;
        for(const b of dialog.querySelectorAll('[data-template]')){
          C.paint(b.querySelector('canvas'),{...design,template:b.dataset.template},background,cover,300);
        }
      }
    });
  }
  function bindFraming(){
    let drag=null;
    function settle(cancel=false){
      if(!drag)return;
      const before=drag.start;
      drag=null;
      canvas.removeAttribute('data-dragging');
      if(cancel){design=before;sync();}
      else if(before.panX!==design.panX||before.panY!==design.panY)changed();
    }
    canvas.addEventListener('pointerdown',event=>{
      if(busy||gallery||drag||event.button!==0||!background)return;
      const rect=canvas.getBoundingClientRect();
      const [w,h]=C.FORMATS[design.format];
      const crop=C.crop(background.width,background.height,w,h,design);
      const x=background.width-crop.width,y=background.height-crop.height;
      if(!rect.width||!rect.height||(x<.01&&y<.01))return;
      event.preventDefault();
      const dx=x<.01?0:100*crop.width/(x*rect.width);
      const dy=y<.01?0:100*crop.height/(y*rect.height);
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,dx,dy,start:design};
      canvas.setPointerCapture(drag.id);
      canvas.dataset.dragging='';
      // Flush an earlier edit before starting a new, cancellable gesture.
      void flushDraft();
    });
    canvas.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      const {start,x,y,dx,dy}=drag;
      const panX=Math.round(start.panX-(event.clientX-x)*dx);
      const panY=Math.round(start.panY-(event.clientY-y)*dy);
      design=C.normalize({...start,panX,panY});
      for(const id of ['panX','panY']){
        $s('[data-design='+id+']').value=design[id];
        $s('[data-for='+id+']').value=design[id]+'%';
        $s('[data-design='+id+']').style.setProperty('--position',design[id]+'%');
      }
      requestPaint();
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture']){
      canvas.addEventListener(event,e=>{
        if(e.pointerId===drag?.id)settle(event!=='pointerup');
      });
    }
    return cancel=>{
      if(!drag)return false;
      const id=drag.id;
      settle(cancel);
      if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
      return true;
    };
  }
  function updateVisuals(){
    const paused=opened&&!capturing||desk&&staticDesk,video=document.querySelector('#wallpaperVideo');if(paused){if(video&&!video.paused){resumeVideo=true;video.pause();}}else if(resumeVideo&&!document.hidden){resumeVideo=false;video?.play().catch(()=>{});}
    ListeningStudio.sync();syncVisualRendererVisibility();if(paused)stopRenderLoop();else startRenderLoop();
  }
  async function capture(){

    if(busy||!opened||gallery)return;
    busy=true;const ticket=++revision,track=current();sync();
    try{
      await beforeReplace();
      if(ticket!==revision||!opened)return;
      capturing=true;setStatus('正在取景当前场景…');
      window.SceneTransitions?.cancel();
      document.body.classList.add('creative-capture');updateVisuals();
      // Capture a composited frame after resetting the crossfade.
      await new Promise(r=>requestAnimationFrame(r));
      draw(performance.now(),true);
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const result=await ripple.creativeCapture();document.body.classList.remove('creative-capture');capturing=false;updateVisuals();if(!result?.ok)throw Error(result?.error||'取景失败，请重试');
      const bg=await image(result.image);if(ticket!==revision||!opened)return;
      const art=await artwork(track),decodedArt=art?await image(art):null;if(ticket!==revision||!opened)return;
      background=bg;backgroundData=result.image;sourceSize={width:bg.width,height:bg.height};createdAt=new Date().toISOString();coverData=art;cover=decodedArt;
      if(!cover&&design.template==='sleeve')design={...design,template:'quiet'};
      resetEdits();queueDraft();
      setStatus('已定格当前场景 · 调整构图后可导出');
    }catch(error){if(ticket===revision&&opened)setStatus(error.message);}
    finally{
      document.body.classList.remove('creative-capture');capturing=false;busy=false;updateVisuals();if(opened)sync();
    }
  }
  function project(){return C.project({schema:C.SCHEMA,version:1,design,background:backgroundData,cover:coverData,createdAt});}
  async function save(kind){
    if(busy||!background)return;busy=true;sync();setStatus(kind==='png'?'正在准备导出画面…':'正在准备可编辑工程…');
    try{
      let data;if(kind==='png'){const full=document.createElement('canvas');C.paint(full,design,background,cover);data=await new Promise((resolve,reject)=>full.toBlob(blob=>{if(!blob)return reject(Error('图片编码失败'));const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('图片读取失败'));reader.readAsDataURL(blob);},'image/png'));full.width=full.height=1;}else data=project();
      const result=await ripple.creativeSave({kind,data});if(!opened)return;
      setStatus(result?.ok?'已保存 '+result.fileName:result?.canceled?'已取消导出，编辑内容保留':result?.error||'保存失败，请重试');
    }catch(error){if(opened)setStatus(error.message);}
    finally{busy=false;if(opened)sync();}
  }
  async function importProject(){
    if(busy)return;busy=true;sync();setStatus('选择一个氛围工程…');const ticket=++revision;
    try{
      const result=await ripple.creativeOpen();if(ticket!==revision||!opened)return;
      if(!result?.ok){setStatus(result?.canceled?'已取消打开，当前编辑保留':result?.error||'工程读取失败');return;}
      await loadProject(result.project,ticket);
    }catch(error){if(opened)setStatus(error.message+'，当前编辑已保留');}
    finally{busy=false;if(opened)sync();}
  }

  // Decode both images before touching the active draft, its history or its name.
  async function decodeWork(raw,name=''){
    const p=C.project(raw);
    const [bg,art]=await Promise.all([image(p.background),p.cover?image(p.cover):null]);
    return {p,bg,art,name};
  }
  function applyWork({p,bg,art,name},fromDraft=false){
    design=p.design;background=bg;cover=art;
    backgroundData=p.background;coverData=p.cover;createdAt=p.createdAt;
    sourceSize={width:bg.width,height:bg.height};
    $s('#creativeWorkName').value=name;
    resetEdits();
    if(!fromDraft){savePrefs();queueDraft();}
    sync();
  }
  async function loadProject(raw,ticket=++revision){
    const work=await decodeWork(raw);
    if(ticket!==revision||!opened)return false;
    await beforeReplace();
    if(ticket!==revision||!opened)return false;
    applyWork(work);
    setStatus('工程已打开 · 文字与构图均可继续编辑');
    return true;
  }
  function songText(value){
    if(typeof value!=='string')return '';
    // Player metadata can fall back to a full path. Never insert it as artwork text.
    return /(?:[a-z]:[\\/]|\\\\|(?:file|https?|stream):\/\/|^\s*\/(?:Users|home|mnt)\/)/i.test(value)?'':value;
  }
  async function fillSong(){
    if(busy)return;
    const t=current();
    if(!t)return setStatus('先选择一首歌曲，也可以直接输入自己的文字');
    const ticket=++revision,at=lyricIndexAt(MusicSpace.clock()-ListeningTools.offset()/1000);
    const next=C.normalize({...design,title:songText(t.title),subtitle:[t.artist,t.album].map(songText).filter(Boolean).join(' / '),quote:songText(state.lyrics[at]?.text)});
    busy=true;sync();
    try{
      const data=await artwork(t);
      const art=data===coverData?cover:data?await image(data):null;
      if(ticket!==revision||!opened)return;
      if(!art&&next.template==='sleeve')next.template='quiet';
      design=next;cover=art;coverData=data;
      changed();
      setStatus(cover?'已带入当前歌曲与歌词，可自由修改':'已带入歌曲与歌词 · 当前封面暂不可用');
    }catch{setStatus('歌曲封面无法读取，当前编辑已保留');}
    finally{busy=false;if(opened)sync();}
  }
  async function restoreDraft(){
    if(busy||!opened||background)return;
    busy=true;sync();setStatus('正在恢复上次草稿…');const ticket=++revision;
    try{
      const r=await ripple.creativeLibrary({action:'draft'});
      if(!r?.ok)throw Error(r?.error||'草稿读取失败');
      const work=r.project?await decodeWork(r.project,r.entry?.customName?r.entry.name:''):null;
      if(ticket!==revision||!opened)return;
      restored=true;
      if(work)applyWork(work,true);
      draftStatus(work?'已恢复上次草稿':'本机草稿');
      setStatus(work?'继续上次编辑':'取景后开始创作');
    }catch(e){
      if(opened){setStatus(e.message+' · 可重试恢复或重新取景');draftStatus('旧草稿已保留',true);}
    }finally{busy=false;if(opened)sync();}
  }
  async function retryDraft(){
    if(busy)return;
    if(!restored&&!background){
      await restoreDraft();
      if(restored&&!background&&!gallery)await capture();
      return;
    }
    // Only an explicit “替换旧草稿” may replace a draft that failed to load.
    restored=true;
    await flushDraft();
  }
  async function open(selected=null){
    init();if(desk)leaveDesk();if(opened)return;
    closePanel();closePlayQueue();ListeningStudio.closeMenu();
    returnFocus=document.activeElement;
    opened=true;
    dialog.setAttribute('data-preparing','');
    dialog.showModal();
    document.body.classList.add('creative-editing');

    updateVisuals();sync();
    if(selected){
      busy=true;sync();
      try{await beforeReplace();applyWork(selected);setStatus('已打开展映作品，可继续编辑');}
      catch(e){setStatus(e.message+'，当前编辑已保留');}
      finally{busy=false;sync();}
    }else if(!restored&&!background)await restoreDraft();
    else if(background)setStatus('继续上次编辑');
    if(!opened)return;
    if(restored&&!background&&!gallery)await capture();
    if(!opened)return;
    dialog.removeAttribute('data-preparing');
    finishFlight=UiMotion.presentSheet(null,dialog);
    if(gallery)await showGallery(true);
    else if(selected)focusText();
    else view.select(view.active(),true);
    requestPaint();
  }
  function close(){
    if(!opened||capturing||busy)return;
    finishDrag(false);
    finishFlight?.();finishFlight=null;
    void flushDraft();opened=false;++revision;++galleryRevision;cancelAnimationFrame(previewRaf);previewRaf=0;dialog.close();document.body.classList.remove('creative-editing');updateVisuals();if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
  }
  function clock(){
    clearTimeout(clockTimer);clockTimer=0;if(!desk||staticDesk||!deskPrefs.clock||document.hidden)return;
    const now=new Date();document.querySelector('#creativeClockTime').textContent=now.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});document.querySelector('#creativeClockDate').textContent=now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});
    clockTimer=setTimeout(clock,60010-Date.now()%60000);
  }

  function present(artworkOnly=false,work=null){
    if(capturing||busy||artworkOnly&&!background&&!work)return;
    init();
    const art=document.querySelector('#creativeDeskArt'),picture=work?.p.design||design;
    if(artworkOnly)C.paint(art,picture,work?work.bg:background,work?work.art:cover,2560);
    staticDesk=artworkOnly===true;desk=true;deskWork=work;art.hidden=!staticDesk;
    close();closePanel();closePlayQueue();ListeningStudio.closeMenu();
    document.body.classList.add('creative-desk');document.body.classList.toggle('creative-static-desk',staticDesk);
    const d=document.querySelector('#creativeDesk');d.hidden=false;
    d.style.backgroundColor=staticDesk?(picture.tone==='dark'?'#171a18':'#f4f1e9'):'';
    document.querySelector('#creativeClock').hidden=staticDesk||!deskPrefs.clock;
    document.querySelector('#creativeDeskCaption').textContent=staticDesk?'':deskPrefs.note;
    document.querySelector('#creativeDeskMode').textContent=staticDesk?'作品展映 · Esc 返回':'场景展映 · Esc 返回';
    document.querySelector('#creativeDeskMake').textContent=staticDesk?'继续编辑':'取景创作';
    document.querySelector('#creativeDeskExit').focus({preventScroll:true});clock();updateVisuals();
  }
  function leaveDesk(){if(!desk)return;deskWork=null;desk=false;staticDesk=false;clearTimeout(clockTimer);clockTimer=0;document.body.classList.remove('creative-desk','creative-static-desk');document.querySelector('#creativeDesk').hidden=true;const art=document.querySelector('#creativeDeskArt');art.width=art.height=1;updateVisuals();document.querySelector('#creativeOpen')?.focus({preventScroll:true});}
  function keyboard(e){
    if(!opened&&!desk)return false;
    if(e.isComposing||e.keyCode===229||dialog?.querySelector('select:open'))return true;
    if(e.key==='Escape'){
      e.preventDefault();e.stopPropagation();
      if(desk)leaveDesk();
      else if(finishDrag(true))return true;
      else if(gallery){void showGallery(false);$s('#creativeGalleryToggle').focus();}
      else close();
      return true;
    }
    if(opened&&view.step(e)){requestPaint();return true;}
    if(opened){if(e.key==='Tab')trapOverlayFocus(e,dialog);if((e.ctrlKey||e.metaKey)&&!e.altKey&&['z','y'].includes(e.key.toLowerCase())&&!e.target?.closest('input:not([type=range],[type=checkbox]),textarea,[contenteditable=true]')){e.preventDefault();undo(e.key.toLowerCase()==='y'||e.shiftKey?1:-1);}return true;}
    if(e.key==='Tab'){trapOverlayFocus(e,document.querySelector('#creativeDesk'));return true;}
    if(e.target?.closest('button')&&['Enter',' '].includes(e.key))return false;
    e.preventDefault();return true;
  }
  function init(){
    if(ready)return;
    view=CreativeLayout.create();
    dialog=view.dialog;
    canvas=$s('#creativePreview');
    status=$s('#creativeStatus');
    finishDrag=bindFraming();
    new ResizeObserver(requestPaint).observe($s('.creative-space'));
    dialog.querySelector('[role=tablist]').addEventListener('click',requestPaint);
    ready=true;
    $s('#creativeClose').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    $s('#creativeCapture').onclick=capture;$s('#creativeImport').onclick=importProject;$s('#creativeFillSong').onclick=fillSong;
    $s('#creativeExport').onclick=()=>save('png');$s('#creativeSaveProject').onclick=()=>save('project');$s('#creativePresent').onclick=()=>present();$s('#creativeArtworkPresent').onclick=()=>present(true);
    $s('#creativeUndo').onclick=()=>undo(-1);$s('#creativeRedo').onclick=()=>undo(1);$s('#creativeDraftRetry').onclick=retryDraft;$s('#creativeKeep').onclick=keepWork;$s('#creativeGalleryToggle').onclick=()=>showGallery(!gallery);$s('#creativeWorks').onclick=workAction;
    document.querySelector('#creativeDeskExit').onclick=leaveDesk;
    document.querySelector('#creativeDeskMake').onclick=async()=>{
      const wasStatic=staticDesk,selected=deskWork,hadBackground=!!background;
      leaveDesk();await open(selected);
      if(!wasStatic&&hadBackground)await capture();
    };
    $s('#creativeWorkName').addEventListener('input',queueDraft);
    dialog.addEventListener('input',e=>{const key=e.target.dataset.design;if(key&&!busy){design=C.normalize({...design,[key]:e.target.type==='checkbox'?e.target.checked:e.target.type==='range'?Number(e.target.value):e.target.value});changed(e.target.matches('select,[type=checkbox]')?'':key);}else if(e.target.id==='creativeDeskClock'||e.target.id==='creativeDeskNote'){deskPrefs={clock:$s('#creativeDeskClock').checked,note:$s('#creativeDeskNote').value};savePrefs();}});
    dialog.addEventListener('click',e=>{const b=e.target.closest('[data-template]');if(b&&!busy){design.template=b.dataset.template;changed();}});
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&opened){finishDrag(false);void flushDraft();}if(desk)clock();updateVisuals();});
    // Own keyboard input before stage/queue capture listeners can act on it.
    window.addEventListener('keydown',e=>{if((opened||desk)&&keyboard(e))e.stopImmediatePropagation();},true);
  }
  window.CreativeStudio={get capturing(){return capturing;},init,open,close,capture,present,leaveDesk,keyboard,project,loadProject,flushDraft,renderPaused:()=>opened&&!capturing||desk&&staticDesk,sceneRequested:()=>capturing||desk&&!staticDesk,inspect:()=>({opened,capturing,busy,desk,staticDesk,gallery,section:view?.active(),draftTimer:Boolean(draftTimer),draftPending,draftEpoch,savedEpoch,history:edits.inspect(),previewRaf,clockTimer:Boolean(clockTimer),paintCount,sourceSize,design:{...design},hasBackground:!!background,hasCover:!!cover})};
})();
