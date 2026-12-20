'use strict';
// Build a single, offline album from the same packaged executable. Exported
// images come from the real scene compositor and Windows QA captures.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),crypto=require('node:crypto');
const base=path.resolve(__dirname,'..'),ver='8.100.57',dir=path.join(base,'dist','release-'+ver);
const prefix=process.argv[2],ffmpeg=process.argv[3]||'ffmpeg.exe';
if(!prefix)throw Error('node tools/build-visual-guide.cjs <directory/prefix> [ffmpeg.exe]');
const file='Ripple-'+ver;
const digest=crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,file+'-Windows-x64.exe'))).digest('hex');
const sources=new Map();
function folder(mode){
  if(sources.has(mode))return sources.get(mode);
  const folder=path.resolve(prefix+'-dpi1-'+mode);
  const run=JSON.parse(fs.readFileSync(path.join(folder,'next-stage-qa.json'),'utf8'));
  assert.ok(run.ok&&!run.rendererErrors.length,mode+' QA incomplete');
  assert.equal(run.packagedSource.exeSha256,digest,'Different package in '+mode);
  sources.set(mode,folder);
  return folder;
}
function image(b){
  assert.equal(b.toString('ascii',8,12),'WEBP');
  return 'data:image/webp;base64,'+b.toString('base64');
}
const scenes=[
  {"id":"dusk_beacon","tip":"灯塔扫过海雾。拖过礁石前的海面，潮光会沿指尖散开。","name":"暮屿灯塔","category":"自然","stage":false},
  {"id":"fogged_car","tip":"歌词沿笔顺写在水汽上。拖动玻璃写下自己的字，窗外的灯光会从笔画间透进来。","name":"雾痕旅途","category":"城市","stage":true},
  {"id":"rain_platform","tip":"在站台等一班夜车。试试低位取景，让灯牌、雨水和车头的光在同一条视线上相遇。","name":"末班雨站","category":"城市","stage":true},
  {"id":"neon_alley","tip":"切到深夜，看书店的霓虹映在雨后的街面。调整雨量和景深，远楼的窗灯也会随之改变。","name":"霓虹后巷","category":"城市","stage":true},
  {"id":"city_lights","tip":"拖动镜头掠过街区，看楼窗亮起歌词。可以把整句点亮换成逐笔灯绘。","name":"天际灯谱","category":"城市","stage":true},
  {"id":"alpine_frost","tip":"阳光落在迎光的山脊。轻点山谷，云海会短暂打开一道缝隙。","name":"霜脊天境","category":"自然","stage":false},
  {"id":"ink_wash","tip":"向宣纸的留白处点一滴墨，看它在纸纹间慢慢晕开。","name":"墨流宣境","category":"水墨","stage":false},
  {"id":"bamboo_dawn","tip":"在竹径旁轻轻拖动，枝梢和竹叶会顺着风向弯动。","name":"晨隙竹庭","category":"自然","stage":false},
  {"id":"reeds","tip":"在水道两侧拖出一道风，看芦穗先后低头，暖光拂过穗尖。","name":"暮光苇原","category":"自然","stage":false},
  {"id":"basalt_ember","tip":"轻点熔岩河，光纹会沿岩石围起的河道散开。","name":"焰息熔谷","category":"自然","stage":false},
  {"id":"tidal","tip":"点一下栈桥旁的海面，看波纹把倒影轻轻揉散。","name":"潮汐观测站","category":"建筑","stage":false},
  {"id":"aurora","tip":"轻触天空，拨动山谷上方的极光。","name":"极境光幕","category":"自然","stage":false},
  {"id":"galaxy","tip":"轻触旋臂，点亮一圈星尘。","name":"深空旋臂","category":"天体","stage":false},
  {"id":"nebula","tip":"点亮云层深处的尘埃，观察冷暖星光如何交汇。","name":"星云脉息","category":"天体","stage":false},
  {"id":"lunar","tip":"点击月光落在水面的位置，唤起一阵远潮。","name":"月隐潮境","category":"自然","stage":false},
  {"id":"lightsea","tip":"点击海面，把一阵浪峰送向落日。","name":"镜海潮汐","category":"自然","stage":false},
  {"id":"gallery","tip":"点击光廊，切换光线汇聚的位置。","name":"黑曜序厅","category":"建筑","stage":false},
  {"id":"sanctum","tip":"轻触列柱，看拱顶与地面的光影呼应。","name":"天穹圣殿","category":"建筑","stage":false},
  {"id":"cyber","tip":"拖动改变地貌的观看角度。点击地表可以触发频段光圈。","name":"频域拓扑","category":"光学材质","stage":false},
  {"id":"eclipse","tip":"点亮山峦上方的日冕。","name":"绒夜月蚀","category":"天体","stage":false},
  {"id":"magnetar","tip":"轻触磁光，扰动局部的光丝。","name":"极夜磁穹","category":"天体","stage":false},
  {"id":"prism","tip":"点一下棱镜，让彩光散开。","name":"光谱棱界","category":"光学材质","stage":false},
  {"id":"spectrum","tip":"轻触频环，点亮一段正在跳动的声谱。","name":"频环序列","category":"光学材质","stage":false},
  {"id":"argent","tip":"轻触银色曲面，展开一道褶皱。","name":"流银织幕","category":"光学材质","stage":false},
  {"id":"halo","tip":"轻点双环，激起一瞬光芒。","name":"曜环共振","category":"光学材质","stage":false},
  {"id":"tunnel","tip":"点亮航道，送出一束穿行的光。","name":"光谱跃迁","category":"光学材质","stage":false},
  {"id":"silk","tip":"点过绸面，留下一道柔和的波折。","name":"声纹绸幕","category":"光学材质","stage":false},
  {"id":"shockwave","tip":"点击星体，释放一圈音浪。","name":"引力脉冲","category":"天体","stage":false},
  {"id":"ripple","tip":"慢慢滑过镜面，让几道涟漪相遇。","name":"液镜回声","category":"光学材质","stage":false},
  {"id":"singularity","tip":"轻触吸积盘，唤起绕行的光潮。","name":"引力光井","category":"天体","stage":false},
  {"id":"orrery","tip":"点一下悬环，追随刻度之间的金属反光。","name":"铂环天仪","category":"光学材质","stage":false}
].map(item=>({...item,src:image(fs.readFileSync(path.join(folder('previews'),'frames',item.id+'.webp')))}));
const ui=[
  ["daily/tide","单曲光潮","日常","在单曲页点一下光带，粒子会从触点散开。右上角波纹按钮可切换流动、静止和关闭。"],
  ["sound-path/headphones","耳机声场","调音","点「调音 → 声场与环绕」，选耳机。拖动中央圆点改变方向和深度，点声道试听位置。"],
  ["catalog-live/radio-player","此刻的声音","音源","从在线音乐首页进入精选电台。下方的波形来自当前播出的声音，暂停会断开直播。"],
  ["daily/daily-light","日光下的浅色","日常","在浅色主题里保留封面的海蓝和灯塔的暖色。文字下方留出清晰的阅读区。"],
  ["sound-path/speakers","音箱声场","调音","点「音箱」恢复独立的调音记录。中间的直达声保留，两侧反射更轻。实际输出设备在「设备与个人听感」中选。"],
  ["catalog/sources","全部音源","音源","从「在线音乐 → 音源」选择曲库。可连接家里的服务器，导入 RSS，也可跳转到订阅平台的官网。"],
  ["writing/writing-ready","在雾窗试写","日常","从设置进入「歌词与舞台 → 场景歌词 → 雾窗字迹」，在上方点「试写」。单独设置雾窗字体，其他页面不受影响。"],
  ["pv-focus/01-held-note","长音与追光","日常","在 PV 歌词舞台听一段长音，追光随正在演唱的词移动。拖动进度后仍跟随歌曲时间。"],
  ["pv-focus/03-duet","双声部","日常","使用带分声部信息的歌词。两边按各自的时间点亮，重叠处仍能看清谁在唱。"],
  ["sound-path/presets","十二种预设","调音","从「声效与预设」选择听感。试试私人影院、木吉他现场、久听舒缓，也可以给播客选对白清晰。"],
  ["sound-path/reference","用一段原声比较","调音","点「试听原声」临时插入《潮光手记》。停止试听后回到原曲。直播会重新连接。"],
  ["catalog/online-home","发现与试听","音源","在线音乐首页的《潮光手记》内置在应用中，断网也能播。右侧另有独立音乐、公共录音、精选电台与播客入口。"],
  ["catalog-live/radio-detail","电台详情","音源","点歌名可查看电台、直播格式和来源，直播期间会收起定位、变速和书签。"],
  ["beacon/05-wake","指尖的海浪","日常","在「暮屿灯塔」打开观景，沿画面下方的水面划过。浪花会逐渐消散。按 Esc 回到播放界面。"]
].map(([key,name,category,tip])=>{
  const [mode,capture]=key.split('/');
  const input=path.join(folder(mode),capture+'.png');
  const buf=execFileSync(ffmpeg,['-nostdin','-v','error','-i',input,'-frames:v','1','-c:v','libwebp',
    '-quality','94','-f','webp','pipe:1'],{windowsHide:true,maxBuffer:4*1024*1024});
  return {name,category,tip,id:'screen-'+capture,ui:true,src:image(buf)};
});
const pages=[...ui.slice(0,3),scenes[1],scenes[2],scenes[0],...ui.slice(3,9),...scenes.slice(3,9),...ui.slice(9),...scenes.slice(9)];
assert.equal(new Set(pages.map(k=>k.id)).size,45);
const template=fs.readFileSync(path.join(__dirname,'visual-guide.html'),'utf8');
const html=template.replace('%%DATA%%',()=>JSON.stringify(pages).replace(/</g,'\\u003c'));
const output=path.join(dir,file+'-scenes.html');
fs.writeFileSync(output,html);
console.log({images:pages.length,bytes:fs.statSync(output).size,exe:digest});
