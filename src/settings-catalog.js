/* The menu, search, pins, old preference keys and grouped pages reference
   one list. Mounting is deliberately deferred for scene-specific editors. */
((root,create)=>{
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports=create(require('./nav-core'));
  else root.SettingsCatalog=create(root.NavCore);
})(typeof window==='object'?window:globalThis,nav=>{
  'use strict';
  const definitions={
    audio:[
      {"key":"audio.goals","selector":".listening-goals","label":"听感","group":"听感","index":1,"detail":"人声、低音与空间","keywords":""},
      {"key":"audio.lab","selector":".sound-lab-setting","label":"声音实验室","group":"音效","index":3,"detail":"声音实验室与试听工具","keywords":"测量房间 房间校准 外放校准 扫频 空间自动调音"},
      {"key":"audio.fx","selector":"#audioFxSwitch","label":"音效","group":"音效","index":1,"detail":"按听感选择音效、调节强度","keywords":"人声 低音 播客 环绕 立体声 现场 影院 俱乐部 回声 混响 浴室 细节 夜间柔声 音乐厅 磁带 Lo-Fi 留声机"},
      {"key":"audio.eq","selector":".eq-setting","label":"均衡器","group":"均衡","index":1,"detail":"十段频率与音色预设","keywords":"eq equalizer 均衡 音质 音效 预设"},
      {"key":"audio.noise","selector":".noise-setting","label":"白噪音","group":"环境","index":1,"detail":"混合环境声并保存配比","keywords":"noise 睡眠 白噪音 多选 混音 调配 音量 风铃 山溪 竹林 雨声"},
      {"key":"audio.field","selector":"#soundFieldPage","label":"声场与环绕","group":"声场","index":1,"detail":"人声位置与空间宽度","keywords":"人声远 人声发空 声场 空间 环绕","page":"field"},
      {"key":"audio.personal","selector":"#soundPersonalPage","label":"设备与听感","group":"听感","index":2,"detail":"耳机、外放与听感校准","keywords":"耳机 外放 音箱 声音输出 左右耳","page":"personal"},
      {"key":"audio.effects","selector":"#soundEffectsPage","label":"音色与预设","group":"音效","index":2,"detail":"选择音色，调整音效","keywords":"音色 音效 调音","page":"effects"},
      {"key":"audio.blind","selector":"#blindOpen","label":"环绕盲听","group":"声场","index":2,"detail":"比较原声与环绕效果","keywords":"对比试听 盲测","page":"blind"}
    ],
    visual:[
      {"key":"visual.presets","selector":".preset-setting","label":"推荐方案","group":"氛围","index":1,"detail":"一键应用整套氛围","keywords":""},
      {"key":"visual.scenes","selector":".scenes","label":"场景浏览","group":"场景","index":1,"detail":"浏览、收藏与切换动态场景","keywords":"scene 动态 3d 风景"},
      {"key":"visual.director","selector":".director-setting","label":"智能场景导演","group":"场景","index":3,"detail":"按音乐自动选景","keywords":""},
      {"key":"visual.palette","selector":".themes","label":"场景灯色","group":"光影","index":1,"detail":"选择光线与色调","keywords":""},
      {"key":"visual.current","selector":".narrative-settings","label":"当前场景","group":"场景","index":2,"detail":"调整当前场景的专属参数","keywords":""},
      {"key":"visual.particles","selector":".atmosphere-setting","label":"环境粒子","group":"光影","index":5,"detail":"调整画面中的粒子","keywords":""},
      {"key":"visual.night","selector":"#nightVisualSettings","label":"夜间画面","group":"光影","index":2,"detail":"夜间亮度与自动切换","keywords":"夜间 收光 高光 亮度 镜头 粒子 夜间模式"},
      {"key":"visual.appearance","selector":".material-layout-setting","label":"外观与动效","group":"外观","index":1,"detail":"深浅色、界面质感与动效","keywords":"景深 透视 对焦 视差 主题 浅色 深色 皮肤 柔光 水晶 素纸 拉丝 明暗 暖白 暗夜 跟随系统 表面纹理 普通 透明效果 材质强度 毛玻璃 液态玻璃 动效风格 外观与材质"},
      {"key":"visual.entry","selector":"#entryLayoutSettings","label":"进场与布局","group":"外观","index":2,"detail":"精调打开方式、启动画面与播放栏布局","keywords":"精调打开方式 原处展开 直达完整设置 快调 标准页封面大小 播放界面 封面尺寸 专辑图 小巧 醒目 粒子汇聚 播放栏布局 启动 进场 退场 菜单栏 状态栏"},
      {"key":"visual.saved","selector":".personal-atmospheres-setting","label":"我的氛围","group":"氛围","index":2,"detail":"管理保存的氛围","keywords":""},
      {"key":"visual.song","selector":".experience-settings","label":"单曲氛围","group":"氛围","index":3,"detail":"为当前歌曲指定氛围","keywords":""},
      {"key":"visual.wallpaper","selector":"#chooseWallpaper","label":"自选壁纸","group":"壁纸","index":1,"detail":"选用本地图片","keywords":""},
      {"key":"visual.projects","selector":".wallpaper-engine-setting","label":"壁纸项目","group":"壁纸","index":2,"detail":"管理动态壁纸项目","keywords":""},
      {"key":"visual.light","selector":".visual-basics-setting","label":"基础响应","group":"光影","index":3,"detail":"随乐变化、辉光、密度与色相","keywords":""},
      {"key":"visual.fine","selector":".tune-setting","label":"效果微调","group":"光影","index":4,"detail":"细调当前动态效果","keywords":""}
    ],
    listening:[
      {"key":"listening.studio","selector":"#studioSettings","label":"排布与演出","group":"歌词","index":1,"detail":"字体、排布与入场动效","keywords":"歌词 字号 字体 字幕 译文 排版 排布"},
      {"key":"listening.stages","selector":"#stageLibrary","label":"舞台库","group":"舞台","index":1,"detail":"选择舞台，比较灯光与粒子","keywords":"歌词太亮 歌词舞台 快调 舞台对比 灯光与粒子"},
      {"key":"listening.projection","selector":"#stageOutputSettings","label":"副屏演出","group":"演出","index":3,"detail":"在另一块屏幕上播放","keywords":"副屏 投屏 显示器 扩展屏 演出"},
      {"key":"listening.rooms","selector":"#spaceSettings","label":"空间与交互","group":"镜头","index":2,"detail":"选歌后切换模式、封面跟焦和清晰范围","keywords":"拼贴氛围 队列拼贴 自动聚焦 选歌后 外围模糊 中心模糊 模糊强度 清晰范围 封面跟焦 清晰原图"},
      {"key":"listening.desktop","selector":".desktop-lyrics-setting","label":"桌面歌词","group":"桌面","index":1,"detail":"桌面浮窗与显示样式","keywords":"歌词 字幕 浮窗"}
    ],
    playback:[
      {"key":"playback.gapless","selector":".advanced-audio-setting","label":"连续播放","group":"播放","index":1,"detail":"衔接歌曲与切歌过渡","keywords":"按专辑衔接 淡入淡出 无缝 预载 交叠"},
      {"key":"playback.loop","selector":"#listeningTools","label":"片段与歌词校准","group":"片段","index":1,"detail":"A/B 循环与歌词时间偏移","keywords":"ab loop 听歌工具 歌词 校准 循环"},
      {"key":"playback.storage","selector":".storage-layout-setting","label":"存储与缓存","group":"存储","index":1,"detail":"查看占用，管理本地缓存","keywords":"cache 缓存 清理 离线"},
      {"key":"playback.matching","selector":".advanced-track-setting","label":"匹配与离线","group":"匹配","index":1,"detail":"歌曲匹配与离线音乐","keywords":""}
    ],
    tools:[
      {"key":"tools.integration","selector":".integration-setting","label":"系统集成","group":"系统","index":2,"detail":"托盘与桌面控制","keywords":""},
      {"key":"tools.remote","selector":".remote-control-setting","label":"手机遥控","group":"连接","index":1,"detail":"通过局域网控制播放","keywords":""},
      {"key":"tools.guide","selector":"#listeningGuideSetting","label":"使用介绍","group":"帮助","index":1,"detail":"查看播放器操作指南","keywords":""},
      {"key":"tools.options","selector":".toggles-setting","label":"体验开关","group":"系统","index":1,"detail":"自动隐藏、歌词翻译与舒适动效","keywords":""},
      {"key":"tools.backup","selector":".backup-setting","label":"备份","group":"备份","index":1,"detail":"导出或恢复设置","keywords":"backup 导入 导出 恢复"},
      {"key":"tools.quality","selector":".performance-card","label":"性能","group":"性能","index":1,"detail":"画质、帧率与性能检查","keywords":"fps 性能 帧率"}
    ],
    account:[
      {"key":"account.services","selector":".account-card","label":"平台账号","group":"账号","index":1,"detail":"管理音乐平台登录","keywords":"login 登录 网易云 qq 酷狗"},
      {"key":"account.privacy","selector":".privacy-shortcut-setting","label":"私密听歌","group":"隐私","index":1,"detail":"暂停历史与推荐学习","keywords":"单曲隐私 私密听歌 隐私记录"}
    ]
  };
  const headings={
    "audio": [
      "听感",
      "均衡",
      "声场",
      "音效",
      "环境"
    ],
    "listening": [
      "歌词",
      "舞台",
      "镜头",
      "演出",
      "桌面"
    ],
    "visual": [
      "场景",
      "外观",
      "光影",
      "氛围",
      "壁纸"
    ],
    "playback": [
      "播放",
      "片段",
      "匹配",
      "存储"
    ],
    "tools": [
      "系统",
      "性能",
      "连接",
      "备份",
      "帮助"
    ],
    "account": [
      "账号",
      "隐私"
    ]
  };
  const studio=[
    {"label":"歌词排布","key":"layout","group":"歌词","keywords":"排版 排布 对齐 行距 歌词位置"},
    {"label":"歌词字体","key":"font","group":"歌词","keywords":"字形 字体 字号 字体大小 换字体 歌词大小 字距"},
    {"label":"歌词出现","key":"entrance","group":"歌词","keywords":"入场 出现 文字动画 歌词动效"},
    {"label":"场景歌词","key":"scene","group":"歌词","keywords":"场景歌词"},
    {"label":"本曲演出","key":"song","group":"舞台","keywords":"本曲演出"},
    {"label":"舞台镜头","key":"camera","group":"镜头","keywords":"镜头 灯光 聚光 光照 微尘 字粒 字幅 节奏"},
    {"label":"排演预览","key":"rehearsal","group":"演出","keywords":"排演预览"},
    {"label":"随机排演","key":"shuffle","group":"演出","keywords":"随机排演"},
    {"label":"书页排版","key":"book","group":"歌词","keywords":"书页排版"},
    {"label":"报纸排版","key":"paper","group":"歌词","keywords":"报纸排版"}
  ];
  const entries=[],byKey=new Map(),byTarget=new Map(),sections={};
  for(const tab of nav.tabs){
    sections[tab]=[];
    for(const row of definitions[tab]){
      const item=Object.freeze({...row,id:tab+':'+row.selector,tab,category:nav.groups[tab]});
      byKey.set(item.key,item);byTarget.set(item.selector,item);
      if(!item.page)sections[tab].push([row.label,row.selector]);
      entries.push(item);
    }
  }
  const legacy=new Map([['#captionSettings','listening.studio'],['.lyric-layout-setting','listening.studio'],['#privateListening','account.privacy']]);
  // Old favorites and per-mode paths referenced a second copy of the lens controls.
  function taskId(id,page){
    if(id!==byKey.get('listening.studio').id||!page)return id;
    if(page==='拼贴氛围'||page==='空间与交互')return byKey.get('listening.rooms').id;
    return id+'|'+page;
  }
  function resolve(value){
    if(typeof value!=='string'||value.length>200)return '';
    if(value.includes('|'))value=taskId(...value.split('|',2)).split('|',1)[0];
    const route=nav.destination(value);
    const selector=route.slice(route.indexOf(':')+1);
    return (byKey.get(value)||byKey.get(legacy.get(selector))||byTarget.get(selector))?.id||route;
  }
  function available(present){
    return entries.filter(item=>item.page||!present||present(item.selector));
  }
  function groups(tab,targets,labels=[]){
    const result=(headings[tab]||[]).map(title=>({title,items:[]}));
    if(!result.length)return [];
    const insert=item=>(result.find(link=>link.title===item.group)||result[0]).items.push(item);
    if(tab==='listening'){
      for(const label of labels){
        if(label==='空间与交互')continue;
        const info=studio.find(row=>row.label===label);
        insert({label,key:'studio.'+(info?.key||label),group:info?.group||'歌词',studio:label,
          id:'listening:#studioSettings|'+label,index:info?.group==='舞台'?2:1});
      }
    }
    for(const target of targets)if(target.tab===tab&&target.selector!=='#studioSettings')insert(target);
    for(const group of result)group.items.sort((a,b)=>a.index-b.index);
    return result.filter(row=>row.items.length);
  }
  // A search result can point inside a collapsed group. Keep the route id
  // stable for pins and history. Only an explicit search requests the field.
  const entryFields=[
    ['标准页封面大小','标准播放封面 播放界面封面 专辑图 封面尺寸 小巧 适中 醒目','#standardCoverPreference button[aria-pressed=true]'],
    ['播放栏布局','播放条 工具栏 播放栏间距 舒适 紧凑','button[data-pref=controlDensity][aria-pressed=true]'],
    ['精调打开方式','精调默认 原处展开 直达完整设置 快调','#quickDetailPreference button[aria-pressed=true]'],
    ['进场方式','唱纹辉光 粒子汇聚 轻柔浮现 直接进入','button[data-pref=entryStyle][aria-pressed=true]'],
    ['菜单栏位置','菜单位置 菜单栏','select[name=menuDock]'],
    ['状态栏位置','状态栏','select[name=statusDock]']
  ];
  function locate(row,query) {
    if(row.key!=='visual.entry'||!query||query.trim().length<2)return row;
    const words=query.trim().split(/\s+/);
    const field=entryFields.find(([title,keywords])=>words.every(word=>(title+' '+keywords).includes(word)));
    return field ? {...row,label:field[0],focus:field[2],detail:row.category+' · '+row.label,keywords:row.keywords+' '+field[1]} : row;
  }
  const studioSearch=studio.map(row=>[row.label,row.keywords]);
  return {sections,resolve,taskId,available,groups,studioSearch,locate,
    get:key=>byKey.get(key),keyFor:selector=>byTarget.get(selector)?.key||selector};
});
