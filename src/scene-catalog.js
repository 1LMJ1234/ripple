(() => {
  'use strict';
  const items = [
{"id":"fogged_car","modeOnly":true,"name":"雾痕旅途","category":"城市","theme":"fogged","themeName":"玻璃余光","description":"擦雾显字 · 车灯掠影","accent":"#b8c9ca","second":"#dcc39f","bg":"#172933","atmosphere":"none","particle":"纯净","words":"雾窗夜行 叙事 空间 歌词 city car","params":[["pace","环境运行节奏",0,150,60]]},
{"id":"city_lights","modeOnly":true,"name":"天际灯谱","category":"城市","theme":"citypoem","themeName":"城市金辉","description":"航拍灯阵 · 街区成诗","accent":"#a9c9d7","second":"#e1bc7b","bg":"#0c1d2d","atmosphere":"none","particle":"纯净","words":"城市灯诗 叙事 空间 歌词 city car","params":[["pace","环境运行节奏",0,150,60]]},
{"id":"rain_platform","modeOnly":true,"name":"末班雨站","category":"城市","theme":"platform_night","themeName":"末班车","description":"微缩站台 · 雨中灯牌","accent":"#d7a777","second":"#9a9acf","bg":"#161925","atmosphere":"none","particle":"纯净","words":"雨夜 站台 火车 歌词","params":[["pace","环境运行节奏",0,150,60]]},
    { id: 'alpine_frost', name: '霜脊天境', category: '自然', theme: 'frost_dawn', themeName: '霜蓝晨光', atmosphere: 'frost_needles', particle: '霜晶悬针', description: '冷岩雪脊 · 黎明云海', words: '雪 山 霜 山脊 古典 后摇 alpine frost mountain', accent: '#b6cde0', second: '#d3af86', bg: '#0c172d',
      params: [['pace','山谷行进速度',0,180,55],['cloud','云海高度',0,160,80],['ridge','山脊尺度',70,140,100],['sun','晨光方向',0,100,35],['crystal','冰晶高光',0,160,85]] },
    { id: 'ink_wash', name: '墨流宣境', category: '水墨', theme: 'ink_paper', themeName: '暖白宣纸', atmosphere: 'ink_granules', particle: '墨屑湿缘', description: '湿墨分叉 · 纤维留白', words: '墨 水墨 纸 宣纸 古琴 钢琴 安静 ink wash paper', accent: '#b0a48b', second: '#736b5d', bg: '#24231f',
      params: [['pace','墨流速度',0,180,65],['ink','墨色浓度',30,160,100],['wet','湿润程度',0,160,100],['diffusion','渗化速度',0,160,80],['space','留白比例',50,75,60],['paper','纸色：暖白 / 夜墨',0,100,0]] },
    { id: 'basalt_ember', name: '焰息熔谷', category: '自然', theme: 'basalt_night', themeName: '夜岩余温', atmosphere: 'cooling_scales', particle: '凝火鳞屑', description: '夜色岩谷 · 熔流与冷壳', words: '火山 熔岩 玄武岩 山谷 冷却壳 凝火鳞屑 火光 电子 摇滚 lava basalt volcanic', accent: '#dea579', second: '#8084a2', bg: '#151521',
      params: [['pace','熔岩速度',0,180,68],['crust','冷却壳比例',0,145,72],['seams','岩缝光度',0,150,75],['heat','热扰动',0,125,65],['scales','碎屑数量',0,160,100]] },
    { id: 'bamboo_dawn', name: '晨隙竹庭', category: '自然', theme: 'bamboo_mist', themeName: '竹间晨光', atmosphere: 'bamboo_leaves', particle: '竹影游叶', description: '清晨竹林 · 潮湿石径', words: '竹林 竹叶 晨光 石径 林风 民谣 原声 bamboo forest acoustic', accent: '#c2bf85', second: '#759692', bg: '#142b24',
      params: [['pace','林风速度',0,180,68],['wind','竹枝摆幅',0,160,78],['depth','林深与雾',0,110,68],['beam','穿林光束',0,140,70],['foliage','竹叶密度',55,177,140],['warmth','晨光暖度',0,100,71]] },
    { id: 'tidal', name: '潮汐观测站', category: '海岸建筑', theme: 'tidal', themeName: '银蓝潮界', atmosphere: 'tidal', particle: '掠海雾滴', description: '观测平台 · 远处灯塔', words: '海岸 海浪 观测 灯塔 孤独 tidal ocean sea', accent: '#a2bbc9', second: '#6c83a0', bg: '#08121d',
      params: [['pace','潮汐运动速度',0,180,70],['wave','宽浪起伏',30,180,100],['reflection','海面反射',30,180,100],['platform','平台尺度',65,125,100],['mist','海岸湿雾',0,170,100]] },
    { id: 'reeds', name: '暮光苇原', category: '自然风场', theme: 'reeds', themeName: '烟紫余照', atmosphere: 'reeds', particle: '金穗浮絮', description: '暮色芦苇 · 连续风阵', words: '芦苇 苇原 暮光 夕阳 自然 民谣 reeds wind folk', accent: '#dbc093', second: '#a18cac', bg: '#17101a',
      params: [['pace','风场行进速度',0,180,70],['wind','宽缓风力',25,170,100],['vegetation','植被密度',35,160,100],['reedHeight','芦苇高度',55,150,100],['warmth','穗头暖光',35,160,100]] },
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
  const hints = { alpine_frost:'可互动 · 点击山谷，打开一处有限云隙', ink_wash:'可互动 · 点击留白，落下一滴湿墨', tidal:'可互动 · 点击海面触发局部潮纹',
    basalt_ember:'点击熔岩河，光纹沿河道散开',
    bamboo_dawn:'轻拖小径旁的空白处，竹枝随林风摆动',
    reeds:'可互动 · 点击或拖动空白处，唤起有限风阵' };
  function mount() {
    for (const item of items) {
      const preset = document.createElement('button'); preset.dataset.ambientPreset = item.id;
      preset.innerHTML = `<i aria-hidden="true">◇</i><span>${item.name}</span><small>${item.description}</small>`;
      if(!item.modeOnly)document.querySelector('#ambientPresets')?.append(preset);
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
  const retiredScenes = { canal_lanterns: 'rain_platform', abyss: 'tidal', refraction: 'sanctum', iridescence: 'argent', museum: 'sanctum', echo: 'halo', noir: 'tidal', voyage: 'tidal', titanium: 'orrery' };
  const retiredThemes = { deepwater: 'ocean', refraction: 'opal', voyage: 'tidal' };
  const retiredAtmospheres = { abyss: 'tidal', refraction: 'prisms' };
  function migrate(raw) {
    if (!raw) return raw;
    return { ...raw, scene: retiredScenes[raw.scene] || raw.scene,
      theme: retiredThemes[raw.theme] || raw.theme,
      atmosphere: retiredAtmospheres[raw.atmosphere] || raw.atmosphere };
  }
  window.ExpansionCatalog={items,themes,labels,atmospheres,presets,tunes,hints,mount,retiredScenes,retiredAtmospheres,migrate};
})();
