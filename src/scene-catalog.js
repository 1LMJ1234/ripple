(() => {
  'use strict';
  const items = [
    { id:'dusk_beacon', name:'暮屿灯塔', category:'自然', theme:'evening_tide', themeName:'晚潮金蓝', atmosphere:'tide_glints', particle:'潮光浮游',
      description:'旋灯穿雾 · 拂水生光', words:'暮色 灯塔 岛屿 海岸 海浪 月牙 港湾 潮水 礁石 lighthouse beacon tide ocean', accent:'#eac28e', second:'#7fc5d2', bg:'#132534',
      params:[['pace','海面与灯塔节奏',0,160,82],['wind','海面风力',0,160,86],['twilight','入夜深度',0,100,52],
        ['beam','灯塔光束',0,150,100],['mist','海雾浓度',0,130,70],['framing','灯塔取景',78,112,100]] },
{"id":"fogged_car","stageVariant":true,"name":"雾痕旅途","category":"城市","theme":"fogged","themeName":"玻璃余光","description":"擦雾显字 · 车灯掠影","accent":"#b8c9ca","second":"#dcc39f","bg":"#172933","atmosphere":"none","particle":"纯净","words":"雾窗夜行 叙事 空间 歌词 city car","params":[["pace","环境运行节奏",0,150,60]]},
{"id":"city_lights","stageVariant":true,"name":"天际灯谱","category":"城市","theme":"citypoem","themeName":"棕红夜幕","description":"纽约夜航 · 窗灯与河岸倒影","accent":"#f1c9a3","second":"#d89d84","bg":"#211518","atmosphere":"none","particle":"纯净","words":"纽约 曼哈顿 帝国大厦 窗灯 河岸 夜景 城市灯诗 叙事 空间 歌词 city nyc new york manhattan","params":[["pace","环境运行节奏",0,150,60]]},
{"id":"rain_platform","stageVariant":true,"name":"末班雨站","category":"城市","theme":"platform_night","themeName":"末班车","description":"微缩站台 · 雨中灯牌","accent":"#d7a777","second":"#9a9acf","bg":"#161925","atmosphere":"none","particle":"纯净","words":"雨夜 站台 火车 歌词","params":[["pace","环境运行节奏",0,150,60]]},
    { id: 'alpine_frost', name: '霜脊天境', category: '自然', theme: 'frost_dawn', themeName: '霜蓝晨光', atmosphere: 'frost_needles', particle: '霜晶悬针', description: '冷岩雪脊 · 黎明云海', words: '雪 山 霜 山脊 古典 后摇 alpine frost mountain', accent: '#b6cde0', second: '#d3af86', bg: '#0c172d',
      params: [['pace','山谷行进速度',0,180,55],['cloud','云海高度',0,160,80],['ridge','山脊尺度',70,140,100],['sun','晨光方向',0,100,35],['crystal','冰晶高光',0,160,85]] },
    { id: 'bamboo_dawn', name: '晨隙竹庭', category: '自然', theme: 'bamboo_mist', themeName: '竹间晨光', atmosphere: 'bamboo_leaves', particle: '竹影游叶', description: '清晨竹林 · 潮湿石径', words: '竹林 竹叶 晨光 石径 林风 民谣 原声 bamboo forest acoustic', accent: '#c2bf85', second: '#759692', bg: '#142b24',
      params: [['pace','林风速度',0,180,68],['wind','竹枝摆幅',0,160,78],['depth','林深与雾',0,110,68],['beam','穿林光束',0,140,70],['foliage','竹叶密度',55,177,140],['warmth','晨光暖度',0,100,71]] },
    { id: 'tidal', name: '潮汐观测站', category: '海岸建筑', theme: 'tidal', themeName: '银蓝潮界', atmosphere: 'tidal', particle: '掠海雾滴', description: '观测平台 · 远处灯塔', words: '海岸 海浪 观测 灯塔 孤独 tidal ocean sea', accent: '#a2bbc9', second: '#6c83a0', bg: '#08121d',
      params: [['pace','潮汐运动速度',0,180,70],['wave','宽浪起伏',30,180,100],['reflection','海面反射',30,180,100],['platform','平台尺度',65,125,100],['mist','海岸湿雾',0,170,100]] },
    { id: 'reeds', name: '暮光苇原', category: '自然风场', theme: 'reeds', themeName: '烟紫余照', atmosphere: 'reeds', particle: '金穗浮絮', description: '暮色芦苇 · 连续风阵', words: '芦苇 苇原 暮光 夕阳 自然 民谣 reeds wind folk', accent: '#dbc093', second: '#a18cac', bg: '#17101a',
      params: [['pace','风场行进速度',0,180,70],['wind','宽缓风力',25,170,100],['vegetation','植被密度',35,160,100],['reedHeight','芦苇高度',55,150,100],['warmth','穗头暖光',35,160,100]] },
    { id:'sleeve_exhibit', name:'封套之外', category:'光学材质', renderer:'exhibit', theme:'sleeve_light', themeName:'纸面流光', atmosphere:'none', particle:'纯净', description:'封面的色彩延伸至远处，光沿水面折返', words:'唱片 原封面 水面 房间 倒影 光影 album sleeve vinyl', accent:'#edb780', second:'#9baabb', bg:'#201b1b',
      params:[['pace','侧光行进速度',0,160,84],['framing','封套尺寸',78,108,100],['reveal','房间光影展开',0,135,100],['beam','纸面侧光',0,135,100]] },
    { id:'metal_tide', name:'翻鳞展厅', category:'建筑', renderer:'exhibit', theme:'tide_steel', themeName:'青钢与赤铜', atmosphere:'none', particle:'纯净', description:'悬浮的金属雕塑随重拍舒展，静下来时层层合拢', words:'金属 悬浮 雕塑 潮汐 机械 鳞片 装置 铜 kinetic metal', accent:'#acccda', second:'#cb895a', bg:'#101d26',
      params:[['pace','传动速度',0,160,91],['framing','雕塑尺寸',78,108,100],['swell','开合幅度',0,160,100],['bronze','赤铜比例',0,150,83]] },
    { id:'sand_garden', name:'共振沙庭', category:'光学材质', renderer:'exhibit', theme:'ivory_sand', themeName:'浅砂象牙', atmosphere:'none', particle:'纯净', description:'细砂在镜头前跃起，聚成纹路，慢慢留下余痕', words:'克拉尼 共振 砂砾 沙盘 微距 余痕 沙面 振动 sand chladni', accent:'#e3c694', second:'#98b2bf', bg:'#1c1e21',
      params:[['pace','砂纹迁移速度',0,160,100],['framing','微距景别',78,108,100],['pattern','砂纹变化',0,140,100],['grains','砂粒数量',20,100,100],['warmth','沙面暖度',15,150,88]] },
    { id:'sun_gate', name:'日落之门', category:'建筑', renderer:'immersive', theme:'sundial', themeName:'余霞映石', atmosphere:'none', particle:'纯净',
      description:'落日穿过石门，照亮水上的长阶', words:'落日 石门 水面 日暮 夕阳 倒影 sunset gate', accent:'#ffac72', second:'#d8937d', bg:'#301b1d',
      gesture:'按住画面，沿着石阶向前看。松开后慢慢退回原处。', musicDetail:'石门在渐强段落中分开，每个字依次照亮水上阶石。',
      params:[['pace','水纹与雾气速度',0,165,88],['density','薄暮浮尘',0,145,100]] },
    { id:'ferro_tide', name:'黑金磁潮', category:'光学材质', renderer:'immersive', theme:'black_bronze', themeName:'流金墨影', atmosphere:'none', particle:'纯净',
      description:'磁液聚成尖峰，金光沿曲面流动', words:'流体 黑金 磁液 金属 液滴 黑色 metal ferrofluid', accent:'#efc28e', second:'#98abbf', bg:'#211b15',
      gesture:'移动指针吸起一簇磁液，停下后磁峰缓缓回落。', musicDetail:'低音抬起液峰，唱到的字牵动一簇磁液和它的倒影。',
      params:[['pace','液面速度',0,160,92],['swell','磁峰高度',20,145,100],['density','悬浮液珠',0,150,100],['beam','金属高光',0,140,100]] },
    { id:'rain_court', name:'听雨天井', category:'自然', renderer:'immersive', theme:'lantern_rain', themeName:'檐灯青雨', atmosphere:'none', particle:'纯净',
      description:'雨落瓦檐，锦鲤穿过月洞门的倒影', words:'院落 绿树 天井 锦鲤 鲤鱼 池塘 雨天 园林 rain court pond koi', accent:'#f6c17b', second:'#99c3ac', bg:'#1b2924',
      gesture:'轻点或划过池塘，锦鲤游离水纹后再回来。', musicDetail:'唱到的字落成池面涟漪，鼓点提亮檐灯的倒影。',
      params:[['pace','雨滴与游鱼速度',0,155,84],['density','雨丝与水纹',0,155,100],['beam','檐灯亮度',0,145,100]] },
    { id:'glass_chimes', name:'琉璃琴阵', category:'光学材质', renderer:'immersive', theme:'prismatic_room', themeName:'水晶折光', atmosphere:'none', particle:'纯净',
      description:'一列悬挂的琉璃柱，地面铺开七色光', words:'彩虹 玻璃 透光 光谱 折射 琉璃 琴阵 风铃 chimes crystal prism', accent:'#bae7ed', second:'#efcc95', bg:'#152227',
      gesture:'划过一串玻璃柱，摆动会顺着悬线传向两边。', musicDetail:'字音顺次拨动琴柱，地面折出的彩光随之明灭。',
      params:[['pace','摇曳速度',0,155,91],['beam','色散亮度',0,145,100],['density','光束浮尘',0,155,100]] },
    { id:'paper_hill', name:'纸灯山城', category:'城市', renderer:'immersive', theme:'blue_hour', themeName:'蓝调纸灯', atmosphere:'none', particle:'纯净',
      description:'小电车沿拱桥爬坡，纸屋里亮起晚灯', words:'纸艺 折纸 城镇 山坡 电车 钟楼 路灯 tram town paper', accent:'#ffcb85', second:'#9cbdec', bg:'#192849',
      gesture:'左右拖动画面看远近街巷，轻点近处的窗户点亮屋内。', musicDetail:'电车沿斜坡减速进站，沿途的纸窗跟着歌声亮起。',
      params:[['pace','电车与钟表速度',0,165,85],['beam','纸窗透光',0,140,100]] },
    { id:'night_radio', name:'午夜电台', category:'城市', renderer:'immersive', theme:'walnut', themeName:'胡桃木暖灯', atmosphere:'none', particle:'纯净',
      description:'夜窗下的胡桃木收音机与黄铜台灯', words:'收音机 复古 暖灯 书桌 玻璃 夜景 胡桃木 旋钮 night radio', accent:'#f3bf87', second:'#93adcd', bg:'#302018',
      gesture:'拖动右侧大旋钮或点刻度盘，改变光标和窗外焦点。音量与播放进度保持不变。', musicDetail:'旋钮带动指针，刻度盘的暖光随歌声推进。',
      params:[['pace','刻度游移速度',0,150,78],['beam','夜灯与刻度光',0,145,100]] },
    { id:'forest_glow', name:'林间微光', category:'自然', renderer:'immersive', theme:'forest_lantern', themeName:'苔影流萤', atmosphere:'none', particle:'纯净',
      description:'苔藓间的菌伞透出微光，萤火掠过露珠', words:'森林 蘑菇 菌伞 苔藓 微距 露珠 萤火虫 溪流 forest glow fireflies', accent:'#f7df9d', second:'#92b8ad', bg:'#18231b',
      gesture:'缓慢移动指针引导萤火，停下后光点会渐渐散开。', musicDetail:'流萤追随字音，菌褶间的光随长音铺开。',
      params:[['pace','萤火飞行速度',0,150,90],['beam','菌伞与萤光',0,145,100],['density','萤火数量',0,165,100]] },
  ];
  const themes = {}, labels = {}, atmospheres = {}, presets = {}, tunes = {};
  for (const item of items) {
    const rgb = item.accent.slice(1).match(/../g).map(v => parseInt(v, 16)).join(', ');
    themes[item.theme] = { accent: item.accent, accent2: item.second, highlight: '#eef4f6', rgb,
      bg: `radial-gradient(circle at 62% 25%, ${item.bg} 0, #05080d 64%, #020407 100%)`, glowScale: .65 };
    labels[item.id] = `${item.category} · ${item.name}`;
    if (item.atmosphere !== 'glass' && item.atmosphere !== 'none') atmospheres[item.atmosphere] = item.particle;
    presets[item.id] = { label: item.name, theme: item.theme, scene: item.id, atmosphere: item.atmosphere };
    tunes[item.id] = item.params.map(([key,label,min,max,def]) => ({ key,label,min,max,def,unit:'%' }));
    if (item.atmosphere !== 'glass' && item.atmosphere !== 'none') tunes[`atm:${item.atmosphere}`] = [
      {key:'density',label:`${item.particle}数量`,min:0,max:180,def:100,unit:'%'},
      {key:'size',label:'实体尺寸',min:40,max:180,def:100,unit:'%'},
      {key:'speed',label:'运动速度',min:0,max:180,def:100,unit:'%'}
    ];
  }
  const hints = { alpine_frost:'可互动 · 点击山谷，打开一处有限云隙', tidal:'可互动 · 点击海面触发局部潮纹',
    sleeve_exhibit:'轻点看介绍，左右滑动切歌',
    metal_tide:'轻点鳞片，拖动环看',
    sand_garden:'轻点拨砂，拖动环看',
    bamboo_dawn:'轻拖小径旁的空白处，竹枝随林风摆动',
    dusk_beacon:'点击或轻拖海面，让光纹跟着手势散开',
    reeds:'可互动 · 点击或拖动空白处，唤起有限风阵' };
  function mount() {
    for (const item of items) {
      const preset = document.createElement('button'); preset.dataset.ambientPreset = item.id;
      preset.innerHTML = `<i aria-hidden="true">◇</i><span>${item.name}</span><small>${item.description}</small>`;
      document.querySelector('#ambientPresets')?.append(preset);
      const theme = document.createElement('button'); theme.className='theme'; theme.dataset.theme=item.theme;
      theme.innerHTML=`<i></i><span>${item.themeName}</span><small>${item.category}</small>`;
      theme.style.setProperty('--theme-preview', item.accent); document.querySelector('.theme-grid')?.append(theme);
      if(item.atmosphere!=='glass' && item.atmosphere!=='none') {
        const particle=document.createElement('button');particle.dataset.atmosphere=item.atmosphere;
        particle.innerHTML=`<i aria-hidden="true">${item.id==='reeds'?'〰':item.id==='refraction'?'◈':'⋮'}</i><span>${item.particle}</span>`;
        document.querySelector('.atmosphere-switch')?.append(particle);
      }
    }
  }
  const retiredScenes = { canal_lanterns: 'rain_platform', abyss: 'tidal', refraction: 'sanctum', iridescence: 'argent', museum: 'sanctum', echo: 'galaxy', noir: 'tidal', voyage: 'tidal', titanium: 'orrery',
    halo:'galaxy', tunnel:'galaxy', prism:'argent', spectrum:'cyber', eclipse:'lunar', gallery:'sanctum',
    ripple:'lightsea', ink_wash:'bamboo_dawn', basalt_ember:'alpine_frost' };
  const retiredThemes = { ink_paper:'bamboo_mist', basalt_night:'frost_dawn', deepwater: 'ocean', refraction: 'opal', voyage: 'tidal' };
  const retiredAtmospheres = { ink_granules:'bamboo_leaves', cooling_scales:'frost_needles', abyss: 'tidal', refraction: 'prisms' };
  function migrate(raw) {
    if (!raw) return raw;
    return { ...raw, scene: retiredScenes[raw.scene] || raw.scene,
      theme: retiredThemes[raw.theme] || raw.theme,
      atmosphere: retiredAtmospheres[raw.atmosphere] || raw.atmosphere };
  }
  window.ExpansionCatalog={items,themes,labels,atmospheres,presets,tunes,hints,mount,retiredScenes,retiredAtmospheres,migrate};
})();
