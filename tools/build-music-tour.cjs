'use strict';
// node tools/build-music-tour.cjs [desktop series]
// Only accept captures made by the current packaged executable.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {version}=require('../package.json');
const qa=path.resolve(__dirname,'../artifacts/qa-'+version);
const release=path.resolve(__dirname,'../dist/release-'+version);
const prefix='Ripple-'+version,series=process.argv[2]||'release';
const digest=file=>crypto.createHash('sha256').update(fs.readFileSync(path.join(release,file))).digest('hex');
const binary=digest(prefix+'-Windows-x64.exe');
const archive=digest('win-unpacked/resources/app.asar');
function capture(key,file){
  const source=key==='light-show'&&process.argv[3]||series;
  const dir=path.join(qa,source+'-dpi1-'+key);
  const run=JSON.parse(fs.readFileSync(path.join(dir,'next-stage-qa.json'),'utf8'));
  if(!run.ok||run.rendererErrors.length||run.packagedSource.exeSha256!==binary||run.packagedSource.archiveSha256!==archive)throw Error('Check capture '+file);
  if(file.includes('-lyric-')&&file.endsWith('.webp')){
    const image=require('node:child_process').execFileSync(process.env.RIPPLE_FFMPEG||'ffmpeg.exe',
      ['-v','error','-nostdin','-i',path.join(dir,file.replace(/\.webp$/,'.png')),'-frames:v','1',
       '-c:v','libwebp','-quality','94','-f','image2pipe','pipe:1'],{windowsHide:true,maxBuffer:12000000});
    if(image.toString('ascii',0,4)!=='RIFF'||image.toString('ascii',8,12)!=='WEBP')throw Error('WebP capture '+file);
    // image2pipe emits each complete packet with its own final RIFF header.
    if(image.readUInt32LE(4)!==image.length-8)throw Error('Incomplete WebP '+file);
    return 'data:image/webp;base64,'+image.toString('base64');
  }
  const type=file.endsWith('.webp')?'webp':file.endsWith('.jpg')?'jpeg':'png';
  return 'data:image/'+type+';base64,'+fs.readFileSync(path.join(dir,file)).toString('base64');
}
const city=name=>capture('city-lights',name+'.png'),scene=name=>capture('light-show',name+'.png');
const scope={window:{}};
require('node:vm').runInNewContext(fs.readFileSync(require.resolve('../src/scene-catalog'),'utf8'),scope);
const registry=require('../src/scene-registry').build(scope.window.ExpansionCatalog.items);
const chosen=new Set();
function chapter(name,kind,ids){
  const items=ids.map((key)=>{
    const scene=registry.find(x=>x.id===key);
    if(!scene?.musicDetail||chosen.has(key))throw Error('Missing or duplicated '+key);
    chosen.add(key);
    return scene;
  });
  const stages=(id,phase)=>capture('light-show',id+(name==='新景'||name==='演出'?'-lyric-':'-')+phase+'.webp');
  return [name,'',kind,'',items.map(x=>x.name),
    ids.map(id=>stages(id,'verse')),items.map(x=>x.musicDetail),
    ...['build','chorus','wake','encore'].map(phase=>ids.map(id=>stages(id,phase)))];
}
const pages=[
  chapter('新景','沿着歌声去远方',['hanabi','pixelport','giltwood']),
  chapter('演出','随歌铺开的舞台',['murmuration','chronograph','marquee']),
  chapter('城市','雨与夜色',['city_lights','rain_platform','neon_alley','fogged_car']),
  chapter('山野','风与水汽',['reeds','bamboo_dawn','alpine_frost']),
  chapter('潮汐','海面与倒影',['dusk_beacon','tidal','lightsea','lunar']),
  chapter('天体','星尘与引力',['galaxy','nebula','shockwave','singularity','magnetar']),
  chapter('光学','金属与绸缎',['orrery','silk','argent']),
  chapter('空间','光与纵深',['sanctum','cyber','aurora']),
  ['同机位对照','夜航，三秒之后','天际灯谱　/　受控对照','从相同起点向前播放三秒，固定镜头和歌词。切换下方按钮，留意渡船在水面的位置、电梯的高度和幕墙里的天光。这里用模拟频段分开演示各处的变化。',['安静','低频','中频','高频','合奏'],['base','bass','voice','air','swell'].map(key=>capture('city-lights','light-'+key+'.jpg'))],
  ['调节','让画面跟上乐段','设置　/　画面　/　基础响应','「场景随乐变化」默认自然，想放大景物的变化可以选鲜明。打开「舒适动效」会收起音乐联动。天际灯谱的夜色和歌词可以单独设置。',['随乐强度','米白歌词','月灰歌词'],[scene('music-glow'),city('song-umber'),city('moon')]]
];
if(chosen.size!==registry.length)throw Error('Incomplete scene guide');
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>Ripple · 乐段与场景</title>
<style>
*{box-sizing:border-box}body{margin:0;background:radial-gradient(80vw 80vh at 20% -20%,#283843,transparent),#0c1016;color:#f5f3ea;font:15px/1.7 "Segoe UI","Microsoft YaHei UI",sans-serif;--dim:#aebccc;--gold:#efd099;--line:#ffffff26;--hover:#ffffff0d}
main{width:min(1540px,93%);margin:0 auto;padding:26px 0}header,footer,nav,section,aside,div{display:flex;align-items:center;gap:12px}header,footer{justify-content:space-between;flex-wrap:wrap}
header{padding-bottom:16px;border-bottom:1px solid var(--line)}b{letter-spacing:.21em;color:var(--gold)}small{color:var(--dim);letter-spacing:.09em}nav{flex-wrap:wrap;gap:4px;margin:16px 0 24px}
button,a{font:inherit;text-decoration:none;color:inherit;cursor:pointer;background:none;border:1px solid transparent;border-radius:20px;padding:6px 14px;font-size:14px}
a,footer button,#frames button{border-color:var(--line)}
#compare{justify-content:center;flex-wrap:wrap;gap:8px 14px;margin-top:14px;text-align:center}#compare[hidden],#zoomLabel[hidden]{display:none}
#sections{max-width:100%;flex-wrap:wrap;justify-content:center;padding:3px;border-radius:20px;border:1px solid var(--line);gap:4px}#sections button{padding:3px 12px;min-height:34px}
#compare small{letter-spacing:.025em;font-size:13px}#zoomLabel{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);color:white;white-space:nowrap;font-size:13px;border-radius:30px;padding:5px 14px;background:#101319dc}
@media(max-width:600px){#sections button{min-height:40px;padding:4px 6px;font-size:13px}#compare{margin-top:10px;gap:4px}#compare small{width:100%}}
button:hover,a:hover{background:var(--hover)}:focus-visible{outline:2px solid var(--gold);outline-offset:3px}
button[aria-pressed=true]{color:#17130c;background:var(--gold)}
section{display:grid;grid-template-columns:1fr minmax(252px,24%);gap:3.3vw}figure{margin:0;min-width:0}
#expand{border-radius:15px;display:block;width:100%;padding:0;overflow:hidden;cursor:zoom-in;box-shadow:0 18px 68px #0004}
img{width:100%;max-height:69vh;object-fit:contain;display:block;background:#080a0f}#frames{flex-wrap:wrap;justify-content:center;margin:18px 0;gap:8px}
aside{flex-direction:column;align-items:start;gap:0}h1{font:600 clamp(26px,2.4vw,40px)/1.35 "Songti SC","SimSun",serif;margin:18px 0 14px;text-wrap:balance}p{margin:0;font-size:16px;color:var(--dim);line-height:1.91;text-wrap:pretty}#where{color:var(--gold);font-size:13px}footer{border-top:1px solid var(--line);padding:16px 0 0;margin-top:10px}dialog{width:100%;max-width:100%;background:none;border:0;cursor:zoom-out;padding:0}dialog::backdrop{background:#030711f7}dialog img{max-height:96vh}
@media(min-width:881px){#shot{max-height:clamp(248px,calc(100vh - 399px),69vh)}main{padding:18px 0}nav{margin:12px 0 16px}#frames{margin-bottom:10px}#frames button{padding:6px 12px}#expand{background:#080a0f}}
@media(max-width:880px){section{display:flex;flex-direction:column;align-items:stretch}aside{padding-bottom:12px}img{max-height:none}button,a{padding:5px 9px}main{padding-top:16px}nav{margin:12px 0}h1{margin:6px 0}footer small{display:none}}
@media(prefers-color-scheme:light){body{background:#f3f2ed;color:#15222e;--dim:#435262;--gold:#8f591f;--line:#2126312b;--hover:#1021320d}button[aria-pressed=true]{color:white}}
</style><main><header><b>RIPPLE　<small>${version}</small></b><div><a href="${prefix}-preview.mp4">▶　48 秒实录</a></div></header>
<nav aria-label="体验章节"></nav><section><figure><button id="expand" aria-label="放大实机画面"><img id="shot" alt=""></button>
<div id="compare" hidden><div id="sections" role="group" aria-label="乐段对照" aria-describedby="reference"><button aria-keyshortcuts="1" title="按 1 看主歌">主歌</button><button aria-keyshortcuts="2" title="按 2 看渐强">渐强</button><button aria-keyshortcuts="3" title="按 3 看初次高潮">初次高潮</button><button aria-keyshortcuts="4" title="按 4 看余韵">余韵</button><button aria-keyshortcuts="5" title="按 5 看再次高潮">再次高潮</button></div><small id="reference">固定机位 · 模拟乐段（非实播）</small></div>
<div id="frames" role="group" aria-label="选择画面"></div></figure><aside aria-live="polite"><span id="where"></span><h1></h1><p></p></aside></section>
<footer><button id="prev">←　上一页</button><small>左右翻页　·　上下切图<span id="keyHint">　·　1–5 切乐段</span>　·　点图放大　·　Esc 收起</small><button id="next">下一页　→</button></footer></main><dialog aria-label="放大的实机截图"><img alt="点图或按 Esc 收起"><span id="zoomLabel" hidden></span></dialog>
<script>
const pages=${JSON.stringify(pages)},el=s=>document.querySelector(s),modal=el('dialog');
// Remember each scene independently while browsing the offline guide.
const sceneIndex=pages.map(()=>0),phases=pages.map(row=>row[4].map(()=>0)),sections=el('#sections');
let current=0;
function group(root,items,select){
  root.replaceChildren(...items.map((text,i)=>{
    const button=document.createElement('button');button.textContent=text;button.onclick=()=>select(i);return button;
  }));
}
function mark(root,i){[...root.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))}
function shot(i){
  const row=pages[current];
  sceneIndex[current]=i;
  el('#compare').hidden=el('#keyHint').hidden=!row[7];
  if(row[7]){
    el('h1').textContent=row[4][i];
    el('p').textContent=row[6][i];
    el('#where').textContent=row[2]+'　/　'+(i+1)+' · '+row[4].length;
  }
  mark(el('#frames'),i);
  changePhase(phases[current][i]);
}
function changePhase(phase){
  const row=pages[current],i=sceneIndex[current],img=el('#shot');
  if(row[7]){
    phases[current][i]=phase;
    mark(sections,phase);
  }
  img.alt=row[0]+' · '+row[4][i]+(row[7]?' · '+sections.children[phase].textContent+'模拟截图':'');
  img.src=row[phase?6+phase:5][i];
  if(modal.open)zoom();
}
[...sections.children].forEach((button,i)=>button.onclick=()=>changePhase(i));
function zoom(){
  const img=el('#shot'),label=el('#zoomLabel');
  el('dialog img').src=img.src;
  el('dialog img').alt=img.alt;
  label.hidden=!pages[current][7];
  label.textContent=img.alt;
}
function show(index){
  current=(index+pages.length)%pages.length;mark(el('nav'),current);
  const row=pages[current];el('h1').textContent=row[1];el('#where').textContent=row[2];el('p').textContent=row[3];
  group(el('#frames'),row[4],shot);shot(sceneIndex[current]);
}
group(el('nav'),pages.map((row,i)=>String(i+1).padStart(2,'0')+'　'+row[0]),show);
el('#prev').onclick=()=>show(current-1);el('#next').onclick=()=>show(current+1);
el('#expand').onclick=()=>{zoom();modal.showModal()};modal.onclick=()=>modal.close();
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
  if(pages[current][7]&&/^[1-5]$/.test(e.key)){
    e.preventDefault();changePhase(Number(e.key)-1);return;
  }
  if(modal.open)return;
  if(sections.contains(e.target)&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
    e.preventDefault();
    const i=(phases[current][sceneIndex[current]]+(e.key==='ArrowRight'?1:4))%5;
    changePhase(i);sections.children[i].focus();return;
  }
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){
    e.preventDefault();
    const buttons=[...el('#frames').children];
    const i=buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true');
    shot((i+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length);
  }
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault();show(current+(e.key==='ArrowRight'?1:-1));
  }
});
show(0);
</script></html>`;
const dest=path.join(release,prefix+'-guide.html');
fs.writeFileSync(dest,html);
console.log(path.basename(dest),fs.statSync(dest).size);
