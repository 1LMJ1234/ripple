(function (root) {
  'use strict';
  const categories = ['全部','自然','天体','光学材质','建筑','城市','演出'];
  // Stable identities and public copy live here. Renderers keep their existing
  // implementation and tuning interfaces; this registry does not own playback.
  const legacy = [
    ['cyber','频域拓扑','光学材质','蓝紫色频域地形','像素 地貌 频域 cyber','ultraviolet','prisms','cyber'],
    ['nebula','星云脉息','天体','暗星与星云间隙','星云 星 空 nebula','cosmos','stars','canvas'],
    ['galaxy','深空旋臂','天体','低频引力星盘','星系 引力 旋臂 galaxy','cosmos','comets','canvas'],
    ['shockwave','日珥流光','天体','恒星表面与弧形日珥','日珥 太阳 引力 脉冲 shockwave','ember','stars','canvas'],
    ['aurora','极境光幕','自然','雪屋与极光','极光 aurora','aurora','snow','canvas'],
    ['silk','声纹绸幕','光学材质','逆光的绯红绸缎','丝 绸 织物 silk','velvet','dust','canvas'],
    ['lightsea','镜海潮汐','自然','暮色海岸与浅滩','海 水 潮 海浪 lightsea','dream','moondust','cinema'],
    ['lunar','月隐潮境','自然','山间月影与芦苇','月 海 月光 lunar','midnight','haze','canvas'],
    ['sanctum','天穹圣殿','建筑','花窗、石柱与拱顶','圣所 穹 石柱 sanctum','ivory','haze','monolith'],
    ['orrery','铂环天仪','光学材质','悬浮铂环与刻度','铂 金属 天仪 orrery','opal','dust','cinema'],
    ['singularity','引力光井','天体','深空吸积与光流','黑洞 引力光景 引力波 singularity','ember','stars','cinema'],
    ['argent','流银织幕','光学材质','流体银箔与暗面','银 金属 流银 argent','platinum','moondust','cinema'],
    ['magnetar','极夜磁穹','天体','深空磁场光丝','磁 极夜 magnetar','ocean','ions','optical']
  ];
  const musicDetails = {
    hanabi:'余火从字间升空，副歌的金柳垂向江岸，水面接住倒影。',
    pixelport:'橘猫随唱词开口，像素星点离开字面，副歌时月亮升起，楼灯沿街亮起。',
    giltwood:'金线沿字底铺开，碎箔翻飞，高潮时朱日升起，群鹤掠过金色江面。',
    murmuration:'唱词随羽翼起落，领飞的鸟从字间掠向暮空的鲸影。',
    chronograph:'刻度跟随音节推进，唱词逐字落位，弯月在副歌渐渐盈满。',
    marquee:'绒幕渐开，追光移向正在唱的字，金色倒影留在舞台上。',
    cyber:'低音托起中央的峰，旋臂随旋律弯曲，高音留在外缘。',
    nebula:'行星从云隙滑过，背后的星光照出另一层暗尘。',
    galaxy:'尘带掠过明亮的星核，近处行星沿旋臂转入逆光。',
    shockwave:'暗星掠过日面，日缘的火焰沿弧线弯回去。',
    aurora:'极光从雪屋上空斜过，水里多出一片窗灯的倒影。',
    silk:'绸面向斜上方展开，暗红的褶底翻出一线金边。',
    lightsea:'远岸的光被涌浪分开，近处沙滩留下了一道亮边。',
    lunar:'月亮缓缓越过山谷，岸边的芦苇让出水中月光。',
    sanctum:'晚照穿过彩窗，两侧的花影先后落在石柱和地面。',
    orrery:'铂环交错转过，内圈的小天体从暗面露出来。',
    singularity:'重鼓落下，盘缘与两侧星尘沿着一道引力波依次偏转。',
    argent:'低音撑开银箔，银珠越过折面，高光顺着曲面转向。',
    magnetar:'弧形磁力线从行星背面展开，远处的弧束隐入薄雾。',
    dusk_beacon:'渡轮切开塔下的金色倒影，带着尾浪驶向远山。',
    fogged_car:'指尖的字迹挂住水珠，街灯沿着水痕慢慢拉长。',
    city_lights:'一列暖窗掠过河岸，下一回在远处的桥上找到它。',
    rain_platform:'雨丝随风倾斜，列车驶过后，站台的积水留住窗光。',
    alpine_frost:'薄雪越过山脊，背光处的冰痕慢慢映进湖里。',
    bamboo_dawn:'竹梢让开一束晨光，落叶经过石阶，林径深处亮起。',
    tidal:'风向袋先展开，随后浪花撞上栈桥，在桩脚散开。',
    reeds:'苇穗向两边伏倒，露出水道，下一阵风沿河弯远去。',
    neon_alley:'灯影沿湿漉漉的巷道延伸，店门后透出暖光。'
  };
  function build(expansion) {
    const city = {id:'neon_alley',modeOnly:true,name:'霓虹后巷',category:'城市',description:'巷口灯牌与湿街倒影',
      words:'后巷 湿街 夜景 灯牌 neon alley',theme:'platform_night',atmosphere:'none'};
    const recital=[
      ['hanabi','花火渡口','暮蓝江面与花火倒影','焰火 烟花 江水 舟 夜空 fireworks'],
      ['pixelport','像素夜航','云端的耳机与猫','猫 飞艇 复古 像素 云海 pixel'],
      ['giltwood','金箔长卷','金云间的朱日与飞鹤','山水 屏风 版画 金箔 鹤 琳派'],
      ['murmuration','千羽星图','暮空的群鸟与鲸影','飞鸟 鲸鱼 镜台'],['chronograph','鎏金时差','金色表芯与月相','怀表 时计 机械'],['marquee','追光剧院','天鹅绒帷幕与追光','绘光 剧场 舞台']].map(([id,name,description,words])=>({id,name,description,words,category:'演出',theme:'midnight',atmosphere:'none',renderer:'recital',modeOnly:true}));
    return [...recital,...legacy.map(([id,name,category,description,words,theme,atmosphere,renderer])=>({id,name,category,description,words,theme,atmosphere,renderer})),
      ...[...expansion,city].map(item=>({...item,category:item.category==='城市'?'城市':item.id==='tidal'?'建筑':'自然',
        renderer:item.modeOnly?'narrative':['alpine_frost','bamboo_dawn','dusk_beacon'].includes(item.id)?'next':item.id==='reeds'?'reeds':'landscape'}))]
      .map(item=>({...item,musicDetail:musicDetails[item.id]??item.musicDetail,preview:`assets/scene-previews/${item.id}.png`,oldIds:[]}));
  }
  function validate(items,themes,atmospheres,presets,tunes,retired) {
    const issues=[], ids=new Set();
    for(const item of items) {
      if(ids.has(item.id))issues.push(`Duplicate scene ${item.id}`);ids.add(item.id);
      if(!categories.includes(item.category)||!themes[item.theme]||!atmospheres[item.atmosphere])issues.push(`Invalid scene references ${item.id}`);
      if(!item.description||!item.renderer||!item.preview)issues.push(`Missing scene metadata ${item.id}`);
    }
    for(const [key,p] of Object.entries(presets))if(!ids.has(p.scene)||!themes[p.theme]||!atmospheres[p.atmosphere])issues.push(`Invalid preset ${key}`);
    for(const [oldId,id] of Object.entries(retired))if(ids.has(oldId)||!ids.has(id))issues.push(`Invalid migration ${oldId}`);
    return issues;
  }
  if(typeof module==='object'&&module.exports){module.exports={build,validate,categories};return;}
  const items=build(root.ExpansionCatalog.items), byId=new Map(items.map(item=>[item.id,item]));
  for(const [oldId,id]of Object.entries(root.ExpansionCatalog.retiredScenes))byId.get(id)?.oldIds.push(oldId);
  let attributes, hero, art, title, kind, grid, panel, section, timer=0, candidate=null, preview=null, shown='',current='';
  const cards=new Map();
  let match=null,matchHint;
  function currentId(){
    const selected=root.ListeningStudio?.selectedScenicStage?.();
    const stage=byId.has(selected)?selected:root.ListeningStudio?.scenicStage();
    return state.activeView==='player'&&stage || state.scene;
  }
  function visible(){
    return !document.hidden&&panel?.classList.contains('open')&&hero.getClientRects().length>0;
  }
  function present(item,moving=false){
    if(!item)return;
    if(shown!==item.id){
      shown=item.id;
      title.textContent=item.name;
      hero.querySelector('.scene-music-detail').textContent=item.musicDetail;
      hero.dataset.preview=item.id;
      art.hidden=false;
      art.src=item.preview;
    }
    const audition=item.id!==currentId();
    const caption=audition?'预览':item.modeOnly?'场景舞台':'动态背景';
    if(kind.textContent!==caption)kind.textContent=caption;
    hero.toggleAttribute('data-audition',moving&&motionAllowed());
  }
  function favoriteId(){return match?.dataset.scene||currentId();}
  function syncFavorite(){
    const id=favoriteId(),button=$('#sceneFavoriteToggle');
    if(!button)return;
    const favorite=state.sceneFavorites.has(id);
    const subject=match&&id!==currentId()?'预览':'当前';
    const text=(favorite?'已收藏':'收藏')+subject;
    const name=byId.get(id)?.name||'当前场景';
    if(button.getAttribute('aria-label')!==text+' · '+name){
      button.setAttribute('aria-pressed',String(favorite));
      button.innerHTML='<span aria-hidden="true">'+(favorite?'★':'☆')+'</span> '+text;
      button.title=(favorite?'取消收藏':'收藏')+' · '+name;
      button.setAttribute('aria-label',text+' · '+name);
    }
  }
  // A single filtered card is a browsing target. The active scene, its
  // renderer and listening preferences change only on explicit activation.
  function searchMatch(card){
    if(!hero)return;
    if(match!==card){
      match?.removeAttribute('data-search-match');
      match=card;
      match?.setAttribute('data-search-match','');
      grid.scrollTop=0;
    }
    syncFavorite();
    const item=byId.get(match?.dataset.scene);
    const hint=item?item.name+(item.id===currentId()?'，当前场景':'，按回车应用场景'):'';
    if(matchHint.textContent!==hint)matchHint.textContent=hint;
    stopPreview();
  }
  function stopPreview(){
    clearTimeout(timer);timer=0;candidate=null;preview=null;
    if(!hero)return;
    hero.removeAttribute('data-audition');
    if(visible())present(byId.get(favoriteId()));
  }
  function showPreview(button,delay){
    clearTimeout(timer);timer=0;
    if(!visible()||button.hidden)return;
    candidate=button;
    const show=()=>{
      timer=0;
      if(!visible()||button.hidden||candidate!==button)return;
      preview=button.dataset.scene;
      present(byId.get(preview),true);
    };
    if(delay)timer=setTimeout(show,delay);else show();
  }
  function release(button){
    if(candidate!==button)return;
    if(button.matches(':focus-visible')||button.matches(':hover'))return;
    stopPreview();
  }
  // Follow real menu intent before allocating a shader. Traversing the
  // grid only warms the last hovered card, never all the entries at once.
  let prepTimer=0,recitalTimer=0,entered=false;
  function anticipate(id,delay=80,card=null){
    clearTimeout(prepTimer);
    if(!id||document.hidden||!byId.has(id)||!root.SceneCinema?.supported(id))return;
    prepTimer=setTimeout(()=>{
      if(card&&(candidate!==card||card.hidden||!visible()))return;
      if(document.hidden||state.activeView!=='player'||!state.intensity||state.wallpaperLayerMode==='wallpaper')return;
      if(currentId()===id||root.SceneCinema.pending(state.scene))return;
      root.SceneCinema.prepare(id);
    },delay);
  }
  function prepareRecital(){
    if(entered||recitalTimer)return;
    recitalTimer=setTimeout(()=>{
      recitalTimer=0;
      if(document.hidden||state.activeView!=='player'||document.body.dataset.singleMode!=='immersive')return;
      entered=true;
      root.requestIdleCallback(()=>{if(!document.hidden&&state.activeView==='player')root.LyricScenes?.prepareMenu();},{timeout:800});
    },385);
  }
  function installSteps(){
    const menu=document.getElementById('spaceMenu');
    if(!menu||document.getElementById('sceneSteps'))return;
    const steps=document.createElement('div');
    steps.id='sceneSteps';steps.hidden=true;steps.setAttribute('role','group');steps.setAttribute('aria-label','切换场景');
    for(const direction of [-1,1]){
      const arrow=document.createElement('button');
      arrow.type='button';arrow.dataset.step=String(direction);
      arrow.innerHTML='<svg class="ui-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
      const onIntent=()=>{
        anticipate(arrow.dataset.destination,28);
        if(root.LyricScenes?.has(arrow.dataset.destination))root.LyricScenes.prepareMenu();
      };
      arrow.addEventListener('pointerenter',onIntent);
      arrow.addEventListener('focus',onIntent);
      arrow.addEventListener('click',()=>{
        const target=arrow.dataset.destination;
        if(byId.has(target))applySceneFromBrowser(target);
      });
      steps.append(arrow);
    }
    menu.after(steps);
  }
  function syncSteps(){
    const steps=document.getElementById('sceneSteps');
    if(!steps)return;
    const label=document.getElementById('spaceMenuLabel');
    const stage=root.ListeningStudio?.selectedScenicStage?.();
    const immersive=document.body.dataset.singleMode==='immersive';
    const id=currentId();
    const show=state.activeView==='player'&&document.body.dataset.playbackView==='single'&&(byId.has(stage)||immersive&&root.ListeningStudio?.sceneAllowed()&&state.wallpaperLayerMode!=='wallpaper')&&byId.has(id);
    if(show&&immersive)prepareRecital();
    if(steps.hidden!==!show)steps.hidden=!show;
    if(!show)return;
    const item=byId.get(id),index=items.indexOf(item);
    if(label&&label.textContent!==item.name)label.textContent=item.name;
    if(steps.dataset.current===id)return;
    const previous=items.findIndex(entry=>entry.id===steps.dataset.current);
    steps.dataset.current=id;
    for(const button of steps.children){
      const dir=Number(button.dataset.step);
      const to=items[(index+dir+items.length)%items.length];
      button.dataset.destination=to.id;
      if(show&&previous===(index-dir+items.length)%items.length)anticipate(to.id,340);
      button.setAttribute('aria-label',button.title=(dir<0?'上一景':'下一景')+' · '+to.name);
    }
  }
  function sync(){
    if(!hero)return false;
    const id=currentId();
    syncSteps();
    const changed=id!==current;
    if(changed){
      const before=cards.get(current),after=cards.get(id);
      before?.classList.remove('active');before?.setAttribute('aria-pressed','false');
      after?.classList.add('active');after?.setAttribute('aria-pressed','true');
      current=id;
      $('#sceneHint').textContent=byId.has(id)?root.SceneRegistry.labels[id]:'当前场景';
      const note=$('#musicGlowNote'),item=byId.get(id);
      if(note&&item)note.textContent=item.name+'　'+item.musicDetail;
    }
    if(visible())present(byId.get(preview||favoriteId()));
    return changed;
  }
  function observeBrowser(){
    if(!visible())stopPreview();else sync();
  }
  function mount(themes,atmospheres,presets,tunes) {
    const issues=validate(items,themes,atmospheres,presets,tunes,root.ExpansionCatalog.retiredScenes);
    if(issues.length)throw Error(issues.join('; '));
    grid=$('.scene-grid');grid.replaceChildren();
    panel=$('#effectPanel');section=grid.closest('.scenes');
    for(const item of items) {
      const card=document.createElement('button');card.type='button';card.className='scene';card.dataset.scene=item.id;card.dataset.keywords=item.words;card.dataset.category=item.category;
      card.setAttribute('aria-pressed','false');
      if(item.modeOnly)card.setAttribute('aria-label','进入场景舞台 · '+item.name);
      const plate=document.createElement('i');plate.className='scene-preview registry-preview';plate.setAttribute('aria-hidden','true');
      const img=document.createElement('img');img.src=item.preview;img.alt='';img.loading='lazy';plate.append(img);
      const name=document.createElement('span');name.textContent=item.name;const description=document.createElement('small');description.textContent=item.description;
      const action=document.createElement('b');action.className='scene-apply';action.setAttribute('aria-hidden','true');
      card.append(plate,name,description,action);grid.append(card);cards.set(item.id,card);
      card.addEventListener('pointerenter',event=>{
        if(event.pointerType==='touch')return;
        if(root.LyricScenes?.has(card.dataset.scene))root.LyricScenes.prepareMenu();
        anticipate(card.dataset.scene,112,card);
        showPreview(card,350);
      });
      card.addEventListener('pointerleave',()=>{if(candidate===card&&!card.matches(':focus-visible'))stopPreview();});
      card.addEventListener('focus',()=>{if(card.matches(':focus-visible')){anticipate(card.dataset.scene,80,card);showPreview(card,0);}});
      card.addEventListener('blur',()=>release(card));
    }
    for(const button of $$('[data-ambient-preset]')) {
      const preset=presets[button.dataset.ambientPreset];if(!preset)continue;
      button.querySelector('span').textContent=preset.label;
      button.querySelector('small').textContent=`${byId.get(preset.scene).name} × ${atmospheres[preset.atmosphere].split(' · ')[0]}`;
    }
    const bar=document.createElement('div');bar.id='sceneCategories';bar.className='scene-categories';bar.setAttribute('aria-label','场景分类');
    for(const category of categories){const button=document.createElement('button');button.type='button';button.dataset.sceneCategory=category;button.textContent=category;button.setAttribute('aria-pressed',String(category==='全部'));
      button.addEventListener('click',()=>{stopPreview();bar.dataset.category=category;for(const b of bar.children)b.setAttribute('aria-pressed',String(b===button));SceneLibrary.filterScenes();grid.scrollTop=0;});bar.append(button);}
    const tools=document.createElement('div');tools.className='scene-browser-tools';
    $('.scene-curation').before(tools);tools.append($('.scene-search'),$('.scene-curation'));
    bar.dataset.category='全部';tools.after(bar);
    hero=document.createElement('figure');hero.className='scene-exhibit';hero.setAttribute('aria-label','场景预览');
    hero.innerHTML='<div class="scene-exhibit-image"><img alt="" decoding="async"></div><figcaption><strong></strong><span></span><small class="scene-music-detail"></small></figcaption>';
    art=hero.querySelector('img');title=hero.querySelector('strong');kind=hero.querySelector('figcaption span');
    art.addEventListener('error',()=>{art.hidden=true;});
    tools.before(hero);
    const search=$('#sceneSearch');
    matchHint=document.createElement('span');matchHint.id='sceneMatchHint';
    matchHint.setAttribute('role','status');search.after(matchHint);
    search.setAttribute('aria-describedby',matchHint.id);
    search.addEventListener('keydown',event=>{
      if(!match||match.hidden||event.isComposing||event.keyCode===229||event.repeat||
          event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
          !['Enter','ArrowDown'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      if(event.key==='ArrowDown')match.focus();
      else match.click();
    });
    attributes=new MutationObserver(observeBrowser);
    attributes.observe(panel,{attributes:true,attributeFilter:['class','data-settings-destination']});
    attributes.observe(section,{attributes:true,attributeFilter:['class','hidden','open']});
    document.addEventListener('visibilitychange',observeBrowser);window.addEventListener('beforeunload',stopPreview);
  }
  root.SceneRegistry={items,byId,categories,mount,validate,stopPreview,currentId,sync,searchMatch,favoriteId,syncFavorite,
    installSteps,syncSteps,labels:Object.fromEntries(items.map(item=>[item.id,`${item.category} · ${item.name}`])),
    inspect:()=>({count:items.length,preview,match:match?.dataset.scene||null,pending:!!timer,raf:0})};
})(typeof window==='object'?window:globalThis);
