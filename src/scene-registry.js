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
    sleeve_exhibit:'主歌的侧光擦过封套，副歌展架滑开，再起时露出唱片切边。',
    metal_tide:'低音推开一列鳞片，弦音翻起后层，第二次高潮从对侧传回。',
    sand_garden:'主歌让砂粒聚成细线，副歌换一组振型，回落时砂纹慢慢沉定。',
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
    const city = {id:'neon_alley',stageVariant:true,name:'霓虹后巷',category:'城市',description:'巷口灯牌与湿街倒影',
      words:'后巷 湿街 夜景 灯牌 neon alley',theme:'platform_night',atmosphere:'none'};
    const recital=[
      ['hanabi','花火渡口','暮蓝江面与花火倒影','焰火 烟花 江水 舟 夜空 fireworks'],
      ['pixelport','像素夜航','云端的耳机与猫','猫 飞艇 复古 像素 云海 pixel'],
      ['giltwood','金箔长卷','金云间的朱日与飞鹤','山水 屏风 版画 金箔 鹤 琳派'],
      ['murmuration','千羽星图','暮空的群鸟与鲸影','飞鸟 鲸鱼 镜台'],['chronograph','鎏金时差','金色表芯与月相','怀表 时计 机械'],['marquee','追光剧院','天鹅绒帷幕与追光','绘光 剧场 舞台']].map(([id,name,description,words])=>({id,name,description,words,category:'演出',theme:'midnight',atmosphere:'none',renderer:'recital',stageVariant:true}));
    return [...recital,...legacy.map(([id,name,category,description,words,theme,atmosphere,renderer])=>({id,name,category,description,words,theme,atmosphere,renderer})),
      ...[...expansion,city].map(item=>item.renderer?item:({...item,category:item.category==='城市'?'城市':item.id==='tidal'?'建筑':'自然',
        renderer:item.stageVariant?'narrative':['alpine_frost','bamboo_dawn','dusk_beacon'].includes(item.id)?'next':item.id==='reeds'?'reeds':'landscape'}))]
      .map(item=>({...item,musicDetail:musicDetails[item.id]??item.musicDetail,preview:`assets/${item.stageVariant?'ambient-previews':'scene-previews'}/${item.id}.png`,oldIds:[]}));
  }
  // The same artwork can be either a full scene or a dedicated lyric stage.
  // Navigation follows the active mode; a scene id never selects the mode.
  function sequence(items,stage){
    return stage?items.filter(item=>item.stageVariant):items;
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
  if(typeof module==='object'&&module.exports){module.exports={build,validate,categories,sequence};return;}
  const items=build(root.ExpansionCatalog.items), byId=new Map(items.map(item=>[item.id,item]));
  for(const [oldId,id]of Object.entries(root.ExpansionCatalog.retiredScenes))byId.get(id)?.oldIds.push(oldId);
  function currentId(){
    const selected=root.ListeningStudio?.selectedScenicStage?.();
    const stage=byId.has(selected)?selected:root.ListeningStudio?.scenicStage();
    return state.activeView==='player'&&stage || state.scene;
  }
  root.SceneRegistry={items,byId,categories,validate,currentId,stageItems:sequence(items,true),labels:Object.fromEntries(items.map(item=>[item.id,item.category+' · '+item.name]))};
})(typeof window==='object'?window:globalThis);
