'use strict';
// Build only from captures of this exact portable. No generated mock-ups,
// credentials, cache paths, user library images, or external resources.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),v=require('../package.json').version;
const base=path.join(root,'dist','release-'+v),name='Ripple-'+v+'-';
const qa=path.resolve(process.argv[2]||path.join(root,'artifacts','qa-'+v));
const run=process.argv[4]||'release';
const film=process.argv[3]||run+'-dpi1-space-preview';
const frames=process.argv[5]||run+'-dpi1-previews';
// Pass group=folder after the previews folder to select an explicit recheck.
// Only the exact same portable and dimensions qualify for a replacement.
const rechecks=new Map();
for(const arg of process.argv.slice(6)){
  const match=/^([a-z-]+)=([\w-]+)$/.exec(arg);
  assert(match&&!rechecks.has(match[1]),'Expected a unique group=folder');
  rechecks.set(match[1],match[2]);
}
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const binary=hash(fs.readFileSync(path.join(base,name+'Windows-x64.exe')));
const pages=[
  ['welcome','fresh-search.png','初次聆听','从潮声开始','打开「在线音乐」，在灯塔下播放 54 秒原创器乐《潮光手记》。内置无损音频，离线也能听。','#eccfa6',[
    ['播放原声','点这里开始播放。移动指针，观察海上漂移的暖光。',[262,635,142,62]],
    ['常听的三家','一起搜默认只查网易云、QQ 音乐和酷狗。可以单独选择其中一家。',[214,157,337,50]],
    ['更多音源','在这里展开电台、播客、私人曲库或其他音乐服务。',[1040,157,113,50]]]],
  ['passages','arrival.png','光潮','看见乐句的转折','在单曲页，封面决定光的颜色，声场决定光带的宽度与远近。真实音乐的变化会带起一阵亮光。','#8ac9ed',[
    ['横划光带','按住空白处横向拖动，碎光会沿着手势分成两股。',[448,464,593,161]],
    ['切换动效','点右上角波纹，依次切换流动、静止和关闭。',[1007,84,45,43]]]],
  ['film','stage.jpg','快选声场','把舞台拉开','单曲页点耳机旁的下箭头。切换声场，曲子会在同一位置继续，保留选定的音色。','#f6cd8f',[
    ['自然 · 现场 · 影院','自然靠近中心，现场向两侧延伸，影院增加远近层次。',[695,134,245,61]],
    ['还原','比较几次后点还原，回到打开面板时的声场。',[937,138,60,54]]]],
  ['film','cinema.jpg','声音实验室','让耳机和音箱分开记','点单曲页的耳机图标打开实验室。先选调音设备，再决定喜欢的空间。','#bcabe6',[
    ['设备记忆','耳机与音箱分别保留声场和音色。这里选择调音方案。',[249,191,231,49]],
    ['拖动声场','在声场图左右拖动改变朝向，上下拖动调节纵深。下方还可以微调扩散。',[255,319,850,255]],
    ['调音对比','点「调音已开」暂时关闭调音。点「对比上一版」试听上一次调整。',[857,48,217,58]]]],
  ['film','day.jpg','浅色主题','光落在纸上','切换浅色主题。光带沿用封面的颜色，歌词和播放控件留在明晰的一层。','#eccfa6',[
    ['看当前歌词','旋律变化时，光带围绕封面流动，避开曲名和歌词。',[526,363,208,73]],
    ['保留声音','从深色切到浅色，右上角仍显示刚才选定的影院声场。',[879,82,128,52]]]],
  ['versions-live','title-1.png','一起搜','同名的歌，谁唱的','一次搜三家，先看歌手和专辑，再看能听哪个版本。当前播放会继续。','#b4c7ac',[
    ['对照歌手','相同的歌名可能来自不同歌手或专辑，点播前先对照这两项。',[353,300,480,111]],
    ['看权限','「已核整曲」只说明这次音频时长与标注相符。点「需登录」可连接自己的账号。',[899,300,84,111]],
    ['只看一家','点平台和数量就能在已有结果里筛选。点「一起搜」恢复。',[215,160,430,45]],
    ['继续核对','点「再核对」检查下一批，悬停可先看歌手和版本。没有新条目时可重试未能确认的歌。',[1043,218,108,42]],
    ['核对结果','这一行保留刚核过的歌手、版本和时长。悬停可看同一批的全部结果。',[222,262,385,27]]]],
  ['mixed-search','checked.png','整曲与试听','这一次能听多久','这里用模拟曲目演示。同一段 54 秒音频，分别与 3 分 30 秒和 54 秒的曲目标注核对。','#e7b97b',[
    ['试听','播放版本明显短于标注，或平台明确提供片段，会标为试听。',null],
    ['已核整曲','本次实际时长与曲目标注相符。权限变化后可重新核对。',null],
    ['需登录','点击连接自己的账号。登录后仍需平台开放这首歌。',null],
    ['筛选','可只看已核整曲或试听，再按平台筛选。',null]]],
  ['mixed-live','albums.png','封面网格','循着封面选一首','在「浏览布局」切换列表、网格和拼贴。当前来源和时长筛选会跟着保留。','#b3d9d6',[
    ['换个布局','点开菜单选择。拼贴可拖动，选中封面会展开歌名和操作。',[830,87,83,54]],
    ['先核时长','封面左上角显示来源。可以直接核对时长或登录，不会开始播放。',[236,324,135,49]],
    ['播放','网格点封面播放，拼贴先选中封面，再点「播放这首」。',[301,388,100,102]]]],
  ['beacon','01-catalog.png','场景浏览','先看一眼灯塔','在「设置 → 画面 → 场景浏览」输入「暮屿」。右侧预览灯塔，左边正在听的极光仍在。','#b9d4ee',[
    ['预览','搜索只剩一个匹配时，大图显示目标场景，保留当前画面和音色。',[624,242,518,118]],
    ['收藏预览','可以直接收藏搜到的场景。点清除按钮恢复当前场景的预览。',[982,360,99,47]],
    ['应用','点卡片或在搜索框按回车应用。按向下键可把焦点移到这张卡片。',[625,451,516,111]]]],
  ['coast-light','crest.png','暮屿灯塔','让海面回应音乐','沉浸页选择「暮屿灯塔」，再点「观景」。浪尖接住封面颜色，反光的宽度和远近跟随声场。','#66c5df',[
    ['划过浪尖','轻按海面激起波纹。按住拖动时，浪尖会连成一道光痕。',[154,530,585,185]],
    ['回到播放页','按 Esc 或点右上角返回，播放和队列保持原样。',[1021,18,143,54]]]],
  ['writing','writing-ready.png','雾窗手写','让字迹留在玻璃上','场景浏览搜索「雾痕旅途」。进入后在「设置 → 歌词与舞台 → 场景歌词」里试写，歌的进度不变。','#b0cbe3',[
    ['试写','点「试写」看「雾里见你」逐笔出现。关掉设置后，也可以在雾窗上用手指或鼠标写字。',[627,280,511,125]],
    ['字迹','保留原生指写和中文笔顺，可以调节字迹大小和写入速度。',[638,471,490,180]],
    ['排布','选择错落轮换、横竖混排、等大横写或竖写。',[638,654,491,90]]]],
  ['browse-player','line.png','播放栏','边选歌，边跟唱','在曲库、歌单或在线音乐页，底栏会显示正在唱的那一句。纯音乐会留下一束随声音起伏的光。','#f2cf97',[
    ['跟着唱','点当前歌词，或在没有歌词时点「时间轴」，可以留在这页查找歌词和书签。',[584,659,334,46]],
    ['查歌词','输入歌词，按 ↓ 选中，再按回车跳转。点「返回跳转前」接着听。再点一次「查歌词」收起示例。',[584,659,334,46]],
    ['调音量','拖动底栏滑杆，或聚焦后用方向键调节。点小喇叭静音，再点恢复原音量。',[933,708,204,38]],
    ['回到歌曲','点封面或歌名，回到正在播放页。刚选的声场和音色都会保留。',[231,655,310,54]]]],
  ['film','exit.jpg','光粒消散','在星光里收尾','关闭 Ripple 主窗时，画面从右上角开始散开。关闭到托盘仍按原来的设置执行。','#efc783',[
    ['先预览','设置 → 画面 → 进场与布局 → 预览消散。预览中按 Esc 可以返回。',[227,139,277,484]],
    ['减少动效','开启舒适动效、系统减少动态效果或将特效强度设为零时，跳过消散。',[649,250,340,228]]]]
];
const slides=pages.map(([group,file,tab,title,body,color,pins])=>{
  const d=path.join(qa,group==='film'?film:rechecks.get(group)||run+'-dpi1-'+group);
  const r=JSON.parse(fs.readFileSync(path.join(d,'next-stage-qa.json'),'utf8'));
  assert(r.ok&&r.packagedSource.exeSha256===binary&&!r.rendererErrors.length&&r.screenshots.includes(file));
  assert.deepEqual(r.conditions.actual.slice(0,3),[1180,780,1]);
  // The live song positions vary with provider availability.
  const keys=file==='checked.png'?['clip','full','login','filters']:null;
  if(group==='versions-live'){
    const row=r.titles[0];
    if(row.receipt?.bounds){
      const [x,y,w,h]=row.receipt.bounds;
      pins[4][2]=[x-4,y-2,Math.min(449,w),h+4];
    }
    const {netease,qq,kugou}=row.sources||{};
    if(row.title&&netease&&kugou&&qq===0){
      body='搜《'+row.title+'》，网易云有 '+netease+' 条，酷狗有 '+kugou+' 条。可以单独重试 QQ 音乐，当前播放会继续。';
    }
    const first=row.first.slice(0,2);
    if(first.length===2&&first.every(v=>v.title===row.title&&v.artist&&v.artist.length<=10)&&first[0].artist!==first[1].artist){
      pins[0][1]='前两首都叫《'+row.title+'》。第一首由'+first[0].artist+'演唱，第二首是'+first[1].artist+'的版本。';
    }
  }
  if(keys){
    for(let i=pins.length-1;i>=0;i--){
      const bounds=r.pins?.[keys[i]];
      if(bounds)pins[i][2]=bounds;
      else pins.splice(i,1);
    }
    assert(pins.length>=2,'Missing search hotspots');
  }
  if(group==='mixed-live'&&r.search?.counts?.qq===0&&r.search?.errors?.includes('QQ 音乐')&&r.search.counts.netease&&r.search.counts.kugou){
    body='这次搜《'+r.query+'》，网易云和酷狗先给出了结果。QQ 音乐暂时没返回歌曲，可以单独重试。';
    pins.unshift(['重试一家','点「重试 QQ 音乐」，只补查暂时没有回应的平台。其他平台的歌曲仍可以选。',[473,232,95,38]]);
  }
  if(group==='browse-player'){
    const box=id=>r.words.boxes.find(b=>b.id===id);
    assert(r.words.inside&&!r.words.overlap&&r.words.hit.length===0&&r.words.caption==='潮声越过礁石');
    for(const [i,id] of ['#miniCue','#miniCue','.mini-volume','#miniPlayerOpen'].entries()){
      const {l,t,w,h}=box(id);
      pins[i][2]=[l-2,t-2,w+4,h+4];
    }
    const m=r.timeline;
    assert(m.trigger==='miniCue'&&m.current===r.words.caption&&m.bottom<m.barTop&&r.screenshots.includes('timeline.png'));
    pins[1].push({label:'歌曲时间轴',rect:[m.left+10,m.top+61,m.right-m.left-21,151],
      src:'data:image/png;base64,'+fs.readFileSync(path.join(d,'timeline.png')).toString('base64')});
  }
  if(file==='stage.jpg'){
    assert.equal(r.roomPins?.length,pins.length,'Quick picker changed during recording');
    for(const [i,bounds] of r.roomPins.entries())pins[i][2]=bounds;
  }
  for(const [,,[x,y,w,h]] of pins)assert(x>=0&&y>=0&&w>0&&h>0&&x+w<=1180&&y+h<=780);
  const kind=group==='mixed-search'?'模拟曲目':group==='mixed-live'||group==='versions-live'?'公开检索':
    file==='exit.jpg'?'关窗':group==='beacon'?'搜索预览':group==='writing'?'试写样张':group==='welcome'?'在线音乐':'《潮光手记》';
  const data=fs.readFileSync(path.join(d,file));
  return {tab,title,body,color,pins,kind,outline:!!keys||group==='versions-live'||group==='browse-player',reel:file==='exit.jpg',src:'data:image/'+(file.endsWith('jpg')?'jpeg':'png')+';base64,'+data.toString('base64')};
});
// Optional second case on the search page. Add it only if both displayed
// recordings were actually played to their natural ends by this portable.
if(rechecks.has('long-listen')){
  const dir=path.join(qa,rechecks.get('long-listen')),file='two-versions.png';
  const r=JSON.parse(fs.readFileSync(path.join(dir,'next-stage-qa.json'),'utf8'));
  assert(r.ok&&r.packagedSource.exeSha256===binary&&!r.rendererErrors.length&&r.screenshots.includes(file));
  assert.deepEqual(r.conditions.actual.slice(0,3),[1180,780,1]);
  const a=r.comparison;
  const pins=[['已核整曲','点这里筛出时长相符的录音。时长核对本身不能保证一直听到结尾。',a.filter]];
  for(const [source,artist,label] of [['netease','儿歌大全','网易云'],['qq','儿歌多多','QQ 音乐']]){
    const t=a.items.find(p=>p.source===source&&p.artist===artist&&p.title==='茉莉花');
    const stream=r.runs.find(p=>p.src===source&&p.artist===artist&&p.title===t?.title);
    assert(t?.verified==='已核整曲'&&stream?.mixed&&stream.duration>90&&Math.abs(stream.end-stream.duration)<.2&&
      !stream.seeking&&!stream.errors&&stream.peak.every(n=>n>4));
    const seconds=Math.floor(stream.duration);
    const frame='player-'+source+'.png';
    assert(r.screenshots.includes(frame)&&r.players.some(t=>t.platform===source&&t.artist===artist&&t.sameSelection));
    pins.push([label,artist+'版，约 '+Math.floor(seconds/60)+' 分 '+(seconds%60)+' 秒。留意封面旁的光带。再点一次回到检索结果。',t.bounds,{
      label:label+' · '+artist+'版',rect:[260,222,478,272],
      src:'data:image/png;base64,'+fs.readFileSync(path.join(dir,frame)).toString('base64')
    }]);
  }
  pins.push(['查下一批','这里显示刚核对的结果。想找别的演唱版本，可以点右上方的「再核对」。',a.summary]);
  for(const [,,[x,y,w,h]] of pins)assert(x>=0&&y>=0&&w>0&&h>0&&x+w<=1180&&y+h<=780);
  const chapter=slides.find(p=>p.tab==='一起搜');
  chapter.other={
    tab:chapter.tab,title:'同名的歌，两种演绎',color:'#8bd8c7',kind:'公开检索',
    body:'一次搜《茉莉花》，两个版本都在 Ripple 播到了结尾。点下面的平台名，看看同一首歌怎样随封面换色。',
    pins,outline:true,reel:false,src:'data:image/png;base64,'+fs.readFileSync(path.join(dir,file)).toString('base64')
  };
  rechecks.delete('long-listen');
}
for(const group of rechecks.keys())assert(group!=='film'&&pages.some(p=>p[0]===group),'Unknown group '+group);
// Clean WebP captures from the same portable. The separate gallery run
// checks that queue state and sound survive all 31 scene changes.
const dir=path.join(qa,frames);
const preview=JSON.parse(fs.readFileSync(path.join(dir,'next-stage-qa.json'),'utf8'));
assert(preview.ok&&preview.packagedSource.exeSha256===binary&&!preview.rendererErrors.length);
assert.deepEqual(preview.conditions.actual.slice(0,3),[1180,780,1]);
const categories=['自然','城市','水墨','建筑','天体','光学材质'];
const scenes=Object.entries(preview.gallery).map(([id,s])=>{
  assert(/^[a-z_]+$/.test(id)&&categories.includes(s.category)&&s.preview?.contrast>6&&preview.screenshots.includes(id+'.png'));
  const image=fs.readFileSync(path.join(dir,'frames',id+'.webp'));
  assert(image.toString('ascii',8,12)==='WEBP');
  return {name:s.name,group:s.category,detail:s.description,stage:s.stage===id,src:'data:image/webp;base64,'+image.toString('base64')};
}).sort((a,b)=>categories.indexOf(a.group)-categories.indexOf(b.group));
assert.equal(new Set(scenes.map(s=>s.name)).size,31);
assert.equal(scenes.filter(s=>s.stage).length,4);
const template=fs.readFileSync(path.join(__dirname,'experience.html'),'utf8');
const embedded={scenes,slides};
const html=template.replaceAll('{{version}}',v).replace(/{{(slides|scenes)}}/g,(_,key)=>JSON.stringify(embedded[key]).replace(/</g,'\\u003c'));
const dst=path.join(base,name+'guide.html');
fs.writeFileSync(dst,html);
console.log(path.basename(dst),fs.statSync(dst).size,hash(html));
