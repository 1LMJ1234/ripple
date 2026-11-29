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
  const $s=s=>dialog.querySelector(s);
  const current=()=>state.tracks[state.current];
  function setStatus(text){status.textContent=text;}
  function draftStatus(text,failed=false){$s('#creativeDraftStatus').textContent=text;$s('#creativeDraftRetry').hidden=!failed;}
  function thumbnail(){const c=document.createElement('canvas');C.paint(c,design,background,cover,320);const data=c.toDataURL('image/png');c.width=c.height=1;return data;}
  function changed(key=''){edits.push(design,key);savePrefs();queueDraft();sync();}
  function queueDraft(){
    if(!background)return;++draftEpoch;clearTimeout(draftTimer);draftStatus('修改待保存');draftTimer=setTimeout(()=>{draftTimer=0;void flushDraft();},1200);
  }
  function flushDraft(){
    clearTimeout(draftTimer);draftTimer=0;if(!background||draftEpoch<=savedEpoch||draftEpoch<=queuedEpoch)return draftTail;
    const epoch=draftEpoch,p=project(),thumb=thumbnail();draftPending++;draftStatus('正在保存草稿…');
    queuedEpoch=epoch;
    const job=draftTail.then(async()=>{
      // A queued older snapshot must never become the final saved draft.
      if(epoch<savedEpoch)return;
      try{const r=await ripple.creativeLibrary({action:'draft',project:p,thumbnail:thumb,name:p.design.title||p.design.quote||'自动草稿'});if(!r?.ok)throw Error(r?.error||'本地草稿保存失败');savedEpoch=epoch;if(epoch===draftEpoch)draftStatus('草稿已保存');}
      catch(e){if(queuedEpoch===epoch)queuedEpoch=savedEpoch;if(epoch===draftEpoch)draftStatus(e.message,true);}
    });
    draftTail=job.finally(()=>{draftPending--;});return draftTail;
  }
  function undo(delta){if(busy||!opened||gallery)return;design=edits.move(delta);savePrefs();queueDraft();sync();}
  function resetEdits(){edits=C.history(design);}
  async function showGallery(show=true){
    if(busy)return;const ticket=++galleryRevision;gallery=show;$s('.creative-body').hidden=gallery;$s('#creativeGallery').hidden=!gallery;$s('#creativeGalleryToggle').setAttribute('aria-pressed',String(gallery));$s('#creativeGalleryToggle').textContent=gallery?'返回编辑':'作品集';
    if(gallery){cancelAnimationFrame(previewRaf);previewRaf=0;}
    sync();if(!gallery)return;
    $s('#creativeWorks').replaceChildren();$s('#creativeLibraryInfo').textContent='正在打开本地作品…';
    try{
      const r=await ripple.creativeLibrary({action:'list'});if(!opened||!gallery||ticket!==galleryRevision)return;if(!r?.ok)throw Error(r?.error||'作品集读取失败');
      $s('#creativeLibraryInfo').textContent=`${r.works.length} / ${r.limit} 件作品 · ${(r.bytes/1048576).toFixed(1)} MB / ${Math.round(r.maxBytes/1048576)} MB · 保存在此设备`;
      if(!r.works.length){const p=document.createElement('p');p.className='creative-empty';p.textContent='还没有收藏的画面。返回编辑，给作品起个名字，再存入作品集。';$s('#creativeWorks').append(p);}
      for(const entry of r.works){
        const card=document.createElement('article');card.className='creative-work';card.dataset.work=entry.id;
        const img=document.createElement('img');img.src=entry.thumbnail;img.alt=entry.name;img.loading='lazy';
        const heading=document.createElement('h4');heading.textContent=entry.name;const time=document.createElement('time');time.textContent=new Date(entry.updatedAt).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
        const buttons=document.createElement('div');for(const [label,action]of [['继续编辑','edit'],['展映','present'],['移除','remove']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.workAction=action;b.setAttribute('aria-label',label+'：'+entry.name);buttons.append(b);}card.append(img,heading,time,buttons);$s('#creativeWorks').append(card);
      }
    }catch(e){if(opened&&gallery&&ticket===galleryRevision)$s('#creativeLibraryInfo').textContent=e.message;}
  }
  async function keepWork(){
    if(busy||!background||gallery)return;busy=true;sync();setStatus('正在存入本地作品集…');
    try{const r=await ripple.creativeLibrary({action:'save',project:project(),thumbnail:thumbnail(),name:$s('#creativeWorkName').value||design.title||design.quote||'未命名作品'});if(!r?.ok)throw Error(r?.error||'作品保存失败');if(opened)setStatus('已存入作品集 · 可以继续编辑，或打开作品集展映');}
    catch(e){if(opened)setStatus(e.message);}finally{busy=false;if(opened)sync();}
  }
  async function workAction(e){
    const b=e.target.closest('[data-work-action]');if(!b||busy)return;const card=b.closest('[data-work]'),id=card.dataset.work,action=b.dataset.workAction;
    if(action==='remove'&&b.dataset.confirm!=='yes'){b.dataset.confirm='yes';b.textContent='确认移除';b.title='再次点击只移除此设备中的这件作品';return;}
    busy=true;sync();const ticket=++revision;
    try{
      if(action==='remove'){const r=await ripple.creativeLibrary({action:'remove',id});if(!r?.ok)throw Error(r?.error||'移除失败');busy=false;if(opened){await showGallery();$s('#creativeGalleryToggle').focus({preventScroll:true});}return;}
      await flushDraft();const r=await ripple.creativeLibrary({action:'load',id});if(!r?.ok)throw Error(r?.error||'作品打开失败');if(ticket!==revision||!opened)return;
      await loadProject(r.project,ticket);busy=false;await showGallery(false);$s('#creativeWorkName').value=r.entry.name;if(action==='present')present(true);else $s(design.template==='lyric'?'#creativeQuote':'#creativeTitle').focus({preventScroll:true});
    }catch(error){if(opened)setStatus(error.message+'，当前编辑已保留');}finally{busy=false;if(opened)sync();}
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
    for(const b of dialog.querySelectorAll('[data-needs-image]'))b.disabled=busy||!background;
    $s('#creativeCapture').disabled=busy;$s('#creativeImport').disabled=busy;$s('#creativeFillSong').disabled=busy;
    const sleeve=$s('[data-template="sleeve"]');sleeve.disabled=busy||!cover;sleeve.title=cover?'':'当前封面暂不可用，可先选择留白壁纸或歌词画笺';
    $s('#creativeStage').setAttribute('aria-busy',String(busy));
    const h=edits.inspect();$s('#creativeUndo').disabled=busy||gallery||!h.undo;$s('#creativeRedo').disabled=busy||gallery||!h.redo;
    $s('#creativeKeep').disabled=busy||gallery||!background;$s('#creativeImport').disabled=busy||gallery;$s('#creativeGalleryToggle').disabled=busy;
    for(const b of dialog.querySelectorAll('[data-work-action]'))b.disabled=busy;
    for(const b of dialog.querySelectorAll('[data-needs-image]'))b.disabled=busy||gallery||!background;
    $s('#creativePresent').disabled=busy||gallery;
    $s('#creativeClose').disabled=busy;
    for(const id of ['creativeUndo','creativeRedo','creativeImport','creativePresent','creativeSaveProject','creativeExport'])$s('#'+id).hidden=gallery;
    for(const o of dialog.querySelectorAll('output[data-for]'))o.value=design[o.dataset.for]+(o.dataset.for==='shade'?'%':'');
    requestPaint();
  }
  function requestPaint(){if(!opened||gallery||previewRaf)return;previewRaf=requestAnimationFrame(()=>{previewRaf=0;if(!opened||gallery)return;const stage=$s('#creativeStage'),style=getComputedStyle(stage),padding=parseFloat(style.paddingLeft)||0,[w,h]=C.FORMATS[design.format],width=Math.max(1,Math.min(stage.clientWidth-padding*2,(stage.clientHeight-padding*2-40)*w/h)),wrap=$s('.creative-preview-wrap');wrap.style.width=width+'px';wrap.style.height=width*h/w+'px';C.paint(canvas,design,background,cover,1100);paintCount++;});}
  function updateVisuals(){
    const paused=opened&&!capturing||desk&&staticDesk,video=document.querySelector('#wallpaperVideo');if(paused){if(video&&!video.paused){resumeVideo=true;video.pause();}}else if(resumeVideo&&!document.hidden){resumeVideo=false;video?.play().catch(()=>{});}
    ListeningStudio.sync();syncVisualRendererVisibility();if(paused)stopRenderLoop();else startRenderLoop();
  }
  async function capture(){
    if(busy)return;busy=true;capturing=true;const ticket=++revision,track=current();setStatus('正在取景当前场景…');sync();
    document.body.classList.add('creative-capture');updateVisuals();
    try{
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await new Promise(r=>setTimeout(r,180));
      const result=await ripple.creativeCapture();document.body.classList.remove('creative-capture');capturing=false;updateVisuals();if(!result?.ok)throw Error(result?.error||'取景失败，请重试');
      const bg=await image(result.image);if(ticket!==revision||!opened)return;
      const art=await artwork(track),decodedArt=art?await image(art):null;if(ticket!==revision||!opened)return;
      background=bg;backgroundData=result.image;sourceSize={width:result.sourceWidth,height:result.sourceHeight};createdAt=new Date().toISOString();coverData=art;cover=decodedArt;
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
  async function loadProject(raw,ticket=++revision){
    const p=C.project(raw),[bg,art]=await Promise.all([image(p.background),p.cover?image(p.cover):null]);if(ticket!==revision||!opened)return false;
    design=p.design;background=bg;cover=art;backgroundData=p.background;coverData=p.cover;createdAt=p.createdAt;sourceSize={width:bg.width,height:bg.height};resetEdits();savePrefs();queueDraft();sync();setStatus('工程已打开 · 文字与构图均可继续编辑');return true;
  }
  async function fillSong(){
    if(busy)return;const t=current();if(!t)return setStatus('先选择一首歌曲，也可以直接输入自己的文字');const ticket=++revision,at=lyricIndexAt(MusicSpace.clock()-ListeningTools.offset()/1000);
    design.title=t.title||'';design.subtitle=[t.artist,t.album].filter(Boolean).join(' / ');design.quote=state.lyrics[at]?.text||'';busy=true;sync();
    try{const art=await artwork(t);if(ticket!==revision||!opened)return;coverData=art;cover=art?await image(art):null;changed();setStatus(cover?'已带入当前歌曲与歌词，可自由修改':'已带入歌曲与歌词 · 当前封面暂不可用');}finally{busy=false;if(opened)sync();}
  }
  async function open(){
    init();if(desk)leaveDesk();if(opened)return;
    closePanel();closePlayQueue();ListeningStudio.closeMenu();returnFocus=document.activeElement;opened=true;dialog.showModal();document.body.classList.add('creative-editing');
    updateVisuals();sync();if(!restored){
      busy=true;sync();setStatus('正在恢复上次草稿…');const ticket=++revision;
      try{const r=await ripple.creativeLibrary({action:'draft'});if(ticket!==revision||!opened)return;if(!r?.ok)throw Error(r?.error||'草稿读取失败');if(r.project){await loadProject(r.project,ticket);draftStatus('已恢复上次草稿');}restored=true;}
      catch(e){if(opened){setStatus(e.message+' · 可重新取景或打开工程');draftStatus('草稿暂不可用',true);restored=true;}}
      finally{busy=false;if(opened)sync();}
      if(!opened)return;
    }
    if(!background)void capture();else setStatus('继续上次编辑 · 文字、封面与取景均已保留');
  }
  function close(){
    if(!opened||capturing||busy)return;void flushDraft();opened=false;++revision;++galleryRevision;cancelAnimationFrame(previewRaf);previewRaf=0;dialog.close();document.body.classList.remove('creative-editing');updateVisuals();if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
  }
  function clock(){
    clearTimeout(clockTimer);clockTimer=0;if(!desk||staticDesk||!deskPrefs.clock||document.hidden)return;
    const now=new Date();document.querySelector('#creativeClockTime').textContent=now.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});document.querySelector('#creativeClockDate').textContent=now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});
    clockTimer=setTimeout(clock,60010-Date.now()%60000);
  }
  function present(artworkOnly=false){
    if(capturing||busy||artworkOnly&&!background)return;init();staticDesk=artworkOnly===true;desk=true;
    const art=document.querySelector('#creativeDeskArt');art.hidden=!staticDesk;if(staticDesk)C.paint(art,design,background,cover,2560);close();closePanel();closePlayQueue();ListeningStudio.closeMenu();document.body.classList.add('creative-desk');document.body.classList.toggle('creative-static-desk',staticDesk);
    const d=document.querySelector('#creativeDesk');d.hidden=false;d.style.backgroundColor=staticDesk?(design.tone==='dark'?'#171a18':'#f4f1e9'):'';document.querySelector('#creativeClock').hidden=staticDesk||!deskPrefs.clock;document.querySelector('#creativeDeskCaption').textContent=staticDesk?'':deskPrefs.note;
    document.querySelector('#creativeDeskMode').textContent=staticDesk?'作品展映 · Esc 返回':'场景展映 · Esc 返回';
    document.querySelector('#creativeDeskMake').textContent=staticDesk?'继续编辑':'取景创作';
    document.querySelector('#creativeDeskExit').focus({preventScroll:true});clock();updateVisuals();
  }
  function leaveDesk(){if(!desk)return;desk=false;staticDesk=false;clearTimeout(clockTimer);clockTimer=0;document.body.classList.remove('creative-desk','creative-static-desk');document.querySelector('#creativeDesk').hidden=true;const art=document.querySelector('#creativeDeskArt');art.width=art.height=1;updateVisuals();document.querySelector('#creativeOpen')?.focus({preventScroll:true});}
  function keyboard(e){
    if(!opened&&!desk)return false;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(desk)leaveDesk();else close();return true;}
    if(opened){if(e.key==='Tab')trapOverlayFocus(e,dialog);if((e.ctrlKey||e.metaKey)&&!e.altKey&&['z','y'].includes(e.key.toLowerCase())&&!e.target?.closest('input,textarea,[contenteditable=true]')){e.preventDefault();undo(e.key.toLowerCase()==='y'||e.shiftKey?1:-1);}return true;}
    if(e.key==='Tab'){trapOverlayFocus(e,document.querySelector('#creativeDesk'));return true;}
    if(e.target?.closest('button')&&['Enter',' '].includes(e.key))return false;
    e.preventDefault();return true;
  }
  function init(){
    if(ready)return;ready=true;dialog=document.createElement('dialog');dialog.id='creativeStudio';dialog.setAttribute('aria-labelledby','creativeHeading');
    dialog.innerHTML=`<header class="creative-header"><div><small>RIPPLE ATELIER</small><h2 id="creativeHeading">氛围工坊</h2></div><div class="creative-draft-state"><span id="creativeDraftStatus" role="status" aria-live="polite">此刻的氛围，留给明天。</span><button id="creativeDraftRetry" type="button" hidden>重试保存</button></div><div class="creative-history" role="group" aria-label="文字与构图历史"><button id="creativeUndo" type="button" title="撤销文字与构图" aria-label="撤销文字与构图">↶</button><button id="creativeRedo" type="button" title="重做文字与构图" aria-label="重做文字与构图">↷</button></div><button id="creativeGalleryToggle" type="button" aria-pressed="false">作品集</button><button id="creativeImport" type="button">打开工程</button><button id="creativeClose" type="button" aria-label="关闭氛围工坊">×</button></header>
      <section id="creativeGallery" aria-label="本地作品集" hidden><header><div><small>COLLECTED MOMENTS</small><h3>留下来的画面</h3><p id="creativeLibraryInfo" role="status"></p></div><p>打开继续创作，或让一幅画陪你安静片刻。</p></header><div id="creativeWorks"></div></section>
      <div class="creative-body"><section id="creativeStage" aria-label="作品预览"><div class="creative-preview-wrap"><canvas id="creativePreview" aria-label="氛围作品画面"></canvas><div class="creative-guides" hidden><span>图标留白参考 · 不会导出</span></div></div><p id="creativeSource"></p></section>
      <aside class="creative-controls" aria-label="构图与文字设置"><section><h3>01 / 选择画面</h3><div class="creative-templates"><button type="button" data-template="quiet"><i aria-hidden="true">◌</i>留白壁纸</button><button type="button" data-template="lyric"><i aria-hidden="true">文</i>歌词画笺</button><button type="button" data-template="sleeve"><i aria-hidden="true">▣</i>封面海报</button></div><button id="creativeCapture" type="button" class="creative-wide">重新取景当前场景</button></section>
      <section><h3>02 / 构图</h3><label>输出比例<select data-design="format" aria-label="作品输出尺寸"><option value="desktop">桌面 · 1920 × 1080</option><option value="wide">宽屏 · 2560 × 1440</option><option value="portrait">竖版 · 1080 × 1920</option><option value="square">方形 · 1080 × 1080</option></select></label><div class="creative-pair"><label>文字位置<select data-design="position"><option value="left">左侧</option><option value="center">居中</option><option value="right">右侧</option></select></label><label>文字明暗<select data-design="tone"><option value="dark">浅色文字</option><option value="light">深色文字</option></select></label></div><label class="creative-check"><input id="creativeGuideToggle" type="checkbox">显示桌面图标留白参考</label>
      <details><summary>取景微调</summary><label>缩放 <output data-for="zoom"></output><input aria-label="取景缩放" type="range" min="100" max="180" data-design="zoom"></label><label>水平取景<input aria-label="水平取景" type="range" min="0" max="100" data-design="panX"></label><label>垂直取景<input aria-label="垂直取景" type="range" min="0" max="100" data-design="panY"></label><label>衬底强度 <output data-for="shade"></output><input aria-label="文字衬底强度" type="range" min="0" max="80" data-design="shade"></label></details></section>
      <section><h3>03 / 文字</h3><button id="creativeFillSong" type="button" class="creative-wide">带入当前歌曲与歌词</button><label>标题<textarea id="creativeTitle" rows="2" maxlength="90" data-design="title"></textarea></label><label hidden>歌词或短句<textarea id="creativeQuote" rows="4" maxlength="240" data-design="quote"></textarea></label><label>副标题<input maxlength="150" data-design="subtitle"></label><label>落款<input maxlength="120" data-design="note" placeholder="日期、地点，或留空"></label><label>字体<select data-design="font"><option value="serif">书页 · 衬线</option><option value="sans">清简 · 无衬线</option></select></label><label class="creative-check"><input type="checkbox" data-design="showCredit">显示 Ripple 小标</label></section>
      <section><h3>04 / 留下这幅作品</h3><label>作品名称<input id="creativeWorkName" maxlength="60" placeholder="留空时使用标题或短句"></label><button id="creativeKeep" type="button" class="creative-wide">存入本地作品集</button><button id="creativeArtworkPresent" type="button" class="creative-wide" data-needs-image>展映这幅作品 ↗</button><p class="creative-help">草稿自动保留最近一次编辑；喜欢的版本请存入作品集。撤销与重做用于本次的文字和构图。</p></section>
      <details><summary>留白展映设置</summary><label class="creative-check"><input id="creativeDeskClock" type="checkbox">场景展映显示时钟</label><label>展映短句<input id="creativeDeskNote" maxlength="80"></label><p>场景展映保留动态场景、时钟与短句；作品展映显示定格的作品，暂停动态场景。Esc 返回。</p></details></aside></div>
      <footer><span id="creativeStatus" role="status" aria-live="polite"></span><button id="creativePresent" type="button">留白展映 ↗</button><button id="creativeSaveProject" type="button" data-needs-image>保存工程</button><button id="creativeExport" type="button" class="creative-primary" data-needs-image>导出 PNG ↗</button></footer>`;
    document.body.append(dialog);canvas=$s('#creativePreview');status=$s('#creativeStatus');
    new ResizeObserver(requestPaint).observe($s('#creativeStage'));
    const host=document.createElement('section');host.id='creativeDesk';host.hidden=true;host.setAttribute('aria-label','留白展映');host.innerHTML='<canvas id="creativeDeskArt" aria-label="正在展映的作品" hidden></canvas><div id="creativeClock"><time id="creativeClockTime"></time><span id="creativeClockDate"></span></div><p id="creativeDeskCaption"></p><div class="creative-desk-tools"><span id="creativeDeskMode">窗口展映 · Esc 返回</span><button id="creativeDeskMake" type="button">取景创作</button><button id="creativeDeskExit" type="button">结束展映 ↗</button></div>';document.body.append(host);
    const entry=document.getElementById('creativeOpen')||document.createElement('button');entry.id='creativeOpen';entry.type='button';entry.className='creative-sidebar-entry';entry.title='氛围工坊：桌面壁纸与轻创作';entry.setAttribute('aria-label','打开氛围工坊');entry.innerHTML='<span aria-hidden="true">◧</span><span>氛围工坊</span>';document.querySelector('.sidebar nav').append(entry);entry.onclick=open;
    const command=document.querySelector('[data-command=creative-studio]')||document.createElement('button');command.dataset.command='creative-studio';command.dataset.keywords='桌面 壁纸 创作 海报 工坊 画笺 导出';command.innerHTML='<i>◧</i><span><strong>打开氛围工坊</strong><small>取景场景，制作壁纸和画笺</small></span>';document.querySelector('#commandList').append(command);
    $s('#creativeClose').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    $s('#creativeCapture').onclick=capture;$s('#creativeImport').onclick=importProject;$s('#creativeFillSong').onclick=fillSong;
    $s('#creativeExport').onclick=()=>save('png');$s('#creativeSaveProject').onclick=()=>save('project');$s('#creativePresent').onclick=()=>present();$s('#creativeArtworkPresent').onclick=()=>present(true);
    $s('#creativeUndo').onclick=()=>undo(-1);$s('#creativeRedo').onclick=()=>undo(1);$s('#creativeDraftRetry').onclick=()=>{void flushDraft();};$s('#creativeKeep').onclick=keepWork;$s('#creativeGalleryToggle').onclick=()=>showGallery(!gallery);$s('#creativeWorks').onclick=workAction;
    document.querySelector('#creativeDeskExit').onclick=leaveDesk;document.querySelector('#creativeDeskMake').onclick=()=>{const wasStatic=staticDesk;leaveDesk();void open().then(()=>{if(!wasStatic)void capture();});};
    $s('#creativeGuideToggle').onchange=e=>$s('.creative-guides').hidden=!e.target.checked;
    dialog.addEventListener('input',e=>{const key=e.target.dataset.design;if(key&&!busy){design=C.normalize({...design,[key]:e.target.type==='checkbox'?e.target.checked:e.target.type==='range'?Number(e.target.value):e.target.value});changed(key);}else if(e.target.id==='creativeDeskClock'||e.target.id==='creativeDeskNote'){deskPrefs={clock:$s('#creativeDeskClock').checked,note:$s('#creativeDeskNote').value};savePrefs();}});
    dialog.addEventListener('click',e=>{const b=e.target.closest('[data-template]');if(b&&!busy){design.template=b.dataset.template;changed();}});
    document.addEventListener('visibilitychange',()=>{if(desk)clock();updateVisuals();});
    // Own keyboard input before stage/queue capture listeners can act on it.
    window.addEventListener('keydown',e=>{if((opened||desk)&&keyboard(e))e.stopImmediatePropagation();},true);
  }
  window.CreativeStudio={init,open,close,capture,present,leaveDesk,keyboard,project,loadProject,flushDraft,renderPaused:()=>opened&&!capturing||desk&&staticDesk,sceneRequested:()=>capturing||desk&&!staticDesk,inspect:()=>({opened,capturing,busy,desk,staticDesk,gallery,draftTimer:Boolean(draftTimer),draftPending,draftEpoch,savedEpoch,history:edits.inspect(),previewRaf,clockTimer:Boolean(clockTimer),paintCount,sourceSize,design:{...design},hasBackground:!!background,hasCover:!!cover})};
})();
