/* One stage library for previews, groups and persistent selection. */
(function(root){
  'use strict';
  const groups=Object.freeze([{id:'all',label:'全部'},{id:'folio',label:'歌词排演'},{id:'light',label:'光影演出'},{id:'type',label:'文字空间'},{id:'intimate',label:'安静与对话'},{id:'scenic',label:'场景舞台'}].map(Object.freeze));
  const stages=Object.freeze([
    ['darkroom','暗房显影','light','光的底片 · 原曲封面在相纸里慢慢显影'],
    ['facade','建筑投影','light','合页立面 · 投影穿过立柱和折墙'],
    ['glass_type','玻璃浮雕','type','棱面 · 声音从双层磨砂玻璃里浮起'],
    ['movable_type','活字铸造','type','字模工坊 · 铅字随乐句落进纸面'],
    ['longtake','电影长镜头','light','穿廊 · 从近景门框推向远墙，听见侧廊回声'],
    ['arena_live','现场演唱会','light','灯海 · 从观众席看向主屏与两翼灯架'],
    ['piano_action','琴槌之间','light','划过琴槌，看琥珀色的弦随歌声震动'],
    ['tide_reef','潮汐暗礁','light','点触海面，扰动月光与歌词的倒影'],
    ['signal_valley','山谷电波','light','沿山谷拖动，接力点亮远处的信号塔'],
    ['silk_veil','风动纱幕','light','向两边拨动纱幕，让追光掠过唱词'],
    ['hanabi','花火渡口','scenic','烟火沿着字尾升空，流光落在江面'],
    ['pixelport','像素夜航','scenic','云海之上，戴耳机的猫跟着旋律点头'],
    ['giltwood','金箔长卷','scenic','唱词拂开金线，白鹤越过黛青远山'],
    ['murmuration','千羽星图','scenic','歌字随雁阵掠过山脊，群鸟在暮空聚成鲸影'],
    ['chronograph','鎏金时差','scenic','唱词随擒纵轮落位，金色刻度跟着音节走'],
    ['marquee','追光剧院','scenic','追光逐词移位，唱词倒映在舞台地板上'],
    ['lyric_book','纸页长歌','scenic','书页正文 · 横竖阅读与随唱大字'],
    ['lyric_paper','旋律日报','scenic','歌名报头 · 三栏随唱正文'],
    ['bound_book','灯下诗卷','scenic','双页装帧 · 逐词落墨与书脊翻页'],
    ['city_lights','天际灯谱','scenic','曼哈顿夜航 · 建筑灯光组成歌词'],
    ['fogged_car','雾痕旅途','scenic','湿玻璃 · 随歌书写与车灯掠影'],
    ['rain_platform','末班雨站','scenic','雨夜车站 · 湿地倒影与逐字亮屏'],
    ['neon_alley','霓虹后巷','scenic','冷暖霓虹 · 巷口灯牌与湿街倒影'],
    ['folio_contact','唱片侧写','folio','唱片封面与歌词相映，乐段展开时缓缓推近'],
    ['folio_arcade','弦上诗笺','folio','七根细弦沿歌声舒展，长音留出余白'],
    ['folio_cut','对白分镜','folio','按整句切换构图，用一线微光标记进度'],
    ['folio_still','静读','folio','定幅 · 当前句与后续诗行'],
    ['folio_glow','流光唱词','folio','大字逐词扫亮 · 微光和低对比后续行'],
    ['folio_steps','分栏云阶','folio','三栏错落 · 按阅读方向展开'],
    ['folio_press','夜报','folio','报刊跨栏标题 · 整曲分版与栏内正文'],
    ['folio_rail','墨轨','folio','主句锚定 · 前后句按实际高度避让'],
    ['folio_voice','分节独白','folio','大小字组 · 真实词组节奏与叠行'],
    ['folio_scatter','词岛','folio','测量词组 · 主词居中 · 周围词组自动避让'],
    ['folio_ensemble','合唱信笺','folio','交错信笺 · 同一时间点的两条原文各自显字'],
    ['folio_loop','回音字环','folio','字宽决定弧上间距 · 后续句淡入'],
    ['folio_clock','摆轮诗行','folio','以主句为摆轮轴 · 邻句沿圆弧避让'],
    ['folio_paint','凝彩字印','folio','切句时轮换滑入、回摆和盖印'],
    ['folio_frames','留光分镜','folio','按唱词分段 · 语段显字 · 间奏时给文字与灯光留白'],
    ['prism','棱光航道','light','纵深光轨 · 大字追镜 · 真实歌曲能量响应'],
    ['halo','回声环幕','light','环形光幕 · 同心回声 · 清晰的中心歌词'],
    ['letterpress','折页剧场','type','纸面折光 · 左右交错的诗句 · 连贯推镜'],
    ['pv','PV 字幕','light','横竖交错 · 金色轨迹与字间追镜'],
    ['aurora','光谱剧场','light','立体折光雕塑 · 纵深光迹与重音光浪'],
    ['spotlight','聚光独白','intimate','聚光留白 · 当前句独白 · 光晕随真实音量呼吸'],
    ['duet','双岸回声','type','左右两岸交替排版 · 平滑往返，不推断演唱声部'],
    ['wave','潮汐字浪','type','字素沿弧线舒展 · 高低与倾角 · 连续换句'],
    ['scatter','散字星图','type','字粒错落 · 沿着句子穿行'],
    ['stairs','云上阶梯','type','错层阶梯 · 文字逐级向上'],
    ['dial','时光弧盘','type','弧形排字 · 缓慢转动的时间刻度'],
    ['kinetic','镜头字幕','type','大字跟随 · 连续歌词空间'],
    ['orbit','环绕镜头','type','旋转构图 · 镜头缓缓环游'],
    ['ribbon','流动诗带','type','衬线诗句 · 纵向连贯移动'],
    ['horizon','远景留白','intimate','小字与留白 · 保留呼吸的空间'],
    ['dusk','暮色帷幕','intimate','柔和帷幕 · 沉静的衬线诗句'],
    ['poem','静谧诗页','intimate','固定镜头 · 安静阅读当前句'],
    ['cinema','纸上镜头','type','左对齐诗句 · 连续电影运镜'],
    ['panorama','横移长镜','type','沿水平方向穿过相邻诗句'],
    ['constellation','星轨漫游','type','沿纵深曲线漫游 · 轻微旋转构图'],
    ['chat','聊天框舞台','intimate','封面头像 · 交替消息 · 输入后发送']
  ].map(([id,label,group,detail])=>Object.freeze({id,label,group,detail})));
  function list(group='all'){return stages.filter(s=>group==='all'||s.group===group);}
  function find(id){return stages.find(s=>s.id===id)||null;}
  const defaultPool=Object.freeze(['folio_glow','folio_rail','folio_voice','folio_paint','folio_steps']);
  function normalizePool(pool){
    if(!Array.isArray(pool))return [...defaultPool];
    return [...new Set(pool.filter(id=>find(id)))];
  }
  function drawFromPool(pool,previous,random=Math.random){
    const choices=pool.length>1?pool.filter(id=>id!==previous):pool;
    return choices[Math.floor(random()*choices.length)]||null;
  }
  const api={groups,stages,list,find,normalizePool,drawFromPool};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.StageCatalog=api;
})(typeof window==='undefined'?globalThis:window);
