(async function(){
  'use strict';
  const fs=require('node:fs'),path=require('node:path');
  const {version}=require('../package.json'),[capture,output]=process.argv.slice(2);
  if(!capture||!output)throw Error('Usage: node tools/scene-album.cjs <previews report directory> <output.html>');
  const report=JSON.parse(fs.readFileSync(path.join(capture,'next-stage-qa.json'),'utf8'));
  if(!report.ok||Object.keys(report.gallery).length!==31)throw Error('Expected a complete 31-scene preview run');
  const guide={
    dusk_beacon:'灯塔扫过海雾。拖过礁石前的海面，潮光会沿指尖散开。',
    fogged_car:'歌词沿笔顺写在水汽上。拖动玻璃写下自己的字，窗外的灯光会从笔画间透进来。',
    rain_platform:'在站台等一班夜车。试试低位取景，让灯牌、雨水和车头的光在同一条视线上相遇。',
    neon_alley:'切到深夜，看书店的霓虹映在雨后的街面。调整雨量和景深，远楼的窗灯也会随之改变。',
    city_lights:'拖动镜头掠过街区，看楼窗亮起歌词。可以把整句点亮换成逐笔灯绘。',
    alpine_frost:'阳光落在迎光的山脊。轻点山谷，云海会短暂打开一道缝隙。',
    ink_wash:'向宣纸的留白处点一滴墨，看它在纸纹间慢慢晕开。',
    bamboo_dawn:'在竹径旁轻轻拖动，枝梢和竹叶会顺着风向弯动。',
    reeds:'在水道两侧拖出一道风，看芦穗先后低头，暖光拂过穗尖。',
    basalt_ember:'轻点熔岩河，光纹会沿岩石围起的河道散开。',
    tidal:'点一下栈桥旁的海面，看波纹把倒影轻轻揉散。',
    aurora:'轻触天空，拨动山谷上方的极光。',
    galaxy:'轻触旋臂，点亮一圈星尘。',nebula:'点亮云层深处的尘埃，观察冷暖星光如何交汇。',
    lunar:'点击月光落在水面的位置，唤起一阵远潮。',lightsea:'点击海面，把一阵浪峰送向落日。',
    gallery:'点击光廊，切换光线汇聚的位置。',sanctum:'轻触列柱，看拱顶与地面的光影呼应。',
    cyber:'拖动改变地貌的观看角度。点击地表可以触发频段光圈。',
    eclipse:'点亮山峦上方的日冕。',magnetar:'轻触磁光，扰动局部的光丝。',
    prism:'点一下棱镜，让彩光散开。',spectrum:'轻触频环，点亮一段正在跳动的声谱。',
    argent:'轻触银色曲面，展开一道褶皱。',halo:'轻点双环，激起一瞬光芒。',
    tunnel:'点亮航道，送出一束穿行的光。',silk:'点过绸面，留下一道柔和的波折。',
    shockwave:'点击星体，释放一圈音浪。',ripple:'慢慢滑过镜面，让几道涟漪相遇。',
    singularity:'轻触吸积盘，唤起绕行的光潮。',orrery:'点一下悬环，追随刻度之间的金属反光。'
  };
  const items=Object.entries(guide).map(([id,tip])=>{
    const scene=report.gallery[id];
    if(!scene?.preview||scene.preview.contrast<6)throw Error('Missing native capture '+id);
    const image=fs.readFileSync(path.join(capture,'frames',id+'.webp'));
    if(image.subarray(8,12).toString()!=='WEBP')throw Error('Invalid WebP for '+id);
    const src='data:image/webp;base64,'+image.toString('base64');
    return {id,tip,name:scene.name,category:scene.category,stage:!!scene.stage,src};
  });
  if(items.length!==31)throw Error('Incomplete guide');
  function present(scenes){
    const $=s=>document.querySelector(s);
    const filters=$('nav'),grid=$('main'),dialog=$('dialog'),picture=$('dialog img');
    let shown=[],active=0,down;
    const types=['全部','城市','自然','天体','光学材质','建筑','水墨'];
    function display(i){
      active=(i+shown.length)%shown.length;
      const item=shown[active];
      picture.src=item.src;picture.alt=item.name;
      $('#title').textContent=item.name;
      $('#instruction').textContent=item.tip;
      $('#count').textContent=`${active+1} / ${shown.length}`;
      $('#kind').textContent=item.stage?'场景歌词舞台':'沉浸背景';
      for(const b of dialog.querySelectorAll('button[data-change]'))b.disabled=shown.length===1;
      if(!dialog.open)dialog.showModal();
    }
    function filter(type){
      for(const button of filters.children)button.setAttribute('aria-pressed',button.dataset.type===type);
      shown=scenes.filter(item=>type==='全部'||item.category===type);
      const group=document.createDocumentFragment();
      shown.forEach(({name,category,stage,src,id},index)=>{
        const button=document.createElement('button'),img=new Image(),info=document.createElement('span'),title=document.createElement('strong'),role=document.createElement('small');
        title.textContent=name;role.textContent=stage?'歌词舞台':category;
        img.src=src;img.alt='';img.loading=index>6?'lazy':'eager';
        info.append(title,role);button.append(img,info);
        button.onclick=()=>display(index);
        button.setAttribute('aria-label','放大查看'+name);
        button.id=id;
        group.append(button);
      });
      grid.replaceChildren(group);
      $('#results').textContent=shown.length+' 个场景';
    }
    for(const type of types){
      const button=document.createElement('button');button.dataset.type=type;
      button.onclick=()=>filter(type);button.textContent=type;filters.append(button);
    }
    const coast=scenes.shift();scenes.splice(4,0,coast);
    $('#hero').onclick=()=>{filter('全部');display(scenes.indexOf(coast))};
    $('#hero img').src=coast.src;
    $('#close').onclick=()=>dialog.close();
    for(const b of dialog.querySelectorAll('button[data-change]'))b.onclick=()=>display(active+Number(b.dataset.change));
    dialog.addEventListener('keydown',event=>{
      const step=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
      if(step){event.preventDefault();display(active+step);}
    });
    dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
    picture.addEventListener('pointerdown',event=>{down=event.clientX;});
    picture.addEventListener('pointerup',event=>{
      if(Number.isFinite(down)&&Math.abs(event.clientX-down)>38)display(active+Math.sign(down-event.clientX));
      down=null;
    });
    picture.addEventListener('pointercancel',()=>{down=null;});
    filter('全部');
  }
  const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<title>Ripple · 场景图册</title>
<style>
*{box-sizing:border-box}html{color-scheme:dark;background:#0c1015;color:#f5f1e9;font:16px/1.62 'Segoe UI','Microsoft YaHei',sans-serif}
body{max-width:1320px;margin:0 auto;padding:0 clamp(18px,4vw,62px) 60px}
button{font:inherit;background:none;padding:0;border:none;color:inherit;cursor:pointer;text-align:inherit;border-radius:12px}
:focus-visible{outline:3px solid #e7c18b;outline-offset:4px}
button:disabled{opacity:.28;cursor:default}
button{transition:background .2s ease,color .2s ease,box-shadow .2s ease}
header,footer,nav,section,main span,.bar,.arrows{display:flex;align-items:center}
header,footer,section,main span,.bar{justify-content:space-between;gap:16px}
header{height:75px;font:bold 13px/1.4 system-ui;letter-spacing:.28em}
header b{display:flex;align-items:center;gap:14px}
header svg{color:#f5d8a7;width:32px}
header small,footer,.note,#results{font-size:13px;color:#a3adb6;letter-spacing:.06em}
#hero{width:100%;height:clamp(330px,32vw,420px);isolation:isolate;overflow:hidden;position:relative;display:flex;align-items:end;border-radius:22px;background:#182331}
#hero img,#hero:after{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 33%;z-index:-2}
#hero:after{content:'';z-index:-1;background:linear-gradient(90deg,rgba(10,14,20,.72),transparent 72%),linear-gradient(0deg,#09101899,transparent 61%);box-shadow:inset 0 0 0 1px #ffffff11;border-radius:inherit}
#hero div{padding:clamp(24px,4vw,55px)}
h1{font:500 clamp(35px,4vw,55px)/1.25 'Microsoft YaHei',sans-serif;letter-spacing:.11em;margin:9px 0 12px}
em{font-style:normal;letter-spacing:.2em;color:#ffdda9;font-size:12px}
#hero p{color:#fff9f0cc;margin:0;font-size:15px;max-width:28em}
#hero strong{display:inline-flex;gap:15px;align-items:center;background:#19253466;backdrop-filter:blur(12px);padding:7px 18px;margin-top:24px;border:1px solid #ffffff4f;border-radius:32px;font-size:14px;font-weight:500}
#hero:hover strong{background:#ffdda933}
section{margin:30px 0 20px;flex-wrap:wrap}
nav{gap:6px;flex-wrap:wrap}
nav button,.arrows button,#close{border-radius:30px;padding:8px 19px;font-size:14px;color:#b7bdc5}
nav button[aria-pressed=true]{background:#efd4a8;color:#211e18;font-weight:600}
nav button:hover:not([aria-pressed=true]),.arrows button:hover,#close:hover{background:#ffffff19;color:#fff}
main{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}
main img{display:block;width:100%;aspect-ratio:118/78;border-radius:12px;box-shadow:0 0 0 1px #ffffff0d}
main span{padding:11px 4px}
main strong{font-weight:550;letter-spacing:.06em}
main small{font-size:12px;color:#acb6c4}
main button:hover{color:#efd4a8}
main button:hover img{box-shadow:0 0 0 1.5px #e3c69b99}
footer{border-top:1px solid #ffffff14;margin-top:24px;padding-top:22px;flex-wrap:wrap;line-height:1.65}
body:has(dialog[open]){overflow:hidden}
dialog{width:min(1200px,96vw);max-width:96vw;max-height:98dvh;background:#0c1015;border:1px solid #ffffff20;border-radius:18px;padding:0}
dialog::backdrop{background:rgba(2,5,10,.88);backdrop-filter:blur(16px)}
.bar,.caption{padding:12px 22px}
.arrows{gap:6px}
#count{font:13px/1.5 'Segoe UI',sans-serif;color:#afbac6;letter-spacing:.09em;padding:0 7px}
.arrows button,#close{padding:4px 12px;font-size:19px}
#close{font-size:22px}
dialog img{display:block;max-height:calc(94dvh - 179px);min-height:140px;width:100%;object-fit:contain;background:#070a0d;touch-action:pan-y;user-select:none}
.caption{padding-bottom:20px}
#kind{font-size:12px;color:#e2c090;margin-left:14px}
#title{display:inline;font-size:21px;font-weight:560;letter-spacing:.05em}
#instruction{color:#c1c9d3;margin:5px 0 0;font-size:14px}
@media(max-width:910px){main{grid-template-columns:repeat(2,minmax(0,1fr));gap:17px}section{margin:20px 0 14px}}
@media(max-width:640px){header{height:61px}header small{font-size:10px}#hero img{object-position:78% 50%}#hero:after{background:linear-gradient(0deg,#070c12dd,transparent 95%)}#hero p{font-size:13px;max-width:18em}
nav{gap:1px;width:100%;justify-content:space-between}nav button{padding:8px clamp(3px,1.5vw,8px);font-size:clamp(12px,3.2vw,14px)}#results{display:none}
main{gap:12px}main span{align-items:flex-start;flex-direction:column;gap:2px;padding:9px 1px}
main strong{font-size:15px}main small{font-size:11px}
.bar,.caption{padding:12px 14px}.note{display:none}.arrows button,#close{min-width:42px;height:42px}}
@media(prefers-reduced-motion:reduce){button{transition:none}}
</style></head>
<body>
<header><b><svg viewBox="0 0 36 24" aria-hidden="true"><path d="M3 10v4m7-9v14m8-17v20m8-16v12m7-9v6" stroke="currentColor" stroke-linecap="round" stroke-width="2.5"/></svg>RIPPLE</b><small>场景图册　/　${version}</small></header>
<button id="hero" aria-label="放大查看暮屿灯塔"><img alt=""><div><em>海岸 · 新场景</em><h1>暮屿灯塔</h1><p>月亮升起时，灯塔照亮了回去的路。</p><strong>放大观景　↗</strong></div></button>
<section><nav aria-label="场景类别"></nav><span id="results" aria-live="polite"></span></section>
<main></main>
<footer><span>画面取自 Ripple 实际渲染。打开播放器，在「设置 → 画面」里选择场景。</span><span>27 个沉浸背景　·　4 个歌词舞台</span></footer>
<dialog aria-labelledby="title"><div class="bar"><div class="arrows"><button data-change="-1" aria-label="上一张">←</button><span id="count"></span><button data-change="1" aria-label="下一张">→</button></div>
<span class="note">左右键切换　·　Esc 返回</span><button id="close" aria-label="关闭大图" autofocus>×</button></div>
<img draggable="false" alt=""><div class="caption" aria-live="polite"><h2 id="title"></h2><span id="kind"></span><p id="instruction"></p></div></dialog>
<script>(${present.toString()})(${JSON.stringify(items).replace(/</g,'\\u003c')})</script>
</body></html>`;
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,html);
  console.log('Wrote',items.length,'native scenes to',output);
})();
