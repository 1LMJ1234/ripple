(function (root) {
  'use strict';
  const categories = ['全部','自然','天体','光学材质','建筑','水墨','城市'];
  // Stable identities and public copy live here. Renderers keep their existing
  // implementation and tuning interfaces; this registry does not own playback.
  const legacy = [
    ['halo','曜环共振','光学材质','双环声光装置','光环 光学 环 halo','platinum','firefly','canvas'],
    ['cyber','频域拓扑','光学材质','三频像素地貌','像素 地貌 频域 cyber','ultraviolet','prisms','cyber'],
    ['nebula','星云脉息','天体','体积尘埃云场','星云 星 空 nebula','cosmos','stars','canvas'],
    ['tunnel','光谱跃迁','光学材质','纵深空间航道','隧道 航道 光谱 tunnel','ocean','ions','canvas'],
    ['galaxy','深空旋臂','天体','低频引力星盘','星系 引力 旋臂 galaxy','cosmos','comets','canvas'],
    ['spectrum','频环序列','光学材质','环形声场阵列','频谱 环 spectrum','platinum','dust','canvas'],
    ['shockwave','引力脉冲','天体','节拍空间震荡','引力 波 脉冲 shockwave','ember','stars','canvas'],
    ['prism','光谱棱界','光学材质','频段折射装置','棱镜 折射 prism','opal','prisms','canvas'],
    ['ripple','液镜回声','光学材质','低频流体波纹','波纹 镜 水 ripple','ocean','moondust','canvas'],
    ['aurora','极境光幕','自然','柔性流光帷幕','极光 aurora','aurora','snow','canvas'],
    ['silk','声纹绸幕','光学材质','丝质频谱流场','丝 绸 织物 silk','velvet','dust','canvas'],
    ['lightsea','镜海潮汐','自然','层叠液态光场','海 水 潮 海浪 lightsea','dream','moondust','cinema'],
    ['lunar','月隐潮境','自然','冷月远海与层云','月 海 月光 lunar','midnight','haze','canvas'],
    ['gallery','黑曜序厅','建筑','建筑级光影空间','黑曜 石 建筑 廊 gallery','velvet','dust','monolith'],
    ['sanctum','天穹圣殿','建筑','拱肋石柱圣光场','圣所 穹 石柱 sanctum','ivory','haze','monolith'],
    ['eclipse','绒夜月蚀','天体','暮色日冕天体场','月 月蚀 日冕 eclipse','eclipse','moondust','cinema'],
    ['orrery','铂环天仪','光学材质','悬浮铂环与刻度','铂 金属 天仪 orrery','opal','dust','cinema'],
    ['singularity','引力光井','天体','深空吸积与光流','黑洞 引力 singularity','ember','stars','cinema'],
    ['argent','流银织幕','光学材质','流体银箔与暗面','银 金属 流银 argent','platinum','moondust','cinema'],
    ['magnetar','极夜磁穹','天体','深空磁场光丝','磁 极夜 magnetar','ocean','ions','optical']
  ];
  function build(expansion) {
    const city = {id:'neon_alley',modeOnly:true,name:'霓虹后巷',category:'城市',description:'巷口灯牌与湿街倒影',
      words:'后巷 湿街 夜景 灯牌 neon alley',theme:'platform_night',atmosphere:'none'};
    return [...legacy.map(([id,name,category,description,words,theme,atmosphere,renderer])=>({id,name,category,description,words,theme,atmosphere,renderer})),
      ...[...expansion,city].map(item=>({...item,category:item.category==='城市'?'城市':item.id==='tidal'?'建筑':item.id==='ink_wash'?'水墨':'自然',
        renderer:item.modeOnly?'narrative':['alpine_frost','ink_wash','basalt_ember','bamboo_dawn'].includes(item.id)?'next':item.id==='reeds'?'reeds':'landscape'}))]
      .map(item=>({...item,preview:`assets/scene-previews/${item.id}.png`,oldIds:[]}));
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
  function currentId(){
    const stage=root.ListeningStudio?.scenicStage();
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
      kind.textContent=item.modeOnly?'场景舞台':'动态背景';
      art.hidden=false;
      art.src=item.preview;
    }
    hero.toggleAttribute('data-audition',moving&&motionAllowed());
  }
  function stopPreview(){
    clearTimeout(timer);timer=0;candidate=null;preview=null;
    if(!hero)return;
    hero.removeAttribute('data-audition');
    if(visible())present(byId.get(currentId()));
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
  function sync(){
    if(!hero)return false;
    const id=currentId();
    const changed=id!==current;
    if(changed){
      const before=cards.get(current),after=cards.get(id);
      before?.classList.remove('active');before?.setAttribute('aria-pressed','false');
      after?.classList.add('active');after?.setAttribute('aria-pressed','true');
      current=id;
      $('#sceneHint').textContent=byId.has(id)?root.SceneRegistry.labels[id]:'当前场景';
    }
    if(visible()&&!preview)present(byId.get(current));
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
      card.append(plate,name,description);grid.append(card);cards.set(item.id,card);
      card.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')showPreview(card,350);});
      card.addEventListener('pointerleave',()=>{if(candidate===card&&!card.matches(':focus-visible'))stopPreview();});
      card.addEventListener('focus',()=>{if(card.matches(':focus-visible'))showPreview(card,0);});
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
    hero.innerHTML='<div class="scene-exhibit-image"><img alt="" decoding="async"></div><figcaption><strong></strong><span></span></figcaption>';
    art=hero.querySelector('img');title=hero.querySelector('strong');kind=hero.querySelector('figcaption span');
    art.addEventListener('error',()=>{art.hidden=true;});
    bar.after(hero);
    attributes=new MutationObserver(observeBrowser);
    attributes.observe(panel,{attributes:true,attributeFilter:['class','data-settings-destination']});
    attributes.observe(section,{attributes:true,attributeFilter:['class','hidden','open']});
    document.addEventListener('visibilitychange',observeBrowser);window.addEventListener('beforeunload',stopPreview);
  }
  root.SceneRegistry={items,byId,categories,mount,validate,stopPreview,currentId,sync,labels:Object.fromEntries(items.map(item=>[item.id,`${item.category} · ${item.name}`])),inspect:()=>({count:items.length,preview,pending:!!timer,raf:0})};
})(typeof window==='object'?window:globalThis);
